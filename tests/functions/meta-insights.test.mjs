import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { generateAppSecretProof, metricsForPlatform, normalizeDateRange, normalizeInsightsPayload, safeNextPage, graphErrorCode } from "../../supabase/functions/meta-insights-sync/meta-insights-core.mjs";

test("date ranges default to seven days and reject ranges over 90 days", () => {
  const range = normalizeDateRange({}, new Date("2026-12-10T13:00:00.000Z"));
  assert.equal(range.since, "2026-12-04");
  assert.equal(range.until, "2026-12-10");
  assert.throws(() => normalizeDateRange({ since: "2026-01-01", until: "2026-04-03" }), /invalid_date_range/);
  assert.throws(() => normalizeDateRange({ since: "2026-12-11", until: "2026-12-10" }), /invalid_date_range/);
  assert.throws(() => normalizeDateRange({ since: "2026-02-31", until: "2026-03-05" }), /invalid_date_range/);
  assert.throws(() => normalizeDateRange({ since: "2026-1-01", until: "2026-03-05" }), /invalid_date_range/);
  assert.equal(normalizeDateRange({ since: "2026-01-01", until: "2026-03-31" }).until, "2026-03-31");
  assert.throws(() => normalizeDateRange({ since: "2026-01-01", until: "2026-04-01" }), /invalid_date_range/);
});

test("platform metric allowlists do not request deprecated or unsupported names", () => {
  assert.deepEqual(metricsForPlatform("facebook"), ["page_post_engagements"]);
  assert.deepEqual(metricsForPlatform("instagram"), ["reach", "profile_views", "website_clicks", "accounts_engaged"]);
  assert.throws(() => metricsForPlatform("youtube"), /unsupported_platform/);
});

test("normalizes only allowlisted non-negative numeric observations", () => {
  const rows = normalizeInsightsPayload({ data: [
    { name: "reach", values: [{ value: 12, end_time: "2026-12-09T00:00:00+0000" }, { value: "8", end_time: "2026-12-10T00:00:00+0000" }, { value: -1 }, { value: "bad" }] },
    { name: "impressions", values: [{ value: 99 }] },
  ] }, "instagram");
  assert.equal(rows.length, 2);
  assert.equal(rows[0].metric_key, "reach");
  assert.equal(rows[0].metric_value, 12);
  assert.equal(rows[0].period_end, rows[0].observed_at);
});

test("pagination URLs are constrained to the expected Graph API host and version", () => {
  assert.ok(safeNextPage("https://graph.facebook.com/v27.0/123/insights?after=x", "v27.0"));
  assert.equal(safeNextPage("https://evil.example/v27.0/123", "v27.0"), null);
  assert.equal(safeNextPage("https://graph.facebook.com/v26.0/123", "v27.0"), null);
  assert.equal(safeNextPage("http://graph.facebook.com/v27.0/123", "v27.0"), null);
});

test("provider error codes are extracted without exposing provider messages", () => {
  assert.equal(graphErrorCode({ error: { code: 80002, message: "private provider detail" } }), 80002);
  assert.equal(graphErrorCode({ error: { code: "190" } }), 190);
  assert.equal(graphErrorCode({}), null);
});

test("Meta appsecret_proof matches HMAC-SHA256 over the access token", async () => {
  const expected = createHmac("sha256", "test-app-secret").update("test-access-token").digest("hex");
  assert.equal(await generateAppSecretProof("test-access-token", "test-app-secret"), expected);
  await assert.rejects(() => generateAppSecretProof("", "test-app-secret"), /invalid_app_secret_proof_input/);
});
