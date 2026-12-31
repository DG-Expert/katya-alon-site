# Article Q&A progress

## Stage 6 isolated infrastructure checkpoint — 2026-12-31

## Stage 6 review remediation — 2026-12-31

- Release opt-in: `vars.AQA_ENABLED` is now the only production activation switch and defaults off. When true, the existing manual Release uses only `AQA_CLOUDFLARE_API_TOKEN` for the isolated QA job, keeps the registration token untouched, syncs the exact 30-row `he/en/ru` registry idempotently, and deploys five zone-scoped Workers Routes only for article paths, sitemap, and `/api/article-qa/*`. Unconfigured ordinary releases continue through the existing Pages build.
- Runtime: missing `AQA_TOKEN_SECRET` and `AQA_RATE_LIMIT_SALT` were added to the already isolated disabled Worker without rotating or printing values. No public route, Release, mail, real submission, or activation was performed.
- Verification: Wrangler enabled dry-run/preflight and bundle secret scan passed; local browser acceptance passed public submit → dashboard → draft/publish/edit/unpublish/removal at desktop/mobile with loopback-only traffic and zero console errors; focused QA and existing regression reruns are recorded in `TESTING.md`.
- Owner gate: configure the dedicated production secret, set `AQA_ENABLED=true`, merge PR #42, and run the manual Release. Rollback is `AQA_ENABLED=false` followed by another manual Release.

- Branch: `sheet-workshop-drafts`; no other branch/worktree was modified.
- D1: verified the owner-provided target by GET, found it empty apart from provider metadata, applied `001_article_qa.sql` and `002_dispatcher_seo.sql`, and idempotently registered the generated 30-row registry (10 per locale). No backup was required because the target had no feature tables/data.
- Dashboard: backed up the private SQLite/config/unit before changing anything; preserved owner secret and local data path; added only dashboard-scoped D1 env keys; restarted the user service successfully; verified owner login and dashboard read through the real remote D1 adapter. Listener remains exactly `127.0.0.1:18787`; mail remains disabled.
- Worker: generated ignored production config, passed preflight and bundle scan, uploaded `katya-article-qa` with `AQA_ENABLED=false`, `workers_dev=false`, no routes, and no public deploy target. No runtime secret values were changed or printed.
- Release integration: added a manual-release job that validates Article Q&A, applies additive migrations, and deploys the kill-switched route-less Worker. It does not alter triggers, registration infrastructure, DNS, Pages, or secrets.
- Outstanding: full test suite/diff review, PR creation, owner review/merge, GitHub production-secret configuration, runtime Worker secrets, owner Release run, and any public enablement remain pending. No synthetic real submission or mail was performed against D1.

## AQA-15/16 final verification checkpoint

