// PROMORA render service — genuine server-side FFmpeg transcoding.
// POST /render (multipart: spec JSON + clip files + optional music)
// GET  /jobs/:id          status / progress / probe
// GET  /jobs/:id/file     rendered output (only when succeeded)
// DELETE /jobs/:id        cancel a running render
// Auth: X-Render-Secret header must match RENDER_SHARED_SECRET.
// FFmpeg binary resolution: FFMPEG_PATH -> ffmpeg-static -> PATH "ffmpeg".
// FFprobe: FFPROBE_PATH -> ffprobe-static -> PATH "ffprobe" -> ffmpeg -i parse.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import Busboy from 'busboy';
import { safeUploadFilename } from './input-safety.mjs';

const require = createRequire(import.meta.url);
const PORT = Number(process.env.PORT || 8787);
const SECRET = process.env.RENDER_SHARED_SECRET || '';
const WORK_ROOT = join(tmpdir(), 'promora-render');
mkdirSync(WORK_ROOT, { recursive: true });

function resolveBinary(envName, moduleName, fallback) {
  if (process.env[envName]) return process.env[envName];
  try {
    const p = require(moduleName);
    const path = typeof p === 'string' ? p : p?.path;
    if (path && existsSync(path)) return path;
  } catch { /* optional */ }
  return fallback;
}
const FFMPEG = resolveBinary('FFMPEG_PATH', 'ffmpeg-static', 'ffmpeg');
const FFPROBE = (() => {
  if (process.env.FFPROBE_PATH) return process.env.FFPROBE_PATH;
  try {
    const p = require('ffprobe-static');
    const path = p?.path || join(p?.__dirname || '', 'bin', process.platform === 'win32' ? 'win32' : process.platform, process.arch === 'arm64' ? 'arm64' : 'x64', 'ffprobe');
    if (existsSync(path)) return path;
  } catch { /* fall through */ }
  return 'ffprobe';
})();

function findFont() {
  if (process.env.RENDER_FONT_PATH && existsSync(process.env.RENDER_FONT_PATH)) return process.env.RENDER_FONT_PATH;
  const roots = ['/usr/share/fonts', '/usr/local/share/fonts'];
  const found = [];
  const walk = (dir, depth) => {
    if (depth > 4) return;
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (/\.ttf$/i.test(e.name)) found.push(p);
    }
  };
  for (const r of roots) walk(r, 0);
  return found.find((f) => /DejaVuSans\.ttf$/i.test(f)) || found[0] || null;
}
const FONT = findFont();

const jobs = new Map();
const MAX_TOTAL_UPLOAD_BYTES = 512 * 1024 * 1024; // 512 MiB across clips + optional music

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    if (opts.onStderr) child.stderr.on('data', (d) => opts.onStderr(d.toString()));
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve({ stdout, stderr }) : reject(new Error(`${cmd} exited ${code}: ${stderr.slice(-1200)}`))));
    if (opts.registerChild) opts.registerChild(child);
  });
}

async function probeFile(file) {
  try {
    const { stdout } = await run(FFPROBE, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]);
    const j = JSON.parse(stdout);
    const v = (j.streams || []).find((s) => s.codec_type === 'video');
    const a = (j.streams || []).find((s) => s.codec_type === 'audio');
    return {
      container: j.format?.format_name || null,
      duration: Number(j.format?.duration) || 0,
      video_codec: v?.codec_name || null,
      audio_codec: a?.codec_name || null,
      has_audio: Boolean(a),
      width: v?.width || null,
      height: v?.height || null,
    };
  } catch {
    // Fallback: parse `ffmpeg -i` stderr (used only when no ffprobe exists).
    try {
      await run(FFMPEG, ['-hide_banner', '-i', file]);
    } catch (e) {
      const text = String(e.message || '');
      const dur = text.match(/Duration: (\d+):(\d+):([\d.]+)/);
      const stream = text.match(/Video: (\S+)[^,]*, (\d+)x(\d+)/);
      const audio = text.match(/Audio: (\S+)/);
      return {
        container: /matroska|webm/i.test(text) ? 'webm' : 'mp4',
        duration: dur ? Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]) : 0,
        video_codec: stream ? stream[1].replace(',', '') : null,
        audio_codec: audio ? audio[1].replace(',', '') : null,
        has_audio: Boolean(audio),
        width: stream ? Number(stream[2]) : null,
        height: stream ? Number(stream[3]) : null,
      };
    }
    throw new Error('ffprobe failed');
  }
}

