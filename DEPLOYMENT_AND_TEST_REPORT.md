# PROMORA — Deployment & Test Report

> All results below were **actually executed during this audit** (not carried over from earlier
> sessions). Where a check could not be run, it says so explicitly.

## 1. Build status — EXECUTED ✅

```
$ npm run build        # tsc -b && vite build
✓ 2194 modules transformed.
dist/index.html                   1.34 kB │ gzip:   0.65 kB
dist/assets/index-*.css          30.33 kB │ gzip:   7.03 kB
dist/assets/index-*.js          817.29 kB │ gzip: 226.62 kB
✓ built in 4.84s   →   BUILD_EXIT:0
```

- **TypeScript: 0 errors.** `npm run typecheck` (`tsc -b --noEmit`) also executed separately → exit 0.
- One non-blocking warning: main JS chunk 817 kB (>500 kB) — code-splitting recommended before production (Recharts + all pages in one chunk).
- Dev server (`npm run dev`, Vite on 0.0.0.0:5173 with `allowedHosts: true` for the preview host) starts cleanly; HMR applied all audit-period files without errors.

## 2. Route smoke test — EXECUTED ✅

All 47 routes requested over HTTP during the audit session returned **200** (SPA fallback):
public (11 + 404 shell), auth (5), workspace (17 incl. `/app/profile`), admin (13, behind the demo gate).
Module-transform check: every `src/**/*.tsx` file served by Vite with HTTP 200 (no transform errors).

## 3. Tests — NONE EXIST ❌

| Category | Status |
|---|---|
| Unit tests | NOT IMPLEMENTED — no test files, no runner (no vitest/jest in `package.json`) |
| Integration tests | NOT IMPLEMENTED |
| E2E tests | NOT IMPLEMENTED (no Playwright/Cypress) |
| Security tests | NOT IMPLEMENTED |
| RLS policy tests | NOT IMPLEMENTED — **critical gap**: the policies in the migration have never been exercised against a live database, which is how V-01…V-05 survived |
| Auth flow tests | NOT IMPLEMENTED (and untestable today — no session layer exists) |

No test was claimed passed in this report beyond the build/typecheck/route checks actually executed above.

## 4. Lint / quality tooling — NOT CONFIGURED ❌

- ESLint: **not installed** (no `eslint` in dependencies, no config file; `node_modules/.bin` contains no eslint/vitest/jest/playwright binaries — verified).
- Prettier/formatters: none configured.
- The only automated quality gate that exists is `tsc` strict mode via `build`/`typecheck` scripts.

## 5. Infrastructure & deployment configuration

| Item | Status | Evidence |
|---|---|---|
| Cloudflare Pages/Workers config | NOT IMPLEMENTED | No `wrangler.toml`, no worker entrypoint |
| Cron triggers / scheduled tasks | NOT IMPLEMENTED | No config, no scheduler code (publishing is local-state simulation) |
| CI/CD workflows | NOT IMPLEMENTED | No `.github/workflows/` |
| Docker | NOT IMPLEMENTED | No `Dockerfile` |
| Build scripts | VERIFIED | `dev` / `build` / `preview` / `typecheck` in `package.json` |
| Env configuration | VERIFIED (template) | `.env.example` — see ENVIRONMENT_VARIABLES_TEMPLATE.md; two gaps noted there |
| SPA hosting requirements | — | Any static host works for demo mode; needs history-fallback rewrites for direct route loads (Vite dev handles this; production hosts must be configured) |

## 6. Production-readiness gaps (deployment blockers)

1. **No backend at all** — deploying `dist/` ships a demo-mode SPA. Real data, auth sessions, publishing, AI, and payments all require the server components listed in BACKEND_API_DOCUMENTATION.md §5.
2. **SQL migration must not be applied as-is** — fix V-01…V-05 first (SECURITY_VULNERABILITY_REPORT.md), add indexes/grants/triggers, then apply to a fresh Supabase project and run RLS tests.
3. **No tests/CI** — add at minimum: RLS policy tests (pgTAP or supertest against a local Supabase), auth-flow tests, and a build+typecheck CI job.
4. **Bundle size** — enable route-level code-splitting (`React.lazy`) to cut the 817 kB initial chunk.
5. **No monitoring/logging pipeline** — `audit_logs` table exists in SQL only; no client or server writes to it.

## 7. What was verified vs not

- ✅ Verified by execution: production build, typecheck, dev-server startup, HTTP 200 on all routes, module transforms, import resolution (no missing imports), secret scan (clean), single-`fetch` inventory.
- ❌ Not verified (cannot be, from this repo alone): any Supabase project behavior, Meta OAuth/publishing, AI providers, payments, email delivery, RLS enforcement — none are connected, and no credentials exist in the repository to connect with.

