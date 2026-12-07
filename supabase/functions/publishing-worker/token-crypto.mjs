const decoder = new TextDecoder();
function decodeBase64(value: string) {
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(value) || value.length % 4 === 1) throw new Error("invalid_encryption_key");
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
  if (bytes.length !== 32) throw new Error("invalid_encryption_key");
  return bytes;
}
function fromB64url(value: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(value) || value.length % 4 === 1) throw new Error("invalid_ciphertext");
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
export async function decryptMetaToken(envelope: string, keyText: string) {
  if (typeof envelope !== "string" || envelope.length > 90000) throw new Error("invalid_ciphertext");
  const parts = envelope.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") throw new Error("unsupported_ciphertext_version");
  const iv = fromB64url(parts[1]), ciphertext = fromB64url(parts[2]);
  if (iv.length !== 12 || ciphertext.length < 16) throw new Error("invalid_ciphertext");
  const key = await globalThis.crypto.subtle.importKey("raw", decodeBase64(keyText), { name: "AES-GCM" }, false, ["decrypt"]);
  try { return decoder.decode(await globalThis.crypto.subtle.decrypt({ name: "AES-GCM", iv, tagLength: 128 }, key, ciphertext)); }
  catch { throw new Error("token_authentication_failed"); }
}