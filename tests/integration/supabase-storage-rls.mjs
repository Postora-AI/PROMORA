// Live Storage policy integration test for the isolated PROMORA staging project.
// Creates one temporary object and removes it with the service-role client in finally.
// Requires explicit opt-in and five pre-provisioned test identities; it never creates users/workspaces.
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';

const required = [
  'SUPABASE_STORAGE_STAGING_URL',
  'SUPABASE_STORAGE_STAGING_ANON_KEY',
  'SUPABASE_STORAGE_STAGING_SERVICE_ROLE_KEY',
  'SUPABASE_STORAGE_PRODUCTION_PROJECT_REF',
  'SUPABASE_STORAGE_OWNER_A_EMAIL',
  'SUPABASE_STORAGE_OWNER_A_PASSWORD',
  'SUPABASE_STORAGE_ADMIN_A_EMAIL',
  'SUPABASE_STORAGE_ADMIN_A_PASSWORD',
  'SUPABASE_STORAGE_MEMBER_A_EMAIL',
  'SUPABASE_STORAGE_MEMBER_A_PASSWORD',
  'SUPABASE_STORAGE_CLIENT_A_EMAIL',
  'SUPABASE_STORAGE_CLIENT_A_PASSWORD',
  'SUPABASE_STORAGE_OWNER_B_EMAIL',
  'SUPABASE_STORAGE_OWNER_B_PASSWORD',
  'SUPABASE_STORAGE_WORKSPACE_A_ID',
  'SUPABASE_STORAGE_WORKSPACE_B_ID',
];
const missing = required.filter((key) => !process.env[key]);
if (process.env.PROMORA_STORAGE_INTEGRATION_TESTS !== 'true') {
  console.log('SKIP Storage integration: explicit opt-in is false.');
  process.exit(0);
}
if (missing.length) {
  throw new Error(`Storage integration opted in but required variables are missing: ${missing.join(', ')}`);
}

const url = new URL(process.env.SUPABASE_STORAGE_STAGING_URL);
const projectRef = url.hostname.split('.')[0];
if (projectRef !== 'nppeoxaamraysxxrgiak') {
  throw new Error('Refusing Storage test: URL does not match the fixed isolated staging project.');
}
if (projectRef === process.env.SUPABASE_STORAGE_PRODUCTION_PROJECT_REF) {
  throw new Error('Refusing Storage test against the configured Production project.');
}
const workspaceA = process.env.SUPABASE_STORAGE_WORKSPACE_A_ID;
const workspaceB = process.env.SUPABASE_STORAGE_WORKSPACE_B_ID;
if (workspaceA === workspaceB) throw new Error('Two distinct staging workspace IDs are required.');

