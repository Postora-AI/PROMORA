// Disposable PGlite runtime tests for the observed Hosted Staging AI RPC bodies.
// The SQL fixture is sanitized and scoped to the AI credit/request contracts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { resolveAiCreditBalanceAfter } from '../../supabase/functions/_shared/workspace-feature-entitlement.mjs';

const OWNER = '11111111-1111-4111-8111-111111111111';
const MEMBER = '22222222-2222-4222-8222-222222222222';
const CLIENT = '33333333-3333-4333-8333-333333333333';
const ADMIN = '44444444-4444-4444-8444-444444444444';
const WORKSPACE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const REQUEST_1 = 'aaaaaaaa-0000-4000-8000-000000000001';
const REQUEST_2 = 'aaaaaaaa-0000-4000-8000-000000000002';
const REQUEST_3 = 'aaaaaaaa-0000-4000-8000-000000000003';
const REQUEST_4 = 'aaaaaaaa-0000-4000-8000-000000000004';
const HASH = 'a'.repeat(64);

async function asUser(db, userId) {
  await db.exec(`SET ROLE authenticated; SELECT set_config('app.user_id', '${userId}', false);`);
}
async function asService(db) {
  await db.exec("SET ROLE service_role; SELECT set_config('app.user_id', '', false);");
}
async function asSuper(db) {
  await db.exec("RESET ROLE; SELECT set_config('app.user_id', '', false);");
}
async function attempt(fn) {
  try { return { ok: true, result: await fn(), error: null }; }
  catch (error) { return { ok: false, result: null, error: String(error.message || error) }; }
}

