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
