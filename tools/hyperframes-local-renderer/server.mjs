import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRendererServer } from "./http-server.mjs";

const ROOT = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const cliPackage = require.resolve("hyperframes/package.json");
const cliPath = join(dirname(cliPackage), "bin", "hyperframes.mjs");
const TOKEN = process.env.PROMORA_RENDER_TOKEN || "";
const ALLOWED_ORIGIN = process.env.PROMORA_ALLOWED_ORIGIN || "";
const PORT = Number(process.env.PROMORA_RENDER_PORT || 4318);
const RENDER_TIMEOUT_MS = 180_000;

const CHILD_ENV_KEYS = [
  "PATH", "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA",
  "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "TMPDIR",
  "XDG_CACHE_HOME", "XDG_CONFIG_HOME", "XDG_DATA_HOME",
  "LANG", "LC_ALL"
];

export function buildChildEnvironment(source = process.env) {
  const childEnv = Object.fromEntries(
    CHILD_ENV_KEYS.filter(key => typeof source[key] === "string" && source[key].length > 0)
      .map(key => [key, source[key]])
  );
  childEnv.HYPERFRAMES_NO_TELEMETRY = "1";
  childEnv.DO_NOT_TRACK = "1";
  return childEnv;
}

if (process.versions.node.split(".").map(Number)[0] < 22 ||
    (process.versions.node.split(".").map(Number)[0] === 22 &&
     Number(process.versions.node.split(".")[1]) < 19)) {
  throw new Error("Node.js 22.19 or newer is required.");
}

function runCli(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliPath, ...args], {
      cwd: ROOT,
      env: buildChildEnvironment(),
      stdio: ["ignore", "ignore", "pipe"],
      shell: false
    });
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      if (!settled) { settled = true; reject(new Error("render_timeout")); }
    }, RENDER_TIMEOUT_MS);
    child.stderr.on("data", chunk => { stderr = (stderr + chunk.toString()).slice(-4000); });
    child.on("error", error => {
      clearTimeout(timer);
      if (!settled) { settled = true; reject(new Error("renderer_start_failed: " + error.message)); }
    });
    child.on("close", code => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      if (code === 0) resolve();
      else {
        const diagnostic = stderr.slice(-1200)
          .replaceAll(ROOT, "<renderer>")
          .replace(/https?:\/\/\S+/g, "<url>")
          .replace(/Bearer\s+\S+/gi, "Bearer <redacted>")
          .replace(/[\u0000-\u001f\u007f]/g, " ");
        process.stderr.write(`[hyperframes] ${args[0]} failed (exit ${code}): ${diagnostic}\n`);
        reject(new Error("renderer_failed"));
      }
    });
  });
}


function verifyMp4({ outputPath, validated }) {
  return new Promise((resolve, reject) => {
    const child = spawn("ffprobe", [
      "-v", "error",
      "-show_entries", "stream=codec_name,width,height:format=duration",
      "-of", "json",
      outputPath
    ], { cwd: ROOT, env: buildChildEnvironment(), stdio: ["ignore", "pipe", "pipe"], shell: false });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      if (!settled) { settled = true; reject(new Error("output_probe_timeout")); }
    }, 15_000);
    child.stdout.on("data", chunk => { stdout = (stdout + chunk.toString()).slice(-20_000); });
    child.stderr.on("data", chunk => { stderr = (stderr + chunk.toString()).slice(-2_000); });
    child.on("error", error => {
      clearTimeout(timer);
      if (!settled) { settled = true; reject(new Error("output_probe_failed: " + error.message)); }
    });
    child.on("close", code => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      if (code !== 0) {
        const diagnostic = stderr.replaceAll(ROOT, "<renderer>").replace(/[\u0000-\u001f\u007f]/g, " ");
        process.stderr.write("[hyperframes] ffprobe failed: " + diagnostic.slice(-1000) + "\n");
        return reject(new Error("output_probe_failed"));
      }
      try {
        const probe = JSON.parse(stdout);
        const [width, height] = validated.dimensions;
        const video = (probe.streams || []).find(stream => stream.codec_name === "h264");
        const duration = Number(probe.format?.duration);
        if (!video || video.width !== width || video.height !== height ||
            !Number.isFinite(duration) || duration < validated.totalSeconds - 0.5 ||
            duration > validated.totalSeconds + 1) {
          return reject(new Error("invalid_render_output"));
        }
        resolve();
      } catch (error) {
        reject(error instanceof SyntaxError ? new Error("output_probe_invalid") : error);
      }
    });
  });
}

const server = createRendererServer({
  token: TOKEN,
  allowedOrigin: ALLOWED_ORIGIN,
  port: PORT,
  render: async ({ projectDir, outputPath }) => {
    await runCli(["check", projectDir]);
    await runCli(["render", projectDir, "--output", outputPath, "--fps", "30", "--quality", "standard", "--format", "mp4"]);
  },
  verifyOutput: verifyMp4
});

server.on("listening", () => {
  process.stdout.write(`PROMORA local renderer listening on http://127.0.0.1:${PORT}\n`);
});
