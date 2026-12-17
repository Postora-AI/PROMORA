const supabaseUrl = process.env.PROMORA_STAGING_SUPABASE_URL;
const branchPreviewOrigin = process.env.PROMORA_BRANCH_PREVIEW_ORIGIN;
const canonicalPreviewOrigin = process.env.PROMORA_CANONICAL_PREVIEW_ORIGIN;

for (const [name, value] of Object.entries({
  PROMORA_STAGING_SUPABASE_URL: supabaseUrl,
  PROMORA_BRANCH_PREVIEW_ORIGIN: branchPreviewOrigin,
  PROMORA_CANONICAL_PREVIEW_ORIGIN: canonicalPreviewOrigin,
})) {
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
}

const endpoint = new URL("/functions/v1/media-storage", supabaseUrl).toString();
const requestedHeaders = "authorization, apikey, x-client-info, content-type";

async function preflight(origin) {
  const response = await fetch(endpoint, {
    method: "OPTIONS",
    headers: {
      Origin: origin,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": requestedHeaders,
    },
    signal: AbortSignal.timeout(15_000),
  });

  return {
    status: response.status,
    allowOrigin: response.headers.get("access-control-allow-origin"),
    allowMethods: response.headers.get("access-control-allow-methods"),
    allowHeaders: response.headers.get("access-control-allow-headers"),
  };
}

for (const [label, origin] of [
  ["canonical preview", canonicalPreviewOrigin],
  ["branch preview", branchPreviewOrigin],
]) {
  const result = await preflight(origin);
  if (result.status < 200 || result.status >= 300 || result.allowOrigin !== origin) {
    throw new Error(
      `${label} CORS preflight failed: status=${result.status}, allowOrigin=${result.allowOrigin ?? "<missing>"}`,
    );
  }
  if (!result.allowMethods?.toUpperCase().split(/[,\\s]+/).includes("POST")) {
    throw new Error(`${label} CORS preflight did not allow POST: ${result.allowMethods ?? "<missing>"}`);
  }
  console.log(`PASS ${label}: ${result.status}, exact origin echoed, POST allowed`);
}

const lookalikeOrigin = `${branchPreviewOrigin}.attacker.example`;
const rejected = await preflight(lookalikeOrigin);
if (rejected.status >= 200 && rejected.status < 300) {
  throw new Error(`Lookalike origin unexpectedly received a successful preflight: ${rejected.status}`);
}
if (rejected.allowOrigin === lookalikeOrigin || rejected.allowOrigin === "*") {
  throw new Error(`Lookalike origin was reflected by CORS: ${rejected.allowOrigin}`);
}
console.log(`PASS lookalike rejected: HTTP ${rejected.status}, no permissive origin header`);
