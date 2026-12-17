import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const imageEdit = readFileSync(new URL('../../supabase/functions/ai-image-edit/index.ts', import.meta.url), 'utf8');
const stt = readFileSync(new URL('../../supabase/functions/ai-stt-transcribe/index.ts', import.meta.url), 'utf8');
const render = readFileSync(new URL('../../supabase/functions/ai-render/index.ts', import.meta.url), 'utf8');
const env = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8');

test('legacy image editing remains disabled by default', () => {
  assert.match(env, /^PROMORA_LEGACY_AI_IMAGE_EDIT_ENABLED=false$/m);
  assert.match(imageEdit, /PROMORA_LEGACY_AI_IMAGE_EDIT_ENABLED.*!==\\s*'true'/);
});

test('image edit records a successful debit before job linkage and refunds an unlinked debit', () => {
  const debit = imageEdit.indexOf('debitCommittedThisAttempt = creditCost');
  const link = imageEdit.indexOf('job = await core.updateJob(service, job.id, { credits_charged: creditCost');
  const directRefund = imageEdit.indexOf('await core.refundCredits(');
  assert.ok(debit >= 0 && link > debit, 'debit must be tracked before job-row linkage');
  assert.ok(directRefund >= 0, 'unlinked debit must have a direct idempotent refund path');
  assert.match(imageEdit, /failed\\.credits_charged !== debitCommittedThisAttempt/);
  assert.match(imageEdit, /retrying unlinked debit refund/);
});

test('legacy STT remains disabled by default and checks workspace AI role', () => {
  assert.match(env, /^PROMORA_LEGACY_AI_STT_ENABLED=false$/m);
  assert.match(stt, /PROMORA_LEGACY_AI_STT_ENABLED.*!==\\s*'true'/);
  assert.match(stt, /canUseWorkspaceAi\\(membership\\.role\\)/);
});

test('legacy STT tracks committed credits before job linkage and never hides refund failure', () => {
  const debit = stt.indexOf('debitCommittedThisAttempt = cost');
  const link = stt.indexOf('job = await core.updateJob(service, job.id, { credits_charged: cost');
  const directRefund = stt.indexOf('await core.refundCredits(');
  assert.ok(debit >= 0 && link > debit, 'STT must track a committed debit before job-row linkage');
  assert.ok(directRefund >= 0, 'STT must directly refund a debit when job linkage fails');
  assert.match(stt, /credit_refund_pending/);
  assert.equal(stt.includes("refundJobOnce(service, failed, 'speech-to-text failed').catch(() => undefined)"), false);
  assert.match(stt, /retrying unlinked debit refund/);
});

test('legacy STT kill switch runs before upload parsing or provider work', () => {
  const gate = stt.indexOf("PROMORA_LEGACY_AI_STT_ENABLED') !== 'true'");
  assert.ok(gate >= 0);
  assert.ok(gate < stt.indexOf('req.formData()'), 'disabled STT must reject before parsing media');
  const providerConfigCall = stt.indexOf('providerConfig()', gate);
  assert.ok(providerConfigCall > gate, 'disabled STT must reject before provider configuration');
  assert.ok(gate < stt.indexOf("fetch(`${cfg.base}/audio/transcriptions"), 'disabled STT must reject before provider request');
});

test('legacy Server Render remains disabled until Staging storage and ledger compatibility are implemented', () => {
  assert.match(env, /^PROMORA_LEGACY_AI_RENDER_ENABLED=false$/m);
  const gate = render.indexOf("PROMORA_LEGACY_AI_RENDER_ENABLED') !== 'true'");
  assert.ok(gate >= 0, 'render must have an explicit opt-in kill switch');
  assert.ok(gate < render.indexOf('req.json()'), 'disabled render must reject before reading the request body');
  assert.ok(gate < render.indexOf('core.serviceClient()'), 'disabled render must reject before privileged database access');
  assert.match(render, /core\\.downloadAssetBytes\\(service, workspaceId, storageKey\\)/);
  assert.match(render, /core\\.storeAsset\\(service,/);
});

test('Server Render enforces workspace AI roles on the server, not only in the UI', () => {
  assert.match(render, /from '\.\\.\\/_shared\\/workspace-role\\.mjs'/);
  assert.match(render, /\.from\('workspace_members'\)[\\s\\S]*?\.select\('role'\)/);
  assert.match(render, /canUseWorkspaceAi\\(membership\\.role\\)/);
  assert.match(render, /workspace_ai_permission_denied/);
});
