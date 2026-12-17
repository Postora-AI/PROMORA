import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedOrigin } from '../../supabase/functions/_shared/allowed-origin.mjs';

const configured = new Set(['http://localhost:5173', 'https://custom-preview.example.com']);

test('allows the configured PROMORA preview origin and known branch preview hosts', () => {
  assert.equal(isAllowedOrigin('https://promora-preview.jawadazimkhan.workers.dev'), true);
  assert.equal(isAllowedOrigin('https://feature-video-editor-mixed-media-foundation-promora-preview.jawadazimkhan.workers.dev'), true);
  assert.equal(isAllowedOrigin('https://pr-60-promora-preview.jawadazimkhan.workers.dev'), true);
  assert.equal(isAllowedOrigin('https://9b632294.promora-preview.pages.dev'), true);
});

test('allows only explicitly configured custom origins and rejects unsafe origins', () => {
  assert.equal(isAllowedOrigin('http://localhost:5173', configured), true);
  assert.equal(isAllowedOrigin('https://custom-preview.example.com', configured), true);
  assert.equal(isAllowedOrigin('https://evil.example.com'), false);
  assert.equal(isAllowedOrigin('https://promora-preview.jawadazimkhan.workers.dev.evil.example'), false);
  assert.equal(isAllowedOrigin('http://feature-video-editor-promora-preview.jawadazimkhan.workers.dev'), false);
  assert.equal(isAllowedOrigin('null'), false);
  assert.equal(isAllowedOrigin('https://feature_video-promora-preview.jawadazimkhan.workers.dev'), false);
  assert.equal(isAllowedOrigin('', configured), false);
});
