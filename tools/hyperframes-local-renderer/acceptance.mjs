import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, mkdir, rm, writeFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildComposition } from "./composition.mjs";
const ROOT = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const cliPath = join(dirname(require.resolve("hyperframes/package.json")), "bin", "hyperframes.mjs");
function run(command,args) {
 const r=spawnSync(command,args,{cwd:ROOT,encoding:"utf8",timeout:240000,maxBuffer:4*1024*1024});
 if(r.error) throw r.error;
 if(r.status!==0) throw new Error((r.stderr||r.stdout||"command failed").slice(-3000));
 return r.stdout||"";
}
async function main() {
 const [major,minor]=process.versions.node.split(".").map(Number);
 if(major<22||(major===22&&minor<19)) throw new Error("Node.js 22.19 or newer is required.");
 run(process.execPath,[cliPath,"browser","ensure"]);
 const doctor=JSON.parse(run(process.execPath,[cliPath,"doctor","--json"]));
 if(doctor.renderReady!==true) throw new Error("HyperFrames doctor reports renderer not ready.");
 const dir=await mkdtemp(join(tmpdir(),"promora-hf-"));
 try {
  const project=join(dir,"project"), output=join(dir,"acceptance.mp4");
  await mkdir(project,{mode:0o700});
  await writeFile(join(project,"index.html"),buildComposition({title:"PROMORA acceptance",aspectRatio:"9:16",scenes:[{visual:"Local render works",subtitle:"No paid API",voiceover:"",durationSeconds:2},{visual:"Verified MP4",subtitle:"On your device",voiceover:"",durationSeconds:2}]}),{mode:0o600});
  run(process.execPath,[cliPath,"check",project]);
  run(process.execPath,[cliPath,"render",project,"--output",output,"--fps","30","--quality","draft","--format","mp4"]);
  const st=await stat(output);
  if(st.size<1024||st.size>100*1024*1024) throw new Error("Invalid MP4 size.");
  const probe=JSON.parse(run("ffprobe",["-v","error","-show_entries","stream=codec_name,width,height:format=duration","-of","json",output]));
  const video=(probe.streams||[]).find(x=>x.width&&x.height), duration=Number(probe.format?.duration);
  if(!video||video.codec_name!=="h264"||video.width!==1080||video.height!==1920||duration<3||duration>6) throw new Error("MP4 validation failed.");
  process.stdout.write(JSON.stringify({status:"passed",codec:video.codec_name,width:video.width,height:video.height,durationSeconds:duration,bytes:st.size})+"\\n");
 } finally { await rm(dir,{recursive:true,force:true}); }
}
main().catch(e=>{process.stderr.write((e instanceof Error?e.message:"acceptance_failed")+"\\n");process.exitCode=1;});
