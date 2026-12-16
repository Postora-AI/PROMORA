import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { buildComposition } from "./composition.mjs";

const require = createRequire(import.meta.url);
const cliPackage = require.resolve("@hyperframes/cli/package.json");
const cliPath = join(dirname(cliPackage), "bin", "hyperframes.mjs");
const workDir = await mkdtemp(join(tmpdir(), "promora-hyperframes-smoke-"));
const projectDir = join(workDir, "project");
const outputPath = join(workDir, "smoke.mp4");

function run(command, args) {
  const result = spawnSync(command, args, { encoding: "utf8", timeout: 240_000, maxBuffer: 4 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || "").slice(-3000);
    throw new Error(`${command} ${args.join(" ")} failed (exit ${result.status}):\n${detail}`);
  }
  return result.stdout;
}

try {
  run("ffmpeg", ["-version"]);
  await mkdir(projectDir, { recursive: true });
  const html = buildComposition({
    title: "PROMORA render acceptance",
    aspectRatio: "9:16",
    scenes: [{ visual: "Real MP4 render verified", subtitle: "Local free renderer smoke test", voiceover: "", durationSeconds: 2 }]
  });
  await writeFile(join(projectDir, "index.html"), html);
  run(process.execPath, [cliPath, "check", projectDir]);
  run(process.execPath, [cliPath, "render", projectDir, "--output", outputPath, "--fps", "30", "--quality", "standard", "--format", "mp4"]);
  const file = await stat(outputPath);
  if (!file.isFile() || file.size < 1024 || file.size > 100 * 1024 * 1024) throw new Error("MP4 file size is outside the allowed range.");
  const probe = JSON.parse(run("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_name,width,height", "-of", "json", outputPath]));
  const video = probe.streams?.find(stream => stream.codec_name === "h264" && stream.width === 1080 && stream.height === 1920);
  const duration = Number(probe.format?.duration);
  if (!video || !Number.isFinite(duration) || duration < 1.5 || duration > 3.5) {
    throw new Error("MP4 verification failed: expected H.264 1080x1920 video of approximately 2 seconds.");
  }
  process.stdout.write(JSON.stringify({ status: "passed", bytes: file.size, codec: video.codec_name, width: video.width, height: video.height, durationSeconds: duration }) + "\n");
} finally {
  await rm(workDir, { recursive: true, force: true });
}
