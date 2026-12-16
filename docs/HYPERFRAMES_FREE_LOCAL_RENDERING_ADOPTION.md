# PROMORA × HyperFrames — Free Local Rendering Adoption Plan

**Status:** isolated text-storyboard prototype implemented; current-head GitHub CI passed; real MP4 acceptance passed on an earlier commit and must be repeated on the current head; desktop browser security QA remains pending  
**Target branch:** `feature/preview-ux-media-agent-fixes`  
**Base:** `feature/ai-backend-foundation-compatibility-ready` at `47c9a5ac8113298e2733ea945d4487a777998855`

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

The inspected integration base is PR #47's branch, not `main`:
- `src/pages/VideoEditor.tsx (active route); `src/pages/Studios.tsx` remains a legacy studio component` contains the current Video Studio storyboard/concept/script UI.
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

### Implemented prototype API (text storyboard only)

- `GET /health`: authenticated local renderer health/status response.
- `POST /v1/render`: accepts the bounded storyboard JSON contract and returns a validated MP4 binary response.
- The service binds only to `127.0.0.1`, requires a 32+ character bearer token and canonical exact browser origin, and does not accept media uploads, remote URLs, arbitrary HTML/JavaScript, or client filesystem paths.
- This is a synchronous local prototype, not the future multi-tenant workspace render-job API.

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

1. Confirm the active Video Studio base and keep this work stacked on the PR #47 integration branch; do not merge or rewrite PR #47.
2. Build and unit-test a pure composition-manifest validator/builder (no renderer process, network, or database side effects).
3. **Complete:** add the isolated localhost renderer and HyperFrames project-check/acceptance workflow. **Previously verified on an earlier commit:** real MP4 fixture acceptance; current-head rerun remains pending.
4. **Complete for current scope:** add security tests for bounded inputs, escaped markup, origin/authentication, concurrency, output verification rejection, and cleanup after renderer failure. The process timeout is implemented but is not directly exercised by a timeout-specific test yet. Media-upload/asset authorization tests remain future work because uploads are not supported.
5. **Complete:** add the opt-in Video Studio local storyboard render action and preserve the existing authoring flow.
6. **Complete:** repository typecheck/build and 15 unit/API tests pass. **Pending:** browser Loopback Network Access/CORS and supported desktop browser QA.
7. **Previously complete in CI (earlier commit):** real H.264 1080×1920 MP4 fixture rendered and verified. **Pending on current head:** repeat the real-render acceptance. Do not enable in Preview/Production until both current-head acceptance and desktop browser security QA are complete.

## Explicit non-goals

- No paid AI video generation, provider API, credits, or subscriptions.
- No HyperFrames Cloud / AWS Lambda / paid hosted rendering.
- No main/Production changes, no Stripe/payment changes, and no Supabase migration or secret changes in this adoption plan.


## Prototype implementation update

A first isolated local-renderer companion now exists under `tools/hyperframes-local-renderer/`:
- Pinned `hyperframes@0.10.46` (the CLI package declares Apache-2.0; Node.js >=22.19).
- A pure composition builder validates title, aspect ratio, scene text, per-scene duration, and total duration; it HTML-escapes every user-controlled string and emits static timed clips only.
- A localhost-only Node HTTP adapter requires a 32+ character bearer token and an exact allowed PROMORA origin; it accepts only the bounded storyboard JSON contract, runs fixed HyperFrames CLI commands without a shell, limits concurrent renders/time/output, and removes temporary project/output files.
- Built-in Node tests cover composition validation/escaping plus HTTP bearer auth, canonical exact-origin CORS/preflight, malformed and oversized JSON, invalid scene limits, concurrent-render rejection, no-store responses, MP4 verifier rejection, and cleanup after renderer failure (15 tests total).

This prototype is intentionally text/storyboard-only. It does not yet accept uploaded media, voice files, or remote URLs. An opt-in Video Studio UI path sends the current storyboard to the user's loopback renderer using a manually entered token and downloads the returned MP4; the token is held only in React component state. The GitHub Actions real-render acceptance passed on an earlier commit with H.264 1080×1920 MP4 output and FFprobe validation; repeat it on the current head before treating the current revision as end-to-end verified. The PROMORA browser-to-local-renderer CORS/Loopback Network Access flow and target desktop browser QA remain unverified. Do not describe the feature as Preview-ready until those browser gates pass.

The pinned CLI package is used rather than the Producer package because the current npm metadata for `@hyperframes/producer` does not declare a license, while `hyperframes@0.10.46` explicitly declares Apache-2.0. Recheck upstream package metadata before any dependency upgrade.


## CI coverage

A dedicated GitHub Actions workflow syntax-checks the renderer modules, runs 15 composition/API security tests, verifies the published `hyperframes@0.10.46` package metadata and CLI executable, and runs PROMORA dependency install, typecheck, and production build. The separate `npm run acceptance` script prepares the pinned HyperFrames browser, checks `doctor --json`'s `renderReady` gate, renders a deterministic fixture, and verifies the H.264 MP4 with FFprobe. The latest current-head PR workflow passes syntax checks, 15 tests, package verification, typecheck, and build. Real-render acceptance now runs automatically on relevant pull-request updates as well as manual workflow dispatch; verify the result for the current head before treating the renderer as end-to-end ready. Desktop browser permission/CORS QA is still pending.


The current local companion is desktop-only: it requires Node.js, Chrome headless shell, and FFmpeg on the same computer as the browser. Android/iOS browser support is not available in this architecture. Do not show this path as mobile-ready; a future mobile experience needs a separate supported rendering strategy that still meets the no-paid-service requirement.


## Browser local-network permission gate

