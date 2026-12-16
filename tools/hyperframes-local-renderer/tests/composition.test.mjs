import test from "node:test";
import assert from "node:assert/strict";
import { buildComposition, validateRenderRequest } from "../composition.mjs";
const valid={title:"PROMORA launch",aspectRatio:"9:16",scenes:[{visual:"A better way to plan",subtitle:"Create more",voiceover:"Welcome",durationSeconds:5},{visual:"Publish with confidence",subtitle:"Stay consistent",voiceover:"",durationSeconds:4}]};
test("validates bounded storyboard",()=>{const r=validateRenderRequest(valid);assert.equal(r.totalSeconds,9);assert.deepEqual(r.dimensions,[1080,1920]);});
test("escapes user-controlled text",()=>{const html=buildComposition({...valid,title:"<script>x</script>",scenes:[{...valid.scenes[0],visual:"<img src=x>"}]});assert.match(html,/&lt;script&gt;/);assert.match(html,/&lt;img src=x&gt;/);assert.doesNotMatch(html,/<script\b/i);});
test("rejects invalid aspect ratio and duration",()=>{assert.throws(()=>validateRenderRequest({...valid,aspectRatio:"4:3"}),/invalid_aspect_ratio/);assert.throws(()=>validateRenderRequest({...valid,scenes:[{...valid.scenes[0],durationSeconds:1}]}),/invalid_scene_duration/);});
test("rejects overlong video",()=>{assert.throws(()=>validateRenderRequest({...valid,scenes:Array.from({length:8},()=>({...valid.scenes[0],durationSeconds:12}))}),/duration_limit_exceeded/);});
test("rejects oversized text and empty scene arrays",()=>{assert.throws(()=>validateRenderRequest({...valid,scenes:[{...valid.scenes[0],visual:"x".repeat(281)}]}),/invalid_scene_text/);assert.throws(()=>validateRenderRequest({...valid,scenes:[]}),/invalid_scenes/);});
