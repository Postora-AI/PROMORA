# PROMORA × HyperFrames — Free Local Rendering Adoption Plan

**Status:** architecture / implementation gate (no runtime integration claimed)  
**Target branch:** `feature/hyperframes-free-local-renderer`  
**Base:** `feature/staging-compatible-integration-audit` at `47c9a5ac8113298e2733ea945d4487a777998855`

## Decision

Adopt HyperFrames as a **video composition and rendering engine**, not as an AI video-generation provider and not as a replacement for PROMORA's Video Studio.

HyperFrames is Apache-2.0 licensed and can render HTML/CSS/JavaScript compositions to MP4, WebM, MOV, GIF, PNG sequences, and HLS. The local CLI/producer path uses Node.js, Chromium/Puppeteer, and FFmpeg. The hosted HyperFrames Cloud and AWS Lambda paths are explicitly out of scope for PROMORA's $0-only launch.

## What PROMORA can safely gain

- Turn an approved storyboard into an editable HTML composition.
- Animate scene cards, typography, brand colors, captions, lower-thirds, transitions, and simple motion graphics.
- Compose user-uploaded / workspace-authorized images, video clips, and audio into a finished video.
- Produce Shorts/Reels layouts (9:16), landscape (16:9), square (1:1), and other explicitly supported aspect ratios.
- Mix supplied voiceover/music and render MP4/WebM/GIF locally.
- Reuse reviewed HyperFrames catalog blocks for transitions, captions, charts, maps, and overlays, subject to license/attribution review.

## Important product boundary: rendering is not AI footage generation

HyperFrames renders compositions; it does not itself provide an unlimited text-to-video model. It can animate supplied assets and generated HTML scenes, but it cannot promise original AI-generated footage for every scene.

For the initial free-only product:
- Keep paid, trial-only, daily/monthly-capped, credit-metered, or usage-limited AI models hidden/unavailable.
- Do not call the existing paid/credit-metered `ai-video-generate` endpoint from the free rendering flow.
- Do not debit PROMORA AI credits for local composition/rendering.
- Allow rendering from user-owned uploads, workspace-authorized media, and locally authored graphics.
- Add a model to the visible model list only after its provider terms and limits prove genuinely free and unlimited; otherwise omit it.
- Do not describe Gemini Free Tier or any quota-limited free tier as unlimited.

## Current PROMORA compatibility findings

The inspected integration base is PR #48's branch, not `main`:
- `src/pages/Studios.tsx` contains the current Video Studio storyboard/concept/script UI.
- Its current `renderVideo` handler invokes `ai-video-generate`; that Edge Function requires both AI master/video gates, checks workspace entitlement, debits 100 credits, calls a Gemini video model, and currently returns `persistence: "temporary_response_only"`.
- This paid/credit-metered path is not eligible for the initial free-only rendering workflow.
- The UI currently describes actual rendering as provider-dependent. HyperFrames can provide a separate render path without pretending it generated footage.
- The repo's older FFmpeg hardening PR #12 is based on a different Arena branch and is not safe to merge blindly. Its upload/path validation ideas should be reviewed and selectively ported only after compatibility checks.

## Proposed architecture

1. **Video Studio authoring (existing UI):** preserve concept/script/storyboard editing. Add an explicit “Render from assets” path, separate from AI video generation.
2. **Composition builder (new isolated module):** convert validated scene data and selected workspace media into a deterministic HyperFrames HTML composition. Escape all user text; never interpolate untrusted input as executable HTML/JS.
3. **Local/self-hosted renderer (separate Node service):** run HyperFrames CLI/producer with Node.js >=22.19, Chromium/Puppeteer, and FFmpeg on the user's own machine or infrastructure they control. No paid hosted renderer is required by the architecture.
4. **Render job boundary:** authenticate the user, verify workspace membership and media ownership, issue short-lived access to selected assets, and return a render job ID/status/result. Never expose Supabase service-role credentials or provider secrets to the browser.
5. **Output handling:** default to local download from the renderer. Workspace persistence is optional and must respect the actual Supabase Storage quota/limits; do not promise unlimited cloud storage.
6. **Progressive enhancement:** browser preview and storyboard remain available if the local renderer is not connected. Clearly label render availability rather than showing a fake success state.

### Initial API contract (to be implemented and tested)

- `POST /v1/render-jobs`: accepts a validated composition manifest, output format, aspect ratio, duration, and authorized asset references.
- `GET /v1/render-jobs/:id`: returns `queued | running | succeeded | failed` plus bounded progress and a safe error code.
- `GET /v1/render-jobs/:id/output`: streams the completed output only to the authorized requester.
- Renderer must bind to localhost by default. Remote/self-hosted deployments require TLS, explicit origin allowlisting, authentication, and workspace authorization.

No endpoint is considered implemented by this plan.

## Security and resource controls required before runtime enablement

