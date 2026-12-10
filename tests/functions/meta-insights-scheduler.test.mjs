import test from "node:test";
import assert from "node:assert/strict";
import { buildSyncRequestBody, parseSyncPageResult, resolveReleaseCursor } from "../../supabase/functions/meta-insights-scheduler/meta-insights-scheduler-core.mjs";

test("scheduler starts at the first keyset page and resumes with a validated cursor", () => {
  assert.deepEqual(buildSyncRequestBody(null, 25), { page_size: 25 });
  const cursor = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  assert.deepEqual(buildSyncRequestBody(cursor, 25), { after_account_id: cursor, page_size: 25 });
  assert.throws(() => buildSyncRequestBody("not-a-uuid", 25), /invalid_scheduler_cursor/);
  assert.throws(() => buildSyncRequestBody(null, 101), /invalid_scheduler_page_size/);
});

test("scheduler accepts a bounded page result and preserves continuation", () => {
  const cursor = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  assert.deepEqual(parseSyncPageResult({
    accounts: 25, observations: 80, failed_accounts: 1, next_account_cursor: cursor,
  }), { accounts: 25, observations: 80, failedAccounts: 1, nextCursor: cursor });
  assert.deepEqual(parseSyncPageResult({
    accounts: 0, observations: 0, failed_accounts: 0, next_account_cursor: null,
  }), { accounts: 0, observations: 0, failedAccounts: 0, nextCursor: null });
  assert.throws(() => parseSyncPageResult({ accounts: -1, observations: 0, next_account_cursor: null }), /invalid_sync_response/);
  assert.throws(() => parseSyncPageResult({ accounts: 1, observations: 0, next_account_cursor: "bad" }), /invalid_sync_response/);
});

test("scheduler never advances the durable cursor when progress persistence fails", () => {
  const persisted = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const candidate = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  assert.equal(resolveReleaseCursor(persisted, candidate, false), persisted);
  assert.equal(resolveReleaseCursor(persisted, candidate, true), candidate);
  assert.equal(resolveReleaseCursor(null, candidate, false), null);
});
