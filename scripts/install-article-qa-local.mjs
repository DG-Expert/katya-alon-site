import { randomBytes } from 'node:crypto';
import { mkdir, writeFile, chmod, access, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const worktree = resolve(process.cwd());
const stateDir = join(process.env.HOME || '', '.local', 'share', 'katya-article-qa');
const unitDir = join(process.env.HOME || '', '.config', 'systemd', 'user');
const configPath = join(stateDir, 'article-qa.env');
const unitPath = join(unitDir, 'article-qa-dashboard.service');
const port = process.env.AQA_DASHBOARD_PORT || '18787';
if (!process.env.HOME || !/^[0-9]+$/.test(port) || Number(port) < 1024 || Number(port) > 65535) throw new Error('invalid_local_install_configuration');
await mkdir(stateDir, { recursive: true, mode: 0o700 });
await chmod(stateDir, 0o700);
await mkdir(unitDir, { recursive: true, mode: 0o700 });
let content;
try { await access(configPath); content = await readFile(configPath, 'utf8'); }
catch {
  const arielTo = process.env.AQA_ARIEL_TO || '';
  const katyaTo = process.env.AQA_KATYA_TO || '';
  content = [
    '# Owner-only local configuration. Never commit or paste this file.',
    `AQA_OWNER_SECRET=${randomBytes(32).toString('base64url')}`,
    `AQA_DASHBOARD_PORT=${port}`,
    `AQA_DB_PATH=${join(stateDir, 'article-qa.sqlite')}`,
    'AQA_MAIL_ENABLED=false',
    ...(arielTo ? [`AQA_ARIEL_TO=${arielTo}`] : []),
    ...(katyaTo ? [`AQA_KATYA_TO=${katyaTo}`] : []),
    ''
  ].join('\n');
  await writeFile(configPath, content, { mode: 0o600 });
}
await chmod(configPath, 0o600);
const unit = `[Unit]\nDescription=Article Q&A private owner dashboard\nAfter=network.target\n\n[Service]\nType=simple\nWorkingDirectory=${worktree}\nEnvironmentFile=${configPath}\nExecStart=/usr/bin/node ${join(worktree, 'qa/dashboard/server.mjs')}\nRestart=on-failure\nRestartSec=2s\nNoNewPrivileges=true\nPrivateTmp=true\nProtectSystem=strict\nProtectHome=read-only\nReadWritePaths=${stateDir}\nRestrictAddressFamilies=AF_UNIX AF_INET AF_INET6\n\n[Install]\nWantedBy=default.target\n`;
await writeFile(unitPath, unit, { mode: 0o600 });
await chmod(unitPath, 0o600);
console.log(`Installed owner-only config and user unit under ${stateDir}. The generated secret remains local.`);