function validateProbe(probe, format, expectedHeight) {
  const errors = [];
  if (!probe || !probe.video_codec) errors.push('no video stream in output');
  if (format === 'mp4') {
    if (probe.video_codec !== 'h264') errors.push(`mp4 video codec is ${probe.video_codec}, expected h264`);
    if (!/mp4|mov/.test(probe.container || '')) errors.push(`mp4 container mismatch (${probe.container})`);
  } else {
    if (!['vp9', 'vp8'].includes(probe.video_codec)) errors.push(`webm video codec is ${probe.video_codec}, expected vp9/vp8`);
    if (!/webm/.test(probe.container || '')) errors.push(`webm container mismatch (${probe.container})`);
  }
  if (expectedHeight && probe.height !== expectedHeight) errors.push(`height ${probe.height} != requested ${expectedHeight}`);
  if (!(probe.duration > 0.5)) errors.push(`duration ${probe.duration}s too short`);
  return errors;
}

function escDrawtext(s) {
  return String(s ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/:/g, '\\:')
    .replace(/\n/g, ' ')
    .replace(/%/g, '\\%')
    .slice(0, 300);
}

function posXY(position, fontsize) {
  const m = {
    'top-left': ['16', '16'],
    'top-center': ['(w-text_w)/2', '16'],
    'top-right': ['w-text_w-16', '16'],
    'center': ['(w-text_w)/2', '(h-text_h)/2'],
    'bottom-left': ['16', `h-text_h-${16 + fontsize}`],
    'bottom-center': ['(w-text_w)/2', `h-text_h-${16 + fontsize}`],
    'bottom-right': ['w-text_w-16', `h-text_h-${16 + fontsize}`],
    'top': ['(w-text_w)/2', '24'],
    'bottom': ['(w-text_w)/2', `h-text_h-${24 + fontsize}`],
  };
  return m[position] || m['bottom-center'];
}

const XFADE_MAP = { fade: 'fade', slide: 'slideleft', zoom: 'fade' };

