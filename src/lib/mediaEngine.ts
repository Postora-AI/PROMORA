// PROMORA browser media engine — REAL in-browser rendering/export/STT.
// - Export renders the timeline to a canvas and records it with
//   MediaRecorder (WebM always; MP4 only when the browser can genuinely
//   encode MP4 — a WebM blob is NEVER renamed to .mp4).
// - Captions come from (a) a configured server STT endpoint, or
//   (b) the browser's own SpeechRecognition (microphone hears playback),
//   or (c) manual editing. Captions are never invented from prompts.
// - Generation / AI edit / STT / server rendering call Supabase Edge
//   Functions (ai-video-generate, ai-image-edit, ai-stt-transcribe,
//   ai-render) — provider keys exist only in Edge Function env, never in
//   browser code. Unconfigured functions = honest error, never faked
//   output. See docs/MEDIA_INFRASTRUCTURE.md.
// - Uploads go to the private Supabase 'media' bucket under
//   <workspace_id>/… when a backend + workspace are available.

import { supabase, supabaseConfigured } from './supabase';
import {
  aspectDims, buildFilter, captionAtTime, effectiveClipDuration, idempotencyKey, mediaId,
  type CaptionCue, type EditorSettings, type VideoClip, type VideoProject,
} from './media';

/** Server media Edge Functions are reachable only with a configured
 *  Supabase backend. Provider credentials live in Edge Function env. */
export const serverMediaReady: boolean = supabaseConfigured;

export class ProviderNotConfiguredError extends Error {
  constructor(what: string) {
    super(`${what} is not connected: deploy the Supabase Edge Functions with provider credentials configured server-side (see docs/MEDIA_INFRASTRUCTURE.md) — PROMORA will not fake ${what} output.`);
    this.name = 'ProviderNotConfiguredError';
  }
}

export class ExportUnsupportedError extends Error {
  constructor(msg: string) { super(msg); this.name = 'ExportUnsupportedError'; }
}

// ---------------------------------------------------------------- probes ---
export function probeVideo(url: string): Promise<{ duration: number; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.preload = 'metadata'; v.muted = true; v.src = url;
    v.onloadedmetadata = () => resolve({ duration: v.duration || 0, width: v.videoWidth, height: v.videoHeight });
    v.onerror = () => reject(new Error('Could not read this video file (unsupported codec or corrupt data).'));
  });
}

export function probeAudio(url: string): Promise<{ duration: number }> {
  return new Promise((resolve, reject) => {
    const a = document.createElement('audio');
    a.preload = 'metadata'; a.src = url;
    a.onloadedmetadata = () => resolve({ duration: a.duration || 0 });
    a.onerror = () => reject(new Error('Could not read this audio file.'));
  });
}

// ------------------------------------------------------------- export ------
export interface ExportOptions {
  project: VideoProject;
  format: 'webm' | 'mp4';
  heightPx: 720 | 1080;
  musicUrl?: string; // object URL of uploaded background music
  signal?: AbortSignal;
  onProgress?: (fraction: number, label: string) => void;
}

export interface ExportResult {
  blob: Blob;
  mimeType: string;
  format: 'webm' | 'mp4';
  durationSec: number;
  validation: { sizeOk: boolean; durationOk: boolean; mimeOk: boolean; notes: string[] };
}

function pickMime(format: 'webm' | 'mp4'): string {
  const candidates = format === 'mp4'
    ? ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4']
    : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  for (const c of candidates) {
    try { if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c)) return c; } catch { /* ignore */ }
  }
  if (format === 'mp4') {
    throw new ExportUnsupportedError(
      'This browser cannot encode MP4 video. Use WebM export here, or connect the server transcoder (FFmpeg) for MP4 — PROMORA never renames WebM to MP4.');
  }
  return '';
}

export function mp4RecordingSupported(): boolean {
  try { return typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/mp4'); }
  catch { return false; }
}

function loadVideoEl(src: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.src = src; v.muted = false; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
    v.onloadeddata = () => resolve(v);
    v.onerror = () => reject(new Error('A clip could not be loaded for export (missing file or unsupported codec).'));
  });
}

