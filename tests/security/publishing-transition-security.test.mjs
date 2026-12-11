import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../../supabase/migrations/20261207210000_lease_guarded_publishing_transitions.sql", import.meta.url),
  "utf8",
);

test("success transition requires matching active lease and workspace", () => {
  assert.match(migration, /j\.workspace_id = p_workspace_id/i);
  assert.match(migration, /j\.lease_token = p_lease_token/i);
  assert.match(migration, /j\.lease_expires_at > pg_catalog\.now\(\)/i);
  assert.match(migration, /status = 'succeeded'/i);
  assert.match(migration, /status = 'published'/i);
});

test("stale workers cannot mutate jobs after lease replacement", () => {
  assert.match(migration, /if not found then\s+return false/i);
  assert.match(migration, /return 'stale_lease'/i);
  assert.match(migration, /j\.status = 'running'/i);
});

test("failure transition only stores sanitized allowlisted error codes", () => {
  assert.match(migration, /provider_rate_limited[\s\S]*provider_temporary[\s\S]*provider_timeout_ambiguous/i);
  assert.match(migration, /else 'provider_error'/i);
  assert.doesNotMatch(migration, /p_error_detail|p_raw_error|stack_trace/i);
});

test("retry transition is bounded and restricted to transient provider failures", () => {
  assert.match(migration, /j\.attempts < 5/i);
  assert.match(migration, /greatest\(15, least\(p_retry_after_seconds, 3600\)\)/i);
  assert.match(migration, /v_safe_error in \('provider_rate_limited', 'provider_temporary'\)/i);
  assert.doesNotMatch(migration, /v_safe_error in \([^)]*provider_timeout_ambiguous/i);
  assert.match(migration, /else 'failed'/i);
});

test("both transition RPCs are service-role only", () => {
  assert.match(migration, /revoke all on function public\.complete_publishing_job[\s\S]*from authenticated/i);
  assert.match(migration, /grant execute on function public\.complete_publishing_job[\s\S]*to service_role/i);
  assert.match(migration, /revoke all on function public\.fail_publishing_job[\s\S]*from authenticated/i);
  assert.match(migration, /grant execute on function public\.fail_publishing_job[\s\S]*to service_role/i);
});
