import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../../supabase/migrations/20261208020000_admin_credit_feature_overrides.sql', import.meta.url), 'utf8');
const page = readFileSync(new URL('../../src/pages/AdminEntitlements.tsx', import.meta.url), 'utf8');
const textEndpoint = readFileSync(new URL('../../supabase/functions/ai-generate/index.ts', import.meta.url), 'utf8');
const imageEndpoint = readFileSync(new URL('../../supabase/functions/ai-image-generate/index.ts', import.meta.url), 'utf8');
const videoEndpoint = readFileSync(new URL('../../supabase/functions/ai-video-generate/index.ts', import.meta.url), 'utf8');
const publishingEndpoint = readFileSync(new URL('../../supabase/functions/publishing-worker/index.ts', import.meta.url), 'utf8');
const userEntitlementsMigration = readFileSync(new URL('../../supabase/migrations/20261208024000_user_entitlements_admin_lookup.sql', import.meta.url), 'utf8');
const userCreditMigration = readFileSync(new URL('../../supabase/migrations/20261208025000_user_unlimited_credit_consumption.sql', import.meta.url), 'utf8');
const individualCreditMigration = readFileSync(new URL('../../supabase/migrations/20261208027000_individual_user_credit_ledger.sql', import.meta.url), 'utf8');
const userCreditSummaryMigration = readFileSync(new URL('../../supabase/migrations/20261208028000_admin_user_credit_summary.sql', import.meta.url), 'utf8');
const workspaceSummaryMigration = readFileSync(new URL('../../supabase/migrations/20261208030000_isolate_workspace_credit_summary.sql', import.meta.url), 'utf8');
const userCreditRlsMigration = readFileSync(new URL('../../supabase/migrations/20261208031000_private_user_credit_ledger_rows.sql', import.meta.url), 'utf8');
const creditLockMigration = readFileSync(new URL('../../supabase/migrations/20261208032000_serialize_user_credit_adjustments.sql', import.meta.url), 'utf8');
const mediaInspectionDenyMigration = readFileSync(new URL('../../supabase/migrations/20261208033000_deny_client_media_inspection_access.sql', import.meta.url), 'utf8');

test('workspace entitlement overrides are RLS protected and cannot be written by clients', () => {
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /workspace_entitlements_member_read/);
  assert.match(migration, /admin_set_workspace_entitlements/);
  assert.match(migration, /private\.is_platform_admin\(\)/);
  assert.match(migration, /revoke all on function public\.admin_set_workspace_entitlements[\s\S]*from public,anon,authenticated/i);
});

test('admin credit adjustments are audited in the append-only credit ledger', () => {
  assert.match(migration, /admin_adjust_workspace_credits/);
  assert.match(migration, /insert into public\.ai_credit_transactions/);
  assert.match(migration, /credit_balance_cannot_be_negative/);
  assert.match(migration, /pg_advisory_xact_lock/);
});

test('unlimited mode preserves idempotency and records usage without reducing balance', () => {
  assert.match(migration, /usage_amount integer/);
  assert.match(migration, /charged_delta := case when unlimited then 0 else -p_amount end/);
  assert.match(migration, /idempotency_key_reused_with_different_amount/);
});

test('feature overrides accept boolean grants and denials only', () => {
  assert.match(migration, /jsonb_typeof\(p_feature_overrides\) <> 'object'/);
  assert.match(migration, /jsonb_typeof\(e.value\) <> 'boolean'/);
  assert.match(migration, /workspace_feature_enabled/);
});

test('AI text, image, and video endpoints enforce explicit admin feature blocks before spending credits', () => {
  assert.match(textEndpoint, /userFeature === false/);
  assert.match(imageEndpoint, /userFeature === false/);
  assert.match(videoEndpoint, /userFeature === false/);
  for (const source of [textEndpoint, imageEndpoint, videoEndpoint]) {
    assert.match(source, /feature_entitlement_check_failed/);
    assert.match(source, /feature_not_enabled/);
  }
});

test('admin UI calls protected RPCs and does not mutate entitlement tables directly', () => {
  assert.match(page, /admin_get_workspace_entitlement_summary/);
  assert.match(page, /admin_adjust_workspace_credits/);
  assert.match(page, /admin_set_workspace_entitlements/);
  assert.doesNotMatch(page, /from\(['"]workspace_entitlements['"]\)\.(insert|update|upsert)/);
});

test('individual user entitlement lookup and assignment are admin protected', () => {
  assert.match(userEntitlementsMigration, /private\.admin_find_user_by_email/);
  assert.match(userEntitlementsMigration, /private\.admin_set_user_entitlements/);
  assert.match(userEntitlementsMigration, /platform_admin_required/);
  assert.match(userEntitlementsMigration, /user_entitlements/);
});

test('AI generation and social publishing enforce feature blocks', () => {
  assert.match(textEndpoint, /feature_not_enabled/);
  assert.match(imageEndpoint, /feature_not_enabled/);
  assert.match(videoEndpoint, /feature_not_enabled/);
  assert.match(publishingEndpoint, /social_publishing === false/);
  assert.match(publishingEndpoint, /feature_entitlement_check_failed/);
});

test('user unlimited credits are enforced by the atomic credit-consumption RPC', () => {
  assert.match(userCreditMigration, /public\.user_entitlements/);
  assert.match(userCreditMigration, /ue\.unlimited_credits/);
  assert.match(userCreditMigration, /charged_delta := case when unlimited then 0 else -p_amount end/);
});

test('admin UI supports email lookup and individual user controls', () => {
  assert.match(page, /admin_find_user_by_email/);
  assert.match(page, /admin_set_user_entitlements/);
  assert.match(page, /Save user overrides/);
});

test('individual user credits are isolated, adjustable by admins, and refundable to the same user ledger', () => {
  assert.match(individualCreditMigration, /subject_user_id/);
  assert.match(individualCreditMigration, /admin_adjust_user_credits/);
  assert.match(individualCreditMigration, /user_credit_balance_cannot_be_negative/);
  assert.match(individualCreditMigration, /subject_user_id is not distinct from debit_user/);
  assert.match(userCreditSummaryMigration, /private\.is_platform_admin\(\)/);
  assert.match(userCreditSummaryMigration, /admin_get_user_credit_balance/);
});

test('admin panel exposes individual credit adjustments', () => {
  assert.match(page, /admin_adjust_user_credits/);
  assert.match(page, /admin_get_user_credit_balance/);
  assert.match(page, /Apply user credits/);
});

test('workspace credit summaries exclude individual-user ledger entries', () => {
  assert.match(workspaceSummaryMigration, /subject_user_id is null/);
});

test('individual user credit ledger rows are not visible to other workspace members', () => {
  assert.match(userCreditRlsMigration, /subject_user_id = \(select auth\.uid\(\)\)/);
  assert.match(userCreditRlsMigration, /private\.is_platform_admin\(\)/);
});

test('individual credit adjustments serialize on the same workspace lock as AI debits', () => {
  assert.match(creditLockMigration, /hashtextextended\(p_workspace_id::text, 0\)/);
  assert.doesNotMatch(creditLockMigration, /p_workspace_id::text \|\| ':' \|\| p_user_id::text/);
  assert.match(creditLockMigration, /pg_advisory_xact_lock/);
});

test('backend-only media inspection records explicitly deny browser roles', () => {
  assert.match(mediaInspectionDenyMigration, /for all[\\s\\S]*to anon, authenticated[\\s\\S]*using \\(false\\)[\\s\\S]*with check \\(false\\)/i);
});
