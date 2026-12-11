import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const agent = readFileSync(new URL("../../src/pages/Agent.tsx", import.meta.url), "utf8");
const store = readFileSync(new URL("../../src/lib/store.tsx", import.meta.url), "utf8");
test("campaign builder invokes the authenticated ai-agent Edge Function", () => {
  assert.ok(agent.includes("supabase.functions.invoke('ai-agent'"));
  assert.ok(agent.includes('workspace_id: workspaceId'));
  assert.ok(agent.includes('request_id: crypto.randomUUID()'));
  assert.ok(agent.includes('time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone'));
});
test("agent chat invokes live ai-generate and does not claim a local preview is real", () => {
  assert.ok(agent.includes("supabase.functions.invoke('ai-generate'"));
  assert.ok(agent.includes('No local preview was substituted for a real task'));
});
test("workspace access is membership-scoped and requires explicit selection", () => {
  assert.ok(agent.includes("from('workspace_members')"));
  assert.ok(agent.includes('Select a workspace'));
  assert.ok(agent.includes("saved && options.some(option => option.id === saved) ? saved : ''"));
});
test("task model tracks the server actor and failed task state", () => {
  assert.ok(store.includes('actorId?: string'));
  assert.ok(store.includes("'Failed'"));
});

test("AI functions accept the actual Staging workspace_members role enum", () => {
  const agentFunction = readFileSync(new URL("../../supabase/functions/ai-agent/index.ts", import.meta.url), "utf8");
  const generateFunction = readFileSync(new URL("../../supabase/functions/ai-generate/index.ts", import.meta.url), "utf8");
  assert.ok(agentFunction.includes('["workspace_owner","workspace_admin","workspace_member"]'));
  assert.ok(generateFunction.includes('["workspace_owner", "workspace_admin", "workspace_member"]'));
  assert.ok(!agentFunction.includes('"member"'));
  assert.ok(!generateFunction.includes('"member"'));
});

test("AI provider configuration is not disclosed before authentication and workspace membership", () => {
  const agentFunction = readFileSync(new URL("../../supabase/functions/ai-agent/index.ts", import.meta.url), "utf8");
  const generateFunction = readFileSync(new URL("../../supabase/functions/ai-generate/index.ts", import.meta.url), "utf8");
  assert.ok(agentFunction.indexOf("user.auth.getUser(token)") < agentFunction.indexOf("if(!service||!key)"));
  assert.ok(agentFunction.indexOf("if(memberError||!member)") < agentFunction.indexOf("if(!service||!key)"));
  assert.ok(generateFunction.indexOf("userClient.auth.getUser") < generateFunction.indexOf("if (!serviceRoleKey || !geminiApiKey)"));
  assert.ok(generateFunction.indexOf("if (membershipError || !membership)") < generateFunction.indexOf("if (!serviceRoleKey || !geminiApiKey)"));
});
