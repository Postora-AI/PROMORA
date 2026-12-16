// PROMORA Edge Function pure-module tests — Node test runner.
// Run: npm run test:functions
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aspectToPixels, isAllowedAspect, isSafeProviderUrl, isUuid, isWorkspaceStorageKey, parseImageProviderResponse,
  parseVideoProviderResponse, resolutionHeight, sniffMedia, validateDuration, validateResolution,
} from '../../supabase/functions/_shared/validate.mjs';
import { cuesToSRT, cuesToVTT, formatTimestamp, segmentsToCues } from '../../supabase/functions/_shared/subtitles.mjs';

const bytes = (arr) => new Uint8Array(arr);

test('sniffMedia identifies real containers by magic bytes', () => {
  assert.equal(sniffMedia(bytes([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32])), 'mp4');
  assert.equal(sniffMedia(bytes([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 5, 6, 7, 8])), 'webm');
  assert.equal(sniffMedia(bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])), 'png');
  assert.equal(sniffMedia(bytes([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8])), 'jpeg');
  assert.equal(sniffMedia(bytes([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x41, 0x56, 0x45])), 'wav');
  assert.equal(sniffMedia(bytes([0x4f, 0x67, 0x67, 0x53, 1, 2, 3, 4, 5, 6, 7, 8])), 'ogg');
  assert.equal(sniffMedia(bytes([0x49, 0x44, 0x33, 1, 2, 3, 4, 5, 6, 7, 8, 9])), 'mp3');
  assert.equal(sniffMedia(bytes([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])), 'unknown');
  assert.equal(sniffMedia(bytes([1, 2, 3])), 'unknown');
});

test('aspect ratios: only the 10 production ratios allowed; pixels are even', () => {
  for (const r of ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9']) {
    assert.ok(isAllowedAspect(r), r);
  }
  assert.equal(isAllowedAspect('7:5'), false);
  assert.equal(isAllowedAspect('wide'), false);
  assert.deepEqual(aspectToPixels('9:16', 1024), { width: 576, height: 1024 });
  assert.deepEqual(aspectToPixels('16:9', 1024), { width: 1024, height: 576 });
  assert.deepEqual(aspectToPixels('1:1', 1024), { width: 1024, height: 1024 });
});

test('duration + resolution validation', () => {
  assert.equal(validateDuration(10), 10);
  assert.equal(validateDuration(15), 15);
  assert.equal(validateDuration(30), null);
  assert.equal(validateDuration('15'), 15);
  assert.equal(validateResolution('720p', ['720p', '1080p']), '720p');
  assert.equal(validateResolution('240p', ['720p', '1080p']), null);
  assert.equal(resolutionHeight('1080p'), 1080);
  assert.equal(resolutionHeight('bogus'), null);
});

test('video provider responses: sync, async, failed, nested', () => {
  assert.deepEqual(parseVideoProviderResponse({ url: 'https://cdn.example/v.mp4' }), { state: 'succeeded', url: 'https://cdn.example/v.mp4' });
  assert.deepEqual(parseVideoProviderResponse({ id: 'job1', status: 'processing' }), { state: 'pending', providerJobId: 'job1' });
  assert.equal(parseVideoProviderResponse({ id: 'j', status: 'failed', error: 'boom' }).state, 'failed');
  assert.deepEqual(parseVideoProviderResponse({ data: { id: 'j2', status: 'queued' } }), { state: 'pending', providerJobId: 'j2' });
  assert.equal(parseVideoProviderResponse({}).state, 'unknown');
  assert.equal(parseVideoProviderResponse(null).state, 'unknown');
});

test('image provider responses: b64 preferred, url fallback', () => {
  assert.deepEqual(parseImageProviderResponse({ data: [{ b64_json: 'AAA' }] }), { b64: 'AAA' });
  assert.deepEqual(parseImageProviderResponse({ data: [{ url: 'https://x/y.png' }] }), { url: 'https://x/y.png' });
  assert.equal(parseImageProviderResponse({ data: [] }), null);
  assert.equal(parseImageProviderResponse(null), null);
});

test('provider URL SSRF guard', () => {
  assert.equal(isSafeProviderUrl('https://cdn.example.com/v.mp4'), true);
  assert.equal(isSafeProviderUrl('http://cdn.example.com/v.mp4'), false);
  assert.equal(isSafeProviderUrl('https://localhost/v.mp4'), false);
  assert.equal(isSafeProviderUrl('https://192.168.1.5/v.mp4'), false);
  assert.equal(isSafeProviderUrl('https://10.0.0.9/v.mp4'), false);
  assert.equal(isSafeProviderUrl('not a url'), false);
});

