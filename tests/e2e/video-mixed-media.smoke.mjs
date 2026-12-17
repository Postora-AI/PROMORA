import { chromium } from 'playwright';

const baseUrl = process.env.PROMORA_SMOKE_URL || 'http://127.0.0.1:5173';
const browser = await chromium.launch({ headless: true });
const failures = [];

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => failures.push(`Browser runtime error: ${error.message}`));

  await page.goto(new URL('/app/video', baseUrl).toString(), { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: /60.?90 second videos/i }).waitFor().catch(async error => {\n    console.error('Video Studio route diagnostic:', { url: page.url(), text: (await page.locator('#root').innerText()).slice(0, 1800) });\n    throw error;\n  });

  // Generate a real PNG fixture in Chromium; no network or external media is used.
  const pngBase64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 320; canvas.height = 180;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable for image fixture');
    ctx.fillStyle = '#b21f3b'; ctx.fillRect(0, 0, 320, 180);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 28px sans-serif'; ctx.fillText('PROMORA STILL', 30, 100);
    return canvas.toDataURL('image/png').split(',')[1];
  });

  const firstUpload = page.locator('label[aria-label="Upload video or image to Clip 1"] input[type="file"]');
  await firstUpload.setInputFiles({
    name: 'promora-still.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBase64, 'base64'),
  });
  await page.getByAltText('Clip 1 thumbnail').waitFor({ state: 'visible' });
  await page.getByAltText('Clip 1 preview').waitFor({ state: 'visible' });
  console.log('PASS still image upload, timeline thumbnail and preview');

  // Record a short browser-generated WebM clip, then upload it as user-owned footage.
  const webmBase64 = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 320; canvas.height = 180;
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof MediaRecorder === 'undefined') throw new Error('MediaRecorder unavailable');
    const stream = canvas.captureStream(12);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' });
    const chunks = [];
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    const stopped = new Promise(resolve => { recorder.onstop = resolve; });
    recorder.start();
    for (let frame = 0; frame < 18; frame++) {
      ctx.fillStyle = frame % 2 ? '#102b48' : '#18704b';
      ctx.fillRect(0, 0, 320, 180);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 24px sans-serif'; ctx.fillText(`FRAME ${frame}`, 30, 95);
      await new Promise(resolve => setTimeout(resolve, 85));
    }
    recorder.stop();
    await stopped;
    stream.getTracks().forEach(track => track.stop());
    const blob = new Blob(chunks, { type: 'video/webm' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  });

  await page.getByRole('button', { name: 'Add 15s segment' }).click();
  const secondUpload = page.locator('label[aria-label="Upload video or image to Clip 2"] input[type="file"]');
  await secondUpload.setInputFiles({
    name: 'promora-motion.webm',
    mimeType: 'video/webm',
    buffer: Buffer.from(webmBase64, 'base64'),
  });
  await page.locator('video[preload="metadata"]').first().waitFor({ state: 'attached' });
  await page.getByText('2/5 clips ready').waitFor({ state: 'visible' }).catch(() => undefined);
  await page.getByRole('heading', { name: 'Export video' }).scrollIntoViewIfNeeded();

  const exportButton = page.getByRole('button', { name: /Export WEBM/i });
  await exportButton.click();
  await page.getByText(/Export ready — WEBM/i).waitFor({ timeout: 90000 });
  const downloadLink = page.getByRole('link', { name: 'Download WEBM' });
  await downloadLink.waitFor({ state: 'visible' });
  const href = await downloadLink.getAttribute('href');
  if (!href?.startsWith('blob:')) throw new Error('Browser export did not produce a local downloadable Blob URL');

  console.log('PASS mixed still-image + video upload and Browser WebM export');
} catch (error) {
  failures.push(error instanceof Error ? error.stack || error.message : String(error));
} finally {
  await browser.close();
}

if (failures.length) {
  console.error('Mixed-media browser QA failures:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log('Mixed-media upload and Browser Export acceptance passed.');
}