---

## ADDENDUM — Security test suite executed (migration 002)

New executable suite: `tests/security/run.mjs` — run with `npm run test:security`.
Engine: PGlite (real PostgreSQL compiled to WebAssembly) with a stubbed Supabase `auth` schema
(`auth.users`, `auth.uid()` via GUC, `anon`/`authenticated`/`service_role` roles; service_role
BYPASSRLS mirrors hosted Supabase). Migrations 001 → seed → 002 applied in order; every test
switches `SET ROLE authenticated` + user GUC and asserts real RLS/trigger/grant behavior.

**Executed result: 16/16 PASS, exit code 0**, covering: super_admin escalation blocked, admin
escalation blocked, member self-promotion blocked, member workspace deletion blocked, credit
minting blocked, subscription plan immutable (member *and* owner), cross-workspace read/update/
delete isolation, token_ref/vault unreadable by members (and migrated), audit-log immutability,
owner positive paths (rename/invite/read), last-owner demotion blocked, member content
read/create, platform-admin audit read, signup bootstrap role=user, service-role credit append,
non-member sees zero rows.

Honest limits: disposable local DB with stubbed auth — **not** a hosted Supabase project. Re-run
against staging Supabase (real `auth` schema) before production. Unit/e2e/CI still NOT IMPLEMENTED.

---

## PHASE 2 ADDENDUM — Auth test execution results

New suite `tests/auth/auth.test.mjs` (Node built-in runner, `npm run test:auth`), executing the
real pure logic in `src/lib/pure.ts` / `src/lib/metaOAuth.ts`:

- **14 passed / 0 failed:** redirect sanitization (open-redirect + loop rejection), guard matrix
  (configured/no-session ⇒ login; loading ⇒ no flash; unconfigured demo rules), admin-role
  predicate (demo dropdown text rejected), timing-safe compare, Meta state generation
  (43-char base64url, unique), TTL freshness, dialog-URL construction, callback parsing,
  tampered/expired/missing-state and provider-error rejection.
- **7 skipped (BLOCKED, honestly not counted as passes):** session persistence, token refresh,
  logout revocation, live unauthorized-redirect, Google callback, recovery-session update,
  live admin restriction — each requires a live Supabase project/credentials (none exist here).
- Regression: DB security suite re-run **16/16**; `npm run typecheck` exit 0; `npm run build` exit 0
  (bundle grew to ~1.06 MB with supabase-js — code-splitting now recommended, still V-12 PARTIALLY FIXED).
- Combined gate: `npm test` runs both suites.

---

## PHASE 2.1 ADDENDUM — Review remediation test execution

Executed this phase (actual results, not carried over):

| Suite | Command | Result |
|---|---|---|
| Auth unit tests | `npm run test:auth` | **21 passed / 0 failed / 7 skipped (BLOCKED: live Supabase)** — includes new Phase-2.1 tests: demo opt-in strictness, production-default blocked, Web-Crypto fail-closed (injected source + global removed), deterministic state bytes, malformed/expired/future-dated state rejection, role-race predicate (delayed + account-switch), signOutSafely network-failure |
| DB security suite | `npm run test:security` | **16/16 passed** (regression, unchanged migration 002) |
| Typecheck | `npm run typecheck` | **exit 0** (one initially-found null-narrowing error in signOut was fixed and re-verified) |
| Production build | `npm run build` | **exit 0** (chunk-size warning only) |

Skipped ≠ passed: the 7 live-project behaviours remain BLOCKED. Component-level React/DOM tests for the race and logout rendering paths are NOT IMPLEMENTED (no jsdom/testing-library deps) — the underlying pure predicates/logic they delegate to are unit-tested above.

---

## PHASE 2.2 ADDENDUM — Final regression execution

| Suite | Command | Executed result |
|---|---|---|
| Auth tests | `npm run test:auth` | **26 passed / 0 failed / 7 skipped** — new: `.env.example` shipped-default assertion (demo=false + production prohibition), restoration-race predicate, deterministic event-before-restoration and account-switch simulations |
| DB security tests | `npm run test:security` | **16/16 passed** |
| Typecheck | `npm run typecheck` | **exit 0** |
| Production build | `npm run build` | **exit 0** (chunk-size warning only) |

Phase-2.1 fix regression review: (1) crypto fail-closed — covered by unchanged tests ✓; (2) demo opt-in — strengthened (shipped default now false, file-content test) ✓; (3) race conditions — role race unchanged + restoration race now guarded/tested ✓; (4) logout guarantees — signOutSafely tests unchanged ✓; (5) verification — this full battery ✓. The 7 live-Supabase tests remain explicitly **BLOCKED/skipped**, not passes.