test('Staging runtime snapshot exercises real debit, refund, recovery and RLS contracts', async () => {
  const db = new PGlite();
  try {
    const fixture = readFileSync(new URL('../fixtures/staging-ai-runtime.sql', import.meta.url), 'utf8');
    await db.exec(fixture);

    // PostgreSQL must reject the repository migration's attempted return-type replacement.
    const incompatibleReturnType = await attempt(() => db.exec(`
      create or replace function public.recover_stale_ai_generation_request(uuid, uuid)
      returns void language plpgsql as 'begin return; end;';
    `));
    assert.equal(incompatibleReturnType.ok, false);
    assert.match(incompatibleReturnType.error, /cannot change return type/i);

    await db.exec(`
      insert into auth.users(id,email) values
        ('${OWNER}','owner@example.test'),
        ('${MEMBER}','member@example.test'),
        ('${CLIENT}','client@example.test'),
        ('${ADMIN}','admin@example.test');
      insert into public.profiles(id,role) values
        ('${OWNER}','user'), ('${MEMBER}','user'), ('${CLIENT}','user'), ('${ADMIN}','admin');
      insert into public.workspaces(id,name,owner_id,plan)
        values ('${WORKSPACE}','Fixture workspace','${OWNER}','free');
      insert into public.workspace_members(workspace_id,user_id,role) values
        ('${WORKSPACE}','${OWNER}','workspace_owner'),
        ('${WORKSPACE}','${MEMBER}','workspace_member'),
        ('${WORKSPACE}','${CLIENT}','workspace_client');
      insert into public.workspace_entitlements(workspace_id,feature_overrides)
        values ('${WORKSPACE}','{"ai_agent":true}'::jsonb);
      insert into public.user_entitlements(user_id,feature_overrides)
        values ('${MEMBER}','{"ai_agent":false}'::jsonb);
      insert into public.ai_credit_transactions(workspace_id,delta,reason,balance_after)
        values ('${WORKSPACE}',100,'fixture_seed_free_credits',100);
    `);

    // Member debit, replay and request-ID amount binding.
    await asUser(db, MEMBER);
    const debit = await db.query(
      'select transaction_id,balance_after from public.consume_workspace_ai_credits($1,$2,$3,$4)',
      [WORKSPACE, 20, REQUEST_1, 'fixture_agent_generation'],
    );
    const debitId = debit.rows[0].transaction_id;
    // The live Staging RPC stores/returns the pre-debit pool balance in the
    // balance_after field. The Edge adapter verifies the ledger row and
    // normalizes the API response to the actual post-debit balance.
    assert.equal(debit.rows[0].balance_after, 100);
    const runtimeAdmin = {
      from(table) {
        let id;
        return {
          select() { return this; },
          eq(_column, value) { id = value; return this; },
          async maybeSingle() {
            const result = await db.query('select delta,reason from public.ai_credit_transactions where id=$1', [id]);
            return { data: result.rows[0] ?? null, error: null };
          },
        };
      },
    };
    const normalizedBalance = await resolveAiCreditBalanceAfter(
      runtimeAdmin, { source: 'workspace' },
      { transaction_id: debitId, balance_after: debit.rows[0].balance_after }, 20,
    );
    assert.deepEqual(normalizedBalance, { ok: true, balance: 80 });
    const actualAfterDebit = await db.query(
      'select coalesce(sum(delta),0)::integer as balance from public.ai_credit_transactions where workspace_id=$1 and subject_user_id is null',
      [WORKSPACE],
    );
    assert.equal(actualAfterDebit.rows[0].balance, 80);

    const replay = await db.query(
      'select transaction_id,balance_after from public.consume_workspace_ai_credits($1,$2,$3,$4)',
      [WORKSPACE, 20, REQUEST_1, 'fixture_agent_generation_retry'],
    );
    assert.equal(replay.rows[0].transaction_id, debitId);
    assert.equal(replay.rows[0].balance_after, 100);
    const replayBalance = await resolveAiCreditBalanceAfter(
      runtimeAdmin, { source: 'workspace' },
      { transaction_id: debitId, balance_after: replay.rows[0].balance_after }, 20,
    );
    assert.deepEqual(replayBalance, { ok: true, balance: 80 });

    const changedAmount = await attempt(() => db.query(
      'select * from public.consume_workspace_ai_credits($1,$2,$3,$4)',
      [WORKSPACE, 21, REQUEST_1, 'changed_amount'],
    ));
    assert.equal(changedAmount.ok, false);
    assert.match(changedAmount.error, /idempotency_key_reused_with_different_amount/);

    // Client role cannot debit the workspace pool.
    await asUser(db, CLIENT);
    const clientDebit = await attempt(() => db.query(
      'select * from public.consume_workspace_ai_credits($1,$2,$3,$4)',
      [WORKSPACE, 1, REQUEST_3, 'client_must_not_spend'],
    ));
    assert.equal(clientDebit.ok, false);
    assert.match(clientDebit.error, /workspace_ai_permission_denied/);

    // Refunds are service-role only and replay exactly once.
    await asService(db);
    const refund1 = await db.query(
      'select transaction_id,balance_after from public.refund_workspace_ai_credits($1,$2)',
      [debitId, 'fixture_refund'],
    );
    const refund2 = await db.query(
      'select transaction_id,balance_after from public.refund_workspace_ai_credits($1,$2)',
      [debitId, 'fixture_refund_retry'],
    );
    assert.equal(refund1.rows[0].transaction_id, refund2.rows[0].transaction_id);
    assert.equal(refund1.rows[0].balance_after, 100);
    assert.equal(refund2.rows[0].balance_after, 100);

    // Create an orphan debit (request row does not yet contain debit link).
    await asUser(db, MEMBER);
    const orphanDebit = await db.query(
      'select transaction_id from public.consume_workspace_ai_credits($1,$2,$3,$4)',
      [WORKSPACE, 10, REQUEST_2, 'fixture_orphan_debit'],
    );
    const orphanDebitId = orphanDebit.rows[0].transaction_id;

    await asService(db);
    await db.query(
      `insert into public.ai_generation_requests(workspace_id,request_id,actor_id,prompt_hash,updated_at)
       values ($1,$2,$3,$4,now()-interval '10 minutes')`,
      [WORKSPACE, REQUEST_2, MEMBER, HASH],
    );
    const recovered = await db.query(
      'select recovered,outcome from public.recover_stale_ai_generation_request($1,$2)',
      [WORKSPACE, REQUEST_2],
    );
    assert.equal(recovered.rows[0].recovered, true);
    assert.equal(recovered.rows[0].outcome, 'stale_request_failed_and_refunded');

    const recoveredRow = await db.query(
      'select status,error_code,credit_transaction_id from public.ai_generation_requests where workspace_id=$1 and request_id=$2',
      [WORKSPACE, REQUEST_2],
    );
    assert.equal(recoveredRow.rows[0].status, 'failed');
    assert.equal(recoveredRow.rows[0].error_code, 'stale_request_recovered_refunded');
    assert.equal(recoveredRow.rows[0].credit_transaction_id, orphanDebitId);

    const repeatedRecovery = await db.query(
      'select recovered,outcome from public.recover_stale_ai_generation_request($1,$2)',
      [WORKSPACE, REQUEST_2],
    );
    assert.equal(repeatedRecovery.rows[0].recovered, false);
    assert.equal(repeatedRecovery.rows[0].outcome, 'request_not_pending');

    const refundCount = await db.query(
      'select count(*)::integer as count from public.ai_credit_transactions where reverses_transaction_id=$1',
      [orphanDebitId],
    );
    assert.equal(refundCount.rows[0].count, 1);

    // Stale request with no debit fails safely; fresh request remains pending.
    await db.query(
      `insert into public.ai_generation_requests(workspace_id,request_id,actor_id,prompt_hash,updated_at)
       values ($1,$2,$3,$4,now()-interval '10 minutes'),($1,$5,$3,$4,now())`,
      [WORKSPACE, REQUEST_3, MEMBER, HASH, REQUEST_4],
    );
    const noDebitRecovery = await db.query(
      'select recovered,outcome from public.recover_stale_ai_generation_request($1,$2)',
      [WORKSPACE, REQUEST_3],
    );
    assert.equal(noDebitRecovery.rows[0].recovered, true);
    assert.equal(noDebitRecovery.rows[0].outcome, 'stale_request_failed_no_debit');
    const freshRecovery = await db.query(
      'select recovered,outcome from public.recover_stale_ai_generation_request($1,$2)',
      [WORKSPACE, REQUEST_4],
    );
    assert.equal(freshRecovery.rows[0].recovered, false);
    assert.equal(freshRecovery.rows[0].outcome, 'request_not_stale');

    // Exact 64-character SHA-256 prompt hash constraint.
    const invalidHash = await attempt(() => db.query(
      'insert into public.ai_generation_requests(workspace_id,request_id,actor_id,prompt_hash) values ($1,$2,$3,$4)',
      [WORKSPACE, 'aaaaaaaa-0000-4000-8000-000000000005', MEMBER, 'too-short'],
    ));
    assert.equal(invalidHash.ok, false);
    assert.match(invalidHash.error, /ai_generation_requests_prompt_hash_check/);

    // Insufficient balance does not mint or write a debit.
    await asUser(db, MEMBER);
    const insufficient = await attempt(() => db.query(
      'select * from public.consume_workspace_ai_credits($1,$2,$3,$4)',
      [WORKSPACE, 1000, 'aaaaaaaa-0000-4000-8000-000000000006', 'insufficient'],
    ));
    assert.equal(insufficient.ok, false);
    assert.match(insufficient.error, /insufficient_ai_credits/);

    // Staging RLS: members can read workspace overrides, not user overrides or request records.
    const workspaceEntitlements = await db.query(
      'select count(*)::integer as count from public.workspace_entitlements where workspace_id=$1',
      [WORKSPACE],
    );
    const userEntitlements = await db.query(
      'select count(*)::integer as count from public.user_entitlements where user_id=$1',
      [MEMBER],
    );
    assert.equal(workspaceEntitlements.rows[0].count, 1);
    assert.equal(userEntitlements.rows[0].count, 0);
    const browserRequestRead = await attempt(() => db.query(
      'select count(*) from public.ai_generation_requests',
    ));
    assert.equal(browserRequestRead.ok, false);

    // workspace_client is excluded from the credit-ledger SELECT policy.
    await asUser(db, CLIENT);
    const clientLedger = await db.query(
      'select count(*)::integer as count from public.ai_credit_transactions',
    );
    assert.equal(clientLedger.rows[0].count, 0);

    // Platform admins can inspect user entitlement rows.
    await asUser(db, ADMIN);
    const adminEntitlements = await db.query(
      'select count(*)::integer as count from public.user_entitlements where user_id=$1',
      [MEMBER],
    );
    assert.equal(adminEntitlements.rows[0].count, 1);

    await asSuper(db);
    const ledgerBalance = await db.query(
      'select coalesce(sum(delta),0)::integer as balance from public.ai_credit_transactions where workspace_id=$1 and subject_user_id is null',
      [WORKSPACE],
    );
    assert.equal(ledgerBalance.rows[0].balance, 100);
  } finally {
    await db.close();
  }
});


