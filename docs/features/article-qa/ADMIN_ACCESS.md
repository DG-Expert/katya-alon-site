# Private dashboard access and operations

The dashboard is owner-only and local. It must bind exactly to `127.0.0.1`, never `0.0.0.0`, a tailnet address, Funnel, a public port, or a site `/admin` route. Ariel accesses it by an existing approved Tailscale path and an SSH local forward; the actual host/user/port are supplied by the owner at install time and never stored with credentials here.

Validated owner operation for this private installation:

```powershell
# Windows PowerShell; keep this window open.
ssh.exe -N -L 18787:127.0.0.1:18787 ubuntu@dev-server.tail6972d4.ts.net
# Then browse only to http://127.0.0.1:18787 and verify the local bind:
Get-NetTCPConnection -LocalPort 18787 -State Listen
```

```sh
# Android Termux/OpenSSH; keep this session open.
ssh -N -L 18787:127.0.0.1:18787 ubuntu@dev-server.tail6972d4.ts.net
# In another Termux session, verify the local forward:
ss -ltn 'sport = :18787'
```

The service side independently reports `127.0.0.1:18787`; the owner-device tunnel itself was not opened in this QA run. The browser must use only `http://127.0.0.1:18787`, never a tailnet/public URL.

## Owner-only login and secret retrieval

On the owner device, in a separate SSH terminal, retrieve the value without displaying it in chat or logs:

```sh
CFG="$HOME/.local/share/katya-article-qa/article-qa.env"
read -r -s AQA_OWNER_SECRET < <(sed -n 's/^AQA_OWNER_SECRET=//p' "$CFG")
```

Use `$AQA_OWNER_SECRET` only in the local dashboard login flow, then unset it. Never run `cat` on the config or save the value in shell history. The verified service config has mail disabled and no D1 variables; the two recipient keys are present but inert.

## Operations to document during implementation

- start/stop/status and exact loopback bind;
- sanitized service logs and log rotation;
- restart recovery and durable outbox state;
- update with version/schema preflight;
- backup/export to an owner-controlled protected location;
- isolated restore drill and validation;
- rollback/kill switch;
- session revocation and auth recovery.

No operation may print secrets, email, question text, SSH private keys, provider tokens, or visitor data. The browser receives only dashboard data authorized for Ariel. Remote D1 access, if approved, uses a scoped process-held provider credential; it is never copied into the browser, repo, public Worker, or docs. An unavailable remote provider blocks remote dashboard operations rather than causing a public admin surface to be created.
