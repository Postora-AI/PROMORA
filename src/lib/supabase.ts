// Supabase client — official @supabase/supabase-js.
// Remember me selects persistent localStorage or tab-scoped sessionStorage.
// Tokens auto-refresh; passwords are never written to browser storage.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isDemoEnabled } from './pure';

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\\/$/, '');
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

const authStorage = {
  getItem(key: string): string | null {
    if (typeof window === 'undefined') return null;
    try {
      const persistent = getRememberSessionPreference();
      const preferred = persistent ? window.localStorage : window.sessionStorage;
      const fallback = persistent ? window.sessionStorage : window.localStorage;
      const current = preferred.getItem(key);
      if (current !== null) return current;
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
      // If browser storage is unavailable, Supabase keeps the session in memory.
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
    // Keep the current in-memory session; never store credentials in UI state.
  }
}

export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(url as string, anon as string, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: authStorage },
    })
  : null;

export const config = {
  siteUrl: typeof window !== 'undefined' ? window.location.origin : (import.meta.env.VITE_SITE_URL || ''),
  prices: {
    starter: { monthly: import.meta.env.VITE_PRICE_STARTER_MONTHLY || 'TBD', yearly: import.meta.env.VITE_PRICE_STARTER_YEARLY || 'TBD' },
    pro: { monthly: import.meta.env.VITE_PRICE_PRO_MONTHLY || 'TBD', yearly: import.meta.env.VITE_PRICE_PRO_YEARLY || 'TBD' },
    business: { monthly: import.meta.env.VITE_PRICE_BUSINESS_MONTHLY || 'TBD', yearly: import.meta.env.VITE_PRICE_BUSINESS_YEARLY || 'TBD' },
  },
  demoEnabled: isDemoEnabled(import.meta.env.VITE_ENABLE_DEMO_DATA as string | undefined),
  aiGenerationEnabled: import.meta.env.VITE_ENABLE_AI_GENERATION === 'true',
};
