# Article Q&A deployment and rollback

Status: design only; no deployment, production write, or public enablement is authorized by this document.

## Local dashboard implementation

From the project worktree, run `node scripts/install-article-qa-local.mjs` once on the owner device. The script creates `.local/article-qa.env` with a server-generated owner secret and mode `0600`; keep it on that device and never commit or transmit it. Start locally with `set -a; . .local/article-qa.env; set +a; node qa/dashboard/server.mjs`. The process binds exactly to `127.0.0.1:8787` (or the configured local port), serves only the private dashboard, and requires the owner secret, Host, Origin, session, and CSRF checks.

The supplied `qa/dashboard/article-qa-dashboard.service` is a systemd template for an owner-controlled installation. Substitute the owner’s absolute project path in `WorkingDirectory`, `EnvironmentFile`, and `ReadWritePaths` before installing; no service is installed by this task. Access remains `http://127.0.0.1:8787` through the approved SSH local forward described in `ADMIN_ACCESS.md`.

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
