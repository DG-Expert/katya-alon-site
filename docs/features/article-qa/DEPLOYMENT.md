# Article Q&A deployment and rollback

Status: stage-6 opt-in release wiring verified 2026-12-31. The isolated Worker remains deployed with `AQA_ENABLED=false`, `workers_dev=false`, and no routes. Public enablement, mail, SEO jobs, and production Release remain owner-gated.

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

The production site is GitHub Pages, not Cloudflare Pages. `qa/worker.js` uses ordinary `fetch(request)` for the existing DNS/origin path, preserving the public URL and Host. It handles only article, sitemap, and `/api/article-qa/*` paths; unknown paths continue to the static origin. `AQA_ENABLED` is an independent production environment variable and defaults to `false`. Only `AQA_ENABLED=true` generates five Workers Routes with `zone_name = "katya-alon.com"`: the three localized article patterns, `/sitemap.xml`, and `/api/article-qa/*`. No custom domain is declared and the existing static origin is preserved.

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

The isolated D1 currently has both additive migrations and exactly 30 enabled registry rows: 10 each for `he`, `en`, and `ru`; all question/projection/notification tables are empty. The release workflow is tri-state: an unset `AQA_ENABLED` skips the QA job, `true` applies migrations/sync and deploys the enabled five-route config, and explicit `false` deploys `AQA_ENABLED=false`, `workers_dev=false`, and `routes = []` to remove only this Worker's routes while preserving D1 and Worker secrets. Ordinary releases remain valid when the variable is absent. Worker deploys do not replace runtime secrets.

Required GitHub production-environment configuration is exact: variable `AQA_ENABLED` (set to `true` only when ready), secrets `AQA_CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and `AQA_D1_DATABASE_ID`. The dedicated token is used only by the Article Q&A job; the registration job continues to use `CLOUDFLARE_API_TOKEN` unchanged. Runtime Worker secrets `AQA_TOKEN_SECRET` and `AQA_RATE_LIMIT_SALT` were provisioned on the isolated Worker because they were missing; values are not stored in GitHub or this repository. No secret values belong in logs, argv, commits, or pull requests.

Owner-only GitHub setup command (run locally with a dedicated token file; this worktree does not upload it):

```sh
gh secret set AQA_CLOUDFLARE_API_TOKEN --repo DG-Expert/katya-alon-site --env production < /secure/path/qa-cloudflare-token.txt
```

Then set the production environment variable `AQA_ENABLED=true`. Merge #42 first and run the existing manual Release; no Release was run during this work.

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

Set the production variable explicitly to `AQA_ENABLED=false` and rerun the manual Release. This deploys the QA Worker with `AQA_ENABLED=false`, `workers_dev=false`, and `routes = []`; it skips migrations and registry sync, preserves the D1 and runtime secrets, removes only QA Worker routes, and falls back to the unchanged static origin. Leaving the variable unset only skips the QA job and does not remove routes, so it is not the rollback action after an enabled deployment. Preserve the D1 for investigation. Never delete the existing article source, alter registration infrastructure, or use destructive commands as a rollback shortcut.
