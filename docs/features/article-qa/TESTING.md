# Article Q&A testing and acceptance matrix

Status: local AQA-03/04/09 evidence recorded; remote, owner-device, UI, mail, SEO, and production gates remain not run. `implemented` and `passed` are used only where the command below produced evidence.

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
| 9 | direct link | not run; frontend anchor/UI remains later |
| 10 | helpful | passed; same focused suite |
| 11 | repeat vote | passed; same focused suite |
| 12 | empty state | not run; invitation/count |
| 13 | volume/perf | not run; measured static comparison |
| 14 | server local | not run; loopback bind |
| 15 | owner's tunnel | not run; owner-device SSH -L gate |
| 16 | not public | not run; listener/route audit |
| 17 | socket loopback | not run; explicit bind assertion |
| 18 | admin API absent from public site | not run; route inventory |
| 19 | unauthorized | not run; authz matrix |
| 20 | draft save | not run; persistence |
| 21 | draft invisible | not run; public projection check |
| 22 | publish | not run; atomic publish |
| 23 | edit | not run; stable ID/anchor |
| 24 | unpublish | not run; cache purge |
| 25 | reject | not run; no public output |
| 26 | spam | not run; no notifications/public output |
| 27 | search/filters | not run; dashboard query tests |
| 28 | stats | not run; totals/week/month/top/helpful |
| 29 | restart persistence | not run; local process restart |
| 30 | owner notification | passed; `node qa/test/dispatcher-seo.test.mjs` fake Ariel transport |
| 31 | Katya notification | passed; same focused suite fake Katya transport |
| 32 | Katya no admin | passed; same focused suite excludes visitor email/private link from Katya payload |
| 33 | owner access | not run; local auth/session |
| 34 | partial failure | not run; recipient failure isolation beyond focused send path |
| 35 | visitor after publish | passed; focused suite requires verifier and matching public anchor/answer before fake visitor send |
| 36 | deep link | not run; copied anchor |
| 37 | no repeat edit | not run; publish/edit idempotency |
| 38 | retry dedup | passed; stable notification/provider idempotency keys in focused suite |
| 39 | durable on failure | passed locally; leased state and failed ambiguous job persist in synthetic SQLite |
| 40 | dashboard retry | not run; manual retry audit |
| 41 | no exposed emails | not run; HTML/API/cache/log scan |
| 42 | browser XSS | not run; escaped question/answer/link tests |
| 43 | mail injection | not run; subject/header sanitization |
| 44 | spam controls | passed locally; honeypot, trusted-platform rate key, and salted digest tests; edge challenge remains gated |
| 45 | admin authz | not run; every mutation checked |
| 46 | private API isolation | not run; no public admin surface |
| 47 | purge cache | not run; update/remove invalidation |
| 48 | safe logs | not run; redaction assertions |
| 49 | no leaked secrets | not run; artifact/log scan |
| 50 | crawlable HTML | not run; no-JS render |
| 51 | headings | not run; semantic HE structure |
| 52 | stable links | not run; reorder/edit/many items |
| 53 | structured data | not run; current Article data preserved, no QAPage/FAQPage |
| 54 | canonicals | not run; canonical/hreflang unchanged |
| 55 | SEO interface works | passed; `node qa/test/dispatcher-seo.test.mjs` synthetic delta reader |
| 56 | public-only | passed; private pending and public projection tests |
| 57 | readonly enforced | passed; reader rejects mutating adapter |
| 58 | update+removal | passed locally; publish/unpublish emits text-free tombstone |
| 59 | incremental | passed locally; stable timestamp/id cursor and helpful count fields |
| 60 | zero PII | passed for public projection and delta unit; HTML/cache/log integration scan remains later |
| 61 | existing tests | not rerun; prior baseline 11/12 passed, gas test blocked by bridge-denied `git show` |
| 62 | articles | not run; all current articles/routes |
| 63 | contact forms | not run; existing registration unaffected |
| 64 | nav | not run; desktop/mobile links/CTAs |
| 65 | mobile | not run; owner-device gate |
| 66 | desktop | not run; owner-device gate |
| 67 | migration | passed forward SQLite migration; rollback/restore remain gated |
| 68 | restore drill | not run; isolated backup restore |
| 69 | build | not run; build output and sitemap |
| 70 | performance comparison | not run; measured against static baseline |

Owner-device, production, remote D1, delivery, and real email checks remain gated even if local tests pass. Tests must use fake transports and synthetic fixtures only.

Dashboard evidence: `node --check qa/dashboard/server.mjs`; `node --check qa/dashboard/public/app.js`; `TMPDIR="$PWD/.codex-tmp" node --test qa/test/article-qa.test.mjs qa/test/dashboard.test.mjs` → 2 files / 11 tests passed. Auth tests are in-process because this profile denies loopback socket operations (`EPERM`); live bind, SSH, restart, owner-device, remote D1, mail, and production checks remain not run.

Latest adapter evidence: `TMPDIR="$PWD/.codex-tmp" node --test qa/test/article-qa.test.mjs qa/test/dispatcher-seo.test.mjs qa/test/dashboard.test.mjs` → 3 files passed; direct file counts 13 + 3 + 2 = 18 tests passed. This includes a strict asynchronous D1 binding lifecycle and a fake-fetch Cloudflare REST single-query/batch contract. No live Cloudflare request was made.

Latest local evidence: `node qa/test/article-qa.test.mjs` → 11/11 passed, including Worker composition, default-off passthrough, privacy, stable HTML IDs, helpful endpoint IDs, and ETag 304; `node scripts/build-pages.mjs .codex-tmp/build` → 51 canonical pages; `node --test test/articles.test.mjs test/prerender.test.mjs test/seo-static.test.mjs qa/test/article-qa.test.mjs` → 4 files passed. Real Cloudflare/D1, browser/device, mail, deployment, and production checks remain not run.
