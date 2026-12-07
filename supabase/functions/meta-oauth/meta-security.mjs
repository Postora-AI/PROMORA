// Server-only cryptographic primitives for Meta OAuth. Never import this module
// from browser code. Token encryption keys must be 32 random bytes encoded as base64.
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function decodeBase64(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(value) || value.length % 4 === 1) {
    throw new Error("invalid_encryption_key");
  }
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  let binary;
  try { binary = atob(padded); } catch { throw new Error("invalid_encryption_key"); }
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  if (bytes.byteLength !== 32) throw new Error("invalid_encryption_key");
  return bytes;
}

function encodeBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeBase64Url(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value) || value.length % 4 === 1) {
    throw new Error("invalid_ciphertext");
  }
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  let binary;
  try { binary = atob(padded); } catch { throw new Error("invalid_ciphertext"); }
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export function generateOAuthState(cryptoApi = globalThis.crypto) {
  if (!cryptoApi?.getRandomValues) throw new Error("secure_random_unavailable");
  return encodeBase64Url(cryptoApi.getRandomValues(new Uint8Array(32)));
}

export async function hashOAuthState(state, cryptoApi = globalThis.crypto) {
  if (typeof state !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(state)) {
    throw new Error("invalid_oauth_state");
  }
  if (!cryptoApi?.subtle) throw new Error("secure_crypto_unavailable");
  const digest = await cryptoApi.subtle.digest("SHA-256", encoder.encode(state));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function isValidMetaGraphVersion(version) {
  return typeof version === "string" && /^v[0-9]{1,3}\.[0-9]{1,2}$/.test(version);
}

export function isSafeMetaRedirectUri(value, allowedOrigins) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password &&
      !url.search && !url.hash && allowedOrigins instanceof Set &&
      allowedOrigins.has(url.origin);
  } catch { return false; }
}

/** AES-256-GCM authenticated encryption. Envelope: v1.<12-byte-IV>.<ciphertext+tag>. */
export async function encryptMetaToken(plaintext, base64Key, cryptoApi = globalThis.crypto) {
  if (typeof plaintext !== "string" || plaintext.length === 0 || plaintext.length > 65536) {
    throw new Error("invalid_token_payload");
  }
  if (!cryptoApi?.subtle || !cryptoApi?.getRandomValues) throw new Error("secure_crypto_unavailable");
  const rawKey = decodeBase64(base64Key);
  const key = await cryptoApi.subtle.importKey("raw", rawKey, { name: "AES-GCM" }, false, ["encrypt"]);
  const iv = cryptoApi.getRandomValues(new Uint8Array(12));
  const ciphertext = await cryptoApi.subtle.encrypt({ name: "AES-GCM", iv, tagLength: 128 }, key, encoder.encode(plaintext));
  return "v1." + encodeBase64Url(iv) + "." + encodeBase64Url(new Uint8Array(ciphertext));
}

export async function decryptMetaToken(envelope, base64Key, cryptoApi = globalThis.crypto) {
  if (typeof envelope !== "string" || envelope.length > 90000) throw new Error("invalid_ciphertext");
  const parts = envelope.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") throw new Error("unsupported_ciphertext_version");
  const iv = decodeBase64Url(parts[1]);
  const ciphertext = decodeBase64Url(parts[2]);
  if (iv.byteLength !== 12 || ciphertext.byteLength < 16) throw new Error("invalid_ciphertext");
  if (!cryptoApi?.subtle) throw new Error("secure_crypto_unavailable");
  const rawKey = decodeBase64(base64Key);
  const key = await cryptoApi.subtle.importKey("raw", rawKey, { name: "AES-GCM" }, false, ["decrypt"]);
  try {
    const plaintext = await cryptoApi.subtle.decrypt({ name: "AES-GCM", iv, tagLength: 128 }, key, ciphertext);
    return decoder.decode(plaintext);
  } catch {
    throw new Error("token_authentication_failed");
  }
}
