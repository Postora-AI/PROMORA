// PROMORA media project logic — pure, dependency-free, unit-testable.
// Used by the Long Video Editor, Image Studio, caption export and the
// admin credit panel. No I/O, no secrets, no provider calls live here:
// generation/export side effects stay in the UI layer so this module can
// be tested deterministically under Node's test runner.

export type ClipStatus = 'pending' | 'generating' | 'ready' | 'failed';
export type TransitionType = 'none' | 'fade' | 'slide' | 'zoom';
export type CaptionPosition = 'top' | 'center' | 'bottom';

export interface VideoClip {
  id: string;
  label: string;
  prompt: string;
  sourceDuration: number; // seconds of source media (15 for generated clips)
  trimStart: number;
  trimEnd: number;
  status: ClipStatus;
  srcUrl?: string;
  mediaType?: 'video' | 'image'; // still images use a five-second default timeline duration
  storageKey?: string; // private Supabase Storage key (survives reloads)
  error?: string;
  idempotencyKey: string;
}

/** Whether an active still-image preview must load a new source. */
export function shouldUpdateImagePreview(currentClipId: string, currentSrc: string | null, nextClipId: string, nextSrc: string): boolean {
  return currentClipId !== nextClipId || currentSrc !== nextSrc;
}

/** IDs of non-active video clips that must be paused during mixed-media export. */
export function inactiveVideoClipIds(clips: VideoClip[], activeClipId: string): string[] {
  return clips.filter(clip => clip.id !== activeClipId && clip.mediaType !== 'image').map(clip => clip.id);
}

export interface CaptionCue { id: string; start: number; end: number; text: string }

export interface CaptionStyle {
  fontFamily: string;
  fontSize: number; // px at 720p reference height
  color: string;
  position: CaptionPosition;
  background: boolean;
  backgroundColor: string;
}

export interface TextOverlay {
  text: string;
  fontSize: number;
  color: string;
  position: string; // one of OVERLAY_POSITIONS
  opacity: number; // 0..1
}

export interface EditorSettings {
  filterPreset: string;
  brightness: number; // 0.5..1.5, 1 = neutral
  contrast: number;
  saturation: number;
  overlay: TextOverlay;
  captionStyle: CaptionStyle;
  musicVolume: number; // 0..1
  musicMuted: boolean;
  originalVolume: number; // 0..1
  originalMuted: boolean;
  preserveOriginalAudio: boolean;
  transition: TransitionType;
}

export interface VideoProject {
  id: string;
  title: string;
  totalDuration: number; // 10/15-second Shorts or 60/75/90-second long videos
  aspectRatio: string; // e.g. '9:16'
  clips: VideoClip[];
  captions: CaptionCue[];
  settings: EditorSettings;
  updatedAt: string;
}

export const CLIP_SECONDS = 15;
export const PROJECT_DURATIONS = [10, 15, 60, 75, 90] as const;
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 50 * 1024 * 1024;

export const ASPECT_RATIOS: { label: string; w: number; h: number }[] = [
  { label: '1:1', w: 1, h: 1 },
  { label: '2:3', w: 2, h: 3 },
  { label: '3:2', w: 3, h: 2 },
  { label: '3:4', w: 3, h: 4 },
  { label: '4:3', w: 4, h: 3 },
  { label: '4:5', w: 4, h: 5 },
  { label: '5:4', w: 5, h: 4 },
  { label: '9:16', w: 9, h: 16 },
  { label: '16:9', w: 16, h: 9 },
  { label: '21:9', w: 21, h: 9 },
];

export const FILTER_PRESETS: Record<string, string> = {
  None: '',
  Cinematic: 'sepia(.22) contrast(1.12)',
  Warm: 'sepia(.35) saturate(1.25)',
  Vivid: 'saturate(1.5) contrast(1.1)',
  Mono: 'grayscale(1)',
  Cool: 'sepia(.12) hue-rotate(-12deg) saturate(1.1)',
};

export const TRANSITIONS: TransitionType[] = ['none', 'fade', 'slide', 'zoom'];
export const OVERLAY_POSITIONS = ['top-left', 'top-center', 'top-right', 'center', 'bottom-left', 'bottom-center', 'bottom-right'];
export const CAPTION_FONTS = ['Inter', 'Plus Jakarta Sans', 'Arial', 'Georgia', 'Verdana'];

export function mediaId(): string {
  try {
    const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
    if (c?.randomUUID) return c.randomUUID();
  } catch { /* fall through */ }
  const bytes = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.map(value => value.toString(16).padStart(2, '0')).join('');
  return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
}

