import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { checkWorkspaceFeatureEntitlement, recoverStaleAiGenerationRequests, resolveAiCreditBalanceAfter } from "../_shared/workspace-feature-entitlement.mjs";
import { canUseWorkspaceAi } from "../_shared/workspace-role.mjs";
import { isAllowedAgentOrigin, resolveAgentOrigins, validateAgentItems, validateAgentPayload } from "./ai-agent-security.mjs";

const allowed=resolveAgentOrigins(Deno.env.get("PROMORA_ALLOWED_ORIGINS"),["https://promora-preview.pages.dev","https://promora-preview.jawadazimkhan.workers.dev","http://localhost:5173"]);
const headers=(origin:string|null)=>{const h:Record<string,string>={"Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Max-Age":"86400","Cache-Control":"no-store","Vary":"Origin","Content-Type":"application/json"};if(origin&&isAllowedAgentOrigin(origin,allowed))h["Access-Control-Allow-Origin"]=origin;return h;};
const json=(body:Record<string,unknown>,status:number,origin:string|null)=>new Response(JSON.stringify(body),{status,headers:headers(origin)});
const hash=async(v:string)=>{const d=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v));return Array.from(new Uint8Array(d),b=>b.toString(16).padStart(2,"0")).join("");};
const extract=(data:Record<string,unknown>)=>{const steps=Array.isArray(data.steps)?data.steps as Record<string,unknown>[]:[];return steps.filter(s=>s.type==="model_output"&&Array.isArray(s.content)).flatMap(s=>(s.content as Record<string,unknown>[]).filter(c=>c.type==="text"&&typeof c.text==="string").map(c=>c.text as string)).join("\n").trim();};
const refund=async(admin:ReturnType<typeof createClient>,id:string)=>admin.rpc("refund_workspace_ai_credits",{p_debit_transaction_id:id,p_reason:"ai_agent_plan_failure"});
const localTimeToIso=(date:string,time:string,timeZone:string)=>{
 const [year,month,day]=date.split("-").map(Number);const [hour,minute]=time.split(":").map(Number);
 const target=Date.UTC(year,month-1,day,hour,minute,0);let candidate=target;
 const formatter=new Intl.DateTimeFormat("en-US",{timeZone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
 for(let i=0;i<3;i++){const parts=Object.fromEntries(formatter.formatToParts(new Date(candidate)).map(p=>[p.type,p.value]));const observed=Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day),Number(parts.hour),Number(parts.minute),Number(parts.second));const difference=target-observed;candidate+=difference;if(difference===0)break;}
 return new Date(candidate).toISOString();
};
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("origin");
 if(origin&&!isAllowedAgentOrigin(origin,allowed))return json({error:"origin_not_allowed"},403,null);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:headers(origin)});
 if(req.method!=="POST")return json({error:"method_not_allowed"},405,origin);
 const token=req.headers.get("Authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];if(!token)return json({error:"unauthorized"},401,origin);
 let raw="";try{raw=await req.text();}catch{return json({error:"invalid_json"},400,origin);}
 if(new TextEncoder().encode(raw).length>16384)return json({error:"payload_too_large"},413,origin);
 let body:unknown;try{body=JSON.parse(raw);}catch{return json({error:"invalid_json"},400,origin);}
 const valid=validateAgentPayload(body);if(!valid.ok)return json({error:valid.reason},400,origin);
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY");
 if(!url||!anon)return json({error:"agent_backend_not_configured"},503,origin);
 const user=createClient(url,anon,{global:{headers:{Authorization:"Bearer "+token}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:auth,error:authError}=await user.auth.getUser(token);if(authError||!auth.user)return json({error:"unauthorized"},401,origin);
 const v=valid.value;
 const {data:member,error:memberError}=await user.from("workspace_members").select("role").eq("workspace_id",v.workspace_id).eq("user_id",auth.user.id).maybeSingle();
 if(memberError||!member)return json({error:"workspace_access_denied"},403,origin);
 if(!canUseWorkspaceAi(member.role))return json({error:"workspace_ai_permission_denied"},403,origin);
 if(Deno.env.get("PROMORA_AI_GENERATION_ENABLED")!=="true")return json({error:"ai_generation_disabled"},503,origin);
 const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),key=Deno.env.get("GEMINI_API_KEY");
 if(!service||!key)return json({error:"agent_provider_not_configured"},503,origin);
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const entitlement=await checkWorkspaceFeatureEntitlement(admin,v.workspace_id,"ai_agent",auth.user.id);
 if(!entitlement.ok)return json({error:"feature_entitlement_check_failed"},503,origin);
 if(!entitlement.enabled)return json({error:"feature_not_enabled"},403,origin);
 const recovery = await recoverStaleAiGenerationRequests(admin, v.workspace_id);
 if (!recovery.ok) return json({error:"stale_request_recovery_unavailable"},503,origin);
 const promptHash=await hash(JSON.stringify(v));
 const {error:claimError}=await admin.from("ai_generation_requests").insert({workspace_id:v.workspace_id,request_id:v.request_id,actor_id:auth.user.id,prompt_hash:promptHash,status:"pending"});
 if(claimError){
  if(claimError.code!=="23505")return json({error:"request_claim_failed"},503,origin);
  const {data:previous,error:previousError}=await admin.from("ai_generation_requests").select("actor_id,prompt_hash,status,result").eq("workspace_id",v.workspace_id).eq("request_id",v.request_id).maybeSingle();
  if(previousError||!previous||previous.actor_id!==auth.user.id||previous.prompt_hash!==promptHash)return json({error:"idempotency_key_conflict"},409,origin);
  if(previous.status==="succeeded"&&previous.result)return json({...previous.result,replayed:true},200,origin);
  return json({error:previous.status==="pending"?"request_in_progress":"request_failed_use_new_id"},409,origin);
 }
 const {data:debitData,error:debitError}=await user.rpc("consume_workspace_ai_credits",{p_workspace_id:v.workspace_id,p_amount:20,p_request_id:v.request_id,p_reason:"ai_agent_campaign_plan"});
 const debit=Array.isArray(debitData)?debitData[0]:debitData;
 if(debitError||!debit?.transaction_id){await admin.from("ai_generation_requests").update({status:"failed",error_code:"credit_debit_failed"}).eq("workspace_id",v.workspace_id).eq("request_id",v.request_id);const low=debitError?.message?.includes("insufficient_ai_credits");return json({error:low?"insufficient_credits":"credit_debit_failed"},low?402:403,origin);}
 const {data:linkedRequest,error:linkError}=await admin.from("ai_generation_requests").update({credit_transaction_id:debit.transaction_id,updated_at:new Date().toISOString()}).eq("workspace_id",v.workspace_id).eq("request_id",v.request_id).select("request_id").maybeSingle();
 if(linkError||!linkedRequest){
  const refund=await admin.rpc("refund_workspace_ai_credits",{p_debit_transaction_id:debit.transaction_id,p_reason:"ai_agent_debit_tracking_failure"});
  if(refund.error)return json({error:"credit_refund_pending"},503,origin);
  await admin.from("ai_generation_requests").update({status:"failed",error_code:"debit_tracking_failed_refunded",updated_at:new Date().toISOString()}).eq("workspace_id",v.workspace_id).eq("request_id",v.request_id);
  return json({error:"credit_debit_tracking_failed_refunded"},503,origin);
 }
 const balanceResult = await resolveAiCreditBalanceAfter(admin, entitlement, debit, 20);
  if (!balanceResult.ok) {
   const refundResult = await refund(admin, debit.transaction_id);
   if (refundResult.error) return json({error:"credit_balance_reconciliation_refund_pending"},503,origin);
   await admin.from("ai_generation_requests").update({status:"failed",error_code:"credit_balance_reconciliation_failed_refunded",updated_at:new Date().toISOString()}).eq("workspace_id",v.workspace_id).eq("request_id",v.request_id);
   return json({error:"credit_balance_reconciliation_failed_refunded"},503,origin);
  }
  let taskId:string|null=null;let insertedIds:string[]=[];
 try{
  const expected=v.days*(v.daily_posts+v.daily_videos);
  const brief={instruction:v.instruction,dates:{start:v.start_date,end:v.end_date},daily_posts:v.daily_posts,daily_videos:v.daily_videos,platforms:v.platforms,brand:v.brand};
  const provider=await fetch("https://generativelanguage.googleapis.com/v1beta/interactions",{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":key},body:JSON.stringify({model:Deno.env.get("GEMINI_AGENT_MODEL")||Deno.env.get("GEMINI_MODEL")||"gemini-3.8-flash",store:false,generation_config:{max_output_tokens:12000,thinking_level:"low"},input:"You are PROMORA's campaign-planning agent. Return only valid JSON with keys summary (string), strategy (string), and items (array). Each item must have day_offset (integer), content_type (post or video), title, caption, hashtags, and time (24-hour HH:MM). Produce exactly "+expected+" items: for every day offset from 0 through "+(v.days-1)+", create "+v.daily_posts+" post item(s) and "+v.daily_videos+" video item(s). Do not invent prices, discounts, opening hours, reviews, awards, or factual business claims. Use placeholders or clearly neutral copy where facts are missing. Use local business tone and language from brand context. Times should be reasonable local posting suggestions in timezone "+v.time_zone+". Brief:\\n"+JSON.stringify(brief)}),signal:AbortSignal.timeout(60000)});
  if(!provider.ok)throw new Error("provider_request_failed");
  const pdata=await provider.json();if(pdata.status!=="completed")throw new Error("provider_incomplete");
  const text=extract(pdata);if(!text)throw new Error("provider_empty_output");
  const cleaned=text.replace(/^\u0060\u0060\u0060(?:json)?\s*/i,"").replace(/\s*\u0060\u0060\u0060$/,"");
  const plan=JSON.parse(cleaned) as Record<string,unknown>;
  const checked=validateAgentItems(plan.items,expected,v.days,v.daily_posts,v.daily_videos);if(!checked.ok)throw new Error(checked.reason);
  const {data:task,error:taskError}=await admin.from("ai_tasks").insert({workspace_id:v.workspace_id,actor_id:auth.user.id,instruction:v.instruction,start_date:v.start_date,end_date:v.end_date,daily_posts:v.daily_posts,daily_videos:v.daily_videos,platforms:v.platforms,publishing_mode:v.publishing_mode,status:"planning",progress:35,credits_used:20,plan:{summary:typeof plan.summary==="string"?plan.summary:"Campaign plan generated",strategy:typeof plan.strategy==="string"?plan.strategy:"",items:checked.items.length,model:Deno.env.get("GEMINI_AGENT_MODEL")||Deno.env.get("GEMINI_MODEL")||"gemini-3.8-flash"}}).select("id").single();
  if(taskError||!task)throw new Error("task_persistence_failed");taskId=task.id;
  const rows=checked.items.map((item:Record<string,unknown>)=>{const d=new Date(v.start_date+"T00:00:00.000Z");d.setUTCDate(d.getUTCDate()+Number(item.day_offset));const time=typeof item.time==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(item.time)?item.time:"12:00";const scheduled=localTimeToIso(d.toISOString().slice(0,10),time,v.time_zone);return{workspace_id:v.workspace_id,title:String(item.title).trim(),caption:String(item.caption).trim(),hashtags:String(item.hashtags??""),platform:v.platforms,content_type:item.content_type==="video"?"video":"post",status:v.publishing_mode==="approval_required"?"pending_approval":"draft",scheduled_at:scheduled,publishing_mode:v.publishing_mode};});
  const {data:created,error:contentError}=await admin.from("content_items").insert(rows).select("id");
  if(contentError||!created||created.length!==rows.length)throw new Error("content_persistence_failed");insertedIds=created.map((x:Record<string,string>)=>x.id);
  const {error:completeError}=await admin.from("ai_tasks").update({status:"completed",progress:100,completed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",taskId).eq("workspace_id",v.workspace_id);
  if(completeError)throw new Error("task_completion_persistence_failed");
  const summary={task_id:taskId,summary:typeof plan.summary==="string"?plan.summary:"Campaign plan generated",strategy:typeof plan.strategy==="string"?plan.strategy:"",items_created:insertedIds.length,credits_used:20,credits_balance:balanceResult.balance,request_id:v.request_id,mode:v.publishing_mode,execution:"drafts_persisted_no_posts_published"};
  const {error:saveError}=await admin.from("ai_generation_requests").update({status:"succeeded",result:summary,credit_transaction_id:debit.transaction_id,error_code:null,updated_at:new Date().toISOString()}).eq("workspace_id",v.workspace_id).eq("request_id",v.request_id);
  if(saveError)throw new Error("result_persistence_failed");
  return json(summary,200,origin);
 }catch(error){
  if(insertedIds.length)await admin.from("content_items").delete().in("id",insertedIds).eq("workspace_id",v.workspace_id);
  const refunded=await refund(admin,debit.transaction_id);
  if(taskId)await admin.from("ai_tasks").update({status:"failed",error_code:refunded.error?"agent_failure_refund_pending":"agent_failure_refunded",updated_at:new Date().toISOString()}).eq("id",taskId).eq("workspace_id",v.workspace_id);
  await admin.from("ai_generation_requests").update({status:"failed",credit_transaction_id:debit.transaction_id,error_code:refunded.error?"agent_failure_refund_pending":"agent_failure_refunded",updated_at:new Date().toISOString()}).eq("workspace_id",v.workspace_id).eq("request_id",v.request_id);
  return json({error:refunded.error?"agent_failed_refund_pending":"agent_failed_credit_refunded"},502,origin);
 }
});