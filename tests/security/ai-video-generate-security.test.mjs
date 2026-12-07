import test from "node:test";
import assert from "node:assert/strict";
import { isAllowedVideoOrigin, isValidMp4Bytes, resolveVideoOrigins, validateVideoPayload } from "../../supabase/functions/ai-video-generate/ai-video-security.mjs";
const base={workspace_id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",request_id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",prompt:"Create a cinematic six-second product video.",aspect_ratio:"9:16"};
test("video endpoint restricts origins to configured and exact Preview hosts",()=>{
 const allowed=resolveVideoOrigins("https://preview.example.test");
 assert.equal(isAllowedVideoOrigin("https://preview.example.test",allowed),true);
 assert.equal(isAllowedVideoOrigin("https://x.promora-preview.pages.dev",allowed),true);
 assert.equal(isAllowedVideoOrigin("https://promora-preview.pages.dev.evil.test",allowed),false);
 assert.equal(isAllowedVideoOrigin("null",allowed),false);
});
test("video payload validates workspace, request, prompt and portrait/landscape ratio",()=>{
 assert.equal(validateVideoPayload(base).ok,true);
 assert.equal(validateVideoPayload({...base,workspace_id:"bad"}).reason,"invalid_workspace_id");
 assert.equal(validateVideoPayload({...base,prompt:"short"}).reason,"invalid_prompt");
 assert.equal(validateVideoPayload({...base,aspect_ratio:"1:1"}).reason,"invalid_aspect_ratio");
 assert.equal(validateVideoPayload({...base,unexpected:true}).reason,"invalid_payload");
});
test("MP4 validation requires the ISO base media file signature",()=>{
 const bytes=new Uint8Array(1024);bytes.set(new TextEncoder().encode("ftyp"),4);
 assert.equal(isValidMp4Bytes(bytes),true);
 assert.equal(isValidMp4Bytes(new TextEncoder().encode("<html>")),false);
});
