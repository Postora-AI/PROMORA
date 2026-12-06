// Meta (Facebook/Instagram) OAuth preparation — CLIENT-SIDE ONLY.
//
// What this does: generates a cryptographically random `state` nonce (CSRF
// protection), builds the official Meta dialog URL, and validates the callback
// parameters when Meta redirects back. The state is stored in sessionStorage
// (a CSRF nonce is not a credential) and consumed exactly once.
//
// What this deliberately does NOT do: exchange the authorization code for
// tokens, store access tokens, or call the Graph API. That requires a
// server-side endpoint holding META_APP_SECRET — until it exists, Meta is
// NOT connected and the UI must say so. No token ever touches browser storage.
import { timingSafeEqual } from './pure.ts';

export const META_OAUTH_STATE_KEY = 'promora:meta-oauth-state';
export const META_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes

/**
 * 32 random bytes -> base64url (43 chars). FAILS CLOSED: throws when
 * Web Crypto (crypto.getRandomValues) is unavailable — there is deliberately
 * NO insecure PRNG fallback for security state.
 */
export function generateOAuthState(
  cryptoSource: { getRandomValues?: (arr: Uint8Array) => unknown } | null | undefined = globalThis.crypto,
): string {
  if (!cryptoSource || typeof cryptoSource.getRandomValues !== 'function') {
    throw new Error('Web Crypto (crypto.getRandomValues) is unavailable; refusing to generate OAuth state insecurely.');
  }
  const bytes = new Uint8Array(32);
  cryptoSource.getRandomValues(bytes);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function isStateFresh(issuedAt: number, now: number, ttlMs: number = META_STATE_TTL_MS): boolean {
  return Number.isFinite(issuedAt) && now - issuedAt >= 0 && now - issuedAt <= ttlMs;
}

export function buildMetaAuthUrl(args: {
  appId: string;
  redirectUri: string;
  scopes: string[];
  state: string;
}): string {
  const params = new URLSearchParams({
    client_id: args.appId,
    redirect_uri: args.redirectUri,
    scope: args.scopes.join(','),
    response_type: 'code',
    state: args.state,
  });
  return `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`;
}

export interface MetaCallbackParams {
  code: string | null;
  state: string | null;
  error: string | null;
  errorReason: string | null;
}

export function parseMetaCallback(search: string): MetaCallbackParams {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  return {
    code: params.get('code'),
    state: params.get('state'),
    error: params.get('error'),
    errorReason: params.get('error_reason') || params.get('error_description'),
  };
}

export type MetaCallbackValidation =
  | { ok: true; code: string }
  | { ok: false; reason: 'no-callback' | 'provider-error' | 'missing-state' | 'state-mismatch' | 'state-expired' | 'missing-code' };

export function validateMetaCallback(
  cb: MetaCallbackParams,
  expectedState: string | null,
  issuedAt: number | null,
  now: number = Date.now(),
): MetaCallbackValidation {
  if (!cb.code && !cb.error && !cb.state) return { ok: false, reason: 'no-callback' };
  if (cb.error) return { ok: false, reason: 'provider-error' };
  if (!cb.state || !expectedState) return { ok: false, reason: 'missing-state' };
  if (!timingSafeEqual(cb.state, expectedState)) return { ok: false, reason: 'state-mismatch' };
  if (issuedAt === null || !isStateFresh(issuedAt, now)) return { ok: false, reason: 'state-expired' };
  if (!cb.code) return { ok: false, reason: 'missing-code' };
  return { ok: true, code: cb.code };
}

// --- Browser storage wrappers (sessionStorage only; guarded for non-browser) ---

export function saveOAuthState(state: string, now: number = Date.now()): boolean {
  try {
    sessionStorage.setItem(META_OAUTH_STATE_KEY, JSON.stringify({ state, issuedAt: now }));
    return true;
  } catch { return false; }
}

/** Reads and immediately removes the stored state (one-time use). */
export function consumeOAuthState(): { state: string; issuedAt: number } | null {
  try {
    const raw = sessionStorage.getItem(META_OAUTH_STATE_KEY);
    sessionStorage.removeItem(META_OAUTH_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: unknown; issuedAt?: unknown };
    if (typeof parsed.state !== 'string' || typeof parsed.issuedAt !== 'number') return null;
    return { state: parsed.state, issuedAt: parsed.issuedAt };
  } catch { return null; }
}

export function clearOAuthState(): void {
  try { sessionStorage.removeItem(META_OAUTH_STATE_KEY); } catch { /* non-browser */ }
}
