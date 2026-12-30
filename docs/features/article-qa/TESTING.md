# Article Q&A testing and acceptance matrix

Status: local QA matrix updated for AQA-10/16 on 2026-12-30. Remote D1/provider, owner-device SSH, and production gates are not verified. `passed` is limited to the commands and synthetic fixtures recorded below; `partial` marks a local-only subset of a broader gate.

Programmatic reconciliation run against the table rows: `node -e "const fs=require('fs');const ids=[...fs.readFileSync('docs/features/article-qa/TESTING.md','utf8').matchAll(/^\| (\d+) \|/gm)].map(m=>+m[1]);const expected=[...Array(70)].map((_,i)=>i+1);console.log(JSON.stringify({rows:ids.length,unique:new Set(ids).size,sorted:[...new Set(ids)].sort((a,b)=>a-b),missing:expected.filter(id=>!ids.includes(id)),extra:ids.filter(id=>!expected.includes(id))}))"` → `rows=70`, `unique=70`, sorted unique IDs are exactly `1..70`, `missing=[]`, `extra=[]`; statuses are disjoint: PASS 54, PARTIAL 9, NOT RUN 6, FAIL 0, total 70.

## Numbered reconciliation

Current matrix totals: PASS **54** (#1–12, #14, #16–24, #27, #29–32, #35–36, #38–41, #44, #46, #48, #50–59, #61–69); PARTIAL **9** (#13, #25, #33, #42–43, #45, #47, #60, #70); NOT RUN **6** (#15, #26, #28, #34, #37, #49); FAIL **0**. PASS is local/synthetic evidence where the row says local-only. The AQA-16 browser harness returned `ok:true`; timestamp evidence is synthetic Worker + real repository coverage and does not claim production validation.

| # | Acceptance check | Current status / evidence required |
|---:|---|---|
| 1 | valid submit | passed; `node qa/test/article-qa.test.mjs` (9 tests) |
| 2 | invalid input | passed; same focused suite |
| 3 | consent required | passed; same focused suite |
| 4 | private pending | passed; same focused suite |
| 5 | duplicate submission | passed; same focused suite |
| 6 | article assignment | passed; generated registry + migration test |
| 7 | cross article isolation | passed; same focused suite |
| 8 | published display | passed; public projection repository test (JSON contract; UI remains later) |
| 9 | direct link | passed; real loopback Worker/origin page contained the stable question anchor |
| 10 | helpful | passed; same focused suite |
| 11 | repeat vote | passed; same focused suite |
| 12 | empty state | passed; dashboard empty-state auth test and localized public empty-state renderer |
| 13 | volume/perf | partial; 1,000-item no-JS render measured at 819,949 bytes with deep anchor; no baseline comparison |
| 14 | server local | passed; temporary real loopback origin and Worker HTTP services |
| 15 | owner's tunnel | unrun; owner-device SSH -L gate |
| 16 | not public | passed local-only; disabled Worker fallback and loopback-only services, no public enablement |
| 17 | socket loopback | passed; ephemeral `127.0.0.1` bind probe and real harness |
| 18 | admin API absent from public site | passed local-only; dashboard host guard plus static route/build checks |
| 19 | unauthorized | passed; dashboard host and unauthenticated API checks |
| 20 | draft save | passed; focused repository/dashboard contract tests |
| 21 | draft invisible | passed; focused public projection tests |
| 22 | publish | passed; focused lifecycle test and loopback publish/composition |
| 23 | edit | passed; focused publish/edit lifecycle test preserves question ID |
| 24 | unpublish | passed; focused lifecycle and SEO tombstone tests; live cache purge not exercised |
| 25 | reject | partial; transition safety is covered, but no dedicated reject UI flow |
| 26 | spam | unrun; no dedicated spam UI/dispatcher flow |
| 27 | search/filters | passed locally; dashboard contract/filter tests; browser automation not verified in this worktree |
| 28 | stats | unrun; stats implementation exists but no integration assertion |
| 29 | restart persistence | passed; prior installed private service restart/migration verification, isolated from current synthetic run |
| 30 | owner notification | passed; `node qa/test/dispatcher-seo.test.mjs` fake Ariel transport |
| 31 | Katya notification | passed; same focused suite fake Katya transport |
| 32 | Katya no admin | passed; same focused suite excludes visitor email/private link from Katya payload |
| 33 | owner access | partial; in-process owner login/session and CSRF passed; owner-device access unrun |
| 34 | partial failure | unrun; no recipient-isolation integration assertion |
| 35 | visitor after publish | passed; focused suite requires verifier and matching public anchor/answer before fake visitor send |
| 36 | deep link | passed; deep stable anchor rendered through loopback Worker/origin |
| 37 | no repeat edit | unrun; no dedicated repeated-edit assertion |
| 38 | retry dedup | passed; stable notification/provider idempotency keys in focused suite |
| 39 | durable on failure | passed locally; leased state and failed ambiguous job persist in synthetic SQLite |
| 40 | dashboard retry | passed locally; dashboard retry-control test; live owner-device operation unverified |
| 41 | no exposed emails | passed local-only; synthetic loopback HTML and public projection excluded private email |
| 42 | browser XSS | partial; escaped HTML contracts passed, browser execution unrun |
| 43 | mail injection | partial; escaped notification HTML passed, real provider/header integration unrun |
| 44 | spam controls | passed locally; honeypot, trusted-platform rate key, and salted digest tests; edge challenge remains gated |
| 45 | admin authz | partial; host/session/CSRF guards passed, every mutation matrix unrun |
| 46 | private API isolation | passed local-only; no public admin route and dashboard host guard |
| 47 | purge cache | partial; ETag revalidation passed, publish/unpublish purge behavior unrun |
| 48 | safe logs | passed; prior installed-service journal contained lifecycle/listener messages only; no new service logs |
| 49 | no leaked secrets | unrun; no broad artifact/log scan claimed |
| 50 | crawlable HTML | passed local-only; 1,000-item semantic HTML rendered and verified without script tags |
| 51 | headings | passed; existing article regression plus semantic Q&A renderer |
| 52 | stable links | passed; stable IDs/anchors in focused tests and deep-anchor loopback check |
| 53 | structured data | passed; existing build regression and Q&A adds no QAPage/FAQPage |
| 54 | canonicals | passed; existing SEO/static regression and 51-page build |
| 55 | SEO interface works | passed; `node qa/test/dispatcher-seo.test.mjs` synthetic delta reader |
| 56 | public-only | passed; private pending and public projection tests |
| 57 | readonly enforced | passed; reader rejects mutating adapter |
| 58 | update+removal | passed locally; publish/unpublish emits text-free tombstone |
| 59 | incremental | passed locally; stable timestamp/id cursor and helpful count fields |
| 60 | zero PII | passed for public projection and delta unit; HTML/cache/log integration scan remains later |
| 61 | existing tests | passed; `TMPDIR="$PWD/.codex-tmp" node --test test/*.test.mjs` → 107/107 |
| 62 | articles | passed; static build → 51 canonical pages and article regression |
| 63 | contact forms | passed; existing full regression |
| 64 | nav | passed; existing full regression |
| 65 | mobile | passed; current isolated Playwright browser acceptance at 390x844 |
| 66 | desktop | passed; current isolated Playwright browser acceptance at 1440x1000 |
| 67 | migration | passed; synthetic forward migration/open and focused migration tests |
| 68 | restore drill | passed; synthetic SQLite backup/copy/reopen preserved one public row and no email projection |
| 69 | build | passed; `node scripts/build-pages.mjs <project-temp>` → 53 files / 51 HTML pages |
| 70 | performance comparison | partial; large-list HTML measured, static baseline comparison not run |

Owner-device, production, remote D1, delivery, and real email checks remain gated even if local tests pass. Tests must use fake transports and synthetic fixtures only.

Dashboard evidence: `node --check qa/dashboard/server.mjs`; `node --check qa/dashboard/public/app.js`; focused dashboard tests passed. A real ephemeral loopback bind and real origin/Worker HTTP harness also passed; owner-device, remote D1, mail, and production checks remain not run.

Latest adapter evidence: `TMPDIR="$PWD/.codex-tmp" node --test qa/test/article-qa.test.mjs qa/test/dispatcher-seo.test.mjs qa/test/dashboard.test.mjs` → 3 files passed; direct file counts 13 + 3 + 2 = 18 tests passed. This includes a strict asynchronous D1 binding lifecycle and a fake-fetch Cloudflare REST single-query/batch contract. No live Cloudflare request was made.

Latest local evidence: `node qa/test/article-qa.test.mjs` → 11/11 passed, including Worker composition, default-off passthrough, privacy, stable HTML IDs, helpful endpoint IDs, and ETag 304; `node scripts/build-pages.mjs .codex-tmp/build` → 51 canonical pages; `node --test test/articles.test.mjs test/prerender.test.mjs test/seo-static.test.mjs qa/test/article-qa.test.mjs` → 4 files passed. Real Cloudflare/D1, browser/device, mail, deployment, and production checks remain not run.

Latest local integration evidence: `node --test qa/test/article-qa.test.mjs qa/test/dashboard.test.mjs qa/test/dispatcher-seo.test.mjs` → 18/18 passed, with three dispatcher reruns passing; the claim-order fix makes equal-timestamp Ariel/Katya delivery deterministic. Temporary loopback origin + Worker HTTP harness passed submit `201`, private queue boundary, publish/anchor composition, email redaction, and disabled fallback. Synthetic migration/backup/restore, 1,000-item no-JS HTML, SEO cursor/removal, and fake-transport queue checks passed. Browser acceptance is recorded below; owner-device and production gates remain unrun.

Latest browser attempt: `PLAYWRIGHT_BROWSERS_PATH="$PWD/.codex-tmp/browser/browsers" node qa/test/browser-acceptance.mjs` was not runnable because the expected project-local Playwright package and browser cache are absent. No browser result is claimed; mobile, desktop, keyboard, console, and network browser gates remain unverified.

Final timestamp remediation evidence: `TMPDIR="$PWD/.codex-tmp" node --test qa/test/article-qa.test.mjs qa/test/dispatcher-seo.test.mjs qa/test/dashboard.test.mjs qa/test/config.test.mjs` → 25/25; targeted `node --check` commands passed; `node scripts/build-pages.mjs .codex-tmp/final-build-20261230` → 51 canonical HTML pages / 53 files. Existing regression rerun with project-local TMPDIR → 11/12: 11 passed and `test/gas.test.mjs` failed only because `git show HEAD:gas/Code.gs` is denied by the fixed bridge profile; no Article Q&A test failed. No restart, migration, remote call, mail, deployment, or production action occurred.

Current browser rerun (AQA-16): `npm install --prefix .codex-tmp/browser --no-save --no-package-lock playwright`; `PLAYWRIGHT_BROWSERS_PATH="$PWD/.codex-tmp/browser/browsers" .codex-tmp/browser/node_modules/.bin/playwright install chromium --only-shell`; `mkdir -p .codex-tmp/browser/static-acceptance && node scripts/build-pages.mjs .codex-tmp/browser/static-acceptance`; `AQA_PLAYWRIGHT_PACKAGE="$PWD/.codex-tmp/browser/node_modules/playwright/index.mjs" PLAYWRIGHT_BROWSERS_PATH="$PWD/.codex-tmp/browser/browsers" node qa/test/browser-acceptance.mjs` → `ok:true`, public/dashboard flows passed, network `loopback-only`, `consoleErrors:0`. The first build attempt correctly failed only because the target directory did not exist; rerun passed. Historical pass: AQA-13 commit `93f2a8c` also returned `ok:true`; this is a distinct current pass. Temporary `.codex-tmp/browser/` package/cache/build output is disposable and must be reprovisioned with the commands above.
