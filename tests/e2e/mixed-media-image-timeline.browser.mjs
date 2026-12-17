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

    const imageCanvas = document.createElement('canvas');
    imageCanvas.width = 160;
    imageCanvas.height = 160;
    const imageCtx = imageCanvas.getContext('2d');
    if (!imageCtx) throw new Error('Canvas 2D unavailable.');
    imageCtx.fillStyle = '#19c37d';
    imageCtx.fillRect(0, 0, 160, 160);
    const imageBlob = await new Promise(resolve => imageCanvas.toBlob(resolve, 'image/png'));
    if (!imageBlob) throw new Error('Could not create PNG fixture.');
    const imageCheck = media.validateMediaFile({ name: 'timeline.png', type: imageBlob.type, size: imageBlob.size }, 'image');
    if (!imageCheck.ok) throw new Error(imageCheck.error || 'PNG rejected.');
    for (const type of ['image/svg+xml', 'image/gif', 'image/avif']) {
      if (media.validateMediaFile({ name: 'unsupported', type, size: 100 }, 'image').ok) {
        throw new Error('Unsupported still-image MIME type accepted: ' + type);
      }
    }

    const videoCanvas = document.createElement('canvas');
    videoCanvas.width = 160;
    videoCanvas.height = 160;
    const videoCtx = videoCanvas.getContext('2d');
    if (!videoCtx) throw new Error('Video fixture canvas unavailable.');
    const stream = videoCanvas.captureStream(12);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
    const chunks = [];
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    const videoBlob = await new Promise((resolve, reject) => {
      recorder.onerror = () => reject(new Error('Could not record video fixture.'));
      recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType }));
      recorder.start();
      let frame = 0;
      const paint = () => {
        videoCtx.fillStyle = '#d92f2f';
        videoCtx.fillRect(0, 0, 160, 160);
        frame++;
        if (frame >= 30) {
          clearInterval(timer);
          recorder.stop();
        }
      };
      const timer = setInterval(paint, 100);
      paint();
    });
    stream.getTracks().forEach(track => track.stop());
    const imageUrl = URL.createObjectURL(imageBlob);
    const videoUrl = URL.createObjectURL(videoBlob);
    try {
      const imageSize = await engine.probeImage(imageUrl);
      const videoInfo = await engine.probeVideo(videoUrl);
      if (imageSize.width !== 160 || imageSize.height !== 160) throw new Error('Image probe dimensions incorrect.');
      if (videoInfo.duration < 1 || videoInfo.width !== 160) throw new Error(`Video fixture probe invalid: duration=${videoInfo.duration}, width=${videoInfo.width}, height=${videoInfo.height}.`);

      const project = media.createProject('Mixed media browser acceptance', 60, '1:1');
      project.clips = [
        { ...project.clips[0], label: 'Still image', mediaType: 'image', status: 'ready', srcUrl: imageUrl, sourceDuration: 1.2, trimStart: 0, trimEnd: 1.2 },
        { ...project.clips[1], label: 'Video clip', mediaType: 'video', status: 'ready', srcUrl: videoUrl, sourceDuration: videoInfo.duration, trimStart: 0, trimEnd: videoInfo.duration },
      ];
      const exported = await engine.renderExport({ project, format: 'webm', heightPx: 240 });
      if (!exported.blob.size || !exported.mimeType.includes('webm')) throw new Error('Mixed media export did not produce a valid WebM.');
      const outputUrl = URL.createObjectURL(exported.blob);
      try {
        const output = document.createElement('video');
        output.muted = true;
        output.src = outputUrl;
        await new Promise((resolve, reject) => {
          output.onloadeddata = resolve;
          output.onerror = () => reject(new Error('Exported mixed-media WebM could not be decoded.'));
        });
        output.currentTime = 0.45;
        await new Promise(resolve => { output.onseeked = resolve; });
        const frame = document.createElement('canvas');
        frame.width = output.videoWidth;
        frame.height = output.videoHeight;
        const frameCtx = frame.getContext('2d');
        if (!frameCtx) throw new Error('Could not inspect export frame.');
        frameCtx.drawImage(output, 0, 0);
        const pixel = frameCtx.getImageData(80, 80, 1, 1).data;
        if (!(pixel[1] > pixel[0] + 20)) throw new Error('Still image frame was not rendered in the export.');
        output.currentTime = 1.5;
        await new Promise(resolve => { output.onseeked = resolve; });
        frameCtx.clearRect(0, 0, frame.width, frame.height);
        frameCtx.drawImage(output, 0, 0);
        const videoPixel = frameCtx.getImageData(80, 80, 1, 1).data;
        if (!(videoPixel[0] > videoPixel[1] + 20)) throw new Error('Video frame after the still-image segment was not rendered in the export.');
        return {
          imageBytes: imageBlob.size,
          imageDimensions: imageSize,
          videoDuration: videoInfo.duration,
          exportBytes: exported.blob.size,
          exportMime: exported.mimeType,
          exportDuration: exported.durationSec,
          imageFrameCenterPixel: Array.from(pixel),
          videoFrameCenterPixel: Array.from(videoPixel),
        };
      } finally {
        URL.revokeObjectURL(outputUrl);
      }
    } finally {
      URL.revokeObjectURL(imageUrl);
      URL.revokeObjectURL(videoUrl);
    }
  });
  console.log('PASS still image + video timeline → mixed Browser Export → decoded image frame');
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
}
