// Live Supabase Auth + RLS smoke test for an isolated staging project.
// Read-only: this script never creates/deletes users or mutates application rows.
// Required opt-in: SUPABASE_INTEGRATION_TESTS=true.
// Required env: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_EXPECTED_PROJECT_REF,
// SUPABASE_PRODUCTION_PROJECT_REF, SUPABASE_USER_A_EMAIL/PASSWORD,
// SUPABASE_USER_B_EMAIL/PASSWORD, SUPABASE_WORKSPACE_A_ID/B_ID.

import { createClient } from '@supabase/supabase-js';

const enabled = process.env.SUPABASE_INTEGRATION_TESTS === 'true';

const required = [
  'SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_EXPECTED_PROJECT_REF',
  'SUPABASE_PRODUCTION_PROJECT_REF', 'SUPABASE_USER_A_EMAIL', 'SUPABASE_USER_A_PASSWORD',
  'SUPABASE_USER_B_EMAIL', 'SUPABASE_USER_B_PASSWORD',
  'SUPABASE_WORKSPACE_A_ID', 'SUPABASE_WORKSPACE_B_ID',
];
const missing = required.filter((key) => !process.env[key]);
if (!enabled) {
  console.log('SKIP Supabase live integration: CI opt-in is false or required staging secrets are not configured.');
  console.log(missing.length
    ? `Missing environment variables (names only): ${missing.join(', ')}`
    : 'All required variables are present; set SUPABASE_INTEGRATION_TESTS=true to execute.');
  process.exit(0);
}
if (missing.length) {
  console.error(`Refusing live integration run; missing variables: ${missing.join(', ')}`);
  process.exit(2);
}

const url = new URL(process.env.SUPABASE_URL);
const projectRef = url.hostname.split('.')[0];
if (projectRef !== process.env.SUPABASE_EXPECTED_PROJECT_REF) {
  throw new Error(`Refusing to run: URL project ref ${projectRef} does not match SUPABASE_EXPECTED_PROJECT_REF.`);
}
if (projectRef === process.env.SUPABASE_PRODUCTION_PROJECT_REF) {
  throw new Error('Refusing to run against the configured production project.');
}
if (process.env.SUPABASE_USER_A_EMAIL === process.env.SUPABASE_USER_B_EMAIL) {
  throw new Error('Two distinct staging users are required.');
}
if (process.env.SUPABASE_WORKSPACE_A_ID === process.env.SUPABASE_WORKSPACE_B_ID) {
  throw new Error('Two distinct staging workspace IDs are required.');
}

const client = (email, password) => {
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return { supabase, email, password };
};
const a = client(process.env.SUPABASE_USER_A_EMAIL, process.env.SUPABASE_USER_A_PASSWORD);
const b = client(process.env.SUPABASE_USER_B_EMAIL, process.env.SUPABASE_USER_B_PASSWORD);
const results = [];
function record(name, pass, detail = '') {
  results.push({ name, pass });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}
async function signIn(user) {
  const { data, error } = await user.supabase.auth.signInWithPassword({
    email: user.email, password: user.password,
  });
  if (error || !data.session) throw new Error(`Staging Auth sign-in failed for ${user.email}: ${error?.message ?? 'no session'}`);
  const { data: verified, error: verifyError } = await user.supabase.auth.getUser(data.session.access_token);
  if (verifyError || !verified.user) throw new Error(`Hosted Auth getUser verification failed: ${verifyError?.message ?? 'no user'}`);
  return verified.user.id;
}

