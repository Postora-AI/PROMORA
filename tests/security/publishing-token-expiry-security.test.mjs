import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../../supabase/functions/publishing-worker/index.ts", import.meta.url), "utf8");
const oauth = readFileSync(new URL("../../supabase/functions/meta-oauth/index.ts", import.meta.url), "utf8");
const saveMigration = readFileSync(new URL("../../supabase/migrations/20261207045006_atomic_meta_social_account_save.sql", import.meta.url), "utf8");
const failureMigration = readFileSync(new URL("../../supabase/migrations/20261208010000_terminal_ambiguous_publish_failure.sql", import.meta.url), "utf8");

test("expired Meta tokens fail closed and are never automatically retried", () => {
  assert.match(worker, /if \(code === 190\) throw new Error\("token_expired"\)/);
  const graphGet = worker.slice(worker.indexOf("async function graphGet"), worker.indexOf("async function loadToken"));
  assert.match(graphGet, /if \(code === 190\) throw new Error\("token_expired"\)/);
  assert.match(worker, /const retry = safeCode === "provider_rate_limited" \? 120 : safeCode === "provider_temporary" \? 60 : null/);
  assert.match(failureMigration, /'token_expired'/);
  assert.doesNotMatch(failureMigration, /v_safe_error in \([^)]*token_expired/);
});

test("OAuth token persistence currently leaves expiry metadata unset", () => {
  assert.match(saveMigration, /token_expires_at\s*\)\s*values\s*\([\s\S]*?null\s*\)/i);
  assert.match(saveMigration, /token_expires_at = null/i);
  assert.doesNotMatch(oauth, /expires_in|token_expires_at/);
});

test("publishing worker does not contain an automatic Meta token refresh flow", () => {
  assert.doesNotMatch(worker, /grant_type\s*:\s*["']fb_exchange_token["']/);
  assert.doesNotMatch(worker, /refresh_access_token|refreshMetaToken/i);
  assert.match(worker, /token_expired/);
  assert.match(worker, /db\.from\("social_accounts"\)\.update\(\{ status: "expired" \}\)/);
  assert.match(worker, /eq\("id", job\.social_account_id\)\.eq\("workspace_id", workspaceId\)/);
});

test("Accounts UI surfaces expired connections and offers reauthorization", () => {
  const ui = readFileSync(new URL("../../src/pages/AccountsAnalytics.tsx", import.meta.url), "utf8");
  assert.match(ui, /Reconnect required/);
  assert.match(ui, /Token expired — publishing paused until you reconnect/);
  assert.match(ui, /account\.status === 'expired' && <button[^>]*Reconnect/);
  assert.match(ui, /a\.status !== 'revoked'/);
});

test("Meta POST success without a provider ID is treated as ambiguous", () => {
  const worker = readFileSync(new URL("../../supabase/functions/publishing-worker/index.ts", import.meta.url), "utf8");
  assert.match(worker, /if \(response\.ok\) throw new Error\("provider_timeout_ambiguous"\)/);
});


test("Instagram container polling failures never retry the whole publish job", () => {
  const poll = worker.slice(worker.indexOf("for (let attempt = 0; attempt < 12"), worker.indexOf('const published = await graphPost'));
  assert.match(poll, /throw new Error\("provider_timeout_ambiguous"\)/);
  assert.match(poll, /if \(error instanceof Error && error\.message === "token_expired"\) throw error/);
  assert.match(poll, /if \(!ready\) throw new Error\("provider_timeout_ambiguous"\)/);
});
