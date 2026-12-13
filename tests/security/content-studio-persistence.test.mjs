import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../../src/pages/Studios.tsx", import.meta.url), "utf8");
const contentStudio = source.slice(source.indexOf("export function ContentStudio"), source.indexOf("const IMAGE_STYLES"));

test("Content Studio loads saved content only from the active workspace", () => {
  assert.match(contentStudio, /from\('content_items'\)[\s\S]*?select\('id,title,caption,hashtags,platform,content_type,status,scheduled_at,publishing_mode'\)[\s\S]*?eq\('workspace_id', workspaceId\)/);
  assert.match(contentStudio, /setPersistedPosts\(mapped\)/);
});

test("Content Studio persists draft and schedule fields using the active workspace", () => {
  assert.match(contentStudio, /from\('content_items'\)\.insert\([\s\S]*?workspace_id: workspaceId,[\s\S]*?title: post\.title,[\s\S]*?caption: post\.caption,[\s\S]*?hashtags: post\.hashtags,[\s\S]*?platform: platform\.toLowerCase\(\),[\s\S]*?content_type: 'post',[\s\S]*?scheduled_at: scheduledAt,[\s\S]*?publishing_mode:/);
  assert.match(contentStudio, /if \(configured && \(!supabase \|\| !workspaceId\)\)/);
  assert.match(contentStudio, /if \(error\)[\s\S]*?No local copy was created/);
});

test("Content Studio approval transition is workspace-scoped and persisted", () => {
  assert.match(contentStudio, /from\('content_items'\)[\s\S]*?update\(\{ status: 'scheduled', publishing_mode: 'automatic' \}\)[\s\S]*?eq\('id', post\.id\)[\s\S]*?eq\('workspace_id', workspaceId\)/);
});

test('authenticated Content Studio does not display browser-global posts or media from another workspace', () => {
  assert.match(contentStudio, /const studioPosts = configured \? persistedPosts : posts/);
  assert.match(contentStudio, /configured \? \[\] : media/);
});

test('approval-required workspace drafts reappear in the approval queue after reload', () => {
  assert.match(contentStudio, /row\.status === 'draft' && row\.publishing_mode === 'approval_required'/);
  assert.match(contentStudio, /status: status as Post\['status'\]/);
});
