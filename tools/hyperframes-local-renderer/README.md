# PROMORA HyperFrames Local Renderer

This is an **opt-in local rendering companion**, not a hosted PROMORA service. It renders text/storyboard scenes into MP4 using the open-source HyperFrames CLI. It does not generate AI footage, use a paid model, debit PROMORA credits, or upload output to cloud storage.

## Requirements

- Desktop computer only for the current prototype; Android/iOS browsers cannot run this local Node/Chrome/FFmpeg companion.
- Node.js 22.19 or newer
- FFmpeg and FFprobe installed and available on PATH
- The pinned HyperFrames CLI downloads/uses its matching Chrome headless shell
- A machine with enough free RAM, CPU and disk for the chosen video resolution

## Windows one-click start

**Simplest option:** download [PROMORA-LOCAL-RENDERER-START.bat](https://github.com/Postora-AI/PROMORA/raw/refs/heads/feature/preview-ux-media-agent-fixes/PROMORA-LOCAL-RENDERER-START.bat) and double-click it. It downloads the public repository archive, copies only the local renderer into your user profile, and opens the guided setup. No Git clone or manual folder navigation is needed.

Prerequisites: Node.js 22.19+ and FFmpeg/FFprobe installed and available on PATH. The guided setup checks these before starting and tells you what is missing.

If you already downloaded the repository, you can instead double-click `start-windows.bat` in this folder. The launcher will:

1. Ask for the exact PROMORA Preview URL (press Enter to use the current Preview origin).
2. Install the pinned HyperFrames package if it is not already installed.
3. Run the renderer security tests and real MP4/FFprobe acceptance check.
4. Generate a fresh 32-byte local token, copy it to the clipboard, and start the loopback-only service.

Keep the opened window running. In the PR #54 Preview, open Video Studio, paste the clipboard token into the HyperFrames local renderer panel, click Render, and allow Chrome's Loopback Network Access prompt for that site. Press Ctrl+C in the launcher window to stop the service. The token is generated locally and is never written to the repository.

If Node.js or FFmpeg/FFprobe is missing, the launcher stops and explains which prerequisite must be installed; it does not change Windows system settings or install software silently.


After Node.js 22.19+ and FFmpeg/FFprobe are installed and available on PATH, double-click `start-windows.bat` in this folder. The launcher will:

1. Ask for the exact PROMORA Preview URL (press Enter to use the current Preview origin).
2. Install the pinned HyperFrames package if it is not already installed.
3. Run the renderer security tests and real MP4/FFprobe acceptance check.
4. Generate a fresh 32-byte local token, copy it to the clipboard, and start the loopback-only service.

Keep the opened window running. In the PR #54 Preview, open Video Studio, paste the clipboard token into the HyperFrames local renderer panel, click Render, and allow Chrome's Loopback Network Access prompt for that site. Press Ctrl+C in the launcher window to stop the service. The token is generated locally and is never written to the repository.

If Node.js or FFmpeg/FFprobe is missing, the launcher stops and explains which prerequisite must be installed; it does not change Windows system settings or install software silently.

## Install and start

From this directory:

```sh
npm install
npx hyperframes doctor
npx hyperframes browser ensure
```

Generate a cryptographically random token (at least 32 characters) with Node.js:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Copy the generated value into `PROMORA_RENDER_TOKEN`. Set `PROMORA_ALLOWED_ORIGIN` to the exact PROMORA browser origin, with no path or trailing slash. For local Vite development:

```sh
PROMORA_RENDER_TOKEN='paste-the-generated-token-here' \
PROMORA_ALLOWED_ORIGIN='http://localhost:5173' \
npm start
```

Windows PowerShell:

```powershell
$env:PROMORA_RENDER_TOKEN = "paste-the-generated-token-here"
$env:PROMORA_ALLOWED_ORIGIN = "http://localhost:5173"
npm start
```

For Preview/hosted PROMORA, replace the origin with the exact HTTPS origin shown in your browser address bar. Do not use wildcards. The service binds only to `127.0.0.1`; it does not accept remote bind addresses. The token is a local secret: never commit it, paste it into public issue threads, or expose it in browser logs. The app integration asks the user to pair their local renderer and keeps the token only in component memory. Chromium-based browsers may show a Loopback Network Access permission prompt. The render request must be initiated by an explicit user click and declare `targetAddressSpace: 'loopback'`. Do not add obsolete Private Network Access preflight headers.

## API

- `GET /health` — authenticated local health check.
- `POST /v1/render` — authenticated JSON request; returns an MP4 binary response.

Example request:

```json
{
  "title": "PROMORA launch",
  "aspectRatio": "9:16",
  "scenes": [
    {
      "visual": "A better way to plan",
      "subtitle": "Create more",
      "voiceover": "",
      "durationSeconds": 5
    },
    {
      "visual": "Publish with confidence",
      "subtitle": "Stay consistent",
      "voiceover": "",
      "durationSeconds": 5
    }
  ]
}
```

Request headers: `Authorization: Bearer <local-token>` and `Content-Type: application/json`.

## Initial scope and limits

- Static text/storyboard compositions only; no user-supplied HTML, JavaScript, remote URLs, uploaded media, or arbitrary FFmpeg options.
- Aspect ratios: 9:16, 16:9, 1:1.
- Up to 20 scenes, 2–12 seconds per scene, and 90 seconds total.
- One render at a time, 180-second process timeout, 100 MiB output cap.
- Temporary projects and output files are deleted after the response.
- Local rendering has no per-render software/API fee. It is bounded by the user's own hardware, electricity, storage and bandwidth; this is not unlimited cloud rendering.

## Security notes

- Exact-origin CORS allowlist and mandatory bearer authentication.
- Loopback-only listener; no wildcard CORS or public bind option.
- User text is HTML-escaped and bounded; no arbitrary markup or script input.
- Server-generated temporary paths and output names; no client-supplied filesystem paths.
- Child processes are started without a shell; only fixed CLI arguments and server-generated paths are passed. HyperFrames/FFprobe receive a minimal environment allowlist, not the local bearer token, PROMORA origin, provider keys, or unrelated shell secrets.
- No workspace credentials, Supabase service-role key, provider key, or PROMORA session token is accepted by this service.

## Tests

```sh
npm test
```

The tests cover composition validation/escaping and the HTTP adapter's bearer authentication, exact-origin CORS/preflight, malformed and oversized requests, scene limits, concurrency rejection, and no-store MP4 responses.

### Real MP4 acceptance (automatic on PR, manual locally)

After installing this companion's pinned CLI and FFmpeg as shown above, run from this directory:

```sh
npm run acceptance
```

The single acceptance script first runs `hyperframes browser ensure` and `hyperframes doctor --json`, then checks the `renderReady` gate before rendering a temporary two-scene 9:16 fixture. It runs the CLI's `check` and `render` commands and verifies the resulting H.264 MP4 with FFprobe (codec, 1080×1920 dimensions, 3–6 second duration, and bounded file size), then deletes the temporary files. The HyperFrames GitHub Actions workflow runs this acceptance automatically on relevant pull-request updates and can also be started manually. To run it on your own computer, use the command below.

A successful CI MP4 acceptance proves the local renderer can create a valid MP4 in its Linux test environment. It does not prove your Windows desktop browser's Loopback Network Access/CORS permission works; complete that separate browser test before general release.

## License

HyperFrames CLI is pinned to the published `hyperframes@0.10.46` npm package, whose package metadata declares Apache-2.0. PROMORA's adapter code remains part of the PROMORA repository; preserve upstream license and notice files when distributing the CLI or any copied upstream source.
