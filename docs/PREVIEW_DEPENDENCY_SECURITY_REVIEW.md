# PROMORA Preview dependency security review

Review date: 7 December 2026  
Source: GitHub Actions Preview Checks, run 47810154477  
Branch: `preview/promora-rebuild`

## Verified audit result

The locked dependency install completed, and `npm audit` reported 4 vulnerabilities: 2 high, 2 moderate, 0 critical.

| Package | Severity | Affected range reported by npm | Fix indicated by npm |
|---|---:|---|---|
| `vite` (direct) | High | `<=6.4.3` | `8.4.1` (major upgrade) |
| `react-router` (transitive) | High | `6.0.0 - 7.18.2` | `react-router-dom 7.18.7` (major upgrade) |
| `react-router-dom` (direct) | Moderate | `6.0.0-alpha.0 - 7.17.0` | `7.18.7` (major upgrade) |
| `esbuild` (transitive) | Moderate | `<=0.24.2` | npm's suggested remediation is through the Vite major upgrade |

Relevant advisories surfaced by the audit:
- esbuild: GHSA-67mh-4wv8-2f99
- React Router: GHSA-wrjc-x8rr-h8h6, GHSA-337j-9hxr-rhxg, GHSA-7m2v-44vx-v55w, GHSA-x8j4-g9rr-8j87
- Vite: GHSA-4w7w-66w2-5vf9

## Decision

No dependency versions were changed in this review. npm's reported remediation targets Vite 8 and React Router 7, both major-version upgrades from this branch's declared Vite 5 / React Router 6 baseline. Applying `npm audit fix --force` without compatibility work could break the React plugin, build configuration, route APIs, or application behavior.

The existing Preview build and regression workflow passed with the current lockfile. This does not make the vulnerable packages safe; it confirms only that the current application builds and its existing tests pass.

## Required remediation sequence

1. Prepare a dedicated Preview-only dependency-upgrade branch or commit.
2. Upgrade Vite and its React plugin as a compatible pair; review Node engine requirements and the Vite config.
3. Upgrade React Router to v7 and review route definitions, loaders/actions, navigation, and imports.
4. Regenerate the lockfile with a clean install.
5. Run typecheck, production build, all unit/security tests, browser tests, and hosted integration tests.
6. Confirm `npm audit` has no remaining high/moderate findings before merging.

Do not run `npm audit fix --force` on the production branch. Production and `main` were not changed during this review.
