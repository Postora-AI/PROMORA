import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRendererServer } from "./http-server.mjs";

const ROOT = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const cliPackage = require.resolve("@hyperframes/cli/package.json");
const cliPath = join(dirname(cliPackage), "bin", "hyperframes.mjs");
const TOKEN = process.env.PROMORA_RENDER_TOKEN || "";
const ALLOWED_ORIGIN = process.env.PROMORA_ALLOWED_ORIGIN || "";
const PORT = Number(process.env.PROMORA_RENDER_PORT || 4318);
const RENDER_TIMEOUT_MS = 180_000;

if (process.versions.node.split(".").map(Number)[0] < 22 ||
    (process.versions.node.split(".").map(Number)[0] === 22 &&
     Number(process.versions.node.split(".")[1]) < 19)) {
  throw new Error("Node.js 22.19 or newer is required.");
}

function runCli(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliPath, ...args], {
      cwd: ROOT,
      env: { ...process.env, HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1" },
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

const server = createRendererServer({
  token: TOKEN,
  allowedOrigin: ALLOWED_ORIGIN,
  port: PORT,
  render: async ({ projectDir, outputPath }) => {
    await runCli(["check", projectDir]);
    await runCli(["render", projectDir, "--output", outputPath, "--fps", "30", "--quality", "standard", "--format", "mp4"]);
  }
});

server.on("listening", () => {
  process.stdout.write(`PROMORA local renderer listening on http://127.0.0.1:${PORT}\n`);
});
