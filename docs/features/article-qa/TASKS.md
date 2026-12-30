# Article Q&A task plan

Status values are evidence-based. All tasks below are **not implemented** unless explicitly marked otherwise.

| ID | Scope / dependencies | Acceptance and tests | Status | Actual / job | Next |
|---|---|---|---|---|---|
| AQA-00 | Discovery; none | Base, instructions, current routes, clean state recorded | documented | `c993309`; job pending | rerun baseline |
| AQA-01 | Architecture; AQA-00 | Alternatives, boundaries, failure/disable path accepted | documented | `ARCHITECTURE.md`, `DECISIONS.md`; job pending | owner review |
| AQA-02 | Docs tracking; AQA-00/01 | Full spec and durable checkpoints | documented | this doc set; job pending | owner review |
| AQA-03 | DB; AQA-01/02 | Additive migrations, constraints, indexes, SQLite parity, purge/restore tests | in progress | `qa/migrations/001_article_qa.sql`, `qa/src/db.js`; local migration/lifecycle tests pass | finish D1 parity and later restore drill |
| AQA-04 | Backend; AQA-03 | Submission, moderation, public projection, idempotency, limits | in progress | `qa/src/domain.js`, `qa/worker.js`; local submit/publish/vote/isolation tests pass | frontend/dashboard/mail/SEO consumers are later units |
| AQA-05 | Private infra; AQA-03/04 | loopback dashboard process, remote adapter gate, no public listener | in progress | dashboard server, local SQLite path, installer and service template; live bind not run (`EPERM`) | owner-device install gate |
| AQA-06 | Admin; AQA-05 | auth/session/CSRF/authz, workflows, safe preview/audit | in progress | RTL queue/detail/editor, safe renderer, draft/publish/moderation, in-process auth tests | add mail retry UI/transport later |
| AQA-07 | Public UI; AQA-04 | HE RTL article form/Q&A, semantic crawlable output, responsive/a11y states | not started | no HTML/CSS/JS changed | preserve build/CTAs |
| AQA-08 | Mail; AQA-04/06 | fake transports, separate recipients, durable independent retry, verified visitor mail | not started | no mail calls | owner selects providers/envs |
| AQA-09 | Security; cross-cutting | XSS/CSRF/injection/spam/PII/log/cache/secret tests | in progress | validation, private/public split, salted rate limit, idempotency, no-public-admin adapter tests pass | complete cross-cutting review in later integration unit |
| AQA-10 | SEO; AQA-04/07 | sanitized read-only delta, no QAPage/FAQPage, canonical/hreflang/sitemap preservation | not started | no SEO code changed | validate against docs |
| AQA-11 | Integration; AQA-03..10 | static build + Worker composition + adapters, no registration coupling | not started | no integration changed | isolated integration env |
| AQA-12 | Regression; AQA-11 | existing tests/articles/forms/nav remain green | not started | not run for feature | rerun after code |
| AQA-13 | UX/a11y/perf; AQA-07/11 | keyboard/mobile/desktop/long text/contrast/perf comparison | not started | no UI changed | owner-device gate |
| AQA-14 | Private install; AQA-05/06 | reversible local install, restart persistence, logs, backup/restore drill | not started | no install performed | owner device only |
| AQA-15 | Readiness review; all | acceptance matrix, owner decisions, production gates, rollback | not started | no review | review_required |
| AQA-16 | Delivery; AQA-15 | docs updated with real evidence; no deploy/merge by this task | not started | no delivery | orchestrator acceptance |

Cross-cutting rule: update `PROGRESS.md`, `HANDOFF.md`, and `TESTING.md` after each stage/checkpoint. Never mark an acceptance item passed without command/device evidence.
