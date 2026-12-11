# PROMORA — Complete Source Inventory

> Technical audit extraction · Branch `arena/05371413-promora` · Base commit `5877442` (main) ·
> Audit conducted against commit `2f1c022`. Status legend: **VERIFIED** = present and inspected ·
> **PARTIALLY IMPLEMENTED** = present but incomplete · **NOT IMPLEMENTED** = absent ·
> **BLOCKED** = cannot function without external credentials/service.

## 1. Repository summary

| Metric | Value |
|---|---|
| Tracked files (git) | 31 |
| Source lines (src + migration + configs, approx.) | ~3,705 |
| Languages | TypeScript/TSX (React), CSS, SQL, HTML |
| App type | Vite + React 18 + TypeScript SPA, Tailwind CSS 3, react-router-dom 6, Recharts, lucide-react |
| Backend code in repo | **None** (no server, no Edge Functions, no Workers) — one SQL migration only |
| Tests | **None** (no test files, no test runner, no lint config) |
| CI/CD | **None** (no `.github/workflows`, no pipeline config) |

## 2. Complete file tree (tracked)

```
.env.example                                  config template (no real secrets)
.gitignore                                    node_modules, dist, .env*, logs, *.tsbuildinfo
README.md                                     product + integration documentation
index.html                                    SPA shell, fonts (Inter + Plus Jakarta Sans), SEO meta
package.json / package-lock.json              manifests (react 18.3, vite 5.4, tailwind 3.4, recharts 2.15, lucide-react 0.469, react-router-dom 6.28)
postcss.config.js                             tailwind + autoprefixer
tailwind.config.js                            design tokens (colors, 2 font families)
vite.config.ts                                dev/preview server (0.0.0.0:5173, allowedHosts: true)
tsconfig.json                                 strict TS, bundler resolution
public/favicon.svg                            PROMORA monogram favicon
src/
  main.tsx (16 lines)                         entry: BrowserRouter + StoreProvider
  App.tsx (129)                               47 routes, ErrorBoundary, AdminGate, 404
  index.css (85)                              design system v2 tokens/utilities
  vite-env.d.ts                               Vite client types
  components/
    ui.tsx (117)                              Logo, DemoBadge, StatusBadge, PageHead, Modal, EmptyState, Field, Toggle, StatCard, links
    layouts.tsx (210)                         PublicLayout, AppLayout (workspace shell), AdminLayout, AdminGuard
  lib/
    supabase.ts (30)                          env-gated Supabase Auth REST helper + config/prices
    store.tsx (139)                           demo-mode state (localStorage) + local caption/hashtag generators
    plans.ts (43)                           plan definitions + env-driven price placeholders
  pages/
    Home.tsx (209)                            landing page + dashboard preview
    Public.tsx (319)                          Features, HowItWorks, Solutions, Pricing, About, Contact, Faq, Legal x3
    Auth.tsx (210)                          Login, Signup, ForgotPassword, ResetPassword, VerifyEmail
    Dashboard.tsx (158)                       Overview, ScheduledPosts, PublishedPosts
    Agent.tsx (198)                         AI Agent chat + task builder + task lifecycle
    Studios.tsx (352)                         ContentStudio, ImageStudio, VideoStudio
    Calendar.tsx (223)                        month/week/day calendar, drag-and-drop, automation prefs
    AccountsAnalytics.tsx (321)               SocialAccounts, Analytics, SeoHub
    Workspace.tsx (309)                       BrandProfile, Notifications, Subscription, Settings, Profile, HelpCenter
    Admin.tsx (366)                           13 admin screens
supabase/
  migrations/001_initial_schema.sql (217)     13 tables, 2 functions, RLS policies (see DATABASE_SCHEMA_AND_RLS.md)
audit deliverables (this package)             10 Markdown reports + source ZIP (see §7)
```

Untracked/generated (excluded from source): `node_modules/`, `dist/`, `tsconfig.tsbuildinfo` (git-ignored).

## 3. Source files by layer

