// Provider-neutral Gemini image request/response helpers. Credentials and fetch stay server-side.
const MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export function geminiImageRequest({ prompt, aspectRatio, source }) {
  const parts = [];
  if (source) {
    if (!MIME_TYPES.has(source.mimeType) || typeof source.data !== 'string' || !source.data) {
      throw new TypeError('Unsupported Gemini source image.');
    }
    parts.push({ inlineData: { mimeType: source.mimeType, data: source.data } });
  }
  parts.push({ text: prompt });
  return {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseModalities: ['TEXT', 'IMAGE'],
      imageConfig: { aspectRatio },
    },
  };
}

export function parseGeminiImageResponse(json) {
  const candidates = Array.isArray(json?.candidates) ? json.candidates : [];
  for (const candidate of candidates) {
    const parts = candidate?.content?.parts;
    if (!Array.isArray(parts)) continue;
    for (const part of parts) {
      const inline = part?.inlineData || part?.inline_data;
      const mimeType = inline?.mimeType || inline?.mime_type;
      const data = inline?.data;
      if (MIME_TYPES.has(mimeType) && typeof data === 'string' && data.length > 0) return { mimeType, data };
    }
  }
  return null;
}

export function providerErrorMessage(json) {
  const message = json?.error?.message || json?.promptFeedback?.blockReason || json?.candidates?.[0]?.finishReason;
  return typeof message === 'string' && message ? message.slice(0, 300) : 'Provider returned no image content.';
}
