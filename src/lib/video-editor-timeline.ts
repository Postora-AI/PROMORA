export type SubtitleClip = {
  slot: number;
  caption: string;
  captionStartSeconds: number;
  captionEndSeconds: number;
};

export function getMissingClipSlots(clips: readonly { slot: number }[], clipCount: number): number[] {
  if (!Number.isInteger(clipCount) || clipCount < 0) return [];
  const occupied = new Set(clips
    .map(clip => clip.slot)
    .filter(slot => Number.isInteger(slot) && slot >= 0 && slot < clipCount));
  return Array.from({ length: clipCount }, (_, slot) => slot).filter(slot => !occupied.has(slot));
}

export function reorderClipSlots<T extends { slot: number }>(clips: readonly T[], from: number, to: number): T[] {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= clips.length || to >= clips.length) {
    return clips.map(clip => ({ ...clip }));
  }
  const next = clips.map(clip => ({ ...clip }));
  [next[from], next[to]] = [next[to], next[from]];
  return next.map((clip, index) => ({ ...clip, slot: index }));
}

export function buildSubtitleCues(clips: readonly SubtitleClip[], clipDurationSeconds = 15) {
  if (!Number.isFinite(clipDurationSeconds) || clipDurationSeconds <= 0) return [];
  return clips.flatMap(clip => {
    const text = clip.caption.trim();
    if (!text || !Number.isInteger(clip.slot) || clip.slot < 0) return [];
    const start = clip.slot * clipDurationSeconds + clip.captionStartSeconds;
    const end = clip.slot * clipDurationSeconds + clip.captionEndSeconds;
    if (!Number.isFinite(start) || !Number.isFinite(end) ||
        clip.captionStartSeconds < 0 || clip.captionEndSeconds > clipDurationSeconds || end <= start) return [];
    return [{ start, end, text }];
  }).sort((a, b) => a.start - b.start);
}

/** Remove one clip without renumbering the remaining timeline slots, leaving a regeneration gap. */
export function removeClipAt<T extends { slot: number }>(
  clips: readonly T[],
  index: number,
): { clips: T[]; activeIndex: number } {
  if (!Number.isInteger(index) || index < 0 || index >= clips.length) {
    const safeIndex = Number.isFinite(index) ? Math.trunc(index) : 0;
    return { clips: clips.map(clip => ({ ...clip })), activeIndex: clips.length ? Math.max(0, Math.min(safeIndex, clips.length - 1)) : 0 };
  }
  const next = clips.filter((_, clipIndex) => clipIndex !== index);
  return { clips: next, activeIndex: next.length ? Math.min(index, next.length - 1) : 0 };
}

/** Only render frames from the clip currently being exported and actively playing. */
export function shouldDrawExportFrame(isPlaybackActive: boolean, readyState: number): boolean {
  return isPlaybackActive && Number.isFinite(readyState) && readyState >= 2;
}

/** Clear stale pixels whenever the current export source cannot provide a frame. */
export function clearExportFrameIfUnavailable(
  context: Pick<CanvasRenderingContext2D, 'clearRect'>,
  isPlaybackActive: boolean,
  readyState: number,
  width: number,
  height: number,
): boolean {
  if (shouldDrawExportFrame(isPlaybackActive, readyState)) return false;
  context.clearRect(0, 0, width, height);
  return true;
}


export type SubtitleCue = { start: number; end: number; text: string };

/** Format finite seconds as an SRT timestamp with millisecond precision. */
export function formatSrtTimestamp(seconds: number): string {
  const safeSeconds = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const milliseconds = Math.round(safeSeconds * 1000);
  const hours = Math.floor(milliseconds / 3_600_000);
  const minutes = Math.floor((milliseconds % 3_600_000) / 60_000);
  const wholeSeconds = Math.floor((milliseconds % 60_000) / 1000);
  const remainder = milliseconds % 1000;
  return [hours, minutes, wholeSeconds].map(value => String(value).padStart(2, '0')).join(':') + ',' + String(remainder).padStart(3, '0');
}

/** Build a standards-shaped SRT document, keeping each cue on one text block. */
export function buildSrtDocument(cues: readonly SubtitleCue[]): string {
  return cues.map((cue, index) =>
    (index + 1) + '\r\n' +
    formatSrtTimestamp(cue.start) + ' --> ' + formatSrtTimestamp(cue.end) + '\r\n' +
    cue.text.replace(/\r?\n/g, ' ').trim() + '\r\n'
  ).join('\r\n');
}
