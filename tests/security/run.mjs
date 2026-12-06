// PROMORA security test suite — runs migrations 001–004 against a disposable
// embedded Postgres (PGlite/WASM) with a stubbed Supabase `auth` schema.
// This executes REAL PostgreSQL RLS/trigger/grant enforcement. It does NOT touch
// any hosted Supabase project. Exit code 0 = all tests passed, 1 = failures.
//
// Harness-only accommodations (documented, do not ship to a real project):
//  - `create extension pgcrypto` is stripped (PGlite already provides gen_random_uuid()).
//  - auth.users/auth.uid()/roles are stubbed to mirror Supabase (auth.uid() reads
//    the `request.jwt.claim.sub` GUC (the standard Supabase JWT subject claim); service_role has BYPASSRLS like real Supabase).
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
const sql001 = stripExt(readFileSync(new URL('../../supabase/migrations/20261206200458_initial_schema.sql', import.meta.url), 'utf8'));
const sql002 = readFileSync(new URL('../../supabase/migrations/20261206200502_security_hardening.sql', import.meta.url), 'utf8');
const sql003 = readFileSync(new URL('../../supabase/migrations/20261206200548_rls_helper_isolation.sql', import.meta.url), 'utf8');
const sql004 = readFileSync(new URL('../../supabase/migrations/20261206201316_profile_role_guard_private_helper.sql', import.meta.url), 'utf8');

const db = new PGlite();
const OWNER_A = '11111111-1111-1111-1111-111111111111';
const MEMBER_A = '22222222-2222-2222-2222-222222222222';
const OWNER_B = '33333333-3333-3333-3333-333333333333';
const ADMIN = '44444444-4444-4444-4444-444444444444';
const OUTSIDER = '55555555-5555-5555-5555-555555555555';
const NEWUSER = '66666666-6666-6666-6666-666666666666';

