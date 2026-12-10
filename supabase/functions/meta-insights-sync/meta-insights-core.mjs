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
