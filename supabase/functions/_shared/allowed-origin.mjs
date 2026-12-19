/** Restrict media-storage CORS to configured origins and known PROMORA preview hosts. */
export function isAllowedOrigin(origin, configuredOrigins = new Set()) {
  if (typeof origin !== 'string' || !origin) return false;
  try {
    const parsed = new URL(origin);
    if (parsed.origin !== origin) return false;
    if (configuredOrigins.has(origin)) return true;
    if (parsed.protocol !== 'https:') return false;
    return parsed.hostname === 'promora-preview.jawadazimkhan.workers.dev'
      || /^[a-z0-9][a-z0-9-]*-promora-preview\.jawadazimkhan\.workers\.dev$/i.test(parsed.hostname)
      || /^[a-z0-9-]+\.promora-preview\.pages\.dev$/i.test(parsed.hostname);
  } catch {
    return false;
  }
}
