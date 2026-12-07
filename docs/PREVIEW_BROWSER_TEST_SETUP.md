# PROMORA Preview browser smoke tests

The opt-in Playwright suite exercises the deployed Preview website in a real Chromium browser. It is separate from unit tests and does not pretend a skipped provider test passed.

## GitHub Actions secrets

Configure these repository secrets under Settings → Secrets and variables → Actions:

| Secret | Value |
|---|---|
| `PROMORA_E2E_BASE_URL` | HTTPS Cloudflare Pages Preview URL for the `promora-preview` project |
| `PROMORA_E2E_USER_EMAIL` | Dedicated disposable Supabase staging user |
| `PROMORA_E2E_USER_PASSWORD` | Password for that staging user |

The account must be a normal, non-admin user. The admin-denial test expects the “Administrator role required” screen. Do not use a customer or Production account. Never place credentials in chat, source files, or workflow YAML.

The workflow installs pinned Playwright and Chromium only when all three secrets are present. Without them, the browser tests are explicitly skipped by the Node test runner; the rest of CI remains independent.

## Browser coverage

1. Anonymous request to a protected workspace route redirects to `/login` and preserves the intended destination.
2. Real Supabase password login creates a browser session that survives a page reload.
3. A signed-in non-admin account is denied access to `/admin`.

The suite uses the deployed Preview origin and verifies HTTPS plus Cloudflare Pages' `.pages.dev` domain. It does not create users or mutate workspace records.

## Still not covered

Google OAuth callback and password recovery callback remain separate provider/email workflows. They need a dedicated Google test identity, provider configuration, an accessible recovery inbox, and a safe mechanism to consume the actual email link. The three browser tests above do not claim to cover those flows. Hosted Supabase lifecycle and cross-tenant RLS tests remain separate suites and still require their own documented staging fixtures/secrets.