export function clipCountForDuration(totalSeconds: number): number {
  const n = Math.ceil(totalSeconds / CLIP_SECONDS);
  return Math.max(1, n);
}

export function defaultEditorSettings(): EditorSettings {
  return {
    filterPreset: 'None',
    brightness: 1,
    contrast: 1,
    saturation: 1,
    overlay: { text: '', fontSize: 28, color: '#FFFFFF', position: 'bottom-center', opacity: 0.9 },
    captionStyle: { fontFamily: 'Inter', fontSize: 22, color: '#FFFFFF', position: 'bottom', background: true, backgroundColor: '#000000' },
    musicVolume: 0.5,
    musicMuted: false,
    originalVolume: 0.8,
    originalMuted: false,
    preserveOriginalAudio: true,
    transition: 'fade',
  };
}

export function createProject(title: string, totalDuration: number, aspectRatio: string): VideoProject {
  const count = clipCountForDuration(totalDuration);
  const clips: VideoClip[] = Array.from({ length: count }, (_, i) => ({
    id: mediaId(),
    label: `Clip ${i + 1}`,
    prompt: '',
    sourceDuration: CLIP_SECONDS,
    trimStart: 0,
    trimEnd: Math.min(CLIP_SECONDS, Math.max(0.1, totalDuration - i * CLIP_SECONDS)),
    status: 'pending',
    idempotencyKey: idempotencyKey('clip'),
  }));
  return {
    id: mediaId(),
    title: title.trim() || 'Untitled video project',
    totalDuration,
    aspectRatio,
    clips,
    captions: [],
    settings: defaultEditorSettings(),
    updatedAt: new Date().toISOString(),
  };
}

/** Effective (post-trim) duration of one clip, clamped to >= 0. */
export function effectiveClipDuration(clip: VideoClip): number {
  const start = Math.max(0, Math.min(clip.trimStart, clip.sourceDuration));
  const end = Math.max(start, Math.min(clip.trimEnd, clip.sourceDuration));
  return end - start;
}

/** Planned timeline length across all clips currently in the project. */
export function plannedDuration(clips: VideoClip[]): number {
  return clips.reduce((sum, c) => sum + effectiveClipDuration(c), 0);
}

/** Clamp trim points into [0, sourceDuration] keeping a minimum 0.1s span. */
export function clampTrim(sourceDuration: number, start: number, end: number): { trimStart: number; trimEnd: number } {
  const max = Math.max(0.1, sourceDuration);
  let s = Number.isFinite(start) ? start : 0;
  let e = Number.isFinite(end) ? end : max;
  s = Math.min(Math.max(0, s), max - 0.1);
  e = Math.min(Math.max(s + 0.1, e), max);
  return { trimStart: Math.round(s * 100) / 100, trimEnd: Math.round(e * 100) / 100 };
}

export function reorderClips(clips: VideoClip[], fromIndex: number, toIndex: number): VideoClip[] {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= clips.length || toIndex >= clips.length) return clips;
  const next = [...clips];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next.map((c, i) => ({ ...c, label: `Clip ${i + 1}` }));
}

export function deleteClip(clips: VideoClip[], id: string): VideoClip[] {
  return clips.filter((c) => c.id !== id).map((c, i) => ({ ...c, label: `Clip ${i + 1}` }));
}

/**
 * Sequential generation runner: generates pending/failed clips in order,
 * skipping clips already 'ready'. Stops at the first failure — completed
 * clips are preserved (returned in the result and via onUpdate) so the
 * caller can persist progress and later call again to resume.
 */
export async function runSequentialGeneration(
  clips: VideoClip[],
  generateOne: (clip: VideoClip) => Promise<VideoClip>,
  onUpdate?: (clips: VideoClip[]) => void,
): Promise<{ clips: VideoClip[]; completed: number; failedId: string | null }> {
  let current = clips.map((c) => ({ ...c }));
  let completed = 0;
  for (let i = 0; i < current.length; i++) {
    const clip = current[i];
    if (clip.status === 'ready' && clip.srcUrl) continue;
    current[i] = { ...clip, status: 'generating', error: undefined };
    onUpdate?.([...current]);
    try {
      const done = await generateOne({ ...current[i] });
      current[i] = { ...done, status: 'ready' };
      completed++;
      onUpdate?.([...current]);
    } catch (e) {
      current[i] = { ...current[i], status: 'failed', error: e instanceof Error ? e.message : String(e) };
      onUpdate?.([...current]);
      return { clips: current, completed, failedId: current[i].id };
    }
  }
  return { clips: current, completed, failedId: null };
}

