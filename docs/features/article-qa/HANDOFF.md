# Article Q&A handoff

## Reader-facing fixes from the SEO review — 2026-12-31

On `sheet-workshop-drafts`, no migration, no new secret, nothing deployed. The Worker redirects `http://` GET/HEAD on its routes to `https://` (they answered 404). Answers keep line breaks, so paragraphs and lists render; lists also work directly under a line of text. The page's own WhatsApp button is repeated after published answers. The visible "updated" date follows Article `dateModified`. Deep links clear the fixed header. The Russian form has its own error text. `article_qa_*` Analytics events send only the article slug and language. The privacy page describes the form and ratings.

After the Release, update the server checkout and restart `article-qa-dashboard.service`: until then the dashboard still removes line breaks when saving. Answers saved earlier stay one paragraph until they are edited and published again.

## Apps Script mail notifications — 2026-12-31

Code and tests only, on `sheet-workshop-drafts`; nothing deployed, sent or activated. Opt-in `AQA_MAIL_PROVIDER=gas` with a separate Apps Script project in `qa/mail-gas/`, durable quota deferral, manual review for uncertain sends, per-recipient status in the private dashboard. No D1 migration. Owner setup, preflight and rollback: `MAIL_GAS_SETUP_HE.md`. The running dashboard process shows the new statuses only after a restart.

## Stage 6 handoff — 2026-12-31

Execution status: `done` for the authorized isolated infrastructure stage; awaiting owner review/merge and the owner-run Release. Work was confined to `sheet-workshop-drafts`.

- Dedicated D1 `katya-article-qa` was GET-verified, migrated additively, and registered idempotently with 30 enabled rows (10 × `he/en/ru`); feature tables remain empty.
- The private dashboard service now uses only dashboard D1 credentials, while preserving the owner secret and SQLite data/config backup. Real adapter login/read passed; service is active on `127.0.0.1:18787`; mail is off.
- The separate Worker is uploaded disabled, route-less, and non-`workers.dev`; no public endpoint or independent release was activated.
- `.github/workflows/release.yml` adds an opt-in Article Q&A job after validation and keeps the existing manual trigger. `vars.AQA_ENABLED` defaults off; enabling requires the production secrets `AQA_CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and `AQA_D1_DATABASE_ID`. The registration job still uses `CLOUDFLARE_API_TOKEN`. The isolated Worker now has the missing runtime secret names `AQA_TOKEN_SECRET` and `AQA_RATE_LIMIT_SALT` provisioned, without exposing values.
- Wrangler dry-run confirms the enabled config has exactly five `zone_name` Workers Routes and no custom-domain route; disabled config has none. Registry sync is additive/idempotent and fails on drift. Browser acceptance passed synthetic public submission through dashboard publish/edit/unpublish/removal, desktop/mobile, loopback-only network, and zero console errors.
- Release gate is tri-state: unset skips QA, `true` enables and deploys the five routes, and explicit `false` deploys `routes = []` while skipping migrations/sync and preserving D1/runtime secrets. Next exact action: owner sets `AQA_CLOUDFLARE_API_TOKEN`, sets `AQA_ENABLED=true`, merges PR #42, and runs the existing manual Release. Rollback is explicitly `AQA_ENABLED=false` followed by another manual Release; leaving it unset does not remove existing routes. No Release, merge, or live activation was performed here.

## AQA-12/13/14/16 release-candidate checkpoint

Recorded 2026-12-30 in workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; branch `feature/article-qa`; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; release commit `acb668df15a7777ed9b1966981af7611d797540d`. Added `qa/test/release-acceptance.test.mjs` and browser inert-preview coverage for spam/reject privacy, dashboard stats, recipient isolation, edit/vote/visitor-send deduplication, inert HTML/mail text, CSRF/auth, unpublish ETag revalidation, artifact secret-name scanning, PII-free public JSON, and 1,000-item deep-anchor metrics. Focused Article Q&A release suite passes 35/35; existing regression passes 107/107; build emits 51 canonical HTML pages; loopback browser returns `ok:true` with desktop/mobile, network isolation, inert preview and zero console errors. The authorized `article-qa-dashboard.service` was restarted via the user bus, is enabled/active, listens only on `127.0.0.1:18787`, and anonymous dashboard access returns 401. Matrix reconciles 70 rows as PASS 68, PARTIAL 1 (#33 owner-device), NOT RUN 1 (#15 physical SSH/device), FAIL 0. No remote D1, real mail/provider, owner-device SSH, deployment, production, push, PR, merge, or external traffic occurred. Final documentation checkpoint commit follows.

## Current AQA-10/16 timestamp remediation

Recorded 2026-12-30 in workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; branch `feature/article-qa`; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; baseline HEAD `8eaa648`. The implementation derives meaningful public-content timestamps from existing moderation events, so publish, meaningful edits while published, and public removal update only the affected article/locale; votes, drafts, and pending submissions do not. The Worker now composes matching Article JSON-LD `dateModified` and matching sitemap `<lastmod>` against the static Pages origin, retains later existing values, leaves other routes/locales untouched, and serves `/sitemap.xml` through the Worker route. The last-public-pair removal path also clears helpful votes before deleting its projection to satisfy foreign keys. Direct focused test result is 15/15 passed; full regression, syntax, build, matrix reconciliation, and commit are pending in this unit. No remote/provider/mail/production action occurred.


## Final QA handoff checkpoint — AQA-15/16

Recorded 2026-12-30 in workflow `20a100e238084b15811e8bd9da7335c2`; branch `feature/article-qa`; authorized worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`. Current local QA: focused Article Q&A 25/25, syntax checks, and 51-page/53-file build passed; existing regression is 11/12 because `test/gas.test.mjs` remains blocked by the profile-denied `git show` subprocess. The private service/browser evidence remains as previously recorded. Owner-device SSH, remote D1, real provider/mail, deployment, production, and orchestrator acceptance remain gated. No secret, real user data, mail, external call, deploy, or unrelated service change occurred.

