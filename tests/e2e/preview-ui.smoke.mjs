import { chromium } from "playwright";

const previewUrl = process.env.PROMORA_PREVIEW_URL;
if (!previewUrl) throw new Error("PROMORA_PREVIEW_URL is required");

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const pageErrors = [];
page.on("pageerror", (error) => pageErrors.push(error.message));

try {
  const homeResponse = await page.goto(previewUrl, {
    waitUntil: "domcontentloaded",
    timeout: 30_000,
  });
  if (!homeResponse || homeResponse.status() >= 400) {
    throw new Error(`Preview homepage failed: HTTP ${homeResponse?.status() ?? "no response"}`);
  }

  const title = await page.title();
  const homeText = await page.locator("body").innerText();
  if (!title.includes("PROMORA") || !homeText.includes("PROMORA")) {
    throw new Error(`Preview homepage did not render PROMORA content (title: ${title})`);
  }
  if (homeText.includes("Something interrupted the experience.")) {
    throw new Error("Preview homepage rendered the React error boundary");
  }
  console.log(`PASS public Preview homepage: HTTP ${homeResponse.status()}, title=${title}`);

  const videoUrl = new URL("/app/video", previewUrl).toString();
  await page.goto(videoUrl, { waitUntil: "domcontentloaded", timeout: 30_000 });
  await page.waitForURL((url) => url.pathname === "/login", { timeout: 15_000 });
  await page.getByRole("heading", { name: "Welcome back" }).waitFor({ timeout: 15_000 });
  await page.getByRole("button", { name: "Log In" }).waitFor({ timeout: 15_000 });
  console.log("PASS protected Video Studio route redirects unauthenticated visitors to the login screen");

  if (pageErrors.length) {
    throw new Error(`Preview UI raised uncaught browser errors: ${pageErrors.join(" | ")}`);
  }
} finally {
  await browser.close();
}
