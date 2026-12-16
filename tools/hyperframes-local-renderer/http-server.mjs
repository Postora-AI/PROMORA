import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, rm, writeFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { buildComposition, validateRenderRequest } from "./composition.mjs";

const MAX_BODY_BYTES = 64 * 1024;
const MAX_OUTPUT_BYTES = 100 * 1024 * 1024;

export function createRendererServer({ token, allowedOrigin, render, verifyOutput = async () => {}, port = 0, host = "127.0.0.1", tempRoot = tmpdir() }) {
  if (typeof token !== "string" || token.length < 32) throw new Error("A 32+ character token is required.");
  let parsedOrigin;
  try { parsedOrigin = new URL(allowedOrigin); }
  catch { throw new Error("An exact allowed origin is required."); }
  if (typeof allowedOrigin !== "string" || !["http:", "https:"].includes(parsedOrigin.protocol) ||
      parsedOrigin.origin !== allowedOrigin || parsedOrigin.username || parsedOrigin.password) {
    throw new Error("An exact allowed origin is required.");
  }
  if (typeof render !== "function") throw new Error("A renderer function is required.");
  if (host !== "127.0.0.1") throw new Error("The renderer must bind to loopback only.");
  let rendering = false;

  function sendJson(response, status, value, origin) {
    response.writeHead(status, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...(origin === allowedOrigin ? { "access-control-allow-origin": allowedOrigin, "vary": "Origin" } : {})
    });
    response.end(JSON.stringify(value));
  }

  function authorized(request) {
    const header = request.headers.authorization || "";
    const supplied = Buffer.from(header.startsWith("Bearer ") ? header.slice(7) : "");
    const expected = Buffer.from(token);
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
    try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
    catch { throw new TypeError("invalid_json"); }
  }

  const server = createServer(async (request, response) => {
    const origin = request.headers.origin || "";
    if (request.method === "OPTIONS") {
      if (origin !== allowedOrigin) return sendJson(response, 403, { error: "origin_not_allowed" });
      response.writeHead(204, {
        "access-control-allow-origin": allowedOrigin,
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "Authorization, Content-Type",
        "access-control-max-age": "300",
        "cache-control": "no-store",
        "vary": "Origin"
      });
      return response.end();
    }
    if (origin && origin !== allowedOrigin) return sendJson(response, 403, { error: "origin_not_allowed" });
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
      const validated = validateRenderRequest(await readJson(request));
      jobDir = await mkdtemp(join(tempRoot, "promora-hyperframes-"));
      const projectDir = join(jobDir, "project");
      const outputDir = join(jobDir, "output");
      await mkdir(projectDir, { mode: 0o700 });
      await mkdir(outputDir, { mode: 0o700 });
      await writeFile(join(projectDir, "index.html"), buildComposition(validated), { mode: 0o600 });
      const outputPath = join(outputDir, randomUUID() + ".mp4");
      await render({ projectDir, outputPath, validated });
      const outputStats = await stat(outputPath);
      if (!outputStats.isFile() || outputStats.size < 1024 || outputStats.size > MAX_OUTPUT_BYTES) {
        throw new Error("invalid_render_output");
      }
      await verifyOutput({ outputPath, validated });
      const video = await readFile(outputPath);
      response.writeHead(200, {
        "content-type": "video/mp4",
        "content-length": String(video.length),
        "content-disposition": 'attachment; filename="promora-video.mp4"',
        "cache-control": "no-store",
        ...(origin === allowedOrigin ? { "access-control-allow-origin": allowedOrigin, "vary": "Origin" } : {})
      });
      response.end(video);
    } catch (error) {
      const message = error instanceof Error ? error.message : "render_failed";
      // Only client-input validation errors are 400; renderer/output verification
      // failures (including invalid_render_output) are server-side 500s.
      const known = /^(invalid_(request|title|aspect_ratio|scenes|scene|scene_text|scene_duration)|request_too_large|duration_limit_exceeded|renderer_busy)$/.test(message);
      const status = known || message === "invalid_json" ? 400 : 500;
      // Complete cleanup before the client observes the failure response.
      if (jobDir) {
        await rm(jobDir, { recursive: true, force: true }).catch(() => {});
        jobDir = undefined;
      }
      if (!response.headersSent) sendJson(response, status, { error: known || message === "invalid_json" ? message : "render_failed" }, origin);
      else response.destroy();
    } finally {
      rendering = false;
      if (jobDir) await rm(jobDir, { recursive: true, force: true }).catch(() => {});
    }
  });
  // Bound idle/slow HTTP clients so a local request cannot hold the single render slot indefinitely.
  server.requestTimeout = 30_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 5_000;
  server.maxRequestsPerSocket = 10;
  server.listen(port, host);
  return server;
}
