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

<!-- branch write verification -->
