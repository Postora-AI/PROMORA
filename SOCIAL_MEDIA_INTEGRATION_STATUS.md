# PROMORA — Social Media Integration Status

> Scope: `src/pages/AccountsAnalytics.tsx` (SocialAccounts), `src/lib/store.tsx` (demo publishing),
> `supabase/migrations/001_initial_schema.sql` (`social_accounts`, `publishing_jobs` tables).
> **Verdict: no social integration works. Every Meta surface is a UI shell over demo state.**
> The UI is honest about this ("Not connected", setup modals) — but nothing is connected,
> exchanged, refreshed, published, uploaded, measured, or received via webhook.

## 1. Capability-by-capability status

| Capability | Status | Evidence |
|---|---|---|
| Facebook OAuth (dialog URL) | PARTIALLY IMPLEMENTED (front half only) | `AccountsAnalytics.tsx:16–21` `attemptOAuth()` builds `https://www.facebook.com/v21.0/dialog/oauth?client_id=…&redirect_uri=…&scope=pages_show_list,pages_manage_posts,publish_video&response_type=code` **only if** `VITE_META_APP_ID` is set — a variable that is not even in `.env.example`. Without it, the button shows an explanatory toast. |
| OAuth code exchange (code → short/long-lived token) | NOT IMPLEMENTED | No server endpoint, no `POST` to `graph.facebook.com/oauth/access_token` anywhere (grep: no `graph.facebook.com` in src). The `?code=` return is never parsed. |
| Token storage (encrypted) | NOT IMPLEMENTED | Schema has `social_accounts.token_ref` (migration line 53) intended as an encrypted reference, but no code writes it. ⚠ Under current RLS any workspace member can SELECT it (V-04). |
| Token refresh / expiry handling | NOT IMPLEMENTED | No refresh code; `token_expires_at` is never read or written. |
| Facebook Page selection/listing | NOT IMPLEMENTED | Modal explains selection happens in Meta's dialog; no `/me/accounts` call exists. Page choice dropdown is decorative. |
| Instagram Professional connection | NOT IMPLEMENTED | Same OAuth shell; no Instagram-specific flow, no IG user ID resolution, no Business Account linkage check. |
| Disconnect / revoke | NOT IMPLEMENTED | Button shows a toast ("appears once an account is authorised"). No `DELETE` permission call, no token revocation, no status update. |
| Post publishing (FB/IG) | NOT IMPLEMENTED — **demo only** | "Publish/schedule" actions mutate `localStorage` demo posts (`store.tsx`); no Graph API publish call (`/{page-id}/feed`, `/media`) exists. |
| Scheduled publishing | NOT IMPLEMENTED — **demo only** | Calendar/scheduler manipulates local dates; no cron, no worker, no `publishing_jobs` execution. |
| Media uploads (photo/video/Reels) | NOT IMPLEMENTED | Image/Video studios produce briefs/scripts; uploads go to a local media list (filenames only). No resumable upload, no R2, no Graph media containers. |
| Analytics/insights ingestion | NOT IMPLEMENTED — **demo datasets** | Analytics charts render hardcoded series; no Insights API calls. Labelled demo in UI. |
| Webhook handling | NOT IMPLEMENTED | No webhook endpoint, no `hub.verify_token` handshake, no subscription to page/IG events. |
| Future platforms (YouTube/TikTok/LinkedIn/Pinterest) | NOT IMPLEMENTED | Cards in UI only ("Planned" + notify toast). Schema enum anticipates them; no code. |

## 2. What actually exists

1. **OAuth dialog URL construction** (`AccountsAnalytics.tsx:21`) — correct host/version/scope shape, gated on `VITE_META_APP_ID`. This is the *only* real integration code.
2. **Honest status UI** — accounts always render "Not connected"; the app never fabricates a connected state. Publishing-mode selects (Automatic vs Approval Required) persist to local demo state only.
3. **Schema groundwork** — `social_accounts` (platform enum, external_account_id, token_ref, token_expires_at, publishing_mode, status) and `publishing_jobs` (attempts, error_detail, run_at) are reasonable shapes for a future implementation — with the RLS/token-exposure caveat (V-04).

## 3. Security requirements for the real implementation (none currently enforced)

- Exchange codes and store tokens **server-side only**; encrypt at rest (envelope encryption / vault); never expose `token_ref` to clients (column-level REVOKE).
- Validate OAuth `state` parameter (CSRF) — the current dialog URL has no `state` at all.
- Request minimum permissions; handle `pages_show_list` Page tokens (long-lived Page access tokens derived server-side), IG content publishing permissions, token expiry/refresh, and revoked-permission errors.
- Respect Meta platform limits (IG publish quotas, video processing states) and App Review requirements.
- Webhook signature verification (`X-Hub-Signature-256`) for any event receiver.

## 4. Summary

Working integrations: **none**. Mock/demo implementations: OAuth button (front-half), connect/disconnect/manage flows, publishing, scheduling, media, analytics — all simulated in `localStorage` and clearly labelled as demo in the UI. The codebase is a faithful interface shell awaiting a backend; treat every social feature as NOT IMPLEMENTED until a server-side Meta integration is built and verified with a real test Page/IG account.