/** Caption cue active at timeline time t (start inclusive, end exclusive). */
/**
 * Insert a fresh pending 15-second segment (after `afterIndex`, or appended)
 * and re-label clips positionally. The new clip gets a NEW idempotency key,
 * so generating it can never resolve to a previously generated clip.
 */
export function addClip(clips: VideoClip[], afterIndex?: number): VideoClip[] {
  const fresh: VideoClip = {
    id: mediaId(), label: '', prompt: '', sourceDuration: CLIP_SECONDS,
    trimStart: 0, trimEnd: CLIP_SECONDS, status: 'pending',
    idempotencyKey: idempotencyKey('clip'),
  };
  const at = afterIndex == null ? clips.length : Math.min(clips.length, Math.max(0, afterIndex + 1));
  const out = [...clips.slice(0, at), fresh, ...clips.slice(at)];
  return out.map((c, i) => ({ ...c, label: `Clip ${i + 1}` }));
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * When a clip's trim-start moves by `delta`, cues inside that clip's
 * timeline range shift with the content (earlier by delta), clamped to
 * the clip's timeline start so captions never drift into the prior clip.
 */
export function shiftCuesForTrim(cues: CaptionCue[], clipStart: number, clipEnd: number, delta: number): CaptionCue[] {
  if (!delta) return cues;
  return cues.map((c) => {
    if (c.start < clipStart || c.start >= clipEnd) return c;
    const start = Math.max(clipStart, c.start - delta);
    const end = Math.max(start + 0.05, c.end - delta);
    return { ...c, start: round2(start), end: round2(end) };
  });
}

/**
 * When a clip is deleted, cues fully inside its timeline range are removed
 * (their speech no longer exists in the timeline) and later cues shift
 * earlier by the removed duration so they stay synced with their content.
 */
export function shiftCuesAfterDelete(cues: CaptionCue[], rangeStart: number, rangeEnd: number): CaptionCue[] {
  const removed = Math.max(0, rangeEnd - rangeStart);
  if (!removed) return cues;
  const out: CaptionCue[] = [];
  for (const c of cues) {
    if (c.start >= rangeStart && c.start < rangeEnd) continue;
    if (c.start >= rangeEnd) {
      const start = Math.max(rangeStart, c.start - removed);
      const end = Math.max(start + 0.05, c.end - removed);
      out.push({ ...c, start: round2(start), end: round2(end) });
    } else out.push(c);
  }
  return out;
}

export function captionAtTime(cues: CaptionCue[], t: number): CaptionCue | null {
  const sorted = [...cues].sort((a, b) => a.start - b.start);
  return sorted.find((c) => t >= c.start && t < c.end) ?? null;
}

export function formatTimestamp(seconds: number, millisecondSeparator: '.' | ','): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const total = Math.floor(totalMs / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}${millisecondSeparator}${String(ms).padStart(3, '0')}`;
}

export function captionsToSRT(cues: CaptionCue[]): string {
  const sorted = [...cues].filter((c) => c.text.trim().length > 0).sort((a, b) => a.start - b.start);
  return sorted
    .map((c, i) => `${i + 1}\n${formatTimestamp(c.start, ',')} --> ${formatTimestamp(c.end, ',')}\n${c.text.trim()}\n`)
    .join('\n');
}

export function captionsToVTT(cues: CaptionCue[]): string {
  const sorted = [...cues].filter((c) => c.text.trim().length > 0).sort((a, b) => a.start - b.start);
  const body = sorted
    .map((c) => `${formatTimestamp(c.start, '.')} --> ${formatTimestamp(c.end, '.')}\n${c.text.trim()}\n`)
    .join('\n');
  return `WEBVTT\n\n${body}`;
}

/** CSS filter string for preview/export from editor settings. */
export function buildFilter(settings: EditorSettings): string {
  const parts: string[] = [];
  const preset = FILTER_PRESETS[settings.filterPreset] ?? '';
  if (preset) parts.push(preset);
  const b = settings.brightness, c = settings.contrast, s = settings.saturation;
  if (b !== 1) parts.push(`brightness(${b})`);
  if (c !== 1) parts.push(`contrast(${c})`);
  if (s !== 1) parts.push(`saturate(${s})`);
  return parts.join(' ');
}

export function parseAspect(ratio: string): { w: number; h: number } | null {
  const m = /^(\d+):(\d+)$/.exec(ratio.trim());
  if (!m) return null;
  const w = parseInt(m[1], 10), h = parseInt(m[2], 10);
  if (!w || !h || w > 100 || h > 100) return null;
  return { w, h };
}

/** Pixel dimensions for a render height (720 or 1080) keeping aspect, even numbers for encoders. */
export function aspectDims(ratio: string, heightPx: number): { w: number; h: number } {
  const p = parseAspect(ratio) ?? { w: 9, h: 16 };
  const h = heightPx;
  const w = Math.round((h * p.w) / p.h / 2) * 2;
  return { w, h };
}

/** Recognize the pre-workspace-media object-key format without treating it as validated media.
 * Older uploads used the private `media` bucket with workspace/folder/filename keys.
 * These objects must be re-uploaded through media-storage before AI editing or new downloads.
 */
export function isLegacyWorkspaceMediaKey(storageKey: unknown, workspaceId: unknown): boolean {
  if (typeof storageKey !== 'string' || typeof workspaceId !== 'string' || !workspaceId || storageKey.length > 512) return false;
  const parts = storageKey.split('/');
  return parts.length === 3 && parts[0] === workspaceId
    && ['images', 'clips', 'exports', 'music'].includes(parts[1])
    && /^[A-Za-z0-9][A-Za-z0-9._-]{0,180}$/.test(parts[2]);
}

export interface FileLike { name: string; type: string; size: number }

/**
 * Upload guard: MIME family + size caps. SVG images are rejected (script
 * surface, unpredictable rasterization); only workspace uploads and the
 * media library are trusted sources — never arbitrary external URLs.
 */
export function validateMediaFile(file: FileLike, kind: 'video' | 'image' | 'audio'): { ok: boolean; error?: string } {
  const caps: Record<string, { max: number; prefixes: string[] }> = {
    video: { max: MAX_VIDEO_BYTES, prefixes: ['video/'] },
    image: { max: MAX_IMAGE_BYTES, prefixes: ['image/'] },
    audio: { max: MAX_AUDIO_BYTES, prefixes: ['audio/'] },
  };
  const cap = caps[kind];
  const allowedImageTypes = ['image/png', 'image/jpeg', 'image/webp'];
  if (kind === 'image' && !allowedImageTypes.includes(file.type.toLowerCase())) {
    return { ok: false, error: 'Only PNG, JPG and WebP images are accepted.' };
  }
  if (!cap.prefixes.some((p) => file.type.startsWith(p))) {
    return { ok: false, error: `“${file.name}” is not a valid ${kind} file (got ${file.type || 'unknown type'}).` };
  }
  if (file.size <= 0) return { ok: false, error: `“${file.name}” is empty.` };
  if (file.size > cap.max) {
    return { ok: false, error: `“${file.name}” is ${(file.size / 1048576).toFixed(1)} MB — the ${kind} limit is ${Math.round(cap.max / 1048576)} MB.` };
  }
  return { ok: true };
}

// ---- Credit helpers (client-side mirror of the server ledger rules) ----

export function applyCreditDelta(balance: number, delta: number): { ok: boolean; newBalance: number; error?: string } {
  if (!Number.isInteger(delta) || delta === 0) return { ok: false, newBalance: balance, error: 'Amount must be a non-zero whole number of credits.' };
  const newBalance = balance + delta;
  if (newBalance < 0) return { ok: false, newBalance: balance, error: 'Insufficient credits: this would make the balance negative.' };
  return { ok: true, newBalance };
}

export function spendCredits(balance: number, amount: number): { ok: boolean; newBalance: number; error?: string } {
  if (!Number.isInteger(amount) || amount <= 0) return { ok: false, newBalance: balance, error: 'Spend amount must be a positive whole number.' };
  if (amount > balance) return { ok: false, newBalance: balance, error: `Insufficient credits: need ${amount}, have ${balance}.` };
  return { ok: true, newBalance: balance - amount };
}

export function validateAdminAdjustment(delta: number, reason: string): { ok: boolean; error?: string } {
  if (!Number.isInteger(delta) || delta === 0) return { ok: false, error: 'Adjustment must be a non-zero whole number of credits.' };
  if (!reason || reason.trim().length < 3) return { ok: false, error: 'A reason of at least 3 characters is required (recorded in the audit log).' };
  return { ok: true };
}

export function idempotencyKey(_prefix: string): string {
  // Edge Function request_id columns are UUIDs; the UUID itself is the stable
  // idempotency key persisted on each clip/project.
  return mediaId();
}
