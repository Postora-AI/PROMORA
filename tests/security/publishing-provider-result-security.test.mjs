import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../../supabase/migrations/20261207220000_provider_publish_metadata.sql", import.meta.url),
  "utf8",
);

test("provider identity and publication time are persisted", () => {
  assert.match(migration, /provider_post_id text/i);
  assert.match(migration, /provider_permalink text/i);
  assert.match(migration, /published_at timestamptz/i);
  assert.match(migration, /unique index[\s\S]*social_account_id, provider_post_id/i);
});

test("completion requires a real provider post ID and current lease", () => {
  assert.match(migration, /v_provider_id is null/i);
  assert.match(migration, /j\.lease_token = p_lease_token/i);
  assert.match(migration, /j\.lease_expires_at > pg_catalog\.now\(\)/i);
  assert.match(migration, /provider_post_id = v_provider_id/i);
  assert.match(migration, /published_at = pg_catalog\.now\(\)/i);
});

test("provider permalink is bounded and HTTPS Meta-domain constrained", () => {
  assert.match(migration, /length\(v_permalink\) > 2048/i);
  assert.match(migration, /!~ '\^https:\/\//i);
});

test("completion RPC is service-role only", () => {
  assert.match(migration, /revoke all on function public\.complete_publishing_job[\s\S]*from authenticated/i);
  assert.match(migration, /grant execute on function public\.complete_publishing_job[\s\S]*to service_role/i);
});
