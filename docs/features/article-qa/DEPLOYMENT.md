# Article Q&A deployment and rollback

Status: design only; no deployment, production write, or public enablement is authorized by this document.

## Local dashboard implementation

From this worktree, run `AQA_ARIEL_TO=... AQA_KATYA_TO=... node scripts/install-article-qa-local.mjs` once on the owner device. The script creates `~/.local/share/katya-article-qa/article-qa.env` with a server-generated owner secret and mode `0600`, plus the user unit under `~/.config/systemd/user`; keep the config on that device and never commit or transmit it. The default installed port is `18787` because `8787` is occupied on this host. Mail is explicitly disabled and no D1 variables are installed. Start locally with `set -a; . ~/.local/share/katya-article-qa/article-qa.env; set +a; node qa/dashboard/server.mjs`. The process binds exactly to `127.0.0.1:18787`, serves only the private dashboard, and requires the owner secret, Host, Origin, session, and CSRF checks.

The supplied `qa/dashboard/article-qa-dashboard.service` is the same owner-controlled unit emitted by the installer for this worktree. Reload and enable it with `systemctl --user daemon-reload && systemctl --user enable --now article-qa-dashboard.service`; access remains `http://127.0.0.1:18787` through the approved SSH local forward described in `ADMIN_ACCESS.md`.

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

The owner may retrieve the secret locally without displaying it in chat: `sed -n 's/^AQA_OWNER_SECRET=//p' "$CFG"` and use the value directly in the local login flow. Never put the result in shell history, logs, screenshots, or support messages. The service config has `AQA_MAIL_ENABLED=false`; the approved recipient variables are present only in the private config and are inert while mail is disabled. No D1 variables are installed.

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
