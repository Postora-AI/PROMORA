import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canUseWorkspaceAi, normalizeWorkspaceMembershipRole } from '../../supabase/functions/_shared/workspace-role.mjs';

const imageEdit = readFileSync(new URL('../../supabase/functions/ai-image-edit/index.ts', import.meta.url), 'utf8');
const stt = readFileSync(new URL('../../supabase/functions/ai-stt-transcribe/index.ts', import.meta.url), 'utf8');
const render = readFileSync(new URL('../../supabase/functions/ai-render/index.ts', import.meta.url), 'utf8');
const mediaEngine = readFileSync(new URL('../../src/lib/mediaEngine.ts', import.meta.url), 'utf8');
const videoEditor = readFileSync(new URL('../../src/pages/VideoEditor.tsx', import.meta.url), 'utf8');
const env = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8');

test('legacy image editing remains disabled by default', () => {
  assert.ok(env.includes('PROMORA_LEGACY_AI_IMAGE_EDIT_ENABLED=false'));
  assert.ok(imageEdit.includes("PROMORA_LEGACY_AI_IMAGE_EDIT_ENABLED') !== 'true'"));
});

test('image edit records a successful debit before job linkage and refunds an unlinked debit', () => {
  const debit = imageEdit.indexOf('debitCommittedThisAttempt = creditCost');
  const link = imageEdit.indexOf('job = await core.updateJob(service, job.id, { credits_charged: creditCost');
  const directRefund = imageEdit.indexOf('await core.refundCredits(');
  assert.ok(debit >= 0 && link > debit, 'debit must be tracked before job-row linkage');
  assert.ok(directRefund >= 0, 'unlinked debit must have a direct idempotent refund path');
  assert.ok(imageEdit.includes('failed.credits_charged !== debitCommittedThisAttempt'));
  assert.ok(imageEdit.includes('retrying unlinked debit refund'));
});

test('legacy STT remains disabled by default and checks workspace AI role', () => {
  assert.ok(env.includes('PROMORA_LEGACY_AI_STT_ENABLED=false'));
  assert.ok(stt.includes("PROMORA_LEGACY_AI_STT_ENABLED') !== 'true'"));
  assert.ok(stt.includes('canUseWorkspaceAi(membership.role)'));
});

test('legacy STT tracks committed credits before job linkage and never hides refund failure', () => {
  const debit = stt.indexOf('debitCommittedThisAttempt = cost');
  const link = stt.indexOf('job = await core.updateJob(service, job.id, { credits_charged: cost');
  const directRefund = stt.indexOf('await core.refundCredits(');
  assert.ok(debit >= 0 && link > debit, 'STT must track a committed debit before job-row linkage');
  assert.ok(directRefund >= 0, 'STT must directly refund a debit when job linkage fails');
  assert.ok(stt.includes('credit_refund_pending'));
  assert.equal(stt.includes("refundJobOnce(service, failed, 'speech-to-text failed').catch(() => undefined)"), false);
  assert.ok(stt.includes('retrying unlinked debit refund'));
});

test('legacy STT kill switch runs before upload parsing or provider work', () => {
  const gate = stt.indexOf("PROMORA_LEGACY_AI_STT_ENABLED') !== 'true'");
  assert.ok(gate >= 0);
  assert.ok(gate < stt.indexOf('req.formData()'), 'disabled STT must reject before parsing media');
  const providerConfigCall = stt.indexOf('providerConfig()', gate);
  assert.ok(providerConfigCall > gate, 'disabled STT must reject before provider configuration');
  assert.ok(gate < stt.indexOf('fetch(`${cfg.base}/audio/transcriptions'), 'disabled STT must reject before provider request');
});

test('legacy Server Render remains disabled until Staging storage and ledger compatibility are implemented', () => {
  assert.ok(env.includes('PROMORA_LEGACY_AI_RENDER_ENABLED=false'));
  const gate = render.indexOf("PROMORA_LEGACY_AI_RENDER_ENABLED') !== 'true'");
  assert.ok(gate >= 0, 'render must have an explicit opt-in kill switch');
  assert.ok(gate < render.indexOf('req.json()'), 'disabled render must reject before reading the request body');
  assert.ok(gate < render.indexOf('core.serviceClient()'), 'disabled render must reject before privileged database access');
  assert.ok(render.includes('core.downloadAssetBytes(service, workspaceId, storageKey)'));
  assert.ok(render.includes('core.storeAsset(service,'));
});

test('Server Render enforces workspace AI roles on the server, not only in the UI', () => {
  assert.ok(render.includes("from '../_shared/workspace-role.mjs'"));
  assert.ok(render.includes(".from('workspace_members')"));
  assert.ok(render.includes(".select('role')"));
  assert.ok(render.includes('canUseWorkspaceAi(membership.role)'));
  assert.ok(render.includes('workspace_ai_permission_denied'));

  const membershipLookup = render.indexOf(".from('workspace_members')");
  const roleDecision = render.indexOf('canUseWorkspaceAi(membership.role)');
  const privilegedClient = render.indexOf('core.serviceClient()');
  assert.ok(membershipLookup >= 0 && roleDecision > membershipLookup,
    'workspace role must be loaded before the authorization decision');
  assert.ok(privilegedClient > roleDecision,
    'role authorization must complete before service-role client creation');
  assert.ok(render.includes('membershipError || !membership || !canUseWorkspaceAi(membership.role)'),
    'missing membership, lookup errors and denied roles must fail closed');
});


test('workspace AI role policy allows only owner, admin and member aliases', () => {
  for (const role of ['owner', 'admin', 'member', 'workspace_owner', 'workspace_admin', 'workspace_member']) {
    assert.equal(canUseWorkspaceAi(role), true, role + ' should be allowed');
  }
  for (const role of ['client', 'workspace_client', 'platform_admin', 'unknown', '', null, undefined, 42]) {
    assert.equal(canUseWorkspaceAi(role), false, String(role) + ' should fail closed');
  }
  assert.equal(normalizeWorkspaceMembershipRole('workspace_client'), 'workspace_client');
  assert.equal(normalizeWorkspaceMembershipRole('platform_admin'), null);
});


test('legacy Server Render is hidden and blocked in the Video Studio by default', () => {
  assert.ok(env.includes('VITE_ENABLE_SERVER_RENDER=false'));
  assert.ok(mediaEngine.includes("import.meta.env.VITE_ENABLE_SERVER_RENDER === 'true'"));
  assert.ok(mediaEngine.includes('&& import.meta.env.VITE_ENABLE_SERVER_RENDER'));
  assert.ok(videoEditor.includes('if (!serverMediaReady)'));
  assert.ok(videoEditor.includes('Server rendering is disabled until the Staging storage and request-ledger compatibility work is complete.'));
});
