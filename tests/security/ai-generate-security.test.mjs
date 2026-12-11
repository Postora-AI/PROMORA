import test from 'node:test';
import assert from 'node:assert/strict';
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
  });
  assert.equal(result.ok, true);
  assert.equal(result.value.prompt, 'Write a launch caption for our new menu.');
});

test('AI generation payload rejects malformed IDs, short prompts and extra fields', () => {
  const base = {
    workspace_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    request_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    prompt: 'Write a launch caption.',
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
