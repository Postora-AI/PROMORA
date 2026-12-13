import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../../src/pages/Studios.tsx", import.meta.url), "utf8");
const imageStudio = source.slice(source.indexOf("export function ImageStudio"), source.indexOf("interface Scene"));

test("Image Studio only offers validated images from the active workspace for editing", () => {
  assert.match(imageStudio, /from\('media_assets'\)[\s\S]*?eq\('workspace_id', workspaceId\)[\s\S]*?eq\('kind', 'image'\)/);
  assert.match(imageStudio, /from\('media_asset_inspections'\)[\s\S]*?eq\('workspace_id', workspaceId\)[\s\S]*?validation_status === 'validated'/);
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
