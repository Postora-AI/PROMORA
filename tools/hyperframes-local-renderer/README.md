# PROMORA HyperFrames Local Renderer

This is an **opt-in local rendering companion**, not a hosted PROMORA service. It renders text/storyboard scenes into MP4 using the open-source HyperFrames CLI. It does not generate AI footage, use a paid model, debit PROMORA credits, or upload output to cloud storage.

## Requirements

- Desktop computer only for the current prototype; Android/iOS browsers cannot run this local Node/Chrome/FFmpeg companion.
- Node.js 22.19 or newer
- FFmpeg and FFprobe installed and available on PATH
- The pinned HyperFrames CLI downloads/uses its matching Chrome headless shell
- A machine with enough free RAM, CPU and disk for the chosen video resolution

## Install and start

From this directory:

```sh
npm install
npx hyperframes doctor
npx hyperframes browser ensure
```

Set a strong local bearer token (at least 32 characters) and the exact PROMORA origin. Do not use wildcards:

```sh
PROMORA_RENDER_TOKEN='replace-with-a-random-secret-at-least-32-characters' \
PROMORA_ALLOWED_ORIGIN='http://localhost:5173' \
npm start
```

The service binds only to `127.0.0.1`. It does not accept remote bind addresses. The token is a local secret: never commit it, paste it into public issue threads, or expose it in browser logs. The app integration asks the user to pair their local renderer and keeps the token only in component memory. The PROMORA page must be served over HTTPS; Chromium-based browsers can show a Loopback Network Access permission prompt. The render request must be initiated by an explicit user click and declare `targetAddressSpace: 'loopback'`. Do not add obsolete Private Network Access preflight headers.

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
- Child process is started without a shell; only fixed CLI arguments and server-generated paths are passed.
- No workspace credentials, Supabase service-role key, provider key, or PROMORA session token is accepted by this service.

## Tests

```sh
npm test
```

The tests cover composition validation/escaping and the HTTP adapter's bearer authentication, exact-origin CORS/preflight, malformed and oversized requests, scene limits, concurrency rejection, and no-store MP4 responses.

### Real MP4 acceptance (manual)

After installing this companion's pinned CLI and preparing its browser as shown above, run:

```sh
node verify-real-render.mjs
```

This creates a temporary two-second 9:16 fixture, runs the installed CLI's `check` and `render` commands, verifies the resulting H.264 MP4 with FFprobe (codec, 1080×1920 dimensions, duration, and bounded file size), then deletes the temporary files. The GitHub Actions workflow also exposes a separate `workflow_dispatch`-only acceptance job; it is intentionally not run on every PR to avoid spending CI minutes on browser downloads and video encoding.

A successful unit-test workflow does not imply this real-render gate passed. Record the manual acceptance result for the target desktop browser before enabling the Video Studio UI.

## License

HyperFrames CLI is pinned to `@hyperframes/cli@0.10.46`, whose package metadata declares Apache-2.0. PROMORA's adapter code remains part of the PROMORA repository; preserve upstream license and notice files when distributing the CLI or any copied upstream source.
