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

A separate feature branch, `feature/preview-auth-browser-smoke`, now contains an opt-in Playwright/Chromium browser suite and a Preview CI step. The suite covers anonymous protected-route redirect with intended destination, real Supabase password login/session persistence across reload, and denial of `/admin` to a normal non-admin account. It is deliberately gated by three GitHub Actions secrets documented in `docs/PREVIEW_BROWSER_TEST_SETUP.md`. No credentials are committed. These tests have not yet executed against the hosted Preview because the secrets and dedicated test account have not been verified. This feature branch has not been merged into Preview.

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
