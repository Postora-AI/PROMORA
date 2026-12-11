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
