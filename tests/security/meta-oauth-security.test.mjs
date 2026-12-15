import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import {decryptMetaToken,encryptMetaToken,extractMetaCandidates,extractUnifiedInstagramCandidates,generateOAuthState,hashOAuthState,isSafeMetaCallbackUri,isSafeMetaRedirectUri,isValidCandidateSelection,isValidMetaConfigId,isValidMetaDisconnectPayload,isValidMetaGraphVersion,resolveMetaReturnUrl,validateMetaStartPayload} from "../../supabase/functions/meta-oauth/meta-security.mjs";
const key=Buffer.alloc(32,7).toString("base64");
test("OAuth state is random and SHA-256 hashed",async()=>{const s=generateOAuthState(webcrypto);assert.match(s,/^[A-Za-z0-9_-]{43}$/);assert.equal(await hashOAuthState(s,webcrypto),await hashOAuthState(s,webcrypto));await assert.rejects(()=>hashOAuthState("weak",webcrypto));});
test("AES-256-GCM round-trips and randomizes IV",async()=>{const a=await encryptMetaToken("token",key,webcrypto),b=await encryptMetaToken("token",key,webcrypto);assert.notEqual(a,b);assert.equal(await decryptMetaToken(a,key,webcrypto),"token");});
test("AES-GCM rejects tampering and wrong keys",async()=>{const e=await encryptMetaToken("secret",key,webcrypto),[v,i,c]=e.split("."),bad=(c[0]==="A"?"B":"A")+c.slice(1);await assert.rejects(()=>decryptMetaToken([v,i,bad].join("."),key,webcrypto));await assert.rejects(()=>decryptMetaToken(e,Buffer.alloc(32,8).toString("base64"),webcrypto));});
test("Meta OAuth allowlist includes the exact Preview Worker origin without broadening wildcard access",()=>{\n  const source = readFileSync(new URL("../../supabase/functions/meta-oauth/index.ts", import.meta.url), "utf8");\n  assert.match(source, /https:\\/\\/promora-preview\\.jawadazimkhan\\.workers\\.dev/);\n  assert.match(source, /origins\\.has\\(origin\\)/);\n  assert.doesNotMatch(source, /Access-Control-Allow-Origin[^\\n]*\\*/);\n});\n\ntest("Graph version and redirect URIs are strict",()=>{const o=new Set(["https://promora-preview.pages.dev"]);assert.equal(isValidMetaGraphVersion("v23.0"),true);assert.equal(isValidMetaGraphVersion("v23/path"),false);assert.equal(isSafeMetaRedirectUri("https://promora-preview.pages.dev/app/accounts",o),true);assert.equal(isSafeMetaRedirectUri("https://promora-preview.pages.dev.attacker.test/app/accounts",o),false);assert.equal(isSafeMetaCallbackUri("https://nppeoxaamraysxxrgiak.supabase.co/functions/v1/meta-oauth/callback","https://nppeoxaamraysxxrgiak.supabase.co"),true);assert.equal(isSafeMetaCallbackUri("https://attacker.test/functions/v1/meta-oauth/callback","https://nppeoxaamraysxxrgiak.supabase.co"),false);});
test("OAuth start validates platform and workspace",()=>{const w="00000000-0000-4000-8000-000000000001";assert.equal(validateMetaStartPayload({action:"start",workspace_id:w,platform:"facebook"}).ok,true);assert.equal(validateMetaStartPayload({action:"start",workspace_id:w,platform:"invalid"}).ok,false);});
test("Page discovery filters malformed rows and returns requested platform",()=>{const p={data:[{id:"123",name:"Studio",access_token:"A".repeat(30),instagram_business_account:{id:"987",username:"studio"}},{id:"bad",access_token:"A".repeat(30)}]};assert.deepEqual(extractMetaCandidates(p,"facebook").map(x=>x.candidate_id),["facebook:123"]);assert.deepEqual(extractMetaCandidates(p,"instagram").map(x=>x.candidate_id),["instagram:987"]);});
test("Selection requires UUID session and numeric candidate",()=>{const s="00000000-0000-4000-8000-000000000001";assert.equal(isValidCandidateSelection({action:"select",session_id:s,candidate_id:"facebook:123"}),true);assert.equal(isValidCandidateSelection({action:"select",session_id:s,candidate_id:"instagram:bad"}),false);});

test("Meta callback always has a safe frontend return URL",()=>{
  const allowed=new Set(["https://promora-preview.pages.dev"]);
  assert.equal(resolveMetaReturnUrl("",allowed),"https://promora-preview.pages.dev/app/accounts");
  assert.equal(resolveMetaReturnUrl("https://attacker.test/app/accounts",allowed),"https://promora-preview.pages.dev/app/accounts");
  assert.equal(resolveMetaReturnUrl("https://promora-preview.pages.dev/app/accounts",allowed),"https://promora-preview.pages.dev/app/accounts");
  assert.equal(resolveMetaReturnUrl("",new Set()),"https://promora-preview.pages.dev/app/accounts");
});

test("Meta disconnect requires a UUID account id and rejects extra fields",()=>{
  const id="00000000-0000-4000-8000-000000000001";
  assert.equal(isValidMetaDisconnectPayload({action:"disconnect",social_account_id:id}),true);
  assert.equal(isValidMetaDisconnectPayload({action:"disconnect",social_account_id:"not-a-uuid"}),false);
  assert.equal(isValidMetaDisconnectPayload({action:"disconnect",social_account_id:id,workspace_id:id}),false);
});

