import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {isAllowedAgentOrigin,resolveAgentOrigins,validateAgentItems,validateAgentPayload} from "../../supabase/functions/ai-agent/ai-agent-security.mjs";

const valid={workspace_id:"123e4567-e89b-42d3-a456-426614174000",request_id:"123e4567-e89b-42d3-a456-426614174001",instruction:"Create a two day launch campaign for our cafe",start_date:"2026-12-08",end_date:"2026-12-09",daily_posts:1,daily_videos:1,platforms:"both",publishing_mode:"approval_required",time_zone:"Asia/Dhaka",brand:{name:"Cafe"}};

test("accepts bounded campaign payload",()=>{const r=validateAgentPayload(valid);assert.equal(r.ok,true);assert.equal(r.value.days,2);});
test("rejects unknown payload keys and invalid UUIDs",()=>{assert.equal(validateAgentPayload({...valid,admin:true}).reason,"invalid_payload");assert.equal(validateAgentPayload({...valid,workspace_id:"not-a-uuid"}).reason,"invalid_workspace_id");assert.equal(validateAgentPayload({...valid,start_date:"2026-02-31"}).reason,"invalid_date_range");});
test("caps campaign length and total generated items",()=>{assert.equal(validateAgentPayload({...valid,end_date:"2027-02-01"}).reason,"date_range_too_large");assert.equal(validateAgentPayload({...valid,end_date:"2027-01-06",daily_posts:5,daily_videos:5}).reason,"campaign_item_limit_exceeded");});
test("rejects invalid timezone",()=>{assert.equal(validateAgentPayload({...valid,time_zone:"Mars/Olympus"}).reason,"invalid_time_zone");});
test("rejects unsupported platform and publishing mode",()=>{assert.equal(validateAgentPayload({...valid,platforms:"tiktok"}).reason,"invalid_campaign_options");assert.equal(validateAgentPayload({...valid,publishing_mode:"instant_publish"}).reason,"invalid_campaign_options");});
test("accepts exact per-day content distribution",()=>{const items=[];for(let day=0;day<2;day++){items.push({day_offset:day,content_type:"post",title:"Post "+day,caption:"Useful caption",hashtags:"#cafe",time:"09:30"},{day_offset:day,content_type:"video",title:"Video "+day,caption:"Useful video caption",hashtags:"#cafe",time:"10:00"});}assert.equal(validateAgentItems(items,4,2,1,1).ok,true);});
test("rejects out-of-range days, duplicate and incorrect daily distribution",()=>{const item={day_offset:0,content_type:"post",title:"Post",caption:"Useful caption",hashtags:"#cafe",time:"09:30"};assert.equal(validateAgentItems([{...item,day_offset:2}],1,2,1,0).reason,"invalid_generated_item");assert.equal(validateAgentItems([item,item],2,1,2,0).reason,"duplicate_generated_item");assert.equal(validateAgentItems([item],1,2,1,0).reason,"generated_daily_distribution_invalid");});
test("allows only configured origins and PROMORA preview subdomains",()=>{const allowed=resolveAgentOrigins("https://app.example.com");assert.equal(isAllowedAgentOrigin("https://app.example.com",allowed),true);assert.equal(isAllowedAgentOrigin("https://x.promora-preview.pages.dev",allowed),true);assert.equal(isAllowedAgentOrigin("https://evil.example.com",allowed),false);assert.equal(isAllowedAgentOrigin("https://app.example.com.evil.test",allowed),false);});

test("AI task update RLS requires the initiating actor and blocks actor-null updates",()=>{const sql=readFileSync(new URL("../../supabase/migrations/20261208043000_ai_agent_actor_update_lockdown.sql",import.meta.url),"utf8");assert.match(sql,/ai_tasks\.actor_id\s*=\s*\(select auth\.uid\(\)\)/i);assert.doesNotMatch(sql,/actor_id\s+is\s+null/i);});


test("AI Agent failures retain a failed task and record refund outcome",()=>{const source=readFileSync(new URL("../../supabase/functions/ai-agent/index.ts",import.meta.url),"utf8");assert.match(source,/status:"failed",error_code:refunded\.error\?"agent_failure_refund_pending":"agent_failure_refunded"/);assert.doesNotMatch(source,/from\("ai_tasks"\)\.delete\(\)\.eq\("id",taskId\)/);});

test("requires a strict local posting time for every generated campaign item",()=>{const item={day_offset:0,content_type:"post",title:"Launch post",caption:"A useful launch caption",hashtags:"#launch",time:"09:30"};assert.equal(validateAgentItems([item],1,1,1,0).ok,true);assert.equal(validateAgentItems([{...item,time:"9:30"}],1,1,1,0).reason,"invalid_generated_item");assert.equal(validateAgentItems([{...item,time:"25:00"}],1,1,1,0).reason,"invalid_generated_item");});

test("uses Gemini structured JSON output for campaign plans",()=>{const source=readFileSync(new URL("../../supabase/functions/ai-agent/index.ts",import.meta.url),"utf8");assert.ok(source.includes('response_format:{type:"text",mime_type:"application/json",schema:'));assert.ok(source.includes('required:["summary","strategy","items"]'));});
