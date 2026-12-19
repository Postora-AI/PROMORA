// PROMORA security test suite — runs migrations 001 through 007 plus AI compatibility against a disposable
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
import { ensurePrivateWorkspaceMediaBucket } from '../../supabase/functions/_shared/workspace-media-bucket.mjs';
import { checkWorkspaceFeatureEntitlement } from '../../supabase/functions/_shared/workspace-feature-entitlement.mjs';
import { resolveStagingFeatureEntitlement } from '../../supabase/functions/_shared/staging-feature-entitlement.mjs';
import { validateAgentPayload } from '../../supabase/functions/ai-agent/ai-agent-security.mjs';
import { validateGeneratePayload } from '../../supabase/functions/ai-generate/ai-generate-security.mjs';
import { detectMediaContentType, isMediaContentTypeAllowed, isWorkspaceMediaKey } from '../../supabase/functions/media-storage/media-validation.mjs';
import {
  validateImagePayload, isValidImageBytes, resolveImageOrigins, isAllowedImageOrigin,
} from '../../supabase/functions/ai-image-generate/ai-image-security.mjs';
import {
  validateVideoPayload, isValidMp4Bytes, resolveVideoOrigins, isAllowedVideoOrigin,
} from '../../supabase/functions/ai-video-generate/ai-video-security.mjs';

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
const sql007 = readFileSync(new URL('../../supabase/migrations/007_workspace_auto_provisioning.sql', import.meta.url), 'utf8');
const sqlAICompatibility = readFileSync(new URL('../../supabase/migrations/20261213190000_ai_backend_foundation_compatibility.sql', import.meta.url), 'utf8');
const aiAgentSource = readFileSync(new URL('../../supabase/functions/ai-agent/index.ts', import.meta.url), 'utf8');
const aiGenerateSource = readFileSync(new URL('../../supabase/functions/ai-generate/index.ts', import.meta.url), 'utf8');
const aiImageSource = readFileSync(new URL('../../supabase/functions/ai-image-generate/index.ts', import.meta.url), 'utf8');
const aiVideoSource = readFileSync(new URL('../../supabase/functions/ai-video-generate/index.ts', import.meta.url), 'utf8');
const mediaStorageSource = readFileSync(new URL('../../supabase/functions/media-storage/index.ts', import.meta.url), 'utf8');
const frontendConfigSource = readFileSync(new URL('../../src/lib/supabase.ts', import.meta.url), 'utf8');
const envExampleSource = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8');
const aiCompatibilityAdapterSource = readFileSync(new URL('../../supabase/functions/_shared/workspace-feature-entitlement.mjs', import.meta.url), 'utf8');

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
    CREATE ROLE supabase_auth_admin NOLOGIN;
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
  await db.exec(sqlAICompatibility);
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
  const outRead = await attempt(() => db.query(`SELECT id FROM public.workspaces WHERE id IN ($1,$2)`, [WS_A, WS_B]));
  const outContent = await attempt(() => db.query(`SELECT id FROM public.content_items WHERE workspace_id IN ($1,$2)`, [WS_A, WS_B]));
  record('16. non-member sees no other workspace/content rows', outRead.rows.length === 0 && outContent.rows.length === 0,
    `foreignWorkspaces=${outRead.rows.length} foreignContent=${outContent.rows.length}`);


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
  record('21. cross-workspace spend denied', !t21.ok && /(member|authoriz)/i.test(t21.error || '') && t21bal === 0,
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


  // ---- AI backend compatibility: shared ledger, idempotent refunds --------
  const AI_REQUEST = '99999999-9999-4999-8999-999999999999';
  await asUser(MEMBER_A);
  const aiDebit1 = await attempt(() => db.query(
    `SELECT transaction_id, balance_after FROM public.consume_workspace_ai_credits($1::uuid, 20, $2::uuid, 'image generation')`,
    [WS_A, AI_REQUEST],
  ));
  const aiDebit2 = await attempt(() => db.query(
    `SELECT transaction_id, balance_after FROM public.consume_workspace_ai_credits($1::uuid, 20, $2::uuid, 'image generation')`,
    [WS_A, AI_REQUEST],
  ));
  const aiDebitBalance = await balanceOf(WS_A);
  record('40. AI debit uses the existing ledger and is idempotent',
    aiDebit1.ok && aiDebit2.ok
      && aiDebit1.rows[0]?.transaction_id === aiDebit2.rows[0]?.transaction_id
      && aiDebit1.rows[0]?.balance_after === aiDebit2.rows[0]?.balance_after
      && aiDebitBalance === baseA + 480,
    `first=${aiDebit1.rows[0]?.transaction_id} replay=${aiDebit2.rows[0]?.transaction_id} balance=${aiDebitBalance}`);

  const aiConflict = await attempt(() => db.query(
    `SELECT * FROM public.consume_workspace_ai_credits($1::uuid, 21, $2::uuid, 'changed request')`,
    [WS_A, AI_REQUEST],
  ));
  record('41. AI debit rejects idempotency-key reuse with a different amount',
    !aiConflict.ok && /idempotency/i.test(aiConflict.error || ''),
    `ok=${aiConflict.ok} error=${aiConflict.error || '-'}`);

  const debitId = aiDebit1.rows[0]?.transaction_id;
  await asService();
  const aiRefund1 = await attempt(() => db.query(
    `SELECT transaction_id, balance_after FROM public.refund_workspace_ai_credits($1::uuid, 'provider failure')`,
    [debitId],
  ));
  const aiRefund2 = await attempt(() => db.query(
    `SELECT transaction_id, balance_after FROM public.refund_workspace_ai_credits($1::uuid, 'provider failure retry')`,
    [debitId],
  ));
  const refundRows = await db.query(
    `SELECT count(*)::int AS count FROM public.ai_credit_transactions WHERE reverses_transaction_id = $1::uuid`,
    [debitId],
  );
  const restoredBalance = await balanceOf(WS_A);
  record('42. AI refund links to one debit and repeated refunds restore credits once',
    aiRefund1.ok && aiRefund2.ok
      && aiRefund1.rows[0]?.transaction_id === aiRefund2.rows[0]?.transaction_id
      && refundRows.rows[0]?.count === 1
      && restoredBalance === baseA + 500,
    `refund1=${aiRefund1.rows[0]?.transaction_id} refund2=${aiRefund2.rows[0]?.transaction_id} rows=${refundRows.rows[0]?.count} balance=${restoredBalance} error1=${aiRefund1.error || '-'} error2=${aiRefund2.error || '-'}`);


  // ---- Stale AI request recovery: refund exactly once ----------------------
  const STALE_REQUEST = '88888888-8888-4888-8888-888888888888';
  await asUser(MEMBER_A);
  const staleDebit = await attempt(() => db.query(
    `SELECT transaction_id FROM public.consume_workspace_ai_credits($1::uuid, 10, $2::uuid, 'stale video generation')`,
    [WS_A, STALE_REQUEST],
  ));
  await asService();
  const staleDebitId = staleDebit.rows[0]?.transaction_id;
  const staleInsert = await attempt(() => db.query(
    `INSERT INTO public.ai_generation_requests(workspace_id,request_id,actor_id,prompt_hash,credit_transaction_id,updated_at) VALUES ($1,$2,$3,$4,$5,now()-interval '11 minutes')`,
    [WS_A, STALE_REQUEST, MEMBER_A, 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789', staleDebitId],
  ));
  const staleRecovery = await attempt(() => db.query(
    `SELECT public.recover_stale_ai_generation_request($1::uuid,$2::uuid)`,
    [WS_A, STALE_REQUEST],
  ));
  const staleState = await db.query(
    `SELECT status,error_code FROM public.ai_generation_requests WHERE workspace_id=$1 AND request_id=$2`,
    [WS_A, STALE_REQUEST],
  );
  const staleRefunds = await db.query(
    `SELECT count(*)::int AS count FROM public.ai_credit_transactions WHERE reverses_transaction_id=$1::uuid`,
    [staleDebitId],
  );
  record('43. stale AI requests are marked failed and refunded exactly once',
    staleInsert.ok && staleRecovery.ok && staleState.rows[0]?.status === 'failed'
      && staleState.rows[0]?.error_code === 'stale_request_refunded'
      && staleRefunds.rows[0]?.count === 1,
    `insert=${staleInsert.ok} recovery=${staleRecovery.ok} state=${staleState.rows[0]?.status} refunds=${staleRefunds.rows[0]?.count} insertError=${staleInsert.error || '-'} recoveryError=${staleRecovery.error || '-'}`);

  // ---- Server-only request and inspection records -------------------------
  await asUser(MEMBER_A);
  const requestClientInsert = await attempt(() => db.query(
    `INSERT INTO public.ai_generation_requests(workspace_id,request_id,actor_id,prompt_hash) VALUES ($1,$2,$3,$4)`,
    [WS_A, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', MEMBER_A, '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'],
  ));
  record('44. browser role cannot write AI generation request records', !requestClientInsert.ok,
    `ok=${requestClientInsert.ok} error=${requestClientInsert.error || '-'}`);

  await asService();
  const requestServiceInsert = await attempt(() => db.query(
    `INSERT INTO public.ai_generation_requests(workspace_id,request_id,actor_id,prompt_hash) VALUES ($1,$2,$3,$4) RETURNING id`,
    [WS_A, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', MEMBER_A, '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'],
  ));
  record('45. service role can persist an AI generation request', requestServiceInsert.ok,
    `ok=${requestServiceInsert.ok} error=${requestServiceInsert.error || '-'}`);

  await asUser(MEMBER_A);
  const inspectionClientInsert = await attempt(() => db.query(
    `INSERT INTO public.media_asset_inspections(media_id,workspace_id,expected_content_type,expected_size_bytes) VALUES ($1,$2,'image/png',1024)`,
    ['aaaaaaaa-cccc-4ccc-8ccc-aaaaaaaaaaaa', WS_A],
  ));
  record('46. browser role cannot write media inspection records', !inspectionClientInsert.ok,
    `ok=${inspectionClientInsert.ok} error=${inspectionClientInsert.error || '-'}`);

  // ---- Agent task ownership and failure state -----------------------------
  const taskId = 'bbbbbbbb-cccc-4ccc-8ccc-bbbbbbbbbbbb';
  const taskOwnInsert = await attempt(() => db.query(
    `INSERT INTO public.ai_tasks(id,workspace_id,actor_id,instruction,plan,status) VALUES ($1,$2,$3,'Make a campaign','{}'::jsonb,'planning') RETURNING id`,
    [taskId, WS_A, MEMBER_A],
  ));
  const taskSpoofInsert = await attempt(() => db.query(
    `INSERT INTO public.ai_tasks(workspace_id,actor_id,instruction,plan,status) VALUES ($1,$2,'Spoof actor','{}'::jsonb,'planning') RETURNING id`,
    [WS_A, OWNER_B],
  ));
  const failedTask = await attempt(() => db.query(
    `UPDATE public.ai_tasks SET status='failed',error_code='provider_failure' WHERE id=$1 RETURNING status`,
    [taskId],
  ));
  await asService();
  const otherActorTask = await attempt(() => db.query(
    `INSERT INTO public.ai_tasks(workspace_id,actor_id,instruction,plan,status) VALUES ($1,$2,'Another actor task','{}'::jsonb,'planning') RETURNING id`,
    [WS_A, OWNER_A],
  ));
  await asUser(MEMBER_A);
  const crossActorUpdate = await attempt(() => db.query(
    `UPDATE public.ai_tasks SET status='failed' WHERE id=$1 RETURNING id`,
    [otherActorTask.rows[0]?.id],
  ));
  await asService();
  const adminMembership = await attempt(() => db.query(
    `INSERT INTO public.workspace_members(workspace_id,user_id,role) VALUES ($1,$2,'workspace_admin') RETURNING role`,
    [WS_A, ADMIN],
  ));
  await asUser(ADMIN);
  const adminDelete = await attempt(() => db.query(
    `DELETE FROM public.ai_tasks WHERE id=$1 RETURNING id`,
    [otherActorTask.rows[0]?.id],
  ));
  record('47. AI Agent task records enforce actor ownership, failed state and admin deletion',
    taskOwnInsert.ok && !taskSpoofInsert.ok && failedTask.rows[0]?.status === 'failed'
      && otherActorTask.ok && crossActorUpdate.ok && crossActorUpdate.rows.length === 0
      && adminMembership.ok && adminDelete.rows.length === 1,
    `own=${taskOwnInsert.ok} spoof=${taskSpoofInsert.ok} failedState=${failedTask.rows[0]?.status || '-'} crossActorRows=${crossActorUpdate.rows.length} adminDelete=${adminDelete.rows.length}`);


  // ---- Four-role workspace contract: clients are review-only ---------------
  const CLIENT_ID = '77777777-7777-4777-8777-777777777777';
  await asSuper();
  await db.query(`INSERT INTO auth.users (id,email,raw_user_meta_data) VALUES ($1,'client@example.com','{"full_name":"Client"}')`, [CLIENT_ID]);
  await asService();
  const clientMembership = await attempt(() => db.query(
    `INSERT INTO public.workspace_members(workspace_id,user_id,role) VALUES ($1,$2,'workspace_client') RETURNING role`,
    [WS_A, CLIENT_ID],
  ));
  await asUser(CLIENT_ID);
  const clientTaskInsert = await attempt(() => db.query(
    `INSERT INTO public.ai_tasks(workspace_id,actor_id,instruction,plan,status) VALUES ($1,$2,'Client must not create tasks','{}'::jsonb,'planning') RETURNING id`,
    [WS_A, CLIENT_ID],
  ));
  const clientHelper = await attempt(() => db.query(
    `SELECT public.is_workspace_client($1::uuid) AS is_client`, [WS_A],
  ));
  const clientTaskRead = await attempt(() => db.query(
    `SELECT id FROM public.ai_tasks WHERE workspace_id=$1`, [WS_A],
  ));
  record('48. client membership is review-only and cannot read or create AI tasks',
    clientMembership.ok && !clientTaskInsert.ok && clientHelper.rows[0]?.is_client === true
      && clientTaskRead.ok && clientTaskRead.rows.length === 0,
    `membership=${clientMembership.ok} taskInsert=${clientTaskInsert.ok} taskReadRows=${clientTaskRead.rows.length}`);

  const clientBalanceBeforeDebit = await balanceOf(WS_A);
  const clientDirectDebit = await attempt(() => db.query(
    `SELECT transaction_id FROM public.consume_workspace_ai_credits($1::uuid, 1, $2::uuid, 'client direct debit attempt')`,
    [WS_A, '99999999-9999-4999-8999-999999999997'],
  ));
  const clientLegacySpend = await attempt(() => db.query(
    `SELECT public.spend_credits($1::uuid, 1, 'client direct spend attempt', $2)`,
    [WS_A, 'client-direct-spend-999999999996'],
  ));
  await asSuper();
  const clientBalanceAfterDebit = await balanceOf(WS_A);
  record('48b. workspace_client cannot directly debit shared AI credits through either public spend RPC',
    !clientDirectDebit.ok && !clientLegacySpend.ok && clientBalanceBeforeDebit === clientBalanceAfterDebit,
    `aiDebitOk=${clientDirectDebit.ok} legacySpendOk=${clientLegacySpend.ok} before=${clientBalanceBeforeDebit} after=${clientBalanceAfterDebit} aiError=${clientDirectDebit.error || '-'} legacyError=${clientLegacySpend.error || '-'}`);


  // ---- Edge Function contract and safe media bucket provisioning ----------
  const allAiSources = [aiAgentSource, aiGenerateSource, aiImageSource, aiVideoSource];
  record('49. AI endpoints use the shared legacy + Staging entitlement adapter',
    allAiSources.every(source => source.includes('checkWorkspaceFeatureEntitlement'))
      && aiCompatibilityAdapterSource.includes('feature_entitlements')
      && aiCompatibilityAdapterSource.includes('checkStagingFeatureEntitlement'),
    'Agent/Image/Video share the fail-closed entitlement adapter with explicit Staging user/workspace precedence');

  const entitlementAdmin = (row, error = null) => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: row, error }) }),
        }),
      }),
    }),
  });
  const missingEntitlement = await checkWorkspaceFeatureEntitlement(entitlementAdmin(null), WS_A, 'ai_image');
  const enabledEntitlement = await checkWorkspaceFeatureEntitlement(entitlementAdmin({ enabled: true, limit_value: 5 }), WS_A, 'ai_image');
  const disabledEntitlement = await checkWorkspaceFeatureEntitlement(entitlementAdmin({ enabled: false, limit_value: null }), WS_A, 'ai_image');
  const erroredEntitlement = await checkWorkspaceFeatureEntitlement(entitlementAdmin(null, new Error('lookup failed')), WS_A, 'ai_image');
  record('49b. AI feature entitlement fails closed unless an explicit enabled row exists',
    missingEntitlement.ok && missingEntitlement.enabled === false
      && enabledEntitlement.ok && enabledEntitlement.enabled === true && enabledEntitlement.limit === 5
      && disabledEntitlement.ok && disabledEntitlement.enabled === false
      && !erroredEntitlement.ok && erroredEntitlement.enabled === false,
    `missing=${missingEntitlement.enabled} enabled=${enabledEntitlement.enabled} disabled=${disabledEntitlement.enabled} errorFailsClosed=${!erroredEntitlement.ok}`);

  record('50. generation endpoints provision private storage before credit debit',
    [aiImageSource, aiVideoSource].every(source =>
      source.includes('ensurePrivateWorkspaceMediaBucket(admin.storage)')
      && source.indexOf('ensurePrivateWorkspaceMediaBucket(admin.storage)') < source.indexOf('consume_workspace_ai_credits')),
    'bucket verification precedes credit consumption');

  record('51. media service has exact Worker Preview CORS and no wildcard origin',
    mediaStorageSource.includes('promora-preview.jawadazimkhan.workers.dev')
      && mediaStorageSource.includes('parsed.origin === origin')
      && !/Access-Control-Allow-Origin["']?\s*[:,]\s*["']\\*["']/.test(mediaStorageSource),
    'exact origin allowlist only');

  record('55. unconfigured AI providers fail before any credit debit',
    allAiSources.every(source => source.indexOf('GEMINI_API_KEY') >= 0
      && source.indexOf('GEMINI_API_KEY') < source.indexOf('consume_workspace_ai_credits')),
    'provider configuration is checked before debit');

  record('56. unsupported video resolutions are rejected before request claim and debit',
    aiVideoSource.includes('isNativeVideoResolution(resolution)')
      && aiVideoSource.indexOf('resolution_requires_transcoding') < aiVideoSource.indexOf('consume_workspace_ai_credits'),
    '240p/480p fail closed before credits');

  let bucket = null;
  let bucketCreateCalls = 0;
  const mockStorage = {
    getBucket: async () => bucket
      ? { data: bucket, error: null }
      : { data: null, error: { status: 404 } },
    createBucket: async (name, options) => {
      bucketCreateCalls += 1;
      bucket = { name, public: options.public, file_size_limit: options.fileSizeLimit, allowed_mime_types: [...options.allowedMimeTypes] };
      return { data: bucket, error: null };
    },
  };
  const bucketReady = await ensurePrivateWorkspaceMediaBucket(mockStorage);
  record('52. media bucket helper creates and verifies a private 50 MB bucket',
    bucketReady && bucketCreateCalls === 1 && bucket.public === false && bucket.file_size_limit === 52428800,
    `ready=${bucketReady} creates=${bucketCreateCalls} public=${bucket?.public}`);

  const badStorage = {
    getBucket: async () => ({ data: { public: true, file_size_limit: 52428800, allowed_mime_types: [] }, error: null }),
    createBucket: async () => { throw new Error('must not mutate an existing bucket'); },
  };
  const badBucketReady = await ensurePrivateWorkspaceMediaBucket(badStorage);
  record('53. media bucket helper refuses public or mismatched existing bucket',
    badBucketReady === false,
    `ready=${badBucketReady}`);


  const legacySchema = await db.query(
    `SELECT to_regclass('public.generation_jobs') IS NOT NULL AS has_generation_jobs,
            to_regclass('public.feature_entitlements') IS NOT NULL AS has_feature_entitlements,
            to_regclass('public.ai_credit_transactions') IS NOT NULL AS has_shared_ledger`,
  );
  record('54. compatibility migration preserves legacy jobs, entitlements and the single credit ledger',
    legacySchema.rows[0]?.has_generation_jobs === true
      && legacySchema.rows[0]?.has_feature_entitlements === true
      && legacySchema.rows[0]?.has_shared_ledger === true,
    JSON.stringify(legacySchema.rows[0]));


  // ---- Bulk stale recovery also finds a debit whose link was never saved ---
  const ORPHAN_REQUEST = '99999999-9999-4999-8999-999999999998';
  await asUser(MEMBER_A);
  const orphanDebit = await attempt(() => db.query(
    `SELECT transaction_id FROM public.consume_workspace_ai_credits($1::uuid, 10, $2::uuid, 'orphaned video generation')`,
    [WS_A, ORPHAN_REQUEST],
  ));
  await asService();
  const orphanDebitId = orphanDebit.rows[0]?.transaction_id;
  const orphanInsert = await attempt(() => db.query(
    `INSERT INTO public.ai_generation_requests(workspace_id,request_id,actor_id,prompt_hash,updated_at) VALUES ($1,$2,$3,$4,now()-interval '11 minutes')`,
    [WS_A, ORPHAN_REQUEST, MEMBER_A, '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'],
  ));
  const bulkRecovery = await attempt(() => db.query(
    `SELECT public.recover_stale_ai_generation_requests($1::uuid) AS recovered`,
    [WS_A],
  ));
  const orphanState = await db.query(
    `SELECT status,error_code FROM public.ai_generation_requests WHERE workspace_id=$1 AND request_id=$2`,
    [WS_A, ORPHAN_REQUEST],
  );
  const orphanRefunds = await db.query(
    `SELECT count(*)::int AS count FROM public.ai_credit_transactions WHERE reverses_transaction_id=$1::uuid`,
    [orphanDebitId],
  );
  record('57. bulk stale recovery finds orphaned debits by request id and refunds once',
    orphanInsert.ok && bulkRecovery.ok && bulkRecovery.rows[0]?.recovered >= 1
      && orphanState.rows[0]?.status === 'failed'
      && orphanState.rows[0]?.error_code === 'stale_request_refunded'
      && orphanRefunds.rows[0]?.count === 1,
    `insert=${orphanInsert.ok} recovered=${bulkRecovery.rows[0]?.recovered} state=${orphanState.rows[0]?.status} refunds=${orphanRefunds.rows[0]?.count} insertError=${orphanInsert.error || '-'} recoveryError=${bulkRecovery.error || '-'}`);


  record('58. AI endpoints persist debit transaction ids before contacting providers',
    allAiSources.every(source => {
      const debitLink = source.search(/credit_transaction_id\s*:\s*debit\.transaction_id/);
      return debitLink >= 0 && debitLink < source.indexOf('https://generativelanguage.googleapis.com');
    }),
    'debit linkage is saved before provider request');

  record('59. each AI endpoint triggers the compatible stale-request adapter before claiming a new request',
    allAiSources.every(source => source.includes('recoverStaleAiGenerationRequests'))
      && aiCompatibilityAdapterSource.includes('recover_stale_ai_generation_requests')
      && aiCompatibilityAdapterSource.includes('recover_stale_ai_generation_request')
      && aiCompatibilityAdapterSource.includes('5 * 60 * 1000'),
    'Agent/Image/Video use bulk recovery where available and Staging singular-RPC fallback');


  record('60. direct AI Edge Function calls remain disabled unless the server kill switch is explicitly true',
    allAiSources.every(source => source.includes('PROMORA_AI_GENERATION_ENABLED')
      && source.indexOf('PROMORA_AI_GENERATION_ENABLED') < source.indexOf('consume_workspace_ai_credits')),
    'server-side kill switch precedes every debit');

  record('61. Image and Video endpoints require independent exact-true server kill switches before authentication, storage, or debit',
    aiImageSource.includes('PROMORA_AI_IMAGE_GENERATION_ENABLED')
      && aiImageSource.includes('Deno.env.get("PROMORA_AI_IMAGE_GENERATION_ENABLED") !== "true"')
      && aiImageSource.indexOf('PROMORA_AI_IMAGE_GENERATION_ENABLED') < aiImageSource.indexOf('Authorization')
      && aiVideoSource.includes('PROMORA_AI_VIDEO_GENERATION_ENABLED')
      && aiVideoSource.includes('Deno.env.get("PROMORA_AI_VIDEO_GENERATION_ENABLED")!=="true"')
      && aiVideoSource.indexOf('PROMORA_AI_VIDEO_GENERATION_ENABLED') < aiVideoSource.indexOf('Authorization'),
    'paid image/video providers cannot be reached unless their separate server flags are exactly true');

  record('62. Image and Video UI gates require both master and feature-specific opt-in and default false in env example',
    frontendConfigSource.includes("env.VITE_ENABLE_AI_GENERATION === 'true' && env.VITE_ENABLE_AI_IMAGE_GENERATION === 'true'")
      && frontendConfigSource.includes("env.VITE_ENABLE_AI_GENERATION === 'true' && env.VITE_ENABLE_AI_VIDEO_GENERATION === 'true'")
      && envExampleSource.includes('PROMORA_AI_IMAGE_GENERATION_ENABLED=false')
      && envExampleSource.includes('PROMORA_AI_VIDEO_GENERATION_ENABLED=false')
      && envExampleSource.includes('VITE_ENABLE_AI_IMAGE_GENERATION=false')
      && envExampleSource.includes('VITE_ENABLE_AI_VIDEO_GENERATION=false'),
    'all independent Image/Video UI and server switches default false');

  const validAgentPayload = {
    workspace_id: '00000000-0000-4000-8000-000000000001', request_id: '00000000-0000-4000-8000-000000000002',
    instruction: 'Create a short campaign for our new menu.', start_date: '2026-12-14', end_date: '2026-12-14',
    daily_posts: 1, daily_videos: 0, platforms: 'both', publishing_mode: 'automatic', time_zone: 'Asia/Dhaka', brand: {},
  };
  record('63. AI Agent refuses to send campaign or brand data to Gemini without explicit privacy acknowledgement',
    validateAgentPayload(validAgentPayload).reason === 'privacy_acknowledgement_required'
      && validateAgentPayload({ ...validAgentPayload, privacy_acknowledged: false }).reason === 'privacy_acknowledgement_required'
      && validateAgentPayload({ ...validAgentPayload, privacy_acknowledged: true }).ok === true,
    'server requires an explicit true acknowledgement; missing/false values are rejected');

  record('64. Legacy AI provider endpoints remain disabled by separate opt-in flags',
    envExampleSource.includes('PROMORA_LEGACY_AI_GENERATE_ENABLED=false')
      && envExampleSource.includes('PROMORA_LEGACY_AI_IMAGE_EDIT_ENABLED=false'),
    'legacy text/image-edit endpoints cannot be enabled accidentally by the main Agent/Image switches');


  // ---- Image and Video payload/security helper regression tests ----------
  const validImagePayload = {
    workspace_id: '00000000-0000-4000-8000-000000000001',
    request_id: '00000000-0000-4000-8000-000000000002',
    prompt: 'Create a clean product campaign image.',
    aspect_ratio: '4:5',
  };
  record('65. Image payload validator accepts supported input and rejects unknown fields / invalid ratios',
    validateImagePayload(validImagePayload).ok
      && validateImagePayload({ ...validImagePayload, aspect_ratio: '7:5' }).reason === 'invalid_aspect_ratio'
      && validateImagePayload({ ...validImagePayload, unexpected: true }).reason === 'invalid_payload',
    'Image payload schema and aspect-ratio allow-list');
  record('66. Image payload validator rejects malformed source asset IDs and oversized prompts',
    validateImagePayload({ ...validImagePayload, source_media_id: 'not-a-uuid' }).reason === 'invalid_source_media_id'
      && validateImagePayload({ ...validImagePayload, prompt: 'x'.repeat(4001) }).reason === 'invalid_prompt',
    'Image source ID and prompt bounds');
  const pngSignature = Uint8Array.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
  const jpegSignature = Uint8Array.from([0xff,0xd8,0xff,0x00]);
  const webpSignature = Uint8Array.from([0x52,0x49,0x46,0x46,0x00,0x00,0x00,0x00,0x57,0x45,0x42,0x50]);
  record('67. Image byte validator checks PNG/JPEG/WebP signatures and rejects mismatched or unsupported MIME',
    isValidImageBytes(pngSignature, 'image/png')
      && isValidImageBytes(jpegSignature, 'image/jpeg')
      && isValidImageBytes(webpSignature, 'image/webp')
      && !isValidImageBytes(pngSignature, 'image/jpeg')
      && !isValidImageBytes(Uint8Array.from([1,2,3,4]), 'image/png')
      && !isValidImageBytes(pngSignature, 'image/gif'),
    'Image content-signature checks');
  const imageOrigins = resolveImageOrigins('https://studio.example.com,http://localhost:5173,https://bad.example.com/path');
  record('68. Image origin allow-list rejects unconfigured origins and origin URLs with paths',
    isAllowedImageOrigin('https://studio.example.com', imageOrigins)
      && isAllowedImageOrigin('http://localhost:5173', imageOrigins)
      && !isAllowedImageOrigin('https://bad.example.com', imageOrigins)
      && !isAllowedImageOrigin('https://bad.example.com/path', imageOrigins),
    'Image CORS origin validation');

  const validVideoPayload = {
    workspace_id: '00000000-0000-4000-8000-000000000001',
    request_id: '00000000-0000-4000-8000-000000000003',
    prompt: 'Create a short vertical product video.',
    aspect_ratio: '9:16',
    duration_seconds: 15,
    resolution: '720p',
  };
  record('69. Video payload validator accepts supported settings and rejects unsupported duration/resolution/ratio',
    validateVideoPayload(validVideoPayload).ok
      && validateVideoPayload({ ...validVideoPayload, duration_seconds: 60 }).reason === 'invalid_duration'
      && validateVideoPayload({ ...validVideoPayload, resolution: '4k' }).reason === 'invalid_resolution'
      && validateVideoPayload({ ...validVideoPayload, aspect_ratio: '1:1' }).reason === 'invalid_aspect_ratio',
    'Video duration, resolution and aspect-ratio allow-lists');
  record('70. Video payload validator rejects unknown fields and malformed identifiers',
    validateVideoPayload({ ...validVideoPayload, extra: 'unexpected' }).reason === 'invalid_payload'
      && validateVideoPayload({ ...validVideoPayload, workspace_id: 'invalid' }).reason === 'invalid_workspace_id'
      && validateVideoPayload({ ...validVideoPayload, prompt: 'tiny' }).reason === 'invalid_prompt',
    'Video payload schema and bounds');
  const mp4Signature = new Uint8Array(1024);
  mp4Signature.set([0x66,0x74,0x79,0x70], 4);
  record('71. MP4 validator requires a Uint8Array of minimum size and an ftyp marker',
    isValidMp4Bytes(mp4Signature)
      && !isValidMp4Bytes(Uint8Array.from([0,0,0,0,0x66,0x74,0x79,0x70]))
      && !isValidMp4Bytes(new Uint8Array(1024)),
    'MP4 container signature and minimum length');
  const videoOrigins = resolveVideoOrigins('https://video.example.com,http://127.0.0.1:8787,https://evil.example.com/path');
  record('72. Video origin allow-list rejects unconfigured origins and origin URLs with paths',
    isAllowedVideoOrigin('https://video.example.com', videoOrigins)
      && isAllowedVideoOrigin('http://127.0.0.1:8787', videoOrigins)
      && !isAllowedVideoOrigin('https://evil.example.com', videoOrigins)
      && !isAllowedVideoOrigin('https://evil.example.com/path', videoOrigins),
    'Video CORS origin validation');


  const gifBytes = new TextEncoder().encode('GIF89a');
  const pdfBytes = new TextEncoder().encode('%PDF-1.7');
  const mp4Bytes = new Uint8Array(16); mp4Bytes.set(new TextEncoder().encode('ftyp'), 4); mp4Bytes.set(new TextEncoder().encode('isom'), 8);
  const quicktimeBytes = new Uint8Array(16); quicktimeBytes.set(new TextEncoder().encode('ftyp'), 4); quicktimeBytes.set(new TextEncoder().encode('qt  '), 8);
  record('73. media-storage signature detector recognizes GIF, PDF, MP4 and QuickTime containers',
    detectMediaContentType(gifBytes) === 'image/gif'
      && detectMediaContentType(pdfBytes) === 'application/pdf'
      && detectMediaContentType(mp4Bytes) === 'video/mp4'
      && detectMediaContentType(quicktimeBytes) === 'video/quicktime'
      && detectMediaContentType(Uint8Array.from([1,2,3,4])) === null,
    'Server-side media type is detected from bytes, not client MIME');
  record('74. media-storage rejects content-type spoofing and cross-kind uploads',
    isMediaContentTypeAllowed('image', 'image/png', 'image/png')
      && isMediaContentTypeAllowed('video', 'video/mp4', 'video/mp4')
      && isMediaContentTypeAllowed('brief', 'application/pdf', 'application/pdf')
      && !isMediaContentTypeAllowed('image', 'image/gif', 'image/png')
      && !isMediaContentTypeAllowed('video', 'image/png', 'video/mp4')
      && !isMediaContentTypeAllowed('brief', 'image/png', 'application/pdf'),
    'Detected MIME must match expected MIME and allowed asset kind');


  record('75. media-storage object keys are bound to exact workspace and media IDs',
    isWorkspaceMediaKey('ws-1/media-1/file.png', 'ws-1', 'media-1')
      && !isWorkspaceMediaKey('ws-2/media-1/file.png', 'ws-1', 'media-1')
      && !isWorkspaceMediaKey('ws-1/media-2/file.png', 'ws-1', 'media-1')
      && !isWorkspaceMediaKey('ws-10/media-1/file.png', 'ws-1', 'media-1')
      && !isWorkspaceMediaKey('ws-1/media-1/', 'ws-1', 'media-1')
      && !isWorkspaceMediaKey('x'.repeat(513), 'ws-1', 'media-1'),
    'Reject cross-workspace, cross-media, prefix-confusion, empty and oversized object keys');


  // ---- Live Staging entitlement adapter regression tests ----------------
  record('76. Staging entitlement adapter fails closed when rows or keys are missing',
    resolveStagingFeatureEntitlement(undefined, undefined, 'ai_agent').enabled === false
      && resolveStagingFeatureEntitlement({}, {}, 'ai_agent').enabled === false
      && resolveStagingFeatureEntitlement(undefined, { ai_agent: false }, 'ai_agent').enabled === false,
    'Absent overrides never inherit an implicit plan allow');
  record('77. Staging entitlement adapter requires explicit true and preserves user precedence',
    resolveStagingFeatureEntitlement(undefined, { ai_agent: true }, 'ai_agent').enabled === true
      && resolveStagingFeatureEntitlement({ ai_agent: true }, { ai_agent: false }, 'ai_agent').enabled === true
      && resolveStagingFeatureEntitlement({ ai_agent: false }, { ai_agent: true }, 'ai_agent').enabled === false,
    'User true overrides workspace false; user false denies workspace true');
  record('78. Staging entitlement adapter ignores malformed truthy values',
    resolveStagingFeatureEntitlement({ ai_agent: 'true' }, { ai_agent: 1 }, 'ai_agent').enabled === false
      && resolveStagingFeatureEntitlement({ ai_agent: null }, { ai_agent: 'enabled' }, 'ai_agent').enabled === false,
    'Only literal JSON booleans can grant access');

  record('79. AI endpoints normalize Hosted Staging pre-debit balance responses',
    allAiSources.every(source => source.includes('resolveAiCreditBalanceAfter'))
      && aiCompatibilityAdapterSource.includes('unlimited_usage:')
      && aiCompatibilityAdapterSource.includes('debit.balance_after - amount'),
    'Staging responses are reconciled against the ledger; unlimited usage is not decremented');


  const validGeneratePayload = {
    workspace_id: '00000000-0000-4000-8000-000000000001',
    request_id: '00000000-0000-4000-8000-000000000004',
    prompt: 'Write a short campaign caption for our new menu.',
    privacy_acknowledged: true,
  };
  record('80. Gemini chat requires explicit data-use acknowledgement and rejects unknown payload fields',
    validateGeneratePayload(validGeneratePayload).ok
      && validateGeneratePayload({ ...validGeneratePayload, privacy_acknowledged: false }).reason === 'privacy_acknowledgement_required'
      && validateGeneratePayload({ ...validGeneratePayload, privacy_acknowledged: undefined }).reason === 'privacy_acknowledgement_required'
      && validateGeneratePayload({ ...validGeneratePayload, extra: true }).reason === 'invalid_payload',
    'No campaign or brand data is sent without explicit acknowledgement');

  record('81. Gemini chat uses authenticated workspace roles, explicit AI entitlement, shared credit recovery and safe retries',
    aiGenerateSource.includes('userClient.auth.getUser')
      && aiGenerateSource.includes('canUseWorkspaceAi')
      && aiGenerateSource.includes('checkWorkspaceFeatureEntitlement')
      && aiGenerateSource.includes('recoverStaleAiGenerationRequests')
      && aiGenerateSource.includes('resolveAiCreditBalanceAfter')
      && aiGenerateSource.includes('replayed: true')
      && aiGenerateSource.indexOf('userClient.auth.getUser') < aiGenerateSource.indexOf('GEMINI_API_KEY')
      && aiGenerateSource.indexOf('credit_transaction_id: debit.transaction_id') < aiGenerateSource.indexOf('https://generativelanguage.googleapis.com'),
    'Authentication and entitlement precede provider access; debit linkage and replay precede duplicate work');

  record('82. AI Agent authentication and workspace membership are checked before provider configuration is disclosed',
    aiAgentSource.indexOf('user.auth.getUser(token)') < aiAgentSource.indexOf('GEMINI_API_KEY')
      && aiAgentSource.indexOf('if(memberError||!member)') < aiAgentSource.indexOf('GEMINI_API_KEY')
      && aiAgentSource.includes('replayed:true'),
    'Unauthenticated requests cannot probe provider setup; successful retries replay saved results');

  const failed = results.filter(r => !r.pass);
  console.log(`\n=== ${results.length - failed.length}/${results.length} security tests passed ===`);
  if (failed.length) { console.log('FAILED:', failed.map(f => f.name).join(' | ')); process.exit(1); }
}

main().then(() => process.exit(0)).catch(e => { console.error('HARNESS ERROR:', e); process.exit(2); });