The browser integration uses a user-clicked request to `http://127.0.0.1` with `targetAddressSpace: "loopback"`. The PROMORA page must be served from HTTPS, and Chromium may prompt the user to grant Loopback Network Access. The UI tells users to allow this only when they intentionally started their local renderer. Standard exact-origin CORS is used; deprecated Private Network Access preflight headers are not added. This behavior still requires browser/device QA before release.


## Desktop browser QA checklist (required before merge)

Run this only on the same Windows/macOS/Linux desktop that will host the local renderer, with the PROMORA Preview served over HTTPS:

1. Start the local renderer with a freshly generated 32+ character random token and the exact HTTPS Preview origin; confirm it reports listening only on `127.0.0.1:4318`.
2. Open Video Studio in a supported desktop Chromium browser, enter the token, create a short four-scene storyboard, and click **Render MP4 locally — Free**.
3. On the browser's Loopback Network Access prompt, grant access only after confirming the local renderer was started intentionally. If no prompt appears, record the browser/version and whether the request succeeds.
4. Confirm the request reaches `POST http://127.0.0.1:4318/v1/render`, the exact-origin preflight succeeds, and the browser receives a playable MP4 download.
5. Repeat with a wrong token and a different/untrusted origin: both must fail without returning video. Stop the local renderer and confirm the UI reports a connection failure without claiming a successful render.
6. Record OS, browser/version, Preview URL, result for permission/CORS/auth/download, and any console/network errors. Never paste the bearer token into the issue/PR or a screenshot.

**Pass criteria:** authorized render succeeds and downloads a valid MP4; wrong-token/untrusted-origin tests fail closed; stopped-renderer test shows a clear failure. Keep the PR Draft and do not enable the feature for general Preview/Production users until these results and current-head real-render acceptance are recorded.

## Follow-up audit: Video Studio AI text-generation boundary (2026-12-17)

A source review of the current `src/pages/VideoEditor.tsx (active route); `src/pages/Studios.tsx` remains a legacy studio component` on this branch found that the Video Studio **AI Ideas** and **Create AI Script** actions still call the legacy `ai-generate` Edge Function through `invokeTextAI()`. That endpoint:

- Is guarded by the AI-generation feature flag and provider configuration.
- Requires Gemini API access; Gemini Free Tier is quota-limited and must not be described as unlimited or guaranteed available.
- Debits **5 PROMORA workspace credits per text-generation request** (before the provider call), with a refund path on provider failure.
- Is not the same endpoint or entitlement flow as the newer `ai-agent` campaign-planning endpoint.

The newer `ai-agent` payload is a bounded campaign-planning contract (date range, daily post/video counts, platforms, publishing mode, timezone, and instruction). It does not accept a generic text-generation task. Replacing `ai-generate` with `ai-agent` in the Video Studio would therefore be an invalid API substitution and must not be done without a separately reviewed task contract, entitlement, credit policy, and tests.

**Free-only launch rule:** keep Gemini-backed Video Studio ideas/scripts unavailable or clearly gated until the user explicitly approves a quota-limited provider and its credit policy. Do not label these AI text actions as free/unlimited. Do not grant credits or activate provider flags as part of this PR. The HyperFrames local storyboard renderer remains a separate, no-PROMORA-credit, no-provider-API feature and can consume manually authored storyboard scenes.

**Release acceptance update:** verify the UI does not present quota-limited Gemini text generation as a free/unlimited feature; verify no legacy text-generation request can run while the master AI gate is off; verify the local render action remains independent of Gemini flags and credit debits. Keep PR Draft until current-head real MP4 acceptance and desktop browser Loopback/CORS QA also pass.

## Free-only Video Studio UI update (2026-12-17)

The active Video Studio route (`src/pages/VideoEditor.tsx`) now uses a manual storyboard builder rather than calling the quota-limited Gemini text endpoint or the paid AI video endpoint. Users can add up to 18 scenes, edit each scene's visual direction, optional voiceover and subtitle, export the script, save a Reel draft, and render the text-storyboard MP4 through the local HyperFrames renderer. Rendering is blocked until at least one scene has a non-empty visual direction. This path does not invoke `ai-generate` or `ai-video-generate` from the Video Studio component and does not debit PROMORA credits. The separate Image Studio/provider flow is outside this UI change.

This is a UI/code-path change only; it does not activate AI providers, issue credits, change billing, or modify hosted Supabase. CI and desktop Loopback/CORS acceptance remain required before merge.


## Consolidated Preview UX integration (2026-12-17)

This branch combines the stronger local renderer from the HyperFrames prototype with the actual routed Video Studio page and the Preview fixes reported by the user. The active UI route is `/app/video` in `src/pages/VideoEditor.tsx`; the older `src/pages/Studios.tsx` component is not the route to test for this feature.

- The shared local renderer implementation is consolidated from the more complete prototype: 15 API/security tests, exact-origin CORS, token authentication, loopback-only listener, bounded requests, render timeout, minimal child-process environment, FFprobe output verification and cleanup.
- The active VideoEditor sends the bounded `title/aspectRatio/scenes` request and downloads the MP4 returned by the local companion.
- HyperFrames output remains text/storyboard-only. Uploaded footage and music are handled by the separate Browser Export workflow; they are not included in the HyperFrames storyboard output.
- This consolidated branch remains Draft. The real MP4 acceptance must be rerun on this exact branch head, and desktop browser Loopback Network Access/CORS QA must pass before merge or general Preview enablement.


## Provider fail-closed guard (2026-12-17)

The active Campaign Planner and Video Studio explicitly keep provider-backed AI calls disabled in the free-only launch. This is enforced in the UI code as a false-by-default verification gate, not only by environment defaults; accidentally enabling a provider feature flag does not expose Gemini or a quota-limited video provider. Local planning, uploaded-media editing, Browser Export and HyperFrames local rendering remain separate and do not debit PROMORA credits.
