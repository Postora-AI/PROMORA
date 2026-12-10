const DAY_MS = 86_400_000;
const ALLOWED_METRICS = Object.freeze({
  facebook: Object.freeze({ page_post_engagements: "engagement" }),
  instagram: Object.freeze({
    reach: "reach",
    profile_views: "profile_visits",
    website_clicks: "website_clicks",
    accounts_engaged: "engagement",
  }),
});

export function normalizeDateRange(input, now = new Date()) {
  const parseDate = (value, fallback) => {
    if (value === undefined || value === null || value === "") return fallback;
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new Error("invalid_date_range");
    }
    const parsed = new Date(value + "T00:00:00.000Z");
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
      throw new Error("invalid_date_range");
    }
    return parsed;
  };
  const endFallback = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const end = parseDate(input?.until, endFallback);
  const start = parseDate(input?.since, new Date(end.getTime() - 6 * DAY_MS));
  const inclusiveDays = Math.floor((end.getTime() - start.getTime()) / DAY_MS) + 1;
  if (start >= end || inclusiveDays > 90) throw new Error("invalid_date_range");
  return {
    since: start.toISOString().slice(0, 10),
    until: end.toISOString().slice(0, 10),
    sinceUnix: Math.floor(start.getTime() / 1000),
    untilUnix: Math.floor(end.getTime() / 1000),
  };
}

export function metricsForPlatform(platform) {
  const map = ALLOWED_METRICS[platform];
  if (!map) throw new Error("unsupported_platform");
  return Object.keys(map);
}

export function normalizeInsightsPayload(payload, platform, observedAtFallback = new Date().toISOString()) {
  const map = ALLOWED_METRICS[platform];
  if (!map || !payload || !Array.isArray(payload.data)) throw new Error("invalid_provider_payload");
  const out = [];
  for (const metric of payload.data) {
    const metricKey = map[metric?.name];
    if (!metricKey || !Array.isArray(metric.values)) continue;
    for (const point of metric.values) {
      const raw = point?.value;
      const value = typeof raw === "number" ? raw : (typeof raw === "string" && raw.trim() ? Number(raw) : NaN);
      if (!Number.isFinite(value) || value < 0) continue;
      const observed = typeof point.end_time === "string" && Number.isFinite(Date.parse(point.end_time))
        ? new Date(point.end_time).toISOString()
        : observedAtFallback;
      const end = new Date(observed);
      out.push({
        metric_key: metricKey,
        metric_value: value,
        observed_at: observed,
        period_start: new Date(end.getTime() - DAY_MS).toISOString(),
        period_end: observed,
      });
    }
  }
  return out;
}

export function safeNextPage(value, graphVersion) {
  if (typeof value !== "string" || value.length > 8192) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.hostname !== "graph.facebook.com" ||
        url.username || url.password || !url.pathname.startsWith("/" + graphVersion + "/")) return null;
    return url.toString();
  } catch { return null; }
}

export function graphErrorCode(payload) {
  const code = Number(payload?.error?.code);
  return Number.isInteger(code) ? code : null;
}

export async function generateAppSecretProof(token, appSecret, cryptoApi = globalThis.crypto) {
  if (typeof token !== "string" || !token || typeof appSecret !== "string" || !appSecret ||
      !cryptoApi?.subtle) throw new Error("invalid_app_secret_proof_input");
  const key = await cryptoApi.subtle.importKey(
    "raw",
    new TextEncoder().encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await cryptoApi.subtle.sign("HMAC", key, new TextEncoder().encode(token));
  return Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, "0")).join("");
}


export function parseAccountOffset(value) {
  if (value === undefined || value === null) return 0;
  if (!Number.isSafeInteger(value) || value < 0 || value > 100000) {
    throw new Error("invalid_account_offset");
  }
  return value;
}

export async function fetchMetaInsightsPages({
  accountId, platform, token, range, graphVersion, appSecret,
  fetchImpl = globalThis.fetch,
  cryptoApi = globalThis.crypto,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  timeoutMs = 15_000,
}) {
  if (typeof fetchImpl !== "function" || typeof accountId !== "string" || !accountId ||
      typeof graphVersion !== "string" || !/^v\d+\.\d+$/.test(graphVersion)) {
    throw new Error("invalid_provider_request");
  }
  const metrics = metricsForPlatform(platform).join(",");
  let next = new URL("https://graph.facebook.com/" + graphVersion + "/" + encodeURIComponent(accountId) + "/insights");
  next.searchParams.set("metric", metrics);
  next.searchParams.set("period", "day");
  next.searchParams.set("since", String(range.sinceUnix));
  next.searchParams.set("until", String(range.untilUnix));
  const observations = [];
  let pages = 0;
  while (next && pages < 12) {
    next.searchParams.set("access_token", token);
    next.searchParams.set("appsecret_proof", await generateAppSecretProof(token, appSecret, cryptoApi));
    let body = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await fetchImpl(next, { signal: AbortSignal.timeout(timeoutMs) });
      body = await response.json().catch(() => null);
      if (response.ok && body && !body.error) break;
      const code = graphErrorCode(body);
      const retryable = response.status === 429 || response.status >= 500 ||
        code === 4 || code === 17 || code === 80001 || code === 80002;
      if (retryable && attempt < 2) {
        const retryAfter = Number(response.headers?.get?.("retry-after") ?? "");
        const delay = Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(5_000, retryAfter * 1_000)
          : 500 * (2 ** attempt);
        await sleep(delay);
        continue;
      }
      throw new Error(code === 190 ? "provider_token_invalid" :
        code === 200 ? "provider_permission_denied" :
        code === 4 || code === 17 || code === 80001 || code === 80002
          ? "provider_rate_limited" : "provider_request_failed");
    }
    if (!body || body.error) throw new Error("provider_request_failed");
    observations.push(...normalizeInsightsPayload(body, platform));
    const paging = body.paging;
    const nextValue = typeof paging?.next === "string" ? paging.next : null;
    if (nextValue && !safeNextPage(nextValue, graphVersion)) {
      throw new Error("provider_pagination_url_invalid");
    }
    next = nextValue ? new URL(nextValue) : null;
    pages++;
  }
  if (next) throw new Error("provider_pagination_limit");
  return observations;
}


export function paginateAccountRows(rows, offset, pageSize = 100) {
  if (!Array.isArray(rows) || !Number.isSafeInteger(offset) || offset < 0 ||
      !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new Error("invalid_account_page");
  }
  const hasMore = rows.length > pageSize;
  if (hasMore && offset + pageSize > 100000) throw new Error("account_pagination_limit");
  const accounts = rows.slice(0, pageSize);
  const lastId = accounts[accounts.length - 1]?.id;
  if (hasMore && (typeof lastId !== "string" || !lastId)) throw new Error("invalid_account_page");
  return {
    accounts,
    nextOffset: hasMore ? offset + pageSize : null,
    nextCursor: hasMore ? lastId : null,
  };
}


export function parseAccountPageSize(value) {
  if (value === undefined || value === null) return 100;
  if (!Number.isSafeInteger(value) || value < 1 || value > 100) {
    throw new Error("invalid_account_page_size");
  }
  return value;
}

export function emptySyncPageResult(range) {
  return {
    ok: true,
    range: { since: range.since, until: range.until },
    accounts: 0,
    observations: 0,
    failed_accounts: 0,
    failures: [],
    next_account_offset: null,
    next_account_cursor: null,
  };
}

