// Real browser smoke tests for the deployed PROMORA Preview application.
// These tests are intentionally opt-in and use one disposable, non-admin staging
// account. They never create users or mutate workspace data.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const baseURL = process.env.PROMORA_E2E_BASE_URL;
const email = process.env.PROMORA_E2E_USER_EMAIL;
const password = process.env.PROMORA_E2E_USER_PASSWORD;
const baseUrlAvailable = Boolean(baseURL);
const authenticatedTestsEnabled = Boolean(baseURL && email && password);

if (baseUrlAvailable) {
  const parsed = new URL(baseURL);
  const allowedHost = parsed.hostname === 'promora-preview.jawadazimkhan.workers.dev'
    || parsed.hostname === 'promora-preview.pages.dev'
    || parsed.hostname.endsWith('.promora-preview.pages.dev');
  if (parsed.protocol !== 'https:' || !allowedHost) {
    throw new Error('Refusing browser smoke tests: PROMORA_E2E_BASE_URL must belong to the approved PROMORA Preview deployment.');
  }
}

async function launchPage(t) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  t.after(async () => browser.close());
  const context = await browser.newContext();
  t.after(async () => context.close());
  return context.newPage();
}

async function signIn(page, next = '/app') {
  await page.goto(new URL(`/login?next=${encodeURIComponent(next)}`, baseURL).toString());
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log In' }).click();
  await page.waitForURL(url => url.pathname.startsWith('/app'), { timeout: 25_000 });
}

test('anonymous visitor is redirected from protected workspace and intended route is retained',
  { skip: !baseUrlAvailable ? 'requires an approved PROMORA_E2E_BASE_URL' : false },
  async t => {
    const page = await launchPage(t);
    await page.goto(new URL('/app/calendar?view=week', baseURL).toString());
    await page.waitForURL(url => url.pathname === '/login', { timeout: 15_000 });
    const url = new URL(page.url());
    assert.equal(url.pathname, '/login');
    assert.equal(url.searchParams.get('next'), '/app/calendar?view=week');
  });

test('real Supabase login establishes a browser session that survives reload',
  { skip: !authenticatedTestsEnabled ? 'requires dedicated staging user secrets' : false },
  async t => {
    const page = await launchPage(t);
    await signIn(page);
    assert.match(new URL(page.url()).pathname, /^\/app(?:\/|$)/);
    await page.reload();
    await page.waitForURL(url => url.pathname.startsWith('/app'), { timeout: 15_000 });
    assert.doesNotMatch(await page.locator('body').innerText(), /Checking your session/i);
  });

test('authenticated non-admin account cannot enter the protected admin area',
  { skip: !authenticatedTestsEnabled ? 'requires a dedicated non-admin staging user' : false },
  async t => {
    const page = await launchPage(t);
    await signIn(page);
    await page.goto(new URL('/admin', baseURL).toString());
    await page.getByRole('heading', { name: 'Administrator role required' }).waitFor({ timeout: 15_000 });
    assert.match(page.url(), /\/admin(?:\/|$)/);
  });

test('Video Studio switches between portrait and landscape previews without calling AI services',
  { skip: !authenticatedTestsEnabled ? 'requires PROMORA_E2E_BASE_URL and dedicated staging user secrets' : false },
  async t => {
    const page = await launchPage(t);
    await signIn(page, '/app/video');
    const ratio = page.getByLabel('Aspect ratio');
    await ratio.waitFor({ state: 'visible', timeout: 15_000 });
    assert.equal(await ratio.inputValue(), '9:16');
    await ratio.selectOption('16:9');
    assert.equal(await ratio.inputValue(), '16:9');
    await page.getByRole('heading', { name: '16:9 preview' }).waitFor({ timeout: 10_000 });
    await ratio.selectOption('9:16');
    assert.equal(await ratio.inputValue(), '9:16');
    await page.getByRole('heading', { name: '9:16 preview' }).waitFor({ timeout: 10_000 });
  });

test('Long Video Editor allows portrait and landscape project ratios before generation',
  { skip: !authenticatedTestsEnabled ? 'requires PROMORA_E2E_BASE_URL and dedicated staging user secrets' : false },
  async t => {
    const page = await launchPage(t);
    await signIn(page, '/app/video-editor');
    await page.goto(new URL('/app/video-editor', baseURL).toString());
    const ratio = page.getByLabel('Aspect ratio');
    await ratio.waitFor({ state: 'visible', timeout: 15_000 });
    assert.equal(await ratio.inputValue(), '9:16');
    await ratio.selectOption('16:9');
    assert.equal(await ratio.inputValue(), '16:9');
    await ratio.selectOption('9:16');
    assert.equal(await ratio.inputValue(), '9:16');
  });
