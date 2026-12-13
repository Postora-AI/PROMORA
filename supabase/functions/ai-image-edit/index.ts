import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { shouldRetryPendingImageEditRefund } from "./refund-recovery.mjs";
import { checkWorkspaceFeatureEntitlement } from "../_shared/workspace-entitlement.mjs";
import { validateImageEditPayload } from "./ai-image-edit-security.mjs";
const origins=new Set(["https://promora-preview.jawadazimkhan.workers.dev","https://promora-preview.pages.dev","http://localhost:5173"]);
const isAllowedOrigin=(o:string)=>origins.has(o)||/^https:\/\/[a-f0-9]{8}-promora-preview\.jawadazimkhan\.workers\.dev$/i.test(o);
const h=(o:string|null)=>({"Content-Type":"application/json","Cache-Control":"no-store","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Max-Age":"86400","Vary":"Origin",...(o&&isAllowedOrigin(o)?{"Access-Control-Allow-Origin":o}:{})});
const out=(v:Record<string,unknown>,s:number,o:string|null)=>new Response(JSON.stringify(v),{status:s,headers:h(o)});
const isUuid=(v:unknown)=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const ratios=new Set(["1:1","2:3","3:2","3:4","4:3","4:5","5:4","9:16","16:9","21:9"]);
function valid(b:Uint8Array,m:string){if(m==="image/png")return b.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v);if(m==="image/jpeg")return b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255;if(m==="image/webp")return b.length>=12&&new TextDecoder().decode(b.slice(0,4))==="RIFF"&&new TextDecoder().decode(b.slice(8,12))==="WEBP";return false;}
async function digest(v:string){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v))),b=>b.toString(16).padStart(2,"0")).join("");}
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("origin");if(origin&&!isAllowedOrigin(origin))return out({error:"origin_not_allowed"},403,null);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:h(origin)});if(req.method!=="POST")return out({error:"method_not_allowed"},405,origin);
  if(Deno.env.get("PROMORA_AI_GENERATION_ENABLED")!=="true"||Deno.env.get("PROMORA_AI_IMAGE_GENERATION_ENABLED")!=="true")return out({error:"ai_image_generation_disabled"},503,origin);
  const declaredLength=Number(req.headers.get("content-length")??"0");if(Number.isFinite(declaredLength)&&declaredLength>16384)return out({error:"payload_too_large"},413,origin);
 try{
  const token=req.headers.get("Authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];if(!token)return out({error:"unauthorized"},401,origin);
  let raw:string;try{raw=await req.text();}catch{return out({error:"invalid_json"},400,origin);}if(new TextEncoder().encode(raw).byteLength>16384)return out({error:"payload_too_large"},413,origin);
  let b:unknown;try{b=JSON.parse(raw);}catch{return out({error:"invalid_json"},400,origin);}
  const validated=validateImageEditPayload(b);if(!validated.ok)return out({error:validated.reason},400,origin);
  const {workspace_id:w,request_id:r,prompt:p,aspect_ratio:ratio,source_media_id:sourceId}=validated.value;
  const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY");
  if(!url||!anon)return out({error:"ai_backend_not_configured"},503,origin);
  const user=createClient(url,anon,{global:{headers:{Authorization:`Bearer ${token}`}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:a,error:ae}=await user.auth.getUser(token);if(ae||!a.user)return out({error:"unauthorized"},401,origin);
  const {data:m,error:me}=await user.from("workspace_members").select("role").eq("workspace_id",w).eq("user_id",a.user.id).maybeSingle();
  if(me||!m||!["workspace_owner","workspace_admin","workspace_member"].includes(m.role))return out({error:"workspace_access_denied"},403,origin);
  const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),gemini=Deno.env.get("GEMINI_API_KEY");
  if(!key||!gemini)return out({error:"image_provider_not_configured"},503,origin);
  const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const entitlement=await checkWorkspaceFeatureEntitlement(admin,a.user.id,w,"ai_image");
  if(!entitlement.ok)return out({error:"feature_entitlement_check_failed"},503,origin);
  if(!entitlement.enabled)return out({error:"feature_not_enabled"},403,origin);
  const {data:src,error:se}=await admin.from("media_assets").select("id,storage_key").eq("id",sourceId).eq("workspace_id",w).eq("kind","image").maybeSingle();
  if(se||!src?.storage_key)return out({error:"source_image_not_found"},404,origin);
  const {data:insp,error:ie}=await admin.from("media_asset_inspections").select("validation_status").eq("media_id",sourceId).eq("workspace_id",w).maybeSingle();
  if(ie||insp?.validation_status!=="validated")return out({error:"source_image_not_validated"},409,origin);
  const {data:file,error:fe}=await admin.storage.from("workspace-media").download(src.storage_key);if(fe||!file)return out({error:"source_image_unavailable"},404,origin);
  const mime=file.type,bytes=new Uint8Array(await file.arrayBuffer());if(bytes.length<128||bytes.length>6000000||!["image/png","image/jpeg","image/webp"].includes(mime)||!valid(bytes,mime))return out({error:"source_image_invalid"},400,origin);
  const ph=await digest(`${sourceId}:${p}:${ratio}`);
  const {error:ce}=await admin.from("ai_generation_requests").insert({workspace_id:w,request_id:r,actor_id:a.user.id,prompt_hash:ph,status:"pending"});
  if(ce){if(ce.code==="23505"){const {data:old}=await admin.from("ai_generation_requests").select("actor_id,prompt_hash,status,result,error_code,credit_transaction_id").eq("workspace_id",w).eq("request_id",r).maybeSingle();if(old?.actor_id!==a.user.id||old?.prompt_hash!==ph)return out({error:"idempotency_key_conflict"},409,origin);if(old?.status==="succeeded")return out({error:"already_edited_use_new_request_id",result:old.result},409,origin);
   if(shouldRetryPendingImageEditRefund(old)){
    const {error:refundError}=await admin.rpc("refund_workspace_ai_credits",{p_debit_transaction_id:old.credit_transaction_id,p_reason:"ai_image_edit_failure_retry"});
    const errorCode=refundError?"edit_failed_refund_pending":"edit_failed_refunded";
    await admin.from("ai_generation_requests").update({error_code:errorCode,updated_at:new Date().toISOString()}).eq("workspace_id",w).eq("request_id",r);
    return refundError
     ?out({error:"credit_refund_pending",detail:"credit_refund_pending"},502,origin)
     :out({error:"previous_edit_failed_credits_refunded",detail:"credits_refunded_retry_with_new_request_id"},409,origin);
   }
   return out({error:"request_in_progress_or_failed_use_new_request_id"},409,origin);}return out({error:"request_claim_failed"},503,origin);}
  const {data:dd,error:de}=await user.rpc("consume_workspace_ai_credits",{p_workspace_id:w,p_amount:20,p_request_id:r,p_reason:"ai_image_edit"});
  const debit=Array.isArray(dd)?dd[0]:dd;if(de||!debit?.transaction_id){await admin.from("ai_generation_requests").update({status:"failed",error_code:"credit_debit_failed",updated_at:new Date().toISOString()}).eq("workspace_id",w).eq("request_id",r);const low=de?.message?.includes("insufficient_ai_credits");return out({error:low?"insufficient_credits":"credit_debit_failed"},low?402:403,origin);}
  let storageKey:string|null=null,mediaId:string|null=null;
  try{
   let binary="";for(const x of bytes)binary+=String.fromCharCode(x);
   const model=Deno.env.get("GEMINI_IMAGE_MODEL")||"gemini-3.1-flash-image";
   const response=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":gemini},body:JSON.stringify({contents:[{role:"user",parts:[{inlineData:{mimeType:mime,data:btoa(binary)}},{text:`Edit this source image as requested. Preserve its main subject and identity unless the instruction asks for a change. Return one finished edited image. Do not add watermarks or unrequested text.\n\n${p}`}]}],generationConfig:{responseModalities:["TEXT","IMAGE"],imageConfig:{aspectRatio:ratio,imageSize:"1K"}}}),signal:AbortSignal.timeout(90000)});
   if(!response.ok)throw new Error(`gemini_provider_error_${response.status}`);
   const data=await response.json(),parts=data?.candidates?.[0]?.content?.parts,part=Array.isArray(parts)?parts.find((x:any)=>typeof x?.inlineData?.data==="string"):null;
   const om=part?.inlineData?.mimeType,encoded=part?.inlineData?.data;if(typeof encoded!=="string"||encoded.length>8000000||!["image/png","image/jpeg","image/webp"].includes(om))throw new Error("provider_image_invalid");
   const raw=atob(encoded),edited=Uint8Array.from(raw,c=>c.charCodeAt(0));if(edited.length<128||edited.length>6000000||!valid(edited,om))throw new Error("provider_image_signature_invalid");
   const ext=om==="image/png"?"png":om==="image/jpeg"?"jpg":"webp";mediaId=crypto.randomUUID();storageKey=`${w}/${mediaId}/edited-${r}.${ext}`;
   const {error:up}=await admin.storage.from("workspace-media").upload(storageKey,edited,{contentType:om,cacheControl:"3600",upsert:false});if(up)throw new Error("media_storage_upload_failed");
   const {error:ar}=await admin.from("media_assets").insert({id:mediaId,workspace_id:w,kind:"image",storage_key:storageKey,prompt:p});if(ar)throw new Error("media_asset_record_failed");
   const now=new Date().toISOString(),{error:ir}=await admin.from("media_asset_inspections").insert({media_id:mediaId,workspace_id:w,expected_content_type:om,expected_size_bytes:edited.length,validation_status:"validated",detected_content_type:om,actual_size_bytes:edited.length,validated_at:now});if(ir)throw new Error("media_inspection_record_failed");
   const result={media_id:mediaId,source_media_id:sourceId,storage_key:storageKey,storage_bucket:"workspace-media",mime_type:om,model,aspect_ratio:ratio,size_bytes:edited.length};
   const {error:save}=await admin.from("ai_generation_requests").update({status:"succeeded",result,credit_transaction_id:debit.transaction_id,error_code:null,updated_at:now}).eq("workspace_id",w).eq("request_id",r);if(save)throw new Error("generation_result_save_failed");
   const {data:signed,error:sig}=await admin.storage.from("workspace-media").createSignedUrl(storageKey,3600);if(sig||!signed?.signedUrl)throw new Error("signed_url_creation_failed");
   return out({success:true,...result,signed_url:signed.signedUrl,credits_balance:debit.balance_after,persistence:"supabase_storage"},200,origin);
  }catch(err){
   if(storageKey)await admin.storage.from("workspace-media").remove([storageKey]);if(mediaId){await admin.from("media_asset_inspections").delete().eq("media_id",mediaId).eq("workspace_id",w);await admin.from("media_assets").delete().eq("id",mediaId).eq("workspace_id",w);}
   const {error:re}=await admin.rpc("refund_workspace_ai_credits",{p_debit_transaction_id:debit.transaction_id,p_reason:"ai_image_edit_failure"});
   await admin.from("ai_generation_requests").update({status:"failed",credit_transaction_id:debit.transaction_id,error_code:re?"edit_failed_refund_pending":"edit_failed_refunded",updated_at:new Date().toISOString()}).eq("workspace_id",w).eq("request_id",r);
   return out({error:"image_edit_failed",detail:re?"credit_refund_pending":"credits_refunded",message:err instanceof Error?err.message:"provider failure"},502,origin);
  }
 }catch(err){return out({error:"internal_error",message:err instanceof Error?err.message:"Unexpected error"},500,origin);}
});