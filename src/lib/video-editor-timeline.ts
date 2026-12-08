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
