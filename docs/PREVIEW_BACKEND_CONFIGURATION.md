# PROMORA Preview backend configuration

Updated: 7 December 2026

The Cloudflare Pages project `promora-preview` is connected to the isolated Supabase test project `postora-ai-rls-test`.

## Cloudflare Pages Preview build variables

The following Preview-only variables are configured in the Cloudflare Pages project settings:

- `VITE_SUPABASE_URL` — isolated Supabase project URL
- `VITE_SUPABASE_ANON_KEY` — Supabase publishable key (safe for browser use; never use a service-role key here)
- `VITE_ENABLE_DEMO_DATA=false` — disables demo fallback so Preview must use real hosted Auth
- `VITE_SITE_URL` — canonical Preview Pages origin

The Production environment variables were left unchanged. No production branch or production deployment settings were changed.

## Backend-only database tables

`ai_generation_requests`, `meta_oauth_sessions`, and `social_token_vault` are backend-only. The `anon` and `authenticated` roles have no table privileges and explicit deny-all RLS policies. The Supabase security advisor previously reported these as RLS-enabled tables without policies; this was an intentional backend-only posture, now made explicit in the database. Only `service_role` has table privileges and it bypasses RLS by design. Never add browser-facing policies to these tables.

## Still required outside source control

The Meta OAuth Edge Function requires these Supabase Edge Function secrets to be added through the Supabase Dashboard:

- `META_APP_ID`
- `META_APP_SECRET`
- `META_GRAPH_API_VERSION`
- `META_REDIRECT_URI`
- `META_FRONTEND_RETURN_URL`
- `META_TOKEN_ENCRYPTION_KEY`

Never place `META_APP_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, or `META_TOKEN_ENCRYPTION_KEY` in Cloudflare `VITE_*` variables, frontend source, GitHub commits, or this file.

## Live integration test prerequisites

The isolated Supabase project currently has no dedicated Auth test users, workspaces, or memberships. The hosted lifecycle and cross-tenant RLS suites therefore remain blocked until dedicated disposable staging fixtures and the corresponding GitHub Actions repository secrets are configured. The tests intentionally refuse to use Production accounts or project refs.
