// Supabase-ready client layer.
// Uses the official REST/Auth endpoints directly so no extra dependency is required
// for the foundation build. When VITE_SUPABASE_* are set, auth calls go to Supabase;
// otherwise the UI shows a clear "backend not configured" state (never fake success).
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '');
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigured = Boolean(url && anon);

export async function supabaseAuth(path: string, body: Record<string, unknown>, method = 'POST') {
  if (!supabaseConfigured) throw new Error('BACKEND_NOT_CONFIGURED');
  const res = await fetch(`${url}/auth/v1/${path}`, {
    method,
    headers: { apikey: anon as string, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.msg || data?.error_description || data?.message || `Request failed (${res.status})`);
  return data;
}

export const config = {
  siteUrl: import.meta.env.VITE_SITE_URL || (typeof window !== 'undefined' ? window.location.origin : ''),
  prices: {
    starter: { monthly: import.meta.env.VITE_PRICE_STARTER_MONTHLY || 'TBD', yearly: import.meta.env.VITE_PRICE_STARTER_YEARLY || 'TBD' },
    pro: { monthly: import.meta.env.VITE_PRICE_PRO_MONTHLY || 'TBD', yearly: import.meta.env.VITE_PRICE_PRO_YEARLY || 'TBD' },
    business: { monthly: import.meta.env.VITE_PRICE_BUSINESS_MONTHLY || 'TBD', yearly: import.meta.env.VITE_PRICE_BUSINESS_YEARLY || 'TBD' },
  },
  demoEnabled: import.meta.env.VITE_ENABLE_DEMO_DATA !== 'false',
};
