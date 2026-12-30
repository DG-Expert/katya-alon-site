# Article Q&A handoff

Status: **design/specification only; awaiting owner acceptance**.

Start here: `SPECIFICATION.md` → `ARCHITECTURE.md` → `TASKS.md` → `TESTING.md`. Supporting controls are in `SECURITY.md`, `DEPLOYMENT.md`, `ADMIN_ACCESS.md`, and `SEO_INTEGRATION.md`.

## Fresh-session context

Project: `katya-alon-site`  
Worktree: `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`  
Branch: `feature/article-qa`  
Base/HEAD at discovery: `c993309167ca3fc7d3e12cdddc351d0570bc8b92`  
Workflow: `20a100e238084b15811e8bd9da7335c2`  
Bridge job: pending/not visible to Codex.  
Last checkpoint: `2026-12-30T14:52:30Z`, in `PROGRESS.md`.

## Scope completed in this turn

Only new feature documentation was added. There are no application changes, migrations, services, secrets, remote writes, releases, mail sends, or simulated public Q&A records. The design chooses a separate article-edge Worker with dedicated D1, a local SQLite adapter for development/tests, and a loopback-only owner dashboard using a scoped outbound D1 provider. The public site remains the source of article content; Q&A is additive and disable-able. A controlled local docs commit is complete; obtain its exact current SHA with `git rev-parse HEAD` (also reported by the handoff/final result).

## Acceptance truth

All AQA-03..16 implementation and acceptance checks are **not run / not implemented**. The numbered 1–70 matrix in `TESTING.md` is the required evidence format; it must be updated only with actual commands and results. Current existing-site baseline was rerun after locked dependency installation: 11/12 test files passed and `test/gas.test.mjs` remained blocked by the bridge-denied `git show` invocation; the static build passed with 51 canonical pages. No production, owner-device, remote D1, Cloudflare, tunnel, email, or real-user-data checks were performed.

## Required next action

Owner reviews the open decisions in `DECISIONS.md` (especially retention, locale publication policy, D1 access/cost, notification providers, and local dashboard authentication), then accepts or revises the design. Only after acceptance should AQA-03 begin with additive schema/tests in a separate implementation step. Do not deploy or enable a public route from these docs alone.
