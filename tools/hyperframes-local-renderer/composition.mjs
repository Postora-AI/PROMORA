const MAX_SCENES = 20;
const MAX_SCENE_TEXT = 280;
const MAX_TOTAL_SECONDS = 90;
const DIMENSIONS = Object.freeze({
  "9:16": [1080, 1920],
  "16:9": [1920, 1080],
  "1:1": [1080, 1080]
});

export function validateRenderRequest(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("invalid_request");
  }
  const title = typeof value.title === "string" ? value.title.trim() : "";
  if (!title || title.length > 100) throw new TypeError("invalid_title");
  if (!Object.hasOwn(DIMENSIONS, value.aspectRatio)) throw new TypeError("invalid_aspect_ratio");
  if (!Array.isArray(value.scenes) || value.scenes.length < 1 || value.scenes.length > MAX_SCENES) {
    throw new TypeError("invalid_scenes");
  }

  let totalSeconds = 0;
  const scenes = value.scenes.map((scene) => {
    if (!scene || typeof scene !== "object" || Array.isArray(scene)) {
      throw new TypeError("invalid_scene");
    }
    const visual = typeof scene.visual === "string" ? scene.visual.trim() : "";
    const subtitle = typeof scene.subtitle === "string" ? scene.subtitle.trim() : "";
    const voiceover = typeof scene.voiceover === "string" ? scene.voiceover.trim() : "";
    const duration = scene.durationSeconds;
    if (!visual || visual.length > MAX_SCENE_TEXT ||
        subtitle.length > MAX_SCENE_TEXT || voiceover.length > MAX_SCENE_TEXT) {
      throw new TypeError("invalid_scene_text");
    }
    if (!Number.isInteger(duration) || duration < 2 || duration > 12) {
      throw new TypeError("invalid_scene_duration");
    }
    totalSeconds += duration;
    return { visual, subtitle, voiceover, durationSeconds: duration };
  });

  if (totalSeconds > MAX_TOTAL_SECONDS) throw new TypeError("duration_limit_exceeded");
  return {
    title,
    aspectRatio: value.aspectRatio,
    scenes,
    totalSeconds,
    dimensions: DIMENSIONS[value.aspectRatio]
  };
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

export function buildComposition(input) {
  const request = validateRenderRequest(input);
  const [width, height] = request.dimensions;
  let cursor = 0;
  const clips = request.scenes.map((scene, index) => {
    const start = cursor;
    cursor += scene.durationSeconds;
    return `
      <div id="scene-${index + 1}" class="clip scene scene-${index + 1}"
        data-composition-id="scene-${index + 1}" data-start="${start}" data-duration="${scene.durationSeconds}" data-track-index="0" data-width="${width}" data-height="${height}">
        <div class="scene-inner">
          <p class="eyebrow">${escapeHtml(request.title)}</p>
          <h1>${escapeHtml(scene.visual)}</h1>
          ${scene.subtitle ? `<p class="subtitle">${escapeHtml(scene.subtitle)}</p>` : ""}
          ${scene.voiceover ? `<p class="voiceover">${escapeHtml(scene.voiceover)}</p>` : ""}
          <span class="scene-number">${String(index + 1).padStart(2, "0")}</span>
        </div>
      </div>`;
  }).join("\n");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=${width},height=${height}">
<title>${escapeHtml(request.title)}</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; width: ${width}px; height: ${height}px; overflow: hidden; background: #050506; color: #fff; font-family: Arial, sans-serif; }
  #root { position: relative; width: ${width}px; height: ${height}px; overflow: hidden; background: radial-gradient(ellipse at 80% 15%, #43101d 0%, #16080d 35%, #050506 78%); }
  .scene { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 9%; }
  .scene-inner { position: relative; width: 84%; min-height: 68%; display: flex; flex-direction: column; justify-content: center; border: 2px solid rgba(255,23,56,.45); border-radius: 42px; padding: 9%; background: linear-gradient(145deg, rgba(255,255,255,.09), rgba(255,255,255,.025)); }
  .eyebrow { color: #ff526b; font-size: 26px; font-weight: 700; letter-spacing: .18em; text-transform: uppercase; }
  h1 { margin: 28px 0; font-size: clamp(54px, 6vw, 104px); line-height: 1.08; overflow-wrap: anywhere; }
  .subtitle { margin: 0; color: #ffb7c1; font-size: 38px; line-height: 1.3; }
  .voiceover { margin-top: 34px; color: rgba(255,255,255,.65); font-size: 24px; line-height: 1.4; }
  .scene-number { position: absolute; right: 12%; bottom: 14%; color: rgba(255,255,255,.85); font-size: 22px; letter-spacing: .2em; }
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${request.totalSeconds}" data-width="${width}" data-height="${height}" data-no-timeline>
${clips}
</div>
</body>
</html>`;
}
