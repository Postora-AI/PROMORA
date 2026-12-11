// Pure, dependency-free auth/guard logic — unit-tested in tests/auth/.
// Kept free of React, DOM and supabase-js imports so Node's test runner
// can execute it directly (type-stripping only, erasable TS syntax).

/** Only same-origin absolute paths are acceptable post-login destinations. */
export function sanitizeNextPath(input: string | null | undefined, fallback = '/app'): string {
  if (!input || typeof input !== 'string') return fallback;
  if (input.length > 512) return fallback;
  if (!input.startsWith('/')) return fallback; // must be a path, not a URL
  if (input.startsWith('//')) return fallback; // protocol-relative open redirect
  if (input.includes('\\')) return fallback; // backslash tricks
  if (input.includes('://')) return fallback;
  // Avoid redirect loops back to auth pages.
  const pathOnly = input.split(/[?#]/)[0];
  if (pathOnly === '/login' || pathOnly === '/signup' || pathOnly === '/register') return fallback;
  return input;
}

export type GuardDecision = 'loading' | 'allow' | 'redirect-login' | 'demo-allow' | 'unconfigured-blocked';

/**
 * Route-guard decision for /app/* and /admin/*.
 * - Backend configured: a valid session is mandatory (never demo).
 * - Backend unconfigured: demo access only when VITE_ENABLE_DEMO_DATA is on;
 *   otherwise blocked (production must configure Supabase).
 */
export function resolveGuard(args: {
  configured: boolean;
  demoEnabled: boolean;
  loading: boolean;
  hasSession: boolean;
}): GuardDecision {
  if (!args.configured) return args.demoEnabled ? 'demo-allow' : 'unconfigured-blocked';
  if (args.loading) return 'loading';
  return args.hasSession ? 'allow' : 'redirect-login';
}

/** Privileges come from the profiles table (server-controlled), never from user metadata. */
export function isAdminRole(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'super_admin';
}

/**
 * Session-restoration guard: a delayed getSession() response may only be
 * applied when no onAuthStateChange event has arrived since the request
 * started. Auth events (INITIAL_SESSION, SIGNED_IN, SIGNED_OUT, ...) are
 * always newer than a pending restoration snapshot and must win.
 */
export function shouldApplyRestoredSession(requestSeq: number, latestSeq: number): boolean {
  return requestSeq === latestSeq;
}

/** Explicit demo opt-in: only the exact string 'true' enables demo mode.
 *  Production deployments must leave VITE_ENABLE_DEMO_DATA unset/false. */
export function isDemoEnabled(value: string | undefined | null): boolean {
  return value === 'true';
}

/**
 * Guards async profile-role responses against races (account switching,
 * delayed responses). A response may only be applied when it is still the
 * latest request AND it belongs to the currently signed-in user.
 */
export function shouldApplyRoleResponse(
  requestSeq: number,
  latestSeq: number,
  responseUserId: string,
  currentUserId: string | null,
): boolean {
  return requestSeq === latestSeq && currentUserId !== null && responseUserId === currentUserId;
}

/**
 * Runs a remote sign-out without ever throwing: resolves with the revocation
 * error (if any) so callers can always clear local state in a finally block
 * while still reporting server revocation failure honestly.
 */
export async function signOutSafely(
  remote: () => Promise<{ error: { message: string } | null }>,
): Promise<{ error: string | null }> {
  try {
    const result = await remote();
    return { error: result?.error ? result.error.message : null };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Best-effort constant-time comparison for OAuth state.
 * Limitations (documented): JavaScript execution is not guaranteed
 * constant-time (JIT/optimisation variance) and string length is disclosed.
 * Acceptable here because the compared values are 256-bit one-time,
 * short-lived CSRF nonces — not long-lived secrets. Server-side secret
 * comparisons must use a platform constant-time primitive
 * (e.g. Node crypto.timingSafeEqual) in backend code.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}


/** Distinguishes a deleted/invalid restored account from a temporary Auth API failure. */
export function isDefinitelyInvalidRestoredUser(args: {
  errorStatus: number | null;
  errorCode: string | null;
  returnedUserId: string | null;
  expectedUserId: string;
}): boolean {
  // A missing user payload without an Auth error is not proof of revocation;
  // preserve the cached session rather than logging out on an incomplete response.
  if (args.errorStatus === null && args.errorCode === null) {
    return args.returnedUserId !== null && args.returnedUserId !== args.expectedUserId;
  }
  // These explicit Auth responses mean this browser's cached credentials
  // cannot be used. Clear only the local session; never revoke other devices.
  return [401, 404].includes(args.errorStatus ?? 0)
    || ['user_not_found', 'session_not_found', 'invalid_token', 'bad_jwt', 'refresh_token_not_found'].includes(args.errorCode ?? '');
}
