import { randomBytes } from 'node:crypto';
import { mkdir, writeFile, chmod } from 'node:fs/promises';
import { join } from 'node:path';

const dir = join(process.cwd(), '.local');
await mkdir(dir, { recursive: true });
const path = join(dir, 'article-qa.env');
const secret = randomBytes(32).toString('base64url');
const content = `# Keep this file on the owner device only. Never commit or paste it into chat.\nAQA_OWNER_SECRET=${secret}\nAQA_DASHBOARD_PORT=8787\nAQA_DB_PATH=${dir}/article-qa.sqlite\n`;
await writeFile(path, content, { mode: 0o600 }); await chmod(path, 0o600);
console.log(`Created owner-only config at ${path}. Keep the generated secret on this device.`);