---

## LANDING REBUILD ADDENDUM — Reference-matched red/black landing page

Rebuilt `src/pages/Home.tsx` to the supplied reference composition (hero with AI-generated robot
mascot `public/robot-hero.png` + floating glass panels, platform strip, 3×2 features grid, angled
dashboard showcase, integrations panel, benefits cards, glowing final CTA) with a landing-scoped
red theme in `src/index.css` (`.lp*`) and a landing-only header/footer variant in `PublicLayout`
(other public pages and the whole `/app` interior keep the existing gold design system).

Honesty constraints preserved: only Facebook & Instagram are presented as supported (official Meta
APIs); YouTube/TikTok/LinkedIn are labelled "Soon"/planned; no fabricated users, ratings,
testimonials or partner logos (benefit cards occupy the testimonial composition); dashboard mock is
labelled "Demo preview".

Executed verification: `npm run typecheck` exit 0 · `npm run build` exit 0 · `npm run test:auth`
26 passed / 0 failed / 7 skipped-BLOCKED (live Supabase, unchanged) · `npm run test:security` 16/16 ·
all public/auth routes HTTP 200 on the dev server including `/robot-hero.png`.
**Screenshots BLOCKED:** no browser is available in this sandbox and the Playwright browser download
(CDN) is outside the permitted outbound hosts — visual comparison against the reference could not be
executed here; the robot artwork itself was inspected directly and matches the reference treatment.
Desktop/mobile screenshot capture remains a manual QA step before any production promotion.


---

## VISUAL QA ADDENDUM — Browser screenshot verification EXECUTED (supersedes BLOCKED note above)

Real Chromium 158 (headless, via puppeteer-core) screenshots captured against the running app at
**1440×900, 1920×1080, 390×844, 430×932** plus per-section clips at 1440 (`qa-screenshots/`, gitignored
evidence). Sandbox provisioning note: no system browser existed and browser CDNs were unreachable, so
Chromium was provisioned from the npm registry (@sparticuz/chromium) and its three missing NSS system
libraries (libnss3/libnssutil3/libnspr4) were built from source (mozilla/nss 3.98 + NSPR + zlib/sqlite)
inside the sandbox only — no project dependencies changed. Google Fonts is unreachable from the sandbox,
so screenshots used identical local fontsource faces (Inter 400–800, Plus Jakarta Sans 500–800) injected
at capture time; `document.fonts.check` confirmed both families loaded.

Section-by-section comparison vs the reference (3 correction rounds driven by the captures):
hero panels repositioned clear of the robot; dashboard mock widened, perspective adjusted
(rotateY −14°), secondary screen given a real mini-chart and repositioned clear of the copy column;
features heading wrap matched to the reference 3-line break, cards compacted, icon tiles brightened;
CTA emblem enlarged; footer logo sub-line wrap fixed. **Bugs found & fixed by QA:** header
`hidden`-utility overridden by landing button CSS (mobile overflow 506px → 390px exact) and integration
tiles overflowing their panel on mobile. Final metrics: overflowX=false at all four widths
(scrollWidth == innerWidth), fonts loaded, page heights 4577 (desktop) / 8427 (390) / 8079 (430).
Regression: typecheck ✓ · build ✓ · auth 26✓/7 skipped-BLOCKED · DB security 16/16 · routes HTTP 200.

Remaining known diffs vs reference (accepted, documented): nav keeps the 7 existing routes (reference
shows 5); trusted-strip/testimonial/stats areas use honest PROMORA content instead of the reference's
unverifiable claims; background nebula texture is CSS gradients rather than painted artwork.

---

## Addendum — Enterprise AI Video, Media Editing & Production Completion Batch

