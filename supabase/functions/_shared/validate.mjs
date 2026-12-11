// Pure validation helpers for PROMORA generation Edge Functions.
// No Deno/Node-specific APIs — unit-tested under Node (tests/functions).

export const MAX_VIDEO_BYTES = 200 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 50 * 1024 * 1024;

export const ASPECT_RATIO_LABELS = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'];
export const VIDEO_DURATIONS = [10, 15];
export const VIDEO_RESOLUTIONS = ['240p', '480p', '720p', '1080p'];
export const RENDER_RESOLUTIONS = ['720p', '1080p'];

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
export function isUuid(v) { return typeof v === 'string' && UUID_RE.test(v); }

export function parseAspectRatio(label) {
  if (typeof label !== 'string') return null;
  const m = label.match(/^(\d+):(\d+)$/);
  if (!m) return null;
  const w = Number(m[1]), h = Number(m[2]);
  if (!w || !h) return null;
  return { w, h, label: `${w}:${h}` };
}

export function isAllowedAspect(label) {
  const p = parseAspectRatio(label);
  return Boolean(p && ASPECT_RATIO_LABELS.includes(p.label));
}

/** Pixel size for an aspect label with the long edge at `longEdge` (even numbers). */
export function aspectToPixels(label, longEdge = 1024) {
  const p = parseAspectRatio(label);
  if (!p) return null;
  const scale = longEdge / Math.max(p.w, p.h);
  const even = (n) => Math.max(2, Math.round(n / 2) * 2);
  return { width: even(p.w * scale), height: even(p.h * scale) };
}

export function resolutionHeight(label) {
  const m = typeof label === 'string' && label.match(/^(\d+)p$/);
  return m ? Number(m[1]) : null;
}

/**
 * Sniff the real container/format from magic bytes. Never trust a file
 * extension or provider-claimed content type for stored outputs.
 * Returns one of: mp4 | webm | png | jpeg | mp3 | wav | ogg | unknown
 */
export function sniffMedia(bytes) {
  if (!bytes || bytes.length < 12) return 'unknown';
  // MP4/MOV: size(4) + 'ftyp' at offset 4
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) return 'mp4';
  // WebM/Matroska EBML header 1A 45 DF A3
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'webm';
  // PNG
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  // JPEG
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  // WebP: RIFF....WEBP
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'webp';
  // WAV
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45) return 'wav';
  // Ogg
  if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) return 'ogg';
  // MP3: ID3 tag or MPEG frame sync
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) return 'mp3';
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return 'mp3';
  return 'unknown';
}

export const CONTAINER_EXT = { mp4: 'mp4', webm: 'webm', png: 'png', jpeg: 'jpg', webp: 'webp' };
export const CONTAINER_TYPE = {
  mp4: 'video/mp4', webm: 'video/webm', png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg',
};

/**
 * Normalize a video-provider create/poll response.
 * Accepts: {url} (sync complete), {id|job_id, status} (async), nested
 * {data:{...}}. Returns {state:'succeeded',url} | {state:'pending',providerJobId}
 * | {state:'failed',error} | {state:'unknown'}.
 */
export function parseVideoProviderResponse(json) {
  if (!json || typeof json !== 'object') return { state: 'unknown' };
  const d = (json.data && typeof json.data === 'object') ? json.data : json;
  const url = d.url || d.video_url || d.output_url || (Array.isArray(d.urls) ? d.urls[0] : null);
  const status = String(d.status || d.state || '').toLowerCase();
  const providerJobId = d.id || d.job_id || d.generation_id || null;
  if (url && (status === '' || status === 'succeeded' || status === 'completed' || status === 'done' || status === 'ready')) {
    return { state: 'succeeded', url: String(url) };
  }
  if (status === 'failed' || status === 'error' || status === 'cancelled' || status === 'canceled') {
    return { state: 'failed', error: String(d.error?.message || d.error || 'provider generation failed') };
  }
  if (providerJobId || status === 'pending' || status === 'processing' || status === 'queued' || status === 'running') {
    return { state: 'pending', providerJobId: providerJobId ? String(providerJobId) : null };
  }
  if (url) return { state: 'succeeded', url: String(url) };
  return { state: 'unknown' };
}

/**
 * Normalize an image-provider response ({data:[{b64_json|url}]} OpenAI-style
 * or {url|image_url|b64_json} direct). Returns {b64} | {url} | null.
 */
export function parseImageProviderResponse(json) {
  if (!json || typeof json !== 'object') return null;
  const first = Array.isArray(json.data) ? json.data[0] : json;
  if (!first || typeof first !== 'object') return null;
  if (typeof first.b64_json === 'string' && first.b64_json.length > 0) return { b64: first.b64_json };
  const url = first.url || first.image_url;
  if (typeof url === 'string' && url.length > 0) return { url };
  if (typeof json.b64_json === 'string' && json.b64_json.length > 0) return { b64: json.b64_json };
  if (typeof json.url === 'string' && json.url.length > 0) return { url: json.url };
  return null;
}

/** Reject non-https or clearly-private provider result URLs (basic SSRF guard). */
export function isSafeProviderUrl(u) {
  let url;
  try { url = new URL(String(u)); } catch { return false; }
  if (url.protocol !== 'https:') return false;
  const h = url.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return false;
  if (/^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.)/.test(h)) return false;
  return true;
}

