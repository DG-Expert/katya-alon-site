import { chmod, mkdir, open, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const stateDir = join(homedir(), '.local', 'share', 'katya-article-qa');
const deployPath = join(stateDir, 'cloudflare-deploy.env');
const dashboardPath = join(stateDir, 'dashboard-d1.env');
await mkdir(stateDir, { recursive: true, mode: 0o700 }); await chmod(stateDir, 0o700);
for (const path of [deployPath, dashboardPath]) { try { await stat(path); throw new Error(`refusing to overwrite existing file: ${path}`); } catch (error) { if (error.code !== 'ENOENT') throw error; } }
if (!process.stdin.isTTY || !process.stdin.setRawMode) throw new Error('run this helper from an interactive terminal');

function askHidden(label) {
  return new Promise((resolve, reject) => {
    let value = ''; process.stderr.write(`${label} `); process.stdin.setRawMode(true); process.stdin.resume();
    const cleanup = () => { process.stdin.setRawMode(false); process.stdin.pause(); process.stdin.off('data', onData); };
    const onData = chunk => { const text = String(chunk); if (text === '\u0003') { cleanup(); reject(new Error('cancelled')); } else if (text === '\r' || text === '\n') { cleanup(); process.stderr.write('\n'); resolve(value); } else if (text === '\u007f') value = value.slice(0, -1); else value += text; };
    process.stdin.on('data', onData);
  });
}

const accountId = await askHidden('Cloudflare account ID (hidden):');
const databaseId = await askHidden('Article Q&A D1 UUID (hidden):');
const deployToken = await askHidden('Cloudflare deployment API token (hidden):');
const dashboardToken = await askHidden('Dashboard D1 API token (hidden):');
if (!/^[a-f0-9]{32}$/iu.test(accountId)) throw new Error('invalid Cloudflare account ID');
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(databaseId)) throw new Error('invalid Article Q&A D1 UUID');
for (const [label, value] of [['deployment token', deployToken], ['dashboard token', dashboardToken]]) if (!value || value.length > 512 || /[\u0000-\u001f\u007f\r\n]/u.test(value)) throw new Error(`invalid ${label}`);

const files = [
  [deployPath, `# Private deployment inputs; never commit or print.\nCLOUDFLARE_ACCOUNT_ID=${accountId}\nAQA_D1_DATABASE_ID=${databaseId}\nCLOUDFLARE_API_TOKEN=${deployToken}\n`],
  [dashboardPath, `# Private dashboard D1 input; never commit or print.\nAQA_D1_ACCOUNT_ID=${accountId}\nAQA_D1_DATABASE_ID=${databaseId}\nAQA_D1_API_TOKEN=${dashboardToken}\n`]
];
const handles = [];
try {
  for (const [path, content] of files) { const handle = await open(path, 'wx', 0o600); handles.push(handle); await handle.writeFile(content); }
} finally { for (const handle of handles) await handle.close(); }
for (const [path] of files) await chmod(path, 0o600);
console.log(`Created ${deployPath} and ${dashboardPath} with mode 0600.`);
