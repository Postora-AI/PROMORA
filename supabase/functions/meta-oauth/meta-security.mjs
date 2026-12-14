const encoder = new TextEncoder();
const decoder = new TextDecoder();
function decodeBase64(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(value) || value.length % 4 === 1) throw new Error("invalid_encryption_key");
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
  if (bytes.length !== 32) throw new Error("invalid_encryption_key");
  return bytes;
}
function b64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function fromB64url(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value) || value.length % 4 === 1) throw new Error("invalid_ciphertext");
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
export function generateOAuthState(cryptoApi = globalThis.crypto) {
  if (!cryptoApi?.getRandomValues) throw new Error("secure_random_unavailable");
  return b64url(cryptoApi.getRandomValues(new Uint8Array(32)));
}
export async function hashOAuthState(state, cryptoApi = globalThis.crypto) {
  if (typeof state !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(state)) throw new Error("invalid_oauth_state");
  const digest = await cryptoApi.subtle.digest("SHA-256", encoder.encode(state));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}
export function isValidMetaGraphVersion(v) { return typeof v === "string" && /^v[0-9]{1,3}\.[0-9]{1,2}$/.test(v); }
export function isSafeMetaCallbackUri(value, supabaseUrl) {
  try { const u = new URL(value), base = new URL(supabaseUrl); return u.protocol === "https:" && u.origin === base.origin && u.pathname === "/functions/v1/meta-oauth/callback" && !u.username && !u.password && !u.search && !u.hash; }
  catch { return false; }
}
export function isSafeMetaRedirectUri(value, origins) {
  try { const u = new URL(value); return u.protocol === "https:" && !u.username && !u.password && !u.search && !u.hash && origins instanceof Set && origins.has(u.origin); }
  catch { return false; }
}
export function validateMetaStartPayload(p) {
  if (!p || typeof p !== "object" || Array.isArray(p) || Object.keys(p).some(k => !["action","workspace_id","platform"].includes(k))) return {ok:false,reason:"invalid_payload"};
  if (p.action !== "start" || typeof p.workspace_id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(p.workspace_id)) return {ok:false,reason:"invalid_workspace_or_action"};
  if (!["facebook","instagram"].includes(p.platform)) return {ok:false,reason:"invalid_platform"};
  return {ok:true,value:{workspace_id:p.workspace_id,platform:p.platform}};
}
export function extractMetaCandidates(payload, platform) {
  if (!payload || !Array.isArray(payload.data) || !["facebook","instagram"].includes(platform)) return [];
  const out = [];
  for (const page of payload.data.slice(0,100)) {
    if (!page || typeof page.id !== "string" || !/^\d{1,32}$/.test(page.id) || typeof page.access_token !== "string" || page.access_token.length < 20 || page.access_token.length > 8192) continue;
    const pageName = typeof page.name === "string" ? page.name.slice(0,160) : "Facebook Page";
    if (platform === "facebook") out.push({candidate_id:"facebook:"+page.id,platform,external_account_id:page.id,display_name:pageName,page_id:page.id,access_token:page.access_token});
    else if (page.instagram_business_account && typeof page.instagram_business_account.id === "string" && /^\d{1,32}$/.test(page.instagram_business_account.id)) {
      const ig = page.instagram_business_account;
      out.push({candidate_id:"instagram:"+ig.id,platform,external_account_id:ig.id,display_name:typeof ig.username === "string" && ig.username ? "@"+ig.username.slice(0,120) : pageName+" Instagram",page_id:page.id,access_token:page.access_token});
    }
  }
  return out;
}
export function isValidCandidateSelection(p) {
  return !!p && typeof p === "object" && !Array.isArray(p) &&
    Object.keys(p).every(k => ["action","session_id","candidate_id"].includes(k)) &&
    p.action === "select" && typeof p.session_id === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(p.session_id) &&
    typeof p.candidate_id === "string" && /^(facebook|instagram):\d{1,32}$/.test(p.candidate_id);
}
export async function encryptMetaToken(plain, keyText, cryptoApi = globalThis.crypto) {
  if (typeof plain !== "string" || !plain || plain.length > 65536) throw new Error("invalid_token_payload");
  const key = await cryptoApi.subtle.importKey("raw", decodeBase64(keyText), {name:"AES-GCM"}, false, ["encrypt"]);
  const iv = cryptoApi.getRandomValues(new Uint8Array(12));
  const encrypted = await cryptoApi.subtle.encrypt({name:"AES-GCM",iv,tagLength:128},key,encoder.encode(plain));
  return "v1."+b64url(iv)+"."+b64url(new Uint8Array(encrypted));
}
export async function decryptMetaToken(envelope, keyText, cryptoApi = globalThis.crypto) {
  if (typeof envelope !== "string" || envelope.length > 90000) throw new Error("invalid_ciphertext");
  const parts = envelope.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") throw new Error("unsupported_ciphertext_version");
  const iv = fromB64url(parts[1]), ciphertext = fromB64url(parts[2]);
  if (iv.length !== 12 || ciphertext.length < 16) throw new Error("invalid_ciphertext");
  const key = await cryptoApi.subtle.importKey("raw", decodeBase64(keyText), {name:"AES-GCM"}, false, ["decrypt"]);
  try { return decoder.decode(await cryptoApi.subtle.decrypt({name:"AES-GCM",iv,tagLength:128},key,ciphertext)); }
  catch { throw new Error("token_authentication_failed"); }
}

export function resolveMetaReturnUrl(value, origins) {
  if (isSafeMetaRedirectUri(value, origins)) return value;
  const fallbackOrigin = origins instanceof Set
    ? [...origins].find(origin => {
        try { const u = new URL(origin); return u.protocol === "https:" && u.origin === origin; }
        catch { return false; }
      })
    : null;
  return new URL("/app/accounts", fallbackOrigin || "https://promora-preview.pages.dev").toString();
}

export function isValidMetaDisconnectPayload(p) {
  return !!p && typeof p === "object" && !Array.isArray(p) &&
    Object.keys(p).every(k => ["action","social_account_id"].includes(k)) &&
    p.action === "disconnect" &&
    typeof p.social_account_id === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(p.social_account_id);
}


/** Validate the numeric Facebook Login for Business configuration identifier. */
export function isValidMetaConfigId(value) {
  return typeof value === "string" && /^\\d{5,32}$/.test(value);
}

/**
 * Unified Login returns Instagram professional assets assigned to the
 * Business Integration System User. The system-user token is shared by each
 * selected account; never substitute a Page token or infer a Page relation.
 */
export function extractUnifiedInstagramCandidates(payload, accessToken) {
  if (!payload || !Array.isArray(payload.data) ||
      typeof accessToken !== "string" || accessToken.length < 20 ||
      accessToken.length > 8192) return [];
  const out = [];
  for (const account of payload.data.slice(0, 100)) {
    if (!account || typeof account.id !== "string" ||
        !/^\\d{1,32}$/.test(account.id)) continue;
    const username = typeof account.username === "string"
      ? account.username.trim().replace(/^@/, "").slice(0, 120)
      : "";
    out.push({
      candidate_id: "instagram:" + account.id,
      platform: "instagram",
      external_account_id: account.id,
      display_name: username ? "@" + username : "Instagram account",
      access_token: accessToken,
    });
  }
  return out;
}
