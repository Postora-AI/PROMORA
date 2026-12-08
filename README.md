# PROMORA — Intelligence. Automation. Growth.

**Your Social Media. Your AI. Your Growth.**

PROMORA is a premium AI-powered Social Media Automation SaaS foundation: a complete
public website, user workspace, AI Agent interface, content/image/video studios,
content calendar & auto-scheduler, analytics, marketing intelligence, subscription
and billing-ready pricing, notifications, brand profiles — plus a protected admin
centre. It is built to be connected to real backends (Supabase/PostgreSQL, Meta
Graph APIs, AI providers, Cloudflare Workers/R2, payments) without redesign.

> **Honest-mode by design:** until backend credentials are configured, PROMORA runs
> in a clearly labelled **demo mode**. Data is sample data stored only in your
> browser. Nothing fakes a successful login, payment, social connection, image
> render or publish. Each such surface shows exactly what integration it needs.

---

## Brand design system

| Token | Value | Usage |
|---|---|---|
| Obsidian Black | `#0B0B0C` | primary dark surface |
| Champagne Gold | `#C9A961` | flat accent only — buttons, active states, key figures |
| Midnight Navy | `#101D36` | ~5–10% panels/highlights |
| Dark Burgundy | `#521D2A` | ~5% alerts/emphasis |
| Premium Ivory | `#F7F5F0` | text & light theme |

Typography (v2 enterprise system — two families only): **Plus Jakarta Sans**
(display/headings, semibold, −0.02em tracking) + **Inter** (body/UI, 15px/1.55).
Flat surfaces, hairline borders, 12px card radius, 10px control radius, no
gradients/glows/glassmorphism; gold is a restrained flat accent.
Logo: geometric champagne “P” monogram with neural nodes on obsidian
(`src/components/ui.tsx`, `public/favicon.svg`) — used for web, dashboard,
mobile and social marks. A light “Ivory” theme toggle is available throughout.

## Quick start

```bash
npm install
cp .env.example .env.local   # production-safe defaults (demo OFF); set VITE_ENABLE_DEMO_DATA=true only for local demo exploration
npm run dev                  # http://localhost:5173
npm run build                # typecheck + production build
```

For local demo exploration only, explicitly opt in with `VITE_ENABLE_DEMO_DATA=true` in `.env.local`. With the shipped defaults (demo off, no Supabase config) workspace/admin access is blocked — production must configure Supabase and must never enable demo mode.

## What’s inside

### Public website
Home (animated dashboard preview, problem/solution, agent spotlight, pricing
preview, FAQ, final CTA) · Features · How It Works · Solutions · Pricing
(monthly/yearly toggle, honest “TBD” launch pricing) · About · Contact ·
FAQ · Privacy · Terms · Cookies. SEO meta + semantic HTML throughout.

### Authentication (`/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email`)
Email/password with validation, visibility toggle, loading/error/success states,
Google OAuth entry point, terms consent. Calls Supabase Auth when
`VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` are set; otherwise shows a clear
“backend not configured” notice with a demo-workspace link — **never a fake login**.

### User workspace (`/app/...`)
Overview (accounts, published/scheduled/generated counts, engagement, credits,
upcoming schedule, activity, AI recommendations) · **AI Agent** (chat, task
builder with dates/daily volume/platforms/publishing mode, pipeline view,
pause/resume/edit/delete/retry, usage, automation history) · Social Accounts
(Facebook Pages & Instagram Professional via Meta OAuth setup flow, honest
“Not connected” states, per-account publishing mode, future platforms) ·
Content Studio (generator, brand voice, FB/IG previews, drafts, approval queue) ·
AI Image Studio (prompt/style/aspect, enhanced briefs, media library, attach to
post) · Video Studio (ideas, scripts, scenes, voiceover/subtitles, 9:16 preview,
script export) · Content Calendar (month/week/day, drag-and-drop rescheduling,
platform filters, automation preferences) · Scheduled & Published posts
(approve/reject/edit/reschedule/retry) · Analytics (Recharts, date ranges,
platform comparison, CSV export) · SEO & Hashtags (generator, caption scorer,
best-time chart, trends, competitor interface) · Brand Profile · Notifications
(+ preferences) · Subscription · Settings · Profile · Help Centre.

### Admin centre (`/admin/...`, role-gated)
Platform overview · Users · Workspaces · Subscriptions · Plans & AI Credits
(configurable) · Usage monitoring · Integration monitoring · Automation logs ·
Failed jobs (retry) · System health · Support queue · Audit logs · Security
settings. In production this area requires a verified server-side role
(Super Admin / Admin); in this foundation a demo gate previews the interface —
no real admin data exists to expose. Roles model: Super Admin, Admin, User,
Workspace Owner, Workspace Member.

## Architecture

```
src/
  components/   ui.tsx (logo, buttons, modals, badges) · layouts.tsx (public/app/admin shells)
  lib/          supabase.ts (env-gated client) · store.tsx (demo store + local generators) · plans.ts
  pages/        Home · Public · Auth · Dashboard · Agent · Studios · Calendar
                AccountsAnalytics · Workspace · Admin
supabase/migrations/001_initial_schema.sql   tables, RLS, tenant isolation, roles
.env.example                                 all configuration (no secrets in frontend)
```

