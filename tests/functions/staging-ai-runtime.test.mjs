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
