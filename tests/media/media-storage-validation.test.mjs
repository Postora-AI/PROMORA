import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectMediaContentType,
  isMediaContentTypeAllowed,
  isWorkspaceMediaKey,
} from '../../supabase/functions/media-storage/media-validation.mjs';

const workspaceId = '11111111-1111-4111-8111-111111111111';
const mediaId = '22222222-2222-4222-8222-222222222222';

test('media signature detection recognizes supported image, video and brief formats', () => {
  assert.equal(detectMediaContentType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'image/png');
  assert.equal(detectMediaContentType(Uint8Array.from([0xff, 0xd8, 0xff])), 'image/jpeg');
  assert.equal(detectMediaContentType(new TextEncoder().encode('GIF89a')), 'image/gif');
  assert.equal(detectMediaContentType(new TextEncoder().encode('RIFF0000WEBP')), 'image/webp');
  assert.equal(detectMediaContentType(new TextEncoder().encode('0000ftypqt  ')), 'video/quicktime');
  assert.equal(detectMediaContentType(new TextEncoder().encode('0000ftypisom')), 'video/mp4');
  assert.equal(detectMediaContentType(new TextEncoder().encode('%PDF-1.7')), 'application/pdf');
  assert.equal(detectMediaContentType(new TextEncoder().encode('not media')), null);
});

test('media MIME validation requires the detected signature to match the declared type and kind', () => {
  assert.equal(isMediaContentTypeAllowed('image', 'image/png', 'image/png'), true);
  assert.equal(isMediaContentTypeAllowed('image', 'image/jpeg', 'image/png'), false);
  assert.equal(isMediaContentTypeAllowed('video', 'video/mp4', 'video/mp4'), true);
  assert.equal(isMediaContentTypeAllowed('video', 'video/webm', 'video/webm'), false);
  assert.equal(isMediaContentTypeAllowed('brief', 'application/pdf', 'application/pdf'), true);
  assert.equal(isMediaContentTypeAllowed('brief', 'image/png', 'image/png'), false);
  assert.equal(isMediaContentTypeAllowed('audio', 'audio/mpeg', 'audio/mpeg'), false);
});

test('workspace media keys must match exact workspace/media IDs and one safe object-name segment', () => {
  assert.equal(isWorkspaceMediaKey(`${workspaceId}/${mediaId}/upload-33333333-3333-4333-8333-333333333333`, workspaceId, mediaId), true);
  assert.equal(isWorkspaceMediaKey(`${workspaceId}/${mediaId}/generated-33333333-3333-4333-8333-333333333333.png`, workspaceId, mediaId), true);
  assert.equal(isWorkspaceMediaKey(`${workspaceId}/${mediaId}/file name.png`, workspaceId, mediaId), false);
  assert.equal(isWorkspaceMediaKey(`${workspaceId}/${mediaId}/../other`, workspaceId, mediaId), false);
  assert.equal(isWorkspaceMediaKey(`${workspaceId}/${mediaId}/nested/file.png`, workspaceId, mediaId), false);
  assert.equal(isWorkspaceMediaKey(`${workspaceId}/other-id/file.png`, workspaceId, mediaId), false);
  assert.equal(isWorkspaceMediaKey(`other-workspace/${mediaId}/file.png`, workspaceId, mediaId), false);
  assert.equal(isWorkspaceMediaKey(`${workspaceId}/${mediaId}/`, workspaceId, mediaId), false);
  assert.equal(isWorkspaceMediaKey(null, workspaceId, mediaId), false);
});