test('uuid validation', () => {
  assert.equal(isUuid('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), true);
  assert.equal(isUuid('nope'), false);
  assert.equal(isUuid(42), false);
});

test('segments normalize to sorted, clamped cues', () => {
  const cues = segmentsToCues([
    { start: 2, end: 3.5, text: '  second  ' },
    { start: -1, end: 0.5, text: 'first' },
    { start: 4, end: 4, text: '' },
    { start: 'x', end: 9, text: 'bad' },
  ]);
  assert.equal(cues.length, 2);
  assert.deepEqual(cues[0], { id: 'cue-1', start: 0, end: 0.5, text: 'first' });
  assert.deepEqual(cues[1], { id: 'cue-2', start: 2, end: 3.5, text: 'second' });
});

test('timestamps round total ms first (mirrors editor)', () => {
  assert.equal(formatTimestamp(3661.2345, '.'), '01:01:01.235');
  assert.equal(formatTimestamp(3661.2345, ','), '01:01:01,235');
  assert.equal(formatTimestamp(0, '.'), '00:00:00.000');
  assert.equal(formatTimestamp(-5, '.'), '00:00:00.000');
});

test('SRT/VTT output shape', () => {
  const cues = [{ id: 'a', start: 1, end: 2.5, text: 'Hello' }, { id: 'b', start: 3, end: 4, text: 'World' }];
  assert.equal(cuesToSRT(cues), '1\n00:00:01,000 --> 00:00:02,500\nHello\n\n2\n00:00:03,000 --> 00:00:04,000\nWorld\n');
  assert.equal(cuesToVTT(cues), 'WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nHello\n\n00:00:03.000 --> 00:00:04.000\nWorld\n');
});

import { sanitizeText, validateImageBody, validateRenderBody, validateVideoBody } from '../../supabase/functions/_shared/validate.mjs';

test('sanitizeText trims and caps length', () => {
  assert.deepEqual(sanitizeText('  hi  ', 10), { ok: true, value: 'hi' });
  assert.equal(sanitizeText('   ', 10).ok, false);
  assert.equal(sanitizeText('x'.repeat(11), 10).ok, false);
});

test('validateVideoBody rejects oversized prompts, bad durations and non-production aspects', () => {
  assert.equal(validateVideoBody({ prompt: 'ok', duration_sec: 15, aspect_ratio: '9:16' }).ok, true);
  assert.equal(validateVideoBody({ prompt: 'x'.repeat(2001), duration_sec: 15 }).ok, false);
  assert.equal(validateVideoBody({ prompt: 'ok', duration_sec: 30 }).ok, false);
  assert.equal(validateVideoBody({ prompt: 'ok', aspect_ratio: '7:5' }).ok, false);
  assert.equal(validateVideoBody({ prompt: 'ok', aspect_ratio: 'evil"ratio' }).ok, false);
});

test('validateImageBody caps instructions and whitelists aspects', () => {
  assert.equal(validateImageBody({ prompt: 'make it warmer', aspect_ratio: '4:5' }).ok, true);
  assert.equal(validateImageBody({ instruction: 'x'.repeat(1001) }).ok, false);
  assert.equal(validateImageBody({ prompt: 'ok', aspect_ratio: '3:1' }).ok, false);
});

test('validateRenderBody caps clips/captions and rejects inverted trims', () => {
  const clip = { asset_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', trim_start: 0, trim_end: 5 };
  assert.equal(validateRenderBody({ format: 'mp4', resolution: '720p', clips: [clip] }).ok, true);
  assert.equal(validateRenderBody({ format: 'mp4', clips: Array(13).fill(clip) }).ok, false);
  assert.equal(validateRenderBody({ format: 'mp4', clips: [{ ...clip, trim_start: 5, trim_end: 5 }] }).ok, false);
  assert.equal(validateRenderBody({ format: 'mp4', clips: [{ ...clip, trim_start: -1 }] }).ok, false);
  assert.equal(validateRenderBody({ format: 'avi', clips: [clip] }).ok, false);
  assert.equal(validateRenderBody({ format: 'mp4', resolution: '480p', clips: [clip] }).ok, false);
  const manyCues = Array.from({ length: 201 }, (_, i) => ({ start: i, end: i + 0.5, text: 'x' }));
  assert.equal(validateRenderBody({ format: 'webm', clips: [clip], captions: manyCues }).ok, false);
  assert.equal(validateRenderBody({ format: 'webm', clips: [clip], captions: [{ start: 2, end: 1, text: 'x' }] }).ok, false);
});

test('private Storage keys are strictly scoped to their workspace', () => {
  const a = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const b = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  assert.equal(isWorkspaceStorageKey(`${a}/image/photo.png`, a), true);
  assert.equal(isWorkspaceStorageKey(`${b}/video/clip.mp4`, b), true);
  assert.equal(isWorkspaceStorageKey(`${b}/image/private.png`, a), false);
  assert.equal(isWorkspaceStorageKey(`${a}/../${b}/private.png`, a), false);
  assert.equal(isWorkspaceStorageKey(`${a}//private.png`, a), false);
  assert.equal(isWorkspaceStorageKey(a + String.fromCharCode(92) + 'private.png', a), false);
  assert.equal(isWorkspaceStorageKey('legacy/private.png', a), false);
  assert.equal(isWorkspaceStorageKey(null, a), false);
});


import {
  checkWorkspaceFeatureEntitlement,
  recoverStaleAiGenerationRequests,
  resolveAiCreditBalanceAfter,
} from '../../supabase/functions/_shared/workspace-feature-entitlement.mjs';

function adapterQuery(result, calls, table) {
  return {
    select(columns) { calls.push([table, 'select', columns]); return this; },
    eq(column, value) { calls.push([table, 'eq', column, value]); return this; },
    lt(column, value) { calls.push([table, 'lt', column, value]); return this; },
    order(column, options) { calls.push([table, 'order', column, options]); return this; },
    maybeSingle() { return Promise.resolve(result); },
    range(start, end) { calls.push([table, 'range', start, end]); return Promise.resolve(result); },
  };
}

function adapterAdmin({ tables = {}, rpcResults = {} } = {}) {
  const calls = [];
  return {
    calls,
    from(table) {
      calls.push(['from', table]);
      const configured = tables[table] ?? { data: null, error: null };
      const result = typeof configured === 'function' ? configured() : configured;
      return adapterQuery(result, calls, table);
    },
    async rpc(name, args) {
      calls.push(['rpc', name, args]);
      const result = rpcResults[name] ?? { data: null, error: null };
      return typeof result === 'function' ? result(args) : result;
    },
  };
}

test('AI entitlement adapter keeps the legacy feature_entitlements contract', async () => {
  const admin = adapterAdmin({
    tables: { feature_entitlements: { data: { enabled: true, limit_value: 7 }, error: null } },
  });
  assert.deepEqual(
    await checkWorkspaceFeatureEntitlement(admin, 'workspace-a', 'ai_agent', 'user-a'),
    { ok: true, enabled: true, limit: 7 },
  );
  assert.equal(admin.calls.some(call => call[1] === 'workspace_entitlements'), false);
});

test('AI entitlement adapter falls back to explicit Staging user/workspace overrides', async () => {
  const admin = adapterAdmin({
    tables: {
      feature_entitlements: { data: null, error: { code: 'PGRST205' } },
      user_entitlements: { data: { feature_overrides: { ai_agent: true } }, error: null },
      workspace_entitlements: { data: { feature_overrides: { ai_agent: false } }, error: null },
    },
  });
  const granted = await checkWorkspaceFeatureEntitlement(admin, 'workspace-a', 'ai_agent', 'user-a');
  assert.equal(granted.ok, true);
  assert.equal(granted.enabled, true);
  assert.equal(granted.source, 'user');

  const deniedAdmin = adapterAdmin({
    tables: {
      feature_entitlements: { data: null, error: { code: '42P01' } },
      user_entitlements: { data: { feature_overrides: { ai_agent: false } }, error: null },
      workspace_entitlements: { data: { feature_overrides: { ai_agent: true } }, error: null },
    },
  });
  const denied = await checkWorkspaceFeatureEntitlement(deniedAdmin, 'workspace-a', 'ai_agent', 'user-a');
  assert.equal(denied.ok, true);
  assert.equal(denied.enabled, false);
  assert.equal(denied.source, 'user');
});

test('AI entitlement adapter fails closed for missing Staging overrides and unexpected errors', async () => {
  const missing = adapterAdmin({
    tables: {
      feature_entitlements: { data: null, error: { code: 'PGRST205' } },
      user_entitlements: { data: null, error: null },
      workspace_entitlements: { data: null, error: null },
    },
  });
  const noGrant = await checkWorkspaceFeatureEntitlement(missing, 'workspace-a', 'ai_agent', 'user-a');
  assert.equal(noGrant.ok, true);
  assert.equal(noGrant.enabled, false);

  const failed = adapterAdmin({
    tables: { feature_entitlements: { data: null, error: { code: '42501' } } },
  });
  assert.deepEqual(
    await checkWorkspaceFeatureEntitlement(failed, 'workspace-a', 'ai_agent', 'user-a'),
    { ok: false, enabled: false, limit: null },
  );
  assert.equal(failed.calls.some(call => call[1] === 'workspace_entitlements'), false);
});

test('Staging stale-request adapter falls back to the singular locked RPC', async () => {
  const requestId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const admin = adapterAdmin({
    tables: {
      ai_generation_requests: (() => {
        let reads = 0;
        return () => ({ data: reads++ === 0 ? [{ request_id: requestId }] : [], error: null });
      })(),
    },
    rpcResults: {
      recover_stale_ai_generation_requests: { data: null, error: { code: 'PGRST202' } },
      recover_stale_ai_generation_request: ({ p_request_id }) => ({
        data: [{ recovered: p_request_id === requestId, outcome: 'stale_request_failed_and_refunded' }],
        error: null,
      }),
    },
  });
  const result = await recoverStaleAiGenerationRequests(admin, 'workspace-a', {
    now: () => new Date('2026-12-17T00:10:00.000Z'),
  });
  assert.deepEqual(result, { ok: true, recoveredCount: 1 });
  assert.ok(admin.calls.some(call => call[0] === 'rpc' && call[1] === 'recover_stale_ai_generation_request'));
  assert.ok(admin.calls.some(call => call[0] === 'ai_generation_requests' && call[1] === 'lt'
    && call[2] === 'updated_at' && call[3] === '2026-12-17T00:04:00.000Z'));
});

test('Staging stale-request adapter does not mask unexpected bulk RPC failures', async () => {
  const admin = adapterAdmin({
    rpcResults: { recover_stale_ai_generation_requests: { data: null, error: { code: '42501' } } },
  });
  assert.deepEqual(
    await recoverStaleAiGenerationRequests(admin, 'workspace-a'),
    { ok: false, recoveredCount: 0 },
  );
  assert.equal(admin.calls.some(call => call[0] === 'from'), false);
});


test('Staging credit balance adapter corrects the RPC pre-debit balance using the debit ledger row', async () => {
  const admin = adapterAdmin({
    tables: {
      ai_credit_transactions: { data: { delta: -20, reason: 'ai_image_generation' }, error: null },
    },
  });
  assert.deepEqual(
    await resolveAiCreditBalanceAfter(admin, { source: 'workspace' }, {
      transaction_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      balance_after: 100,
    }, 20),
    { ok: true, balance: 80 },
  );
});

test('Staging credit balance adapter does not subtract unlimited usage', async () => {
  const admin = adapterAdmin({
    tables: {
      ai_credit_transactions: { data: { delta: 0, reason: 'unlimited_usage:ai_video_generation' }, error: null },
    },
  });
  assert.deepEqual(
    await resolveAiCreditBalanceAfter(admin, { source: 'user' }, {
      transaction_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      balance_after: 100,
    }, 20),
    { ok: true, balance: 100 },
  );
});

test('Legacy credit balance remains unchanged and Staging reconciliation fails closed on mismatched ledger rows', async () => {
  const legacy = adapterAdmin();
  assert.deepEqual(
    await resolveAiCreditBalanceAfter(legacy, { enabled: true }, { balance_after: 73 }, 20),
    { ok: true, balance: 73 },
  );
  assert.equal(legacy.calls.length, 0);

  const mismatch = adapterAdmin({
    tables: {
      ai_credit_transactions: { data: { delta: -19, reason: 'ai_agent_generation' }, error: null },
    },
  });
  assert.deepEqual(
    await resolveAiCreditBalanceAfter(mismatch, { source: 'workspace' }, {
      transaction_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      balance_after: 100,
    }, 20),
    { ok: false, balance: null },
  );
});


test('Staging stale recovery re-reads the first page so status updates cannot skip later rows', async () => {
  const pending = Array.from({ length: 105 }, (_, index) => ({
    request_id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(index + 1).padStart(12, '0')}`,
  }));
  const pageRanges = [];
  const admin = {
    from(table) {
      assert.equal(table, 'ai_generation_requests');
      let workspaceId;
      let status;
      return {
        select() { return this; },
        eq(column, value) {
          if (column === 'workspace_id') workspaceId = value;
          if (column === 'status') status = value;
          return this;
        },
        lt() { return this; },
        order() { return this; },
        range(start, end) {
          pageRanges.push([start, end]);
          assert.equal(workspaceId, 'workspace-a');
          assert.equal(status, 'pending');
          return Promise.resolve({ data: pending.slice(start, end + 1), error: null });
        },
      };
    },
    async rpc(name, args) {
      if (name === 'recover_stale_ai_generation_requests') return { data: null, error: { code: 'PGRST202' } };
      assert.equal(name, 'recover_stale_ai_generation_request');
      const index = pending.findIndex(row => row.request_id === args.p_request_id);
      if (index >= 0) pending.splice(index, 1);
      return { data: [{ recovered: true, outcome: 'stale_request_failed_no_debit' }], error: null };
    },
  };
  const result = await recoverStaleAiGenerationRequests(admin, 'workspace-a', {
    now: () => new Date('2026-12-17T00:10:00.000Z'),
  });
  assert.deepEqual(result, { ok: true, recoveredCount: 105 });
  assert.equal(pending.length, 0);
  assert.deepEqual(pageRanges, [[0, 99], [0, 99], [0, 99]]);
});