test("Meta account selection is atomically one-time and rejects session replay",()=>{
  const source = readFileSync(new URL("../../supabase/functions/meta-oauth/index.ts", import.meta.url), "utf8");
  const migration = readFileSync(new URL("../../supabase/migrations/20261207180000_meta_oauth_selection_once.sql", import.meta.url), "utf8");
  assert.match(migration, /selection_claimed_at timestamptz/i);
  assert.match(source, /\.is\("selection_claimed_at",null\)/);
  assert.match(source, /selection_claimed_at:new Date\(\)\.toISOString\(\)/);
  assert.match(source, /oauth_selection_already_used/);
  assert.match(source, /account_save_failed_reconnect_required/);
});


test("Meta disconnect remains available when OAuth provider settings are unavailable",()=>{
  const source = readFileSync(new URL("../../supabase/functions/meta-oauth/index.ts", import.meta.url), "utf8");
  assert.match(source, /const supabaseConfigured = \(\) =>/);
  assert.match(source, /action===\"disconnect\"\) \{\s*if\(!supabaseConfigured\(\)\)/);
  assert.match(source, /action===\"candidates\"\) \{\s*if\(!tokenCryptoConfigured\(\)\)/);
  assert.match(source, /action===\"start\"\) \{\s*if\(!configured\(\)\)/);
  assert.doesNotMatch(source, /if\(!configured\(\)\)return response\(\{error:\"meta_oauth_not_configured\"\},503,origin\);\s*const len=/);
});


test("Instagram Unified Login accepts only numeric configuration identifiers",()=>{
  assert.equal(isValidMetaConfigId("1514770900751933"),true);
  assert.equal(isValidMetaConfigId("12345"),true);
  assert.equal(isValidMetaConfigId("1514770900751933x"),false);
  assert.equal(isValidMetaConfigId(""),false);
  assert.equal(isValidMetaConfigId(null),false);
});

test("Unified Login discovers only assigned Instagram assets and retains the system-user token",()=>{
  const token="system-user-token-".padEnd(32,"x");
  const payload={data:[
    {id:"987654321",username:"promora"},
    {id:"bad-id",username:"invalid"},
    {id:"123456789",username:"@brand"},
  ]};
  const result=extractUnifiedInstagramCandidates(payload,token);
  assert.deepEqual(result.map(x=>x.candidate_id),["instagram:987654321","instagram:123456789"]);
  assert.equal(result[0].display_name,"@promora");
  assert.equal(result[1].display_name,"@brand");
  assert.equal(result[0].access_token,token);
  assert.equal(result[0].page_id,undefined);
  assert.deepEqual(extractUnifiedInstagramCandidates({data:[{id:"123"}]},"short"),[]);
  assert.deepEqual(extractUnifiedInstagramCandidates({data:"invalid"},token),[]);
});

test("Instagram OAuth uses config_id without legacy scopes and discovers assigned assets",()=>{
  const source=readFileSync(new URL("../../supabase/functions/meta-oauth/index.ts",import.meta.url),"utf8");
  assert.match(source,/META_INSTAGRAM_LOGIN_CONFIG_ID/);
  assert.match(source,/u\.searchParams\.set\("config_id",instagramConfigId\)/);
  assert.match(source,/u\.searchParams\.set\("override_default_response_type","true"\)/);
  assert.match(source,/me\/assigned_instagram_accounts/);
  assert.match(source,/extractUnifiedInstagramCandidates\(assigned,exchanged\.access_token\)/);
  assert.match(source,/if\(s\.platform==="instagram"\)/);
  assert.match(source,/if\(v\.value\.platform==="instagram"\)/);
});

test("Instagram publishing consumes the encrypted account token reference, not a Page token",()=>{
  const source=readFileSync(new URL("../../supabase/functions/publishing-worker/index.ts",import.meta.url),"utf8");
  assert.match(source,/from\("social_token_vault"\)/);
  assert.match(source,/decryptMetaToken\(data\.encrypted_token/);
  assert.match(source,/publishInstagram\(account, token, content, media\)/);
  assert.doesNotMatch(source,/account\.page_access_token/);
});


test("Instagram candidate API returns metadata only and never returns the access token",()=>{
  const source=readFileSync(new URL("../../supabase/functions/meta-oauth/index.ts",import.meta.url),"utf8");
  assert.match(source,/candidates:list\.map\(\(x:Record<string,string>\)=>\(\{candidate_id:x\.candidate_id,platform:x\.platform,external_account_id:x\.external_account_id,display_name:x\.display_name,page_id:x\.page_id\}\)\)/);
  assert.match(source,/encryptMetaToken\(item\.access_token,env\("META_TOKEN_ENCRYPTION_KEY"\)\)/);
  assert.match(source,/p_encrypted_token:encrypted/);
});

test("Instagram Unified Login config is checked before creating an OAuth session",()=>{
  const source=readFileSync(new URL("../../supabase/functions/meta-oauth/index.ts",import.meta.url),"utf8");
  const start=source.slice(source.indexOf("async function start"),source.indexOf("async function callback"));
  assert.ok(start.indexOf("isValidMetaConfigId(instagramConfigId)") < start.indexOf("from(\"meta_oauth_sessions\").insert"));
  const instagramBranch=start.slice(start.indexOf('if(v.value.platform==="instagram")'),start.indexOf("} else {"));
  assert.match(instagramBranch,/config_id/);
  assert.doesNotMatch(instagramBranch,/searchParams\.set\("scope"/);
});
