import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isAllowedOrigin,
  isSafeInviteRedirect,
  resolveAllowedOrigins,
  validateInvitePayload,
} from '../../supabase/functions/workspace-invite/invite-security.ts';

const allowed = resolveAllowedOrigins(
  'https://preview.example.com,http://localhost:5173,https://evil.example/path,not-a-url',
);

test('invite CORS accepts exact configured origins only', () => {
  assert.equal(isAllowedOrigin('https://preview.example.com', allowed), true);
  assert.equal(isAllowedOrigin('https://e421a6ff.promora-preview.pages.dev', allowed), true);
  assert.equal(isAllowedOrigin('https://promora-preview.pages.dev.attacker.test', allowed), false);
  assert.equal(isAllowedOrigin('http://localhost:5173', allowed), true);
  assert.equal(isAllowedOrigin('https://preview.example.com.attacker.test', allowed), false);
  assert.equal(isAllowedOrigin('https://evil.example', allowed), false);
  assert.equal(isAllowedOrigin('null', allowed), false);
  assert.equal(isAllowedOrigin(null, allowed), true);
});

test('origin parser rejects insecure remote and malformed entries', () => {
  const parsed = resolveAllowedOrigins('http://attacker.example,https://good.example,https://good.example/path');
  assert.deepEqual([...parsed], ['https://good.example']);
});

test('invite payload normalizes email and trims workspace ID', () => {
  const result = validateInvitePayload({
    workspace_id: '  123e4567-e89b-42d3-a456-426614174000 ',
    email: '  TEAM@Example.COM ',
    role: 'workspace_member',
  });
  assert.deepEqual(result, {
    ok: true,
    value: {
      workspace_id: '123e4567-e89b-42d3-a456-426614174000',
      email: 'team@example.com',
      role: 'workspace_member',
    },
  });
});

test('invite payload rejects invalid workspace IDs and malformed email', () => {
  assert.deepEqual(validateInvitePayload({ workspace_id: 'not-a-uuid', email: 'a@b.com', role: 'workspace_member' }), {
    ok: false, reason: 'invalid_workspace_id',
  });
  assert.deepEqual(validateInvitePayload({ workspace_id: '123e4567-e89b-42d3-a456-426614174000', email: 'bad email', role: 'workspace_member' }), {
    ok: false, reason: 'invalid_email',
  });
  assert.deepEqual(validateInvitePayload({ workspace_id: '123e4567-e89b-42d3-a456-426614174000', email: 'x'.repeat(250) + '@a.com', role: 'workspace_member' }), {
    ok: false, reason: 'invalid_email',
  });
});

test('invite payload rejects role escalation values and unknown fields', () => {
  for (const role of ['admin', 'super_admin', 'owner', 'workspace_super_admin', '']) {
    assert.equal(validateInvitePayload({ workspace_id: '123e4567-e89b-42d3-a456-426614174000', email: 'a@example.com', role }).ok, false);
  }
  assert.deepEqual(validateInvitePayload({
    workspace_id: '123e4567-e89b-42d3-a456-426614174000',
    email: 'a@example.com',
    role: 'workspace_member',
    is_admin: true,
  }), { ok: false, reason: 'invalid_payload' });
  assert.deepEqual(validateInvitePayload(null), { ok: false, reason: 'invalid_payload' });
  assert.deepEqual(validateInvitePayload([]), { ok: false, reason: 'invalid_payload' });
});

test('invite redirect accepts HTTPS allowlisted origin and rejects untrusted redirect', () => {
  assert.equal(isSafeInviteRedirect('https://preview.example.com/login', allowed), true);
  assert.equal(isSafeInviteRedirect('https://e421a6ff.promora-preview.pages.dev/login', allowed), true);
  assert.equal(isSafeInviteRedirect('https://evil.example/login', allowed), false);
  assert.equal(isSafeInviteRedirect('http://localhost:5173/login', allowed), false);
  assert.equal(isSafeInviteRedirect('javascript:alert(1)', allowed), false);
});