export function validateDuration(v) {
  const n = Number(v);
  return VIDEO_DURATIONS.includes(n) ? n : null;
}

export function validateResolution(v, allowed) {
  return allowed.includes(v) ? v : null;
}

// ---------------------------------------------------------- request input --
export const MAX_PROMPT_CHARS = 2000;
export const MAX_INSTRUCTION_CHARS = 1000;
export const MAX_RENDER_CLIPS = 12;
export const MAX_RENDER_CAPTIONS = 200;

/** Trim + length-cap free text. Returns {ok:true,value} or {ok:false,error}. */
export function sanitizeText(v, max, label = 'text') {
  const value = String(v ?? '').trim();
  if (!value) return { ok: false, error: `${label} is required.` };
  if (value.length > max) return { ok: false, error: `${label} exceeds ${max} characters.` };
  return { ok: true, value };
}

export function validateVideoBody(body) {
  const prompt = sanitizeText(body?.prompt, MAX_PROMPT_CHARS, 'prompt');
  if (!prompt.ok) return prompt;
  const duration = validateDuration(body?.duration_sec ?? body?.durationSeconds ?? 15);
  if (!duration) return { ok: false, error: 'duration_sec must be 10 or 15.' };
  const aspectRatio = String(body?.aspect_ratio || body?.aspectRatio || '9:16');
  if (!isAllowedAspect(aspectRatio)) return { ok: false, error: `Unsupported aspect ratio "${aspectRatio}".` };
  return { ok: true, value: { prompt: prompt.value, duration, aspectRatio } };
}

export function validateImageGenerationBody(body) {
  const prompt = sanitizeText(body?.prompt, MAX_PROMPT_CHARS, 'prompt');
  if (!prompt.ok) return prompt;
  const aspectRatio = String(body?.aspect_ratio || body?.aspectRatio || '1:1');
  if (!isAllowedAspect(aspectRatio)) return { ok: false, error: `Unsupported aspect ratio "${aspectRatio}".` };
  const style = body?.style == null ? '' : String(body.style).trim();
  if (style.length > 80) return { ok: false, error: 'style exceeds 80 characters.' };
  return { ok: true, value: { prompt: prompt.value, aspectRatio, style } };
}

export function validateImageBody(body) {
  const instruction = sanitizeText(body?.prompt || body?.instruction, MAX_INSTRUCTION_CHARS, 'prompt (editing instruction)');
  if (!instruction.ok) return instruction;
  const aspectRatio = String(body?.aspect_ratio || body?.aspectRatio || '1:1');
  if (!isAllowedAspect(aspectRatio)) return { ok: false, error: `Unsupported aspect ratio "${aspectRatio}".` };
  return { ok: true, value: { instruction: instruction.value, aspectRatio } };
}

export function validateRenderBody(body) {
  const format = String(body?.format || 'mp4').toLowerCase();
  if (format !== 'mp4' && format !== 'webm') return { ok: false, error: 'format must be "mp4" or "webm".' };
  const resolution = validateResolution(String(body?.resolution || '720p'), RENDER_RESOLUTIONS);
  if (!resolution) return { ok: false, error: 'resolution must be 720p or 1080p.' };
  const clips = Array.isArray(body?.clips) ? body.clips : [];
  if (clips.length === 0) return { ok: false, error: 'At least one clip is required.' };
  if (clips.length > MAX_RENDER_CLIPS) return { ok: false, error: `At most ${MAX_RENDER_CLIPS} clips per render.` };
  for (let i = 0; i < clips.length; i++) {
    const ts = Number(clips[i]?.trim_start ?? clips[i]?.trimStart ?? 0);
    const te = clips[i]?.trim_end ?? clips[i]?.trimEnd;
    if (!Number.isFinite(ts) || ts < 0) return { ok: false, error: `clips[${i}].trim_start must be >= 0.` };
    if (te != null && (!Number.isFinite(Number(te)) || Number(te) <= ts)) {
      return { ok: false, error: `clips[${i}].trim_end must be greater than trim_start.` };
    }
  }
  const captions = Array.isArray(body?.captions) ? body.captions : [];
  if (captions.length > MAX_RENDER_CAPTIONS) return { ok: false, error: `At most ${MAX_RENDER_CAPTIONS} caption cues per render.` };
  for (const c of captions) {
    if (!Number.isFinite(Number(c?.start)) || !Number.isFinite(Number(c?.end)) || Number(c.end) <= Number(c.start)) {
      return { ok: false, error: 'Every caption cue needs end > start.' };
    }
  }
  return { ok: true, value: { format, resolution, clipCount: clips.length } };
}

/**
 * A private Storage object key must be rooted at the exact owning workspace.
 * Reject traversal, empty path segments, backslashes, and foreign prefixes.
 */
export function isWorkspaceStorageKey(storageKey, workspaceId) {
  if (!isUuid(workspaceId) || typeof storageKey !== 'string') return false;
  if (!storageKey.startsWith(`${workspaceId}/`) || storageKey.includes('\\')) return false;
  const segments = storageKey.split('/');
  return segments.length >= 2 && segments.every((part) => part !== '' && part !== '.' && part !== '..');
}