Status: **done — local execution complete, awaiting orchestrator acceptance**.

## AQA-14/16 operator reconciliation

- Service: PID `4055929`, started `2026-12-30 15:49:11 UTC`; cwd is `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; entrypoint is `/usr/bin/node .../qa/dashboard/server.mjs`. This matches current source, so no restart was needed. `127.0.0.1:18787` listens and unauthenticated `POST /api/login` returns `401`. User-systemd status could not connect from this shell because the user DBus environment is absent. Only the dashboard user unit is installed; dispatcher files are templates.
- Login contract: HTML field `secret`; config key `AQA_OWNER_SECRET`. The owner pastes plaintext only into the local login form; server code scrypt-hashes it and does not store plaintext in the session. No secret value was read or printed.
- Backup/restore: stop the service, copy `~/.local/share/katya-article-qa/article-qa.sqlite` to owner-controlled `~/.local/share/katya-article-qa/backups/` with `cp -p`, restart. Restore is the reverse copy of an explicit reviewed backup while stopped, preserving mode `0600`, then login/state verification. No installed DB changed here.
- Meaningful edits update Q&A `public_questions.modified_at` and private SEO deltas/tombstones in `qa/src/domain.js`; however article source metadata has no authoritative dates, so `scripts/build-pages.mjs` emits neither sitemap `<lastmod>` nor JSON-LD `dateModified`. Q&A edits therefore do not currently update article `dateModified` or sitemap `lastmod`.
- SEO CLI: `AQA_DB_PATH=/private/path/article-qa.sqlite node qa/scripts/seo-delta.mjs '<cursor>' 50`; sanitized output is `{items,removals,nextCursor}`. Remote mode requires separate `AQA_SEO_D1_ACCOUNT_ID`, `AQA_SEO_D1_DATABASE_ID`, `AQA_SEO_D1_API_TOKEN`; none were used.
- Dispatcher: `qa/dashboard/article-qa-dispatcher.service` and `.timer` are templates only; no dispatcher user unit is installed and the template defaults to `AQA_DISPATCHER_ENABLED=false`. Mail remains disabled.
- Checkpoint mapping: reported job `d7f491e122874a9f8f0933bde7de4809` is the predecessor evidence; current checked-out handoff baseline was `d8a358b`. Bridge job identity is not visible to Codex and remains pending for orchestrator mapping.
- Gates: owner-device SSH, remote D1, real provider/mail, production deployment, production cache purge, article-date integration, and orchestrator acceptance remain gated. No push, PR, merge, deploy, public enablement, or live-data change occurred.

Current AQA-10/16 checkpoint: see the latest entries in `PROGRESS.md`; the timestamp remediation is dirty in this worktree and passes 25/25 focused tests, syntax checks, and the 51-page static build. A new local feature commit is pending. Bridge job is pending/not visible. No provider, remote D1, mail, deployment, production, or browser run occurred in this unit.

Start here: `SPECIFICATION.md` → `ARCHITECTURE.md` → `TASKS.md` → `TESTING.md`. Supporting controls are in `SECURITY.md`, `DEPLOYMENT.md`, `ADMIN_ACCESS.md`, and `SEO_INTEGRATION.md`.

## Fresh-session context

Project: `katya-alon-site`  
Worktree: `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`  
Branch: `feature/article-qa`  
Base/HEAD at discovery: `c993309167ca3fc7d3e12cdddc351d0570bc8b92`  
Workflow: `20a100e238084b15811e8bd9da7335c2`  
Bridge job: pending/not visible to Codex.  
Last checkpoint: AQA-14 installation discovery in `PROGRESS.md`.

## Scope completed before this turn

The local backend contract is committed separately, and a loopback-only owner dashboard is implemented for local integration. There are no remote writes, releases, mail sends, or simulated public Q&A records. The public site remains separate and Q&A is additive/disable-able.

## Current implementation checkpoint

- AQA-03/04/09 local scope is implemented in a separate `qa/` module graph after accepted design `0a6ddee`; the existing registration Worker is untouched. AQA-03/04 remain in progress for later D1/restore/integration evidence, not claimed complete.
- Bridge job is pending/not visible; workflow `20a100e238084b15811e8bd9da7335c2`; prior job `c6b240ea829e440987079d64c1f64cce`; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`, branch `feature/article-qa`.
- Checks: `node qa/test/article-qa.test.mjs` → 9/9 focused native tests passed; `node --test qa/test/article-qa.test.mjs` → file-level pass under this Node execution profile; `node --check qa/worker.js` passed; registry generator produced 24 article-locale records. No remote D1, mail, dashboard, frontend, SEO consumer, owner-device, deployment, or production checks ran.
- Next: reviewer should inspect the contracts and later units should add frontend/dashboard/mail/SEO integrations, D1 integration/restore, and full security/acceptance evidence before any enablement.

