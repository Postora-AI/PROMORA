import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, mkdir, readFile, rm, writeFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildComposition } from "./composition.mjs";

const ROOT = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const cliPackage = require.resolve("hyperframes/package.json");
const cliPath = join(dirname(cliPackage), "bin", "hyperframes.mjs");
const MAX_OUTPUT_BYTES = 100 * 1024 * 1024;

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 2 * 1024 * 1024,
    ...options
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || "").trim().slice(-3000);
    throw new Error(`${command} ${args.join(" ")} failed (exit ${result.status}): ${detail}`);
  }
  return result.stdout || "";
}

function runCli(args, options = {}) {
  return run(process.execPath, [cliPath, ...args], options);
}

function runProjectCheck(projectDir) {
  const result = spawnSync(process.execPath, [cliPath, "check", projectDir, "--json"], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 240_000,
    maxBuffer: 4 * 1024 * 1024
  });
  if (result.error) throw result.error;
  let report;
  try { report = JSON.parse(result.stdout || ""); }
  catch {
    throw new Error("HyperFrames check did not return valid JSON: " + (result.stderr || "").slice(-2000));
  }
  if (result.status !== 0 || report.ok !== true) {
    const details = JSON.stringify(report).slice(0, 6000);
    throw new Error("HyperFrames project check failed: " + details);
  }
  return report;
}

async function main() {
  const major = Number(process.versions.node.split(".")[0]);
  const minor = Number(process.versions.node.split(".")[1]);
  if (major < 22 || (major === 22 && minor < 19)) {
    throw new Error("Node.js 22.19 or newer is required.");
  }

  // Prepare the exact pinned browser before checking renderer readiness.
  runCli(["browser", "ensure"]);
  const doctorOutput = runCli(["doctor", "--json"]);
  let doctor;
  try { doctor = JSON.parse(doctorOutput); }
  catch { throw new Error("HyperFrames doctor did not return valid JSON."); }
  if (doctor.renderReady !== true) {
    const failed = (doctor.checks || [])
      .filter(check => check.ok === false && check.optional !== true)
      .map(check => `${check.name}: ${check.detail || check.hint || "not ready"}`);
    throw new Error("HyperFrames renderer is not ready: " + (failed.join("; ") || "see doctor --json output"));
  }

  const jobDir = await mkdtemp(join(tmpdir(), "promora-hyperframes-acceptance-"));
  try {
    const projectDir = join(jobDir, "project");
    const outputPath = join(jobDir, "acceptance.mp4");
    await mkdir(projectDir, { mode: 0o700 });
    const html = buildComposition({
      title: "PROMORA local render acceptance",
      aspectRatio: "9:16",
      scenes: [
        { visual: "Local rendering works", subtitle: "No paid API or cloud renderer", voiceover: "", durationSeconds: 2 },
        { visual: "Your video, your device", subtitle: "Verified MP4 output", voiceover: "", durationSeconds: 2 }
      ]
    });
    await writeFile(join(projectDir, "index.html"), html, { mode: 0o600 });

    const checkReport = runProjectCheck(projectDir);
    process.stdout.write(JSON.stringify({ check: "passed", ok: checkReport.ok }) + "\n");
    runCli(["render", projectDir, "--output", outputPath, "--fps", "30", "--quality", "draft", "--format", "mp4"]);

    const outputStats = await stat(outputPath);
    if (!outputStats.isFile() || outputStats.size < 1024 || outputStats.size > MAX_OUTPUT_BYTES) {
      throw new Error("Rendered MP4 size is outside the accepted 1 KiB–100 MiB range.");
    }
    const probeOutput = run("ffprobe", [
      "-v", "error",
      "-show_entries", "stream=codec_name,width,height:format=duration,size",
      "-of", "json",
      outputPath
    ]);
    const probe = JSON.parse(probeOutput);
    const video = (probe.streams || []).find(stream => stream.width && stream.height);
    const duration = Number(probe.format?.duration);
    if (!video || video.codec_name !== "h264" || video.width !== 1080 || video.height !== 1920 ||
        !Number.isFinite(duration) || duration < 3 || duration > 6 ||
        Number(probe.format?.size) !== outputStats.size) {
      throw new Error("MP4 verification failed: expected H.264 1080x1920 video with 3–6 seconds duration.");
    }
    process.stdout.write(JSON.stringify({
      status: "passed",
      codec: video.codec_name,
      width: video.width,
      height: video.height,
      durationSeconds: Number(duration.toFixed(2)),
      bytes: outputStats.size
    }, null, 2) + "\n");
  } finally {
    await rm(jobDir, { recursive: true, force: true });
  }
}

main().catch(error => {
  process.stderr.write((error instanceof Error ? error.message : "acceptance_failed") + "\n");
  process.exitCode = 1;
});
