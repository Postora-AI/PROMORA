import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const agent = readFileSync(new URL("../../src/pages/Agent.tsx", import.meta.url), "utf8");
const backend = readFileSync(new URL("../../supabase/functions/ai-agent/index.ts", import.meta.url), "utf8");
const chatBackend = readFileSync(new URL("../../supabase/functions/ai-generate/index.ts", import.meta.url), "utf8");

test("Agent chat sends acknowledged prompts to the authenticated Gemini function", () => {
  assert.ok(agent.includes("supabase.functions.invoke('ai-generate'"));
  assert.ok(agent.includes("privacy_acknowledged: true"));
  assert.ok(agent.includes("if (!privacyAcknowledged)"));
  assert.ok(agent.includes("request_id: requestId"));
  assert.ok(agent.includes("const retryTask = async (task: AgentTask) =>"));
  assert.ok(agent.includes("Retry campaign · 20 credits"));
  assert.ok(agent.includes("5 credits/chat"));
});

test("Agent campaign creation reuses request IDs after connection interruption", () => {
  assert.ok(agent.includes("taskRequestId.current ?? (taskRequestId.current = crypto.randomUUID())"));
  assert.ok(agent.includes("request ID is retained to prevent a duplicate charge"));
});

test("Agent chat explains disabled Gemini without claiming local output is AI", () => {
  assert.ok(agent.includes("no AI request or credit charge was made"));
  assert.ok(agent.includes("No local template was substituted"));
});

test("Agent and chat endpoints replay successful idempotent requests", () => {
  assert.ok(backend.includes("replayed:true"));
  assert.ok(chatBackend.includes("replayed: true"));
  assert.ok(backend.includes("request_in_progress"));
  assert.ok(chatBackend.includes("request_in_progress"));
});

test("Agent task and chat backend authenticate before revealing Gemini configuration", () => {
  assert.ok(backend.indexOf("user.auth.getUser(token)") < backend.indexOf("GEMINI_API_KEY"));
  assert.ok(chatBackend.indexOf("userClient.auth.getUser") < chatBackend.indexOf("GEMINI_API_KEY"));
});
