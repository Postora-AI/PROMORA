import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../../supabase/functions/publishing-worker/index.ts", import.meta.url), "utf8");
const ambiguousLeaseMigration = await readFile(new URL("../../supabase/migrations/20261208010000_terminal_ambiguous_publish_failure.sql", import.meta.url), "utf8");

describe("publishing worker safety contract", () => {
  it("uses atomic database claim and lease-guarded completion", () => {
    assert.match(source, /claim_due_publishing_jobs/);
    assert.match(source, /get_publishing_worker_secret/);
    assert.match(source, /x-publishing-worker-secret/);
    assert.match(source, /p_lease_token:\s*leaseToken/);
    assert.match(source, /complete_publishing_job/);
    assert.match(source, /fail_publishing_job/);
  });
  it("claims one job per invocation with a bounded long lease", () => {
    assert.ok(source.includes("const MAX_JOBS = 1;"));
    assert.ok(source.includes("const LEASE_SECONDS = 600;"));
    assert.ok(source.includes("p_limit: MAX_JOBS, p_lease_seconds: LEASE_SECONDS"));
  });
  it("checks current approval and workspace scope before publishing", () => {
    assert.match(source, /content_reviews/);
    assert.match(source, /eq\("workspace_id", workspaceId\)/);
    assert.match(source, /approval_revoked/);
  });
  it("decrypts provider tokens server-side and never returns them", () => {
    assert.match(source, /decryptMetaToken/);
    assert.match(source, /social_token_vault/);
    assert.doesNotMatch(source, /console\.log\([^\n]*(token|access_token)/i);
  });
  it("uses private signed media URLs and restricts supported media", () => {
    assert.match(source, /createSignedUrl/);
    assert.match(source, /media_not_validated/);
    assert.match(source, /media\.mime !== "video\/mp4"/);
  });
  it("makes ambiguous provider outcomes terminal even after the lease expires", () => {
    assert.match(source, /provider_timeout_ambiguous/);
    assert.match(ambiguousLeaseMigration, /v_safe_error = 'provider_timeout_ambiguous'[\s\S]*?j\.lease_expires_at is not null/);
    assert.match(ambiguousLeaseMigration, /j\.lease_token = p_lease_token/);
    assert.doesNotMatch(ambiguousLeaseMigration, /provider_timeout_ambiguous' then 'queued'/);
  });
  it("never retries a Meta POST whose network or 5xx outcome may be ambiguous", () => {
    assert.match(source, /response\.status >= 500\) throw new Error\("provider_timeout_ambiguous"\)/);
    assert.doesNotMatch(source, /response\.status >= 500\) throw new Error\("provider_temporary"\)/);
    assert.match(source, /Meta may have accepted the POST before a timeout or connection reset/);
  });
});