test('Staging AI task, media inspection and private Storage RLS policies are enforced', async () => {
  const db = new PGlite();
  const mediaValidated = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const mediaPending = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const taskMember = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const taskOwner = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const taskNew = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  const otherWorkspace = '99999999-9999-4999-8999-999999999999';
  const validKey = `${WORKSPACE}/${mediaValidated}/generated-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png`;
  const pendingKey = `${WORKSPACE}/${mediaPending}/generated-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.png`;

  try {
    await db.exec(readFileSync(new URL('../fixtures/staging-ai-runtime.sql', import.meta.url), 'utf8'));
    await db.exec(`
      insert into auth.users(id,email) values
        ('${OWNER}','owner@example.test'), ('${MEMBER}','member@example.test'),
        ('${CLIENT}','client@example.test'), ('${ADMIN}','admin@example.test');
      insert into public.profiles(id,role) values
        ('${OWNER}','user'), ('${MEMBER}','user'), ('${CLIENT}','user'), ('${ADMIN}','admin');
      insert into public.workspaces(id,name,owner_id,plan) values
        ('${WORKSPACE}','Fixture workspace','${OWNER}','free'),
        ('${otherWorkspace}','Other workspace','${ADMIN}','free');
      insert into public.workspace_members(workspace_id,user_id,role) values
        ('${WORKSPACE}','${OWNER}','workspace_owner'),
        ('${WORKSPACE}','${MEMBER}','workspace_member'),
        ('${WORKSPACE}','${CLIENT}','workspace_client');
      insert into public.media_assets(id,workspace_id,kind,storage_key,prompt) values
        ('${mediaValidated}','${WORKSPACE}','image','${validKey}','validated asset'),
        ('${mediaPending}','${WORKSPACE}','image','${pendingKey}','pending asset');
      insert into public.media_asset_inspections(
        media_id,workspace_id,expected_content_type,expected_size_bytes,validation_status,
        detected_content_type,actual_size_bytes,validated_at
      ) values
        ('${mediaValidated}','${WORKSPACE}','image/png',100,'validated','image/png',100,now()),
        ('${mediaPending}','${WORKSPACE}','image/png',100,'pending',null,null,null);
      insert into public.ai_tasks(id,workspace_id,instruction,actor_id,status,plan) values
        ('${taskMember}','${WORKSPACE}','member task','${MEMBER}','planning','{}'::jsonb),
        ('${taskOwner}','${WORKSPACE}','owner task','${OWNER}','planning','{}'::jsonb);
      insert into storage.objects(bucket_id,name,owner_id) values
        ('workspace-media','${validKey}','${MEMBER}'),
        ('workspace-media','${pendingKey}','${MEMBER}');
    `);

    // Authenticated workspace members can read task/media metadata, but not
    // private inspection rows. Storage reads require validated inspection state.
    await asUser(db, MEMBER);
    const visibleAssets = await db.query('select id from public.media_assets where workspace_id=$1', [WORKSPACE]);
    assert.equal(visibleAssets.rows.length, 2);
    const visibleTasks = await db.query('select id from public.ai_tasks where workspace_id=$1', [WORKSPACE]);
    assert.equal(visibleTasks.rows.length, 2);
    const privateInspections = await attempt(() => db.query('select * from public.media_asset_inspections'));
    assert.equal(privateInspections.ok, false);

    const visibleObjects = await db.query(
      'select name from storage.objects where bucket_id=$1 order by name',
      ['workspace-media'],
    );
    assert.deepEqual(visibleObjects.rows.map(row => row.name), [validKey]);

    // Task updates are actor-owned; member cannot spoof another actor on insert.
    await db.query('update public.ai_tasks set status=$1 where id=$2', ['completed', taskMember]);
    const ownTask = await db.query('select status from public.ai_tasks where id=$1', [taskMember]);
    assert.equal(ownTask.rows[0].status, 'completed');
    await db.query('update public.ai_tasks set status=$1 where id=$2', ['failed', taskOwner]);
    const otherTask = await db.query('select status from public.ai_tasks where id=$1', [taskOwner]);
    assert.equal(otherTask.rows[0].status, 'planning');

    const spoofTask = await attempt(() => db.query(
      'insert into public.ai_tasks(id,workspace_id,instruction,actor_id) values ($1,$2,$3,$4)',
      [taskNew, WORKSPACE, 'spoofed task', OWNER],
    ));
    assert.equal(spoofTask.ok, false);

    await db.query(
      'insert into public.ai_tasks(id,workspace_id,instruction,actor_id) values ($1,$2,$3,$4)',
      [taskNew, WORKSPACE, 'member-created task', MEMBER],
    );

    // Storage insert policy enforces bucket, exactly two UUID folders,
    // filename bounds, workspace membership and non-client role.
    const validUploadKey = `${WORKSPACE}/${taskNew}/generated-cccccccc-cccc-4ccc-8ccc-cccccccccccc.png`;
    await db.query(
      'insert into storage.objects(bucket_id,name,owner_id) values ($1,$2,$3)',
      ['workspace-media', validUploadKey, MEMBER],
    );
    const shortName = await attempt(() => db.query(
      'insert into storage.objects(bucket_id,name,owner_id) values ($1,$2,$3)',
      ['workspace-media', `${WORKSPACE}/${taskNew}/x.png`, MEMBER],
    ));
    assert.equal(shortName.ok, false);
    const extraFolder = await attempt(() => db.query(
      'insert into storage.objects(bucket_id,name,owner_id) values ($1,$2,$3)',
      ['workspace-media', `${WORKSPACE}/${taskNew}/nested/file-name-is-long-enough.png`, MEMBER],
    ));
    assert.equal(extraFolder.ok, false);
    const otherWorkspaceUpload = await attempt(() => db.query(
      'insert into storage.objects(bucket_id,name,owner_id) values ($1,$2,$3)',
      ['workspace-media', `${otherWorkspace}/${taskNew}/generated-dddddddd-dddd-4ddd-8ddd-dddddddddddd.png`, MEMBER],
    ));
    assert.equal(otherWorkspaceUpload.ok, false);

    // Media assets can be created only within the member's workspace.
    const memberMedia = '77777777-7777-4777-8777-777777777777';
    await db.query(
      'insert into public.media_assets(id,workspace_id,kind,storage_key,prompt) values ($1,$2,$3,$4,$5)',
      [memberMedia, WORKSPACE, 'image', `${WORKSPACE}/${memberMedia}/generated-eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee.png`, 'member asset'],
    );
    const otherMedia = await attempt(() => db.query(
      'insert into public.media_assets(id,workspace_id,kind,storage_key,prompt) values ($1,$2,$3,$4,$5)',
      ['88888888-8888-4888-8888-888888888888', otherWorkspace, 'image',
        `${otherWorkspace}/88888888-8888-4888-8888-888888888888/generated-ffffffff-ffff-4fff-8fff-ffffffffffff.png`, 'cross-workspace'],
    ));
    assert.equal(otherMedia.ok, false);

    // Workspace clients cannot see or create tasks, media assets or Storage objects.
    await asUser(db, CLIENT);
    assert.equal((await db.query('select id from public.ai_tasks')).rows.length, 0);
    assert.equal((await db.query('select id from public.media_assets')).rows.length, 0);
    assert.equal((await db.query('select id from storage.objects')).rows.length, 0);
    const clientTask = await attempt(() => db.query(
      'insert into public.ai_tasks(workspace_id,instruction,actor_id) values ($1,$2,$3)',
      [WORKSPACE, 'client task', CLIENT],
    ));
    assert.equal(clientTask.ok, false);
    const clientMedia = await attempt(() => db.query(
      'insert into public.media_assets(workspace_id,kind,prompt) values ($1,$2,$3)',
      [WORKSPACE, 'image', 'client asset'],
    ));
    assert.equal(clientMedia.ok, false);
    const clientUpload = await attempt(() => db.query(
      'insert into storage.objects(bucket_id,name,owner_id) values ($1,$2,$3)',
      ['workspace-media', `${WORKSPACE}/${taskNew}/generated-gggggggg-gggg-4ggg-8ggg-gggggggggggg.png`, CLIENT],
    ));
    assert.equal(clientUpload.ok, false);

    await asSuper(db);
    const bucket = await db.query(
      'select public,file_size_limit,allowed_mime_types from storage.buckets where id=$1',
      ['workspace-media'],
    );
    assert.equal(bucket.rows[0].public, false);
    assert.equal(bucket.rows[0].file_size_limit, 52428800);
    assert.ok(bucket.rows[0].allowed_mime_types.includes('image/png'));
    assert.ok(bucket.rows[0].allowed_mime_types.includes('video/mp4'));
  } finally {
    await db.close();
  }
});