## Acceptance truth

All AQA-03..16 implementation and acceptance checks are **not run / not implemented**. The numbered 1–70 matrix in `TESTING.md` is the required evidence format; it must be updated only with actual commands and results. Current existing-site baseline was rerun after locked dependency installation: 11/12 test files passed and `test/gas.test.mjs` remained blocked by the bridge-denied `git show` invocation; the static build passed with 51 canonical pages. No production, owner-device, remote D1, Cloudflare, tunnel, email, or real-user-data checks were performed.

## Required next action after this implementation unit

Review the focused local test evidence and the exact module contracts. Dashboard, mail transport, frontend, SEO consumer, owner authentication, remote D1 configuration, and production enablement remain later gated units. Do not deploy or enable a public route from this worktree alone.

Dashboard handoff: `qa/dashboard/` plus `scripts/install-article-qa-local.mjs` and `qa/dashboard/article-qa-dashboard.service`. Syntax and 11 focused tests pass; socket bind was denied by the profile (`EPERM`) and remains AQA-14. Next action is final diff review and local commit of reviewed feature files.

Current AQA-14 discovery: uid `1001` on `dev-server`, Node `v24.20.0`, user systemd running with linger already enabled, Tailscale hostname `dev-server.tail6972d4.ts.net.`. Port `8787` is occupied by the unrelated Tailscale-bound `katya-preview` listener and was not changed; `18787` is free. The corrected installation uses private state/config `~/.local/share/katya-article-qa/`, unit `~/.config/systemd/user/article-qa-dashboard.service`, and the exact worktree path, with `127.0.0.1:18787` only. Mail remains disabled; D1 variables are absent. Credentials are retrieved only by the owner locally with `sed -n 's/^AQA_OWNER_SECRET=//p' ~/.local/share/katya-article-qa/article-qa.env` (do not paste or print the result).

AQA-14 installed and verified: the unit is enabled and active after restart; `ss` reports only `127.0.0.1:18787`; anonymous dashboard access returns `401`; an in-process owner login, empty dashboard read, and logout all returned success; the installed SQLite instance has both migrations recorded and all checked tables empty. The existing-database migration replay issue was fixed in `qa/src/db.js` with a local ledger/backfill, then syntax and isolated dispatcher checks passed. The unrelated `100.94.0.87:8787` listener remains untouched. Logs showed only start/stop/listener lifecycle messages; no mail, D1, public route, tunnel, or external owner-device test ran.