async function buildAndRun(job, spec, files, musicFile) {
  const dir = job.dir;
  const warnings = [];
  const format = spec.format;
  const targetH = spec.resolution === '1080p' ? 1080 : 720;
  const settings = spec.settings || {};
  const captions = Array.isArray(spec.captions) ? spec.captions.slice(0, 200) : [];
  const transition = XFADE_MAP[settings.transition] || null;
  const XDUR = 0.5;

  // Probe inputs: durations, audio presence, first-clip aspect.
  const probes = [];
  for (const c of spec.clips) probes.push(await probeFile(join(dir, files[c.file])));
  const first = probes[0];
  let aspectW = first.width || 9, aspectH = first.height || 16;
  if (settings.aspect_ratio && /^\d+:\d+$/.test(settings.aspect_ratio)) {
    [aspectW, aspectH] = settings.aspect_ratio.split(':').map(Number);
  }
  const targetW = Math.max(2, Math.round((targetH * aspectW / aspectH) / 2) * 2);

  const durations = spec.clips.map((c, i) => {
    const start = Math.max(0, Number(c.trim_start) || 0);
    const end = c.trim_end != null ? Number(c.trim_end) : probes[i].duration;
    return Math.max(0.1, (Number.isFinite(end) ? end : probes[i].duration) - start);
  });
  const useXfade = transition && spec.clips.length > 1;
  const totalDur = durations.reduce((a, b) => a + b, 0) - (useXfade ? (spec.clips.length - 1) * XDUR : 0);

  const args = ['-hide_banner', '-loglevel', 'info', '-y'];
  spec.clips.forEach((c) => args.push('-i', join(dir, files[c.file])));
  let nextInput = spec.clips.length;
  const silentInputs = [];
  probes.forEach((p, i) => {
    if (!p.has_audio) { silentInputs.push(i); args.push('-f', 'lavfi', '-i', `anullsrc=channel_layouts=stereo:sample_rate=48000`); }
  });
  const silentIndex = new Map(silentInputs.map((clipIdx, k) => [clipIdx, spec.clips.length + k]));
  let musicIndex = -1;
  if (musicFile) { musicIndex = nextInput + silentInputs.length; args.push('-i', join(dir, musicFile)); }

  const f = settings.filter || {};
  const eqOpts = [];
  if (f.brightness && f.brightness !== 1) eqOpts.push(`brightness=${f.brightness}`);
  if (f.contrast && f.contrast !== 1) eqOpts.push(`contrast=${f.contrast}`);
  if (f.saturation && f.saturation !== 1) eqOpts.push(`saturation=${f.saturation}`);
  const eqParts = eqOpts.length ? [`eq=${eqOpts.join(':')}`] : [];

  const fc = [];
  spec.clips.forEach((c, i) => {
    const start = Math.max(0, Number(c.trim_start) || 0);
    const end = c.trim_end != null ? Number(c.trim_end) : null;
    const trim = `trim=start=${start}${end != null ? `:end=${end}` : ''}`;
    const chain = [trim, 'setpts=PTS-STARTPTS', 'fps=30',
      `scale=${targetW}:${targetH}:force_original_aspect_ratio=increase`, `crop=${targetW}:${targetH}`,
      'setsar=1', 'format=yuv420p', ...eqParts].join(',');
    fc.push(`[${i}:v]${chain}[v${i}]`);
    const aSrc = probes[i].has_audio ? `${i}:a` : `${silentIndex.get(i)}:a`;
    const aTrim = `atrim=start=${start}${end != null ? `:end=${end}` : ''}`;
    fc.push(`[${aSrc}]${aTrim},asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`);
  });

  let vLabel;
  if (useXfade) {
    let cur = 'v0', offset = durations[0] - XDUR;
    for (let i = 1; i < spec.clips.length; i++) {
      const out = i === spec.clips.length - 1 ? 'vcat' : `vx${i}`;
      fc.push(`[${cur}][v${i}]xfade=transition=${transition}:duration=${XDUR}:offset=${offset.toFixed(3)}[${out}]`);
      cur = out;
      offset += durations[i] - XDUR;
    }
    vLabel = 'vcat';
  } else if (spec.clips.length > 1) {
    fc.push(`${spec.clips.map((_, i) => `[v${i}]`).join('')}concat=n=${spec.clips.length}:v=1:a=0[vcat]`);
    vLabel = 'vcat';
  } else vLabel = 'v0';

  // Text overlay + burned captions (drawtext chained).
  let curV = vLabel, step = 0;
  const drawChain = (text, fontsize, color, position, enable) => {
    const [x, y] = posXY(position, fontsize);
    const out = `vt${step++}`;
    let filter = `drawtext=`;
    if (FONT) filter += `fontfile=${FONT}:`;
    filter += `text='${escDrawtext(text)}':fontsize=${fontsize}:fontcolor=${color}:x=${x}:y=${y}:box=1:boxcolor=black@0.35:boxborderw=8`;
    if (enable) filter += `:enable='${enable}'`;
    fc.push(`[${curV}]${filter}[${out}]`);
    curV = out;
  };
  if (!FONT && (settings.text_overlay?.text || captions.length)) {
    warnings.push('text_overlay_skipped_no_font');
  }
  if (FONT && settings.text_overlay?.text) {
    const o = settings.text_overlay;
    drawChain(o.text, Number(o.font_size) || 36, o.color || 'white', o.position || 'bottom-center', null);
  }
  if (FONT) {
    const cs = settings.caption_style || {};
    const csize = Number(cs.font_size) || Math.round(28 * targetH / 720);
    for (const cue of captions) {
      if (!cue.text?.trim()) continue;
      const enable = `between(t,${Math.max(0, Number(cue.start) || 0)},${Math.max(Number(cue.end) || 0, (Number(cue.start) || 0) + 0.05)})`;
      drawChain(cue.text, csize, cs.color || 'white', cs.position || 'bottom', enable);
    }
  }

  // Audio chain.
  const muted = settings.muted === true;
  const origVol = settings.audio_volume != null ? Number(settings.audio_volume) : 1;
  const musicVol = settings.music_volume != null ? Number(settings.music_volume) : 0.35;
  let aLabel = null;
  if (!muted) {
    if (useXfade) {
      let cur = 'a0';
      for (let i = 1; i < spec.clips.length; i++) {
        const out = i === spec.clips.length - 1 ? 'acat' : `ax${i}`;
        fc.push(`[${cur}][a${i}]acrossfade=d=${XDUR}[${out}]`);
        cur = out;
      }
      aLabel = 'acat';
    } else if (spec.clips.length > 1) {
      fc.push(`${spec.clips.map((_, i) => `[a${i}]`).join('')}concat=n=${spec.clips.length}:v=0:a=1[acat]`);
      aLabel = 'acat';
    } else aLabel = 'a0';

    if (musicFile) {
      fc.push(`[${musicIndex}:a]atrim=0:${totalDur.toFixed(3)},asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${musicVol}[mus]`);
      fc.push(`[${aLabel}][mus]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[aout]`);
      aLabel = 'aout';
    } else if (origVol !== 1) {
      fc.push(`[${aLabel}]volume=${origVol}[aout]`);
      aLabel = 'aout';
    }
  }

  const outName = `output.${format}`;
  args.push('-filter_complex', fc.join(';'), '-map', `[${curV}]`);
  if (aLabel) args.push('-map', `[${aLabel}]`);
  if (format === 'mp4') {
    args.push('-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p');
    if (aLabel) args.push('-c:a', 'aac', '-b:a', '160k');
    args.push('-movflags', '+faststart');
  } else {
    args.push('-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '30', '-deadline', 'good', '-cpu-used', '2', '-pix_fmt', 'yuv420p');
    if (aLabel) args.push('-c:a', 'libopus', '-b:a', '128k');
  }
  args.push('-r', '30', join(dir, outName));

  job.status = 'running';
  if (process.env.RENDER_DEBUG) console.error('FFMPEG ARGS:', JSON.stringify(args));
  await run(FFMPEG, args, {
    registerChild: (child) => { job.child = child; },
    onStderr: (text) => {
      const m = text.match(/time=(\d+):(\d+):([\d.]+)/g);
      if (m) {
        const last = m[m.length - 1].match(/time=(\d+):(\d+):([\d.]+)/);
        const t = Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]);
        job.progress = totalDur > 0 ? Math.min(0.99, t / totalDur) : 0;
      }
    },
  });

  const probe = await probeFile(join(dir, outName));
  const errors = validateProbe(probe, format, targetH);
  if (errors.length) throw new Error(`Rendered output failed validation: ${errors.join('; ')}`);
  job.probe = probe;
  job.warnings = warnings;
  job.outputFile = outName;
  job.status = 'succeeded';
  job.progress = 1;
}

