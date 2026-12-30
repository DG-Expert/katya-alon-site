# Article Q&A decisions

## Final QA decisions — 2026-12-30

- Keep the dashboard private on `127.0.0.1:18787`; leave `8787`, public routes, delivery, D1, provider, and SEO jobs untouched.
- Treat browser/device, remote D1, real mail/provider, deployment, production, and orchestrator acceptance as unverified gates. Local synthetic passes do not authorize activation.
- Keep recipient values only in the owner-only config; docs may record presence/distinctness as booleans but never values. Owner retrieval is local and non-displaying as documented in `ADMIN_ACCESS.md` and `DELIVERY_HE.md`.

## Chosen direction

Use the least-complex additive architecture that preserves the current static article build:

1. A separate Cloudflare Worker owns only article-route Q&A composition, public submission/vote actions, and the sitemap response. It fetches the existing Pages HTML and injects approved Q&A server-side; the existing build/source remains authoritative for article text, navigation, canonical/hreflang, and Article structured data.
2. A dedicated D1 database stores the Q&A domain, outbox state, audit events, and article registry. It is not the registration Sheet, not the existing Worker/GAS backend, and not a public SQL/API surface.
3. A local SQLite adapter implements the same repository contract for tests and private development. It is disposable and never a production data source.
4. The owner dashboard is a private local process bound to `127.0.0.1` only. It reaches remote D1 through a narrowly scoped server-side provider/API token; the browser never receives the token. SSH `-L` over the existing Tailscale path is the only owner access path. No public `/admin`, protected public admin API, Funnel, tailnet bind, or external listener.

## Alternatives and trade-offs

| Option | Decision | Reason |
|---|---|---|
| Keep Q&A in `articles.yaml` | Reject for this feature | Moderation, private email, outbox retries, votes, and many items do not fit static editorial source. |
| Add Q&A to the existing registration Worker/GAS/Sheet | Reject | Wrong data boundary, higher PII exposure, couples unrelated availability and permissions. |
| Separate Worker + D1 | Choose | Smallest remote runtime with atomic transactions, indexes, and edge proximity; cost/limits remain owner-gated. |
| External SaaS/database | Reject for now | New account, paid-service, privacy, lock-in, and public API exposure; not approved. |
| Dashboard public route | Reject | Conflicts with explicit private-dashboard and no-admin-API constraints. |
| Static build only | Partial fallback | Can disable runtime Q&A, but cannot meet moderation/outbox/volume requirements. |

## Decisions still required before implementation

- Approve Cloudflare Worker/D1 plan, quotas, retention cost, backup/export method, and scoped token permissions; no costs or limits are assumed here.
- Choose the lawful basis, retention period, deletion workflow, and privacy-policy wording for first name, private email, question, answer, moderation/audit data, and notification delivery.
- Approve whether Q&A is initially Hebrew-only or is shown per submitted article locale on HE/EN/RU routes. Required Hebrew copy is fixed in `SPECIFICATION.md`; EN/RU copy needs owner-approved translations before rollout.
- Confirm Katya’s public display name, role, and approved photo asset. No role or image is invented by this design.
- Select separate notification providers/envs for Ariel and Katya, their sender/reply policy, quotas, and delivery-region/privacy review. Tests use fake transports only.
- Confirm exact owner identity/auth method for the local dashboard and the approved SSH host/tunnel instructions. Do not put real credentials in docs.
- Confirm article registry source/version and how a newly built article is registered before accepting questions.
- Confirm whether remote D1 access is allowed through the provider’s scoped API or requires an owner-approved private alternative. If unavailable, keep local dashboard in local-adapter mode and do not invent a proxy.
- Approve a rollback/disable switch that leaves existing articles and current registration untouched.
