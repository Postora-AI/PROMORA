// Four-role workspace RBAC regression suite.
// Runs migrations 001–010 in an isolated embedded PostgreSQL (PGlite) database.
// No hosted Supabase project or production data is accessed.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const migration = (name) => readFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url), 'utf8');
const sql001 = migration('20261206200458_initial_schema.sql').replace(/create extension if not exists pgcrypto;/gi, '-- pgcrypto supplied by PGlite');
const sql002 = migration('20261206200502_security_hardening.sql');
const sql003 = migration('20261206200548_rls_helper_isolation.sql');
const sql004 = migration('20261206201316_profile_role_guard_private_helper.sql');
const sql005 = migration('20261206203111_workspace_four_role_rbac.sql');
const sql006 = migration('20261206203503_workspace_rbac_fk_indexes.sql');
const sql007 = migration('20261206203851_workspace_membership_authority.sql');
const sql008 = migration('20261206215629_atomic_ai_credit_consumption.sql');
const sql009 = migration('20261206215700_invoker_scoped_ai_credit_rpc.sql');
const sql010 = migration('20261206215905_ai_generation_requests_and_refunds.sql');

const ids = {
  ownerA: '11111111-1111-1111-1111-111111111111',
  memberA: '22222222-2222-2222-2222-222222222222',
  ownerB: '33333333-3333-3333-3333-333333333333',
  adminA: '44444444-4444-4444-4444-444444444444',
  outsider: '55555555-5555-5555-5555-555555555555',
  clientA: '66666666-6666-6666-6666-666666666666',
  adminB: '77777777-7777-7777-7777-777777777777',
  memberB: '88888888-8888-8888-8888-888888888888',
  clientB: '99999999-9999-9999-9999-999999999999',
};
const wsA = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const wsB = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const contentAssigned = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const contentPrivate = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
const contentB = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
const failures = [];
let passed = 0;

function check(name, condition, detail = '') {
  if (condition) passed++;
  else failures.push({ name, detail });
  console.log(`${condition ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}
async function attempt(fn) {
  try { const result = await fn(); return { ok: true, rows: result.rows ?? [], error: '' }; }
  catch (error) { return { ok: false, rows: [], error: String(error.message || error).split('\n')[0] }; }
}

const db = new PGlite();
async function asUser(id) {
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${id}', false);`);
}
async function asSuper() {
  await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub', '', false);`);
}
async function asService() {
  await db.exec(`SET ROLE service_role; SELECT set_config('request.jwt.claim.sub', '', false);`);
}

