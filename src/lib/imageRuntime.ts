// Browser-side capability hints for Image Studio. These are advisory only:
// browser APIs cannot reliably identify installed GPU drivers or guarantee that
// a local diffusion runtime is available. Generation remains server-side.
export type ImageRuntimeTier = 'capable' | 'limited' | 'unknown';

export interface ImageRuntimeHint {
  tier: ImageRuntimeTier;
  logicalCores: number | null;
  deviceMemoryGb: number | null;
  webglAvailable: boolean;
  recommendation: string;
}

export function inspectImageRuntime(env?: {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  webglAvailable?: boolean;
}): ImageRuntimeHint {
  const source = env ?? (typeof navigator !== 'undefined' ? {
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
    webglAvailable: (() => {
      try {
        if (typeof document === 'undefined') return false;
        const canvas = document.createElement('canvas');
        return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
      } catch { return false; }
    })(),
  } : {});
  const cores = Number.isFinite(source.hardwareConcurrency) ? Number(source.hardwareConcurrency) : null;
  const memory = Number.isFinite(source.deviceMemory) ? Number(source.deviceMemory) : null;
  const webgl = source.webglAvailable === true;
  const limited = (cores !== null && cores < 4) || (memory !== null && memory < 4) || !webgl;
  return {
    tier: cores === null && memory === null ? 'unknown' : limited ? 'limited' : 'capable',
    logicalCores: cores,
    deviceMemoryGb: memory,
    webglAvailable: webgl,
    recommendation: limited
      ? 'Use this PC as a browser client. Run image generation on a separate reachable PROMORA engine host, or expect very slow CPU generation.'
      : 'This browser appears suitable for the PROMORA client. Actual AI generation speed depends on the connected engine host, not this browser check.',
  };
}
