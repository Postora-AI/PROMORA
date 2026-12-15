# Meta OAuth token lifecycle — safe implementation plan

Status: design/audit only. No token refresh, database migration, Edge Function deployment, Cron activation, or live provider request is authorized by this document.

## Verified current state

- PR #49 head: `feature/instagram-unified-login-organic` (latest audited head `e984746da0a76980627540f1ca5b0670e68c4a64`); PR #49 remains Draft and is stacked on PR #6's `feature/preview-auth-browser-smoke` base.
- Staging project `postora-ai-rls-test` has `public.social_accounts.token_expires_at timestamptz NULL`.
- Staging migration ledger contains `20261207162841 / meta_oauth_selection_once`. This corrects the earlier statement that the ledger entry itself was missing.
- The PR #49 head tree contains `supabase/migrations/20261207180000_meta_oauth_selection_once.sql` (adds `selection_claimed_at`, its partial index, and a column comment), but the Staging migration ledger records the same migration name at version `20261207162841`. The exact timestamp/version does not match the checked-in filename, so semantic source is located but ledger-to-file provenance remains unresolved. Do not replay or rename either migration until commit history / deployment provenance confirms why the timestamps differ.
- The PR #49 OAuth callback currently does not persist `expires_in` or `token_expires_at`. The deployed Staging `meta-oauth` v12 source has the same gap: both Facebook Page and Instagram Unified Login flows save encrypted candidates without token expiry metadata.
- Staging `save_meta_social_account(uuid,text,text,text,text)` currently inserts `token_expires_at = NULL` and sets it to `NULL` on conflict. Its checked-in migration `20261207045006_atomic_meta_social_account_save.sql` matches the deployed function, confirming reconnect clears any previously known expiry. The current RPC has no expiry/lifecycle parameters.
- The publishing worker treats Meta error code 190 as `token_expired`, marks the account expired, and does not automatically retry. No token refresh implementation exists.

## Token types must not be conflated

### Facebook Page OAuth path

The current flow exchanges the short-lived Facebook user token, then discovers Page tokens. A Page token's lifetime must not be inferred from the user token's `expires_in`. Inspect the exact Page token with Meta's app-scoped `debug_token` endpoint and store the returned `expires_at` only when Meta supplies a valid, finite, positive timestamp. A missing/zero expiry is not proof of permanent validity; preserve an explicit `unknown` state in lifecycle metadata rather than inventing an expiry.

### Instagram Unified Login path

The current flow exchanges the authorization code and receives the Business Integration System User token used for assigned Instagram assets. The Unified Login configuration controls the token expiry behavior. Do not assume the Instagram Login refresh endpoint applies: this is not the Instagram Login token family.

Inspect the token with `debug_token` using an app access token for the same Meta app. Validate `is_valid`, `app_id`, token `type`, and `expires_at`; never return this response or token material to the browser. Only enable the documented expiring-System-User refresh path when Meta confirms the token type and a finite future expiry. If token type is unexpected, expiry is absent/ambiguous, or Meta rejects the refresh grant, do not attempt alternate refresh endpoints; mark lifecycle as unknown/reconnect-required and preserve fail-closed publishing.

## Refresh policy

- Refresh only tokens positively identified as expiring System User tokens and only while still valid.
- Use Meta's documented System User token refresh contract: `GET /{graph-version}/oauth/access_token` with `grant_type=fb_exchange_token`, app ID, app secret, `set_token_expires_in_60_days=true`, and the current System User token.
- Require a successful response containing a non-empty new token and a finite positive `expires_in`. Never log provider response bodies or tokens.
- Encrypt the replacement token before storage. Atomically replace the vault ciphertext and expiry metadata in one service-role-only transaction/RPC. Do not revoke the old token as part of the initial rollout; rotation/revocation is a separate, explicitly tested feature.
- Serialize refresh per social account (database row lock or dedicated lease) so concurrent scheduler invocations cannot overwrite a newer token or race on expiry.
- If the provider returns an ambiguous timeout, retain the currently stored ciphertext and expiry; do not overwrite with partial data. Re-inspect token validity before another attempt.
- If Meta returns OAuth code 190, an invalid token type, permission loss, business-asset removal, or a definitive refresh rejection, mark the account `expired` / reconnect-required and pause queued publishing. Do not repeatedly retry.
- Schedule refresh with a safety window before expiry (initial proposal: 7 days), with bounded retry/backoff for transient transport/provider errors. The schedule must remain inactive until isolated integration tests pass.

## Persistence changes required

1. Add a lifecycle classification such as `token_lifecycle_status` (`known_expiring`, `known_non_expiring`, `unknown`, `expired`, `reconnect_required`) and `token_last_checked_at`; keep `token_expires_at` nullable.
2. Extend the server-only save RPC to accept expiry and lifecycle metadata, validate them, and update account + encrypted vault atomically. Reconnect must not unconditionally clear a known expiry.
3. Add a service-role-only refresh RPC that uses row locking and a compare-and-swap condition on the previous expiry/token version. The RPC must not return ciphertext to browser roles.
4. Keep access to `social_token_vault` service-role-only. No browser/API response may contain token, app secret, app access token, encrypted token, or raw debug-token response.
5. Do not modify the existing one-time OAuth selection migration. Resolve its exact source provenance independently before any migration replay or baselining.

## Tests required before deployment

- Facebook Page token expiry is read from the Page token itself, not copied from the user token.
- Instagram Unified Login token type and expiry are validated before choosing a refresh strategy.
- Unknown/no-expiry tokens are not silently treated as refreshable or permanently valid.
- Only confirmed expiring System User tokens invoke the System User refresh grant.
- Refresh response without a token or finite expiry leaves the existing vault row unchanged.
- Concurrent refresh attempts serialize; stale refresh results cannot overwrite a newer ciphertext.
- Refresh transport timeout preserves the previous token and does not trigger blind retry.
- Error 190 / permission loss / asset removal pauses publishing and surfaces reconnect-required.
- Browser responses and logs contain no token or debug-token payload.
- Existing OAuth state one-time-use, workspace Owner/Admin checks, encrypted vault, and lease-guarded publishing tests continue to pass.
- Isolated Staging integration tests prove the RPC, vault transaction, worker pause, and scheduled refresh behavior before any scheduler is activated.

## Release gates

- Recover and review the exact source for migration ledger version `20261207162841`; do not replay a migration solely because its source file is missing from this branch.
- Confirm Meta app configuration and token type using a dedicated test business/account. Do not expose secrets in chat or CI logs.
- Apply new schema/function changes only through a reviewed, uniquely timestamped migration on the feature branch and isolated Staging.
- Deploy functions only after deployed/source drift is reconciled.
- Keep the publishing Cron inactive until concurrency, expiry, and provider integration tests pass.
- Do not claim hosted OAuth or real publishing success without an explicitly approved end-to-end test.

## Official Meta references

- [Access Tokens: Debugging and Error Handling](https://developers.facebook.com/docs/facebook-login/guides/access-tokens/debugging)
- [Install Apps and Generate Tokens — System User token refresh](https://developers.facebook.com/docs/business-management-apis/system-users/install-apps-and-generate-tokens/)

