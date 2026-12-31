# Article Q&A architecture

## System shape

```text
Reader -> article-edge Worker -> Pages static article HTML
                         |-> D1 public projection (approved Q&A only)
Reader -> Worker public submit/vote actions -> D1 transaction/outbox

Ariel -> SSH -L over existing Tailscale -> 127.0.0.1 dashboard
                                      -> local SQLite (dev/test) OR
                                      -> scoped server-side D1 provider (owner-approved)
Workers/outbox -> separate fake/real notification transports (env-scoped)
```

The Worker handles only article routes, sitemap, public submission, and public helpful actions. It has no admin route and does not expose D1, private email, drafts, moderation state, or audit data. The dashboard is a separate private process. It is never a dependency of public article rendering or the existing registration flow.

## Article composition

`content/articles.yaml` and `scripts/build-pages.mjs` stay the source of article content. The Worker fetches the canonical Pages response, verifies the expected article registry identity, and adds a server-rendered Q&A section from the approved projection. If D1 or composition fails, serve the existing article without Q&A and emit a sanitized operational signal; do not expose an error page or private data. Publish/update/removal invalidates the exact article cache and relevant sitemap cache. No sort/filter query is indexable.

The registry records stable article ID, localized title, canonical URL, category, build/version, and enabled status. A release check rejects questions for an unregistered or mismatched route. Registry sync is a build artifact/integration step, never a public edit endpoint.

## Data and transactions

Use additive, versioned migrations. Public projection tables contain only approved first name, redacted question, safe answer, dates, stable ID, article/locale, helpful count, and publish state. Private tables contain email and moderation/notification data with separate access paths. Foreign keys and indexes enforce article isolation and idempotency. Submission transaction creates the question and two notification jobs or rejects the entire write; a worker claims each job with lease/idempotency state. Publication transaction writes the answer/state and creates a visitor notification only after a public-read verification marker can be established.

Votes use a server-issued opaque anonymous token stored in a SameSite, Secure, HttpOnly cookie or equivalent privacy-preserving client state. Persist only a keyed digest tied to question ID and a short policy window; never use a browser fingerprint or raw IP as identity. Edge rate limits may use transient request metadata and must not be retained as visitor profiles.

## Dashboard data path

Browser → loopback dashboard only. The dashboard server owns session/auth/CSRF checks and calls a narrow adapter. The local adapter speaks SQLite for development and fake tests. The remote adapter, if owner-approved, calls only the provider’s D1 operations with a least-privilege token held in the process environment; it is not a proxy exposed to the public site. Query allowlists, parameter binding, response redaction, timeouts, and no raw SQL from browser are mandatory. If this provider path is not approved, remote management is unavailable rather than replaced by a new public API.

## Failure and disable behavior

Public read failure: serve unchanged article HTML and a zero/empty Q&A state only if safe. Submit/vote failure: fail closed with a retryable user message and idempotency replay handling. Outbox failure: retain durable status, independent attempts, backoff, and dashboard retry; never put private email in logs. Kill switch disables public writes and composition while static articles remain available. Restore uses a validated backup into an isolated database, then an owner-approved cutover; no destructive in-place restore is assumed.

## Performance and scale

Bound public Q&A per response with deterministic newest/relevance policy, preserve deep anchors through pagination, and keep the first article HTML useful without JS. Index `(article_id, locale, state, published_at)`, `(status, received_at)`, and notification state. Measure response size, TTFB, D1 latency, composition errors, cache hit rate, and static baseline comparison. No target is claimed until measured against the existing site.

## Answer votes (up/down)

- `POST /api/article-qa/<article>/vote/<answer>` `{token, vote: up|down|none}` sets (does not toggle) one browser's vote; a missing `vote` means `up` (older cached pages).
- `POST /api/article-qa/<article>/votes?locale=` `{token}` returns current counts and that browser's selections.
- Both require an allowed `Origin`; voting is limited to 30 requests per minute per salted network digest.
- Stored per answer: an HMAC of a random browser token and `1`/`-1`. No personal data. Counts are derived from these rows; `public_questions.helpful_count` mirrors up votes for the dashboard.
- Limits: clearing browser storage or using another browser creates a new voter. Unpublishing an answer deletes its votes.
- Migration `003_answer_votes.sql` is additive and is applied by the Release workflow before the Worker deploy.