function drawCover(ctx: CanvasRenderingContext2D, v: HTMLVideoElement, W: number, H: number, zoom = 1, dx = 0) {
  const vw = v.videoWidth || 16, vh = v.videoHeight || 9;
  const scale = Math.max(W / vw, H / vh) * zoom;
  const dw = vw * scale, dh = vh * scale;
  ctx.drawImage(v, (W - dw) / 2 + dx, (H - dh) / 2, dw, dh);
}

function drawOverlayText(ctx: CanvasRenderingContext2D, settings: EditorSettings, W: number, H: number) {
  const o = settings.overlay;
  if (!o.text.trim()) return;
  const scale = H / 720;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, o.opacity));
  ctx.font = `700 ${Math.round(o.fontSize * scale)}px Inter, Arial, sans-serif`;
  ctx.fillStyle = o.color;
  ctx.textBaseline = 'middle';
  const pad = 24 * scale;
  let x = W / 2, align: CanvasTextAlign = 'center';
  if (o.position.includes('left')) { x = pad; align = 'left'; }
  if (o.position.includes('right')) { x = W - pad; align = 'right'; }
  let y = H / 2;
  if (o.position.startsWith('top')) y = pad + 12 * scale;
  if (o.position.startsWith('bottom')) y = H - pad - 12 * scale;
  ctx.textAlign = align;
  ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = 6 * scale;
  ctx.fillText(o.text, x, y, W - pad * 2);
  ctx.restore();
}