async function asUser(uid) {
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${uid}', false);`);
}
async function asService() {
  await db.exec(`SET ROLE service_role; SELECT set_config('request.jwt.claim.sub', '', false);`);
}
async function asSuper() {
  await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub', '', false);`);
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
      SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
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
      ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'facebook', 'fb-page-1', 'Demo Page', 'ENCRYPTED-TOKEN-SECRET');
    INSERT INTO public.content_items (id, workspace_id, title, caption, status) VALUES
      ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'A post', 'hello', 'draft'),
      ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'B post', 'secret b', 'draft');
    INSERT INTO public.subscriptions (workspace_id, plan, status) VALUES
      ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'free', 'active');
    INSERT INTO public.audit_logs (actor_id, actor_role, action) VALUES
      ('${ADMIN}', 'admin', 'seed');
  `);

  // --- Apply hardening migration -------------------------------------------
  await db.exec(sql002);
  await db.exec(sql003);
  await db.exec(sql004);
  await db.exec(`GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;`); // harness only
  await db.exec(`
    INSERT INTO public.social_accounts (id, workspace_id, platform, external_account_id, display_name)
    VALUES ('77777777-7777-7777-7777-777777777777', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'instagram', 'ig-b', 'Workspace B IG');
    INSERT INTO public.media_assets (id, workspace_id, kind, storage_key)
    VALUES ('88888888-8888-8888-8888-888888888888', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'image', 'a/image.png'), ('99999999-9999-9999-9999-999999999999', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'image', 'b/private.png');
    INSERT INTO public.publishing_jobs (id, workspace_id, content_id, social_account_id, status)
    VALUES ('12121212-1212-1212-1212-121212121212', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'dddddddd-dddd-dddd-dddd-dddddddddddd', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'queued'), ('13131313-1313-1313-1313-131313131313', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', '77777777-7777-7777-7777-777777777777', 'queued');
    INSERT INTO public.ai_tasks (id, workspace_id, instruction, status)
    VALUES ('14141414-1414-1414-1414-141414141414', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'A private plan', 'planning'), ('15151515-1515-1515-1515-151515151515', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'B confidential plan', 'planning');
    INSERT INTO public.ai_credit_transactions (workspace_id, delta, reason, balance_after) VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 100, 'B grant', 100);
    INSERT INTO public.notifications (id, workspace_id, user_id, kind, title)
    VALUES ('16161616-1616-1616-1616-161616161616', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '${MEMBER_A}', 'info', 'A notification'), ('17171717-1717-1717-1717-171717171717', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '${OWNER_B}', 'info', 'B private notification');
    INSERT INTO public.social_token_vault (social_account_id, workspace_id, encrypted_token) VALUES ('77777777-7777-7777-7777-777777777777', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'B-ENCRYPTED-SECRET');
  `);

  // === Helper function exposure checks =====================================
  await asSuper();
  const helperAcl = await db.query(`
    SELECT
      has_function_privilege('anon', 'private.is_workspace_member(uuid)', 'EXECUTE') AS anon_member,
      has_function_privilege('anon', 'private.is_workspace_owner(uuid)', 'EXECUTE') AS anon_owner,
      has_function_privilege('anon', 'private.is_platform_admin()', 'EXECUTE') AS anon_admin,
      has_function_privilege('authenticated', 'private.is_workspace_member(uuid)', 'EXECUTE') AS auth_member,
      has_schema_privilege('anon', 'private', 'USAGE') AS anon_schema,
      has_schema_privilege('authenticated', 'private', 'USAGE') AS auth_schema,
      to_regprocedure('public.is_workspace_member(uuid)') IS NULL AS no_public_helper
  `);
  const acl = helperAcl.rows[0];
  record('17. anonymous role cannot execute private authorization helpers',
    !acl.anon_member && !acl.anon_owner && !acl.anon_admin && !acl.anon_schema,
    `anon function grants=${acl.anon_member}/${acl.anon_owner}/${acl.anon_admin}; schema usage=${acl.anon_schema}`);
  record('18. authenticated policies retain private helper access',
    acl.auth_member && acl.auth_schema && acl.no_public_helper,
    `authenticated function=${acl.auth_member}; schema=${acl.auth_schema}; public helper removed=${acl.no_public_helper}`);

  const WS_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const WS_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  const superRead = async (sql, params) => { await asSuper(); return db.query(sql, params); };

  const roleGuardDef = await db.query(`SELECT pg_get_functiondef('public.prevent_profile_role_escalation()'::regprocedure) AS body`);
  record('26. profile role guard uses the private admin helper after migration 003',
    roleGuardDef.rows[0].body.includes('private.is_platform_admin') && !roleGuardDef.rows[0].body.includes('public.is_platform_admin'),
    'active trigger function references only the private helper');

  // === Test 1: normal user cannot become super_admin =======================
  await asUser(MEMBER_A);
  let r = await attempt(() => db.query(`UPDATE public.profiles SET role='super_admin' WHERE id=$1 RETURNING id`, [MEMBER_A]));
  await asSuper();
  let check = await db.query(`SELECT role FROM public.profiles WHERE id=$1`, [MEMBER_A]);
  record('1. user cannot become super_admin', !r.ok && check.rows[0].role === 'user' && r.error.includes('role changes require a platform administrator'),
    `attempt ok=${r.ok} err=${r.error || '-'} role=${check.rows[0].role}`);

  // === Test 2: normal user cannot become admin =============================
  await asUser(OUTSIDER);
  r = await attempt(() => db.query(`UPDATE public.profiles SET role='admin' WHERE id=$1 RETURNING id`, [OUTSIDER]));
  await asSuper();
  check = await db.query(`SELECT role FROM public.profiles WHERE id=$1`, [OUTSIDER]);
  record('2. user cannot become admin', !r.ok && check.rows[0].role === 'user' && r.error.includes('role changes require a platform administrator'),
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

  // === Extra RBAC: direct membership identifier tampering ==================
  await asUser(MEMBER_A);
  const swapUser = await attempt(() => db.query(
    `UPDATE public.workspace_members SET user_id=$1 WHERE workspace_id=$2 AND user_id=$3 RETURNING user_id`,
    [OUTSIDER, WS_A, MEMBER_A]));
  const moveMembership = await attempt(() => db.query(
    `UPDATE public.workspace_members SET workspace_id=$1 WHERE workspace_id=$2 AND user_id=$3 RETURNING user_id`,
    [WS_B, WS_A, MEMBER_A]));
  record('27. member cannot reassign membership user_id or workspace_id',
    swapUser.rows.length === 0 && moveMembership.rows.length === 0,
    `user reassignment rows=${swapUser.rows.length}; workspace reassignment rows=${moveMembership.rows.length}`);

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

  // === Extra RBAC: last owner cannot be deleted =============================
  await asUser(OWNER_A);
  const deleteLastOwner = await attempt(() => db.query(
    `DELETE FROM public.workspace_members WHERE workspace_id=$1 AND user_id=$2 RETURNING user_id`, [WS_A, OWNER_A]));
  record('28. last workspace owner cannot be deleted',
    !deleteLastOwner.ok && deleteLastOwner.error.includes('cannot remove the last workspace owner'),
    `ok=${deleteLastOwner.ok} error=${deleteLastOwner.error || '-'}`);

  // === Extra RBAC: database currently supports only owner/member roles ======
  await asUser(OWNER_A);
  const adminRole = await attempt(() => db.query(
    `INSERT INTO public.workspace_members (workspace_id,user_id,role) VALUES ($1,$2,'workspace_admin') RETURNING user_id`, [WS_A, OUTSIDER]));
  const clientRole = await attempt(() => db.query(
    `INSERT INTO public.workspace_members (workspace_id,user_id,role) VALUES ($1,$2,'workspace_client') RETURNING user_id`, [WS_A, NEWUSER]));
  record('29. unsupported workspace admin/client roles are rejected by schema constraint',
    !adminRole.ok && !clientRole.ok,
    `admin role accepted=${adminRole.ok}; client role accepted=${clientRole.ok}`);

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


  // === Extra G: cross-tenant coverage across every major workspace table ====
  await asUser(MEMBER_A);
  const otherSocial = await attempt(() => db.query(`SELECT id FROM public.social_accounts WHERE workspace_id=$1`, [WS_B]));
  const otherMedia = await attempt(() => db.query(`SELECT id FROM public.media_assets WHERE workspace_id=$1`, [WS_B]));
  const otherJobs = await attempt(() => db.query(`SELECT id FROM public.publishing_jobs WHERE workspace_id=$1`, [WS_B]));
  const otherTasks = await attempt(() => db.query(`SELECT id FROM public.ai_tasks WHERE workspace_id=$1`, [WS_B]));
  record('19. cross-workspace reads blocked for social/media/jobs/AI tasks',
    [otherSocial, otherMedia, otherJobs, otherTasks].every(x => x.rows.length === 0),
    `social/media/jobs/tasks=${otherSocial.rows.length}/${otherMedia.rows.length}/${otherJobs.rows.length}/${otherTasks.rows.length}`);

  // === Extra H: direct-ID writes cannot cross workspace boundaries =========
  const updSocial = await attempt(() => db.query(`UPDATE public.social_accounts SET display_name='hacked' WHERE workspace_id=$1 RETURNING id`, [WS_B]));
  const updMedia = await attempt(() => db.query(`UPDATE public.media_assets SET storage_key='hacked' WHERE workspace_id=$1 RETURNING id`, [WS_B]));
  const updJobs = await attempt(() => db.query(`UPDATE public.publishing_jobs SET status='failed' WHERE workspace_id=$1 RETURNING id`, [WS_B]));
  const updTasks = await attempt(() => db.query(`UPDATE public.ai_tasks SET instruction='hacked' WHERE workspace_id=$1 RETURNING id`, [WS_B]));
  record('20. cross-workspace updates blocked for social/media/jobs/AI tasks',
    [updSocial, updMedia, updJobs, updTasks].every(x => x.rows.length === 0),
    `updated rows=${updSocial.rows.length}/${updMedia.rows.length}/${updJobs.rows.length}/${updTasks.rows.length}`);

  // === Extra I: a member cannot insert rows using another workspace ID ======
  const crossContentInsert = await attempt(() => db.query(
    `INSERT INTO public.content_items (workspace_id,title,status) VALUES ($1,'cross tenant','draft') RETURNING id`, [WS_B]));
  const crossMediaInsert = await attempt(() => db.query(
    `INSERT INTO public.media_assets (workspace_id,kind,storage_key) VALUES ($1,'image','attack.png') RETURNING id`, [WS_B]));
  const crossTaskInsert = await attempt(() => db.query(
    `INSERT INTO public.ai_tasks (workspace_id,instruction) VALUES ($1,'attack') RETURNING id`, [WS_B]));
  record('21. cross-workspace inserts rejected by WITH CHECK policies',
    !crossContentInsert.ok && !crossMediaInsert.ok && !crossTaskInsert.ok,
    `content/media/task errors=${!crossContentInsert.ok}/${!crossMediaInsert.ok}/${!crossTaskInsert.ok}`);

  // === Extra J: owner-only billing visibility and immutable credit ledger ====
  const otherSub = await attempt(() => db.query(`SELECT plan FROM public.subscriptions WHERE workspace_id=$1`, [WS_B]));
  const otherCredits = await attempt(() => db.query(`SELECT id FROM public.ai_credit_transactions WHERE workspace_id=$1`, [WS_B]));
  const updateCredits = await attempt(() => db.query(`UPDATE public.ai_credit_transactions SET delta=999 WHERE workspace_id=$1 RETURNING id`, [WS_A]));
  record('22. billing is tenant/owner scoped and credit ledger is append-only',
    otherSub.rows.length === 0 && otherCredits.rows.length === 0 && !updateCredits.ok,
    `other subscription/credits=${otherSub.rows.length}/${otherCredits.rows.length}; ledger update ok=${updateCredits.ok}`);

  // === Extra K: notifications are recipient-scoped ==========================
  const ownNotifications = await attempt(() => db.query(`SELECT id FROM public.notifications WHERE user_id=$1`, [MEMBER_A]));
  const foreignNotifications = await attempt(() => db.query(`SELECT id FROM public.notifications WHERE user_id=$1`, [OWNER_B]));
  record('23. notifications visible only to recipient or workspace owner',
    ownNotifications.rows.length === 1 && foreignNotifications.rows.length === 0,
    `own=${ownNotifications.rows.length} foreign=${foreignNotifications.rows.length}`);

  // === Extra L: encrypted social tokens are not exposed to client roles =====
  const vaultRead = await attempt(() => db.query(`SELECT encrypted_token FROM public.social_token_vault`));
  record('24. social token vault cannot be queried by authenticated client',
    !vaultRead.ok,
    `client query permitted=${vaultRead.ok} error=${vaultRead.error || '-'}`);

  // === Extra M: changing workspace_id is rejected even on owned row =========
  const moveRow = await attempt(() => db.query(
    `UPDATE public.content_items SET workspace_id=$1 WHERE id='dddddddd-dddd-dddd-dddd-dddddddddddd' RETURNING id`, [WS_B]));
  const unchanged = await superRead(`SELECT workspace_id FROM public.content_items WHERE id='dddddddd-dddd-dddd-dddd-dddddddddddd'`);
  record('25. tenant reassignment via direct row ID is blocked',
    moveRow.rows.length === 0 && unchanged.rows[0].workspace_id === WS_A,
    `updated=${moveRow.rows.length} workspace remains A=${unchanged.rows[0].workspace_id === WS_A}`);

  const failed = results.filter(r => !r.pass);
  console.log(`\n=== ${results.length - failed.length}/${results.length} security tests passed ===`);
  if (failed.length) { console.log('FAILED:', failed.map(f => f.name).join(' | ')); process.exit(1); }
}

main().then(() => process.exit(0)).catch(e => { console.error('HARNESS ERROR:', e); process.exit(2); });
