# PROMORA Preview Release Report — 7 December 2026

## Release state

- Target branch: `preview/promora-rebuild`
- Latest verified commit: `e0575b1e51b6aa8b4a3cfcba3a08b0807ab7270f`
- Cloudflare Pages project: `promora-preview`
- Latest verified Preview deployment: https://d595fc2a.promora-preview.pages.dev
- Deployment ID: `d595fc2a-6e9d-4338-94f7-0d097d0256dc`
- Cloudflare build and deploy stages: SUCCESS
- Production branch: `main` — unchanged by this work

## Dependency security

Validated in an isolated upgrade branch before promoting to Preview:

- Vite: `8.4.1`
- `@vitejs/plugin-react`: `6.3.1`
- `react-router-dom`: `7.18.7`
- `package-lock.json`: regenerated and committed to Preview
- `npm ci`: PASS
- `npm run build`: PASS
- `npm audit`: 0 vulnerabilities (0 info, 0 low, 0 moderate, 0 high, 0 critical)

The first Cloudflare attempt failed because package.json and package-lock.json were out of sync. The lockfile was then regenerated, clean-install/build/audit verified, committed to Preview, and a subsequent Cloudflare build/deploy completed successfully.

## CI evidence

- Preview Checks run 182: PASS — https://github.com/Postora-AI/PROMORA/actions/runs/47830120713
- Preview Security run 264: PASS — https://github.com/Postora-AI/PROMORA/actions/runs/47830120786
- Isolated dependency upgrade run 2: PASS — https://github.com/Postora-AI/PROMORA/actions/runs/47829385062

Verified regression results:

| Suite | Result |
|---|---:|
| PostgreSQL security / RLS regression | 29/29 PASS |
| Four-role workspace RBAC | 29 PASS, 0 FAIL |
| AI endpoint CORS | 5/5 PASS |
| Meta OAuth security | 9/9 PASS |
| Auth regression | 32 PASS, 0 FAIL, 4 SKIPPED |
| TypeScript + production build | PASS |
| npm audit | 0 vulnerabilities |

Skipped tests are not counted as passes.

## Supabase staging state

Project `postora-ai-rls-test` (`nppeoxaamraysxxrgiak`) is `ACTIVE_HEALTHY` in `ap-south-1`.

- Applied migrations: 15
- Security issue checks: 0 findings
- Security advisor lints: 0
- Auth users: 0
- Profiles: 0
- Workspaces: 0
- Workspace memberships: 0

Because the isolated project currently has no Auth users or workspace fixtures, the following hosted tests remain skipped:

- 3 hosted Auth lifecycle tests (session restore, refresh-token rotation, global logout revocation)
- Cross-tenant hosted RLS smoke test
- 4 browser/provider checks (protected route, Google OAuth callback, password recovery callback/update, real profile-role admin restriction)

The workflow reports missing secret names only. Required GitHub Actions secrets are documented in `docs/LIVE_AUTH_TEST_SETUP.md`. Credentials must be stored in GitHub Actions secrets, never in chat or source control. Dedicated staging users and two separate workspaces must be created before these tests can run.

## Remaining implementation work

1. Configure staging Auth fixtures and secrets; run all hosted lifecycle and cross-tenant RLS tests.
2. Configure Google OAuth provider and email delivery; implement/execute real browser callback tests.
3. Complete Meta provider verification with a dedicated test Page/Instagram account; publishing, token refresh/revocation, and webhooks must be verified end-to-end before being described as live.
4. Complete durable scheduling/job execution, retry/idempotency, and publish integration.
5. Complete real AI provider usage/credit metering and image/video provider delivery checks.
6. Implement payment checkout, signature-verified webhooks, subscription reconciliation, and invoice lifecycle before enabling checkout.
7. Perform final external security review and operational readiness checks before Production.

## Release boundary

No changes were made to `main`, and no Production deployment was initiated. The Preview upgrade is not a Production release approval.