**Target production stack:** React + TypeScript + Tailwind (this repo) ·
Supabase (Postgres + Auth + Row Level Security) · Cloudflare Workers + Cron
Triggers for scheduling/publishing jobs · Cloudflare R2 for media · Meta Graph
API for Facebook/Instagram · a configurable AI provider (e.g. Gemini) and image
provider server-side · a payment gateway with webhook verification.

### Database & security preparation
`supabase/migrations/001_initial_schema.sql` defines profiles (with roles),
workspaces, memberships, brand profiles, social accounts (encrypted token
*references* only), content, media assets, publishing jobs, AI tasks, credit
transactions, subscriptions, notifications and audit logs — with RLS enabled
and `is_workspace_member()` / `is_platform_admin()` policies for tenant
isolation and IDOR protection.

## Connecting real services (checklist)

1. **Supabase Auth** — set `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`; enable Email/password, Google and Apple under Authentication → Providers; configure email confirmation/templates and password recovery; and add the Preview + production site URLs (including `/app`, `/admin`, `/verify-email`, and `/reset-password`) to the Auth redirect allow list. Google requires a Google OAuth Web Client ID/Secret; Apple requires an Apple Services ID and Sign in with Apple client-secret JWT. Provider secrets stay in Supabase, never in `VITE_` variables. Supabase's built-in email sender is for testing only: its currently documented limit is 2 emails per project per hour and delivery is restricted to organization team-member addresses. The `email rate limit exceeded` error is generated by Supabase's mail service; a frontend cooldown prevents repeat clicks but cannot raise that server-side limit. Configure a custom SMTP provider under Authentication → SMTP Settings before expecting verification and recovery emails to reach arbitrary users, and keep email confirmation enabled. Auth UI includes `/login`, `/signup`, and a separate `/admin/login`; the Admin route checks `profiles.role` (`admin`/`super_admin`) from the database and never trusts client metadata. OAuth buttons only become live after the matching provider is enabled and credentials are configured.
2. **Meta (Facebook/Instagram)** — create a Meta app server-side, set
   `META_APP_ID`/`META_APP_SECRET` in your Worker (never `VITE_`), register the
   OAuth redirect URI, request `pages_manage_posts`, `publish_video`,
   `instagram_content_publish` etc. for App Review. The Connect buttons already
   build the official OAuth dialog URL when an App ID is present
   (`VITE_META_APP_ID` may be set only to *enable* the redirect in a build —
   the secret stays server-side).
3. **AI provider** — store `GEMINI_API_KEY` (or equivalent) server-side; add a
   Worker endpoint the Agent/Studios call. Local template generation is
   replaced by real generation at that boundary.
4. **Image/video providers** — server keys (`IMAGE_PROVIDER_API_KEY`, …);
   store renders in R2; previews in the studios consume the endpoint.
5. **Scheduling/publishing jobs** — Cloudflare Cron Trigger polls
   `publishing_jobs`, publishes via Graph API, writes results back; failures
   surface in Scheduled Posts + Notifications with retry.
6. **Payments** — connect a gateway, verify webhooks server-side, write
   `subscriptions` rows; set real prices in Admin → Plans & AI Credits
   (database-backed in production). Checkout stays disabled until then.
7. **Mail** — wire Contact/Help forms and notifications to your provider.

## Environment variables

See `.env.example`. Rule of thumb: `VITE_` values are public (publishable
anon key, site URL, price placeholders); **all secrets are server-only and
must never be committed or shipped to the browser.**

## Completed vs. requires integration

**Completed in this foundation:** full responsive public site + design system +
logo/favicon · auth interfaces with real Supabase wiring · complete workspace
(all 16 sections) with functional frontend interactions (calendar drag-and-drop,
agent task lifecycle, content/image/video studio workflows, approvals, filters,
modals, toasts, CSV/script exports, notification centre, brand persistence) ·
admin centre with role gate · database schema + RLS · env/config layer ·
README + integration guide.

**Requires API/backend integration:** real accounts & sessions · Meta OAuth
token exchange/refresh and publishing · live AI generation (text/image/video) ·
scheduled job execution · live analytics from platforms · payments · email
delivery · team invites · competitor/trend data feeds.

## Known limitations

- Demo mode stores data in `localStorage` only (single browser, no sync).
- Analytics/trends are labelled demo datasets, not live platform data.
- Image/video studios produce production-ready briefs/scripts locally;
  rendering needs provider keys server-side.
- Admin figures are illustrative until the database is connected.
- Legal pages are foundation templates — have counsel review before launch.

## Testing report

Verified during the foundation build:

- `npm run build` — TypeScript + Vite production build passes.
- Route audit — all public, auth, workspace (16) and admin (13) routes render;
  unknown paths show a branded 404.
- Interaction audit — every visible button has behaviour: navigation, filters,
  tabs/toggles, modals, forms with validation, calendar drag-and-drop,
  approve/reject/retry, exports (CSV/script downloads), toasts, theme toggle,
  mobile drawer navigation.
- Honesty audit — no fake auth success, payments, connections or metrics;
  demo data is badged; unavailable integrations explain their setup path.
- Responsive audit — layouts collapse cleanly to phone widths (drawer nav,
  stacked grids, scrollable tables, touch-sized controls).

Run it yourself: `npm run dev`, then click through Home → Explore Platform →
AI Agent → create a task → Calendar → Content Studio → Admin (via Settings →
“Platform administration”).

---

*PROMORA — Intelligence. Automation. Growth.*
