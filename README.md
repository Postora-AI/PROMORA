# PROMORA

Royal-luxury social media workspace starter.

## Preview deployment
This is a static Cloudflare Pages application. Set:
- Framework preset: None
- Build command: leave empty (or `exit 0` if required)
- Build output directory: `/`
- Root directory: `/`

Deploy the `preview/promora-rebuild` branch to a separate Pages preview project or branch preview. Do not change production branch settings.

## Current scope
Responsive dashboard, AI agent interaction shell, content studio, calendar, workspace settings, integrations and admin UI. AI generation, OAuth connections, publishing, billing and persistent multi-user authentication are clearly marked as demo/not connected until secure backend services are configured. Never place API secrets in browser code.

## Security notes
Static frontend only. Authentication, tenant isolation, privileged admin operations and external publishing must be implemented server-side before production use.

Preview branch: `preview/promora-rebuild`. Production deployment triggers are disabled in the dedicated `promora-preview` Pages project.

Preview deploy trigger verified: only `preview/promora-rebuild` is included; production deployments are disabled and the production branch remains `main`.

Path-based deployment filters intentionally disabled so root-level static files are included in the preview.

Cloudflare preview path filters include root and nested files.
