import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { decryptMetaToken, encryptMetaToken, extractMetaCandidates, extractUnifiedInstagramCandidates, generateOAuthState, hashOAuthState, isSafeMetaCallbackUri, isSafeMetaRedirectUri, isValidCandidateSelection, isValidMetaConfigId, isValidMetaDisconnectPayload, isValidMetaGraphVersion, resolveMetaReturnUrl, validateMetaStartPayload } from "./meta-security.mjs";

const env = (k: string) => Deno.env.get(k) ?? "";
const origins = new Set([...(env("PROMORA_ALLOWED_ORIGINS") || "https://promora-preview.pages.dev").split(",").map(v=>v.trim()).filter(Boolean), "https://promora-preview.jawadazimkhan.workers.dev"]);
const response = (body: unknown, status: number, origin: string | null) => {
  const h: Record<string,string> = {"Content-Type":"application/json","Cache-Control":"no-store","Pragma":"no-cache","Referrer-Policy":"no-referrer","Vary":"Origin","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
  if (origin && (origins.has(origin) || /^https:\/\/[a-z0-9-]+\.promora-preview\.pages\.dev$/i.test(origin))) h["Access-Control-Allow-Origin"] = origin;
  return new Response(JSON.stringify(body),{status,headers:h});
};
const redirect = (status: string, session?: string) => {
  const returnUrl = resolveMetaReturnUrl(env("META_FRONTEND_RETURN_URL"), origins);
  const u = new URL(returnUrl);
  u.searchParams.set("meta_oauth",status);
  if (session) u.searchParams.set("meta_session",session);
  return new Response(null,{status:303,headers:{Location:u.toString(),"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
};
const admin = () => createClient(env("SUPABASE_URL"),env("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});
const user = (token:string) => createClient(env("SUPABASE_URL"),env("SUPABASE_ANON_KEY"),{global:{headers:{Authorization:"Bearer "+token}},auth:{persistSession:false,autoRefreshToken:false}});
const bearer = (r:Request) => r.headers.get("Authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1] ?? null;
const supabaseConfigured = () => ["SUPABASE_URL","SUPABASE_ANON_KEY","SUPABASE_SERVICE_ROLE_KEY"].every(k=>!!env(k));
const tokenCryptoConfigured = () => supabaseConfigured() && !!env("META_TOKEN_ENCRYPTION_KEY");
const configured = () => tokenCryptoConfigured() && ["META_APP_ID","META_APP_SECRET","META_GRAPH_API_VERSION","META_REDIRECT_URI","META_FRONTEND_RETURN_URL"].every(k=>!!env(k)) && isValidMetaGraphVersion(env("META_GRAPH_API_VERSION")) && isSafeMetaCallbackUri(env("META_REDIRECT_URI"),env("SUPABASE_URL")) && isSafeMetaRedirectUri(env("META_FRONTEND_RETURN_URL"),origins);
async function authUser(token:string) {
  const {data,error}=await user(token).auth.getUser(token);
  return error ? null : data.user;
}
async function canManage(token:string,workspace:string,userId:string) {
  const {data,error}=await user(token).from("workspace_members").select("role").eq("workspace_id",workspace).eq("user_id",userId).maybeSingle();
  return !error && !!data && ["workspace_owner","workspace_admin"].includes(data.role);
}
async function graph(path:string,params:Record<string,string>) {
  const u=new URL("https://graph.facebook.com/"+env("META_GRAPH_API_VERSION")+"/"+path);
  for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
  const r=await fetch(u,{signal:AbortSignal.timeout(15000)});
  const d=await r.json().catch(()=>null);
  if(!r.ok || !d || d.error)throw new Error("provider_error");
  return d;
}
async function start(r:Request,p:unknown) {
  const token=bearer(r); if(!token)return response({error:"unauthorized"},401,r.headers.get("origin"));
  const v=validateMetaStartPayload(p); if(!v.ok)return response({error:v.reason},400,r.headers.get("origin"));
  const actor=await authUser(token); if(!actor)return response({error:"unauthorized"},401,r.headers.get("origin"));
  if(!await canManage(token,v.value.workspace_id,actor.id))return response({error:"workspace_admin_permission_required"},403,r.headers.get("origin"));
  const instagramConfigId=env("META_INSTAGRAM_LOGIN_CONFIG_ID");
  if(v.value.platform==="instagram" && !isValidMetaConfigId(instagramConfigId))
    return response({error:"instagram_unified_login_not_configured"},503,r.headers.get("origin"));
  const state=generateOAuthState(), stateHash=await hashOAuthState(state);
  const {error}=await admin().from("meta_oauth_sessions").insert({state_hash:stateHash,actor_id:actor.id,workspace_id:v.value.workspace_id,platform:v.value.platform,expires_at:new Date(Date.now()+600000).toISOString()});
  if(error)return response({error:"oauth_session_create_failed"},503,r.headers.get("origin"));
  const u=new URL("https://www.facebook.com/"+env("META_GRAPH_API_VERSION")+"/dialog/oauth");
  u.searchParams.set("client_id",env("META_APP_ID"));u.searchParams.set("redirect_uri",env("META_REDIRECT_URI"));u.searchParams.set("state",state);u.searchParams.set("response_type","code");
  if(v.value.platform==="instagram") {
    // Unified Login configuration owns the exact permission and asset grant.
    // Do not send legacy scope parameters or request unrelated Meta products.
    u.searchParams.set("config_id",instagramConfigId);
    u.searchParams.set("override_default_response_type","true");
  } else {
    const scopes=["pages_show_list","pages_read_engagement","pages_manage_posts"];
    u.searchParams.set("scope",scopes.join(","));
  }
  return response({authorization_url:u.toString()},200,r.headers.get("origin"));
}
async function callback(r:Request) {
  const u=new URL(r.url), state=u.searchParams.get("state")??"", code=u.searchParams.get("code")??"";
  if(!state || !code || u.searchParams.has("error"))return redirect("denied");
  if(!configured())return redirect("not_configured");
  let hash:string;try{hash=await hashOAuthState(state)}catch{return redirect("invalid_state")}
  const db=admin();
  const {data:s}=await db.from("meta_oauth_sessions").select("id,actor_id,workspace_id,platform,expires_at,consumed_at").eq("state_hash",hash).maybeSingle();
  if(!s || s.consumed_at || new Date(s.expires_at).getTime()<=Date.now())return redirect("invalid_state");
  const {data:claimed,error:claimError}=await db.from("meta_oauth_sessions").update({consumed_at:new Date().toISOString(),expires_at:new Date(Date.now()+600000).toISOString()}).eq("id",s.id).is("consumed_at",null).gt("expires_at",new Date().toISOString()).select("id").maybeSingle();
  if(claimError || !claimed)return redirect("invalid_state");
  try {
    const exchanged=await graph("oauth/access_token",{client_id:env("META_APP_ID"),client_secret:env("META_APP_SECRET"),redirect_uri:env("META_REDIRECT_URI"),code});
    if(typeof exchanged.access_token!=="string")throw new Error("bad_token");
    let candidates:Record<string,string>[];
    if(s.platform==="instagram") {
      // Unified Login code exchange returns the Business Integration System
      // User token. Discover only Instagram assets explicitly assigned to it.
      const assigned=await graph("me/assigned_instagram_accounts",{fields:"id,username",access_token:exchanged.access_token,limit:"100"});
      candidates=extractUnifiedInstagramCandidates(assigned,exchanged.access_token);
    } else {
      const long=await graph("oauth/access_token",{grant_type:"fb_exchange_token",client_id:env("META_APP_ID"),client_secret:env("META_APP_SECRET"),fb_exchange_token:exchanged.access_token});
      const userToken=typeof long.access_token==="string"?long.access_token:exchanged.access_token;
      const pages=await graph("me/accounts",{fields:"id,name,access_token,instagram_business_account{id,username}",access_token:userToken,limit:"100"});
      candidates=extractMetaCandidates(pages,s.platform);
    }
    if(!candidates.length)return redirect("no_accounts");
    const ciphertext=await encryptMetaToken(JSON.stringify(candidates),env("META_TOKEN_ENCRYPTION_KEY"));
    const {error}=await db.from("meta_oauth_sessions").update({candidates_ciphertext:ciphertext}).eq("id",s.id);
    if(error)throw new Error("candidate_store_failed");
    return redirect("select_account",s.id);
  } catch { return redirect("provider_error"); }
}
async function candidates(r:Request,p:Record<string,unknown>) {
  const token=bearer(r);if(!token || typeof p.session_id!=="string")return response({error:"invalid_request"},400,r.headers.get("origin"));
  const actor=await authUser(token);if(!actor)return response({error:"unauthorized"},401,r.headers.get("origin"));
  const {data:s}=await admin().from("meta_oauth_sessions").select("id,actor_id,workspace_id,expires_at,consumed_at,candidates_ciphertext").eq("id",p.session_id).maybeSingle();
  if(!s || s.actor_id!==actor.id || !s.consumed_at || new Date(s.expires_at).getTime()<=Date.now() || !s.candidates_ciphertext)return response({error:"oauth_session_expired"},404,r.headers.get("origin"));
  if(!await canManage(token,s.workspace_id,actor.id))return response({error:"workspace_access_denied"},403,r.headers.get("origin"));
  try {
    const list=JSON.parse(await decryptMetaToken(s.candidates_ciphertext,env("META_TOKEN_ENCRYPTION_KEY")));
    return response({candidates:list.map((x:Record<string,string>)=>({candidate_id:x.candidate_id,platform:x.platform,external_account_id:x.external_account_id,display_name:x.display_name,page_id:x.page_id}))},200,r.headers.get("origin"));
  } catch{return response({error:"candidate_data_unavailable"},503,r.headers.get("origin"))}
}
async function disconnect(r:Request,p:unknown) {
  const token=bearer(r);
  if(!token || !isValidMetaDisconnectPayload(p))return response({error:"invalid_request"},400,r.headers.get("origin"));
  const actor=await authUser(token);
  if(!actor)return response({error:"unauthorized"},401,r.headers.get("origin"));
  const db=admin();
  const {data:account,error:lookupError}=await db.from("social_accounts")
    .select("id,workspace_id,platform").eq("id",p.social_account_id).maybeSingle();
  if(lookupError || !account || !["facebook","instagram"].includes(account.platform))
    return response({error:"social_account_not_found"},404,r.headers.get("origin"));
  if(!await canManage(token,account.workspace_id,actor.id))
    return response({error:"workspace_admin_permission_required"},403,r.headers.get("origin"));
  const {data:disconnected,error}=await db.rpc("disconnect_meta_social_account",{
    p_workspace_id:account.workspace_id,p_social_account_id:account.id,
  });
  if(error || disconnected!==true)return response({error:"disconnect_failed"},503,r.headers.get("origin"));
  return response({disconnected:true,account:{id:account.id,platform:account.platform}},200,r.headers.get("origin"));
}
async function select(r:Request,p:unknown) {
  const token=bearer(r);if(!token || !isValidCandidateSelection(p))return response({error:"invalid_request"},400,r.headers.get("origin"));
  const actor=await authUser(token);if(!actor)return response({error:"unauthorized"},401,r.headers.get("origin"));
  const db=admin();
  const {data:session}=await db.from("meta_oauth_sessions").select("id,actor_id,workspace_id,platform,expires_at,consumed_at,selection_claimed_at,candidates_ciphertext").eq("id",p.session_id).maybeSingle();
  if(!session || session.actor_id!==actor.id || !session.consumed_at || new Date(session.expires_at).getTime()<=Date.now() || !session.candidates_ciphertext)return response({error:"oauth_session_expired"},404,r.headers.get("origin"));
  if(session.selection_claimed_at)return response({error:"oauth_selection_already_used"},409,r.headers.get("origin"));
  if(!await canManage(token,session.workspace_id,actor.id))return response({error:"workspace_access_denied"},403,r.headers.get("origin"));
  let list:Record<string,string>[];try{list=JSON.parse(await decryptMetaToken(session.candidates_ciphertext,env("META_TOKEN_ENCRYPTION_KEY")))}catch{return response({error:"candidate_data_unavailable"},503,r.headers.get("origin"))}
  const item=list.find(x=>x.candidate_id===p.candidate_id && x.platform===session.platform);
  if(!item)return response({error:"candidate_not_found"},404,r.headers.get("origin"));
  // Atomically claim the selection so a replay or concurrent request cannot
  // reuse the same OAuth session to rotate the stored provider token.
  const {data:claimed,error:claimError}=await db.from("meta_oauth_sessions")
    .update({selection_claimed_at:new Date().toISOString()})
    .eq("id",session.id).eq("actor_id",actor.id).is("selection_claimed_at",null)
    .gt("expires_at",new Date().toISOString()).select("id").maybeSingle();
  if(claimError || !claimed)return response({error:"oauth_selection_already_used"},409,r.headers.get("origin"));
  const encrypted=await encryptMetaToken(item.access_token,env("META_TOKEN_ENCRYPTION_KEY"));
  const {data:accountId,error:saveError}=await db.rpc("save_meta_social_account",{
    p_workspace_id:session.workspace_id,p_platform:item.platform,
    p_external_account_id:item.external_account_id,p_display_name:item.display_name,
    p_encrypted_token:encrypted,
  });
  if(saveError || typeof accountId!=="string")return response({error:"account_save_failed_reconnect_required"},503,r.headers.get("origin"));
  return response({connected:true,account:{id:accountId,platform:item.platform,display_name:item.display_name,external_account_id:item.external_account_id}},200,r.headers.get("origin"));
}
Deno.serve(async r=>{
  const origin=r.headers.get("origin");
  if(origin && !origins.has(origin) && !/^https:\/\/[a-z0-9-]+\.promora-preview\.pages\.dev$/i.test(origin))return response({error:"origin_not_allowed"},403,null);
  if(r.method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":origin??"","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"}});
  if(r.method==="GET" && new URL(r.url).pathname.endsWith("/callback"))return await callback(r);
  if(r.method!=="POST")return response({error:"method_not_allowed"},405,origin);
  const len=Number(r.headers.get("content-length")??"0");if(Number.isFinite(len)&&len>4096)return response({error:"payload_too_large"},413,origin);
  let p:unknown;try{p=await r.json()}catch{return response({error:"invalid_json"},400,origin)}
  if(new TextEncoder().encode(JSON.stringify(p)).length>4096)return response({error:"payload_too_large"},413,origin);
  if(p && typeof p==="object" && (p as Record<string,unknown>).action==="start") {
    if(!configured())return response({error:"meta_oauth_not_configured"},503,origin);
    return await start(r,p);
  }
  if(p && typeof p==="object" && (p as Record<string,unknown>).action==="candidates") {
    if(!tokenCryptoConfigured())return response({error:"meta_oauth_not_configured"},503,origin);
    return await candidates(r,p as Record<string,unknown>);
  }
  if(p && typeof p==="object" && (p as Record<string,unknown>).action==="select") {
    if(!tokenCryptoConfigured())return response({error:"meta_oauth_not_configured"},503,origin);
    return await select(r,p);
  }
  if(p && typeof p==="object" && (p as Record<string,unknown>).action==="disconnect") {
    if(!supabaseConfigured())return response({error:"meta_oauth_not_configured"},503,origin);
    return await disconnect(r,p);
  }
  return response({error:"invalid_action"},400,origin);
});
