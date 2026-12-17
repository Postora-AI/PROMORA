# PR #47 Hosted Preview Validation Checklist

This checklist is a release gate for the AI backend compatibility work. It is not evidence that any hosted check has passed.

## Preview deployment
- [ ] Confirm the Cloudflare Pages deployment is for `feature/ai-backend-foundation-compatibility-ready`.
- [ ] Confirm the deployment commit is the current PR head.
- [ ] Confirm initialize, clone, build, and deploy stages all succeed.
- [ ] Confirm the deployed URL serves the expected application build.

## Browser E2E
- [ ] Sign up / sign in and verify the authenticated workspace context.
- [ ] Verify workspace membership and client-role restrictions.
- [ ] Verify Image Studio and Video Studio remain disabled while kill switches are false.
- [ ] Verify no paid Gemini/provider request is sent.
- [ ] Exercise media UI only with safe, disposable test assets.
- [ ] Capture browser console and network failures; do not expose tokens or secrets.

## Storage API — disposable environment only
- [ ] Create a fresh media asset and obtain a signed upload URL.
- [ ] Upload an allowed test object and complete server-side inspection.
- [ ] Confirm overwrite of an already validated object key is rejected.
- [ ] Confirm validated-only signed download works.
- [ ] Confirm deletion/cleanup works and replacement creates a new asset/key.
- [ ] Confirm unrelated workspace members and client roles cannot access the object.

## Safety boundaries
- Do not apply migrations or change data, policies, Storage, secrets, or Edge Functions in Hosted Staging or Production for this checklist.
- Do not use a paid Supabase branch or paid AI provider.
- Keep PR #47 Draft and unmerged; do not modify `main`, Production, Stripe, or billing.
- Mark a check complete only with a recorded run, deployment, or reproducible test result.