function drawCaption(ctx: CanvasRenderingContext2D, settings: EditorSettings, cues: CaptionCue[], t: number, W: number, H: number) {
  const cue = captionAtTime(cues, t);
  if (!cue) return;
  const st = settings.captionStyle;
  const scale = H / 720;
  const fs = Math.round(st.fontSize * scale);
  ctx.save();
  ctx.font = `700 ${fs}px "${st.fontFamily}", Arial, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const maxW = W * 0.86;
  const words = cue.text.split(/\s+/).filter(Boolean);
  const lines: string[] = []; let line = '';
  for (const w of words) {
    const trial = line ? `${line} ${w}` : w;
    if (ctx.measureText(trial).width > maxW && line) { lines.push(line); line = w; } else line = trial;
  }
  if (line) lines.push(line);
  const lineH = fs * 1.35;
  const blockH = lineH * lines.length + 14 * scale;
  let y = H - 28 * scale - blockH / 2;
  if (st.position === 'top') y = 28 * scale + blockH / 2;
  if (st.position === 'center') y = H / 2;
  if (st.background) {
    const widest = Math.max(...lines.map(l => ctx.measureText(l).width), 0);
    ctx.fillStyle = st.backgroundColor;
    ctx.globalAlpha = 0.78;
    const bx = W / 2 - widest / 2 - 14 * scale, bw = widest + 28 * scale;
    const by = y - blockH / 2;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, blockH, 10 * scale);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = st.color;
  lines.forEach((l, i) => ctx.fillText(l, W / 2, y - blockH / 2 + lineH * (i + 0.5)));
  ctx.restore();
}

export async function renderExport(opts: ExportOptions): Promise<ExportResult> {
  const { project, format, heightPx, musicUrl, signal, onProgress } = opts;
  const ready = project.clips.filter(c => c.status === 'ready' && c.srcUrl);
  if (!ready.length) throw new Error('No ready clips to export. Add or generate clips first.');
  const total = ready.reduce((a, c) => a + effectiveClipDuration(c), 0);
  if (total <= 0) throw new Error('Timeline duration is zero — check clip trims.');

  const mimeType = pickMime(format);
  const { w: W, h: H } = aspectDims(project.aspectRatio, heightPx);
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available in this browser.');

  onProgress?.(0.02, 'Loading clips…');
  const els = new Map<string, HTMLVideoElement>();
  for (const c of ready) els.set(c.id, await loadVideoEl(c.srcUrl as string));

  // --- audio graph (best effort; video-only fallback stays honest) --------
  const notes: string[] = [];
  let audioDest: MediaStreamAudioDestinationNode | null = null;
  let actx: AudioContext | null = null;
  const musicEl = musicUrl ? new Audio(musicUrl) : null;
  if (musicEl) { musicEl.loop = true; }
  try {
    actx = new AudioContext();
    audioDest = actx.createMediaStreamDestination();
    const master = actx.createGain(); master.gain.value = 1; master.connect(audioDest);
    const og = actx.createGain();
    og.gain.value = project.settings.preserveOriginalAudio && !project.settings.originalMuted ? project.settings.originalVolume : 0;
    og.connect(master);
    for (const c of ready) {
      const src = actx.createMediaElementSource(els.get(c.id) as HTMLVideoElement);
      src.connect(og);
    }
    if (musicEl) {
      const ms = actx.createMediaElementSource(musicEl);
      const mg = actx.createGain();
      mg.gain.value = project.settings.musicMuted ? 0 : project.settings.musicVolume;
      ms.connect(mg); mg.connect(master);
    }
    await actx.resume();
  } catch {
    notes.push('Audio graph unavailable for one or more sources (browser/CORS limit) — exported video may be silent. Uploaded local files and same-origin clips record audio normally.');
    audioDest = null;
  }

  const canvasStream = canvas.captureStream(30);
  const tracks = [...canvasStream.getVideoTracks()];
  if (audioDest) tracks.push(...audioDest.stream.getAudioTracks());
  const stream = new MediaStream(tracks);
  const rec = new MediaRecorder(stream, {
    mimeType: mimeType || undefined,
    videoBitsPerSecond: heightPx >= 1080 ? 8_000_000 : 5_000_000,
    audioBitsPerSecond: 160_000,
  });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };

  const offsets = new Map<string, number>();
  { let acc = 0; for (const c of ready) { offsets.set(c.id, acc); acc += effectiveClipDuration(c); } }

  const filter = buildFilter(project.settings);
  const trans = project.settings.transition;
  const fadeLen = 0.45;

  return new Promise<ExportResult>((resolve, reject) => {
    let raf = 0; let startTs = 0; let cancelled = false;
    const stopAll = () => {
      cancelAnimationFrame(raf);
      for (const v of els.values()) { try { v.pause(); } catch { /* noop */ } }
      if (musicEl) { try { musicEl.pause(); } catch { /* noop */ } }
      if (actx) { actx.close().catch(() => undefined); }
    };
    const onAbort = () => { cancelled = true; stopAll(); try { if (rec.state !== 'inactive') rec.stop(); } catch { /* noop */ } reject(new Error('Export cancelled.')); };
    signal?.addEventListener('abort', onAbort, { once: true });

    rec.onstop = async () => {
      signal?.removeEventListener('abort', onAbort);
      stopAll();
      if (cancelled) return;
      try {
        const blob = new Blob(chunks, { type: rec.mimeType || mimeType || (format === 'mp4' ? 'video/mp4' : 'video/webm') });
        onProgress?.(0.97, 'Validating export…');
        const url = URL.createObjectURL(blob);
        let dur = 0;
        try { dur = (await probeVideo(url)).duration; } catch { /* validated below */ }
        URL.revokeObjectURL(url);
        const containerOk = format === 'mp4' ? blob.type.includes('mp4') : blob.type.includes('webm');
        const validation = {
          sizeOk: blob.size > 0,
          durationOk: Math.abs(dur - total) <= Math.max(1.5, total * 0.06),
          mimeOk: containerOk,
          notes: [
            ...notes,
            dur ? `Recorded duration ${dur.toFixed(1)}s vs planned ${total.toFixed(1)}s.` : 'Duration probe unavailable.',
            !containerOk ? `Container mismatch: requested ${format.toUpperCase()}, recorded ${blob.type || 'unknown'}.` : '',
          ].filter(Boolean),
        };
        if (!validation.sizeOk) { reject(new Error('Export produced an empty file. Nothing was saved.')); return; }
        if (!validation.mimeOk) { reject(new Error(`Export container validation failed (got ${blob.type || 'unknown'}). Nothing was saved as ${format.toUpperCase()}.`)); return; }
        onProgress?.(1, 'Export complete.');
        resolve({ blob, mimeType: blob.type, format, durationSec: dur || total, validation });
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Export validation failed.'));
      }
    };

    const frame = (ts: number) => {
      if (cancelled) return;
      if (!startTs) startTs = ts;
      const t = (ts - startTs) / 1000;
      if (t >= total) { try { rec.stop(); } catch { /* noop */ } return; }

      // locate active clip
      let active = ready[ready.length - 1]; let local = 0; let clipStart = 0;
      for (const c of ready) {
        const s = offsets.get(c.id) as number; const d = effectiveClipDuration(c);
        if (t >= s && t < s + d) { active = c; clipStart = s; local = t - s; break; }
      }
      const el = els.get(active.id) as HTMLVideoElement;
      const target = active.trimStart + local;
      if (Math.abs(el.currentTime - target) > 0.35 || el.paused) {
        el.currentTime = target;
        el.play().catch(() => undefined);
      }
      if (musicEl && musicEl.paused) musicEl.play().catch(() => undefined);

      ctx.save();
      try { ctx.filter = filter || 'none'; } catch { /* filter unsupported */ }
      // transition handling near boundaries
      let alpha = 1, dx = 0, zoom = 1;
      const intoClip = local, outOfClip = effectiveClipDuration(active) - local;
      if (trans === 'fade') {
        if (intoClip < fadeLen && clipStart > 0) alpha = Math.max(0, intoClip / fadeLen);
        if (outOfClip < fadeLen && active !== ready[ready.length - 1]) alpha = Math.min(alpha, Math.max(0, outOfClip / fadeLen));
      } else if (trans === 'slide') {
        if (intoClip < fadeLen) dx = (1 - intoClip / fadeLen) * W * 0.25;
      } else if (trans === 'zoom') {
        if (intoClip < fadeLen) zoom = 1 + (1 - intoClip / fadeLen) * 0.08;
      }
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = alpha;
      drawCover(ctx, el, W, H, zoom, dx);
      ctx.restore();

      drawOverlayText(ctx, project.settings, W, H);
      drawCaption(ctx, project.settings, project.captions, t, W, H);

      onProgress?.(Math.min(0.95, t / total), `Rendering ${active.label}… ${t.toFixed(0)}s / ${total.toFixed(0)}s`);
      raf = requestAnimationFrame(frame);
    };

    rec.start(250);
    raf = requestAnimationFrame(frame);
  });
}

// ---------------------------------------------------- speech-to-text -------
export interface ServerSegment { start: number; end: number; text: string }

export async function transcribeWithServer(audioBlob: Blob, workspaceId: string | null, signal?: AbortSignal): Promise<CaptionCue[]> {
  if (!supabase || !workspaceId) throw new ProviderNotConfiguredError('Speech-to-text');
  const form = new FormData();
  form.append('audio', audioBlob, 'audio.webm');
  form.append('workspace_id', workspaceId);
  form.append('client_request_id', idempotencyKey('stt'));
  const data = await invokeMediaFunction('ai-stt-transcribe', form, signal);
  const cues = (data.cues as Array<{ start: number; end: number; text: string }> | undefined) || [];
  if (!Array.isArray(cues)) throw new Error('Speech-to-text response had no caption cues. No captions were created.');
  return cues
    .filter(c => typeof c.start === 'number' && typeof c.end === 'number' && c.text?.trim())
    .map(c => ({ id: mediaId(), start: Math.max(0, c.start), end: Math.max(c.start, c.end), text: c.text.trim() }))
    .sort((a, b) => a.start - b.start);
}

// Minimal typings for the prefixed SpeechRecognition API.
interface SRAlternative { transcript: string }
interface SRResult { isFinal: boolean; [index: number]: SRAlternative }
interface SREvent extends Event { resultIndex: number; results: ArrayLike<SRResult> }
interface SRInstance {
  continuous: boolean; interimResults: boolean; lang: string;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: SREvent) => void) | null;
  onerror: ((e: Event & { error?: string }) => void) | null;
  onend: (() => void) | null;
}
type SRCtor = new () => SRInstance;

export function speechRecognitionSupported(): boolean {
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

/** Live browser captioning: the mic hears the playing preview and the
 *  browser's recognition engine returns real words with timings taken from
 *  the supplied timeline clock. Nothing is invented. */
export function createBrowserTranscriber(
  nowSec: () => number,
  onFinalCue: (cue: CaptionCue) => void,
  onInterim: (text: string) => void,
  onError: (msg: string) => void,
) {
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) throw new ProviderNotConfiguredError('Browser speech recognition (unsupported in this browser — use Chrome/Edge, the server STT endpoint, or manual captions)');
  const rec = new Ctor();
  rec.continuous = true; rec.interimResults = true; rec.lang = 'en-US';
  let segmentStart: number | null = null;
  let stopped = false;
  rec.onresult = (e: SREvent) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      const text = r[0]?.transcript?.trim() ?? '';
      if (!text) continue;
      if (r.isFinal) {
        const end = nowSec();
        const start = segmentStart ?? Math.max(0, end - 1.5);
        onFinalCue({ id: mediaId(), start, end: Math.max(start + 0.3, end), text });
        segmentStart = null;
        onInterim('');
      } else {
        if (segmentStart === null) segmentStart = nowSec();
        onInterim(text);
      }
    }
  };
  rec.onerror = (e) => { if (!stopped) onError(`Speech recognition stopped: ${e.error || 'microphone unavailable'}. Captions captured so far were kept.`); };
  return {
    start() { stopped = false; try { rec.start(); } catch { /* already started */ } },
    stop() { stopped = true; try { rec.stop(); } catch { /* noop */ } },
  };
}

// ------------------------------------------- generation (Edge Functions) --

interface MediaFunctionResult {
  status?: string; error?: string | null; code?: string;
  storage_key?: string; credits_refunded?: boolean; cues?: unknown;
  probe?: Record<string, unknown> | null; [k: string]: unknown;
}

async function invokeMediaFunction(name: string, body: unknown, signal?: AbortSignal): Promise<MediaFunctionResult> {
  if (!supabase) throw new ProviderNotConfiguredError('Media generation');
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const { data, error } = await supabase.functions.invoke(name, { body: body as never });
  if (error) {
    let message = error.message || `${name} failed.`;
    let code = '';
    const ctx = (error as { context?: Response }).context;
    if (ctx) {
      try {
        const j = await ctx.clone().json() as { message?: string; code?: string };
        if (j?.message) message = j.message;
        code = j?.code || '';
      } catch { /* keep generic message */ }
    }
    if (code === 'provider_not_configured' || code === 'supabase_not_configured' || code === 'renderer_not_configured') {
      throw new ProviderNotConfiguredError('Media generation');
    }
    throw new Error(message);
  }
  return (data ?? {}) as MediaFunctionResult;
}

/** Re-invoking with the same client_request_id resumes the same server job. */
async function pollMediaFunction(name: string, body: unknown, signal?: AbortSignal, maxAttempts = 30, onTick?: (data: MediaFunctionResult) => void): Promise<MediaFunctionResult> {
  let last: MediaFunctionResult = {};
  for (let i = 0; i < maxAttempts; i++) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    last = await invokeMediaFunction(name, body, signal);
    onTick?.(last);
    if (last.status === 'succeeded' || last.status === 'failed') return last;
    await new Promise(r => setTimeout(r, 4000));
  }
  return last;
}

function failedJobError(what: string, data: MediaFunctionResult): Error {
  return new Error(`${data.error || `${what} failed.`}${data.credits_refunded ? ' Your credits were refunded server-side.' : ''}`);
}

export async function generateClipRemote(
  clip: VideoClip,
  workspaceId: string | null,
  opts: { creditCost?: number; signal?: AbortSignal; aspectRatio?: string; resolution?: string } = {},
): Promise<{ url: string; storageKey?: string }> {
  // Credits are charged/refunded server-side by ai-video-generate using
  // the clip's idempotency key; opts.creditCost is accepted for call-site
  // compatibility and displayed prices come from server env.
  if (!supabase || !workspaceId) throw new ProviderNotConfiguredError('Video generation');
  const data = await pollMediaFunction('ai-video-generate', {
    workspace_id: workspaceId,
    client_request_id: clip.idempotencyKey,
    prompt: clip.prompt,
    duration_sec: 15,
    aspect_ratio: opts.aspectRatio || '9:16',
    resolution: opts.resolution || '720p',
  }, opts.signal, 30);
  if (data.status === 'failed') throw failedJobError('Video generation', data);
  if (data.status !== 'succeeded' || !data.storage_key) {
    throw new Error('Generation is still running at the provider — reopen this project to resume the same job. No fake clip was created.');
  }
  const url = await signedMediaUrl(data.storage_key);
  return { url: url || '', storageKey: data.storage_key };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Could not read generated image.'));
    r.readAsDataURL(blob);
  });
}

export interface ImageAssetResult { assetId: string; storageKey: string; url: string; prompt?: string | null; sourceAssetId?: string | null; createdAt?: string }

async function imageResult(data: MediaFunctionResult): Promise<ImageAssetResult> {
  if (data.status === 'failed') throw failedJobError('AI image operation', data);
  if (data.status !== 'succeeded' || !data.storage_key || !data.result_asset_id) {
    throw new Error('Image provider returned no saved workspace asset. No image was presented as successful.');
  }
  const url = await signedMediaUrl(data.storage_key);
  if (!url) throw new Error('The image was saved but its private preview URL could not be created.');
  return { assetId: String(data.result_asset_id), storageKey: data.storage_key, url, sourceAssetId: (data.source_asset_id as string) || null };
}

export async function generateImageRemote(
  prompt: string, style: string, aspectRatio: string, workspaceId: string | null,
): Promise<ImageAssetResult> {
  if (!supabase || !workspaceId) throw new ProviderNotConfiguredError('AI image generation');
  const data = await invokeMediaFunction('ai-image-generate', {
    workspace_id: workspaceId, client_request_id: idempotencyKey('imggen'),
    prompt, style, aspect_ratio: aspectRatio,
  });
  return imageResult(data);
}

export async function editImageRemote(
  instruction: string, aspectRatio: string, workspaceId: string | null,
  source: { assetId?: string | null; imageDataUrl?: string | null },
): Promise<ImageAssetResult> {
  if (!supabase || !workspaceId) throw new ProviderNotConfiguredError('AI image editing');
  if (!source.assetId && !source.imageDataUrl) throw new Error('Select a stored image or upload an image to edit.');
  const data = await invokeMediaFunction('ai-image-edit', {
    workspace_id: workspaceId, client_request_id: idempotencyKey('imgedit'),
    prompt: instruction, aspect_ratio: aspectRatio,
    ...(source.assetId ? { source_asset_id: source.assetId } : { image_data_url: source.imageDataUrl }),
  });
  return imageResult(data);
}

export async function listWorkspaceImageAssets(workspaceId: string): Promise<ImageAssetResult[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('media_assets')
    .select('id,storage_key,prompt,source_asset_id,created_at')
    .eq('workspace_id', workspaceId).eq('kind', 'image').not('storage_key', 'is', null)
    .order('created_at', { ascending: false }).limit(100);
  if (error) throw new Error(`Could not load workspace image history: ${error.message}`);
  return Promise.all((data || []).map(async row => ({
    assetId: row.id as string, storageKey: row.storage_key as string,
    url: await signedMediaUrl(row.storage_key as string) || '',
    prompt: row.prompt as string | null, sourceAssetId: row.source_asset_id as string | null,
    createdAt: row.created_at as string,
  })));
}

// ------------------------------------------------- server-side rendering --
export interface ServerRenderClip { storageKey: string; trimStart: number; trimEnd: number | null }
export interface ServerRenderResult { storageKey: string; url: string; probe: Record<string, unknown> | null }

/** Genuine MP4 (H.264) / WebM (VP9) render via the FFmpeg render service.
 *  Clips must already live in private workspace storage. */
export async function renderExportServer(
  args: {
    workspaceId: string; format: 'mp4' | 'webm'; resolution: '720p' | '1080p';
    clips: ServerRenderClip[]; settings: EditorSettings; captions: CaptionCue[];
    musicStorageKey?: string | null;
    onProgress?: (fraction: number) => void;
  },
  signal?: AbortSignal,
): Promise<ServerRenderResult> {
  if (!supabase) throw new ProviderNotConfiguredError('Server rendering');
  const st = args.settings;
  const data = await pollMediaFunction('ai-render', {
    workspace_id: args.workspaceId,
    client_request_id: idempotencyKey('render'),
    format: args.format,
    resolution: args.resolution,
    clips: args.clips.map(c => ({ storage_key: c.storageKey, trim_start: c.trimStart, trim_end: c.trimEnd })),
    settings: {
      transition: st.transition,
      filter: { brightness: st.brightness, contrast: st.contrast, saturation: st.saturation },
      text_overlay: { text: st.overlay.text, position: st.overlay.position, font_size: st.overlay.fontSize, color: st.overlay.color },
      caption_style: { position: st.captionStyle.position, font_size: st.captionStyle.fontSize, color: st.captionStyle.color },
      audio_volume: st.originalMuted ? 0 : st.originalVolume,
      music_volume: st.musicMuted ? 0 : st.musicVolume,
      muted: st.originalMuted && !args.musicStorageKey,
    },
    captions: args.captions,
    ...(args.musicStorageKey ? { music_storage_key: args.musicStorageKey } : {}),
  }, signal, 45, (d) => {
    const p = Number((d as { progress?: unknown }).progress);
    if (Number.isFinite(p)) args.onProgress?.(Math.min(1, Math.max(0, p)));
  });
  if (data.status === 'failed') throw failedJobError('Server rendering', data);
  if (data.status !== 'succeeded' || !data.storage_key) {
    throw new Error('Server render is still running — export again with the same project to resume. No partial file was produced.');
  }
  const url = await signedMediaUrl(data.storage_key);
  if (!url) throw new Error('Render finished and was stored, but its download URL could not be created.');
  return { storageKey: data.storage_key, url, probe: (data.probe as Record<string, unknown>) || null };
}

// ------------------------------------------------------ storage uploads ----
export async function uploadMediaObject(
  blob: Blob, workspaceId: string, folder: string, filename: string, contentType?: string,
): Promise<string | null> {
  if (!supabase) return null;
  const key = `${workspaceId}/${folder}/${Date.now()}-${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const { error } = await supabase.storage.from('media').upload(key, blob, {
    contentType: contentType || blob.type || 'application/octet-stream', upsert: false,
  });
  if (error) throw new Error(`Private storage upload failed: ${error.message}`);
  return key;
}

export async function recordMediaAsset(
  workspaceId: string, kind: 'image' | 'video' | 'brief', storageKey: string | null, prompt?: string,
  options: { provider?: string; sourceAssetId?: string | null; meta?: Record<string, unknown> } = {},
): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('media_assets')
    .insert({ workspace_id: workspaceId, kind, storage_key: storageKey, prompt: prompt ?? null,
      provider: options.provider ?? null, source_asset_id: options.sourceAssetId ?? null, meta: options.meta ?? {} })
    .select('id').single();
  if (error) throw new Error(`Could not save workspace media record: ${error.message}`);
  return (data?.id as string) || null;
}

export async function signedMediaUrl(storageKey: string, expiresInSec = 3600): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.storage.from('media').createSignedUrl(storageKey, expiresInSec);
  if (error) return null;
  return data.signedUrl;
}