Operational paths/commands: daemon `systemctl --user status|restart article-qa-dashboard.service`; logs `journalctl --user -u article-qa-dashboard.service --since today --no-pager`; config `~/.local/share/katya-article-qa/article-qa.env`; database `~/.local/share/katya-article-qa/article-qa.sqlite`; unit `~/.config/systemd/user/article-qa-dashboard.service`. Backup/restore, update, removal, and Windows/Android SSH-forward procedures are in `DEPLOYMENT.md` and `ADMIN_ACCESS.md`.

Post-commit checkpoint: local commit `f8a7de141010696fc2ea713629f457bb0b1cea42` contains the reviewed AQA-14 installation/docs/migration fix. Worktree was clean after commit; orchestrator acceptance and external Bridge SHA mapping remain pending.

Latest unit: AQA-08/11 dispatcher and private SEO delta are implemented in `qa/migrations/002_dispatcher_seo.sql`, `qa/src/notifications.js`, `qa/src/seo-delta.js`, `qa/scripts/dispatch-notifications.mjs`, `qa/scripts/seo-delta.mjs`, and `docs/features/article-qa/DISPATCHER_SEO.md`, with focused tests in `qa/test/dispatcher-seo.test.mjs`. Notification execution is independently scheduled, default-disabled, provider-independent in tests, and never sent from the dashboard. Visitor delivery requires a live canonical article containing the matching stable anchor and approved answer. SEO output is private read-only data with cursor/tie pagination and text-free removals. Checks passed: `node qa/test/article-qa.test.mjs` (11/11), `node qa/test/dispatcher-seo.test.mjs` (3/3), and syntax checks. No real mail, provider, remote D1, production, or deployment checks ran; Bridge job remains pending/not visible.

Latest unit: AQA-09/12 D1 adapter integration fixed D1 transaction-callback assumptions in `qa/src/domain.js` and `qa/src/notifications.js`, added `CloudflareD1RestAdapter` in `qa/src/db.js`, and wired complete-config-only remote selection in `qa/dashboard/server.mjs`. Strict async binding and REST request tests are in `qa/test/article-qa.test.mjs`. Final local verification: 18 focused tests passed (13 article, 2 dashboard, 3 dispatcher/SEO), plus syntax checks. No remote/provider/mail call ran. Bridge job remains pending/not visible; prior jobs are `ssr b4ac3783ad214c7986edf0b6cbca0c59` and `notify b8f088aafc5d4f60a30d8bb5c8634ff7`. Next: commit reviewed files and verify status; live D1, restore, browser/device, owner tunnel, mail, deployment, and production remain gated.

Post-commit checkpoint: feature commit `2df000895821bc5aace4d59ef88bd6b68ebc7de8` is on `feature/article-qa`; worktree was clean after commit. Orchestrator acceptance and external Bridge SHA mapping remain pending. No production, remote, mail, deployment, or public enablement action occurred.

Post-commit checkpoint: feature commit `1e9336c72b3d45734e8e924d18ba8202f5264b1a` is present on `feature/article-qa`; the worktree was clean after commit. This documentation checkpoint is the final local update; orchestrator acceptance and external Bridge SHA mapping remain pending.

Latest unit: AQA-07/10 public article integration added in `scripts/templates/article.html`, `scripts/build-pages.mjs`, `css/articles.css`, and `js/articles.js`; localized static Q&A marker is present on all 51 generated canonical pages, with no QAPage/FAQPage. Checks passed: both JS syntax checks, static build, and 2 focused QA test files. Worker composition/cache/browser/D1/mail checks remain unverified and public runtime remains kill-switched. Bridge job pending/not visible; workflow `20a100e238084b15811e8bd9da7335c2`; prior jobs data `a951088f03ee419caacf33c0b19949a8`, UI `5790bd2756a8452aa2832993eb581881`, discovery `01562eb2539140e998f97f7285f2b229`/`2b447f8cd01841e6a4054bc8fed8f239`.

Latest unit: AQA-07/10 Worker composition and UI security completed locally in commit `a769fc32bb3fcb243bb53b1006a7c37f31264b84`. `qa/worker.js` now composes only allowlisted article routes from an injected Pages origin, falls back unchanged on disabled/unknown/error paths, renders approved HTML with stable anchors and helpful controls, and uses ETag revalidation. Public writes use expiring DB buckets keyed by a salted HMAC of trusted Cloudflare context; no raw IP is stored. Static HTML contains only the marker, so disabled mode cannot show the form. Focused Worker tests and the existing article/prerender/SEO tests pass; real D1/browser/owner-device/production checks remain unverified. Bridge job pending/not visible; workflow `20a100e238084b15811e8bd9da7335c2`; prior site job `3d9aff9f03c84610b574d4dfad83a0bc`, UI `5790bd2756a8452aa2832993eb581881`, discovery `01562eb2539140e998f97f7285f2b229`/`2b447f8cd01841e6a4054bc8fed8f239`.

