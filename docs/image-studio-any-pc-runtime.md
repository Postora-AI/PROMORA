# PROMORA Image Studio: any-PC runtime plan

## User-facing guarantee

The Image Studio web client must remain usable from ordinary Windows, macOS and Linux PCs, including machines without NVIDIA GPUs. Browser-side capability hints are advisory only: browsers do not expose reliable GPU model/driver information, and WebGL availability does not prove that a diffusion model can run locally.

## Runtime layout

1. PROMORA web client: prompt editor, ten aspect ratios, upload, preview, private media history and downloads. This layer does not require an NVIDIA GPU.
2. Authenticated PROMORA Edge Function: verifies the user, workspace role, entitlement, request idempotency, media ownership and private-storage lifecycle before forwarding a generation request.
3. Image engine host: a separately reachable machine running AUTOMATIC1111 (or another compatible self-hosted engine). It may use supported GPU acceleration; CPU-only operation is a fallback and can be extremely slow.
4. Private workspace storage: generated outputs are new assets; source assets remain unchanged.

## Important constraints

- A browser PC cannot make a remote Supabase Edge Function call its own `localhost`. A self-hosted engine must be reachable from the Edge Function over a secured network route, or generation must be routed through a separately deployed authenticated gateway.
- Never expose AUTOMATIC1111's raw `--api` endpoint to the public internet. Put it behind authentication and network restrictions; keep credentials server-side.
- Do not claim universal generation speed or local GPU support from browser detection. The compatibility helper only advises whether the browser looks constrained.
- The current Gemini endpoint remains disabled unless explicitly configured. Do not silently switch users to a paid provider.
- Keep the existing workspace authorization, entitlement, credit, idempotency, validation and refund contracts unchanged until a separately reviewed provider adapter is implemented.
- AUTOMATIC1111 is AGPL-3.0. Review source distribution/network-use obligations and each model checkpoint's license before deployment.
- Software may be free; a reachable always-on engine host, electricity, storage and network bandwidth are not guaranteed to be free.

## Rollout sequence

1. Ship the browser compatibility guidance and capability tests.
2. Build a server-side AUTOMATIC1111 adapter behind explicit environment configuration, preserving all current security and accounting contracts.
3. Add a protected engine health check and administrator-only setup instructions.
4. Test GPU and CPU hosts, source-image editing, all ten aspect ratios, private output persistence and failure/refund behavior before enabling generation.
