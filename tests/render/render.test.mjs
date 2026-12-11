// PROMORA FFmpeg render integration tests — REAL transcoding via the
// render service (server/render-service) with a real ffmpeg binary.
// Run: npm run test:render   (requires ffmpeg: FFMPEG_PATH, ffmpeg-static,
// PATH, or python imageio-ffmpeg; installs service deps if missing)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SVC_DIR = join(ROOT, 'server', 'render-service');
const PORT = 18787;
const BASE = `http://127.0.0.1:${PORT}`;
const SECRET = 'test-render-secret';
const work = mkdtempSync(join(tmpdir(), 'promora-render-test-'));

function findFfmpeg() {
  if (process.env.FFMPEG_PATH && existsSync(process.env.FFMPEG_PATH)) return process.env.FFMPEG_PATH;
  const stat = join(SVC_DIR, 'node_modules', 'ffmpeg-static', 'ffmpeg');
  if (existsSync(stat)) return stat;
  try {
    const p = execFileSync('python3', ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'], { encoding: 'utf8' }).trim();
    if (p && existsSync(p)) return p;
  } catch { /* ignore */ }
  return 'ffmpeg';
}
const FFMPEG = findFfmpeg();

let service;
before(async () => {
  if (!existsSync(join(SVC_DIR, 'node_modules', 'busboy'))) {
    execFileSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: SVC_DIR, stdio: 'inherit' });
  }
  service = spawn('node', ['server.mjs'], {
    cwd: SVC_DIR,
    env: { ...process.env, PORT: String(PORT), RENDER_SHARED_SECRET: SECRET, FFMPEG_PATH: FFMPEG },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  service.stderr.on('data', (d) => process.stderr.write(`[svc] ${d}`));
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${BASE}/health`);
      if (r.ok) return;
    } catch { /* wait */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('render service did not start');
});
after(() => { try { service?.kill('SIGKILL'); } catch { /* noop */ } });

function ffmpeg(args) {
  execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
}

function makeClips() {
  const a = join(work, 'clipA.mp4');
  const b = join(work, 'clipB.mp4');
  const m = join(work, 'music.wav');
  const long = join(work, 'clipLong.mp4');
  ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=3', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', a]);
  ffmpeg(['-f', 'lavfi', '-i', 'color=c=blue:size=640x360:rate=30:duration=3', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=3', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', b]);
  ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=660:duration=6', m]);
  ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=10', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=10', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', long]);
  return { a, b, m, long };
}

async function submit(spec, files, secret = SECRET) {
  const form = new FormData();
  form.append('spec', JSON.stringify(spec));
  for (const [name, path] of Object.entries(files)) {
    form.append(name, new Blob([readFileSync(path)]), name);
  }
  return fetch(`${BASE}/render`, { method: 'POST', headers: { 'X-Render-Secret': secret }, body: form });
}

async function pollJob(id, timeoutMs = 180000) {
  const start = Date.now();
  for (;;) {
    const r = await fetch(`${BASE}/jobs/${id}`, { headers: { 'X-Render-Secret': SECRET } });
    const j = await r.json();
    if (j.status === 'succeeded' || j.status === 'failed') return j;
    if (Date.now() - start > timeoutMs) throw new Error(`job ${id} timed out (last status ${j.status})`);
    await new Promise((res) => setTimeout(res, 700));
  }
}

test('ffmpeg binary is real and service is healthy', async () => {
  const out = execFileSync(FFMPEG, ['-version'], { encoding: 'utf8' });
  assert.match(out, /ffmpeg version/);
  const h = await (await fetch(`${BASE}/health`)).json();
  assert.equal(h.ok, true);
  assert.equal(h.configured, true);
});

test('MP4 render: trim + fade transition + filter + overlay + captions + music, probe-validated', async () => {
  const { a, b, m } = makeClips();
  const spec = {
    format: 'mp4', resolution: '720p',
    clips: [
      { file: 'clip0', trim_start: 0.5, trim_end: 2.5 },
      { file: 'clip1', trim_start: 0, trim_end: 2 },
    ],
    settings: {
      transition: 'fade', aspect_ratio: '16:9',
      filter: { brightness: 0.1, contrast: 1.05, saturation: 1.1 },
      text_overlay: { text: 'Launch Film', position: 'bottom-center', font_size: 36, color: 'white' },
      caption_style: { position: 'bottom', font_size: 28, color: 'white' },
      audio_volume: 0.8, music_volume: 0.3, muted: false,
    },
    captions: [{ start: 0.2, end: 1.2, text: 'Hello render' }],
  };
  const res = await submit(spec, { clip0: a, clip1: b, music: m });
  assert.equal(res.status, 202, await res.clone().text().catch(() => ''));
  const { job_id } = await res.json();
  const job = await pollJob(job_id);
  assert.equal(job.status, 'succeeded', JSON.stringify(job.error));
  assert.equal(job.probe.video_codec, 'h264');
  assert.equal(job.probe.height, 720);
  assert.equal(job.probe.width, 1280);
  assert.equal(job.probe.has_audio, true);
  assert.ok(Math.abs(job.probe.duration - 3.5) < 0.8, `duration ${job.probe.duration} expected ~3.5`);
  const fileRes = await fetch(`${BASE}/jobs/${job_id}/file`, { headers: { 'X-Render-Secret': SECRET } });
  assert.equal(fileRes.status, 200);
  const bytes = new Uint8Array(await fileRes.arrayBuffer());
  assert.equal(bytes[4], 0x66); assert.equal(bytes[5], 0x74); assert.equal(bytes[6], 0x79); assert.equal(bytes[7], 0x70); // ftyp => real MP4
});

test('WebM render: genuine VP9, never mislabeled', async () => {
  const { a } = makeClips();
  const spec = {
    format: 'webm', resolution: '720p',
    clips: [{ file: 'clip0', trim_start: 0, trim_end: 1.5 }],
    settings: { transition: 'none', aspect_ratio: '16:9' },
    captions: [],
  };
  const res = await submit(spec, { clip0: a });
  assert.equal(res.status, 202);
  const { job_id } = await res.json();
  const job = await pollJob(job_id);
  assert.equal(job.status, 'succeeded', JSON.stringify(job.error));
  assert.ok(['vp9', 'vp8'].includes(job.probe.video_codec), job.probe.video_codec);
  assert.equal(job.probe.height, 720);
  const fileRes = await fetch(`${BASE}/jobs/${job_id}/file`, { headers: { 'X-Render-Secret': SECRET } });
  const bytes = new Uint8Array(await fileRes.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 4)], [0x1a, 0x45, 0xdf, 0xa3]); // EBML => real WebM
});

test('auth + validation: wrong secret 401, missing file 400', async () => {
  const { a } = makeClips();
  const spec = { format: 'mp4', resolution: '720p', clips: [{ file: 'clip0' }], settings: {}, captions: [] };
  const bad = await submit(spec, { clip0: a }, 'wrong-secret');
  assert.equal(bad.status, 401);
  const missing = await submit({ ...spec, clips: [{ file: 'clip9' }] }, { clip0: a });
  assert.equal(missing.status, 400);
});

test('cancellation: DELETE stops a running render', async () => {
  const { long } = makeClips();
  const spec = {
    format: 'webm', resolution: '1080p',
    clips: [{ file: 'clip0', trim_start: 0, trim_end: 10 }],
    settings: { transition: 'none', aspect_ratio: '16:9' },
    captions: [],
  };
  const res = await submit(spec, { clip0: long });
  assert.equal(res.status, 202);
  const { job_id } = await res.json();
  await new Promise((r) => setTimeout(r, 600));
  const del = await fetch(`${BASE}/jobs/${job_id}`, { method: 'DELETE', headers: { 'X-Render-Secret': SECRET } });
  assert.equal(del.status, 200);
  const job = await pollJob(job_id, 30000);
  assert.equal(job.status, 'failed');
  assert.equal(job.error, 'cancelled');
});
