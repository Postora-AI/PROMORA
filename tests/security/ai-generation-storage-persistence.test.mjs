import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const image = await readFile(new URL("../../supabase/functions/ai-image-generate/index.ts", import.meta.url), "utf8");
const video = await readFile(new URL("../../supabase/functions/ai-video-generate/index.ts", import.meta.url), "utf8");
const studios = await readFile(new URL("../../src/pages/Studios.tsx", import.meta.url), "utf8");

for (const [kind, source] of [["image", image], ["video", video]]) {
  test(`${kind} generation persists validated output in private workspace storage`, () => {
    assert.match(source, /storage\.from\("workspace-media"\)\.upload\(/);
    assert.match(source, /from\("media_assets"\)\.insert\(/);
    assert.match(source, /from\("media_asset_inspections"\)\.insert\(/);
    assert.match(source, /validation_status:\s*"validated"/);
    assert.match(source, /createSignedUrl\(storageKey,\s*3600\)/);
    assert.match(source, /media_id:\s*mediaId/);
    assert.match(source, /storage_key:\s*storageKey/);
    assert.match(source, /persistence:\s*"supabase_storage"/);
    if (kind === "video") assert.match(source, /response_format:\s*\{[^}]*delivery:\s*"inline"/);
  });

  test(`${kind} persistence failure removes partial objects and refunds credits`, () => {
    assert.match(source, /storage\.from\("workspace-media"\)\.remove\(\[uploadedStorageKey\]\)/);
    assert.match(source, /from\("media_asset_inspections"\)\.delete\(/);
    assert.match(source, /from\("media_assets"\)\.delete\(/);
    assert.match(source, /rpc\("refund_workspace_ai_credits"/);
    assert.doesNotMatch(source, /persistence:\s*"temporary_response_only"/);
  });
}

test("Studios consumes the server-persisted media result without uploading a duplicate", () => {
  assert.doesNotMatch(studios, /persistGeneratedMedia/);
  assert.match(studios, /data\?\.media_id/);
  assert.match(studios, /data\?\.signed_url/);
  assert.match(studios, /data\?\.persistence !== 'supabase_storage'/);
});

const unlimitedRefundMigration = await readFile(new URL("../../supabase/migrations/20261208000100_unlimited_credit_generation_refund_noop.sql", import.meta.url), "utf8");

test("unlimited-credit generation failures use a no-op refund instead of a false refund error", () => {
  assert.match(unlimitedRefundMigration, /debit_delta\s*=\s*0[\s\S]*?debit_reason\s+like\s+'unlimited_usage:%'/i);
  assert.match(unlimitedRefundMigration, /return\s+query\s+select\s+p_debit_transaction_id\s*,\s*debit_balance/i);
  assert.match(unlimitedRefundMigration, /if\s+debit_delta\s*>=\s*0\s+then[\s\S]*?refundable_debit_not_found/i);
});
