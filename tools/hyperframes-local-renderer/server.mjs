import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, mkdir, readFile, rm, writeFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import { buildComposition, validateRenderRequest } from "./composition.mjs";

const ROOT = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const cliPackage = require.resolve("@hyperframes/cli/package.json");
const cliPath = join(dirname(cliPackage), "bin", "hyperframes.mjs");
const HOST = "127.0.0.1";
const PORT = Number(process.env.PROMORA_RENDER_PORT || 4318);
const TOKEN = process.env.PROMORA_RENDER_TOKEN || "";
const ALLOWED_ORIGIN = process.env.PROMORA_ALLOWED_ORIGIN || "";
const MAX_BODY_BYTES = 64 * 1024;
const MAX_OUTPUT_BYTES = 100 * 1024 * 1024;
const RENDER_TIMEOUT_MS = 180_000;
let rendering = false;

if (process.versions.node.split(".").map(Number)[0] < 22 ||
    (process.versions.node.split(".").map(Number)[0] === 22 &&
     Number(process.versions.node.split(".")[1]) < 19)) {
  throw new Error("Node.js 22.19 or newer is required.");
}
if (TOKEN.length < 32) throw new Error("Set PROMORA_RENDER_TOKEN to a random value of at least 32 characters.");
if (!ALLOWED_ORIGIN || !/^https?:\/\//.test(ALLOWED_ORIGIN)) {
  throw new Error("Set PROMORA_ALLOWED_ORIGIN to the exact PROMORA app origin. Wildcards are not accepted.");
}
if (!Number.isInteger(PORT) || PORT < 1024 || PORT > 65535) throw new Error("Invalid PROMORA_RENDER_PORT.");

function sendJson(response, status, value, origin) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...(origin === ALLOWED_ORIGIN ? {
      "access-control-allow-origin": ALLOWED_ORIGIN,
      "vary": "Origin"
    } : {})
  });
  response.end(JSON.stringify(value));
}

function authorized(request) {
  const header = request.headers.authorization || "";
  const supplied = Buffer.from(header.startsWith("Bearer ") ? header.slice(7) : "");
  const expected = Buffer.from(TOKEN);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

async function readJson(request) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > MAX_BODY_BYTES) throw new TypeError("request_too_large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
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
      else reject(new Error("renderer_failed: " + stderr.slice(-1200)));
    });
  });
}

const server = createServer(async (request, response) => {
  const origin = request.headers.origin || "";
  if (request.method === "OPTIONS") {
    if (origin !== ALLOWED_ORIGIN) return sendJson(response, 403, { error: "origin_not_allowed" });
    response.writeHead(204, {
      "access-control-allow-origin": ALLOWED_ORIGIN,
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "Authorization, Content-Type",
      "access-control-max-age": "300",
      "vary": "Origin"
    });
    return response.end();
  }
  if (origin && origin !== ALLOWED_ORIGIN) return sendJson(response, 403, { error: "origin_not_allowed" });
  if (!authorized(request)) return sendJson(response, 401, { error: "unauthorized" }, origin);

  if (request.method === "GET" && request.url === "/health") {
    return sendJson(response, 200, { ok: true, renderer: "hyperframes-local", rendering }, origin);
  }
  if (request.method !== "POST" || request.url !== "/v1/render") {
    return sendJson(response, 404, { error: "not_found" }, origin);
  }
  if (rendering) return sendJson(response, 429, { error: "renderer_busy" }, origin);
  rendering = true;
  let jobDir;
  try {
    const raw = await readJson(request);
    const validated = validateRenderRequest(raw);
    jobDir = await mkdtemp(join(tmpdir(), "promora-hyperframes-"));
    const projectDir = join(jobDir, "project");
    const outputDir = join(jobDir, "output");
    await mkdir(projectDir, { mode: 0o700 });
    await mkdir(outputDir, { mode: 0o700 });
    await writeFile(join(projectDir, "index.html"), buildComposition(validated), { mode: 0o600 });
    const outputPath = join(outputDir, randomUUID() + ".mp4");

    await runCli(["check", projectDir]);
    await runCli(["render", projectDir, "--output", outputPath, "--fps", "30", "--quality", "standard", "--format", "mp4"]);

    const outputStats = await stat(outputPath);
    if (!outputStats.isFile() || outputStats.size < 1024 || outputStats.size > MAX_OUTPUT_BYTES) {
      throw new Error("invalid_render_output");
    }
    const video = await readFile(outputPath);
    response.writeHead(200, {
      "content-type": "video/mp4",
      "content-length": String(video.length),
      "content-disposition": 'attachment; filename="promora-video.mp4"',
      "cache-control": "no-store",
      ...(origin === ALLOWED_ORIGIN ? { "access-control-allow-origin": ALLOWED_ORIGIN, "vary": "Origin" } : {})
    });
    response.end(video);
  } catch (error) {
    const message = error instanceof Error ? error.message : "render_failed";
    const known = /^(invalid_|request_too_large|duration_limit|renderer_busy)/.test(message);
    if (!response.headersSent) sendJson(response, known ? 400 : 500, { error: known ? message : "render_failed" }, origin);
    else response.destroy();
  } finally {
    rendering = false;
    if (jobDir) await rm(jobDir, { recursive: true, force: true }).catch(() => {});
  }
});

server.listen(PORT, HOST, () => {
  process.stdout.write(`PROMORA local renderer listening on http://${HOST}:${PORT}\n`);
});
