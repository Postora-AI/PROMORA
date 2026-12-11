# PROMORA Preview Release Report — 7 December 2026

## Release state

- Target branch: `preview/promora-rebuild`
- Verified baseline commit: `52d625c604204c33fcb181357d125ce1f57ba2f5`
- Cloudflare Pages project: `promora-preview`
- Latest verified Preview URL: https://6d7464fa.promora-preview.pages.dev
- Latest deployment ID: `6d7464fa-0566-4b9a-97e6-accaa65cb4b3`
- Cloudflare Preview build and deploy: SUCCESS
- Production branch: `main` — unchanged; no Production deployment initiated

## Dependency security

Validated on an isolated upgrade branch before promotion to Preview:

- Vite: `8.4.1`
- `@vitejs/plugin-react`: `6.3.1`
- `react-router-dom`: `7.18.7`
- `package-lock.json`: synchronized with `package.json`
- Clean install (`npm ci`): PASS
- TypeScript + production build: PASS
- `npm audit`: 0 vulnerabilities

The initial Cloudflare build exposed a package-lock mismatch. The lockfile was regenerated, clean install/build/audit were verified, and the synchronized lockfile was committed to Preview. The subsequent Preview deployment succeeded.

## Latest CI evidence

- Preview Checks run #183: SUCCESS — https://github.com/Postora-AI/PROMORA/actions/runs/47830469778
- Preview Security run #266: SUCCESS — https://github.com/Postora-AI/PROMORA/actions/runs/47830469652
- Isolated dependency-upgrade run: SUCCESS — https://github.com/Postora-AI/PROMORA/actions/runs/47829385062

Verified results:

| Suite | Result |
|---|---:|
| PostgreSQL security / RLS regression | 29/29 PASS |
| Four-role workspace RBAC | 29 PASS, 0 FAIL |
| AI endpoint CORS | 5/5 PASS |
| Meta OAuth security | 9/9 PASS |
| Auth regression | 32 PASS, 0 FAIL, 4 SKIPPED |
| TypeScript + production build | PASS |
| npm audit | 0 vulnerabilities |

The four skipped Auth tests are not counted as passes. The hosted Auth lifecycle and hosted cross-tenant RLS suites also remain skipped until isolated staging credentials and fixtures are supplied.

## Supabase staging state

- Project ref: `nppeoxaamraysxxrgiak`
- Project status: `ACTIVE_HEALTHY`
- Region: `ap-south-1`
- Applied migrations: 15
- Supabase security issue checks: 0 findings
- Supabase security advisor findings: 0
- Auth users / profiles / workspaces / memberships: 0 / 0 / 0 / 0

The following live checks remain blocked by missing dedicated staging fixtures and/or provider setup:

- 3 hosted Auth lifecycle checks: session restore, refresh-token rotation, global logout revocation
- Hosted cross-tenant RLS smoke test
- 4 browser/provider checks: protected-route session enforcement, Google OAuth callback session, password recovery callback/update, and real `profiles.role` admin restriction

The four browser/provider cases currently appear as explicit skipped placeholders in `tests/auth/auth.test.mjs`; they are not implemented browser automation yet. Google OAuth requires provider configuration. Password recovery requires a working email delivery route and accessible test inbox.

Required GitHub Actions secret names and safe fixture requirements are documented in `docs/LIVE_AUTH_TEST_SETUP.md`. Credentials must be stored only in GitHub Actions repository secrets, never in chat or source control. Use two disposable staging users and two distinct staging workspaces; do not use Production accounts or IDs.

## Browser automation added on the Preview feature branch

A separate feature branch, `feature/preview-auth-browser-smoke`, contains an opt-in Playwright/Chromium browser suite and a Preview CI step. It covers anonymous protected-route redirect with intended destination, real Supabase password login/session persistence across reload, and denial of `/admin` to a normal non-admin account. It is gated by three GitHub Actions secrets documented in `docs/PREVIEW_BROWSER_TEST_SETUP.md`; no credentials are committed.

Latest PR validation:
- Draft PR #5: https://github.com/Postora-AI/PROMORA/pull/5
- GitHub Actions run #189: SUCCESS — https://github.com/Postora-AI/PROMORA/actions/runs/47836493981
- Clean dependency install: PASS
- `npm audit`: 0 vulnerabilities
- TypeScript + Vite production build: PASS
- Auth/security unit suite: 32 PASS, 0 FAIL, 4 SKIPPED
- Hosted Auth lifecycle: 3 SKIPPED (staging credentials absent)
- Hosted cross-tenant RLS: SKIPPED (staging credentials and workspace fixtures absent)
- New Playwright browser suite: 3 SKIPPED (E2E secrets absent); Playwright/Chromium installation was skipped by the secret gate
- Preview source artifact uploaded: https://github.com/Postora-AI/PROMORA/actions/runs/47836493981/artifacts/16067650998 (260,421 bytes; SHA-256 `9fb56dfbb85f31b20c1ac435fc6e9761a841276e347e82ce3a96b53457b48142`)

The workflow secret condition was corrected and revalidated by run #189. PR #5 remains Draft and unmerged; the browser tests have not executed against the hosted Preview.

## Remaining implementation work

1. Provision the isolated staging Auth users/workspaces and repository secrets; run the 3 hosted lifecycle checks and cross-tenant RLS suite.
2. Configure the Playwright Preview secrets and run the three new browser smoke tests; then implement Google OAuth callback and password recovery email-link browser coverage.
3. Verify Meta OAuth, Page/Instagram connection, token refresh/revocation, publishing, and webhooks end-to-end with dedicated test assets.
4. Complete durable scheduling/job execution, retries, idempotency, and real publishing integration.
5. Complete real AI provider usage/credit metering and image/video provider delivery verification.
6. Implement payment checkout, signature-verified webhooks, subscription reconciliation, and invoice lifecycle before enabling checkout.
7. Complete external security review and operational readiness checks before any Production release.

## Release boundary

This report describes Preview validation only. The `main` branch was not changed and no Production deployment was initiated. A successful Preview build is not Production release approval.
