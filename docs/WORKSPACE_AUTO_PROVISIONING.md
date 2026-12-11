# Workspace Auto-Provisioning

## Signup contract

A newly inserted Supabase Auth user is provisioned in the same database transaction:

1. Create a profile with the fixed platform role `user`.
2. Create one Free workspace unless the user already owns one.
3. The existing `workspaces_create_owner_membership` trigger adds the `workspace_owner` membership.
4. Signup metadata is used only for a display label (`workspace_name`, `company_name`, `full_name`, then email prefix). It never controls roles, ownership, or plan entitlements.

If provisioning fails, the Auth insert fails too; the system does not leave a successfully created account without its initial workspace.

## Existing accounts

Migration 007 backfills profiles and creates a Free workspace for existing Auth users who do not already own one. Existing workspace names and plans are preserved. Reapplying the migration does not duplicate workspaces.

## Verification

Run `npm run test:workspace` and `npm run test:security`. Dedicated tests cover signup bootstrap, metadata trust boundaries, display-name fallbacks, existing-user backfill, owner membership, and migration retry behavior.

The migration is committed to the feature branch only. Applying it to hosted Staging is a separate database mutation and is intentionally not part of CI or Preview deployment.

## Cloudflare Preview deployment

The isolated `promora-preview` Worker uses Cloudflare Workers Builds' Preview-specific command:

```sh
npx wrangler preview
```

This creates a branch Preview rather than deploying the production Worker. The Preview build configuration is separate from `production_settings`; the production deploy command and `main` branch settings remain unchanged.
