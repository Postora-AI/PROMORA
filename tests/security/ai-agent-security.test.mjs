import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAllowedAgentOrigin, resolveAgentOrigins, validateAgentItems, validateAgentPayload } from "../../supabase/functions/ai-agent/ai-agent-security.mjs";
import { checkWorkspaceFeatureEntitlement } from "../../supabase/functions/ai-agent/workspace-entitlement.mjs";
const valid={workspace_id:"123e4567-e89b-42d3-a456-426614174000",request_id:"123e4567-e89b-42d3-a456-426614174001",instruction:"Create a two day launch campaign for our cafe",start_date:"2026-12-08",end_date:"2026-12-09",daily_posts:1,daily_videos:1,platforms:"both",publishing_mode:"approval_required",time_zone:"Asia/Dhaka",privacy_acknowledged:true,brand:{name:"Cafe"}};
test("requires explicit privacy acknowledgement",()=>{assert.equal(validateAgentPayload(valid).ok,true);assert.equal(validateAgentPayload({...valid,privacy_acknowledged:false}).reason,"privacy_acknowledgement_required");const{privacy_acknowledged,...rest}=valid;assert.equal(validateAgentPayload(rest).reason,"privacy_acknowledgement_required")});
test("rejects unknown keys, malformed IDs and invalid dates",()=>{assert.equal(validateAgentPayload({...valid,admin:true}).reason,"invalid_payload");assert.equal(validateAgentPayload({...valid,workspace_id:"bad"}).reason,"invalid_workspace_id");assert.equal(validateAgentPayload({...valid,start_date:"2026-02-31"}).reason,"invalid_date_range")});
test("caps campaign length and total generated items",()=>{assert.equal(validateAgentPayload({...valid,end_date:"2027-02-01"}).reason,"date_range_too_large");assert.equal(validateAgentPayload({...valid,end_date:"2027-01-06",daily_posts:5,daily_videos:5}).reason,"campaign_item_limit_exceeded")});
test("rejects invalid timezone and unsupported options",()=>{assert.equal(validateAgentPayload({...valid,time_zone:"Mars/Olympus"}).reason,"invalid_time_zone");assert.equal(validateAgentPayload({...valid,platforms:"tiktok"}).reason,"invalid_campaign_options");assert.equal(validateAgentPayload({...valid,publishing_mode:"instant_publish"}).reason,"invalid_campaign_options")});
test("validates exact daily distribution and strict local times",()=>{const items=[];for(let day=0;day<2;day++)items.push({day_offset:day,content_type:"post",title:"Post "+day,caption:"Useful caption",hashtags:"#cafe",time:"09:30"},{day_offset:day,content_type:"video",title:"Video "+day,caption:"Useful video caption",hashtags:"#cafe",time:"10:00"});assert.equal(validateAgentItems(items,4,2,1,1).ok,true);assert.equal(validateAgentItems([{...items[0],time:"25:00"}],1,1,1,0).reason,"invalid_generated_item");assert.equal(validateAgentItems([items[0],items[0]],2,1,2,0).reason,"duplicate_generated_item")});
test("restricts CORS to configured and PROMORA preview origins",()=>{const allowed=resolveAgentOrigins("https://app.example.com");assert.equal(isAllowedAgentOrigin("https://app.example.com",allowed),true);assert.equal(isAllowedAgentOrigin("https://x.promora-preview.pages.dev",allowed),true);assert.equal(isAllowedAgentOrigin("https://promora-preview.jawadazimkhan.workers.dev",allowed),true);assert.equal(isAllowedAgentOrigin("https://evil.example.com",allowed),false)});
test("AI Agent has exact-true kill switch, correct Staging roles, no nonexistent bulk RPC",()=>{const source=readFileSync(new URL("../../supabase/functions/ai-agent/index.ts",import.meta.url),"utf8");assert.match(source,/PROMORA_AI_GENERATION_ENABLED/);assert.match(source,/workspace_owner\",\"workspace_admin\",\"workspace_member/);assert.match(source,/checkWorkspaceFeatureEntitlement\(admin,auth\.user\.id,v\.workspace_id/);assert.doesNotMatch(source,/recover_stale_ai_generation_requests/);assert.ok(source.indexOf("user.auth.getUser(token)")<source.indexOf("if(!service||!key)"));assert.ok(source.indexOf("if(memberError||!member)")<source.indexOf("if(!service||!key)"))});
test("Agent UI uses active workspace and sends explicit privacy acknowledgement",()=>{const source=readFileSync(new URL("../../src/pages/Agent.tsx",import.meta.url),"utf8");assert.match(source,/useWorkspace\(\)/);assert.match(source,/privacy_acknowledged:\s*privacyAcknowledged/);assert.match(source,/Select a workspace/)});

function fakeEntitlements(userOverride, workspaceOverride, fail = false) {
  return {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        maybeSingle() {
          if (fail) return Promise.resolve({ data: null, error: new Error("lookup_failed") });
          const overrides = table === "user_entitlements"
            ? (userOverride === undefined ? null : { ai_agent: userOverride })
            : (workspaceOverride === undefined ? null : { ai_agent: workspaceOverride });
          return Promise.resolve({ data: overrides ? { feature_overrides: overrides } : null, error: null });
        },
      };
    },
  };
}
test("Staging entitlement adapter applies explicit user/workspace overrides and fails closed on lookup errors", async () => {
  assert.equal((await checkWorkspaceFeatureEntitlement(fakeEntitlements(false, true), "u", "w", "ai_agent")).enabled, false);
  assert.equal((await checkWorkspaceFeatureEntitlement(fakeEntitlements(true, false), "u", "w", "ai_agent")).enabled, true);
  assert.equal((await checkWorkspaceFeatureEntitlement(fakeEntitlements(undefined, false), "u", "w", "ai_agent")).enabled, false);
  assert.equal((await checkWorkspaceFeatureEntitlement(fakeEntitlements(undefined, undefined), "u", "w", "ai_agent")).enabled, true);
  assert.equal((await checkWorkspaceFeatureEntitlement(fakeEntitlements(undefined, undefined, true), "u", "w", "ai_agent")).ok, false);
});
