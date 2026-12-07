# Cloudflare Pages Preview Deployment

PROMORA's Vite frontend is deployed as a static site through the existing Cloudflare Pages project.

## Preview project

- Project: `promora-preview`
- URL: https://promora-preview.pages.dev
- Build command: `npm run build`
- Build output directory: `dist`
- Root directory: repository root (`/`)
- Production branch: `main`
- Production deployments: disabled for this Preview-only project
- Preview deployment mode: custom branch allowlist

The Preview branch allowlist includes:
- `preview/promora-rebuild`
- `feature/preview-auth-browser-smoke`

## Runtime configuration

The Pages Preview environment uses the Supabase staging project and sets:
- `VITE_ENABLE_DEMO_DATA=false`
- `VITE_SITE_URL=https://promora-preview.pages.dev`
- `VITE_SUPABASE_URL` to the staging Supabase project URL
- `VITE_SUPABASE_ANON_KEY` to the staging publishable/anon key

Never place service-role keys, Meta App Secrets, OAuth client secrets, or encryption keys in Vite-prefixed variables. Vite-prefixed values are shipped to the browser.

## Notes

This project is intentionally separate from Production. Do not enable production deployments or change the production project as part of Preview work. Cloudflare Workers Git builds are not the deployment target for this Vite static frontend; Supabase Edge Functions remain the backend runtime.
