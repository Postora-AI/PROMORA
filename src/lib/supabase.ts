// Supabase client — official @supabase/supabase-js.
// Sessions persist in localStorage (managed by supabase-js), tokens auto-refresh,
// and OAuth/recovery callbacks in the URL are detected automatically.
// When VITE_SUPABASE_* are unset the client is null. Demo access is then
// possible ONLY with the explicit VITE_ENABLE_DEMO_DATA=true opt-in (local
// development); otherwise workspace/admin access is blocked. Production must
// configure Supabase and must never enable demo mode. Auth is never faked.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isDemoEnabled } from './pure.ts';

const env = import.meta.env ?? {};
const url = (env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '');
const anon = env.VITE_SUPABASE_ANON_KEY as string | undefined;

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
  // AI provider calls stay disabled unless explicitly enabled; API keys remain server-side.
  aiGenerationEnabled: env.VITE_ENABLE_AI_GENERATION === 'true',
  aiImageGenerationEnabled: env.VITE_ENABLE_AI_GENERATION === 'true' && env.VITE_ENABLE_AI_IMAGE_GENERATION === 'true',
  aiVideoGenerationEnabled: env.VITE_ENABLE_AI_GENERATION === 'true' && env.VITE_ENABLE_AI_VIDEO_GENERATION === 'true',
  siteUrl: env.VITE_SITE_URL || (typeof window !== 'undefined' ? window.location.origin : ''),
  prices: {
    starter: { monthly: env.VITE_PRICE_STARTER_MONTHLY || 'TBD', yearly: env.VITE_PRICE_STARTER_YEARLY || 'TBD' },
    pro: { monthly: env.VITE_PRICE_PRO_MONTHLY || 'TBD', yearly: env.VITE_PRICE_PRO_YEARLY || 'TBD' },
    business: { monthly: env.VITE_PRICE_BUSINESS_MONTHLY || 'TBD', yearly: env.VITE_PRICE_BUSINESS_YEARLY || 'TBD' },
  },
  // Explicit opt-in only: demo access requires VITE_ENABLE_DEMO_DATA=true.
  // Unset/false (production default) blocks demo access entirely.
  demoEnabled: isDemoEnabled(env.VITE_ENABLE_DEMO_DATA as string | undefined),
};
