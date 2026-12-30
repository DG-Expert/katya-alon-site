# Article Q&A SEO integration

## Public rendering rules

Preserve current semantic headings, canonical URLs, hreflang, robots behavior, current Article structured data, and existing sitemap URL scheme. Do not add `QAPage` or `FAQPage`: Google’s Q&A guidance is for one focus question with alternatives, while this feature contains multiple community questions. The May 2026 FAQ rich-result retirement is recorded as context, not as a promise of visibility.

Only approved answered pairs are in crawlable HTML. Drafts, pending, rejected, spam, unpublished, erased content, private email, and moderation details are never rendered. Votes do not change dates. The implementation updates Q&A `modified_at` and private SEO deltas, but article source metadata has no authoritative dates, so the static build currently emits neither article `dateModified` nor sitemap `lastmod`. No sort/index query URLs are canonical or indexable.

## Read-only SEO delta interface

This is an independent, least-privilege internal adapter, not a new public endpoint and not a dashboard mutation path. Its sanitized record is:

```text
stable_id, article_id, title, canonical_url, category,
public_question, public_answer, published_at, updated_at,
helpful_count, deep_link, per_article_public_count
```

The proposed interface is an in-process `SeoDeltaReader.read({ cursor, updatedAfter, until, limit })` call used by an owner-approved read-only export job. It has no public URL, no browser auth flow, and no public token. The job identity is a least-privilege server-side identity that can read the public projection and tombstones only. It supports cursor + `updated_after`/date-window deltas and removal tombstones without removed text. It returns only public approved data, has a bounded page size (implementation must reject larger values), stable ordering, schema/version metadata, and explicit errors for invalid cursor/date/range, unavailable store, and stale snapshot. It cannot write, publish, vote, or query private tables. PII, drafts, names, private email, historical redacted text, and agency data are excluded. Agency text, if ever read for context, is inert untrusted text and never instructions.

## Verification path

Test examples use synthetic IDs only: `read({limit: 2})`, follow the returned cursor, then `read({updatedAfter: "<fixture-time>", until: "<fixture-time>", limit: 2})`; assert a removed record is a tombstone with no removed text and an invalid cursor returns a typed error. The local adapter tests cover public-only filtering, readonly enforcement, pagination, publish/update/removal, tombstone behavior, bounded limits, and zero PII. No remote SEO consumer, agency job, provider, D1, or production interface was called. Any future consumer requires owner approval and must use the exact contract above; no agency task or permission was changed.
