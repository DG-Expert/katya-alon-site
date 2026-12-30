# Private dashboard access and operations

The dashboard is owner-only and local. It must bind exactly to `127.0.0.1`, never `0.0.0.0`, a tailnet address, Funnel, a public port, or a site `/admin` route. Ariel accesses it by an existing approved Tailscale path and an SSH local forward; the actual host/user/port are supplied by the owner at install time and never stored with credentials here.

Exact operation, with owner-approved values substituted only on the device:

```powershell
# Windows PowerShell; keep this window open.
ssh.exe -N -L 18787:127.0.0.1:18787 <approved-user>@<approved-tailscale-host>
# Then browse only to http://127.0.0.1:18787 and verify the local bind:
Get-NetTCPConnection -LocalPort 18787 -State Listen
```

```sh
# Android Termux/OpenSSH; keep this session open.
ssh -N -L 18787:127.0.0.1:18787 <approved-user>@<approved-tailscale-host>
# In another Termux session, verify the local forward:
ss -ltn 'sport = :18787'
```

The service side must independently show `127.0.0.1:18787`, and the browser must not use a tailnet/public URL. These are procedures, not evidence that the tunnel or owner devices have been tested; that remains AQA-14/AQA-15.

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
