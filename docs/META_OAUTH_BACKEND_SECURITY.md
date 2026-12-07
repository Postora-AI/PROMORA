# Meta OAuth backend security foundation

Status: **cryptographic primitives implemented; OAuth endpoints are not yet implemented**.

This module is server-only and must never be imported into the browser bundle. It provides:

- 32-byte cryptographically random OAuth state generation and SHA-256 state hashing.
- AES-256-GCM token encryption with a fresh 96-bit IV and authenticated 128-bit tag.
- Versioned ciphertext envelopes (\`v1.<iv>.<ciphertext>\`), so future key/format rotation can be explicit.
- Strict validation for an explicitly configured Meta Graph API version.
- Exact-origin HTTPS redirect validation.

## Required server-side secrets (not configured or verified by this change)

- \`META_APP_ID\` — Meta application ID (not secret).
- \`META_APP_SECRET\` — Meta application secret; server-side only.
- \`META_GRAPH_API_VERSION\` — explicitly selected and Meta-app-approved version (for example, use the version configured in the Meta developer dashboard; do not copy a sample version blindly).
- \`META_REDIRECT_URI\` — exact HTTPS callback URI registered in Meta.
- \`META_TOKEN_ENCRYPTION_KEY\` — base64 encoding of exactly 32 cryptographically random bytes. Generate and store it as a Supabase Edge Function secret. Never commit it or expose it as a Vite variable.

## Integration requirements before enabling account connections

1. Add server-generated, expiring, one-time OAuth state persisted as a SHA-256 hash and bound to the authenticated actor and workspace.
2. Re-check Owner/Admin membership at OAuth start, callback, and account selection.
3. Exchange authorization codes only inside a Supabase Edge Function; never send the app secret to the browser.
4. Discover only the Facebook Pages and linked Professional Instagram accounts explicitly authorized by the user.
5. Encrypt each Page/Instagram access token with \`encryptMetaToken\`; persist only ciphertext in \`public.social_token_vault\`. Never return tokens to the browser or log provider payloads.
6. Persist selected account metadata only after the user chooses the candidate account; enforce workspace-scoped uniqueness and idempotency.
7. Add disconnect/revocation, expiry handling, token rotation, audit events, rate limits and negative tests.
8. Verify against a dedicated staging Meta app and test user before enabling any production integration.

## Test

\`npm run test:meta-security\`

These tests verify local cryptographic behavior only. They do not prove Meta credentials, Graph API permissions, OAuth callback configuration, or a live social-account connection.
