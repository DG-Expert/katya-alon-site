# Article Q&A deployment and rollback

Status: stage-6 isolated D1/Worker preparation verified 2026-12-31. The Worker is deployed with `AQA_ENABLED=false`, `workers_dev=false`, and no routes; public enablement, provider activation, mail, SEO jobs, and production release remain owner-gated.

## Local dashboard implementation

From this worktree, run `AQA_ARIEL_TO=... AQA_KATYA_TO=... node scripts/install-article-qa-local.mjs` once on the owner device. The script creates `~/.local/share/katya-article-qa/article-qa.env` with a server-generated owner secret and mode `0600`, plus the user unit under `~/.config/systemd/user`; keep the config on that device and never commit or transmit it. The default installed port is `18787` because `8787` is occupied on this host. Mail is explicitly disabled and no D1 variables are installed. Start locally with `set -a; . ~/.local/share/katya-article-qa/article-qa.env; set +a; node qa/dashboard/server.mjs`. The process binds exactly to `127.0.0.1:18787`, serves only the private dashboard, and requires the owner secret, Host, Origin, session, and CSRF checks.

The installed unit is `~/.config/systemd/user/article-qa-dashboard.service`, enabled and active, and runs this approved worktree’s `qa/dashboard/server.mjs`. Its private config is `~/.local/share/katya-article-qa/article-qa.env`; the preserved SQLite DB is `~/.local/share/katya-article-qa/article-qa.sqlite`. The listener is exactly `127.0.0.1:18787`. Stage 6 added only the dashboard-scoped D1 variables, kept `AQA_MAIL_ENABLED=false`, took a protected backup, restarted with rollback files retained, and verified real remote-adapter login/dashboard reads.

Installed host paths and operations:

```sh
UNIT="$HOME/.config/systemd/user/article-qa-dashboard.service"
CFG="$HOME/.local/share/katya-article-qa/article-qa.env"
DB="$HOME/.local/share/katya-article-qa/article-qa.sqlite"
systemctl --user status article-qa-dashboard.service --no-pager
systemctl --user restart article-qa-dashboard.service
ss -ltn 'sport = :18787'
journalctl --user -u article-qa-dashboard.service --since today --no-pager
```

The owner may retrieve the secret locally without displaying it using the `read -r -s` procedure in `ADMIN_ACCESS.md`. The service config has `AQA_MAIL_ENABLED=false`; both approved recipient variables are populated and distinct, but inert while mail is disabled. No D1 variables are installed.

For a conservative backup, stop the daemon, copy the private SQLite file to an owner-controlled protected directory, then start it again:

```sh
BACKUP_DIR="$HOME/.local/share/katya-article-qa/backups"
install -d -m 700 "$BACKUP_DIR"
systemctl --user stop article-qa-dashboard.service
cp -p "$DB" "$BACKUP_DIR/article-qa-$(date -u +%Y%m%dT%H%M%SZ).sqlite"
systemctl --user start article-qa-dashboard.service
```

To restore a reviewed backup, stop the service, copy the explicit backup path over `DB`, preserve mode `0600`, and start it; verify the empty/synthetic state and dashboard login before use. For an update, review the worktree, rerun `node scripts/install-article-qa-local.mjs` (it preserves an existing config), then run `systemctl --user daemon-reload && systemctl --user restart article-qa-dashboard.service`; the migration ledger preserves existing data. To remove the installation after an owner backup: `systemctl --user disable --now article-qa-dashboard.service; rm -f "$UNIT" "$CFG" "$DB"; rmdir "$HOME/.local/share/katya-article-qa" 2>/dev/null || true`.

## Environments

Local uses SQLite, fake transports, synthetic articles, and loopback dashboard. Integration uses an isolated D1 database and non-public Worker route if approved. Production requires owner approval for Cloudflare plan/cost, database, scoped credentials, notification providers, retention/privacy wording, cache behavior, and release gate. Existing Pages, registration Worker/GAS, SEO agency, and public content remain unchanged unless a separately approved integration explicitly touches the article route.

## Production Worker wiring (disabled by default)

The production site is GitHub Pages, not Cloudflare Pages. `qa/worker.js` uses ordinary `fetch(request)` for the existing DNS/origin path, preserving the public URL and Host. It handles only article, sitemap, and `/api/article-qa/*` paths; unknown paths continue to the static origin. `AQA_ENABLED` remains `false` in the checked-in template, and no custom-domain route is declared here.

Prepare a reviewed config only after an owner creates the dedicated D1 database:

```sh
install -d -m 700 "$HOME/.local/share/katya-article-qa"
AQA_D1_DATABASE_ID='owner-provided-id' AQA_D1_DATABASE_NAME='katya-article-qa' \
  node scripts/generate-article-qa-config.mjs --out qa/wrangler.production.toml
node scripts/generate-article-qa-config.mjs --preflight qa/wrangler.production.toml
npx wrangler d1 migrations apply DB --local --config qa/wrangler.production.toml
```

The generator refuses to overwrite an existing file and emits no API token or runtime secret. Deploy and dashboard access are separate: the deploy operator needs only scoped Cloudflare Workers/D1 deployment permissions for this Worker and its dedicated D1 database; the dashboard operator needs only the owner secret and, if later approved, a server-side D1 credential limited to that database. Neither permission grants access to the registration Worker, GAS, Sheets, mail provider, or GitHub Pages deployment. Do not put Cloudflare tokens in this repository or pass them as command-line arguments.

For the separate Cloudflare deployment and dashboard D1 credentials, use the interactive helper. It hides all four inputs, validates the account ID and dedicated D1 UUID, creates exactly these two files with mode `0600`, and refuses to overwrite either:

```sh
node scripts/setup-article-qa-credentials.mjs
```

It creates `~/.local/share/katya-article-qa/cloudflare-deploy.env` (`CLOUDFLARE_ACCOUNT_ID`, `AQA_D1_DATABASE_ID`, `CLOUDFLARE_API_TOKEN`) and `~/.local/share/katya-article-qa/dashboard-d1.env` (`AQA_D1_ACCOUNT_ID`, `AQA_D1_DATABASE_ID`, `AQA_D1_API_TOKEN`). Source only the first file in the operator’s private shell when invoking Wrangler; pass the second only as the dashboard service’s private environment file. This helper creates credentials but does not deploy, enable, attach a route, or activate mail.

The isolated D1 currently has both additive migrations and exactly 30 enabled registry rows: 10 each for `he`, `en`, and `ru`; all question/projection/notification tables are empty. The production Worker was uploaded from the generated ignored config and reported no deploy targets. The checked-in release workflow now provisions this same disabled Worker and applies migrations after the existing validation job, without changing workflow triggers or the registration Worker.

Required GitHub production-environment secrets for that disabled release job are exactly `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and `AQA_D1_DATABASE_ID`. The first two must be scoped to this Worker/D1 deployment; the third is the approved dedicated D1 UUID. Runtime secrets `AQA_TOKEN_SECRET` and `AQA_RATE_LIMIT_SALT` are separate Cloudflare Worker secrets required before enablement, not stored in GitHub or this repository. No secret values belong in logs, argv, commits, or pull requests.

If interactive input is unavailable, use `scripts/install-article-qa-local.mjs`, which generates a local random secret instead.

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