- Recorded: 2026-12-30; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; branch `feature/article-qa`; authorized worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`.
- Done: final existing regression 107/107, focused QA 24/24, targeted syntax checks, 51 canonical pages/53 build files, public-code scan with no private route/address pattern, and private installation correspondence checks. Service active/enabled; exact loopback listener; protected login 401; mail disabled; D1 unset; recipient keys populated and distinct without printing values.
- Unverified: browser automation because project-local Playwright package/browser cache is absent; owner-device SSH, remote D1, real provider/mail, deployment, production, and orchestrator acceptance. No external calls or service restart/migration were made.
- Next: commit only reviewed docs, remove project-local generated output, verify clean status, and report the exact local SHA. Workflow final stage AQA-15/16 supplies final job/HEAD mapping.

## AQA-15 discovery checkpoint — before remediation

- Recorded: 2026-12-30; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; branch `feature/article-qa`; HEAD `3c2d604`.
- Inspected: `qa/src/{db,domain,notifications,seo-delta}.js`, scheduled scripts, Worker, dashboard server/UI, migrations, route/build config, and focused tests. Found real gaps: scripts are SQLite-only; no separate SEO D1 read-only path; visitor verification can permanently fail on temporary public delay and fetches without an allowed-origin guard; owner link is hard-coded to port 8787; retry is not exposed in dashboard UI; D1 lifecycle dependent writes are not all version-guarded; no feature-specific Wrangler or disabled dispatcher timer template.
- Decision: remediate only these feature-owned integration gaps with synthetic SQLite/fake-D1/fake-mail tests. Do not invent article dates for sitemap `lastmod`/JSON-LD `dateModified`; retain no-date output until source metadata is authoritative. No provider, remote D1, mail, deployment, or production action.
- Next: add server-only DB factories/config guards, guarded lifecycle transitions, recipient-safe/retryable notification flow, dashboard retry control, disabled service/timer and Wrangler templates, then run focused checks and update this checkpoint.

## AQA-15 verification checkpoint — before commit

- Recorded: 2026-12-30; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; branch `feature/article-qa`; HEAD `3c2d604`.
- Done: explicit same-source D1/SQLite factories with partial-config failure and separate SEO read-only D1 credentials; guarded submit/draft/publish/redact/transition/erase batches; deterministic separate recipient sends, 18787 owner deep link, canonical-origin public verification, visitor deferral on temporary delay/edit, ambiguous retry rejection, dashboard retry control; disabled dispatcher service/timer and dedicated kill-switched Wrangler/queue template. No sitemap dates were invented.
- Checks: `TMPDIR="$PWD/.codex-tmp" node --test qa/test/article-qa.test.mjs qa/test/dispatcher-seo.test.mjs qa/test/dashboard.test.mjs qa/test/config.test.mjs` → 4 files / 24 tests passed; `node --check` passed for all changed JS; `node scripts/build-pages.mjs .codex-tmp/aqa15-build` → 51 canonical HTML pages / 53 files, 24 article Q&A markers; disabled dispatcher smoke and SEO write-token rejection passed. No remote D1, provider, mail, deployment, production, or browser run in this unit.
- Dirty reviewed files: `qa/src/{db,domain,notifications}.js`, scripts, dashboard server/UI, focused tests, `qa/wrangler.toml`, dispatcher service/timer, and `docs/features/article-qa/{DISPATCHER_SEO,HANDOFF,PROGRESS}.md`; generated build temp removed. Next: stage only this reviewed set, create one new local commit, verify status and record SHA.

## AQA-15 post-commit checkpoint

- Recorded: 2026-12-30; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; branch `feature/article-qa`; feature commit `ee2e444`.
- Done: scoped D1/script, notification, lifecycle-guard, dashboard retry, route-packaging, focused-test, and documentation changes are committed. Verification remains 24/24 focused tests, syntax pass, static build 51/53, disabled dispatcher smoke, and SEO token-separation rejection. No remote/provider/mail/deployment/production/browser action.
- Next: this documentation checkpoint will be committed separately; then external Bridge workflow maps the job to the final local SHA and performs acceptance. No push, PR, merge, deploy, or production action.

Status: **implementation in progress (AQA-03/04/09)**. The accepted local design is being implemented behind an explicit runtime kill switch; no deployment or production configuration is changed.

## Current checkpoint — discovery

- Recorded: `2026-12-30T14:44:24Z`.
- Workflow: `20a100e238084b15811e8bd9da7335c2`; primary discovery tasks: `01562eb2539140e998f97f7285f2b229`, `2b447f8cd01841e6a4054bc8fed8f239`.
- Bridge job: not visible to Codex; record as **pending** (orchestrator should correlate this session to the eventual commit).
- Worktree: `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`.
- Branch/HEAD: `feature/article-qa` / `c993309167ca3fc7d3e12cdddc351d0570bc8b92` (`release: publish multilingual services articles and podcasts`).
- Selected base: the newer divergent `origin/main` release base; the older clean `920e4c421ae4` sheet-workshop-drafts state is not the feature base.
- Worktree was clean before this documentation change. Existing work was preserved.
- Discovery: article routes are generated by `scripts/build-pages.mjs`; source is `content/articles.yaml`; article template is `scripts/templates/article.html`; the public site is static HTML. No Article Q&A route, field, endpoint, database, admin route, or Q&A copy exists on this base. Existing workshop FAQ markup is unrelated.
- Existing registration (`worker/`, `gas/`) remains separate and is not reused or modified.

## Stage state

| Stage | State | Evidence / next |
|---|---|---|
| AQA-00 discovery | recorded | Selected base and current conventions above; repeat baseline checks before implementation. |
| AQA-01 architecture | documented | `ARCHITECTURE.md`, `DECISIONS.md`; owner review required for costs, retention, locale rollout, and remote D1 access. |
| AQA-02 specification | documented | `SPECIFICATION.md`; no requirement is presented as implemented. |
| AQA-03 DB | in progress | Additive schema and SQLite/D1 repository contract are being added under `qa/`. |
| AQA-04 backend | in progress | Public submit/read/vote and private moderation lifecycle are being added under `qa/`; frontend/dashboard/mail transport remain out of scope. |
| AQA-09 security | in progress | Input, projection, idempotency, salted rate-limit, and isolation tests are being added. |
| AQA-05..08, AQA-10..16 | not started | Intentionally deferred to later units. |

## Latest change checkpoint — committed docs

- Files changed: new files under `docs/features/article-qa/` only.
- Done: durable discovery checkpoint, full design/spec document set, locked dependency installation through `bridge-test-service`, and final docs review pass.
- Done: controlled local docs commit created; no application files changed.
- Dirty state: clean after the checkpoint amend; generated temp output was removed.
- Checks: `TMPDIR="$PWD/.codex-tmp" node --test test/*.test.mjs` → 11 test files passed, 1 failed (`test/gas.test.mjs` invokes bridge-denied `git show HEAD:gas/Code.gs`); `node scripts/build-pages.mjs "$PWD/.codex-tmp/build"` → passed, 51 canonical pages / 53 files. No Article Q&A implementation tests exist or ran.
- Blockers/unverified: the one baseline failure is an execution-profile limitation, not a feature failure; owner decisions remain in `DECISIONS.md`; remote Cloudflare/D1 pricing/limits, owner devices, production, mail, tunnel, and external SEO checks were not performed.
- Commit checkpoint: amend the same controlled docs commit after this entry; the final SHA is the value returned by `git rev-parse HEAD` and is reported in `HANDOFF.md`/the final result. No push, PR, merge, deploy, or production change.
- Next: owner review of `DECISIONS.md`; implementation remains gated and must start at AQA-03 only after acceptance.

## Latest implementation checkpoint — stage start

- Recorded: 2026-12-30T15:00:00Z; branch `feature/article-qa`; HEAD `0a6ddee53ab8f0f54ae70a58699d318aa8a80fa7`.
- Bridge job: pending/not visible to Codex; workflow `20a100e238084b15811e8bd9da7335c2`; prior job `c6b240ea829e440987079d64c1f64cce`; discovery `01562eb2539140e998f97f7285f2b229`, `2b447f8cd01841e6a4054bc8fed8f239`.
- Done: accepted design read; no existing Q&A implementation was present. In progress: additive `qa/` backend only. Dirty files: this checkpoint document and upcoming implementation files.
- Next: implement schema, generated registry, dual DB adapters, public/private repository, and focused native tests; then update handoff/testing evidence.

## Latest implementation checkpoint — AQA-03/04/09 local unit

- Recorded: 2026-12-30T15:12:00Z; branch `feature/article-qa`; HEAD remains `0a6ddee53ab8f0f54ae70a58699d318aa8a80fa7`; Bridge job pending/not visible.
- Done: `qa/migrations/001_article_qa.sql`, generated `qa/src/registry.js` from `content/articles.yaml`, SQLite/D1/allowlisted outbound adapters, private/public repository lifecycle, disabled-by-default public Worker API, salted rate limiter, and synthetic tests.
- Checks: `node qa/test/article-qa.test.mjs` → 9/9 passed; `node --test qa/test/article-qa.test.mjs` → 1 file-level pass; `node --check qa/worker.js` → passed; generator → 24 records. Dirty: docs and new `qa/` plus generator script; no existing app files changed.
- Unverified/gaps: D1 remote execution, rollback/restore, dashboard/auth, notification transport, frontend crawlable HTML, SEO consumer, owner-device and production checks remain deferred. Existing baseline is unchanged and not rerun.
- Next: external workflow records final SHA; later unit adds integration consumers and repeats acceptance matrix with real command evidence.

## Checkpoint rule

Every implementation stage, test round, blocker, replan, commit, and handoff must append a compact entry here and update `HANDOFF.md`. Do not add test data, credentials, visitor data, or secrets. The external Bridge checkpoint is the source of truth for the final SHA.

## AQA-14 installation discovery checkpoint

- Recorded: 2026-12-30; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; branch `feature/article-qa`; HEAD `62888870cba65fc55956fabc78608a2a38f27bef`.
- Verified: uid `1001`, host `dev-server`, Node `v24.20.0`, user systemd `249`, user manager running with existing linger; Tailscale hostname `dev-server.tail6972d4.ts.net.`.
- Conflict: `8787` is occupied by unrelated `/home/ubuntu/.local/share/katya-preview/preview-server.mjs` on `100.94.0.87:8787`; it was not touched. Loopback `18787` was free. Existing installer/unit incorrectly targeted repo `.local` and a different project path; no install had run.
- Next: install private state/config under `~/.local/share/katya-article-qa`, install user unit under `~/.config/systemd/user`, bind only `127.0.0.1:18787`, keep mail disabled and D1 unset, then verify service/listener/auth/restart and update handoff.

## AQA-14 installation verification checkpoint — migration blocker

- Recorded: 2026-12-30; HEAD `62888870cba65fc55956fabc78608a2a38f27bef`; private service is enabled/active at `127.0.0.1:18787` from the expected unit path.
- Passed: anonymous dashboard request `401`; bad login `401`; in-process owner login/dashboard/logout `200`; dashboard empty state returned no items.
- Blocker found: reopening the installed SQLite database through the existing `openSqlite()` path reapplied migration 002 and failed on duplicate `idempotency_key`. This prevents claiming restart recovery or migration completeness.
- Next: add a local migration ledger/backfill for the existing 002 schema, run focused tests, restart the service, verify `ss`, auth, empty tables, and journal output, then update this checkpoint and handoff.

## AQA-14 installation verification checkpoint — complete locally

- Recorded: 2026-12-30; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; branch `feature/article-qa`; HEAD `62888870cba65fc55956fabc78608a2a38f27bef` before this unit; Bridge job pending/not visible; workflow `20a100e238084b15811e8bd9da7335c2`.
- Done: corrected installer/unit paths; installed private config/state under `~/.local/share/katya-article-qa`, unit under `~/.config/systemd/user`; generated secret locally; mail disabled; D1 unset; enabled/restarted the service on loopback `127.0.0.1:18787`. Added migration ledger/backfill so existing DBs reopen without duplicate-column failure.
- Checks: service enabled/active after restart; `ss` showed only `127.0.0.1:18787`; anonymous `401`; in-process owner login/dashboard/logout succeeded; installed DB recorded both migrations and all checked tables were empty; isolated dispatcher/SEO tests 3/3 passed; syntax checks passed. Combined focused run passed 17/18, with the known timing-sensitive dispatcher assertion failing once; isolated rerun passed. Journal was sanitized and contained lifecycle/listener messages only.
- Unverified/gated: owner Windows/Android tunnel/device access, real mail/provider, remote D1, browser/a11y, production, public handler/API, and external acceptance. Unrelated `100.94.0.87:8787` `katya-preview` listener was not changed.
- Next: final diff review, stage only reviewed code/docs, create a new local commit without amend, verify clean status, and report exact SHA; orchestrator acceptance remains pending.

## AQA-14 post-commit checkpoint

- Recorded: 2026-12-30; local commit `f8a7de141010696fc2ea713629f457bb0b1cea42`; branch `feature/article-qa`; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible.
- Done: private dashboard installation, migration replay fix, operational docs, and verification evidence committed; no generated temp files, secrets, mail, D1, remote writes, public exposure, or unrelated listener changes.
- Checks: isolated focused tests 13/13 + 2/2 + 3/3 passed; syntax and diff checks passed; service remained enabled/active on `127.0.0.1:18787` with auth checks previously passed.
- Next: orchestrator acceptance and external Bridge SHA mapping; no push, PR, merge, deploy, or production action.

## Latest implementation checkpoint — AQA-08/11 dispatcher + SEO delta

- Recorded: 2026-12-30; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; branch `feature/article-qa`; HEAD pending local commit.
- Done: additive dispatcher migration with leasing/recovery, stable provider idempotency keys, bounded retries, ambiguous-failure stop state, stale-status checks, live public-anchor/answer verification for visitor sends, optional disabled-by-default HTTPS Resend adapter, and independent scheduled entrypoint. Added private read-only SEO delta reader/generator with stable cursors, counts, and text-free removal tombstones. No provider was activated and no mail was sent.
- Checks: syntax checks for four new JS entrypoints passed; `node qa/test/article-qa.test.mjs` → 11/11 passed; `node qa/test/dispatcher-seo.test.mjs` → 3/3 passed. Tests use synthetic SQLite and fake transports only.
- Dirty: reviewed feature files and this checkpoint documentation; no generated output or secrets. Unverified: real D1, scheduled host, Resend approval/delivery, public HTTPS/browser verification, deployment/production, and restore drill.
- Next: review staged file list, commit locally without amend, verify clean/remaining state, then report exact SHA and gated checks.

## Post-commit checkpoint

- Recorded: 2026-12-30; local commit `1e9336c72b3d45734e8e924d18ba8202f5264b1a`; branch `feature/article-qa`; Bridge job pending/not visible; workflow `20a100e238084b15811e8bd9da7335c2`; worktree was clean after feature commit.
- Done: 12 reviewed files committed; no generated temp files, secrets, provider activation, mail, remote writes, or deployment. In progress: external workflow acceptance only.
- Checks: syntax, 11/11 legacy focused tests, 3/3 dispatcher/SEO tests, disabled dispatcher smoke, and empty SEO generator smoke passed as recorded above. External/runtime gates remain unverified.
- Next: orchestrator maps the pending Bridge job to this commit and performs acceptance; no further local action required.

## Latest implementation checkpoint — AQA-07/10 Worker composition + security

- Recorded: 2026-12-30; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; branch `feature/article-qa`; HEAD `a769fc32bb3fcb243bb53b1006a7c37f31264b84` before checkpoint-only docs update.
- Done: feature-off-safe article marker, Worker Pages-origin composition with registry allowlist/origin fallback, sanitized semantic published pairs, stable anchors/direct links/helpful actions, ETag revalidation, Worker-safe D1/Web Crypto graph, and DB-backed expiring salted rate-limit buckets. Static origin has no Q&A form when disabled.
- Checks: `node qa/test/article-qa.test.mjs` → 11/11 passed; `node --check qa/worker.js qa/src/domain.js` → passed; `node scripts/build-pages.mjs .codex-tmp/build` → 51 pages; `node --test test/articles.test.mjs test/prerender.test.mjs test/seo-static.test.mjs qa/test/article-qa.test.mjs` → 4 files passed. Temp output removed before commit.
- Unverified/gaps: real D1/Cloudflare runtime, browser/device a11y, mail, SEO delta consumer, deployment and production checks remain gated; no enablement or remote changes.

## Latest implementation checkpoint — AQA-07/10 public article unit

- Recorded: 2026-12-30; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; branch `feature/article-qa`; HEAD pending local commit.
- Done: article template marker, localized HE/EN/RU semantic Q&A form and empty state, accessible responsive styling, client submit with browser validation/idempotency/honeypot, and generated static article integration. No Q&A schema or private fields were added.
- Checks: `node --check js/articles.js`, `node --check scripts/build-pages.mjs`, static build → 51 canonical pages, focused `node --test qa/test/article-qa.test.mjs qa/test/dashboard.test.mjs` → 2 files / all tests passed. Initial build invocation lacked its output directory and was rerun correctly; no feature failure.
- Unverified/gaps: dedicated Worker HTML composition, cache/ETag invalidation, public endpoint integration, browser E2E, and real D1/mail remain unverified; runtime remains disabled by existing Worker kill switch. Generated `.codex-tmp/` is untracked and must not be committed.
- Next: remove generated temp output, review diff, commit only four feature files plus this checkpoint/handoff documentation, verify status and report exact SHA.

## Latest implementation checkpoint — AQA-09/12 D1 adapter integration

- Recorded: 2026-12-30; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; prior jobs `ssr b4ac3783ad214c7986edf0b6cbca0c59`, `notify b8f088aafc5d4f60a30d8bb5c8634ff7`; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; branch `feature/article-qa`; HEAD `ea277f4` before this checkpoint.
- Done: fixed D1-only transaction assumptions in repository lifecycle and dispatcher claiming; added server-only `CloudflareD1RestAdapter` for scoped `/accounts/{id}/d1/database/{id}/query` single and atomic batch requests; dashboard selects remote D1 only with complete config and otherwise remains local SQLite. Added strict asynchronous binding and REST payload tests. No provider or remote call was made.
- Checks: `TMPDIR="$PWD/.codex-tmp" node --test qa/test/article-qa.test.mjs qa/test/dispatcher-seo.test.mjs qa/test/dashboard.test.mjs` → 3 files passed; direct counts 13 + 3 + 2 = 18 tests passed. `node --check` passed for changed JS modules. A first combined run had one dispatcher timing failure; the immediate rerun passed and the isolated file passed; no failure reproduced on the final run.
- Dirty: reviewed code/tests and this checkpoint documentation only; no secrets, generated artifacts, remote writes, mail, deployment, or public enablement. Unverified: live D1, Cloudflare, provider/mail, restore, browser/device, owner tunnel, production, and deployment gates.
- Next: stage only reviewed feature files plus checkpoint docs, commit without amend, verify status, and report the commit SHA and gated checks.

## Post-commit checkpoint

- Recorded: 2026-12-30; local feature commit `2df000895821bc5aace4d59ef88bd6b68ebc7de8`; branch `feature/article-qa`; worktree was clean after commit; Bridge job pending/not visible; workflow `20a100e238084b15811e8bd9da7335c2`.
- Done: async D1 lifecycle fixes, server-only Cloudflare REST adapter, complete-config dashboard selection, versioned transition guard, strict fake-binding/REST tests, and durable checkpoint docs. Verification passed: 18 focused tests and changed-module syntax checks.
- Unverified: live D1/Cloudflare, provider/mail, restore, browser/device, owner tunnel, deployment, production, and public enablement. No secrets, remote writes, mail, or generated files committed.
- Next: orchestrator acceptance and external Bridge SHA mapping; do not deploy or enable from this worktree.

## Latest implementation checkpoint — AQA-05/06 dashboard unit

- Recorded: 2026-12-30; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; branch `feature/article-qa`; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; HEAD before this commit `537521a`.
- Done: loopback dashboard server, owner-secret scrypt auth, session/CSRF/Host+Origin guards, SQLite admin queries/stats/mutations, optimistic draft/publish, safe RTL queue/detail/editor/preview, installer, systemd template, and in-process auth tests. Remote D1 remains provider-gated; no listener/install ran.
- Checks: syntax checks passed; `TMPDIR="$PWD/.codex-tmp" node --test qa/test/article-qa.test.mjs qa/test/dashboard.test.mjs` → 2 files / 11 tests passed. Live listen was denied by profile (`EPERM`), so live bind/SSH/owner-device checks remain unverified.

## AQA-12/13/15 local integration QA checkpoint

- Recorded: 2026-12-30; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; branch `feature/article-qa`; HEAD `113bdd51e3a26c7bb5389e6e95429f91240a26f7` before this checkpoint.
- Done: fixed nondeterministic equal-time notification claiming in `qa/src/notifications.js` with deterministic Ariel → Katya → visitor priority. Focused QA is 18/18, and the dispatcher file passed three consecutive reruns.
- Done: temporary real loopback origin + Worker HTTP services passed submit `201`, private queue boundary, publish/composed stable anchor, email redaction, and disabled fallback. Synthetic migration/open, backup/restore, 1,000-item no-JS deep-anchor render, fake queue redaction, SEO cursor, and text-free removal checks passed.
- Done: full existing regression passed 107/107; syntax checks passed; static build produced 51 canonical HTML pages / 53 files.
- Unverified/gated: no browser executable or Playwright/Puppeteer package is installed, so mobile/desktop visual, keyboard, console, and network checks remain unrun. Owner-device tunnel, remote D1, real provider/mail, deployment, and production remain unrun. No external traffic or installed dashboard data was touched.
- Dirty: reviewed feature file plus checkpoint docs and project-local temporary QA output; generated temp output is not for commit.
- Next: remove only project-local temporary output, stage reviewed files only, create a new local commit without amend, verify clean status, and report SHA; orchestrator acceptance remains pending.

## Post-commit checkpoint

- Recorded: 2026-12-30; local commit `0865b36242575b9b4ccd586d9d05aac7786fb9e1`; branch `feature/article-qa`; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible.
- Done: deterministic notification claim-order fix and truthful 1–70 QA matrix/checkpoint evidence committed. Temporary QA output removed; no secrets, real-user data, provider calls, external traffic, deployment, or installed-state mutation.
- Status: clean after commit. Remaining gates are browser automation (runner unavailable), owner-device SSH, remote D1, real mail/provider, production/deployment, and orchestrator acceptance.
- Next: orchestrator maps Bridge job to SHA and accepts/reviews; no push, PR, merge, deploy, or production action.

## AQA-13 browser acceptance checkpoint

- Recorded: 2026-12-30; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; branch `feature/article-qa`; HEAD `d1b573b` before this unit.
- Done: read `ADMIN_ACCESS.md`, `HANDOFF.md`, `TESTING.md`; confirmed clean worktree and prior loopback integration evidence. Required owner tunnel remains documented only and will not be opened.
- In progress: isolated official Playwright + Chromium ARM64 browser setup and real browser acceptance against synthetic loopback services; no installed project service, dashboard database, secrets, mail, D1, or external traffic will be used.
- Unverified: browser executable availability, desktop/Android UI flows, keyboard/console/network checks, and any defects discovered by the browser run.
- Next: install/run the isolated browser harness if available; otherwise record the exact error, run the repeatable DOM/offline fallback if possible, checkpoint, commit reviewed docs/tests only, and verify status.

## AQA-13 browser acceptance result

- Recorded: 2026-12-30; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; branch `feature/article-qa`; HEAD `d1b573b` before this unit.
- Done: added repeatable `qa/test/browser-acceptance.mjs`; installed official temporary Playwright + Chromium 161.0.8219.4 Linux ARM64 under ignored `.codex-tmp/browser/`; ran real headless browser against synthetic loopback Worker/origin/dashboard services. Public Hebrew desktop/390x844 Android, native validation, submit, deep link, helpful control, edit/remove; dashboard auth, search/status filters, draft/preview/publish/edit/unpublish, responsive overflow; loopback-only request interception; zero console errors all passed. Random SQLite/owner secret fixtures and child services were torn down.
- Checks: browser command returned `ok:true`; no external request was allowed. Focused native regression and syntax round remain to be run after docs/script review.
- Unverified/gated: owner-device SSH, remote D1, real mail/provider, production/deployment, and orchestrator acceptance remain unrun. Same-origin `net::ERR_ABORTED` during teardown was excluded as non-actionable after all flow assertions passed.
- Next: run final focused tests and syntax checks, stage only `qa/test/browser-acceptance.mjs` plus reviewed QA docs, commit without amend, verify clean status, and report SHA.

## AQA-13 verification checkpoint

- Recorded: 2026-12-30; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; branch `feature/article-qa`; HEAD `d1b573b`; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible.
- Done: browser acceptance passed; focused `node --test qa/test/article-qa.test.mjs qa/test/dashboard.test.mjs qa/test/dispatcher-seo.test.mjs` passed 18/18; `node --check` passed for browser harness, Worker, dashboard server/app, article client, and page builder. Reviewed diff contains only browser test plus QA docs.
- Dirty: `qa/test/browser-acceptance.mjs`, `docs/features/article-qa/{TESTING,PROGRESS,HANDOFF}.md`, and project-local `.codex-tmp/` browser/build fixtures. No secrets or installed-state data.
- Unverified/gated: owner-device SSH, remote D1, real provider/mail, production/deployment, and orchestrator acceptance. Same-origin teardown `ERR_ABORTED` remains documented as excluded after successful flow assertions.
- Next: remove only generated `.codex-tmp/`, stage the four reviewed files, commit without amend, verify status and SHA.

## AQA-13 post-commit checkpoint

- Recorded: 2026-12-30; local commit `93f2a8cfd8bd50a1f01f48101ad5e345c466b7db`; branch `feature/article-qa`; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible.
- Done: committed `qa/test/browser-acceptance.mjs` and reviewed QA matrix/handoff/progress evidence. Browser `ok:true`, focused 18/18, syntax checks, and diff check passed. Generated `.codex-tmp/` fixtures were removed; no secrets, mail, D1, external traffic, deployment, or production changes.
- Status: clean after commit. Remaining gates are owner-device SSH, remote D1, real provider/mail, production/deployment, and orchestrator acceptance.
- Next: orchestrator maps the pending Bridge job to this SHA and accepts/reviews; no push, PR, merge, deploy, or production action.
## AQA-16 final browser rerun checkpoint

## AQA-12/13/14/16 release-candidate verification checkpoint

- Recorded: 2026-12-30; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; branch `feature/article-qa`; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`.
- Done: added `qa/test/release-acceptance.test.mjs` with 10 substantive release checks and browser inert-preview coverage. Focused Article Q&A suite passed 35/35; existing regression passed 107/107; build passed with 51 canonical pages; browser harness returned `ok:true`, loopback-only and 0 console errors.
- Done: restarted only `article-qa-dashboard.service` through the authorized user bus; `enabled`/`active`, current source cwd, listener `127.0.0.1:18787`, anonymous API 401.
- Done: matrix validation is 70 rows exactly: PASS 68, PARTIAL 1 (#33 owner-device), NOT RUN 1 (#15 physical SSH/device), FAIL 0. Updated TESTING.md, DELIVERY_HE.md and HANDOFF.md.
- Unverified/gated: real D1/provider/mail, owner-device SSH, deployment, production, and orchestrator acceptance. `npm test` is unavailable because no npm test script exists; the established full regression command passed.
- Dirty: reviewed release test, browser harness, and three QA docs; generated temporary fixtures were removed. Next: stage only reviewed files, commit without amend, verify clean SHA/status.

## Post-commit release checkpoint

- Recorded: 2026-12-30; local commit `acb668df15a7777ed9b1966981af7611d797540d`; branch `feature/article-qa`; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible.
- Done: release tests, browser inert-preview assertion, matrix, delivery and handoff updates committed; generated temporary fixtures removed. No secrets, provider/mail calls, remote D1, external traffic, deployment, or production changes.
- Next: orchestrator maps the pending Bridge job to the final documentation checkpoint SHA and performs acceptance; no push/PR/merge/deploy action.

## AQA-14/16 operator evidence checkpoint

- Recorded: 2026-12-30; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; branch `feature/article-qa`; HEAD `d8a358b` before this docs commit.
- Done: reconciled the 1–70 matrix by number, documented direct process/cwd/entrypoint evidence for the current private dashboard, exact login field/config-key contract, backup/restore paths, SEO CLI shape, dispatcher template-only status, and corrected the dateModified/lastmod claim.
- Checks: process `/proc` evidence matched current source and loopback `127.0.0.1:18787`; unauthenticated login returned 401. Systemd user-bus status was unavailable in this shell, so no restart was performed. No secrets, mail, remote D1, external traffic, or installed database changes.
- Next: commit only these reviewed documentation files, verify clean status and exact SHA; orchestrator maps Bridge job and handles acceptance.

- Recorded: 2026-12-30; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; branch `feature/article-qa`; HEAD `77e6a1e` before this docs checkpoint.
- Done: reprovisioned isolated official Playwright + Chromium 161.0.8219.4, built 51-page synthetic static fixture, and reran `qa/test/browser-acceptance.mjs`. Result `ok:true`: public desktop/mobile validation/submit/deep-link/helpful/remove, dashboard auth/draft/preview/publish/edit/remove/filters/mobile, loopback-only network, zero console errors. Temporary browser package/cache/build is project-local and disposable.
- Note: initial build invocation failed only because its target directory was absent; `mkdir -p` plus the same build command passed. Historical AQA-13 pass at commit `93f2a8c` is distinct from this current pass.
- Unverified/gated: owner-device SSH, remote D1, real provider/mail, deployment, production, and orchestrator acceptance. No secrets, installed service, external traffic, mail, or real-user data used.
- Next: run final regression/syntax checks, remove `.codex-tmp/`, stage only reviewed docs, commit without amend, verify clean SHA/status; orchestrator then maps the pending Bridge job and accepts.
- AQA-10/16 timestamp remediation checkpoint — recorded 2026-12-30; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; branch `feature/article-qa`; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; HEAD `8eaa648`; dirty files `qa/src/domain.js`, `qa/worker.js`, `qa/test/article-qa.test.mjs`, and this documentation. Done: derived per-article/locale public timestamps from moderation history (publish, published edit/redaction, removal including last pair), excluded votes/drafts/pending; Worker updates only matching Article `dateModified` and sitemap `<lastmod>`, preserves later values/locales/other routes, serves sitemap through the existing origin, and uses revalidation-safe cache headers. Fixed helpful-vote FK cleanup on public removal. Checks so far: direct Article Q&A suite 15/15 passed. In progress: full focused suite, existing regression, syntax, build, final matrix/doc review, commit. Unverified: external/production/remote D1/mail/device gates. Next: complete verification, record exact outcomes, stage reviewed code/tests/docs only, commit new SHA, verify clean status.
- Verification checkpoint — 2026-12-30; focused files `article-qa`, `dispatcher-seo`, `dashboard`, `config`: 25/25 passed; changed-module syntax checks passed; static build produced 51 canonical HTML pages / 53 files. Existing `TMPDIR="$PWD/.codex-tmp" node --test test/*.test.mjs` was 11/12: 11 passed, 1 failed only at `test/gas.test.mjs` because its `git show HEAD:gas/Code.gs` subprocess is denied by the fixed bridge profile; no Article Q&A failure. Matrix command returned rows 70, unique 70, missing [], extra []. Generated `.codex-tmp` fixtures were removed; docs and reviewed feature files remain dirty pending commit. Next: final diff review, stage only six reviewed files, commit without amend, verify status/SHA.
