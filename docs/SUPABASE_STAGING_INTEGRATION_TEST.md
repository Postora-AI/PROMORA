# Supabase staging Auth + RLS integration test

This is an **opt-in, read-only** integration smoke test for a dedicated Supabase staging project. It uses two existing staging users and two workspaces. It does not create users, write application rows, or use a service-role key.

## Safety requirements

- Run only against a dedicated staging/test Supabase project with disposable data.
- Keep the production project ref in `SUPABASE_PRODUCTION_PROJECT_REF`; the script refuses to run if the target URL resolves to that ref.
- Set `SUPABASE_EXPECTED_PROJECT_REF` to the exact staging project ref. URL/ref mismatch aborts before login.
- Use two separate test accounts: user A must belong to workspace A; user B must belong to workspace B.
- Never use a production user's password. Do not commit credentials or put them in Vite `VITE_*` variables.
- The script needs only the public Supabase anon/publishable key and the two staging test users' email/passwords. No service-role key is accepted or needed.

## Environment

Set these variables in a temporary local shell/secret store (not a committed file):

```sh
SUPABASE_INTEGRATION_TESTS=true
SUPABASE_URL=https://<staging-project-ref>.supabase.co
SUPABASE_ANON_KEY=<staging-anon-or-publishable-key>
SUPABASE_EXPECTED_PROJECT_REF=<staging-project-ref>
SUPABASE_PRODUCTION_PROJECT_REF=<production-project-ref>
SUPABASE_USER_A_EMAIL=<workspace-a-test-user>
SUPABASE_USER_A_PASSWORD=<workspace-a-test-password>
SUPABASE_USER_B_EMAIL=<workspace-b-test-user>
SUPABASE_USER_B_PASSWORD=<workspace-b-test-password>
SUPABASE_WORKSPACE_A_ID=<workspace-a-uuid>
SUPABASE_WORKSPACE_B_ID=<workspace-b-uuid>
```

Run:

```sh
npm run test:integration:supabase
```

If `SUPABASE_INTEGRATION_TESTS` is not exactly `true`, the command prints SKIP and exits without making a network request.

## What it checks

- Hosted Auth password sign-in and `auth.getUser(access_token)` for two distinct users.
- Self-only profile visibility.
- Workspace A membership visibility and Workspace B isolation.
- Cross-workspace reads for workspace members, brand profiles, social accounts, content, media, publishing jobs, AI tasks, AI credit ledger, subscriptions, notifications, and audit logs.
- Client-role denial when reading the service-role-only `social_token_vault`.

All application table checks are read-only. Supabase RLS SELECT policies normally filter inaccessible rows to an empty result; unexpected errors are reported as failures rather than silently treated as success.

## Scope and limitations

This verifies real hosted Auth sessions and PostgREST RLS reads, not JWT signing internals, write-policy behavior, browser redirects, OAuth providers, or billing. Those require separate staging tests. The PGlite suite remains the fast local policy/trigger test; this script is the live staging companion.
