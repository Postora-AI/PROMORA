# PROMORA Render Service

Server-side FFmpeg renderer used by the `ai-render` Edge Function.
Produces genuine MP4 (H.264/AAC) and WebM (VP9/Opus) at 720p/1080p with
trimming, xfade transitions, eq filters, text overlays, burned captions,
background music mixing, and volume/mute control. Output is ffprobe-validated
(container, codec, height, duration) before success is reported.

## Run
```bash
npm install
RENDER_SHARED_SECRET=<secret> PORT=8787 npm start
# or: docker build -t promora-render . && docker run -p 8787:8787 -e RENDER_SHARED_SECRET=... promora-render
```
FFmpeg resolution: `FFMPEG_PATH` env → `ffmpeg-static` → `ffmpeg` on PATH
(the Dockerfile installs ffmpeg + DejaVu fonts via apk).

## API (all but /health require X-Render-Secret)
- `POST /render` — multipart: `spec` JSON + `clip0..clipN` files + optional `music`
- `GET /jobs/:id` — `{status, progress, probe, warnings, error}`
- `GET /jobs/:id/file` — rendered bytes (only when succeeded)
- `DELETE /jobs/:id` — cancel a running render
