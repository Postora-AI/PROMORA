// Strict allow-list validation for untrusted render settings.
// Values are normalized before they reach FFmpeg's filter-graph parser.
const POSITIONS = new Set(['top-left','top-center','top-right','center','bottom-left','bottom-center','bottom-right','top','bottom']);
const TRANSITIONS = new Set(['none','fade','slide','zoom']);
const COLORS = new Set(['white','black','red','green','blue','yellow','cyan','magenta']);
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const RATIOS = new Set(['1:1','2:3','3:2','3:4','4:3','4:5','5:4','9:16','16:9','21:9']);

function finiteRange(value, fallback, min, max, label) {
  if (value === undefined || value === null) return { ok: true, value: fallback };
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    return { ok: false, error: `${label} must be a number between ${min} and ${max}.` };
  }
  return { ok: true, value };
}

function safeColor(value, fallback, label) {
  if (value === undefined || value === null) return { ok: true, value: fallback };
  if (typeof value !== 'string' || !(COLORS.has(value.toLowerCase()) || HEX_COLOR.test(value))) {
    return { ok: false, error: `${label} must be a supported color name or #RRGGBB.` };
  }
  return { ok: true, value };
}

function safePosition(value, fallback, label) {
  if (value === undefined || value === null) return { ok: true, value: fallback };
  if (typeof value !== 'string' || !POSITIONS.has(value)) return { ok: false, error: `${label} is not supported.` };
  return { ok: true, value };
}

export function validateRenderSettings(input = {}, inputCaptions = []) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, error: 'settings must be an object.' };
  const transition = input.transition ?? 'none';
  if (typeof transition !== 'string' || !TRANSITIONS.has(transition)) return { ok: false, error: 'settings.transition is not supported.' };

  const aspect = input.aspect_ratio ?? input.aspectRatio;
  if (aspect != null && (typeof aspect !== 'string' || !RATIOS.has(aspect))) return { ok: false, error: 'settings.aspect_ratio is not supported.' };

  const filterIn = input.filter ?? {};
  if (!filterIn || typeof filterIn !== 'object' || Array.isArray(filterIn)) return { ok: false, error: 'settings.filter must be an object.' };
  const brightness = finiteRange(filterIn.brightness, 0, -1, 1, 'filter.brightness');
  const contrast = finiteRange(filterIn.contrast, 1, 0, 2, 'filter.contrast');
  const saturation = finiteRange(filterIn.saturation, 1, 0, 3, 'filter.saturation');
  for (const v of [brightness, contrast, saturation]) if (!v.ok) return v;

  const audioVolume = finiteRange(input.audio_volume, 1, 0, 2, 'audio_volume');
  const musicVolume = finiteRange(input.music_volume, 0.35, 0, 2, 'music_volume');
  if (!audioVolume.ok) return audioVolume;
  if (!musicVolume.ok) return musicVolume;
  if (input.muted !== undefined && typeof input.muted !== 'boolean') return { ok: false, error: 'muted must be boolean.' };

  const overlayIn = input.text_overlay ?? {};
  if (!overlayIn || typeof overlayIn !== 'object' || Array.isArray(overlayIn)) return { ok: false, error: 'text_overlay must be an object.' };
  let overlay = null;
  if (overlayIn.text != null && String(overlayIn.text).trim()) {
    if (typeof overlayIn.text !== 'string' || overlayIn.text.length > 300) return { ok: false, error: 'text_overlay.text must be at most 300 characters.' };
    const size = finiteRange(overlayIn.font_size, 36, 12, 96, 'text_overlay.font_size');
    const color = safeColor(overlayIn.color, 'white', 'text_overlay.color');
    const position = safePosition(overlayIn.position, 'bottom-center', 'text_overlay.position');
    for (const v of [size, color, position]) if (!v.ok) return v;
    overlay = { text: overlayIn.text.trim(), font_size: size.value, color: color.value, position: position.value };
  }

  const styleIn = input.caption_style ?? {};
  if (!styleIn || typeof styleIn !== 'object' || Array.isArray(styleIn)) return { ok: false, error: 'caption_style must be an object.' };
  const captionSize = finiteRange(styleIn.font_size, 28, 12, 96, 'caption_style.font_size');
  const captionColor = safeColor(styleIn.color, 'white', 'caption_style.color');
  const captionPosition = safePosition(styleIn.position, 'bottom', 'caption_style.position');
  for (const v of [captionSize, captionColor, captionPosition]) if (!v.ok) return v;

  if (input.title !== undefined && (typeof input.title !== 'string' || input.title.length > 120)) {
    return { ok: false, error: 'settings.title must be a string of at most 120 characters.' };
  }
  if (inputCaptions != null && !Array.isArray(inputCaptions)) return { ok: false, error: 'captions must be an array.' };
  const cues = inputCaptions || [];
  if (cues.length > 200) return { ok: false, error: 'At most 200 caption cues are allowed.' };
  const captions = [];
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    if (!c || typeof c !== 'object' || typeof c.text !== 'string' || !c.text.trim() || c.text.length > 500) {
      return { ok: false, error: `captions[${i}].text must be a non-empty string of at most 500 characters.` };
    }
    if (typeof c.start !== 'number' || !Number.isFinite(c.start) || c.start < 0 || c.start > 86400
      || typeof c.end !== 'number' || !Number.isFinite(c.end) || c.end <= c.start || c.end > 86400) {
      return { ok: false, error: `captions[${i}] has an invalid time range.` };
    }
    captions.push({ start: c.start, end: c.end, text: c.text.trim() });
  }

  return {
    ok: true,
    value: {
      settings: {
        transition, aspect_ratio: aspect ?? null,
        filter: { brightness: brightness.value, contrast: contrast.value, saturation: saturation.value },
        audio_volume: audioVolume.value, music_volume: musicVolume.value,
        muted: input.muted === true, text_overlay: overlay,
        caption_style: { font_size: captionSize.value, color: captionColor.value, position: captionPosition.value },
        ...(typeof input.title === 'string' ? { title: input.title.trim() } : {}),
      },
      captions,
    },
  };
}
