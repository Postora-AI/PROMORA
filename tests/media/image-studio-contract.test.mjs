import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ASPECT_RATIOS,
} from '../../src/lib/media.ts';
import {
  validateImagePayload,
  isValidImageBytes,
} from '../../supabase/functions/ai-image-generate/ai-image-security.mjs';

const studios = readFileSync(new URL('../../src/pages/Studios.tsx', import.meta.url), 'utf8');
const imageClient = readFileSync(new URL('../../src/lib/aiImageMedia.ts', import.meta.url), 'utf8');
const imageEndpoint = readFileSync(new URL('../../supabase/functions/ai-image-generate/index.ts', import.meta.url), 'utf8');

const workspaceId = '11111111-1111-4111-8111-111111111111';
const requestId = '22222222-2222-4222-8222-222222222222';
const sourceMediaId = '33333333-3333-4333-8333-333333333333';

test('Image Studio exposes the complete ten-ratio set accepted by the endpoint', () => {
  const expected = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'];
  assert.deepEqual(ASPECT_RATIOS.map((ratio) => ratio.label), expected);
  for (const aspect_ratio of expected) {
    assert.equal(validateImagePayload({ workspace_id: workspaceId, request_id: requestId, prompt: 'A detailed product image', aspect_ratio }).ok, true);
  }
});

test('image generation contract accepts a validated workspace source for image-to-image editing', () => {
  const result = validateImagePayload({
    workspace_id: workspaceId,
    request_id: requestId,
    prompt: 'Replace the background with a clean studio setting',
    aspect_ratio: '4:5',
    source_media_id: sourceMediaId,
  });
  assert.equal(result.ok, true);
  assert.equal(result.value.source_media_id, sourceMediaId);
  assert.equal(validateImagePayload({
    workspace_id: workspaceId, request_id: requestId,
    prompt: 'Replace the background with a clean studio setting',
    aspect_ratio: '4:5', source_media_id: 'https://example.com/image.png',
  }).ok, false);
});

test('source images are checked for workspace ownership and validation before editing', () => {
  const ownershipCheck = imageEndpoint.indexOf('.eq("id", sourceMediaId).eq("workspace_id", workspaceId).eq("kind", "image")');
  const inspectionCheck = imageEndpoint.indexOf('sourceInspection?.validation_status !== "validated"');
  const storageDownload = imageEndpoint.indexOf('.storage.from("workspace-media").download(source.storage_key)');
  assert.ok(ownershipCheck >= 0);
  assert.ok(inspectionCheck > ownershipCheck);
  assert.ok(storageDownload > inspectionCheck);
  assert.match(imageEndpoint, /upsert:\s*false/);
});

test('generated and edited images create a new asset and preserve source lineage in request history', () => {
  assert.match(imageEndpoint, /const mediaId = crypto\.randomUUID\(\)/);
  assert.match(imageEndpoint, /source_media_id:\s*sourceMediaId/);
  assert.match(imageEndpoint, /media_assets.*insert/s);
  assert.match(imageEndpoint, /status:\s*"succeeded",\s*result:\s*metadata/s);
  assert.match(imageClient, /source_media_id:\s*sourceMediaId/);
});

test('uploaded image validation is limited to PNG, JPEG and WebP with a size cap', () => {
  assert.match(imageClient, /\['image\/png', 'image\/jpeg', 'image\/webp'\]/);
  assert.match(imageClient, /file\.size < 128 \|\| file\.size > 6_000_000/);
  assert.equal(isValidImageBytes(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png'), true);
  assert.equal(isValidImageBytes(new TextEncoder().encode('RIFF0000WEBP'), 'image/webp'), true);
  assert.equal(isValidImageBytes(new TextEncoder().encode('not an image'), 'image/png'), false);
});

test('Image Studio exposes saved image history and download while keeping paid generation disabled', () => {
  assert.match(studios, /Image history & workspace library/);
  assert.match(studios, /Every generated or edited image is saved as a separate asset/);
  assert.match(studios, /download=\{selectedImage\.name\}/);
  assert.match(studios, /Live AI requests stay disabled until explicit opt-in and server-side free-quota verification/);
  assert.match(studios, /Do not apply the foundation-only .* migration to Hosted Staging/);
  assert.match(imageEndpoint, /PROMORA_AI_GENERATION_ENABLED.*!==\s*"true"/);
  assert.match(imageEndpoint, /PROMORA_AI_IMAGE_GENERATION_ENABLED.*!==\s*"true"/);
});
