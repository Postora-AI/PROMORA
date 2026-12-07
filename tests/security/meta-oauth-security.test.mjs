import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import {
  decryptMetaToken,
  encryptMetaToken,
  generateOAuthState,
  hashOAuthState,
  isSafeMetaRedirectUri,
  isValidMetaGraphVersion,
} from "../../supabase/functions/meta-oauth/meta-security.mjs";

const key = Buffer.alloc(32, 7).toString("base64");

test("Meta OAuth state uses 32 cryptographically random bytes and hashes deterministically", async () => {
  const state = generateOAuthState(webcrypto);
  assert.match(state, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(await hashOAuthState(state, webcrypto), await hashOAuthState(state, webcrypto));
  assert.equal((await hashOAuthState(state, webcrypto)).length, 64);
  await assert.rejects(() => hashOAuthState("weak-state", webcrypto), /invalid_oauth_state/);
});

test("Meta token AES-256-GCM encryption round-trips and uses randomized IVs", async () => {
  const token = "EAAJ...sample-access-token-value";
  const first = await encryptMetaToken(token, key, webcrypto);
  const second = await encryptMetaToken(token, key, webcrypto);
  assert.match(first, /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.notEqual(first, second);
  assert.equal(await decryptMetaToken(first, key, webcrypto), token);
});

test("Meta token ciphertext rejects tampering, wrong keys and malformed envelopes", async () => {
  const envelope = await encryptMetaToken("secret", key, webcrypto);
  const otherKey = Buffer.alloc(32, 8).toString("base64");
  await assert.rejects(() => decryptMetaToken(envelope, otherKey, webcrypto), /token_authentication_failed/);
  const [version, iv, ciphertext] = envelope.split(".");
  const changed = ciphertext.slice(0, -1) + (ciphertext.endsWith("A") ? "B" : "A");
  await assert.rejects(() => decryptMetaToken([version, iv, changed].join("."), key, webcrypto));
  await assert.rejects(() => decryptMetaToken("plaintext-token", key, webcrypto), /unsupported_ciphertext_version/);
  await assert.rejects(() => encryptMetaToken("secret", "not-a-key", webcrypto), /invalid_encryption_key/);
});

test("Meta Graph API version must be explicit and structurally valid", () => {
  assert.equal(isValidMetaGraphVersion("v23.0"), true);
  assert.equal(isValidMetaGraphVersion("23.0"), false);
  assert.equal(isValidMetaGraphVersion("v21"), false);
  assert.equal(isValidMetaGraphVersion("v1.0/path"), false);
  assert.equal(isValidMetaGraphVersion(undefined), false);
});

test("Meta redirect URI must be HTTPS, credential-free and on an exact allowlisted origin", () => {
  const allowed = new Set(["https://promora-preview.pages.dev"]);
  assert.equal(isSafeMetaRedirectUri("https://promora-preview.pages.dev/app/accounts", allowed), true);
  assert.equal(isSafeMetaRedirectUri("http://promora-preview.pages.dev/app/accounts", allowed), false);
  assert.equal(isSafeMetaRedirectUri("https://promora-preview.pages.dev.attacker.test/app/accounts", allowed), false);
  assert.equal(isSafeMetaRedirectUri("https://user:pass@promora-preview.pages.dev/app/accounts", allowed), false);
  assert.equal(isSafeMetaRedirectUri("https://promora-preview.pages.dev/app/accounts?next=x", allowed), false);
});