async function main() {
  await db.exec(`
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb);
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      'SELECT nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;
  `);
  await db.exec(sql001);
  await db.exec(`
    INSERT INTO auth.users (id,email) VALUES
      ('${ids.ownerA}','owner-a@test.invalid'),('${ids.memberA}','member-a@test.invalid'),
      ('${ids.ownerB}','owner-b@test.invalid'),('${ids.adminA}','admin-a@test.invalid'),
      ('${ids.outsider}','outsider@test.invalid'),('${ids.clientA}','client-a@test.invalid'),
      ('${ids.adminB}','admin-b@test.invalid'),('${ids.memberB}','member-b@test.invalid'),
      ('${ids.clientB}','client-b@test.invalid');
    INSERT INTO public.profiles (id,email,role) VALUES
      ('${ids.ownerA}','owner-a@test.invalid','user'),('${ids.memberA}','member-a@test.invalid','user'),
      ('${ids.ownerB}','owner-b@test.invalid','user'),('${ids.adminA}','admin-a@test.invalid','user'),
      ('${ids.outsider}','outsider@test.invalid','user'),('${ids.clientA}','client-a@test.invalid','user'),
      ('${ids.adminB}','admin-b@test.invalid','user'),('${ids.memberB}','member-b@test.invalid','user'),
      ('${ids.clientB}','client-b@test.invalid','user');
    INSERT INTO public.workspaces (id,name,owner_id) VALUES
      ('${wsA}','Workspace A','${ids.ownerA}'),('${wsB}','Workspace B','${ids.ownerB}');
    INSERT INTO public.workspace_members (workspace_id,user_id,role) VALUES
      ('${wsA}','${ids.ownerA}','workspace_owner'),
      ('${wsA}','${ids.memberA}','workspace_member'),
      ('${wsB}','${ids.ownerB}','workspace_owner');
  `);
  await db.exec(sql002);
  await db.exec(sql003);
  await db.exec(sql004);
  await db.exec(sql005);
  await db.exec(sql006);
  await db.exec(sql007);
  await db.exec(sql008);
  await db.exec(sql009);
  await db.exec(sql010);
  await db.exec('GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;')

  await asSuper();
  const creditRpcAcl = await db.query(`
    SELECT
      has_function_privilege('anon', 'public.consume_workspace_ai_credits(uuid,integer,uuid,text)', 'EXECUTE') AS anon_exec,
      has_function_privilege('authenticated', 'public.consume_workspace_ai_credits(uuid,integer,uuid,text)', 'EXECUTE') AS auth_exec,
      has_function_privilege('authenticated', 'private.consume_workspace_ai_credits(uuid,integer,uuid,text)', 'EXECUTE') AS private_auth_exec,
      (SELECT prosecdef FROM pg_proc WHERE oid='public.consume_workspace_ai_credits(uuid,integer,uuid,text)'::regprocedure) AS public_security_definer,
      has_function_privilege('authenticated', 'public.refund_workspace_ai_credits(uuid,text)', 'EXECUTE') AS auth_refund_exec,
      has_function_privilege('service_role', 'public.refund_workspace_ai_credits(uuid,text)', 'EXECUTE') AS service_refund_exec,
      has_table_privilege('authenticated', 'public.ai_generation_requests', 'SELECT') AS auth_request_read,
      has_table_privilege('service_role', 'public.ai_generation_requests', 'SELECT') AS service_request_read
  `);
  check('AI credit RPC uses an invoker-scoped public wrapper and private debit routine',
    !creditRpcAcl.rows[0].anon_exec && creditRpcAcl.rows[0].auth_exec && creditRpcAcl.rows[0].private_auth_exec && !creditRpcAcl.rows[0].public_security_definer,
    `anon public=${creditRpcAcl.rows[0].anon_exec}; authenticated public=${creditRpcAcl.rows[0].auth_exec}; authenticated private=${creditRpcAcl.rows[0].private_auth_exec}; public SECURITY DEFINER=${creditRpcAcl.rows[0].public_security_definer}`);
  check('AI refunds and generation request records are service-role-only',
    !creditRpcAcl.rows[0].auth_refund_exec && creditRpcAcl.rows[0].service_refund_exec && !creditRpcAcl.rows[0].auth_request_read && creditRpcAcl.rows[0].service_request_read,
    `auth refund=${creditRpcAcl.rows[0].auth_refund_exec}; service refund=${creditRpcAcl.rows[0].service_refund_exec}; auth request read=${creditRpcAcl.rows[0].auth_request_read}; service request read=${creditRpcAcl.rows[0].service_request_read}`);

  await db.exec(`
    INSERT INTO public.workspace_members (workspace_id,user_id,role) VALUES
      ('${wsA}','${ids.adminA}','workspace_admin'),
      ('${wsA}','${ids.adminB}','workspace_admin'),
      ('${wsA}','${ids.clientA}','workspace_client');
    INSERT INTO public.content_items (id,workspace_id,title,status) VALUES
      ('${contentAssigned}','${wsA}','Assigned draft','draft'),
      ('${contentPrivate}','${wsA}','Unassigned internal draft','draft'),
      ('${contentB}','${wsB}','Tenant B secret','draft');
    INSERT INTO public.brand_profiles (workspace_id,business_name) VALUES ('${wsA}','Workspace A Brand');
    INSERT INTO public.social_accounts (workspace_id,platform,external_account_id,display_name)
      VALUES ('${wsA}','facebook','page-a','Page A');
    INSERT INTO public.ai_tasks (workspace_id,instruction) VALUES ('${wsA}','Internal campaign brief');
    INSERT INTO public.ai_credit_transactions (workspace_id,delta,reason) VALUES ('${wsA}',100,'seed');
    INSERT INTO public.subscriptions (workspace_id,plan,status) VALUES ('${wsA}','free','active');
  `);

  await asUser(ids.ownerA);
  const assignment = await attempt(() => db.query(
    `INSERT INTO public.client_content_assignments (workspace_id,content_item_id,client_user_id,assigned_by)
     VALUES ($1,$2,$3,$4) RETURNING content_item_id`,
    [wsA,contentAssigned,ids.clientA,ids.ownerA]));
  check('Owner can assign a specific content item to a Client', assignment.ok && assignment.rows.length === 1, assignment.error);

  // Owner/Admin/Member/Client role separation and member-management hierarchy.
  await asUser(ids.ownerA);
  const ownerAddsAdmin = await attempt(() => db.query(
    `INSERT INTO public.workspace_members (workspace_id,user_id,role) VALUES ($1,$2,'workspace_admin') RETURNING user_id`,
    [wsA,ids.outsider]));
  check('Owner can appoint a Workspace Admin', ownerAddsAdmin.ok && ownerAddsAdmin.rows.length === 1, ownerAddsAdmin.error);

  await asUser(ids.adminA);
  const adminAddsMember = await attempt(() => db.query(
    `INSERT INTO public.workspace_members (workspace_id,user_id,role) VALUES ($1,$2,'workspace_member') RETURNING user_id`,
    [wsA,ids.memberB]));
  const adminAddsClient = await attempt(() => db.query(
    `INSERT INTO public.workspace_members (workspace_id,user_id,role) VALUES ($1,$2,'workspace_client') RETURNING user_id`,
    [wsA,ids.clientB]));
  const adminAddsAdmin = await attempt(() => db.query(
    `INSERT INTO public.workspace_members (workspace_id,user_id,role) VALUES ($1,$2,'workspace_admin') RETURNING user_id`,
    [wsA,ids.clientB]));
  const adminEditsAdmin = await attempt(() => db.query(
    `UPDATE public.workspace_members SET role='workspace_member' WHERE workspace_id=$1 AND user_id=$2 RETURNING user_id`,
    [wsA,ids.adminB]));
  const adminDeletesAdmin = await attempt(() => db.query(
    `DELETE FROM public.workspace_members WHERE workspace_id=$1 AND user_id=$2 RETURNING user_id`,
    [wsA,ids.adminB]));
  check('Admin can invite Member and Client roles', adminAddsMember.ok && adminAddsClient.ok);
  check('Admin cannot appoint another Admin', !adminAddsAdmin.ok, adminAddsAdmin.error);
  check('Admin cannot edit or remove another Admin', adminEditsAdmin.rows.length === 0 && adminDeletesAdmin.rows.length === 0);

  await asUser(ids.memberA);
  const memberInvite = await attempt(() => db.query(
    `INSERT INTO public.workspace_members (workspace_id,user_id,role) VALUES ($1,$2,'workspace_member') RETURNING user_id`,
    [wsA,ids.clientB]));
  const memberPromote = await attempt(() => db.query(
    `UPDATE public.workspace_members SET role='workspace_admin' WHERE workspace_id=$1 AND user_id=$2 RETURNING user_id`,
    [wsA,ids.memberA]));
  check('Member cannot invite users or elevate their own role', !memberInvite.ok && memberPromote.rows.length === 0);

  // Admin operational permissions; no Owner-only billing or workspace control.
  await asUser(ids.adminA);
  const adminBrand = await attempt(() => db.query(
    `UPDATE public.brand_profiles SET business_name='Admin managed brand' WHERE workspace_id=$1 RETURNING workspace_id`, [wsA]));
  const adminSocial = await attempt(() => db.query(
    `UPDATE public.social_accounts SET display_name='Admin managed page' WHERE workspace_id=$1 RETURNING id`, [wsA]));
  const adminBilling = await attempt(() => db.query(
    `SELECT plan FROM public.subscriptions WHERE workspace_id=$1`, [wsA]));
  const adminWorkspaceRename = await attempt(() => db.query(
    `UPDATE public.workspaces SET name='Admin takeover' WHERE id=$1 RETURNING id`, [wsA]));
  const adminWorkspaceDelete = await attempt(() => db.query(
    `DELETE FROM public.workspaces WHERE id=$1 RETURNING id`, [wsA]));
  check('Admin can manage brand settings and social-account metadata', adminBrand.rows.length === 1 && adminSocial.rows.length === 1);
  check('Admin cannot read billing, rename, or delete the workspace', adminBilling.rows.length === 0 && adminWorkspaceRename.rows.length === 0 && adminWorkspaceDelete.rows.length === 0);

  // Member content collaboration without team, billing, or destructive privileges.
  await asUser(ids.memberA);
  const memberRead = await attempt(() => db.query(`SELECT id FROM public.content_items WHERE workspace_id=$1`, [wsA]));
  const memberCreate = await attempt(() => db.query(
    `INSERT INTO public.content_items (workspace_id,title) VALUES ($1,'Member draft') RETURNING id`, [wsA]));
  const memberDelete = await attempt(() => db.query(
    `DELETE FROM public.content_items WHERE id=$1 RETURNING id`, [contentPrivate]));
  const memberBilling = await attempt(() => db.query(`SELECT plan FROM public.subscriptions WHERE workspace_id=$1`, [wsA]));
  const memberWorkspaceRename = await attempt(() => db.query(
    `UPDATE public.workspaces SET name='Member takeover' WHERE id=$1 RETURNING id`, [wsA]));
  check('Member can read and create workspace content', memberRead.rows.length >= 2 && memberCreate.rows.length === 1);
  check('Member cannot delete content, view billing, or rename workspace', memberDelete.rows.length === 0 && memberBilling.rows.length === 0 && memberWorkspaceRename.rows.length === 0);

  // Client has a separate read/review surface, not internal workspace access.
  await asUser(ids.clientA);
  const clientAssigned = await attempt(() => db.query(
    `SELECT id FROM public.content_items WHERE id=$1`, [contentAssigned]));
  const clientUnassigned = await attempt(() => db.query(
    `SELECT id FROM public.content_items WHERE id=$1`, [contentPrivate]));
  const clientTenantB = await attempt(() => db.query(
    `SELECT id FROM public.content_items WHERE id=$1`, [contentB]));
  const clientTeam = await attempt(() => db.query(
    `SELECT user_id FROM public.workspace_members WHERE workspace_id=$1`, [wsA]));
  const clientSocial = await attempt(() => db.query(
    `SELECT id FROM public.social_accounts WHERE workspace_id=$1`, [wsA]));
  const clientBrand = await attempt(() => db.query(
    `SELECT workspace_id FROM public.brand_profiles WHERE workspace_id=$1`, [wsA]));
  const clientAI = await attempt(() => db.query(
    `SELECT id FROM public.ai_tasks WHERE workspace_id=$1`, [wsA]));
  const clientCredits = await attempt(() => db.query(
    `SELECT id FROM public.ai_credit_transactions WHERE workspace_id=$1`, [wsA]));
  const clientBilling = await attempt(() => db.query(
    `SELECT plan FROM public.subscriptions WHERE workspace_id=$1`, [wsA]));
  check('Client can read only explicitly assigned content', clientAssigned.rows.length === 1 && clientUnassigned.rows.length === 0 && clientTenantB.rows.length === 0);
  check('Client cannot enumerate team or internal brand/social/AI/credit/billing data',
    clientTeam.rows.length === 1 && clientTeam.rows[0].user_id === ids.clientA &&
    clientSocial.rows.length === 0 && clientBrand.rows.length === 0 && clientAI.rows.length === 0 &&
    clientCredits.rows.length === 0 && clientBilling.rows.length === 0);

  const clientReview = await attempt(() => db.query(
    `INSERT INTO public.content_reviews (workspace_id,content_item_id,client_user_id,decision,feedback)
     VALUES ($1,$2,$3,'changes_requested','Please revise the headline') RETURNING id`,
    [wsA,contentAssigned,ids.clientA]));
  const fakeReview = await attempt(() => db.query(
    `INSERT INTO public.content_reviews (workspace_id,content_item_id,client_user_id,decision)
     VALUES ($1,$2,$3,'approved') RETURNING id`,
    [wsA,contentAssigned,ids.memberA]));
  const unassignedReview = await attempt(() => db.query(
    `INSERT INTO public.content_reviews (workspace_id,content_item_id,client_user_id,decision)
     VALUES ($1,$2,$3,'approved') RETURNING id`,
    [wsA,contentPrivate,ids.clientA]));
  const clientContentUpdate = await attempt(() => db.query(
    `UPDATE public.content_items SET status='published' WHERE id=$1 RETURNING id`, [contentAssigned]));
  const clientContentInsert = await attempt(() => db.query(
    `INSERT INTO public.content_items (workspace_id,title) VALUES ($1,'Client-created content') RETURNING id`, [wsA]));
  const clientReviewUpdate = await attempt(() => db.query(
    `UPDATE public.content_reviews SET feedback='tampered' RETURNING id`));
  check('Assigned Client can submit an approval/change-request review', clientReview.ok && clientReview.rows.length === 1, clientReview.error);
  check('Client cannot forge another reviewer or review unassigned content', !fakeReview.ok && !unassignedReview.ok);
  check('Client cannot publish/edit/create content or mutate review history',
    clientContentUpdate.rows.length === 0 && !clientContentInsert.ok && !clientReviewUpdate.ok);

  // Tenant boundary still holds after the role expansion.
  await asUser(ids.memberA);
  const crossTenantRead = await attempt(() => db.query(
    `SELECT id FROM public.content_items WHERE workspace_id=$1`, [wsB]));
  const crossTenantWrite = await attempt(() => db.query(
    `INSERT INTO public.content_items (workspace_id,title) VALUES ($1,'cross-tenant') RETURNING id`, [wsB]));
  check('Member cannot read or insert content into another workspace', crossTenantRead.rows.length === 0 && !crossTenantWrite.ok);

  await asUser(ids.ownerA);
  const ownerBilling = await attempt(() => db.query(
    `SELECT plan FROM public.subscriptions WHERE workspace_id=$1`, [wsA]));
  const ownerCanManageAdmin = await attempt(() => db.query(
    `UPDATE public.workspace_members SET role='workspace_member' WHERE workspace_id=$1 AND user_id=$2 RETURNING user_id`,
    [wsA,ids.adminB]));
  check('Owner retains billing visibility and can manage Admin roles', ownerBilling.rows.length === 1 && ownerCanManageAdmin.rows.length === 1);

  await asSuper();
  const roles = await db.query(`SELECT role,count(*)::int AS count FROM public.workspace_members WHERE workspace_id=$1 GROUP BY role ORDER BY role`, [wsA]);
  const roleNames = roles.rows.map(row => row.role).sort().join(',');
  check('Database persists all four workspace roles distinctly',
    ['workspace_admin','workspace_client','workspace_member','workspace_owner'].every(role => roleNames.includes(role)),
    roleNames);
  const platformRole = await db.query(`SELECT role FROM public.profiles WHERE id=$1`, [ids.adminA]);
  check('Workspace Admin remains separate from platform-level profiles.role', platformRole.rows[0]?.role === 'user');
  const fkIndexes = await db.query(`SELECT indexname FROM pg_indexes WHERE schemaname='public' AND indexname IN ('client_content_assignments_content_fk_idx','client_content_assignments_assigned_by_idx','content_reviews_content_fk_idx')`);
  check('RBAC assignment/review foreign keys have covering indexes', fkIndexes.rows.length === 3, `indexes=${fkIndexes.rows.length}/3`);

  // Workspace creator metadata must not continue granting Owner privileges
  // after the authoritative membership role is changed.
  await asUser(ids.ownerA);
  const addSecondOwner = await attempt(() => db.query(
    `INSERT INTO public.workspace_members (workspace_id,user_id,role) VALUES ($1,$2,'workspace_owner') RETURNING user_id`,
    [wsA,ids.ownerB]));
  const demotePrimaryOwner = await attempt(() => db.query(
    `UPDATE public.workspace_members SET role='workspace_member' WHERE workspace_id=$1 AND user_id=$2 RETURNING user_id`,
    [wsA,ids.ownerA]));
  const formerOwnerWorkspaceWrite = await attempt(() => db.query(
    `UPDATE public.workspaces SET name='must be denied' WHERE id=$1 RETURNING id`, [wsA]));
  check('owner_id cannot preserve Owner privileges after membership demotion',
    addSecondOwner.ok && demotePrimaryOwner.rows.length === 1 && formerOwnerWorkspaceWrite.rows.length === 0,
    `second owner=${addSecondOwner.ok}; demoted=${demotePrimaryOwner.rows.length}; former owner update=${formerOwnerWorkspaceWrite.rows.length}`);

  // New workspace creation automatically persists the initial Owner membership.
  const newWorkspace = 'abababab-abab-abab-abab-abababababab';
  // Insert as the migration/database owner to isolate the AFTER INSERT trigger
  // from the separately tested caller-side workspaces RLS policy.
  await asSuper();
  const createWorkspace = await attempt(() => db.query(
    `INSERT INTO public.workspaces (id,name,owner_id) VALUES ($1,'Created by existing owner',$2) RETURNING id`,
    [newWorkspace,ids.ownerB]));
  await asUser(ids.ownerB);
  const sessionSubject = await db.query(`SELECT auth.uid()::text AS uid, (auth.uid() = $1::uuid) AS subject_matches, current_user AS db_role`, [ids.ownerB]);
  const autoOwner = await attempt(() => db.query(
    `SELECT role FROM public.workspace_members WHERE workspace_id=$1 AND user_id=$2`,
    [newWorkspace,ids.ownerB]));
  check('workspace insert trigger automatically seeds an Owner membership',
    createWorkspace.rows.length === 1 && autoOwner.rows[0]?.role === 'workspace_owner',
    `subject=${sessionSubject.rows[0]?.uid}; matches=${sessionSubject.rows[0]?.subject_matches}; dbRole=${sessionSubject.rows[0]?.db_role}; owner=${ids.ownerB}; created=${createWorkspace.rows.length}; createError=${createWorkspace.error}; membershipError=${autoOwner.error}; role=${autoOwner.rows[0]?.role ?? 'none'}`);

  // Atomic AI credit accounting: staff-only, idempotent, and never overdrafts.
  const creditRequest = 'abababab-1111-4111-8111-111111111111';
  await asUser(ids.memberA);
  const memberDebit = await attempt(() => db.query(
    `SELECT * FROM public.consume_workspace_ai_credits($1,25,$2,'agent_generation')`, [wsA,creditRequest]));
  const retryDebit = await attempt(() => db.query(
    `SELECT * FROM public.consume_workspace_ai_credits($1,25,$2,'agent_generation')`, [wsA,creditRequest]));
  const reusedKey = await attempt(() => db.query(
    `SELECT * FROM public.consume_workspace_ai_credits($1,26,$2,'agent_generation')`, [wsA,creditRequest]));
  const overdraft = await attempt(() => db.query(
    `SELECT * FROM public.consume_workspace_ai_credits($1,76,'abababab-2222-4222-8222-222222222222'::uuid,'agent_generation')`, [wsA]));
  const zeroDebit = await attempt(() => db.query(
    `SELECT * FROM public.consume_workspace_ai_credits($1,0,'abababab-3333-4333-8333-333333333333'::uuid,'agent_generation')`, [wsA]));
  check('Member AI credit debit is atomic and retry-safe',
    memberDebit.ok && memberDebit.rows[0]?.balance_after === 75 &&
    retryDebit.ok && retryDebit.rows[0]?.transaction_id === memberDebit.rows[0]?.transaction_id &&
    retryDebit.rows[0]?.balance_after === 75 && !reusedKey.ok,
    `first=${memberDebit.rows[0]?.balance_after}; retry same transaction=${retryDebit.rows[0]?.transaction_id === memberDebit.rows[0]?.transaction_id}; key-reuse rejected=${!reusedKey.ok}`);
  check('AI credit debit rejects overdraft and invalid amounts', !overdraft.ok && !zeroDebit.ok,
    `overdraft rejected=${!overdraft.ok}; zero rejected=${!zeroDebit.ok}`);

  await asUser(ids.clientA);
  const clientDebit = await attempt(() => db.query(
    `SELECT * FROM public.consume_workspace_ai_credits($1,1,'abababab-4444-4444-8444-444444444444'::uuid,'agent_generation')`, [wsA]));
  // Use a subject that is not assigned to any workspace (ids.ownerB is
  // intentionally added as a second Owner later in this test suite).
  await asUser('00000000-0000-4000-8000-000000000001');
  const outsiderDebit = await attempt(() => db.query(
    `SELECT * FROM public.consume_workspace_ai_credits($1,1,'abababab-5555-4555-8555-555555555555'::uuid,'agent_generation')`, [wsA]));
  check('AI credit debit denies Client and non-member subjects', !clientDebit.ok && !outsiderDebit.ok,
    `client denied=${!clientDebit.ok}; non-member denied=${!outsiderDebit.ok}`);

  await asUser(ids.adminA);
  const adminDebit = await attempt(() => db.query(
    `SELECT * FROM public.consume_workspace_ai_credits($1,10,'abababab-6666-4666-8666-666666666666'::uuid,'agent_generation')`, [wsA]));
  await asSuper();
  const creditLedger = await db.query(
    `SELECT coalesce(sum(delta),0)::int AS balance, count(*)::int AS debit_count FROM public.ai_credit_transactions WHERE workspace_id=$1`, [wsA]);
  check('Workspace Admin can debit credits; ledger balance remains consistent',
    adminDebit.ok && adminDebit.rows[0]?.balance_after === 65 &&
    creditLedger.rows[0]?.balance === 65 && creditLedger.rows[0]?.debit_count === 3,
    `admin debit balance=${adminDebit.rows[0]?.balance_after}; ledger balance=${creditLedger.rows[0]?.balance}; rows=${creditLedger.rows[0]?.debit_count}`);

  await asService();
  const firstRefund = await attempt(() => db.query(
    `SELECT * FROM public.refund_workspace_ai_credits($1,'provider_failure')`, [adminDebit.rows[0]?.transaction_id]));
  const retryRefund = await attempt(() => db.query(
    `SELECT * FROM public.refund_workspace_ai_credits($1,'provider_failure')`, [adminDebit.rows[0]?.transaction_id]));
  const invalidRefund = await attempt(() => db.query(
    `SELECT * FROM public.refund_workspace_ai_credits($1,'invalid_refund')`, ['abababab-7777-4777-8777-777777777777']));
  await asSuper();
  const refundedLedger = await db.query(
    `SELECT coalesce(sum(delta),0)::int AS balance, count(*)::int AS row_count,
            count(*) filter (where reverses_transaction_id is not null)::int AS refund_count
     FROM public.ai_credit_transactions WHERE workspace_id=$1`, [wsA]);
  check('Service-role refund restores credits once and is idempotent',
    firstRefund.ok && retryRefund.ok && firstRefund.rows[0]?.transaction_id === retryRefund.rows[0]?.transaction_id &&
    firstRefund.rows[0]?.balance_after === 75 && refundedLedger.rows[0]?.balance === 75 &&
    refundedLedger.rows[0]?.refund_count === 1 && !invalidRefund.ok,
    `first balance=${firstRefund.rows[0]?.balance_after}; retry same=${firstRefund.rows[0]?.transaction_id === retryRefund.rows[0]?.transaction_id}; ledger=${refundedLedger.rows[0]?.balance}; refunds=${refundedLedger.rows[0]?.refund_count}; invalid rejected=${!invalidRefund.ok}`);

  console.log(`\nFour-role RBAC checks: ${passed} passed, ${failures.length} failed.`);
  if (failures.length) {
    for (const failure of failures) console.error(`FAIL DETAIL: ${failure.name} — ${failure.detail}`);
    process.exitCode = 1;
  }
  await db.close();
}
main().catch(error => { console.error(error); process.exitCode = 1; });