test('Staging Storage UPDATE policy permits replacement of validated media until the policy is removed', async () => {
  const db = new PGlite();
  const mediaId = 'abababab-abab-4bab-8bab-abababababab';
  const objectName = `${WORKSPACE}/${mediaId}/upload-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa`;
  try {
    await db.exec(readFileSync(new URL('../fixtures/staging-ai-runtime.sql', import.meta.url), 'utf8'));
    await db.exec(`
      insert into auth.users(id,email) values ('${MEMBER}','member@example.test');
      insert into public.profiles(id,role) values ('${MEMBER}','user');
      insert into public.workspaces(id,name,owner_id,plan) values
        ('${WORKSPACE}','Fixture workspace','${MEMBER}','free');
      insert into public.workspace_members(workspace_id,user_id,role) values
        ('${WORKSPACE}','${MEMBER}','workspace_member');
      insert into public.media_assets(id,workspace_id,kind,storage_key,prompt) values
        ('${mediaId}','${WORKSPACE}','image','${objectName}','validated media');
      insert into public.media_asset_inspections(
        media_id,workspace_id,expected_content_type,expected_size_bytes,validation_status,
        detected_content_type,actual_size_bytes,validated_at
      ) values (
        '${mediaId}','${WORKSPACE}','image/png',128,'validated','image/png',128,now()
      );
      insert into storage.objects(bucket_id,name,owner_id) values
        ('workspace-media','${objectName}','${MEMBER}');
    `);

    await asUser(db, MEMBER);
    // Verify the fixture's identity and membership predicates independently
    // before exercising the Storage UPDATE policy (PGlite RLS diagnostics are terse).
    const identityCheck = await db.query(
      'select auth.uid() as actor, private.is_workspace_member($1::uuid) as is_member, private.is_workspace_client($1::uuid) as is_client',
      [WORKSPACE],
    );
    assert.equal(identityCheck.rows[0].actor, MEMBER);
    assert.equal(identityCheck.rows[0].is_member, true);
    assert.equal(identityCheck.rows[0].is_client, false);

    // The observed live UPDATE policy checks workspace membership but does not
    // require the media inspection to remain pending. A metadata UPDATE is a
    // policy-level proof; PGlite does not emulate the Storage HTTP byte upload.
    const currentPolicyUpdate = await db.query(
      'update storage.objects set metadata=$1 where name=$2 returning id',
      [{ replaced: true }, objectName],
    );
    assert.equal(currentPolicyUpdate.rows.length, 1);

    // Proposed least-privilege remediation: authenticated clients only need
    // INSERT for createSignedUploadUrl(upsert:false); they do not need UPDATE.
    await asSuper(db);
    await db.exec('drop policy workspace_media_update on storage.objects');
    await asUser(db, MEMBER);
    const afterPolicyRemoval = await db.query(
      'update storage.objects set metadata=$1 where name=$2 returning id',
      [{ replaced: false }, objectName],
    );
    assert.equal(afterPolicyRemoval.rows.length, 0);

    // Confirm the least-privilege change removes only UPDATE. The INSERT
    // and validated-object SELECT policies remain present; the separate
    // Storage RLS test exercises actual INSERT and validated-only SELECT.
    await asSuper(db);
    const remainingPolicies = await db.query(
      `select policyname, cmd from pg_policies
       where schemaname='storage' and tablename='objects'
         and policyname in ('workspace_media_insert','workspace_media_select','workspace_media_update')
       order by policyname`
    );
    assert.deepEqual(remainingPolicies.rows, [
      { policyname: 'workspace_media_insert', cmd: 'INSERT' },
      { policyname: 'workspace_media_select', cmd: 'SELECT' },
    ]);
  } finally {
    await db.close();
  }
});
