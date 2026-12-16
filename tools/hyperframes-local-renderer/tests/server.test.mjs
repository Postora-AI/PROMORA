import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp,readdir,rm,writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { createRendererServer } from "../http-server.mjs";
import { buildChildEnvironment } from "../process-env.mjs";
const TOKEN="test-token-that-is-at-least-thirty-two-characters", ORIGIN="https://promora.example";
const payload={title:"PROMORA API test",aspectRatio:"9:16",scenes:[{visual:"Safe scene",subtitle:"Subtitle",voiceover:"",durationSeconds:2}]};
async function withServer(render,run,tempRoot=tmpdir(),verifyOutput=async()=>{}) {
 const server=createRendererServer({token:TOKEN,allowedOrigin:ORIGIN,render,verifyOutput,port:0,tempRoot});await once(server,"listening");
 const address=server.address();try{await run("http://127.0.0.1:"+address.port);}finally{await new Promise(resolve=>server.close(resolve));}
}
const headers=(extra={})=>({authorization:"Bearer "+TOKEN,origin:ORIGIN,...extra});
test("child environment excludes secrets",()=>{const env=buildChildEnvironment({PATH:"/usr/bin",HOME:"/home/test",PROMORA_RENDER_TOKEN:"secret",GEMINI_API_KEY:"secret"});assert.equal(env.PATH,"/usr/bin");assert.equal(env.PROMORA_RENDER_TOKEN,undefined);assert.equal(env.GEMINI_API_KEY,undefined);assert.equal(env.DO_NOT_TRACK,"1");});
test("requires exact origin and 32+ token",()=>{for(const allowedOrigin of ["https://host/path","*","https://user:pass@host"])assert.throws(()=>createRendererServer({token:TOKEN,allowedOrigin,render:async()=>{}}),/exact allowed origin/);assert.throws(()=>createRendererServer({token:"short",allowedOrigin:ORIGIN,render:async()=>{}}),/32\+ character token/);});
test("requires bearer token",async()=>withServer(async()=>{},async base=>{const r=await fetch(base+"/health",{headers:{origin:ORIGIN}});assert.equal(r.status,401);}));
test("blocks foreign origin and handles exact preflight",async()=>withServer(async()=>{},async base=>{const b=await fetch(base+"/health",{headers:headers({origin:"https://bad.example"})});assert.equal(b.status,403);const p=await fetch(base+"/v1/render",{method:"OPTIONS",headers:{origin:ORIGIN}});assert.equal(p.status,204);assert.equal(p.headers.get("access-control-allow-origin"),ORIGIN);}));
test("rejects malformed JSON and empty scenes",async()=>withServer(async()=>{},async base=>{const m=await fetch(base+"/v1/render",{method:"POST",headers:headers({"content-type":"application/json"}),body:"{"});assert.equal(m.status,400);const e=await fetch(base+"/v1/render",{method:"POST",headers:headers({"content-type":"application/json"}),body:JSON.stringify({...payload,scenes:[]})});assert.equal(e.status,400);}));
test("returns bounded MP4 response",async()=>withServer(async({outputPath})=>writeFile(outputPath,Buffer.alloc(2048,1)),async base=>{const r=await fetch(base+"/v1/render",{method:"POST",headers:headers({"content-type":"application/json"}),body:JSON.stringify(payload)});assert.equal(r.status,200);assert.equal(r.headers.get("content-type"),"video/mp4");assert.equal((await r.arrayBuffer()).byteLength,2048);}));
test("cleans temporary files after failure",async()=>{const root=await mkdtemp(join(tmpdir(),"promora-test-"));try{await withServer(async()=>{throw new Error("render_timeout");},async base=>{const r=await fetch(base+"/v1/render",{method:"POST",headers:headers({"content-type":"application/json"}),body:JSON.stringify(payload)});assert.equal(r.status,500);},root);assert.deepEqual(await readdir(root),[]);}finally{await rm(root,{recursive:true,force:true});}});
