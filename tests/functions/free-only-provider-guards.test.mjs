// Static regression contract: provider-backed endpoints stay disabled in $0-only mode.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const cases = [
  {
    name: 'AI Agent',
    path: '../../supabase/functions/ai-agent/index.ts',
    flag: 'QUOTA_FREE_PROVIDER_VERIFIED',
    guard: 'no_quota_free_provider_verified',
    later: 'const token',
  },
  {
    name: 'Image generation',
    path: '../../supabase/functions/ai-image-generate/index.ts',
    flag: 'QUOTA_FREE_PROVIDER_VERIFIED',
    guard: 'no_quota_free_provider_verified',
    later: 'const bearer',
  },
  {
    name: 'Image editing',
    path: '../../supabase/functions/ai-image-edit/index.ts',
    flag: 'QUOTA_FREE_PROVIDER_VERIFIED',
    guard: 'no_quota_free_provider_verified',
    later: 'const body',
  },
  {
    name: 'Video generation',
    path: '../../supabase/functions/ai-video-generate/index.ts',
    flag: 'QUOTA_FREE_PROVIDER_VERIFIED',
    guard: 'no_quota_free_provider_verified',
    later: 'const bearer',
  },
  {
    name: 'Speech transcription',
    path: '../../supabase/functions/ai-stt-transcribe/index.ts',
    flag: 'QUOTA_FREE_PROVIDER_VERIFIED',
    guard: 'no_quota_free_provider_verified',
    later: 'core.requireUser',
  },
  {
    name: 'Server rendering',
    path: '../../supabase/functions/ai-render/index.ts',
    flag: 'FREE_SERVER_RENDERER_VERIFIED',
    guard: 'free_server_renderer_not_verified',
    later: 'const body',
  },
];

for (const item of cases) {
  test(`${item.name} remains fail-closed until free provider verification`, () => {
    const source = readFileSync(new URL(item.path, import.meta.url), 'utf8');
    assert.match(
      source,
      new RegExp(`const ${item.flag}\\s*=\\s*false\\s*;`),
      'verification flag must remain hard-disabled',
    );
    const guardIndex = source.indexOf(item.guard);
    assert.notEqual(guardIndex, -1, 'explicit disabled response must remain present');
    const authOrWorkIndex = source.indexOf(item.later, guardIndex);
    assert.notEqual(authOrWorkIndex, -1, 'expected auth/body-processing boundary must remain present');
    assert.ok(
      guardIndex < authOrWorkIndex,
      'disabled guard must run before auth-dependent or provider-work processing',
    );
  });
}