| Layer | Files | Status |
|---|---|---|
| Frontend SPA | all of `src/`, `index.html`, `public/` | VERIFIED — builds and runs |
| API client | `src/lib/supabase.ts` (only `fetch` call in the codebase) | PARTIALLY IMPLEMENTED — Auth endpoints only; no data-layer calls |
| Backend/API server | — | NOT IMPLEMENTED (no server code anywhere) |
| Edge Functions | — | NOT IMPLEMENTED |
| Database | `supabase/migrations/001_initial_schema.sql` | PARTIALLY IMPLEMENTED — schema + RLS exist; **not applied to any live project**; policies contain critical flaws (see SECURITY_VULNERABILITY_REPORT.md) |
| Config | `vite.config.ts`, `tailwind.config.js`, `postcss.config.js`, `tsconfig.json`, `.env.example` | VERIFIED |
| Scripts | `package.json` scripts: `dev`, `build`, `preview`, `typecheck` | VERIFIED |
| Migrations | 1 SQL file | VERIFIED (file exists; application to a hosted DB is BLOCKED — no project/credentials) |
| Tests | — | NOT IMPLEMENTED |
| CI/CD | — | NOT IMPLEMENTED |

## 4. Missing / empty / placeholder / incomplete files

- **Empty files:** none found.
- **Missing files that a production deployment would normally have:**
  - No backend service (Node/Worker/Edge) — publishing, AI calls, token exchange, webhooks have no home. **NOT IMPLEMENTED**
  - No `wrangler.toml` (Cloudflare) — **NOT IMPLEMENTED**
  - No `.github/workflows/*` (CI/CD) — **NOT IMPLEMENTED**
  - No test files / test config (`vitest.config.*`, `playwright.config.*`, `eslint.config.*`) — **NOT IMPLEMENTED**
  - No `supabase/config.toml`, no Edge Function folders — **NOT IMPLEMENTED**
  - No server-side `.env` handling code — **NOT IMPLEMENTED**
- **Placeholder/incomplete inside existing files:**
  - `src/lib/supabase.ts` — Auth REST helper only; returns tokens that callers discard; no session handling (see AUTHENTICATION_SECURITY_AUDIT.md)
  - `src/lib/store.tsx` — entire data layer is localStorage demo state + template generators (lines 122–136); clearly labelled demo, but it is **not** a database-backed store
  - `src/lib/plans.ts` — prices are env placeholders defaulting to `TBD`
  - `supabase/migrations/001_initial_schema.sql` — no indexes (beyond PK/unique), no triggers, no explicit GRANT/REVOKE, no `handle_new_user` trigger (see DATABASE_SCHEMA_AND_RLS.md)

## 5. Import integrity check

Automated check performed during this audit: every relative import in `src/**/*.tsx` was resolved against the filesystem.

- **Missing imports: none.** All 47 routes in `src/App.tsx` resolve to existing page components.
- External packages used: `react`, `react-dom`, `react-router-dom`, `lucide-react`, `recharts` — all present in `package.json`.

## 6. Route inventory (47)

Public (12): `/`, `/features`, `/how-it-works`, `/solutions`, `/pricing`, `/about`, `/contact`, `/faq`, `/privacy`, `/terms`, `/cookies`, `*` (404)
Auth (5): `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email`
Workspace (17): `/app`, `/app/agent`, `/app/accounts`, `/app/content`, `/app/image`, `/app/video`, `/app/calendar`, `/app/scheduled`, `/app/published`, `/app/analytics`, `/app/seo`, `/app/brand`, `/app/notifications`, `/app/subscription`, `/app/settings`, `/app/profile`, `/app/help`
Admin (13): `/admin` + `/users`, `/workspaces`, `/subscriptions`, `/plans`, `/usage`, `/integrations`, `/logs`, `/failed`, `/health`, `/support`, `/audit`, `/security`

Note: `/app/profile` exists as a route (linked from the shell) in addition to the 16 sidebar items.

## 7. Deliverables in this package

`COMPLETE_SOURCE_INVENTORY.md` (this file) · `DATABASE_SCHEMA_AND_RLS.md` ·
`AUTHENTICATION_SECURITY_AUDIT.md` · `BACKEND_API_DOCUMENTATION.md` ·
`SOCIAL_MEDIA_INTEGRATION_STATUS.md` · `AI_AND_PAYMENT_INTEGRATION_STATUS.md` ·
`DEPLOYMENT_AND_TEST_REPORT.md` · `SECURITY_VULNERABILITY_REPORT.md` ·
`ENVIRONMENT_VARIABLES_TEMPLATE.md` · `PROJECT_READINESS_REPORT.md` ·
`PROMORA-Complete-Source.zip` (full source export; excludes `node_modules`, `dist`, caches and any credentials — none exist in the repo).
