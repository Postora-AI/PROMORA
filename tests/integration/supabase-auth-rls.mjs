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

  const [ownProfile, foreignProfile] = await Promise.all([
    a.supabase.from('profiles').select('id').eq('id', userA).maybeSingle(),
    a.supabase.from('profiles').select('id').eq('id', userB).maybeSingle(),
  ]);
  record('02. profile is self-readable but another user profile is hidden',
    !ownProfile.error && ownProfile.data?.id === userA && !foreignProfile.error && foreignProfile.data === null,
    `own=${Boolean(ownProfile.data)} foreign=${Boolean(foreignProfile.data)}`);

  const [ownWorkspace, foreignWorkspace] = await Promise.all([
    a.supabase.from('workspaces').select('id').eq('id', process.env.SUPABASE_WORKSPACE_A_ID).maybeSingle(),
    a.supabase.from('workspaces').select('id').eq('id', process.env.SUPABASE_WORKSPACE_B_ID).maybeSingle(),
  ]);
  record('03. workspace A is visible to its member; workspace B is hidden',
    !ownWorkspace.error && ownWorkspace.data?.id === process.env.SUPABASE_WORKSPACE_A_ID &&
    !foreignWorkspace.error && foreignWorkspace.data === null,
    `own=${Boolean(ownWorkspace.data)} foreign=${Boolean(foreignWorkspace.data)}`);

  const tables = [
    'workspace_members', 'brand_profiles', 'social_accounts', 'content_items',
    'media_assets', 'publishing_jobs', 'ai_tasks', 'ai_credit_transactions',
    'subscriptions', 'notifications', 'audit_logs',
  ];
  for (const table of tables) {
    const { data, error } = await a.supabase.from(table).select('workspace_id')
      .eq('workspace_id', process.env.SUPABASE_WORKSPACE_B_ID).limit(1);
    record(`04. cross-tenant ${table} read returns no rows`,
      !error && (data?.length ?? 0) === 0,
      error ? error.message : `rows=${data?.length ?? 0}`);
  }

  const [ownMember, foreignMember] = await Promise.all([
    a.supabase.from('workspace_members').select('workspace_id,user_id')
      .eq('workspace_id', process.env.SUPABASE_WORKSPACE_A_ID).eq('user_id', userA).maybeSingle(),
    a.supabase.from('workspace_members').select('workspace_id,user_id')
      .eq('workspace_id', process.env.SUPABASE_WORKSPACE_B_ID).eq('user_id', userA).maybeSingle(),
  ]);
  record('05. membership lookup is scoped to the authenticated user',
    !ownMember.error && ownMember.data?.user_id === userA &&
    !foreignMember.error && foreignMember.data === null,
    `own=${Boolean(ownMember.data)} foreign=${Boolean(foreignMember.data)}`);

  const { data: vault, error: vaultError } = await a.supabase.from('social_token_vault')
    .select('social_account_id').limit(1);
  record('06. client cannot read the service-role-only token vault',
    Boolean(vaultError) && !vault,
    vaultError ? 'access denied as expected' : 'unexpected client read access');

  await Promise.all([a.supabase.auth.signOut(), b.supabase.auth.signOut()]);
  const failed = results.filter((r) => !r.pass);
  console.log(`\\nSupabase staging integration: ${results.length - failed.length}/${results.length} PASS; ${failed.length} FAIL.`);
  if (failed.length) process.exitCode = 1;
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
