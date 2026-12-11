# PROMORA live Auth integration test setup

This checklist is for the isolated Supabase test project only:

- Expected Supabase project ref: `nppeoxaamraysxxrgiak`
- Project name: `postora-ai-rls-test`
- Production project and the GitHub `main` branch must not be used for test fixtures.

## GitHub Actions repository secrets

Add these repository Actions secrets (Settings → Secrets and variables → Actions → Repository secrets):

| Secret | Purpose |
|---|---|
| `SUPABASE_STAGING_URL` | URL for the isolated test project |
| `SUPABASE_STAGING_ANON_KEY` | Publishable/legacy anon key for client-side checks |
| `SUPABASE_PRODUCTION_PROJECT_REF` | Production project ref; used only as a deny-list guard |
| `SUPABASE_TEST_USER_A_EMAIL` | Existing, dedicated test account A |
| `SUPABASE_TEST_USER_A_PASSWORD` | Password for test account A |
| `SUPABASE_TEST_USER_B_EMAIL` | Existing, separate test account B |
| `SUPABASE_TEST_USER_B_PASSWORD` | Password for test account B |
| `SUPABASE_TEST_WORKSPACE_A_ID` | Existing workspace for account A |
| `SUPABASE_TEST_WORKSPACE_B_ID` | Existing workspace for account B |

The Preview workflow now maps these repository secrets into the exact environment variable names consumed by the test scripts. The lifecycle and RLS suites have separate opt-in gates:

- Auth lifecycle runs when the staging URL, publishable key, and User A credentials are present.
- Cross-tenant RLS runs only when both users, both workspaces, the staging credentials, and the production-ref deny-list are present.

No secret values are printed in CI logs. Missing values are reported by variable name only. The workflow hard-codes the expected isolated project ref and each script verifies that the URL points to it; the RLS script also refuses to run if it matches the configured production ref.

The two test accounts must be different and each must be able to sign in with email/password. Each workspace must have its matching test user recorded in `workspace_members` with the exact role `workspace_owner` (not merely `workspace_member` or `workspace_admin`). The live RLS test checks this authoritative membership role directly; `workspaces.owner_id` is legacy/creator metadata and is not treated as authorization. For the cross-tenant RLS assertions, seed at least one safe fixture row in BOTH workspaces for each of these tables: `workspace_members`, `brand_profiles`, `content_items`, `media_assets`, `publishing_jobs`, `ai_tasks`, `ai_credit_transactions`, `subscriptions`, `notifications`, `client_content_assignments`, and `content_reviews`. The test first confirms that each user can read its own tenant's fixture row, then verifies that the other tenant's row is hidden; empty tables can no longer produce a false-positive isolation result. `audit_logs` is excluded from this tenant-member matrix because its current SELECT policy is platform-admin-only. Do not reuse real customer accounts or production workspace IDs.

## Extra configuration for the four browser/provider cases

The four remaining live checks are explicit skips in `tests/auth/auth.test.mjs`:

- Protected-route authorization with a real hosted Supabase session.
- Google OAuth callback establishing a session.
- Password recovery callback and password update.
- Admin route restriction using a real `profiles.role`.

These require an accessible browser/application origin and dedicated staging identities. Google OAuth additionally requires Google to be enabled in the isolated Supabase Auth providers with valid OAuth client configuration. Password recovery requires a working email delivery path and an accessible test inbox so the actual recovery link can be consumed. A successful OAuth URL-generation or recovery-request response alone does not prove the callback established a session or updated a password.

The three hosted lifecycle checks (session restore, refresh-token rotation, and global logout revocation) run separately and do not prove the four browser/provider cases. The cross-tenant RLS smoke test is a separate read-only suite. Do not convert skipped integration cases to passing unit tests or mark them green as proof of live Auth.

## Current observed state (7 December 2026)

The isolated project was previously inspected with zero Auth users, zero workspaces, and zero workspace memberships. The repository therefore still needs dedicated disposable test fixtures and the secrets above before hosted lifecycle and RLS tests can run. The RLS smoke script is read-only and does not create accounts, workspaces, send emails, or modify passwords. A service-role key is intentionally not required by this read-only script.

## Safe fixture requirements

Create two dedicated test Auth users in the isolated project only, confirm email/password sign-in works, and create two separate workspaces with the corresponding user as a member. Keep the account-to-workspace pairing distinct (A only in workspace A; B only in workspace B). Store credentials only in GitHub Actions repository secrets. Never paste passwords, service-role keys, or provider secrets into source files, commits, issue comments, or chat.
