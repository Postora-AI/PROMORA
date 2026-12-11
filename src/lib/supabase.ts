// Supabase client — official @supabase/supabase-js.
// Sessions use localStorage when Remember me is enabled, or sessionStorage for this browser tab when disabled. Tokens auto-refresh,
// and OAuth/recovery callbacks in the URL are detected automatically.
// When VITE_SUPABASE_* are unset the client is null. Demo access is then
// possible ONLY with the explicit VITE_ENABLE_DEMO_DATA=true opt-in (local
// development); otherwise workspace/admin access is blocked. Production must
// configure Supabase and must never enable demo mode. Auth is never faked.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isDemoEnabled } from './pure';

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '');
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigured = Boolean(url && anon);

const REMEMBER_SESSION_KEY = 'promora:remember-session';
const AUTH_TOKEN_KEY = /^sb-.+-auth-token$/;

export function getRememberSessionPreference(): boolean {
  try {
    return typeof window === 'undefined' || window.localStorage.getItem(REMEMBER_SESSION_KEY) !== 'false';
  } catch {
    return true;
  }
}

/**
 * Supabase's storage adapter selects the browser storage on every operation.
 * This allows the user's Remember me choice to take effect before sign-in,
 * without ever storing passwords or introducing a second auth client.
 */
const authStorage = {
  getItem(key: string): string | null {
    if (typeof window === 'undefined') return null;
    try {
      const persistent = getRememberSessionPreference();
      const preferred = persistent ? window.localStorage : window.sessionStorage;
      const fallback = persistent ? window.sessionStorage : window.localStorage;
      const current = preferred.getItem(key);
      if (current !== null) return current;

      // Recover tokens left by an earlier build or a changed Remember me
      // preference instead of presenting a false signed-out state on reload.
      if (key.startsWith('sb-')) {
        const legacy = fallback.getItem(key);
        if (legacy !== null) {
          preferred.setItem(key, legacy);
          fallback.removeItem(key);
          return legacy;
        }
      }
      return null;
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string): void {
    if (typeof window === 'undefined') return;
    try {
      const persistent = getRememberSessionPreference();
      (persistent ? window.localStorage : window.sessionStorage).setItem(key, value);
      (persistent ? window.sessionStorage : window.localStorage).removeItem(key);
    } catch {
      // If browser storage is unavailable, Supabase keeps the active session in memory.
    }
  },
  removeItem(key: string): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch {
      // Storage may be blocked by browser privacy settings.
    }
  },
};

/** Set storage policy and migrate the current Supabase token without logging out. */
export function setRememberSession(remember: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(REMEMBER_SESSION_KEY, remember ? 'true' : 'false');
    const target = remember ? window.localStorage : window.sessionStorage;
    const source = remember ? window.sessionStorage : window.localStorage;
    const keys = new Set<string>();
    for (let i = 0; i < source.length; i++) {
      const key = source.key(i);
      if (key && AUTH_TOKEN_KEY.test(key)) keys.add(key);
    }
    for (const key of keys) {
      const value = source.getItem(key);
      if (value !== null) target.setItem(key, value);
      source.removeItem(key);
    }
  } catch {
    // Keep the current in-memory session; the UI never stores credentials itself.
  }
}

export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(url as string, anon as string, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storage: authStorage,
      },
    })
  : null;

export const config = {
  // Auth callbacks must return to the exact origin where the flow started.
  // A build-time VITE_SITE_URL can point at a different Preview/Worker hostname,
  // which strands browser-stored PKCE/session data on the other origin.
  siteUrl: typeof window !== 'undefined' ? window.location.origin : (import.meta.env.VITE_SITE_URL || ''),
  prices: {
    starter: { monthly: import.meta.env.VITE_PRICE_STARTER_MONTHLY || 'TBD', yearly: import.meta.env.VITE_PRICE_STARTER_YEARLY || 'TBD' },
    pro: { monthly: import.meta.env.VITE_PRICE_PRO_MONTHLY || 'TBD', yearly: import.meta.env.VITE_PRICE_PRO_YEARLY || 'TBD' },
    business: { monthly: import.meta.env.VITE_PRICE_BUSINESS_MONTHLY || 'TBD', yearly: import.meta.env.VITE_PRICE_BUSINESS_YEARLY || 'TBD' },
  },
  // Explicit opt-in only: demo access requires VITE_ENABLE_DEMO_DATA=true.
  // Unset/false (production default) blocks demo access entirely.
  demoEnabled: isDemoEnabled(import.meta.env.VITE_ENABLE_DEMO_DATA as string | undefined),
};
