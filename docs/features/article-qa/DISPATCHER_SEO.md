# Dispatcher and SEO delta

This unit is additive and disabled until an owner supplies server-only values. It does not change the dashboard, registration system, SEO agency data, or public API.

## Notification dispatcher

`qa/scripts/dispatch-notifications.mjs` is the independent scheduled entrypoint. It claims a bounded batch with a five-minute lease, sends each recipient independently (concurrently after separate claims), and exits. An expired claim is retried automatically only with the `gas` provider (which keeps a send ledger); with Resend it goes to manual review. Quota and publication waits never consume a retry attempt. Existing jobs have stable keys (`<question-id>:<recipient>:<kind>`), bounded retry delays, and an explicit `failed` state. Provider-ambiguous failures are failed immediately with a 24-hour `ambiguous_until`; dashboard retry rejects those jobs rather than risking a late duplicate.

Default operation is a no-op: `AQA_DISPATCHER_ENABLED=true` and `AQA_MAIL_ENABLED=true` must both be set before transports or a database are opened. With mail enabled, a complete `AQA_D1_ACCOUNT_ID` + `AQA_D1_DATABASE_ID` + `AQA_D1_API_TOKEN` selects Cloudflare D1; a partial set fails closed and never falls back to SQLite. For local operation, set an explicit `AQA_DB_PATH`. `AQA_MAIL_PROVIDER` is required: `gas` (dedicated Apps Script MailApp project, see `MAIL_GAS_SETUP_HE.md`) or `resend` (HTTPS adapter with `Idempotency-Key`). There is no automatic fallback. No account, purchase, endpoint, or activation is included here. Server installation supplies values only through the process environment:

```text
AQA_DB_PATH=/private/path/article-qa.sqlite
AQA_DISPATCHER_ENABLED=false
AQA_MAIL_ENABLED=true
AQA_MAIL_PROVIDER=resend
AQA_MAIL_FROM=(owner-approved sender)
AQA_ARIEL_RESEND_API_KEY=(server secret, never committed)
AQA_KATYA_RESEND_API_KEY=(server secret, never committed)
AQA_VISITOR_RESEND_API_KEY=(server secret, never committed)
AQA_ARIEL_TO=(server-installed Ariel address)
AQA_KATYA_TO=(server-installed Katya address)
AQA_PUBLIC_BASE_URL=https://katya-alon.com
AQA_DISPATCH_LIMIT=10
```

Run one scheduled drain only after owner/provider approval: `node qa/scripts/dispatch-notifications.mjs`. Tests use `FakeTransport`; no test invokes Resend or sends mail. Ariel receives the private loopback deep link; Katya never receives it or the visitor email. Visitor dispatch re-fetches the canonical article and requires the matching `#question-<id>` anchor and approved answer text before sending.

## Private SEO delta

`qa/src/seo-delta.js` exposes `SeoDeltaReader` to a future private consumer only. Its constructor rejects adapters with `run`, `batch`, or `transaction`, so the supplied interface has read-only `get`/`all` operations. When reading D1, `qa/scripts/seo-delta.mjs` requires the separate `AQA_SEO_D1_ACCOUNT_ID`, `AQA_SEO_D1_DATABASE_ID`, and `AQA_SEO_D1_API_TOKEN` set; it will not use the dispatcher token. It is not imported by `qa/worker.js` or the dashboard and has no public route. `qa/scripts/seo-delta.mjs` is a production-capable generator for a private pipe/file owned by the installer; stdout contains only sanitized approved records.

Rows contain stable ID, article ID/title/URL, locale/category, redacted approved question and answer, published/updated timestamps, helpful count, per-article count, and a stable `timestamp|id` cursor. Unpublish/erase emits only an ID/article/locale/removal timestamp/reason cursor through `public_tombstones`; removed text is never returned. SQL parameters enforce cursor pagination and tie ordering. No names, email, drafts, moderation state, internal URLs, or historical text are included.

Example synthetic-only check: `node qa/test/dispatcher-seo.test.mjs` (3 tests). Example private generation command: `AQA_DB_PATH=/private/path/article-qa.sqlite node qa/scripts/seo-delta.mjs '<cursor>' 50`. The destination and credentials are intentionally installation decisions; do not put them in this repository or expose the output through the public site.

The owner-controlled service/timer templates are `qa/dashboard/article-qa-dispatcher.service` and `.timer`; the service reads only `~/.local/share/katya-article-qa/dispatcher.env` and stays a no-op until that file sets both enable flags. `qa/wrangler.toml` is a separate, kill-switched Worker packaging template with explicit D1, Pages, and optional Queue placeholders; it does not alter the existing registration Worker. Article source metadata currently has no authoritative publication/modification dates, so the static sitemap and JSON-LD intentionally emit no `lastmod`/`dateModified` values.
