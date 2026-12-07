import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../../supabase/migrations/20261207200000_publishing_approval_retry_guards.sql", import.meta.url),
  "utf8",
);

test("publishing claims are service-role only and atomic", () => {
  assert.match(migration, /request\.jwt\.claim\.role[\s\S]*service_role_required/i);
  assert.match(migration, /for update of j skip locked/i);
  assert.match(migration, /grant execute[\s\S]*to service_role/i);
  assert.match(migration, /revoke all[\s\S]*from authenticated/i);
});

test("publishing requires scheduled content and connected same-workspace account", () => {
  assert.match(migration, /c\.status = 'scheduled'/i);
  assert.match(migration, /a\.status = 'connected'/i);
  assert.match(migration, /a\.workspace_id = j\.workspace_id/i);
});

test("approval-required content uses the latest client review decision", () => {
  assert.match(migration, /c\.publishing_mode <> 'approval_required'/i);
  assert.match(migration, /a\.publishing_mode <> 'approval_required'/i);
  assert.match(migration, /from public\.content_reviews as r/i);
  assert.match(migration, /order by r\.created_at desc, r\.id desc/i);
  assert.match(migration, /\) = 'approved'/i);
});

test("media must belong to the job workspace", () => {
  assert.match(migration, /left join public\.media_assets as m/i);
  assert.match(migration, /m\.workspace_id = j\.workspace_id/i);
  assert.match(migration, /c\.media_asset_id is null or m\.id is not null/i);
});

test("expired jobs stop retrying after five attempts", () => {
  assert.match(migration, /j\.attempts >= 5/i);
  assert.match(migration, /j\.attempts < 5/i);
  assert.match(migration, /status = 'failed'/i);
  assert.match(migration, /completed_at = pg_catalog\.now\(\)/i);
  assert.match(migration, /update public\.content_items as c[\s\S]*status = 'failed'[\s\S]*retry_limit_exceeded/i);
});
