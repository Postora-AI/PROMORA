import { chromium } from 'playwright';

const baseUrl = process.env.PROMORA_E2E_URL || 'http://127.0.0.1:5173';
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => { throw error; });
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  const result = await page.evaluate(async () => {
    const media = await import('/src/lib/media.ts');
    const engine = await import('/src/lib/mediaEngine.ts');

    // Create a real PNG Blob in Chromium, then exercise the same validator,
    // image probe, timeline model and MediaRecorder export used by Video Studio.
    const source = document.createElement('canvas');
    source.width = 160;
    source.height = 160;
    const sourceCtx = source.getContext('2d');
    if (!sourceCtx) throw new Error('Canvas 2D unavailable in browser test.');
    sourceCtx.fillStyle = '#19c37d';
    sourceCtx.fillRect(0, 0, 160, 160);
    const png = await new Promise(resolve => source.toBlob(resolve, 'image/png'));
    if (!png) throw new Error('Chromium could not encode the fixture PNG.');
    const validation = media.validateMediaFile({ name: 'acceptance.png', type: png.type, size: png.size }, 'image');
    if (!validation.ok) throw new Error(validation.error || 'PNG was rejected.');
    const rejected = ['image/svg+xml', 'image/gif', 'image/avif'].map(type =>
      media.validateMediaFile({ name: 'rejected', type, size: 100 }, 'image').ok
    );
    if (rejected.some(Boolean)) throw new Error('Unsupported still-image MIME type was accepted.');

    const imageUrl = URL.createObjectURL(png);
    try {
      const dimensions = await engine.probeImage(imageUrl);
      if (dimensions.width !== 160 || dimensions.height !== 160) throw new Error('PNG image probe returned incorrect dimensions.');
      const project = media.createProject('Image timeline browser acceptance', 60, '1:1');
      project.clips = [{
        ...project.clips[0],
        label: 'Image 1',
        status: 'ready',
        mediaType: 'image',
        srcUrl: imageUrl,
        sourceDuration: 1.5,
        trimStart: 0,
        trimEnd: 1.5,
      }];
      const exported = await engine.renderExport({ project, format: 'webm', heightPx: 240 });
      if (!exported.blob.size) throw new Error('Browser Export returned an empty file.');
      if (!exported.mimeType.includes('webm')) throw new Error('Browser Export did not produce a WebM container.');

      const outputUrl = URL.createObjectURL(exported.blob);
      try {
        const video = document.createElement('video');
        video.muted = true;
        video.src = outputUrl;
        await new Promise((resolve, reject) => {
          video.onloadeddata = resolve;
          video.onerror = () => reject(new Error('Exported WebM could not be decoded in Chromium.'));
        });
        video.currentTime = Math.min(0.5, Math.max(0, video.duration / 2));
        await new Promise(resolve => { video.onseeked = resolve; });
        const frame = document.createElement('canvas');
        frame.width = video.videoWidth;
        frame.height = video.videoHeight;
        const frameCtx = frame.getContext('2d');
        if (!frameCtx) throw new Error('Could not inspect the exported frame.');
        frameCtx.drawImage(video, 0, 0);
        const pixel = frameCtx.getImageData(Math.floor(frame.width / 2), Math.floor(frame.height / 2), 1, 1).data;
        if (!(pixel[1] > pixel[0] + 25 && pixel[1] > pixel[2] - 30)) {
          throw new Error('The exported frame does not contain the uploaded still image.');
        }
        return {
          pngBytes: png.size,
          dimensions,
          rejectedMimeTypes: ['image/svg+xml', 'image/gif', 'image/avif'],
          exportBytes: exported.blob.size,
          exportMime: exported.mimeType,
          exportDuration: exported.durationSec,
          centerPixel: Array.from(pixel),
        };
      } finally {
        URL.revokeObjectURL(outputUrl);
      }
    } finally {
      URL.revokeObjectURL(imageUrl);
    }
  });
  console.log('PASS image upload validation → image probe → timeline clip → Browser Export → decoded frame');
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
}
