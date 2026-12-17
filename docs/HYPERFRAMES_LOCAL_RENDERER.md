# HyperFrames local renderer — PROMORA integration

## Scope

This optional desktop companion renders a PROMORA Video Studio storyboard into an MP4 on the user's own computer. It is a composition renderer, not an AI video generator. It does not include the user's uploaded footage or music, call a model provider, use PROMORA credits, upload the output, or require a hosted rendering service.

The initial implementation accepts only bounded text scenes. User-authored scene text is HTML-escaped. Arbitrary HTML, JavaScript, remote URLs, user-supplied filesystem paths and arbitrary FFmpeg arguments are not accepted.

## $0-only boundary

- HyperFrames CLI is pinned to version 0.10.46 and its Apache-2.0 package metadata is checked in CI.
- Rendering runs on the user's own desktop. There is no per-render software/API fee, but the user's electricity, hardware, storage, bandwidth and initial package download are not free.
- No paid hosted renderer, cloud render service, paid AI provider, usage quota, or credit debit is introduced.
- AI video generation, server-side rendering and server STT remain fail-closed until a genuinely unlimited and quota-free provider/renderer is verified.
- Browser Export remains the route for actual uploaded footage and local music.

## Local setup

Requirements: desktop OS, Node.js 22.19+, FFmpeg and FFprobe on PATH, and internet access for the initial pinned package installation.

1. Download or check out this feature branch.
2. Open `tools/hyperframes-local-renderer`.
3. On Windows, double-click `start-windows.bat`; on macOS/Linux, follow the manual commands in that folder's README.
4. Copy the current Preview origin from the Cloudflare Preview comment on Draft PR #63 and paste it when the Windows launcher asks. Do not reuse an older Preview URL; each new Preview deployment can have a different origin.
5. The launcher runs local security tests and real MP4 acceptance before starting the companion.
6. Copy the generated token into Video Studio's HyperFrames panel.
7. Keep the local terminal open while rendering. Stop with Ctrl+C.

The token is kept only in Video Studio component memory and is generated locally. Never commit it or share it in issues/chat. The renderer binds only to 127.0.0.1, requires bearer authentication, checks the exact origin, limits request/output sizes, permits one render at a time, and deletes temporary files after each request.

Chromium may require the user to allow Loopback Network Access for the PROMORA Preview origin. This is a user-controlled browser permission; hosted CI cannot verify the user's desktop permission state.

## Current limits

- Aspect ratios: 9:16, 16:9 and 1:1.
- Up to 20 scenes, 2–12 seconds per scene, 90 seconds total.
- Maximum request body 64 KiB; maximum MP4 output 100 MiB.
- One render at a time; renderer timeout 180 seconds.
- Text/storyboard cards only. No user-uploaded video, audio or images are passed to HyperFrames.
- The output is downloaded locally and is not persisted to workspace storage.

## Validation

The dedicated GitHub Actions workflow checks module syntax, renderer security tests, the pinned CLI version/license, PROMORA typecheck/build, and a real MP4/FFprobe acceptance render on Linux and Windows. A green workflow is CI evidence only; the user's own browser loopback permission and local machine remain a manual check.

## Release safety

This is a Draft feature branch based on `feature/ai-backend-foundation-compatibility-ready`. It must not be merged into `main` or deployed to Production without review. It does not modify Hosted Staging, Stripe/payment, secrets or environment configuration.
