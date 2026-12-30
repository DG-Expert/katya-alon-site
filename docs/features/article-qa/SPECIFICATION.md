# Article Q&A specification

Status: design only. This is the product contract for AQA-01/02; nothing below is implemented or verified.

## Goal and boundaries

Give readers a useful, trustworthy way to ask Katya about the article they just read, publish only moderated answers, create crawlable long-tail content, and create a respectful return path. Never promise rankings. No accounts, threads, reactions beyond an anonymous helpful control, AI features, incoming-mail parsing, WhatsApp integration, marketing signup, tracking, or SEO-agency changes. Existing CTAs and navigation remain unchanged.

## Public article experience

At the end of every relevant article, after existing content and before existing related links/CTAs as approved by the UI implementation, render the Hebrew RTL section:

- Heading: `יש לכם שאלה לקטיה?`
- Intro: `קראתם את המאמר ונשארתם עם שאלה? כתבו לי ואשמח לענות לכם באופן אישי.`
- Required fields: first name, private email (answer notification only; never displayed), question, and an unchecked consent checkbox explicitly allowing publication of first name + question after moderation.
- Warning: do not submit personal or business secrets.
- Client and server validation/limits, safe errors, keyboard labels, contrast, bidi-safe long text, loading, success, error, empty, retry, and duplicate-click protection are required.
- Success text exactly: `תודה! השאלה שלכם התקבלה בהצלחה. לאחר שקטיה תענה עליה והיא תפורסם באתר, תקבלו עדכון ישירות למייל.`

The section `שאלות ותשובות מהקהילה` shows a count and an invitation when empty. Only approved, answered pairs appear in crawlable semantic HTML without JavaScript: first name, question date, answer date, and a distinct Katya name/role/photo when an approved asset exists. Every item has a stable `#question-<id>` anchor and copy/direct-link action. IDs never change on reorder or edit. Large collections use deterministic pagination or bounded server-side rendering without sort/index URLs.

The anonymous `התשובה עזרה לי` control increments a count with private anti-repeat state. It must not fingerprint users, store IPs as identity, or expose visitor identity. A repeat vote is idempotent and receives an accessible status.

## Domain contract

Stable IDs are server-generated opaque UUID/ULID values. Core records: `article`, `question`, `answer`, `moderation_event`, `notification`, `helpful_vote`, `outbox_attempt`, and `deletion_tombstone`. Store article ID plus submitted locale; isolate queries by article ID and locale policy. Keep private email separate from public projection. Store consent version/time, received/updated/published/deleted timestamps, validation/moderation status, and source metadata needed for abuse control without fingerprinting.

Allowed states: `pending`, `draft`, `answered`, `published`, `unpublished`, `rejected`, `spam`, `erasure_pending`, `erased`. A draft is never in the public projection. Redaction preserves meaning and is audited without PII in audit text. Erasure removes private data and public text where policy requires; a tombstone prevents stale cache/republication without retaining removed text.

## Submission and publication

Validate article registry membership, field sizes, email syntax, consent, content safety, CSRF/origin, request shape, rate limit, honeypot/challenge policy if approved, and idempotency key. In one transaction, a valid nonspam submission creates the question and two independent notification outbox rows (Ariel and Katya). A visitor response never implies publication or delivery.

Notifications use separate environment-scoped transports. Hebrew subject: `שאלה חדשה באתר קטיה אלון | [article]`. Both recipients get first name, short ID, original article link/title, safe question, and received time. Only Ariel receives a private local deep link; Katya receives no admin details or visitor email. Visitor mail is sent only after first publication is verified publicly readable and contains: `קטיה ענתה לשאלה שלך באתר`, greeting by first name, thanks, article title, direct answer link, and signature. Retry is per recipient, durable, idempotent, and visible in the dashboard. Ambiguous delivery is never blindly duplicated.

## Dashboard contract

Loopback-only, Hebrew RTL, responsive for Windows/Android browsers. Strong Ariel-only authentication/session, authorization on every action, CSRF and Host checks, secure cookies, timeout/restart recovery, sanitized logs. Overview includes new/waiting/drafts/published/unpublished/rejected/spam, totals, this week/month, top articles/helpful, unanswered, and failures. Search, date/article/status filters, received/activity sorting, and quick navigation are required.

Detail shows ID/time/name/private email/status/title/source link/question. Katya sends the answer offline. Ariel can redact, draft with loss protection, use paragraphs/lists/emphasis/internal links, preview exact public formatting, approve/publish explicitly, edit, unpublish, reject/spam, confirm erase, copy link, and retry failed notifications. Publish is atomic and never exposes drafts or creates partial live state. Audit events exclude PII.

## Rendering and safety

Use semantic `section`, headings, `ol`/`dl`/`article` as appropriate, escaped text, a restricted answer renderer (paragraphs, lists, emphasis, approved same-site links only), no raw HTML, no scripts, no unsafe URLs, and no metadata/cache/analytics leakage. HE is RTL; preserve site typography/colors, mobile/desktop layout, navigation, CTAs, focus order, labels, announcements, and contrast. EN/RU rollout requires approved localized copy and direction rules.

## Operational requirements

Single source of truth is the Q&A repository contract, independent of dashboard presentation. Use parameterized SQL, least privilege, additive migrations, indexes for article/status/date/published/helpful, backup/restore/rollback, cache purge on publish/update/removal, and a kill switch that falls back to existing static articles. Do not include admin code/docs/data/secrets in public artifacts.

The implementation must include fake transport tests and a documented path to production: local SQLite → isolated integration D1 → owner-reviewed remote configuration → controlled enablement. All remote, owner-device, production, cost, and delivery checks are gated and must be reported as such.
