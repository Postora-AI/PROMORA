# PROMORA live Auth integration test setup

This checklist is for the isolated Supabase test project only:

- Expected Supabase project ref: `nppeoxaamraysxxrgiak`
- Project name: `postora-ai-rls-test`
- Production project and the GitHub `main` branch must not be used for test fixtures.

## GitHub Actions secrets required for the hosted integration smoke test

Add these repository Actions secrets (Settings → Secrets and variables → Actions → Repository secrets):

| Secret | Purpose |
|---|---|
| `SUPABASE_STAGING_URL` | URL for the isolated test project |
| `SUPABASE_STAGING_ANON_KEY` | Publishable/legacy anon key for client-side RLS checks |
| `SUPABASE_PRODUCTION_PROJECT_REF` | Production project ref; used only as a deny-list guard |
| `SUPABASE_TEST_USER_A_EMAIL` | Existing, dedicated test account A |
| `SUPABASE_TEST_USER_A_PASSWORD` | Password for test account A |
| `SUPABASE_TEST_USER_B_EMAIL` | Existing, separate test account B |
| `SUPABASE_TEST_USER_B_PASSWORD` | Password for test account B |
| `SUPABASE_TEST_WORKSPACE_A_ID` | Existing workspace owned/membered by account A |
| `SUPABASE_TEST_WORKSPACE_B_ID` | Existing workspace owned/membered by account B |

The two test accounts must be different and each must be able to sign in with email/password. Each workspace must exist and have the matching user as a member. Do not reuse real customer accounts or production workspace IDs.

The workflow sets `SUPABASE_EXPECTED_PROJECT_REF` to the isolated project ref itself. The test runner refuses to execute if the URL points at a different project or matches the configured production ref.

## Extra configuration for the seven browser/Auth cases

The seven original live checks have been split into executable hosted suites. Session restore after client reinitialization using a shared storage adapter, refresh-token rotation, and global logout revocation now run from `tests/integration/supabase-auth-lifecycle.mjs` when the isolated test credentials are configured. The other four browser/provider checks remain in `tests/auth/auth.test.mjs` as explicit skips. The RLS smoke test remains separate in `tests/integration/supabase-auth-rls.mjs`.

- Session restore, refresh, and logout lifecycle use test account A. Route authorization and real profile-role checks require dedicated browser test identities and an application origin.
- Google OAuth callback requires Google to be enabled in the isolated Supabase project's Auth providers, valid Google OAuth client configuration, and an end-to-end browser callback. A successful OAuth URL-generation check alone does not prove a session was established.
- Password recovery requires a working email delivery path and an accessible test inbox so the actual recovery link can be consumed. A successful `resetPasswordForEmail` response alone does not prove the callback and password update work.

Until those prerequisites exist, only the three lifecycle tests can run automatically after the secrets are configured; the remaining four browser/provider cases must stay reported as skipped/blocked. Do not convert them to passing unit tests or mark the integration step green as proof of live Auth.

## Current observed state (7 December 2026)

The isolated project is healthy, but it currently contains zero Auth users, zero workspaces, and zero workspace memberships. The latest inspected GitHub Actions run had empty values for the staging URL, anon key, and service-role secret, and the integration script printed a skip message. The workflow has now been wired to the exact test fixture secret names and reports missing variable names without printing secret values.

The RLS smoke script is read-only and does not create accounts, workspaces, send emails, or modify user passwords. The service-role key is intentionally not required by this read-only script.
