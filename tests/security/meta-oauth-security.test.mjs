import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import {decryptMetaToken,encryptMetaToken,extractMetaCandidates,generateOAuthState,hashOAuthState,isSafeMetaCallbackUri,isSafeMetaRedirectUri,isValidCandidateSelection,isValidMetaDisconnectPayload,isValidMetaGraphVersion,resolveMetaReturnUrl,validateMetaStartPayload} from "../../supabase/functions/meta-oauth/meta-security.mjs";
const key=Buffer.alloc(32,7).toString("base64");
test("OAuth state is random and SHA-256 hashed",async()=>{const s=generateOAuthState(webcrypto);assert.match(s,/^[A-Za-z0-9_-]{43}$/);assert.equal(await hashOAuthState(s,webcrypto),await hashOAuthState(s,webcrypto));await assert.rejects(()=>hashOAuthState("weak",webcrypto));});
test("AES-256-GCM round-trips and randomizes IV",async()=>{const a=await encryptMetaToken("token",key,webcrypto),b=await encryptMetaToken("token",key,webcrypto);assert.notEqual(a,b);assert.equal(await decryptMetaToken(a,key,webcrypto),"token");});
test("AES-GCM rejects tampering and wrong keys",async()=>{const e=await encryptMetaToken("secret",key,webcrypto),[v,i,c]=e.split("."),bad=(c[0]==="A"?"B":"A")+c.slice(1);await assert.rejects(()=>decryptMetaToken([v,i,bad].join("."),key,webcrypto));await assert.rejects(()=>decryptMetaToken(e,Buffer.alloc(32,8).toString("base64"),webcrypto));});
test("Graph version and redirect URIs are strict",()=>{const o=new Set(["https://promora-preview.pages.dev"]);assert.equal(isValidMetaGraphVersion("v23.0"),true);assert.equal(isValidMetaGraphVersion("v23/path"),false);assert.equal(isSafeMetaRedirectUri("https://promora-preview.pages.dev/app/accounts",o),true);assert.equal(isSafeMetaRedirectUri("https://promora-preview.pages.dev.attacker.test/app/accounts",o),false);assert.equal(isSafeMetaCallbackUri("https://nppeoxaamraysxxrgiak.supabase.co/functions/v1/meta-oauth/callback","https://nppeoxaamraysxxrgiak.supabase.co"),true);assert.equal(isSafeMetaCallbackUri("https://attacker.test/functions/v1/meta-oauth/callback","https://nppeoxaamraysxxrgiak.supabase.co"),false);});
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

test("Meta UI displays the same permissions requested by the server OAuth flow",()=>{
  const frontend=readFileSync(new URL("../../src/pages/AccountsAnalytics.tsx",import.meta.url),"utf8");
  const backend=readFileSync(new URL("../../supabase/functions/meta-oauth/index.ts",import.meta.url),"utf8");
  assert.match(frontend,/perms: \['pages_show_list', 'pages_read_engagement', 'pages_manage_posts'\]/);
  assert.match(frontend,/perms: \['pages_show_list', 'pages_read_engagement', 'instagram_basic', 'instagram_content_publish'\]/);
  assert.match(backend,/\["pages_show_list","pages_read_engagement","instagram_basic","instagram_content_publish"\]/);
  assert.match(backend,/\["pages_show_list","pages_read_engagement","pages_manage_posts"\]/);
});