Scope delivered on branch `arena/05371413-promora` (PR #1, not merged; payments untouched):

- **Long Video Editor** (`src/pages/VideoEditor.tsx`, logic in `src/lib/media.ts`): 60/75/90s
  projects as sequential 15s clips; per-clip prompt, trim start/end (clamped), reorder,
  confirmed delete, regenerate; sequential generation preserves completed clips on failure
  and resumes; uploaded footage is MIME/size-validated and duration-probed; full preview with
  filters, text overlay, timed captions, transitions; original-audio + background-music
  volumes/mutes; autosave/resume (localStorage; blob media honestly flagged after reload,
  storage-backed clips re-signed).
- **Real auto captions**: server STT endpoint (tab-audio capture) when `VITE_STT_ENDPOINT` is
  configured, live browser SpeechRecognition, or manual cues — editable text/timing/style,
  SRT + VTT export. Captions are never derived from prompts/scripts.
- **Video export** (`src/lib/mediaEngine.ts`): canvas + MediaRecorder render of the whole
  timeline (trims, transitions, filters, overlay, captions, mixed audio). WebM always; MP4
  only when the browser can genuinely encode it — a WebM is never renamed to MP4. Output is
  validated (size, probed duration, container) before download; progress + cancel; optional
  upload to the private Supabase `media` bucket with a `media_assets` record.
- **Image Studio**: all 10 aspect ratios (1:1, 2:3, 3:2, 3:4, 4:3, 4:5, 5:4, 9:16, 16:9, 21:9);
  validated workspace uploads with preview/download; AI-edit creates a new asset and preserves
  the source via the configured server endpoint; external URLs are never fetched.
- **Credit/admin control** (migration `003_admin_credits_media.sql` + `/admin/credits`):
  `admin_adjust_credits` (platform-admin only, mandatory reason, idempotent, row-locked,
  balance floored at zero, audited in `credit_adjustments` + `audit_logs`), `spend_credits`,
  service/admin-only `refund_credits`, scoped `credit_balance`, per-workspace feature
  entitlements with custom limits, and a private workspace-folder storage bucket. Demo mode is
  labelled and local-only.
- **Tests (executed)**: media unit 11 pass / 3 skipped-BLOCKED (live provider/transcoder/STT);
  auth 26 pass / 7 skipped-BLOCKED (unchanged); DB security **27/27** on PGlite (incl. admin
  RPC idempotency, negative-balance floor, cross-workspace spend denial, refund authorization,
  entitlement read-only, ledger immutability); typecheck ✓; production build ✓.
- **Visual/functional QA (executed, Chromium)**: desktop 1440 + mobile 390 captures of the
  video editor, image studio and admin credit page (overflowX=false everywhere after fixing a
  grid min-content blowout); scripted flows verified — image upload → preview/library/source,
  cue-at-playhead creation, demo credit adjustment 500 → 750 with history row.
  Evidence: `qa-screenshots/video-editor-*.png`, `image-studio-*.png`, `admin-credits-*.png`.

**BLOCKED / not configured (honest states in UI):** hosted Supabase project (migrations
001–003 unapplied live; bucket policies untested against real Storage), video generation
provider (`VITE_VIDEO_GEN_ENDPOINT`), server speech-to-text (`VITE_STT_ENDPOINT`), image
provider (`VITE_IMAGE_EDIT_ENDPOINT`), server FFmpeg transcoder for guaranteed MP4, and the
7 live-auth tests. No feature claims success without its provider.


---

## PHASE 2.3 UPDATE — CI validation (2026-12-08)

The earlier sections above describe the initial source-import audit and are historical. Current CI was executed on commit `8f181212c506c00dd7bf24440f117a3f8f97f6e7` after enabling push validation for `arena/05371413-promora`.

- GitHub Actions run #137 (push): SUCCESS.
- GitHub Actions run #138 (pull_request): SUCCESS.
- Auth tests: 31 passed, 0 failed, 7 skipped (live Supabase/provider behaviours).
- Media tests: 14 passed, 0 failed, 3 skipped.
- PostgreSQL security/RLS tests: 35/35 passed.
- Edge Function pure-module tests: 18 passed, 0 failed.
- FFmpeg renderer syntax check: passed.
- TypeScript check and Vite production build: passed.

Non-blocking build/tooling warnings remain: the main JavaScript bundle exceeds Vite's default 500 kB advisory threshold, and GitHub Actions reported Node 20 deprecation warnings for the current checkout/setup-node action versions. These did not fail the build.

Live OAuth provider configuration, actual inbox delivery, hosted Auth lifecycle tests and deployment verification are not included in these CI results. The Auth source commit `8f181212` was successfully built and deployed by the non-production `promora-preview` Worker trigger. Later report-only commits (`90d36144`, `4be672bb`) also passed CI; their preview rebuilds were queued/running during the latest inspection. The `promora-preview` trigger runs `npm run build` then `npx wrangler deploy` and excludes `main`. Production Worker `promora` was not deployed by this work. Its separate main-only Cloudflare build trigger currently has an empty `build_command` and runs `npx wrangler deploy` without first creating `dist/`; inspected main-branch builds failed with “Could not detect a directory containing static files”. This production build configuration was deliberately left unchanged to avoid altering production deployment behaviour without explicit authorization. PR #1 remains open/unmerged; main branch was not changed. Payment functionality remains untouched/on hold.
