// PROMORA security test suite — runs migrations 001 through 009 against a disposable
// embedded Postgres (PGlite/WASM) with a stubbed Supabase `auth` schema.
// This executes REAL PostgreSQL RLS/trigger/grant enforcement. It does NOT touch
// any hosted Supabase project. Exit code 0 = all tests passed, 1 = failures.
//
// Harness-only accommodations (documented, do not ship to a real project):
//  - `create extension pgcrypto` is stripped (PGlite already provides gen_random_uuid()).
//  - auth.users/auth.uid()/roles are stubbed to mirror Supabase (auth.uid() reads
//    the `app.user_id` GUC; service_role has BYPASSRLS like real Supabase).
//  - Seed data is inserted between 001 and 002 (before the role-guard trigger exists),
//    exactly as pre-existing production data would already exist before 002 runs.

import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const results = [];
function record(name, pass, detail = '') {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

const stripExt = (sql) => sql.replace(/create extension if not exists pgcrypto;/gi, '-- (pgcrypto stripped for PGlite harness)');
const sql001 = stripExt(readFileSync(new URL('../../supabase/migrations/001_initial_schema.sql', import.meta.url), 'utf8'));
const sql002 = readFileSync(new URL('../../supabase/migrations/002_security_hardening.sql', import.meta.url), 'utf8');
const sql003 = readFileSync(new URL('../../supabase/migrations/003_admin_credits_media.sql', import.meta.url), 'utf8');
const sql004 = readFileSync(new URL('../../supabase/migrations/004_generation_jobs.sql', import.meta.url), 'utf8');
const sql005 = readFileSync(new URL('../../supabase/migrations/005_media_storage_tenant_isolation.sql', import.meta.url), 'utf8');
const sql006 = readFileSync(new URL('../../supabase/migrations/006_notifications_recipient_isolation.sql', import.meta.url), 'utf8');
const sql007 = readFileSync(new URL('../../supabase/migrations/007_social_metric_snapshots.sql', import.meta.url), 'utf8');
const sql008 = readFileSync(new URL('../../supabase/migrations/008_meta_oauth_sessions_and_account_rpcs.sql', import.meta.url), 'utf8');
const sql009 = readFileSync(new URL('../../supabase/migrations/009_meta_insights_sync_scheduler.sql', import.meta.url), 'utf8');

const db = new PGlite();
const OWNER_A = '11111111-1111-1111-1111-111111111111';
const MEMBER_A = '22222222-2222-2222-2222-222222222222';
const OWNER_B = '33333333-3333-3333-3333-333333333333';
const ADMIN = '44444444-4444-4444-4444-444444444444';
const OUTSIDER = '55555555-5555-5555-5555-555555555555';
const NEWUSER = '66666666-6666-6666-6666-666666666666';

async function asUser(uid) {
  await db.exec(`SET ROLE authenticated; SELECT set_config('app.user_id', '${uid}', false);`);
}
async function asService() {
  await db.exec(`SET ROLE service_role; SELECT set_config('app.user_id', '', false);`);
}
async function asSuper() {
  await db.exec(`RESET ROLE; SELECT set_config('app.user_id', '', false);`);
}
async function attempt(fn) {
  try { const r = await fn(); return { ok: true, rows: r.rows ?? [], error: null }; }
  catch (e) { return { ok: false, rows: [], error: String(e.message || e).split('\n')[0] }; }
}

async function main() {
  // --- Stub Supabase environment -------------------------------------------
  await db.exec(`
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb);
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
  `);
  await db.exec(sql001);

  // --- Seed (pre-002 data, as would exist in production) --------------------
  await db.exec(`
    INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
      ('${OWNER_A}', 'owner@a.example', '{"full_name":"Owner A"}'),
      ('${MEMBER_A}', 'member@a.example', '{"full_name":"Member A"}'),
      ('${OWNER_B}', 'owner@b.example', '{"full_name":"Owner B"}'),
      ('${ADMIN}', 'admin@promora.example', '{"full_name":"Platform Admin"}'),
      ('${OUTSIDER}', 'outsider@example.com', '{"full_name":"Outsider"}');
    INSERT INTO public.profiles (id, email, full_name, role) VALUES
      ('${OWNER_A}', 'owner@a.example', 'Owner A', 'user'),
      ('${MEMBER_A}', 'member@a.example', 'Member A', 'user'),
      ('${OWNER_B}', 'owner@b.example', 'Owner B', 'user'),
      ('${ADMIN}', 'admin@promora.example', 'Platform Admin', 'admin'),
      ('${OUTSIDER}', 'outsider@example.com', 'Outsider', 'user');
    INSERT INTO public.workspaces (id, name, owner_id, plan) VALUES
      ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Workspace A', '${OWNER_A}', 'free'),
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Workspace B', '${OWNER_B}', 'free');
    INSERT INTO public.workspace_members (workspace_id, user_id, role) VALUES
      ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '${OWNER_A}', 'workspace_owner'),
      ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '${MEMBER_A}', 'workspace_member'),
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '${OWNER_B}', 'workspace_owner');
    INSERT INTO public.social_accounts (id, workspace_id, platform, external_account_id, display_name, token_ref) VALUES
      ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'facebook', 'fb-page-1', 'Demo Page', 'ENCRYPTED-TOKEN-SECRET'),
      ('99999999-9999-9999-9999-999999999999', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'facebook', 'fb-page-2', 'Workspace B Page', null);
    INSERT INTO public.content_items (id, workspace_id, title, caption, status) VALUES
      ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'A post', 'hello', 'draft'),
      ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'B post', 'secret b', 'draft');
    INSERT INTO public.subscriptions (workspace_id, plan, status) VALUES
      ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'free', 'active');
    INSERT INTO public.notifications (id, workspace_id, user_id, title, body) VALUES
      ('77777777-7777-7777-7777-777777777777', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '${OWNER_A}', 'Owner private inbox', 'owner-only'),
      ('88888888-8888-8888-8888-888888888888', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '${MEMBER_A}', 'Member private inbox', 'member-only');
    INSERT INTO public.audit_logs (actor_id, actor_role, action) VALUES
      ('${ADMIN}', 'admin', 'seed');
  `);

  // --- Apply hardening migration -------------------------------------------
  await db.exec(sql002);
  await db.exec(sql003);
  await db.exec(sql004);
  await db.exec(sql005);
  await db.exec(sql006);
  await db.exec(sql007);
  await db.exec(sql008);
  await db.exec(sql009);
  await db.exec(`GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;`); // harness only
  await db.exec(`GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;`); // (003 tables) harness only

  const WS_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const WS_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  const superRead = async (sql, params) => { await asSuper(); return db.query(sql, params); };

  // === Test 1: normal user cannot become super_admin =======================
  await asUser(MEMBER_A);
  let r = await attempt(() => db.query(`UPDATE public.profiles SET role='super_admin' WHERE id=$1 RETURNING id`, [MEMBER_A]));
  await asSuper();
  let check = await db.query(`SELECT role FROM public.profiles WHERE id=$1`, [MEMBER_A]);
  record('1. user cannot become super_admin', !r.ok || r.rows.length === 0 ? check.rows[0].role === 'user' : false,
    `attempt ok=${r.ok} err=${r.error || '-'} role=${check.rows[0].role}`);

  // === Test 2: normal user cannot become admin =============================
  await asUser(OUTSIDER);
  r = await attempt(() => db.query(`UPDATE public.profiles SET role='admin' WHERE id=$1 RETURNING id`, [OUTSIDER]));
  await asSuper();
  check = await db.query(`SELECT role FROM public.profiles WHERE id=$1`, [OUTSIDER]);
  record('2. user cannot become admin', (!r.ok || r.rows.length === 0) && check.rows[0].role === 'user',
    `attempt ok=${r.ok} err=${r.error || '-'} role=${check.rows[0].role}`);

  // === Test 3: member cannot promote self to owner / add members ==========
  await asUser(MEMBER_A);
  const selfPromote = await attempt(() => db.query(
    `UPDATE public.workspace_members SET role='workspace_owner' WHERE workspace_id=$1 AND user_id=$2 RETURNING user_id`, [WS_A, MEMBER_A]));
  const addMember = await attempt(() => db.query(
    `INSERT INTO public.workspace_members (workspace_id, user_id, role) VALUES ($1,$2,'workspace_owner') RETURNING user_id`, [WS_A, OUTSIDER]));
  record('3. member cannot become owner / create memberships',
    (selfPromote.rows.length === 0) && !addMember.ok,
    `promote rows=${selfPromote.rows.length}; insert ok=${addMember.ok} err=${addMember.error || '-'}`);

  // === Test 4: member cannot delete workspace ==============================
  await asUser(MEMBER_A);
  r = await attempt(() => db.query(`DELETE FROM public.workspaces WHERE id=$1 RETURNING id`, [WS_A]));
  record('4. member cannot delete workspace', r.rows.length === 0, `deleted rows=${r.rows.length}`);

  // === Test 5: member cannot grant credits ================================
  await asUser(MEMBER_A);
  r = await attempt(() => db.query(
    `INSERT INTO public.ai_credit_transactions (workspace_id, delta, reason) VALUES ($1, 1000000, 'mint') RETURNING id`, [WS_A]));
  record('5. member cannot mint AI credits', !r.ok, `insert ok=${r.ok} err=${r.error || '-'}`);

  // === Test 6: member/owner cannot modify subscription plan ===============
  await asUser(MEMBER_A);
  const memberPlan = await attempt(() => db.query(
    `UPDATE public.subscriptions SET plan='business' WHERE workspace_id=$1 RETURNING workspace_id`, [WS_A]));
  await asUser(OWNER_A);
  const ownerPlan = await attempt(() => db.query(
    `UPDATE public.subscriptions SET plan='business' WHERE workspace_id=$1 RETURNING workspace_id`, [WS_A]));
  const still = await superRead(`SELECT plan FROM public.subscriptions WHERE workspace_id=$1`, [WS_A]);
  record('6. subscription plan not client-writable', !memberPlan.ok && !ownerPlan.ok && still.rows[0].plan === 'free',
    `member ok=${memberPlan.ok} owner ok=${ownerPlan.ok} plan=${still.rows[0].plan}`);

  // === Test 7: cross-workspace isolation ====================================
  await asUser(MEMBER_A);
  const readB = await attempt(() => db.query(`SELECT id FROM public.workspaces WHERE id=$1`, [WS_B]));
  const readBContent = await attempt(() => db.query(`SELECT id FROM public.content_items WHERE workspace_id=$1`, [WS_B]));
  const updB = await attempt(() => db.query(`UPDATE public.content_items SET title='pwned' WHERE workspace_id=$1 RETURNING id`, [WS_B]));
  const delB = await attempt(() => db.query(`DELETE FROM public.content_items WHERE workspace_id=$1 RETURNING id`, [WS_B]));
  record('7. workspace A cannot read/modify/delete workspace B data',
    readB.rows.length === 0 && readBContent.rows.length === 0 && updB.rows.length === 0 && delB.rows.length === 0,
    `reads=${readB.rows.length}/${readBContent.rows.length} upd=${updB.rows.length} del=${delB.rows.length}`);

  // === Test 8: social token_ref not readable/writable by members ==========
  await asUser(MEMBER_A);
  const readToken = await attempt(() => db.query(`SELECT token_ref FROM public.social_accounts WHERE workspace_id=$1`, [WS_A]));
  const readVault = await attempt(() => db.query(`SELECT encrypted_token FROM public.social_token_vault WHERE workspace_id=$1`, [WS_A]));
  await asSuper();
  const vault = await db.query(`SELECT encrypted_token FROM public.social_token_vault WHERE workspace_id=$1`, [WS_A]);
  const cleared = await db.query(`SELECT token_ref FROM public.social_accounts WHERE workspace_id=$1`, [WS_A]);
  record('8. token_ref hidden from members; migrated to vault',
    !readToken.ok && !readVault.ok && vault.rows.length === 1 && cleared.rows[0].token_ref === null,
    `member token read ok=${readToken.ok} vault read ok=${readVault.ok} vaultRows=${vault.rows.length} token_ref=${cleared.rows[0].token_ref}`);

  // === Test 9: audit logs immutable for clients ============================
  await asUser(MEMBER_A);
  const insAudit = await attempt(() => db.query(`INSERT INTO public.audit_logs (actor_id, action) VALUES ($1,'forge') RETURNING id`, [MEMBER_A]));
  const updAudit = await attempt(() => db.query(`UPDATE public.audit_logs SET action='forged' RETURNING id`));
  const delAudit = await attempt(() => db.query(`DELETE FROM public.audit_logs RETURNING id`));
  record('9. unauthorized user cannot modify audit logs', !insAudit.ok && !updAudit.ok && !delAudit.ok,
    `insert ok=${insAudit.ok} update ok=${updAudit.ok} delete ok=${delAudit.ok}`);

  // === Test 10: owner positive permissions still work ======================
  await asUser(OWNER_A);
  const updWs = await attempt(() => db.query(`UPDATE public.workspaces SET name='Workspace A Renamed' WHERE id=$1 RETURNING id`, [WS_A]));
  const addMem = await attempt(() => db.query(
    `INSERT INTO public.workspace_members (workspace_id, user_id, role) VALUES ($1,$2,'workspace_member') RETURNING user_id`, [WS_A, OUTSIDER]));
  const readSub = await attempt(() => db.query(`SELECT plan FROM public.subscriptions WHERE workspace_id=$1`, [WS_A]));
  const readSoc = await attempt(() => db.query(`SELECT platform, display_name FROM public.social_accounts WHERE workspace_id=$1`, [WS_A]));
  record('10. owner permissions work (rename, invite, read billing/social meta)',
    updWs.rows.length === 1 && addMem.ok && readSub.rows.length === 1 && readSoc.rows.length === 1,
    `rename=${updWs.rows.length} invite ok=${addMem.ok} subRows=${readSub.rows.length} socialRows=${readSoc.rows.length}`);

  // === Extra A: last owner cannot be demoted/deleted =======================
  await asUser(OWNER_A);
  const demote = await attempt(() => db.query(
    `UPDATE public.workspace_members SET role='workspace_member' WHERE workspace_id=$1 AND user_id=$2 RETURNING user_id`, [WS_A, OWNER_A]));
  record('11. last owner cannot be demoted', !demote.ok, `ok=${demote.ok} err=${demote.error || '-'}`);

  // === Extra B: member positive paths (read/create content) ================
  await asUser(MEMBER_A);
  const readContent = await attempt(() => db.query(`SELECT id FROM public.content_items WHERE workspace_id=$1`, [WS_A]));
  const createContent = await attempt(() => db.query(
    `INSERT INTO public.content_items (workspace_id, title, caption, status) VALUES ($1,'Member post','hi','draft') RETURNING id`, [WS_A]));
  record('12. member can read/create content in own workspace', readContent.rows.length >= 1 && createContent.ok,
    `read=${readContent.rows.length} create ok=${createContent.ok}`);

  // === Extra C: platform admin can read audit logs =========================
  await asUser(ADMIN);
  const readAudit = await attempt(() => db.query(`SELECT id, action FROM public.audit_logs`));
  record('13. platform admin can read audit logs', readAudit.rows.length >= 1, `rows=${readAudit.rows.length}`);

  // === Extra D: signup bootstrap creates profile with fixed role ===========
  await asSuper();
  await db.query(`INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ($1,'new@example.com','{"full_name":"New User"}')`, [NEWUSER]);
  const boot = await db.query(`SELECT role, full_name FROM public.profiles WHERE id=$1`, [NEWUSER]);
  record('14. signup bootstrap creates profile role=user', boot.rows.length === 1 && boot.rows[0].role === 'user',
    boot.rows.length ? `role=${boot.rows[0].role} name=${boot.rows[0].full_name}` : 'no profile row');

  // === Extra E: service role (backend) can grant credits ===================
  await asService();
  const grant = await attempt(() => db.query(
    `INSERT INTO public.ai_credit_transactions (workspace_id, delta, reason) VALUES ($1, 500, 'plan grant') RETURNING id`, [WS_A]));
  record('15. service role can append credit ledger (backend path)', grant.ok, `ok=${grant.ok} err=${grant.error || '-'}`);

  // === Extra F: non-member sees nothing ====================================
  // (OUTSIDER was legitimately invited to Workspace A in Test 10, so use NEWUSER,
  // who has a profile but no membership anywhere.)
  await asUser(NEWUSER);
  const outRead = await attempt(() => db.query(`SELECT id FROM public.workspaces`));
  const outContent = await attempt(() => db.query(`SELECT id FROM public.content_items`));
  record('16. non-member sees no workspace/content rows', outRead.rows.length === 0 && outContent.rows.length === 0,
    `workspaces=${outRead.rows.length} content=${outContent.rows.length}`);


  // === Migration 003: admin credit RPCs + entitlements =====================
  // Baseline: Test 15 already granted WS_A 500 credits via the service path.
  const balanceOf = async (ws) =>
    (await db.query(`SELECT public.credit_balance($1::uuid) AS b`, [ws])).rows[0].b;
  await asUser(MEMBER_A);
  const baseA = await balanceOf(WS_A);

  // 17. Non-admin cannot adjust credits via RPC
  await asUser(OWNER_A);
  const t17 = await attempt(() => db.query(`SELECT public.admin_adjust_credits($1::uuid, 100, 'test grant', 'k17')`, [WS_A]));
  record('17. non-admin cannot adjust credits via RPC', !t17.ok && /admin/i.test(t17.error || ''), `ok=${t17.ok} err=${t17.error || '-'}`);

  // 18. Admin adjustment applies once; idempotent retry is a no-op (+audit row)
  await asUser(ADMIN);
  const t18a = await attempt(() => db.query(`SELECT public.admin_adjust_credits($1::uuid, 500, 'launch credits', 'adj-1') AS j`, [WS_A]));
  const t18b = await attempt(() => db.query(`SELECT public.admin_adjust_credits($1::uuid, 500, 'launch credits', 'adj-1') AS j`, [WS_A]));
  const t18bal = await balanceOf(WS_A);
  const t18audit = await attempt(() => db.query(`SELECT count(*)::int AS c FROM public.credit_adjustments WHERE workspace_id=$1 AND idempotency_key='adj-1'`, [WS_A]));
  record('18. admin adjustment idempotent + audited',
    t18a.ok && t18a.rows[0].j.applied === true && t18b.rows[0].j.duplicate === true &&
    t18bal === baseA + 500 && t18audit.rows[0]?.c === 1,
    `bal=${t18bal} base=${baseA} audits=${t18audit.rows[0]?.c}`);

  // 19. Balance can never go negative
  const t19 = await attempt(() => db.query(`SELECT public.admin_adjust_credits($1::uuid, -999999, 'overdraw attempt', 'adj-neg')`, [WS_A]));
  const t19bal = await balanceOf(WS_A);
  record('19. balance floor: overdraw rejected, balance unchanged',
    !t19.ok && /insufficient/i.test(t19.error || '') && t19bal === baseA + 500,
    `ok=${t19.ok} err=${t19.error || '-'} bal=${t19bal}`);

  // 20. Member spends own-workspace credits; duplicate spend is a no-op
  await asUser(MEMBER_A);
  const t20a = await attempt(() => db.query(`SELECT public.spend_credits($1::uuid, 40, 'image gen', 'spend-1') AS j`, [WS_A]));
  const t20b = await attempt(() => db.query(`SELECT public.spend_credits($1::uuid, 40, 'image gen', 'spend-1') AS j`, [WS_A]));
  const t20bal = await balanceOf(WS_A);
  record('20. member spend applies once (idempotent)',
    t20a.ok && t20a.rows[0].j.balance_after === baseA + 460 && t20b.rows[0].j.duplicate === true && t20bal === baseA + 460,
    `bal=${t20bal} err=${t20a.error || '-'}`);

  // 21. Cross-workspace spend is denied
  const t21 = await attempt(() => db.query(`SELECT public.spend_credits($1::uuid, 10, 'foreign spend', 'spend-x')`, [WS_B]));
  await asUser(ADMIN);
  const t21bal = await balanceOf(WS_B);
  await asUser(MEMBER_A);
  record('21. cross-workspace spend denied', !t21.ok && /member/i.test(t21.error || '') && t21bal === 0,
    `ok=${t21.ok} err=${t21.error || '-'} balB=${t21bal}`);

  // 22. Members cannot mint credits via the refund RPC
  const t22 = await attempt(() => db.query(`SELECT public.refund_credits($1::uuid, 1000, 'fake refund', 'ref-fake')`, [WS_A]));
  const t22bal = await balanceOf(WS_A);
  record('22. member cannot self-refund/mint credits', !t22.ok && t22bal === baseA + 460,
    `ok=${t22.ok} err=${t22.error || '-'} bal=${t22bal}`);

  // 23. Service-role refund (failed generation) restores the spend
  await asService();
  const t23 = await attempt(() => db.query(`SELECT public.refund_credits($1::uuid, 40, 'image gen failed', 'ref-1') AS j`, [WS_A]));
  const t23bal = await balanceOf(WS_A);
  record('23. service-role failed-generation refund restores balance',
    t23.ok && t23.rows[0].j.applied === true && t23bal === baseA + 500,
    `bal=${t23bal} err=${t23.error || '-'}`);

  // 24. Balance reads are workspace-scoped
  await asUser(MEMBER_A);
  const t24a = await attempt(() => db.query(`SELECT public.credit_balance($1::uuid) AS b`, [WS_A]));
  const t24b = await attempt(() => db.query(`SELECT public.credit_balance($1::uuid) AS b`, [WS_B]));
  record('24. credit_balance is workspace-scoped',
    t24a.ok && t24a.rows[0].b === baseA + 500 && !t24b.ok,
    `own=${t24a.rows[0]?.b} foreign ok=${t24b.ok} err=${t24b.error || '-'}`);

  // 25. Admin sets entitlement + custom limit; member reads own, cannot write
  await asUser(ADMIN);
  const t25a = await attempt(() => db.query(`SELECT public.admin_set_feature_entitlement($1::uuid, 'long_video', true, 12) AS j`, [WS_A]));
  await asUser(MEMBER_A);
  const t25read = await attempt(() => db.query(`SELECT feature, enabled, limit_value FROM public.feature_entitlements WHERE workspace_id=$1`, [WS_A]));
  const t25write = await attempt(() => db.query(`INSERT INTO public.feature_entitlements (workspace_id, feature, enabled) VALUES ($1, 'hacked_feature', true)`, [WS_A]));
  record('25. entitlement grant + custom limit; member read-only',
    t25a.ok && t25a.rows[0].j.limit_value === 12 && t25read.rows.length === 1 &&
    t25read.rows[0].limit_value === 12 && !t25write.ok,
    `limit=${t25a.rows[0]?.j?.limit_value} read=${t25read.rows.length} writeOk=${t25write.ok}`);

  // 26. Zero delta / blank reason admin adjustments are rejected
  await asUser(ADMIN);
  const t26a = await attempt(() => db.query(`SELECT public.admin_adjust_credits($1::uuid, 0, 'zero delta', 'adj-bad-1')`, [WS_A]));
  const t26b = await attempt(() => db.query(`SELECT public.admin_adjust_credits($1::uuid, 10, 'x', 'adj-bad-2')`, [WS_A]));
  const t26bal = await balanceOf(WS_A);
  record('26. zero/blank admin adjustments rejected', !t26a.ok && !t26b.ok && t26bal === baseA + 500,
    `a ok=${t26a.ok} b ok=${t26b.ok} bal=${t26bal}`);

  // 27. Ledger is append-only for authenticated (no UPDATE)
  const t27 = await attempt(() => db.query(`UPDATE public.ai_credit_transactions SET delta = 99999 WHERE workspace_id = $1`, [WS_A]));
  const t27bal = await balanceOf(WS_A);
  record('27. credit ledger immutable to authenticated', !t27.ok && t27bal === baseA + 500,
    `ok=${t27.ok} err=${t27.error || '-'} bal=${t27bal}`);

  // 28. Workspace owner_id remains a valid membership path even without a membership row.
  await asSuper();
  const OWNER_ONLY_WS = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
  await db.query(`INSERT INTO public.workspaces (id, name, owner_id, plan) VALUES ($1, 'Owner-only workspace', $2, 'free')`, [OWNER_ONLY_WS, NEWUSER]);
  await asUser(NEWUSER);
  const ownerFallback = await attempt(() => db.query(`SELECT id FROM public.workspaces WHERE id=$1`, [OWNER_ONLY_WS]));
  const helperFallback = await attempt(() => db.query(`SELECT public.is_workspace_member($1::uuid) AS member`, [OWNER_ONLY_WS]));
  record('28. workspace owner_id fallback survives migration 003',
    ownerFallback.rows.length === 1 && helperFallback.ok && helperFallback.rows[0].member === true,
    `workspaceRows=${ownerFallback.rows.length} helper=${helperFallback.rows[0]?.member} err=${helperFallback.error || '-'}`);

  // ---- 004: generation_jobs (Edge-Function job tracking) -------------------
  // 29. Service role records a job; workspace members can read it back.
  await asService();
  const t29 = await attempt(() => db.query(
    `INSERT INTO public.generation_jobs (workspace_id, user_id, kind, client_request_id, status, provider, credits_charged)
     VALUES ($1, $2, 'video_clip', 'job-req-1', 'queued', 'test-provider', 25) RETURNING id`, [WS_A, OWNER_A]));
  const JOB_ID = t29.rows[0]?.id;
  await asUser(MEMBER_A);
  const t29read = await attempt(() => db.query(`SELECT id, status FROM public.generation_jobs WHERE id = $1`, [JOB_ID]));
  record('29. generation job recorded by service; workspace member reads own job',
    t29.ok && t29read.rows.length === 1,
    `insertOk=${t29.ok} rows=${t29read.rows.length} err=${t29.error || '-'}`);

  // 30. Cross-workspace reads denied in both directions; outsider sees nothing.
  await asUser(OWNER_B);
  const t30a = await attempt(() => db.query(`SELECT id FROM public.generation_jobs WHERE workspace_id = $1`, [WS_A]));
  await asUser(NEWUSER); // true outsider (OUTSIDER joined WS_A legitimately in Test 10)
  const t30b = await attempt(() => db.query(`SELECT id FROM public.generation_jobs WHERE workspace_id = $1`, [WS_A]));
  record('30. cross-workspace + outsider job reads denied',
    t30a.rows.length === 0 && t30b.rows.length === 0,
    `otherWsRows=${t30a.rows.length} outsiderRows=${t30b.rows.length}`);

  // 31. Members cannot forge or mutate jobs (writes are service-role only).
  await asUser(OWNER_A);
  const t31a = await attempt(() => db.query(
    `INSERT INTO public.generation_jobs (workspace_id, kind, client_request_id) VALUES ($1, 'video_clip', 'forged-1') RETURNING id`, [WS_A]));
  const t31b = await attempt(() => db.query(
    `UPDATE public.generation_jobs SET status = 'succeeded' WHERE id = $1 RETURNING id`, [JOB_ID]));
  record('31. member cannot insert or update generation jobs',
    t31a.rows.length === 0 && t31b.rows.length === 0,
    `inserted=${t31a.rows.length} updated=${t31b.rows.length} errs=${t31a.error || '-'} / ${t31b.error || '-'}`);

  // 32. Idempotency: the same (workspace, client_request_id) cannot be created twice.
  await asService();
  const t32 = await attempt(() => db.query(
    `INSERT INTO public.generation_jobs (workspace_id, kind, client_request_id) VALUES ($1, 'video_clip', 'job-req-1')`, [WS_A]));
  record('32. duplicate client_request_id rejected (unique per workspace)',
    !t32.ok && /unique|duplicate/i.test(t32.error || ''),
    `ok=${t32.ok} err=${t32.error || '-'}`);

  // 33. Credit idempotency end-to-end for jobs: replayed spend/refund move money once.
  const t33pre = await attempt(() => db.query(`SELECT public.credit_balance($1::uuid) AS b`, [WS_A]));
  const balBefore = t33pre.rows[0].b;
  const t33a = await attempt(() => db.query(`SELECT (public.spend_credits($1::uuid, 25, 'video clip job-req-1', 'job-req-1')) ->> 'applied' AS applied`, [WS_A]));
  const t33b = await attempt(() => db.query(`SELECT (public.spend_credits($1::uuid, 25, 'video clip job-req-1', 'job-req-1')) ->> 'applied' AS applied`, [WS_A]));
  const t33c = await attempt(() => db.query(`SELECT (public.refund_credits($1::uuid, 25, 'job-req-1 failed', 'job-req-1:refund')) ->> 'applied' AS applied`, [WS_A]));
  const t33d = await attempt(() => db.query(`SELECT (public.refund_credits($1::uuid, 25, 'job-req-1 failed', 'job-req-1:refund')) ->> 'applied' AS applied`, [WS_A]));
  const t33post = await attempt(() => db.query(`SELECT public.credit_balance($1::uuid) AS b`, [WS_A]));
  record('33. job spend+refund idempotent (replays apply once, balance restored)',
    t33a.rows[0].applied === 'true' && t33b.rows[0].applied === 'false'
    && t33c.rows[0].applied === 'true' && t33d.rows[0].applied === 'false'
    && t33post.rows[0].b === balBefore,
    `spend1=${t33a.rows[0]?.applied} spend2=${t33b.rows[0]?.applied} refund1=${t33c.rows[0]?.applied} refund2=${t33d.rows[0]?.applied} bal=${balBefore}->${t33post.rows[0]?.b}`);

  // 34. media_assets provenance columns + source chain (image edits/renders).
  const t34a = await attempt(() => db.query(
    `INSERT INTO public.media_assets (workspace_id, kind, storage_key, provider, meta) VALUES ($1, 'image', $2, 'test-provider', '{"w":1024}'::jsonb) RETURNING id`, [WS_A, `${WS_A}/image/src.png`]));
  const SRC_ID = t34a.rows[0]?.id;
  const t34b = await attempt(() => db.query(
    `INSERT INTO public.media_assets (workspace_id, kind, storage_key, source_asset_id) VALUES ($1, 'image', $2, $3) RETURNING id`, [WS_A, `${WS_A}/image/edit.png`, SRC_ID]));
  const t34c = await attempt(() => db.query(
    `UPDATE public.generation_jobs SET status = 'succeeded', result_asset_id = $2, credits_refunded = false WHERE id = $1 RETURNING status`, [JOB_ID, t34b.rows[0]?.id]));
  record('34. media provenance (provider/meta/source chain) + job result link',
    t34a.ok && t34b.ok && t34c.rows[0]?.status === 'succeeded',
    `srcOk=${t34a.ok} editOk=${t34b.ok} jobStatus=${t34c.rows[0]?.status} err=${t34b.error || '-'}`);


  // ---- 005: storage object keys are bound to the row's workspace ----------
  await asService();
  const t35bad = await attempt(() => db.query(
    `INSERT INTO public.media_assets (workspace_id, kind, storage_key) VALUES ($1, 'image', $2) RETURNING id`,
    [WS_A, `${WS_B}/image/foreign.png`]));
  const t35good = await attempt(() => db.query(
    `INSERT INTO public.media_assets (workspace_id, kind, storage_key) VALUES ($1, 'image', $2) RETURNING id`,
    [WS_A, `${WS_A}/image/own.png`]));
  const t35update = await attempt(() => db.query(
    `UPDATE public.media_assets SET storage_key=$2 WHERE id=$1 RETURNING id`,
    [t35good.rows[0]?.id, `${WS_B}/image/changed.png`]));
  record('35. media Storage keys cannot cross workspace boundaries',
    !t35bad.ok && t35good.ok && !t35update.ok,
    `foreignInsert=${t35bad.ok} ownInsert=${t35good.ok} foreignUpdate=${t35update.ok}`);


  // ---- 006: notification inbox is private to its recipient ---------------
  await asUser(OWNER_A);
  const t36ownerRead = await attempt(() => db.query(
    `SELECT id, title FROM public.notifications WHERE workspace_id = $1`, [WS_A]));
  const t36ownerUpdate = await attempt(() => db.query(
    `UPDATE public.notifications SET is_read = true WHERE id = $1 RETURNING id`,
    ['88888888-8888-8888-8888-888888888888']));
  record('36. workspace owner cannot read or mutate another member inbox',
    t36ownerRead.rows.length === 1 && t36ownerRead.rows[0].title === 'Owner private inbox'
      && t36ownerUpdate.rows.length === 0,
    `visible=${t36ownerRead.rows.length} foreignUpdate=${t36ownerUpdate.rows.length}`);

  await asUser(MEMBER_A);
  const t37memberRead = await attempt(() => db.query(
    `SELECT id, title FROM public.notifications WHERE workspace_id = $1`, [WS_A]));
  const t37foreignRead = await attempt(() => db.query(
    `SELECT id FROM public.notifications WHERE workspace_id = $1`, [WS_B]));
  const t37ownUpdate = await attempt(() => db.query(
    `UPDATE public.notifications SET is_read = true WHERE id = $1 RETURNING id`,
    ['88888888-8888-8888-8888-888888888888']));
  record('37. member reads and updates only their own workspace notification',
    t37memberRead.rows.length === 1 && t37memberRead.rows[0].title === 'Member private inbox'
      && t37foreignRead.rows.length === 0 && t37ownUpdate.rows.length === 1,
    `own=${t37memberRead.rows.length} foreign=${t37foreignRead.rows.length} ownUpdate=${t37ownUpdate.rows.length}`);

  await asUser(OWNER_A);
  const t38helpers = await attempt(() => db.query(
    `SELECT public.is_workspace_owner($1::uuid) AS owner, public.is_workspace_member($1::uuid) AS current_member, public.is_workspace_user($1::uuid, $2::uuid) AS recipient_member`,
    [WS_A, MEMBER_A]));
  const t38send = await attempt(() => db.query(
    `INSERT INTO public.notifications (workspace_id, user_id, title) VALUES ($1, $2, 'Owner announcement')`,
    [WS_A, MEMBER_A]));
  const t38foreignSend = await attempt(() => db.query(
    `INSERT INTO public.notifications (workspace_id, user_id, title) VALUES ($1, $2, 'Foreign announcement')`,
    [WS_A, OWNER_B]));
  await asUser(MEMBER_A);
  const t38memberSees = await attempt(() => db.query(
    `SELECT title FROM public.notifications WHERE workspace_id = $1 AND title = 'Owner announcement'`, [WS_A]));
  record('38. owner can notify a workspace member but cannot target a foreign user',
    t38send.ok && !t38foreignSend.ok && t38memberSees.rows.length === 1,
    `helpers=${JSON.stringify(t38helpers.rows[0] || {})} helperErr=${t38helpers.error || '-'} send=${t38send.ok} sendErr=${t38send.error || '-'} foreignSend=${t38foreignSend.ok} foreignErr=${t38foreignSend.error || '-'} recipientSees=${t38memberSees.rows.length}`);

  await asUser(MEMBER_A);
  const t39selfInsert = await attempt(() => db.query(
    `INSERT INTO public.notifications (workspace_id, user_id, title) VALUES ($1, $2, 'Forged notification') RETURNING id`,
    [WS_A, MEMBER_A]));
  record('39. workspace member cannot forge notifications through client insert',
    !t39selfInsert.ok && t39selfInsert.rows.length === 0,
    `insertOk=${t39selfInsert.ok} rows=${t39selfInsert.rows.length}`);


  // ---- 007: provider analytics snapshots are tenant-scoped and server-written
  await asService();
  const t40a = await attempt(() => db.query(
    `INSERT INTO public.social_metric_snapshots
      (workspace_id, social_account_id, content_item_id, provider, provider_object_type, provider_object_id, metric_key, metric_value, observed_at)
     VALUES ($1, $2, $3, 'facebook', 'post', 'fb-post-a', 'reach', 1234, '2026-12-01T12:00:00Z') RETURNING id`,
    [WS_A, 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'dddddddd-dddd-dddd-dddd-dddddddddddd']));
  const t40b = await attempt(() => db.query(
    `INSERT INTO public.social_metric_snapshots
      (workspace_id, social_account_id, content_item_id, provider, provider_object_type, provider_object_id, metric_key, metric_value, observed_at)
     VALUES ($1, $2, $3, 'facebook', 'post', 'fb-post-b', 'reach', 987, '2026-12-01T12:00:00Z') RETURNING id`,
    [WS_B, '99999999-9999-9999-9999-999999999999', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee']));
  record('40. service role ingests provider metrics for matching workspace accounts',
    t40a.ok && t40b.ok, `workspaceA=${t40a.ok} workspaceB=${t40b.ok} errors=${t40a.error || '-'} / ${t40b.error || '-'}`);

  await asUser(MEMBER_A);
  const t41own = await attempt(() => db.query(
    `SELECT metric_value FROM public.social_metric_snapshots WHERE workspace_id = $1`, [WS_A]));
  const t41foreign = await attempt(() => db.query(
    `SELECT metric_value FROM public.social_metric_snapshots WHERE workspace_id = $1`, [WS_B]));
  record('41. workspace member reads own analytics but not another workspace',
    t41own.rows.length === 1 && Number(t41own.rows[0].metric_value) === 1234 && t41foreign.rows.length === 0,
    `own=${t41own.rows.length} foreign=${t41foreign.rows.length}`);

  await asUser(OWNER_B);
  const t42ownerB = await attempt(() => db.query(
    `SELECT metric_value FROM public.social_metric_snapshots WHERE workspace_id = $1`, [WS_B]));
  await asUser(NEWUSER);
  const t42outsider = await attempt(() => db.query(
    `SELECT id FROM public.social_metric_snapshots`));
  record('42. workspace B owner sees B metrics; unrelated user sees none',
    t42ownerB.rows.length === 1 && t42outsider.rows.length === 0,
    `ownerB=${t42ownerB.rows.length} outsider=${t42outsider.rows.length}`);

  await asUser(MEMBER_A);
  const t43insert = await attempt(() => db.query(
    `INSERT INTO public.social_metric_snapshots
      (workspace_id, social_account_id, provider, provider_object_type, provider_object_id, metric_key, metric_value, observed_at)
     VALUES ($1, $2, 'facebook', 'account', 'fb-page-1', 'follower_count', 10, '2026-12-02T12:00:00Z') RETURNING id`,
    [WS_A, 'cccccccc-cccc-cccc-cccc-cccccccccccc']));
  const t43update = await attempt(() => db.query(
    `UPDATE public.social_metric_snapshots SET metric_value = 1 WHERE workspace_id = $1 RETURNING id`, [WS_A]));
  record('43. authenticated workspace members cannot forge or alter provider metrics',
    !t43insert.ok && !t43update.ok,
    `insertOk=${t43insert.ok} updateOk=${t43update.ok}`);

  await asService();
  const t44accountMismatch = await attempt(() => db.query(
    `INSERT INTO public.social_metric_snapshots
      (workspace_id, social_account_id, provider, provider_object_type, provider_object_id, metric_key, metric_value, observed_at)
     VALUES ($1, $2, 'facebook', 'account', 'fb-page-1', 'follower_count', 10, '2026-12-03T12:00:00Z') RETURNING id`,
    [WS_B, 'cccccccc-cccc-cccc-cccc-cccccccccccc']));
  const t44contentMismatch = await attempt(() => db.query(
    `INSERT INTO public.social_metric_snapshots
      (workspace_id, social_account_id, content_item_id, provider, provider_object_type, provider_object_id, metric_key, metric_value, observed_at)
     VALUES ($1, $2, $3, 'facebook', 'post', 'fb-post-cross', 'reach', 10, '2026-12-03T12:00:00Z') RETURNING id`,
    [WS_A, 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee']));
  const t44duplicate = await attempt(() => db.query(
    `INSERT INTO public.social_metric_snapshots
      (workspace_id, social_account_id, content_item_id, provider, provider_object_type, provider_object_id, metric_key, metric_value, observed_at)
     VALUES ($1, $2, $3, 'facebook', 'post', 'fb-post-a', 'reach', 9999, '2026-12-01T12:00:00Z')`,
    [WS_A, 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'dddddddd-dddd-dddd-dddd-dddddddddddd']));
  record('44. ingestion rejects cross-workspace links and duplicate observations',
    !t44accountMismatch.ok && !t44contentMismatch.ok && !t44duplicate.ok,
    `accountMismatch=${t44accountMismatch.ok} contentMismatch=${t44contentMismatch.ok} duplicate=${t44duplicate.ok}`);


  // ---- 008: Meta OAuth sessions and account-token RPCs --------------------
  const HASH_A = 'a'.repeat(64);
  await asService();
  const t45session = await attempt(() => db.query(
    `INSERT INTO public.meta_oauth_sessions (state_hash, actor_id, workspace_id, platform, expires_at)
     VALUES ($1, $2, $3, 'facebook', now() + interval '10 minutes') RETURNING id`,
    [HASH_A, OWNER_A, WS_A]));
  const SESSION_ID = t45session.rows[0]?.id;
  await asUser(MEMBER_A);
  const t45read = await attempt(() => db.query(
    `SELECT id FROM public.meta_oauth_sessions WHERE id = $1`, [SESSION_ID]));
  const t45insert = await attempt(() => db.query(
    `INSERT INTO public.meta_oauth_sessions (state_hash, actor_id, workspace_id, platform, expires_at)
     VALUES ($1, $2, $3, 'facebook', now() + interval '10 minutes')`,
    ['b'.repeat(64), MEMBER_A, WS_A]));
  record('45. OAuth session records are service-role-only',
    t45session.ok && t45read.rows.length === 0 && !t45insert.ok,
    `serviceInsert=${t45session.ok} memberRead=${t45read.rows.length} memberInsert=${t45insert.ok}`);

  await asService();
  const t46claim = await attempt(() => db.query(
    `UPDATE public.meta_oauth_sessions SET consumed_at = now(), expires_at = now() + interval '10 minutes'
     WHERE id = $1 AND consumed_at IS NULL AND expires_at > now() RETURNING id`, [SESSION_ID]));
  const t46cipher = await attempt(() => db.query(
    `UPDATE public.meta_oauth_sessions SET candidates_ciphertext = 'v1.encrypted.payload'
     WHERE id = $1 RETURNING id`, [SESSION_ID]));
  const t46replay = await attempt(() => db.query(
    `UPDATE public.meta_oauth_sessions SET consumed_at = now()
     WHERE id = $1 AND consumed_at IS NULL RETURNING id`, [SESSION_ID]));
  record('46. OAuth session claim is one-time and encrypted candidates require consumption',
    t46claim.rows.length === 1 && t46cipher.rows.length === 1 && t46replay.rows.length === 0,
    `claim=${t46claim.rows.length} candidateStore=${t46cipher.rows.length} replay=${t46replay.rows.length}`);

  const t47a = await attempt(() => db.query(
    `SELECT public.save_meta_social_account($1, 'facebook', 'fb-page-new', 'New Page', 'v1.cipher.one') AS id`, [WS_A]));
  const ACCOUNT_NEW = t47a.rows[0]?.id;
  const t47b = await attempt(() => db.query(
    `SELECT public.save_meta_social_account($1, 'facebook', 'fb-page-new', 'Renamed Page', 'v1.cipher.two') AS id`, [WS_A]));
  const t47vault = await attempt(() => db.query(
    `SELECT encrypted_token FROM public.social_token_vault WHERE social_account_id = $1`, [ACCOUNT_NEW]));
  const t47count = await attempt(() => db.query(
    `SELECT count(*)::int AS n FROM public.social_accounts WHERE workspace_id = $1 AND platform = 'facebook' AND external_account_id = 'fb-page-new'`, [WS_A]));
  record('47. Meta account save is atomic and idempotent with token rotation',
    t47a.ok && t47b.ok && t47a.rows[0]?.id === t47b.rows[0]?.id
      && t47vault.rows[0]?.encrypted_token === 'v1.cipher.two' && t47count.rows[0]?.n === 1,
    `first=${t47a.rows[0]?.id || t47a.error} replay=${t47b.rows[0]?.id || t47b.error} tokenUpdated=${t47vault.rows[0]?.encrypted_token === 'v1.cipher.two'} rows=${t47count.rows[0]?.n}`);

  await asUser(MEMBER_A);
  const t48rpc = await attempt(() => db.query(
    `SELECT public.save_meta_social_account($1, 'facebook', 'fb-forged', 'Forged', 'v1.fake')`, [WS_A]));
  record('48. authenticated members cannot execute Meta token persistence RPC',
    !t48rpc.ok, `rpcAllowed=${t48rpc.ok} error=${t48rpc.error || '-'}`);

  await asService();
  const t49disconnect = await attempt(() => db.query(
    `SELECT public.disconnect_meta_social_account($1, $2) AS disconnected`, [WS_A, ACCOUNT_NEW]));
  const t49again = await attempt(() => db.query(
    `SELECT public.disconnect_meta_social_account($1, $2) AS disconnected`, [WS_A, ACCOUNT_NEW]));
  const t49state = await attempt(() => db.query(
    `SELECT a.status, count(v.id)::int AS vault_rows FROM public.social_accounts a
     LEFT JOIN public.social_token_vault v ON v.social_account_id = a.id
     WHERE a.id = $1 GROUP BY a.id, a.status`, [ACCOUNT_NEW]));
  record('49. Meta disconnect revokes account and deletes encrypted token',
    t49disconnect.rows[0]?.disconnected === true && t49again.rows[0]?.disconnected === false
      && t49state.rows[0]?.status === 'revoked' && t49state.rows[0]?.vault_rows === 0,
    `first=${t49disconnect.rows[0]?.disconnected} replay=${t49again.rows[0]?.disconnected} status=${t49state.rows[0]?.status} vaultRows=${t49state.rows[0]?.vault_rows}`);


  // ---- 008: idempotent provider metric upsert API ------------------------
  const t50a = await attempt(() => db.query(
    `SELECT public.upsert_social_metric_snapshot(
      $1, $2, 'facebook', 'account', 'fb-page-1', 'reach', 1200,
      '2026-12-04T00:00:00Z', null, '2026-12-03T00:00:00Z',
      '2026-12-04T00:00:00Z', 'meta_graph'
    ) AS id`,
    [WS_A, 'cccccccc-cccc-cccc-cccc-cccccccccccc']));
  const t50b = await attempt(() => db.query(
    `SELECT public.upsert_social_metric_snapshot(
      $1, $2, 'facebook', 'account', 'fb-page-1', 'reach', 1350,
      '2026-12-04T00:00:00Z', null, '2026-12-03T00:00:00Z',
      '2026-12-04T00:00:00Z', 'meta_graph'
    ) AS id`,
    [WS_A, 'cccccccc-cccc-cccc-cccc-cccccccccccc']));
  const t50row = await attempt(() => db.query(
    `SELECT metric_value FROM public.social_metric_snapshots WHERE id = $1`, [t50a.rows[0]?.id]));
  record('50. provider metric upsert updates an existing observation on replay',
    t50a.ok && t50b.ok && t50a.rows[0]?.id === t50b.rows[0]?.id
      && Number(t50row.rows[0]?.metric_value) === 1350,
    `first=${t50a.rows[0]?.id || t50a.error} replay=${t50b.rows[0]?.id || t50b.error} value=${t50row.rows[0]?.metric_value}`);

  await asUser(MEMBER_A);
  const t51rpc = await attempt(() => db.query(
    `SELECT public.upsert_social_metric_snapshot(
      $1, $2, 'facebook', 'account', 'fb-page-1', 'reach', 999,
      now(), null, null, null, 'meta_graph'
    )`, [WS_A, 'cccccccc-cccc-cccc-cccc-cccccccccccc']));
  record('51. authenticated members cannot execute provider metric upsert RPC',
    !t51rpc.ok, `rpcAllowed=${t51rpc.ok} error=${t51rpc.error || '-'}`);

  // ---- 009: private scheduler state and exclusive lease ------------------
  await asUser(MEMBER_A);
  const t52read = await attempt(() => db.query(
    `SELECT singleton FROM public.meta_insights_sync_state`));
  const t52write = await attempt(() => db.query(
    `UPDATE public.meta_insights_sync_state SET last_error_code = 'forged' WHERE singleton = true`));
  await asService();
  const t52claim1 = await attempt(() => db.query(
    `SELECT * FROM public.claim_meta_insights_sync_lease(60)`));
  const t52claim2 = await attempt(() => db.query(
    `SELECT * FROM public.claim_meta_insights_sync_lease(60)`));
  const t52invalid = await attempt(() => db.query(
    `SELECT * FROM public.claim_meta_insights_sync_lease(5)`));
  await db.query(`UPDATE public.meta_insights_sync_state SET lease_expires_at = now() - interval '1 second' WHERE singleton = true`);
  const t52reclaim = await attempt(() => db.query(
    `SELECT * FROM public.claim_meta_insights_sync_lease(60)`));
  record('52. scheduled sync state is private and lease claim is exclusive/recoverable',
    !t52read.ok && !t52write.ok && t52claim1.rows.length === 1 &&
      t52claim2.rows.length === 0 && !t52invalid.ok && t52reclaim.rows.length === 1,
    `memberRead=${t52read.ok} memberWrite=${t52write.ok} firstClaim=${t52claim1.rows.length} concurrentClaim=${t52claim2.rows.length} invalidLease=${t52invalid.ok} reclaimed=${t52reclaim.rows.length}`);

  const failed = results.filter(r => !r.pass);
  console.log(`\n=== ${results.length - failed.length}/${results.length} security tests passed ===`);
  if (failed.length) { console.log('FAILED:', failed.map(f => f.name).join(' | ')); process.exit(1); }
}

main().then(() => process.exit(0)).catch(e => { console.error('HARNESS ERROR:', e); process.exit(2); });