- Use server-generated temporary directories and filenames; ignore client filenames and extensions.
- Allow only known media fields and supported formats; inspect file signatures, enforce byte/duration/count limits, and reject duplicate/unexpected parts.
- Prevent path traversal, symlink escape, arbitrary URL fetches/SSRF, and access to files outside the job directory.
- Do not execute user-supplied arbitrary HTML/JavaScript. Generate composition markup from trusted templates and escaped data.
- Restrict FFmpeg filters/options to allowlists; never pass user text as a shell command.
- Run each render in an isolated process/container with concurrency, CPU, memory, disk, timeout, and cleanup limits.
- Verify output container, codec, dimensions, duration, and file size before returning it.
- Enforce user/workspace ownership for every source asset and result; keep private media private.
- Add idempotency, safe retry behavior, cancellation, cleanup, and audit logging without logging prompts, tokens, or private media URLs.

## $0 cost and “unlimited” truthfulness

- HyperFrames source code is free under Apache-2.0; local rendering has no per-render software/API fee.
- “Unlimited” is only a local-use target bounded by the user's own CPU/GPU, RAM, disk, and runtime. It is not unlimited cloud compute, storage, bandwidth, or hosted rendering.
- Exclude HyperFrames Cloud, AWS Lambda, paid rendering hosts, and any service with quotas/credits from the initial path.
- No AI video model is bundled or implied by this renderer.

## License compliance

When distributing HyperFrames code or modified portions, include the Apache-2.0 license and preserve applicable copyright, patent, trademark, and attribution notices. Mark modified upstream files. Do not imply PROMORA is affiliated with or endorsed by HeyGen.

## Implementation sequence / acceptance gates

1. Confirm the active Video Studio base and keep this work stacked on the PR #48 integration branch; do not merge or rewrite PR #48.
2. Build and unit-test a pure composition-manifest validator/builder (no renderer process, network, or database side effects).
3. Add a local renderer service using the pinned HyperFrames packages; run its lint/check/render flow against a small deterministic fixture.
4. Add security tests for malicious filenames, path traversal, untrusted markup, oversized inputs, unsupported codecs, unauthorized assets, output validation, timeout, and cleanup.
5. Add the opt-in Video Studio render-from-assets UI and preserve the storyboard/script export fallback.
6. Run repository typecheck/build, unit/security tests, renderer fixture tests, and desktop/mobile browser QA.
7. Verify a real local render end-to-end. Only then report rendering as implemented. Do not deploy or enable production.

## Explicit non-goals

- No paid AI video generation, provider API, credits, or subscriptions.
- No HyperFrames Cloud / AWS Lambda / paid hosted rendering.
- No main/Production changes, no Stripe/payment changes, and no Supabase migration or secret changes in this adoption plan.


## Prototype implementation update

A first isolated local-renderer companion now exists under `tools/hyperframes-local-renderer/`:
- Pinned `@hyperframes/cli@0.10.46` (the CLI package declares Apache-2.0; Node.js >=22.19).
- A pure composition builder validates title, aspect ratio, scene text, per-scene duration, and total duration; it HTML-escapes every user-controlled string and emits static timed clips only.
- A localhost-only Node HTTP adapter requires a 32+ character bearer token and an exact allowed PROMORA origin; it accepts only the bounded storyboard JSON contract, runs fixed HyperFrames CLI commands without a shell, limits concurrent renders/time/output, and removes temporary project/output files.
- Built-in Node tests cover composition validation/escaping plus HTTP bearer auth, exact-origin CORS/preflight, malformed and oversized JSON, invalid scene limits, concurrent-render rejection, no-store responses, and cleanup after renderer failure (12 tests total).

This prototype is intentionally text/storyboard-only. It does not yet accept uploaded media, voice files, or remote URLs. An opt-in Video Studio UI path now sends the current storyboard to the user's loopback renderer using a manually entered token and downloads the returned MP4; the token is held only in React component state. The UI path, real browser CORS/private-network behavior, and real-machine end-to-end render remain unverified. Do not describe the feature as Preview-ready until those gates pass.

The pinned CLI package is used rather than the Producer package because the current npm metadata for `@hyperframes/producer` does not declare a license, while `@hyperframes/cli@0.10.46` explicitly declares Apache-2.0. Recheck upstream package metadata before any dependency upgrade.


## CI coverage

A dedicated GitHub Actions workflow syntax-checks the renderer modules, runs composition/API security tests, and runs PROMORA dependency install, typecheck, and production build on relevant PR/push changes. A separate `npm run acceptance` script installs nothing automatically: it prepares the pinned HyperFrames browser, checks `doctor --json`'s `renderReady` gate, renders a deterministic fixture, and verifies the H.264 MP4 with FFprobe. This real-render script has not yet been run; a passing unit workflow does not claim a real MP4 render passed.


The current local companion is desktop-only: it requires Node.js, Chrome headless shell, and FFmpeg on the same computer as the browser. Android/iOS browser support is not available in this architecture. Do not show this path as mobile-ready; a future mobile experience needs a separate supported rendering strategy that still meets the no-paid-service requirement.


## Browser local-network permission gate

The browser integration uses a user-clicked request to `http://127.0.0.1` with `targetAddressSpace: "loopback"`. The PROMORA page must be served from HTTPS, and Chromium may prompt the user to grant Loopback Network Access. The UI tells users to allow this only when they intentionally started their local renderer. Standard exact-origin CORS is used; deprecated Private Network Access preflight headers are not added. This behavior still requires browser/device QA before release.