async function main() {
  const [userA, userB] = await Promise.all([signIn(a), signIn(b)]);
  if (userA === userB) throw new Error('Auth returned the same user ID for both staging accounts.');
  record('01. two distinct hosted Supabase Auth sessions verified', true, 'both access tokens validated with hosted Auth getUser');

  const [ownProfileA, foreignProfileA, ownProfileB, foreignProfileB] = await Promise.all([
    a.supabase.from('profiles').select('id').eq('id', userA).maybeSingle(),
    a.supabase.from('profiles').select('id').eq('id', userB).maybeSingle(),
    b.supabase.from('profiles').select('id').eq('id', userB).maybeSingle(),
    b.supabase.from('profiles').select('id').eq('id', userA).maybeSingle(),
  ]);
  record('02. both users can read their own profile but not the other user profile',
    !ownProfileA.error && ownProfileA.data?.id === userA &&
    !foreignProfileA.error && foreignProfileA.data === null &&
    !ownProfileB.error && ownProfileB.data?.id === userB &&
    !foreignProfileB.error && foreignProfileB.data === null,
    `A-own=${Boolean(ownProfileA.data)} A-foreign=${Boolean(foreignProfileA.data)} B-own=${Boolean(ownProfileB.data)} B-foreign=${Boolean(foreignProfileB.data)}`);

  const [ownWorkspaceA, foreignWorkspaceA, ownWorkspaceB, foreignWorkspaceB] = await Promise.all([
    a.supabase.from('workspaces').select('id').eq('id', process.env.SUPABASE_WORKSPACE_A_ID).maybeSingle(),
    a.supabase.from('workspaces').select('id').eq('id', process.env.SUPABASE_WORKSPACE_B_ID).maybeSingle(),
    b.supabase.from('workspaces').select('id').eq('id', process.env.SUPABASE_WORKSPACE_B_ID).maybeSingle(),
    b.supabase.from('workspaces').select('id').eq('id', process.env.SUPABASE_WORKSPACE_A_ID).maybeSingle(),
  ]);
  record('03. both users can read their own workspace but not the other workspace',
    !ownWorkspaceA.error && ownWorkspaceA.data?.id === process.env.SUPABASE_WORKSPACE_A_ID &&
    !foreignWorkspaceA.error && foreignWorkspaceA.data === null &&
    !ownWorkspaceB.error && ownWorkspaceB.data?.id === process.env.SUPABASE_WORKSPACE_B_ID &&
    !foreignWorkspaceB.error && foreignWorkspaceB.data === null,
    `A-own=${Boolean(ownWorkspaceA.data)} A-foreign=${Boolean(foreignWorkspaceA.data)} B-own=${Boolean(ownWorkspaceB.data)} B-foreign=${Boolean(foreignWorkspaceB.data)}`);

  // Every table below must have a fixture row in BOTH workspaces. Checking only
  // that the foreign query returns zero would be a false positive on empty tables.
  // Both test users must own their isolated workspace so owner-scoped rows are visible.
  // audit_logs is intentionally excluded: its SELECT policy is platform-admin-only.
  const clientReadableTables = [
    'workspace_members', 'brand_profiles', 'content_items', 'media_assets',
    'publishing_jobs', 'ai_tasks', 'ai_credit_transactions', 'subscriptions',
    'notifications', 'client_content_assignments', 'content_reviews',
  ];
  const backendOnlyTables = [
    'social_accounts', 'ai_generation_requests', 'meta_oauth_sessions',
  ];
  for (const [label, user, ownWorkspaceId, foreignWorkspaceId] of [
    ['A', a, process.env.SUPABASE_WORKSPACE_A_ID, process.env.SUPABASE_WORKSPACE_B_ID],
    ['B', b, process.env.SUPABASE_WORKSPACE_B_ID, process.env.SUPABASE_WORKSPACE_A_ID],
  ]) {
    for (const table of clientReadableTables) {
      const { data: ownData, error: ownError } = await user.supabase.from(table).select('workspace_id')
        .eq('workspace_id', ownWorkspaceId).limit(1);
      const ownFixtureVisible = !ownError && (ownData?.length ?? 0) > 0;
      record(`04. user ${label} can read its own tenant's ${table} fixture`,
        ownFixtureVisible,
        ownError ? `own-tenant query error code=${ownError.code ?? 'unknown'} ${ownError.message}` : `rows=${ownData?.length ?? 0}`);

      const { data, error } = await user.supabase.from(table).select('workspace_id')
        .eq('workspace_id', foreignWorkspaceId).limit(1);
      const isolated = !error && (data?.length ?? 0) === 0;
      record(`05. user ${label} RLS hides the other tenant's ${table}`,
        isolated,
        error ? `unexpected query error code=${error.code ?? 'unknown'} ${error.message}` : `rows=${data?.length ?? 0}`);
    }
    for (const table of backendOnlyTables) {
      const { data, error } = await user.supabase.from(table).select('workspace_id')
        .eq('workspace_id', foreignWorkspaceId).limit(1);
      const deniedByPrivileges = error?.code === '42501' && !data;
      record(`06. user ${label} has no direct SELECT privilege on backend-only ${table}`,
        deniedByPrivileges,
        error ? `code=${error.code} access denied as expected` : 'unexpected client SELECT access');
    }
  }

  const [ownMemberA, foreignMemberA, ownMemberB, foreignMemberB] = await Promise.all([
    a.supabase.from('workspace_members').select('workspace_id,user_id,role')
      .eq('workspace_id', process.env.SUPABASE_WORKSPACE_A_ID).eq('user_id', userA).maybeSingle(),
    a.supabase.from('workspace_members').select('workspace_id,user_id')
      .eq('workspace_id', process.env.SUPABASE_WORKSPACE_B_ID).eq('user_id', userA).maybeSingle(),
    b.supabase.from('workspace_members').select('workspace_id,user_id')
      .eq('workspace_id', process.env.SUPABASE_WORKSPACE_B_ID).eq('user_id', userB).maybeSingle(),
    b.supabase.from('workspace_members').select('workspace_id,user_id')
      .eq('workspace_id', process.env.SUPABASE_WORKSPACE_A_ID).eq('user_id', userB).maybeSingle(),
  ]);
  record('07. both membership lookups are scoped to the authenticated user',
    !ownMemberA.error && ownMemberA.data?.user_id === userA && ownMemberA.data?.role === 'workspace_owner' &&
    !foreignMemberA.error && foreignMemberA.data === null &&
    !ownMemberB.error && ownMemberB.data?.user_id === userB && ownMemberB.data?.role === 'workspace_owner' &&
    !foreignMemberB.error && foreignMemberB.data === null,
    `A-own-role=${ownMemberA.data?.role ?? 'missing'} A-foreign=${Boolean(foreignMemberA.data)} B-own-role=${ownMemberB.data?.role ?? 'missing'} B-foreign=${Boolean(foreignMemberB.data)}`);

  const { data: vault, error: vaultError } = await a.supabase.from('social_token_vault')
    .select('social_account_id').limit(1);
  record('08. client cannot read the service-role-only token vault',
    vaultError?.code === '42501' && !vault,
    vaultError ? `code=${vaultError.code} access denied as expected` : 'unexpected client read access');

  await Promise.all([a.supabase.auth.signOut(), b.supabase.auth.signOut()]);
  const failed = results.filter((r) => !r.pass);
  console.log(`\\nSupabase staging integration: ${results.length - failed.length}/${results.length} PASS; ${failed.length} FAIL.`);
  if (failed.length) process.exitCode = 1;
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