Latest AQA-12/13/15 local integration QA checkpoint

- Recorded: 2026-12-30; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; branch `feature/article-qa`; HEAD `113bdd51e3a26c7bb5389e6e95429f91240a26f7` before this checkpoint.
- Fixed: `qa/src/notifications.js` now claims same-time jobs deterministically in Ariel → Katya → visitor order; this removes the focused dispatcher flake.
- Evidence: focused QA 18/18 passed plus three dispatcher reruns; full existing regression 107/107 passed; syntax checks passed; static build produced 51 canonical pages / 53 files. Real temporary loopback origin + Worker HTTP services passed submit, private queue boundary, publish/anchor composition, redaction, and disabled fallback. Synthetic migration, backup/restore, large no-JS list, SEO cursor/removal, and queue boundary checks passed.
- Unverified: no browser executable or Playwright/Puppeteer package is installed; mobile/desktop visual, keyboard, console, and network checks remain unrun. Owner-device SSH, remote D1, real mail/provider, deployment, production, and external acceptance remain gated. No external traffic, installed dashboard data, secrets, or real user data were used.
- Dirty: one reviewed feature file, checkpoint docs, and ignored project-local `.codex-tmp/` output. Next: remove only temporary output, stage reviewed files only, create a new local commit without amend, verify status, and report exact SHA.

Post-commit checkpoint: local commit `0865b36242575b9b4ccd586d9d05aac7786fb9e1` is on `feature/article-qa`; worktree was clean after commit. Deterministic notification claiming and the updated truthful QA matrix are committed. Bridge job remains pending/not visible; browser/device, remote D1, real provider/mail, deployment, production, and orchestrator acceptance remain gated. No push, PR, merge, deploy, or production action occurred.

## Current AQA-13 browser result

- Recorded: 2026-12-30; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; branch `feature/article-qa`; HEAD `d1b573b` before this unit.
- Added `qa/test/browser-acceptance.mjs`, which builds on the local static output and starts only synthetic loopback public Worker/origin and private dashboard services. It uses random temporary SQLite/owner credentials, intercepts/blocks non-loopback browser traffic, and tears down its fixtures.
- Evidence: official temporary Playwright + Chromium 161.0.8219.4 Linux ARM64; command `PLAYWRIGHT_BROWSERS_PATH="$PWD/.codex-tmp/browser/browsers" node qa/test/browser-acceptance.mjs` returned `ok:true`. Hebrew desktop and Android, form validation/submit, deep link/helpful/removal, owner auth, filters, draft/preview/publish/edit/unpublish, mobile overflow, loopback-only network, and zero console errors passed.
- Remaining: final focused regression/syntax run and local commit. Owner SSH tunnel remains exactly the documented procedure in `ADMIN_ACCESS.md` and was not opened; remote D1, real mail/provider, production/deployment, and orchestrator acceptance remain gated.

Post-commit checkpoint: local commit `93f2a8cfd8bd50a1f01f48101ad5e345c466b7db` is on `feature/article-qa`; browser acceptance harness and truthful QA evidence are committed; worktree was clean after fixture teardown. Bridge job remains pending/not visible. No push, PR, merge, deploy, production action, owner tunnel, remote D1, or real mail/provider call occurred. Orchestrator acceptance and external Bridge SHA mapping remain pending.

## Current AQA-13 browser checkpoint

- Recorded: 2026-12-30; workflow `20a100e238084b15811e8bd9da7335c2`; Bridge job pending/not visible; worktree `/home/ubuntu/projects/.katya-alon-site.codex-worktrees/article-qa`; branch `feature/article-qa`; HEAD `d1b573b` before this unit.
- Discovery: `ADMIN_ACCESS.md`, `HANDOFF.md`, and `TESTING.md` read; worktree clean; no Chromium/Playwright/Puppeteer executable detected in PATH. Required owner SSH command is documented but will not be run.
- In progress: isolated official Playwright + Chromium ARM64 setup in project-local ignored temp storage, then synthetic loopback browser acceptance for public Hebrew desktop/Android and private dashboard flows.
- Next: record exact install/run evidence or blocker, update the truthful matrix and handoff, commit only reviewed docs/tests, verify clean status, and report the SHA.
