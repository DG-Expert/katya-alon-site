# Article Q&A deployment and rollback

Status: design only; no deployment, production write, or public enablement is authorized by this document.

## Environments

Local uses SQLite, fake transports, synthetic articles, and loopback dashboard. Integration uses an isolated D1 database and non-public Worker route if approved. Production requires owner approval for Cloudflare plan/cost, database, scoped credentials, notification providers, retention/privacy wording, cache behavior, and release gate. Existing Pages, registration Worker/GAS, SEO agency, and public content remain unchanged unless a separately approved integration explicitly touches the article route.

## Safe rollout

1. Run schema/unit/security tests and the existing site suite.
2. Create additive D1 migrations and verified backup/restore artifact.
3. Register article IDs from the build; verify canonical URL and locale mapping.
4. Deploy Worker/D1 disabled for public writes/composition, or to an isolated integration route.
5. Run synthetic end-to-end tests with fake mail and inspect public/private projections.
6. Enable read composition for one owner-approved article/locale if the kill switch and fallback are proven; then enable submission only after moderation and outbox review.
7. Monitor sanitized errors, latency, cache, outbox failures, and database limits. No ranking or delivery guarantee is implied.

## Rollback/disable

Flip the feature kill switch to serve the unchanged static article, disable public submit/vote, stop outbox workers, and preserve the database for investigation. Purge only affected article/cache keys after publish/unpublish/erase. Roll back Worker code and migrations through a reviewed, reversible release; restore D1 only into an isolated database first. Never delete the existing article source, alter registration infrastructure, or use destructive commands as a rollback shortcut.
