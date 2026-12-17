// Disposable PGlite contract check for the hosted Staging AI schema lineage.
// This fixture is sanitized and partial; it is not represented as a full Staging clone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

test('Staging AI contract fixture preserves observed table and RPC differences', async () => {
  const db = new PGlite();
  try {
    const fixture = readFileSync(new URL('../fixtures/staging-ai-schema-contract.sql', import.meta.url), 'utf8');
    await db.exec(fixture);

    const ledger = await db.query(`
      select column_name from information_schema.columns
      where table_schema='public' and table_name='ai_credit_transactions'
      order by ordinal_position
    `);
    const ledgerColumns = ledger.rows.map(row => row.column_name);
    assert.ok(ledgerColumns.includes('request_id'));
    assert.ok(ledgerColumns.includes('subject_user_id'));
    assert.ok(ledgerColumns.includes('usage_amount'));
    assert.ok(ledgerColumns.includes('reverses_transaction_id'));
    assert.equal(ledgerColumns.includes('kind'), false);
    assert.equal(ledgerColumns.includes('idempotency_key'), false);

    const entitlementTables = await db.query(`
      select to_regclass('public.feature_entitlements') as legacy_table,
             to_regclass('public.workspace_entitlements') as staging_table
    `);
    assert.equal(entitlementTables.rows[0].legacy_table, null);
    assert.equal(entitlementTables.rows[0].staging_table, 'workspace_entitlements');

    const requestColumns = await db.query(`
      select column_name from information_schema.columns
      where table_schema='public' and table_name='ai_generation_requests'
    `);
    const requestColumnNames = requestColumns.rows.map(row => row.column_name);
    for (const column of ['workspace_id','request_id','actor_id','prompt_hash','status','result','credit_transaction_id','error_code','updated_at']) {
      assert.ok(requestColumnNames.includes(column), `missing ai_generation_requests.${column}`);
    }

    const functions = await db.query(`
      select p.proname, pg_get_function_result(p.oid) as result
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public'
        and p.proname in ('consume_workspace_ai_credits','refund_workspace_ai_credits','recover_stale_ai_generation_request')
    `);
    const byName = Object.fromEntries(functions.rows.map(row => [row.proname, row.result]));
    assert.equal(byName.consume_workspace_ai_credits, 'TABLE(transaction_id uuid, balance_after integer)');
    assert.equal(byName.refund_workspace_ai_credits, 'TABLE(transaction_id uuid, balance_after integer)');
    assert.equal(byName.recover_stale_ai_generation_request, 'TABLE(recovered boolean, outcome text)');

    const bulk = await db.query(`select to_regprocedure('public.recover_stale_ai_generation_requests(uuid)') as signature`);
    assert.equal(bulk.rows[0].signature, null);
  } finally {
    await db.close();
  }
});


test('Staging stale recovery keyset pagination visits every pending row as earlier rows change state', async () => {
  const { recoverStaleAiGenerationRequests } = await import('../../supabase/functions/_shared/workspace-feature-entitlement.mjs');
  const pending = Array.from({ length: 205 }, (_, index) => ({
    request_id: String(index + 1).padStart(3, '0'),
    status: 'pending',
    updated_at: '2026-12-17T00:00:00.000Z',
  }));
  const recoveredIds = [];
  const admin = {
    rpc: async (name, args) => {
      if (name === 'recover_stale_ai_generation_requests') {
        return { data: null, error: { code: 'PGRST202', message: 'bulk RPC missing' } };
      }
      assert.equal(name, 'recover_stale_ai_generation_request');
      const row = pending.find(item => item.request_id === args.p_request_id);
      if (row?.status === 'pending') {
        row.status = 'failed';
        recoveredIds.push(row.request_id);
      }
      return { data: [{ recovered: true, outcome: 'refunded' }], error: null };
    },
    from: (table) => {
      assert.equal(table, 'ai_generation_requests');
      const filters = {};
      return {
        select() { return this; },
        eq(column, value) { filters[column] = value; return this; },
        lt(column, value) { filters[column] = value; return this; },
        gt(column, value) { filters.after = value; return this; },
        order(column, options) { filters.order = [column, options]; return this; },
        range(start, end) { filters.range = [start, end]; return this; },
        then(resolve, reject) {
          const rows = pending
            .filter(row => row.status === filters.status && row.request_id > (filters.after ?? ''))
            .sort((a, b) => a.request_id.localeCompare(b.request_id))
            .slice(filters.range[0], filters.range[1] + 1)
            .map(row => ({ request_id: row.request_id }));
          return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
        },
      };
    },
  };

  const result = await recoverStaleAiGenerationRequests(admin, 'workspace-test', {
    now: () => new Date('2026-12-17T00:10:00.000Z'),
  });

  assert.deepEqual(result, { ok: true, recoveredCount: 205 });
  assert.equal(recoveredIds.length, 205);
  assert.equal(new Set(recoveredIds).size, 205);
  assert.equal(pending.filter(row => row.status === 'pending').length, 0);
});


test('foundation-only migration aborts before DDL on the Hosted Staging schema lineage', async () => {
  const db = new PGlite();
  try {
    const fixture = readFileSync(new URL('../fixtures/staging-ai-schema-contract.sql', import.meta.url), 'utf8');
    await db.exec(fixture);
    const migration = readFileSync(
      new URL('../../supabase/migrations/20261213190000_ai_backend_foundation_compatibility.sql', import.meta.url),
      'utf8',
    );

    await assert.rejects(
      db.exec(migration),
      /foundation-only and is incompatible with Hosted Staging/,
    );
    await db.exec('rollback').catch(() => {});

    const safety = await db.query(`
      select to_regclass('public.ai_credit_transactions_one_refund_per_debit') as refund_index,
             exists (
               select 1 from information_schema.columns
               where table_schema='public' and table_name='ai_credit_transactions'
                 and column_name='kind'
             ) as has_legacy_kind
    `);
    assert.equal(safety.rows[0].refund_index, null);
    assert.equal(safety.rows[0].has_legacy_kind, false);
  } finally {
    await db.close();
  }
});