const bucket = 'workspace-media';
const mimeTypes = [
  'image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'video/mp4', 'video/quicktime', 'application/pdf',
];
const service = createClient(
  process.env.SUPABASE_STORAGE_STAGING_URL,
  process.env.SUPABASE_STORAGE_STAGING_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const makeUser = (email, password) => {
  const client = createClient(
    process.env.SUPABASE_STORAGE_STAGING_URL,
    process.env.SUPABASE_STORAGE_STAGING_ANON_KEY,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
  );
  return { client, email, password };
};
const actors = {
  ownerA: makeUser(process.env.SUPABASE_STORAGE_OWNER_A_EMAIL, process.env.SUPABASE_STORAGE_OWNER_A_PASSWORD),
  adminA: makeUser(process.env.SUPABASE_STORAGE_ADMIN_A_EMAIL, process.env.SUPABASE_STORAGE_ADMIN_A_PASSWORD),
  memberA: makeUser(process.env.SUPABASE_STORAGE_MEMBER_A_EMAIL, process.env.SUPABASE_STORAGE_MEMBER_A_PASSWORD),
  clientA: makeUser(process.env.SUPABASE_STORAGE_CLIENT_A_EMAIL, process.env.SUPABASE_STORAGE_CLIENT_A_PASSWORD),
  ownerB: makeUser(process.env.SUPABASE_STORAGE_OWNER_B_EMAIL, process.env.SUPABASE_STORAGE_OWNER_B_PASSWORD),
};
const identities = new Set([
  actors.ownerA.email, actors.adminA.email, actors.memberA.email,
  actors.clientA.email, actors.ownerB.email,
]);
if (identities.size !== 5) throw new Error('Five distinct staging test identities are required.');

const checks = [];
function record(name, pass, detail = '') {
  checks.push({ name, pass });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}
async function signIn(actor) {
  const { data, error } = await actor.client.auth.signInWithPassword({
    email: actor.email,
    password: actor.password,
  });
  if (error || !data.session) throw new Error('A pre-provisioned Storage test identity could not sign in.');
  return data.session.user.id;
}
async function assertRole(actor, workspaceId, expectedRole) {
  const { data, error } = await actor.client.from('workspace_members')
    .select('role').eq('workspace_id', workspaceId).eq('user_id', (await actor.client.auth.getUser()).data.user.id)
    .maybeSingle();
  if (error || data?.role !== expectedRole) {
    throw new Error(`Storage fixture role mismatch; expected ${expectedRole} in configured workspace.`);
  }
}
async function denied(operation) {
  try {
    const result = await operation();
    return Boolean(result.error);
  } catch {
    return true;
  }
}

let objectKey = null;
let mediaId = null;
try {
  const bucketResult = await service.storage.getBucket(bucket);
  if (bucketResult.error || !bucketResult.data) {
    throw new Error('Private workspace-media bucket is not provisioned in staging.');
  }
  const config = bucketResult.data;
  const exactMimes = Array.isArray(config.allowed_mime_types)
    && [...config.allowed_mime_types].sort().join(',') === [...mimeTypes].sort().join(',');
  if (config.public !== false || config.file_size_limit !== 52_428_800 || !exactMimes) {
    throw new Error('workspace-media bucket settings do not match the approved private configuration.');
  }
  record('01. bucket is private with exact size and MIME restrictions', true);

  const signedIn = await Promise.all(Object.values(actors).map(signIn));
  const ids = new Set(signedIn);
  if (ids.size !== 5) throw new Error('Staging Auth returned duplicate user identities.');
  await Promise.all([
    assertRole(actors.ownerA, workspaceA, 'workspace_owner'),
    assertRole(actors.adminA, workspaceA, 'workspace_admin'),
    assertRole(actors.memberA, workspaceA, 'workspace_member'),
    assertRole(actors.clientA, workspaceA, 'workspace_client'),
    assertRole(actors.ownerB, workspaceB, 'workspace_owner'),
  ]);
  record('02. five test identities have the expected four roles across two tenants', true);

  mediaId = randomUUID();
  const filename = `smoke-${randomUUID()}.pdf`;
  objectKey = `${workspaceA}/${mediaId}/${filename}`;
  const payload = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55, 10, 37, 80, 82, 79, 77, 79, 82, 65]);
  const mediaRow = await service.from('media_assets').insert({ id: mediaId, workspace_id: workspaceA, kind: 'brief', storage_key: objectKey });
  if (mediaRow.error) throw new Error('Could not provision isolated media metadata fixture.');
  const ownerStorage = actors.ownerA.client.storage.from(bucket);
  const upload = await ownerStorage.upload(objectKey, payload, {
    contentType: 'application/pdf', upsert: false,
  });
  record('03. workspace owner can upload a correctly scoped object', !upload.error);
  if (upload.error) throw new Error('Owner upload failed; remaining Storage policy assertions cannot run.');
  const inspection = await service.from('media_asset_inspections').insert({ media_id: mediaId, workspace_id: workspaceA, expected_content_type: 'application/pdf', expected_size_bytes: payload.byteLength, validation_status: 'validated', detected_content_type: 'application/pdf', actual_size_bytes: payload.byteLength, validated_at: new Date().toISOString() });
  if (inspection.error) throw new Error('Could not provision validated media fixture for Storage policy assertions.');

  for (const [name, actor] of [['Admin', actors.adminA], ['Member', actors.memberA]]) {
    const { data, error } = await actor.client.storage.from(bucket).download(objectKey);
    record(`04. workspace ${name} can download its tenant object`, !error && Boolean(data));
  }

  const clientDenied = await denied(() => actors.clientA.client.storage.from(bucket).download(objectKey));
  record('05. workspace Client cannot download media', clientDenied);

  const foreignDenied = await denied(() => actors.ownerB.client.storage.from(bucket).download(objectKey));
  record('06. another workspace owner cannot download the object', foreignDenied);

  const clientUploadDenied = await denied(() => actors.clientA.client.storage.from(bucket).upload(
    `${workspaceA}/${randomUUID()}/client-${randomUUID()}.pdf`, payload,
    { contentType: 'application/pdf', upsert: false },
  ));
  record('07. workspace Client cannot upload media', clientUploadDenied);

  const foreignUploadDenied = await denied(() => actors.ownerB.client.storage.from(bucket).upload(
    `${workspaceA}/${randomUUID()}/foreign-${randomUUID()}.pdf`, payload,
    { contentType: 'application/pdf', upsert: false },
  ));
  record('08. another workspace owner cannot write into this tenant path', foreignUploadDenied);

  const malformedDenied = await denied(() => ownerStorage.upload(
    `not-a-workspace-uuid/${randomUUID()}/malformed-${randomUUID()}.pdf`, payload,
    { contentType: 'application/pdf', upsert: false },
  ));
  record('09. malformed workspace path is rejected', malformedDenied);

  const upsert = await ownerStorage.upload(objectKey, payload, {
    contentType: 'application/pdf', upsert: true,
  });
  record('10. authorized workspace owner can upsert within the same tenant path', !upsert.error);

  const signed = await ownerStorage.createSignedUrl(objectKey, 60);
  let signedOk = false;
  if (!signed.error && signed.data?.signedUrl) {
    const response = await fetch(signed.data.signedUrl);
    signedOk = response.ok;
  }
  record('11. authorized workspace owner can retrieve a short-lived signed URL', signedOk);
} finally {
  if (objectKey) {
    const { error } = await service.storage.from(bucket).remove([objectKey]);
    if (error) console.error('WARNING: temporary Storage test object cleanup failed; inspect staging bucket for the unique smoke object.');
  }
  if (mediaId) {
    await service.from('media_asset_inspections').delete().eq('media_id', mediaId);
    await service.from('media_assets').delete().eq('id', mediaId).eq('workspace_id', workspaceA);
  }
  await Promise.all(Object.values(actors).map(({ client }) => client.auth.signOut({ scope: 'local' })));
}

const failed = checks.filter((check) => !check.pass);
console.log(`Storage staging integration: ${checks.length - failed.length}/${checks.length} PASS; ${failed.length} FAIL.`);
if (failed.length) process.exitCode = 1;
