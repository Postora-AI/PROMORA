# Meta OAuth backend implementation

A server-side Facebook Login / Pages flow for Facebook Pages and linked Instagram Professional accounts.

## Required Edge Function secrets (not yet verified/configured)

- META_APP_ID
- META_APP_SECRET
- META_GRAPH_API_VERSION (explicit Meta-approved version)
- META_REDIRECT_URI (exact Supabase callback: https://<project>.supabase.co/functions/v1/meta-oauth/callback)
- META_FRONTEND_RETURN_URL (exact HTTPS Preview app URL ending in /app/accounts)
- META_TOKEN_ENCRYPTION_KEY (base64 encoding of exactly 32 cryptographically random bytes)

Never place app secret or encryption key in Vite/public environment variables.

## Flow

1. Authenticated Owner/Admin starts an OAuth session for a workspace and platform.
2. The server stores only a SHA-256 hash of a 256-bit random state, bound to actor, workspace, platform, and 10-minute expiry.
3. Meta redirects to the Edge Function callback. State is atomically consumed before server-side code exchange.
4. The function exchanges the code and long-lived user token, discovers Page/linked Instagram candidates, and encrypts the candidate bundle in a public-schema table with RLS enabled and all access revoked from anon/authenticated; service role only.
5. Browser receives only an opaque session UUID; authenticated Owner/Admin lists safe metadata and explicitly selects an account.
6. Selected Page token is encrypted with AES-256-GCM and stored in social_token_vault; metadata is written to social_accounts.

## Limits

This is Facebook Login with Page-linked Instagram Professional account discovery. Meta App review, business verification, exact callback registration, approved permissions, and server secrets remain external prerequisites. Token refresh, provider-side permission revocation, and publishing remain future work. The workspace UI supports local disconnect, which deletes the encrypted token-vault row and marks the account revoked in PROMORA. A deployed function is not proof of a live Meta connection.

## Meta account disconnect
The Edge Function accepts a strict `disconnect` action containing only a UUID social-account id. It authenticates the caller, loads the account's workspace from the database, enforces Owner/Admin membership, and calls a service-role-only SECURITY INVOKER RPC. The RPC marks only Facebook/Instagram accounts revoked and deletes the encrypted token-vault row in the same transaction. Direct authenticated execution is revoked. This is a local PROMORA disconnect; provider-side app-permission revocation is not implemented.
