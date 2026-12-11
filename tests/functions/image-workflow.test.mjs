import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [generate, edit, ui, mediaEngine] = await Promise.all([
  readFile(new URL('../../supabase/functions/ai-image-generate/index.ts', import.meta.url), 'utf8'),
  readFile(new URL('../../supabase/functions/ai-image-edit/index.ts', import.meta.url), 'utf8'),
  readFile(new URL('../../src/pages/Studios.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../../src/lib/mediaEngine.ts', import.meta.url), 'utf8'),
]);

test('text-to-image requires auth + membership and persists only validated Gemini output', () => {
  assert.match(generate, /core\.requireEnv\(\['GEMINI_API_KEY', 'GEMINI_IMAGE_MODEL'\]/);
  assert.ok(generate.indexOf('await core.requireUser(req)') < generate.indexOf('await core.assertWorkspaceMember(client, workspaceId)'));
  assert.ok(generate.indexOf('await core.assertWorkspaceMember(client, workspaceId)') < generate.indexOf('await core.spendCredits('));
  assert.match(generate, /geminiImageRequest\(\{ prompt: finalPrompt, aspectRatio \}\)/);
  assert.match(generate, /sniffMedia\(bytes\) !== container/);
  assert.match(generate, /core\.storeAsset\(service,[\s\S]*?kind: 'image'[\s\S]*?provider: PROVIDER/);
  assert.match(generate, /refundCredits\(service, workspaceId, creditCost, clientRequestId/);
});

test('image edits reject external sources, validate workspace-owned source and create linked versions', () => {
  assert.match(edit, /body\.image_url \|\| body\.source_url \|\| body\.url/);
  assert.match(edit, /await core\.assertWorkspaceMember\(client, workspaceId\)/);
  assert.match(edit, /core\.getAssetRow\(service, workspaceId, sourceAssetId\)/);
  assert.match(edit, /core\.storeAsset\(service,[\s\S]*?sourceAssetId: resolvedSourceId/);
  assert.match(edit, /core\.refundJobOnce/);
});

test('Image Studio is wired to real backend calls; upload remains optional and source version is selected for editing', () => {
  assert.match(ui, /generateImageRemote\(enhanced, style, ratio, workspaceId\)/);
  assert.match(ui, /<button[^>]*onClick=\{\(\) => void generate\(\)\}[^>]*>[\s\S]*?Generate Image/);
  assert.match(ui, /accept="image\/png,image\/jpeg,image\/webp/);
  assert.match(ui, /assetId: selectedImage\.assetId \|\| null/);
  assert.match(ui, /insertAsset\(result, `Edit:/);
  assert.match(mediaEngine, /invokeMediaFunction\('ai-image-generate'/);
  assert.match(mediaEngine, /invokeMediaFunction\('ai-image-edit'/);
  assert.match(mediaEngine, /listWorkspaceImageAssets/);
});
