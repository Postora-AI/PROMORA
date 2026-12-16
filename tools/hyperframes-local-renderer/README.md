# PROMORA HyperFrames Local Renderer

This opt-in local companion renders text/storyboard scenes into MP4 using the pinned open-source HyperFrames CLI. It does not generate AI footage, upload files, spend PROMORA credits, or use a paid video API.

## Requirements
- Desktop Windows/macOS/Linux; mobile browsers are not supported.
- Node.js 22.19 or newer.
- FFmpeg and FFprobe installed and available on PATH.
- A compatible Chrome headless shell (installed by HyperFrames).
- CPU, RAM and disk space on this computer.

## First-time setup
Open a terminal in this folder and run:

```sh
npm install
npx hyperframes doctor
npx hyperframes browser ensure
```

Create a random local token (32+ characters):

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Copy the generated token and start the local renderer. For Preview, set the origin to the exact URL in your browser address bar (no trailing slash):

**Windows PowerShell**
```powershell
$env:PROMORA_RENDER_TOKEN = "paste-generated-token"
$env:PROMORA_ALLOWED_ORIGIN = "https://promora-preview.jawadazimkhan.workers.dev"
npm start
```

**macOS/Linux**
```sh
PROMORA_RENDER_TOKEN='paste-generated-token' PROMORA_ALLOWED_ORIGIN='https://promora-preview.jawadazimkhan.workers.dev' npm start
```

Keep this terminal open while rendering. Paste the same token into the HyperFrames field in Video Studio. Only allow the browser's loopback permission after you started this local server. Never share or commit the token.

## Limits
- Static text/storyboard cards only; uploaded footage, images and music are not included.
- 9:16, 16:9 or 1:1; up to 20 scenes; each 2–12 seconds; total up to 90 seconds.
- One render at a time; temporary files are deleted after rendering.
- No per-render API/software fee; it uses your computer's CPU, memory, disk, electricity and local dependencies. It is not unlimited cloud rendering.

For videos containing your uploaded footage and music, use Video Studio's **Browser Export** instead.

## Tests
Run `npm test`. Real MP4 acceptance: `npm run acceptance`.
