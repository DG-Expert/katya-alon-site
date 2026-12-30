# Article Q&A security and privacy

## Trust boundaries

Public browser input is hostile. The article-edge Worker is public but exposes only allowlisted article, submit, and helpful behavior. D1 is private to service credentials. The dashboard is loopback-only and its browser is untrusted. Notification providers are separate outbound boundaries. Existing registration Worker/GAS/Sheet credentials and data are outside this feature and must never be read or reused.

## Required controls

- Validate size, Unicode/name policy, email, article registry, locale, consent, idempotency, origin/CSRF, content type, and rate limits on the server; browser validation is convenience only.
- Escape all public text. Render answers from a tiny allowlist of paragraphs, lists, emphasis, and safe same-site links. Reject `javascript:`, `data:`, event attributes, raw HTML, hidden bidi control abuse where policy requires, and mail header characters in subject components.
- Use parameterized SQL, migration checks, foreign keys, least-privilege credentials, separate public/private projections, and no raw SQL or credentials in the browser.
- Use secure, HttpOnly, SameSite cookies; short dashboard sessions; Host/origin checks; CSRF tokens; explicit Ariel-only authorization; re-auth/confirmation for erase and publish; idempotent mutations and optimistic version checks for drafts.
- Apply edge/server rate limits and spam controls without retaining fingerprints. Do not log raw IP, email, question, answer, token, cookie, credentials, or visitor data. Logs contain event class, short internal ID, timestamp, and redacted error code only.
- Keep private email out of HTML, JSON, structured data, sitemap, cache keys, analytics, browser storage, notification payloads to Katya, and exports. No PII in audit text or SEO deltas.
- On erasure, purge public/cache projections and write only the minimum tombstone needed to prevent stale reappearance. Retention duration and lawful basis require owner approval.
- Use fake notification transports in tests. Never send real mail or call production services from local tests.

Threat tests must cover XSS, SQL injection, CSRF, authorization bypass, mail injection, spam/replay, cache poisoning, stale draft leakage, secret leakage, and ambiguous outbox delivery. A security review is required before any public enablement.

## Final local verification boundary

The private service was checked without revealing config values: active/enabled user unit, exact loopback listener, protected login `401`, mail disabled, D1 unset, and distinct populated recipient keys. No secret, visitor data, real mail, provider call, remote D1 request, public route, or SEO agency operation was used. Browser automation and owner-device SSH remain unverified gates.
