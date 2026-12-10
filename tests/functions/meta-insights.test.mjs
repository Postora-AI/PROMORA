import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { emptySyncPageResult, fetchMetaInsightsPages, generateAppSecretProof, metricsForPlatform, normalizeDateRange, normalizeInsightsPayload, safeNextPage, graphErrorCode, parseAccountOffset, paginateAccountRows, parseAccountPageSize } from "../../supabase/functions/meta-insights-sync/meta-insights-core.mjs";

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


test("account pagination offsets are bounded safe integers", () => {
  assert.equal(parseAccountOffset(undefined), 0);
  assert.equal(parseAccountOffset(0), 0);
  assert.equal(parseAccountOffset(100), 100);
  for (const invalid of [-1, 1.5, "100", Number.NaN, 100001, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => parseAccountOffset(invalid), /invalid_account_offset/);
  }
});

test("mock Graph integration follows safe pages and persists normalized observations in order", async () => {
  const calls = [];
  const fakeFetch = async (url) => {
    const parsed = new URL(url);
    calls.push(parsed);
    assert.equal(parsed.hostname, "graph.facebook.com");
    assert.equal(parsed.searchParams.get("access_token"), "mock-token");
    assert.equal(parsed.searchParams.get("appsecret_proof"),
      createHmac("sha256", "mock-app-secret").update("mock-token").digest("hex"));
    const page = parsed.searchParams.get("after");
    return {
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => page === "second"
        ? { data: [{ name: "reach", values: [{ value: 7, end_time: "2026-12-10T00:00:00+0000" }] }] }
        : { data: [{ name: "reach", values: [{ value: 12, end_time: "2026-12-09T00:00:00+0000" }] }],
            paging: { next: "https://graph.facebook.com/v27.0/123/insights?after=second" } },
    };
  };
  const rows = await fetchMetaInsightsPages({
    accountId: "123", platform: "instagram", token: "mock-token",
    range: normalizeDateRange({ since: "2026-12-09", until: "2026-12-10" }),
    graphVersion: "v27.0", appSecret: "mock-app-secret",
    fetchImpl: fakeFetch, sleep: async () => {},
  });
  assert.equal(calls.length, 2);
  assert.deepEqual(rows.map(row => row.metric_value), [12, 7]);
  assert.deepEqual(rows.map(row => row.metric_key), ["reach", "reach"]);
});

test("mock Graph integration retries bounded 429 responses and sanitizes provider errors", async () => {
  let calls = 0;
  const delays = [];
  const rows = await fetchMetaInsightsPages({
    accountId: "123", platform: "facebook", token: "mock-token",
    range: normalizeDateRange({ since: "2026-12-09", until: "2026-12-10" }),
    graphVersion: "v27.0", appSecret: "mock-app-secret",
    fetchImpl: async () => {
      calls++;
      if (calls === 1) return { ok: false, status: 429, headers: new Headers({ "retry-after": "20" }), json: async () => ({ error: { code: 80002, message: "private detail" } }) };
      return { ok: true, status: 200, headers: new Headers(), json: async () => ({ data: [] }) };
    },
    sleep: async ms => delays.push(ms),
  });
  assert.equal(calls, 2);
  assert.deepEqual(delays, [5000]);
  assert.deepEqual(rows, []);
  await assert.rejects(() => fetchMetaInsightsPages({
    accountId: "123", platform: "facebook", token: "mock-token",
    range: normalizeDateRange({}), graphVersion: "v27.0", appSecret: "mock-app-secret",
    fetchImpl: async () => ({ ok: false, status: 400, headers: new Headers(), json: async () => ({ error: { code: 190, message: "secret detail" } }) }),
    sleep: async () => {},
  }), /provider_token_invalid/);
});


test("account page returns at most 100 rows and a continuation offset only when needed", () => {
  const firstRows = Array.from({ length: 101 }, (_, id) => ({ id: String(id).padStart(3, "0") }));
  const first = paginateAccountRows(firstRows, 0);
  assert.equal(first.accounts.length, 100);
  assert.equal(first.accounts[0].id, "000");
  assert.equal(first.accounts[99].id, "099");
  assert.equal(first.nextOffset, 100);

  const second = paginateAccountRows([{ id: "100" }], first.nextOffset);
  assert.deepEqual(second.accounts, [{ id: "100" }]);
  assert.equal(second.nextOffset, null);
  assert.throws(() => paginateAccountRows({}, 0), /invalid_account_page/);
  assert.throws(() => paginateAccountRows(firstRows, 100000), /account_pagination_limit/);
});


test("scheduler account page size is bounded", () => {
  assert.equal(parseAccountPageSize(undefined), 100);
  assert.equal(parseAccountPageSize(25), 25);
  for (const value of [0, -1, 101, 1.5, "25", Number.NaN]) {
    assert.throws(() => parseAccountPageSize(value), /invalid_account_page_size/);
  }
});

test("keyset pagination exposes the last returned account ID as its cursor", () => {
  const rows = Array.from({ length: 3 }, (_, n) => ({ id: "account-" + (n + 1) }));
  const first = paginateAccountRows(rows, 0, 2);
  assert.deepEqual(first.accounts, rows.slice(0, 2));
  assert.equal(first.nextCursor, "account-2");
  assert.equal(first.nextOffset, 2);
  const last = paginateAccountRows([{ id: "account-3" }], 2, 2);
  assert.equal(last.nextCursor, null);
  assert.equal(last.nextOffset, null);
});

test("empty sync pages return the complete terminal cursor contract", () => {
  const payload = emptySyncPageResult({ since: "2026-12-04", until: "2026-12-10" });
  assert.deepEqual(payload, {
    ok: true,
    range: { since: "2026-12-04", until: "2026-12-10" },
    accounts: 0,
    observations: 0,
    failed_accounts: 0,
    failures: [],
    next_account_offset: null,
    next_account_cursor: null,
  });
});

