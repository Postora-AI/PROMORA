// Supabase client — official @supabase/supabase-js.
// Sessions persist in localStorage (managed by supabase-js), tokens auto-refresh,
// and OAuth/recovery callbacks in the URL are detected automatically.
// When VITE_SUPABASE_* are unset the client is null. Demo access is then
// possible ONLY with the explicit VITE_ENABLE_DEMO_DATA=true opt-in (local
// development); otherwise workspace/admin access is blocked. Production must
// configure Supabase and must never enable demo mode. Auth is never faked.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isDemoEnabled, resolveAuthSiteUrl } from './pure';

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '');
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigured = Boolean(url && anon);

export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(url as string, anon as string, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export const config = {
  siteUrl: resolveAuthSiteUrl(typeof window !== 'undefined' ? window.location.origin : undefined, import.meta.env.VITE_SITE_URL),
  prices: {
    starter: { monthly: import.meta.env.VITE_PRICE_STARTER_MONTHLY || 'TBD', yearly: import.meta.env.VITE_PRICE_STARTER_YEARLY || 'TBD' },
    pro: { monthly: import.meta.env.VITE_PRICE_PRO_MONTHLY || 'TBD', yearly: import.meta.env.VITE_PRICE_PRO_YEARLY || 'TBD' },
    business: { monthly: import.meta.env.VITE_PRICE_BUSINESS_MONTHLY || 'TBD', yearly: import.meta.env.VITE_PRICE_BUSINESS_YEARLY || 'TBD' },
  },
  // Explicit opt-in only: demo access requires VITE_ENABLE_DEMO_DATA=true.
  // Unset/false (production default) blocks demo access entirely.
  demoEnabled: isDemoEnabled(import.meta.env.VITE_ENABLE_DEMO_DATA as string | undefined),
  // Keep live AI disabled unless the Preview build explicitly enables it after provider credentials are verified.
  aiGenerationEnabled: import.meta.env.VITE_ENABLE_AI_GENERATION === 'true',
};