function purgeOldJobs() {
  const ttlMs = Number(process.env.RENDER_JOB_TTL_MIN || 30) * 60 * 1000;
  const now = Date.now();
  for (const [id, job] of jobs) {
    if ((job.status === 'succeeded' || job.status === 'failed') && now - job.createdAt > ttlMs) {
      try { rmSync(job.dir, { recursive: true, force: true }); } catch { /* noop */ }
      jobs.delete(id);
    }
  }
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function authorized(req) {
  if (!SECRET) return false;
  return (req.headers['x-render-secret'] || '') === SECRET;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  try {
    if (url.pathname === '/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, ffmpeg: FFMPEG, ffprobe: FFPROBE, font: Boolean(FONT), configured: Boolean(SECRET) });
    }
    if (!SECRET) return sendJson(res, 503, { code: 'renderer_not_configured', message: 'RENDER_SHARED_SECRET is not set on the render service.' });
    if (!authorized(req)) return sendJson(res, 401, { code: 'unauthorized', message: 'Invalid render secret.' });

    if (url.pathname === '/render' && req.method === 'POST') {
      purgeOldJobs();
      const jobId = randomUUID();
      const dir = join(WORK_ROOT, jobId);
      mkdirSync(dir, { recursive: true });
      const files = {};
      let musicFile = null;
      let spec = null;
      const bb = Busboy({ headers: req.headers, limits: { fileSize: 200 * 1024 * 1024, files: 16, fields: 4 } });
      const writes = [];
      let totalUploadBytes = 0;
      let uploadError = null;
      bb.on('field', (name, val) => { if (name === 'spec') { try { spec = JSON.parse(val); } catch { spec = null; } } });
      bb.on('file', (name, stream) => {
        const safe = safeUploadFilename(name);
        if (!safe || files[name]) {
          uploadError = new Error('Unexpected or duplicate upload field.');
          stream.resume();
          return;
        }
        const dest = join(dir, safe);
        files[name] = safe;
        if (name === 'music') musicFile = safe;
        const ws = require('node:fs').createWriteStream(dest);
        writes.push(new Promise((resolve, reject) => {
          let settled = false;
          const fail = (err) => { if (!settled) { settled = true; reject(err); } };
          stream.on('data', (chunk) => {
            totalUploadBytes += chunk.length;
            if (totalUploadBytes > MAX_TOTAL_UPLOAD_BYTES) {
              stream.unpipe(ws);
              stream.resume();
              ws.destroy();
              fail(new Error(`total upload exceeds ${MAX_TOTAL_UPLOAD_BYTES} bytes`));
            }
          });
          stream.pipe(ws);
          ws.on('finish', () => { if (!settled) { settled = true; resolve(); } });
          ws.on('error', fail);
          stream.on('error', fail);
          stream.on('limit', () => fail(new Error(`file ${name} exceeds size limit`)));
        }));
      });
      bb.on('finish', async () => {
        try {
          await Promise.all(writes);
          if (uploadError) throw uploadError;
          if (!spec || !Array.isArray(spec.clips) || spec.clips.length === 0 || spec.clips.length > 12) {
            throw new Error('spec.clips must contain 1-12 clips');
          }
          if (!['mp4', 'webm'].includes(spec.format)) throw new Error('spec.format must be mp4 or webm');
          if (!['720p', '1080p'].includes(spec.resolution)) throw new Error('spec.resolution must be 720p or 1080p');
          for (const c of spec.clips) {
            if (!files[c.file]) throw new Error(`missing uploaded file for ${c.file}`);
            const ts = Number(c.trim_start ?? 0), te = c.trim_end != null ? Number(c.trim_end) : null;
            if (!Number.isFinite(ts) || ts < 0 || (te != null && (!Number.isFinite(te) || te <= ts))) throw new Error(`invalid trim range for ${c.file}`);
          }
          const job = { id: jobId, dir, status: 'queued', progress: 0, createdAt: Date.now(), child: null, probe: null, error: null, warnings: [] };
          jobs.set(jobId, job);
          sendJson(res, 202, { job_id: jobId });
          buildAndRun(job, spec, files, musicFile).catch((e) => {
            if (job.status !== 'failed') { job.status = 'failed'; job.error = String(e?.message || e).slice(0, 1500); }
          });
        } catch (e) {
          try { rmSync(dir, { recursive: true, force: true }); } catch { /* noop */ }
          if (!res.headersSent) sendJson(res, 400, { code: 'bad_render_request', message: String(e?.message || e) });
        }
      });
      bb.on('error', (e) => { if (!res.headersSent) sendJson(res, 400, { code: 'bad_multipart', message: String(e?.message || e) }); });
      req.pipe(bb);
      return;
    }

    const m = url.pathname.match(/^\/jobs\/([^/]+)(\/file)?$/);
    if (m && req.method === 'GET') {
      const job = jobs.get(m[1]);
      if (!job) return sendJson(res, 404, { code: 'job_not_found', message: 'Unknown render job.' });
      if (m[2]) {
        if (job.status !== 'succeeded' || !job.outputFile) return sendJson(res, 409, { code: 'not_ready', message: `Render is ${job.status}.` });
        const filePath = join(job.dir, job.outputFile);
        res.writeHead(200, { 'Content-Type': job.outputFile.endsWith('.webm') ? 'video/webm' : 'video/mp4', 'Content-Length': statSync(filePath).size });
        require('node:fs').createReadStream(filePath).pipe(res);
        return;
      }
      return sendJson(res, 200, { job_id: job.id, status: job.status, progress: job.progress, probe: job.probe, warnings: job.warnings, error: job.error });
    }

    if (m && req.method === 'DELETE') {
      const job = jobs.get(m[1]);
      if (!job) return sendJson(res, 404, { code: 'job_not_found', message: 'Unknown render job.' });
      if (job.status === 'running' || job.status === 'queued') {
        if (job.child) { try { job.child.kill('SIGTERM'); } catch { /* noop */ } }
        job.status = 'failed';
        job.error = 'cancelled';
      }
      return sendJson(res, 200, { job_id: job.id, status: job.status, error: job.error });
    }

    return sendJson(res, 404, { code: 'not_found', message: 'Unknown route.' });
  } catch (e) {
    return sendJson(res, 500, { code: 'internal_error', message: String(e?.message || e) });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`promora-render-service listening on ${PORT} (ffmpeg=${FFMPEG}, ffprobe=${FFPROBE}, font=${FONT || 'none'}, secret=${SECRET ? 'set' : 'MISSING'})`);
});
