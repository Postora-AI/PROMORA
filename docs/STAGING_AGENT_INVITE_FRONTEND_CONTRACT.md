# Staging Agent & Workspace Invite Frontend Contracts

Date: 2026-12-08
Scope: source-grounded contract specification for the recovered Staging `ai-agent` and `workspace-invite` Edge Functions compared with current Frontend source. Documentation only; no runtime, database, or hosted changes.

## 1. AI Agent: `ai-agent`

### Current frontend behavior

`src/pages/Agent.tsx` is currently a local demo workflow:
- `createTask` waits on a browser `setTimeout`, inserts a local task, creates synthetic first-week draft posts, notifications and activity entries, and labels them a local preview.
- Chat responses are also local state updates and timers.
- Pause/resume/retry/advance/edit/delete actions mutate the local store.
- The page displays a `DemoBadge` and states server-side execution requires provider configuration.
- It does not invoke `ai-agent` or read persisted `ai_tasks` / `content_items` from Supabase.

This is not autonomous AI execution. The existing disclosure is accurate and should remain until a real adapter and persisted-data refresh are implemented.

### Request contract

Authenticated JSON `POST` to `ai-agent`:

```json
{
  "workspace_id": "<uuid>",
  "request_id": "<uuid>",
  "instruction": "At least 12 characters",
  "start_date": "2026-12-10",
  "end_date": "2026-12-20",
  "daily_posts": 1,
  "daily_videos": 1,
  "platforms": "both",
  "publishing_mode": "approval_required",
  "brand": {},
  "time_zone": "Asia/Dhaka"
}
```

Validation:
- Unknown fields rejected.
- `workspace_id` and `request_id` must be UUIDs.
- Instruction 12–4000 characters.
- Inclusive date range, maximum 30 days.
- `daily_posts` and `daily_videos` each integer 0–5; total planned items must be 1–60.
- `platforms`: `facebook`, `instagram`, or `both`.
- `publishing_mode`: `automatic` or `approval_required`.
- `time_zone` must be a valid IANA time-zone identifier, max 64 characters.
- `brand` is an optional object; server normalizes invalid/missing values to an empty object.

The authenticated caller must be a workspace owner, admin, or member. The function also checks AI Agent entitlement and requires server-side Gemini configuration. It claims a request ID, consumes 20 workspace AI credits, generates and validates the exact requested number/distribution of items, then persists an `ai_tasks` record and `content_items`.

### Response and execution semantics

Success HTTP 200 returns:
- `task_id`, `summary`, `strategy`, `items_created`, `credits_used`, `credits_balance`, `request_id`, `mode`
- `execution: "drafts_persisted_no_posts_published"`

Important product truth:
- The recovered function only creates content drafts or approval-queue entries.
- Even `publishing_mode: "automatic"` does not publish posts; the function explicitly reports `drafts_persisted_no_posts_published`.
- Do not describe this endpoint as a live autonomous publisher or connect it to an auto-publishing claim.
- Reusing a request ID returns HTTP 409 `request_id_already_used`; it is not a poll/resume endpoint.
- Failure paths attempt to delete partially inserted content and refund the credit debit; the client must surface refund-pending failures distinctly.

### Frontend adapter requirements

1. Add a real Supabase function invocation only when an authenticated workspace is selected and the feature is enabled.
2. Generate and persist a UUID request ID per user-submitted campaign attempt; do not reuse the browser-local task ID unless it is a UUID and its lifecycle is well-defined.
3. Map date range, daily counts, platform selection, publishing mode, timezone, and brand profile to the exact request fields.
4. Obtain the active workspace's actual IANA timezone; do not assume the UI display string `Asia/Dhaka (UTC+06:00)` is valid (the valid value is `Asia/Dhaka`).
5. Replace synthetic local post creation with refresh/read of persisted `ai_tasks` and `content_items` after successful response. Avoid duplicating rows on retry.
6. Map returned `task_id` and `items_created` into the UI. Show that drafts/approval items were created; do not claim they were published.
7. Keep pause/resume/retry controls disabled or clearly demo-only until there are actual server-side task-control APIs. The recovered function does not expose these actions.
8. Keep chat as brief-builder assistance unless a separate conversational endpoint exists; `ai-agent` only accepts campaign-planning payloads, not chat messages.
9. Test unauthorized users, cross-workspace access, entitlement denial, insufficient credits, duplicate request IDs, date/count bounds, exact per-day item distribution, timezone conversion, failure cleanup/refund, and that no publishing worker is triggered.

## 2. Workspace invitations: `workspace-invite`

### Current frontend behavior

`src/pages/Workspace.tsx` Settings → Team & roles shows two hard-coded sample rows. “Invite member” only displays a toast; it does not ask for an email or role and does not invoke the Edge Function. No real invitation can currently be sent from this screen.

### Request contract

Authenticated JSON `POST` to `workspace-invite`:

```json
{
  "workspace_id": "<uuid>",
  "email": "person@example.com",
  "role": "workspace_member"
}
```

- Only these three keys are accepted.
- Workspace ID must be UUID.
- Email is trimmed, lowercased, validated, max 254 characters.
- Roles accepted by the payload validator: `workspace_owner`, `workspace_admin`, `workspace_member`, `workspace_client`.
- Body max 4096 bytes.
- Caller must be authenticated and a workspace Owner or Admin.
- Admin can invite only `workspace_member` or `workspace_client`; Owner is not restricted by this Admin-only rule.
- Invite redirect is read from `PROMORA_INVITE_REDIRECT_URL` (default preview login URL) and must pass the configured-origin allow-list.
- Auth invite is sent via Supabase Admin API. Membership insertion is then attempted using the caller JWT so RLS independently enforces hierarchy.

Success HTTP 200:
```json
{ "ok": true, "role": "workspace_member", "invitation_sent": true }
```

Known error codes include `unauthorized`, `workspace_access_denied`, `member_management_denied`, `admins_can_only_invite_members_or_clients`, `invite_redirect_not_allowed`, `invite_failed`, and `membership_assignment_failed`.

### Frontend requirements and product decision

1. Replace hard-coded sample members with a workspace-scoped member/invitation query; do not display fabricated people or invitation states in a live workspace.
2. Add an email field and role selector with options derived from the current caller role. For Admin, expose Member and Client only. For Owner, expose only roles the product intentionally allows.
3. Require explicit confirmation before sending. Show pending/sent/failed states from actual API results, not optimistic fake rows.
4. Invoke `workspace-invite` using the current Supabase session. Never call Supabase Admin APIs directly from the browser.
5. Refresh actual workspace membership/invitation data after success.
6. Handle the partial-failure case: the auth invitation may have been sent before membership assignment fails. Show a clear recovery state; do not blindly retry and create confusing duplicate invitations.
7. Do not imply that a sent invite means the user has accepted or joined.
8. Test Owner/Admin/member permission matrix, invalid email, cross-workspace access, redirect allow-list failure, invite provider failure, membership RLS rejection, and duplicate/re-invite behavior.

## 3. Shared non-actions and deployment gates

- These endpoints are recovered Staging source, not proof that their required environment variables, SMTP/email delivery, AI provider, entitlements, or current frontend workspace context are configured correctly.
- No Staging SQL, migration, Edge Function, Storage, secrets, Cron, or production publishing settings changed.
- No automatic publishing was activated. AI Agent plan generation creates drafts/approval entries only.
- No Production or `main` changes.
- No Stripe, checkout, billing, or payment setup.
