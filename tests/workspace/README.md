# Workspace context tests

Run with:

```sh
node --experimental-strip-types --test tests/workspace/workspace.test.mjs
```

These tests cover pure workspace-role and active-selection rules. They do not
claim a live Staging user/workspace integration test: the inspected Staging
workspace tables currently contain zero rows. The provider's Supabase queries
remain subject to authenticated-user RLS and must be validated with a legitimate
test account in a disposable or separately approved test environment.


## Content assignment and review workflow

The content workflow adapters use the Staging schema's `content_items`,
`client_content_assignments`, and `content_reviews` tables. Every operation is
scoped by `workspace_id`; Client assignment/review reads are further scoped to
the authenticated user ID. Owner/Admin-only assignment writes and Client-only
review inserts are guarded in the adapter and independently enforced by RLS.
Reviews are append-only decisions and do not themselves change a content item's
publishing status or trigger a publish action. Hosted end-to-end tests remain
blocked until approved test memberships/content rows exist in a disposable or
explicitly authorized test environment.
