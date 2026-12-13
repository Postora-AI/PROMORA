import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../../src/pages/Studios.tsx", import.meta.url), "utf8");
const imageStudio = source.slice(source.indexOf("export function ImageStudio"), source.indexOf("interface Scene"));
const mediaStorage = readFileSync(new URL("../../supabase/functions/media-storage/index.ts", import.meta.url), "utf8");

test("Image Studio requests verified source IDs through the membership-checked media service", () => {
  assert.match(imageStudio, /action: 'list_verified_images',[\s\S]*?workspace_id: workspaceId/);
  assert.doesNotMatch(imageStudio, /from\('media_asset_inspections'\)/);
  assert.ok(mediaStorage.indexOf("userClient.auth.getUser") < mediaStorage.indexOf('if (action === "list_verified_images")'));
  assert.ok(mediaStorage.indexOf('if (membershipError || !membership)') < mediaStorage.indexOf('if (action === "list_verified_images")'));
  assert.match(mediaStorage, /from\("media_asset_inspections"\)[\s\S]*?validation_status === "validated"/);
  assert.match(imageStudio, /action: 'create_download',[\s\S]*?workspace_id: workspaceId,[\s\S]*?media_id: selectedSourceId/);
});

test("Image Studio sends the selected source, active workspace and privacy acknowledgement to the edit endpoint", () => {
  assert.match(imageStudio, /functions\.invoke\('ai-image-edit',[\s\S]*?workspace_id: workspaceId,[\s\S]*?source_media_id: selectedSourceId,[\s\S]*?privacy_acknowledged: privacyAcknowledged/);
  assert.match(imageStudio, /if \(!privacyAcknowledged\).*before editing/);
  assert.match(imageStudio, /setEditableAssets\(items => \[\{ id: data\.media_id \}/);
});

test("newly generated and edited images are added to the workspace edit source list", () => {
  assert.match(imageStudio, /persistGeneratedMedia\('image'[\s\S]*?setEditableAssets\(items => \[\{ id: mediaId \}/);
  assert.match(imageStudio, /Edited image saved to private Workspace Storage/);
});

test("authenticated Image Studio post drafts are saved to the active workspace, not global Store", () => {
  assert.match(imageStudio, /if \(configured\)[\s\S]*?from\('content_items'\)\.insert\([\s\S]*?workspace_id: workspaceId/);
  assert.match(imageStudio, /else \{\s*setPosts\(prev => \[post, \.\.\.prev\]\)/);
});
