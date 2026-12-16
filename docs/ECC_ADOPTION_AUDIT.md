# ECC Adoption Audit for PROMORA

**Upstream:** https://github.com/affaan-m/ECC  
**Target:** PROMORA only  
**Decision:** adopt selected engineering practices; do not install the full toolchain or paid/hosted components.  
**Cost policy:** $0-first.

## What ECC contributes

ECC is an MIT-licensed agent engineering toolkit with reusable skills, specialized agents, hooks, rules, memory patterns, and security tooling. Its documented workflow emphasizes planning, testing, implementation, review, verification, and retaining reusable lessons.

PROMORA can benefit from the workflow patterns without taking on a second agent runtime, adding package dependencies, or assuming that every feature is equally supported across agent platforms.

## Adoption decisions

| ECC capability / practice | PROMORA use | Decision |
|---|---|---|
| Plan -> test -> implement -> review -> verify | Standard sequence for feature and bug work | Adopt in repository-local skill |
| TDD and regression testing | Reproduce bugs and add focused tests before fixes where practical | Adopt |
| Specialized security/review agents | Use the checklists as review lenses for auth, RLS, secrets, tenancy, input handling, and concurrency | Adapt; no external agent install |
| Build repair and debugging workflows | Narrow diagnosis, preserve logs, avoid unrelated changes | Adopt |
| Persistent memory / continuous learning | Keep durable project decisions in versioned docs and skills, not hidden assumptions | Adapt |
| Hooks and broad agent configuration | Could alter developer environments or run code automatically | Defer; require separate security and compatibility review |
| ECC Pro / hosted private-repo services | Not required for the open-source workflow | Exclude from $0 launch |

## Implementation

- Added `.agents/skills/promora-ecc-engineering/SKILL.md` with a PROMORA-specific engineering loop and non-negotiable project guardrails.
- Kept the adoption documentation-only: no runtime code, package lock, dependencies, database migrations, secrets, or deployment configuration changed.
- Kept the work on `feature/ecc-engineering-workflow`, targeting a Draft PR against `main`.

## Safety and compatibility

- Do not copy the entire ECC configuration into PROMORA without checking the target agent platform and each hook's behavior.
- Do not install npm packages or run third-party setup scripts just to adopt workflow guidance.
- ECC's OSS repository is MIT-licensed; paid hosted offerings are separate and are not part of this adoption.
- The skill is guidance for engineering work; it does not automatically execute tests, install agents, or guarantee a security audit.

## Validation and limits

This is a documentation/skill adoption. Review the Markdown diff and confirm the branch contains only the two intended files. Application build, browser QA, hosted Supabase tests, and runtime behavior are not applicable and were not run for this documentation-only change.

## Upstream references

- https://github.com/affaan-m/ECC
- https://github.com/affaan-m/ECC/blob/main/README.md
- https://github.com/affaan-m/ECC/blob/main/LICENSE
