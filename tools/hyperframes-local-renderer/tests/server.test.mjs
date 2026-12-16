import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { createRendererServer } from "../http-server.mjs";
import { buildChildEnvironment } from "../process-env.mjs";

const TOKEN = "test-token-that-is-at-least-thirty-two-characters";
const ORIGIN = "https://promora.example";
test("renderer child processes receive a minimal environment without PROMORA secrets", () => {
  const childEnv = buildChildEnvironment({
    PATH: "/usr/bin",
    HOME: "/home/test",
    PROMORA_RENDER_TOKEN: "do-not-inherit-this-secret",
    PROMORA_ALLOWED_ORIGIN: "https://promora.example",
    GEMINI_API_KEY: "must-not-leak",
    UNRELATED_SECRET: "must-not-leak"
  });
  assert.equal(childEnv.PATH, "/usr/bin");
  assert.equal(childEnv.HOME, "/home/test");
  assert.equal(childEnv.HYPERFRAMES_NO_TELEMETRY, "1");
  assert.equal(childEnv.DO_NOT_TRACK, "1");
  assert.equal("PROMORA_RENDER_TOKEN" in childEnv, false);
  assert.equal("PROMORA_ALLOWED_ORIGIN" in childEnv, false);
  assert.equal("GEMINI_API_KEY" in childEnv, false);
  assert.equal("UNRELATED_SECRET" in childEnv, false);
});

const payload = {
  title: "PROMORA API test",
  aspectRatio: "9:16",
  scenes: [{ visual: "A safe scene", subtitle: "Subtitle", voiceover: "", durationSeconds: 2 }]
};

async function withServer(render, run, tempRoot = tmpdir(), verifyOutput = async () => {}) {
  const server = createRendererServer({ token: TOKEN, allowedOrigin: ORIGIN, render, verifyOutput, port: 0, tempRoot });
  await once(server, "listening");
  const address = server.address();
  try { await run(`http://127.0.0.1:${address.port}`); }
  finally { await new Promise(resolve => server.close(resolve)); }
}

function headers(extra = {}) {
  return { authorization: `Bearer ${TOKEN}`, origin: ORIGIN, ...extra };
}

test("requires a canonical origin with no path, wildcard, or credentials", () => {
  const invalidOrigins = [
    "https://promora.example/path",
    "https://promora.example/",
    "*",
    "https://user:password@promora.example"
  ];
  for (const allowedOrigin of invalidOrigins) {
    assert.throws(
      () => createRendererServer({ token: TOKEN, allowedOrigin, render: async () => {} }),
      /exact allowed origin/
    );
  }
});

test("rejects missing and incorrect bearer tokens", async () => {
  await withServer(async () => {}, async base => {
    const missing = await fetch(base + "/health", { headers: { origin: ORIGIN } });
    assert.equal(missing.status, 401);
    assert.equal(missing.headers.get("cache-control"), "no-store");
    const wrong = await fetch(base + "/health", { headers: headers({ authorization: "Bearer wrong" }) });
    assert.equal(wrong.status, 401);
  });
});

test("rejects disallowed origins and answers exact-origin preflight", async () => {
  await withServer(async () => {}, async base => {
    const blocked = await fetch(base + "/health", { headers: headers({ origin: "https://attacker.invalid" }) });
    assert.equal(blocked.status, 403);
    const preflight = await fetch(base + "/v1/render", {
      method: "OPTIONS",
      headers: { origin: ORIGIN, "access-control-request-method": "POST" }
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), ORIGIN);
    assert.equal(preflight.headers.get("cache-control"), "no-store");
    const blockedPreflight = await fetch(base + "/v1/render", {
      method: "OPTIONS", headers: { origin: "https://attacker.invalid" }
    });
    assert.equal(blockedPreflight.status, 403);
  });
});

test("rejects malformed and oversized JSON with no-store errors", async () => {
  await withServer(async () => {}, async base => {
    const malformed = await fetch(base + "/v1/render", {
      method: "POST", headers: headers({ "content-type": "application/json" }), body: "{"
    });
    assert.equal(malformed.status, 400);
    assert.equal((await malformed.json()).error, "invalid_json");
    assert.equal(malformed.headers.get("cache-control"), "no-store");

    const oversized = await fetch(base + "/v1/render", {
      method: "POST", headers: headers({ "content-type": "application/json" }), body: " ".repeat(65 * 1024)
    });
    assert.equal(oversized.status, 400);
    assert.equal((await oversized.json()).error, "request_too_large");
  });
});

test("rejects invalid scene limits before invoking renderer", async () => {
  let calls = 0;
  await withServer(async () => { calls++; }, async base => {
    const response = await fetch(base + "/v1/render", {
      method: "POST", headers: headers({ "content-type": "application/json" }),
      body: JSON.stringify({ ...payload, scenes: [] })
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "invalid_scenes");
    assert.equal(calls, 0);
  });
});

test("returns a bounded MP4 response with no-store headers", async () => {
  await withServer(async ({ outputPath }) => {
    await writeFile(outputPath, Buffer.alloc(2048, 1));
  }, async base => {
    const response = await fetch(base + "/v1/render", {
      method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify(payload)
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "video/mp4");
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal((await response.arrayBuffer()).byteLength, 2048);
  });
});

test("rejects overlapping render requests while one render is active", async () => {
  let release;
  let started;
  const began = new Promise(resolve => { started = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  await withServer(async ({ outputPath }) => {
    started();
    await gate;
    await writeFile(outputPath, Buffer.alloc(2048, 2));
  }, async base => {
    const first = fetch(base + "/v1/render", {
      method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify(payload)
    });
    await began;
    const second = await fetch(base + "/v1/render", {
      method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify(payload)
    });
    assert.equal(second.status, 429);
    assert.equal((await second.json()).error, "renderer_busy");
    release();
    const firstResponse = await first;
    assert.equal(firstResponse.status, 200);
    await firstResponse.arrayBuffer();
  });
});

test("cleans temporary render files after a renderer failure", async () => {
  const tempRoot = await mkdtemp(join(tmpdir(), "promora-api-test-"));
  try {
    await withServer(async () => { throw new Error("render_timeout"); }, async base => {
      const response = await fetch(base + "/v1/render", {
        method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify(payload)
      });
      assert.equal(response.status, 500);
      assert.equal((await response.json()).error, "render_failed");
      assert.equal(response.headers.get("cache-control"), "no-store");
    }, tempRoot);
    assert.deepEqual(await readdir(tempRoot), []);
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test("does not return an MP4 rejected by the output verifier", async () => {
  await withServer(async ({ outputPath }) => {
    await writeFile(outputPath, Buffer.alloc(2048, 3));
  }, async base => {
    const response = await fetch(base + "/v1/render", {
      method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify(payload)
    });
    assert.equal(response.status, 500);
    assert.equal((await response.json()).error, "render_failed");
    assert.equal(response.headers.get("cache-control"), "no-store");
  }, tmpdir(), async ({ validated }) => {
    assert.equal(validated.totalSeconds, 2);
    throw new Error("invalid_render_output");
  });
});
