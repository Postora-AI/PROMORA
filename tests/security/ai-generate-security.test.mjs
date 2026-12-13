import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  extractInteractionText,
  isAllowedOrigin,
  resolveAllowedOrigins,
  validateGeneratePayload,
} from '../../supabase/functions/ai-generate/ai-generate-security.mjs';

const allowed = resolveAllowedOrigins(
  'https://preview.example.test,http://localhost:5173,https://bad.example.test/path,https://user:pass@example.test',
);

test('AI endpoint CORS accepts exact configured origins only', () => {
  assert.equal(isAllowedOrigin('https://preview.example.test', allowed), true);
  assert.equal(isAllowedOrigin('https://e421a6ff.promora-preview.pages.dev', allowed), true);
  assert.equal(isAllowedOrigin('https://branch-name.promora-preview.pages.dev', allowed), true);
  assert.equal(isAllowedOrigin('https://promora-preview.pages.dev.attacker.test', allowed), false);
  assert.equal(isAllowedOrigin('https://a.b.promora-preview.pages.dev', allowed), false);
  assert.equal(isAllowedOrigin('https://preview.example.test.attacker.test', allowed), false);
  assert.equal(isAllowedOrigin('null', allowed), false);
  assert.equal(isAllowedOrigin(null, allowed), true);
});

test('AI endpoint origin parser rejects insecure remote and path-bearing entries', () => {
  assert.equal(allowed.has('http://localhost:5173'), true);
  assert.equal(allowed.has('https://bad.example.test'), false);
  assert.equal(allowed.has('https://user:pass@example.test'), false);
});

test('AI generation payload accepts normalized UUIDs and prompt text', () => {
  const result = validateGeneratePayload({
    workspace_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    request_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    prompt: 'Write a launch caption for our new menu.',
    privacy_acknowledged: true,
  });
  assert.equal(result.ok, true);
  assert.equal(result.value.prompt, 'Write a launch caption for our new menu.');
});

test('AI generation payload rejects malformed IDs, short prompts and extra fields', () => {
  const base = {
    workspace_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    request_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    prompt: 'Write a launch caption.',
    privacy_acknowledged: true,
  };
  assert.equal(validateGeneratePayload({ ...base, workspace_id: 'not-a-uuid' }).reason, 'invalid_workspace_id');
  assert.equal(validateGeneratePayload({ ...base, request_id: 'not-a-uuid' }).reason, 'invalid_request_id');
  assert.equal(validateGeneratePayload({ ...base, prompt: 'short' }).reason, 'invalid_prompt');
  assert.equal(validateGeneratePayload({ ...base, prompt: 'x'.repeat(6001) }).reason, 'invalid_prompt');
  assert.equal(validateGeneratePayload({ ...base, is_admin: true }).reason, 'invalid_payload');
});

test('Gemini Interactions response extracts only model output text', () => {
  const response = {
    steps: [
      { type: 'thought', content: [{ type: 'text', text: 'private reasoning' }] },
      { type: 'model_output', content: [{ type: 'text', text: 'Hello ' }, { type: 'text', text: 'world.' }] },
    ],
  };
  assert.equal(extractInteractionText(response), 'Hello world.');
  assert.equal(extractInteractionText({ steps: [] }), '');
  assert.equal(extractInteractionText(null), '');
});

test('stale AI request recovery is locked, time-bounded, refund-safe and backend-only', () => {
  const migration = readFileSync(
    new URL('../../supabase/migrations/20261207170000_recover_stale_ai_generation_requests.sql', import.meta.url),
    'utf8',
  );
  assert.match(migration, /for update/i);
  assert.match(migration, /interval '5 minutes'/i);
  assert.match(migration, /refund_workspace_ai_credits/i);
  assert.match(migration, /ai_credit_transactions[\s\S]*request_id = p_request_id/i);
  assert.match(migration, /status = 'pending'/i);
  assert.match(migration, /revoke all[\s\S]*from public, anon, authenticated/i);
  assert.match(migration, /grant execute[\s\S]*to service_role/i);
});

test('AI generation requires explicit Gemini data-use acknowledgement', () => {
  const base = {
    workspace_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    request_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    prompt: 'Write a launch caption.',
  };
  assert.equal(validateGeneratePayload({ ...base, privacy_acknowledged: true }).ok, true);
  assert.equal(validateGeneratePayload(base).reason, 'privacy_acknowledgement_required');
  assert.equal(validateGeneratePayload({ ...base, privacy_acknowledged: false }).reason, 'privacy_acknowledgement_required');
});

test('AI generation endpoint is server-gated and checks provider configuration after workspace authorization', () => {
  const source = readFileSync(new URL('../../supabase/functions/ai-generate/index.ts', import.meta.url), 'utf8');
  assert.match(source, /PROMORA_AI_GENERATION_ENABLED.*!==.*true/);
  assert.ok(source.indexOf('userClient.auth.getUser') < source.indexOf('if (!serviceRoleKey || !geminiApiKey)'));
  assert.ok(source.indexOf('if (membershipError || !membership)') < source.indexOf('if (!serviceRoleKey || !geminiApiKey)'));
});

test('Content Studio uses the shared workspace context and sends privacy acknowledgement', () => {
  const source = readFileSync(new URL('../../src/pages/Studios.tsx', import.meta.url), 'utf8');
  const contentStudio = source.slice(source.indexOf('export function ContentStudio()'), source.indexOf('export function ImageStudio()'));
  assert.match(contentStudio, /useWorkspace\(\)/);
  assert.match(contentStudio, /supabase\.functions\.invoke\('ai-generate'/);
  assert.match(contentStudio, /privacy_acknowledged: privacyAcknowledged/);
  assert.match(contentStudio, /Select a workspace/);
});
