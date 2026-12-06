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

/** Constant-time string comparison for OAuth state validation. */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
