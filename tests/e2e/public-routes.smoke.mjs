import { chromium } from 'playwright';

const baseUrl = process.env.PROMORA_SMOKE_URL || 'http://127.0.0.1:5173';
const routes = [
  '/',
  '/features',
  '/how-it-works',
  '/solutions',
  '/pricing',
  '/about',
  '/contact',
  '/faq',
  '/login',
  '/signup',
  '/forgot-password',
];
const browser = await chromium.launch({ headless: true });
const failures = [];
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (error) => failures.push(`Browser runtime error: ${error.message}`));

  for (const route of routes) {
    const response = await page.goto(new URL(route, baseUrl).toString(), { waitUntil: 'domcontentloaded' });
    await page.locator('#root').waitFor({ state: 'attached' });
    await page.waitForFunction(() => {
      const root = document.querySelector('#root');
      return Boolean(root && root.textContent && root.textContent.trim().length > 20);
    });
    const status = response?.status() ?? 0;
    const text = (await page.locator('#root').innerText()).trim();
    if (status < 200 || status >= 400) failures.push(`${route}: HTTP ${status}`);
    if (text.length < 20) failures.push(`${route}: rendered content is unexpectedly empty`);
    console.log(`PASS ${route} (HTTP ${status}, ${text.length} visible characters)`);
  }
} catch (error) {
  failures.push(error instanceof Error ? error.stack || error.message : String(error));
} finally {
  await browser.close();
}

if (failures.length) {
  console.error('\nBrowser smoke test failures:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`\nAll ${routes.length} public/auth routes rendered successfully in Chromium.`);
}
