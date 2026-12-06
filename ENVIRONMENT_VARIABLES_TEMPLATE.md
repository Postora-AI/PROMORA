# PROMORA — Environment Variables Template (annotated)

> Source of truth in-repo: `.env.example`. Copy to `.env.local` for local dev.
> **No real secrets exist in this repository** (verified by scan). Values below are
> placeholders only. Rule: `VITE_*` = shipped to the browser (must be publishable);
> everything else must live **server-side only** (Supabase secrets / Worker env) and
> must never be committed or prefixed with `VITE_`.

## 1. Variables actually read by the frontend code

| Variable | Where read | Required for | Default if unset | Status |
|---|---|---|---|---|
| `VITE_SUPABASE_URL` | `src/lib/supabase.ts:5` | Real Supabase Auth | — (demo mode) | BLOCKED — no project configured |
| `VITE_SUPABASE_ANON_KEY` | `src/lib/supabase.ts:6` | Real Supabase Auth (publishable anon key) | — (demo mode) | BLOCKED |
| `VITE_SITE_URL` | `src/lib/supabase.ts:24` | OAuth/reset redirect base | `window.location.origin` | VERIFIED |
| `VITE_PRICE_STARTER_MONTHLY` / `_YEARLY` | `supabase.ts:26`, `plans.ts` | Pricing display | `TBD` | VERIFIED (placeholder) |
| `VITE_PRICE_PRO_MONTHLY` / `_YEARLY` | `supabase.ts:27` | Pricing display | `TBD` | VERIFIED (placeholder) |
| `VITE_PRICE_BUSINESS_MONTHLY` / `_YEARLY` | `supabase.ts:28` | Pricing display | `TBD` | VERIFIED (placeholder) |
| `VITE_ENABLE_DEMO_DATA` | `supabase.ts:30` | Demo-mode toggle (`!== 'false'`) | demo on | VERIFIED |
| `VITE_META_APP_ID` | `AccountsAnalytics.tsx:18` | Enables Meta OAuth dialog redirect | unset → explanatory toast | ⚠ **GAP: missing from `.env.example`** — add it (see §3) |

## 2. Server-only variables (declared as comments in `.env.example`, read by NO code yet)

| Variable | Intended consumer | Status |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Future backend/Edge Functions (bypasses RLS — guard fiercely) | NOT IMPLEMENTED — no backend exists to use it |
| `GEMINI_API_KEY` | Future AI proxy endpoint | NOT IMPLEMENTED |
| `IMAGE_PROVIDER_API_KEY` | Future image generation endpoint | NOT IMPLEMENTED |
| `META_APP_SECRET` | Future Meta OAuth code exchange / webhook verification | NOT IMPLEMENTED |
| `PAYMENT_GATEWAY_SECRET` | Future payment webhook verification | NOT IMPLEMENTED |

## 3. Gaps & recommendations found during audit

1. **`VITE_META_APP_ID` is used in code but absent from `.env.example`.** Add: `VITE_META_APP_ID=` with a comment that only the public App ID belongs client-side; the secret stays server-side.
2. **No video-provider key placeholder** — add `VIDEO_PROVIDER_API_KEY=` alongside the image key for parity with the Video Studio roadmap.
3. **No mail/SMTP placeholders** — password-reset and verification email delivery depend on Supabase Auth mail settings (dashboard-configured, not env) — document in deployment runbook rather than env.
4. **No `VITE_APP_ENV`/mode flag** — demo vs production behavior is currently driven by whether Supabase vars are present; consider an explicit `VITE_ENABLE_DEMO_DATA=false` cutover checklist item so demo data can never ship enabled unnoticed (the toggle already exists — enforce it at launch).
5. **Price placeholders** should move to the database (`plans` config) at launch per Admin → Plans design; env vars are a bootstrap fallback only.

## 4. Template (copy to `.env.local`)

```bash
# --- Frontend (publishable values only) ---
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_SITE_URL=http://localhost:5173
VITE_META_APP_ID=

VITE_PRICE_STARTER_MONTHLY=TBD
VITE_PRICE_STARTER_YEARLY=TBD
VITE_PRICE_PRO_MONTHLY=TBD
VITE_PRICE_PRO_YEARLY=TBD
VITE_PRICE_BUSINESS_MONTHLY=TBD
VITE_PRICE_BUSINESS_YEARLY=TBD

VITE_ENABLE_DEMO_DATA=false   # PROHIBITED in production; true = local dev demo opt-in only

# --- SERVER-SIDE ONLY (never prefix with VITE_, never commit real values) ---
# SUPABASE_SERVICE_ROLE_KEY=
# GEMINI_API_KEY=
# IMAGE_PROVIDER_API_KEY=
# VIDEO_PROVIDER_API_KEY=
# META_APP_SECRET=
# PAYMENT_GATEWAY_SECRET=
```

## 5. Secret hygiene verification (this audit)

- Grep across `src/`, `supabase/`, `index.html`, configs for private keys, `sk-…`, `ghp_…`, `xox…`, and assigned service-role values: **clean — no matches**.
- `.gitignore` excludes `.env`, `.env.local`, `.env.*.local` — VERIFIED.
- The only key-shaped value the app ever uses client-side is the publishable Supabase anon key (by design, when configured).
