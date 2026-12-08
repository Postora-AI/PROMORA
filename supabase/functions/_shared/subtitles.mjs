// Pure subtitle helpers for Edge Functions — mirrors src/lib/media.ts
// timestamp semantics exactly (round total ms first). Node-testable.

export function formatTimestamp(seconds, millisecondSeparator) {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const total = Math.floor(totalMs / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}${millisecondSeparator}${String(ms).padStart(3, '0')}`;
}

/**
 * Normalize provider STT segments ({start,end,text}) into caption cues:
 * finite numbers, sorted, end clamped after start, empty text dropped.
 * Ids are positional (cue-1..) — the editor re-ids on import if needed.
 */
export function segmentsToCues(segments) {
  if (!Array.isArray(segments)) return [];
  const cues = [];
  for (const seg of segments) {
    const start = Number(seg?.start);
    const end = Number(seg?.end);
    const text = String(seg?.text ?? '').trim();
    if (!Number.isFinite(start) || !Number.isFinite(end) || !text) continue;
    const s = Math.max(0, start);
    const e = Math.max(s + 0.05, end);
    cues.push({ start: s, end: e, text });
  }
  cues.sort((a, b) => a.start - b.start);
  return cues.map((c, i) => ({ id: `cue-${i + 1}`, start: c.start, end: c.end, text: c.text }));
}

export function cuesToSRT(cues) {
  const sorted = [...cues].filter((c) => c.text.trim().length > 0).sort((a, b) => a.start - b.start);
  return sorted
    .map((c, i) => `${i + 1}\n${formatTimestamp(c.start, ',')} --> ${formatTimestamp(c.end, ',')}\n${c.text.trim()}\n`)
    .join('\n');
}

export function cuesToVTT(cues) {
  const sorted = [...cues].filter((c) => c.text.trim().length > 0).sort((a, b) => a.start - b.start);
  const body = sorted
    .map((c) => `${formatTimestamp(c.start, '.')} --> ${formatTimestamp(c.end, '.')}\n${c.text.trim()}\n`)
    .join('\n');
  return `WEBVTT\n\n${body}`;
}
