import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

export function renderConfig(databaseId, databaseName) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(databaseId || '') || databaseName !== 'katya-article-qa') throw new Error('invalid dedicated D1 configuration');
  return `name = "katya-article-qa"\nmain = "worker.js"\ncompatibility_date = "2025-01-01"\nworkers_dev = false\n\n[vars]\nAQA_ENABLED = "false"\nAQA_ORIGINS = "https://katya-alon.com"\nAQA_PUBLIC_HOST = "katya-alon.com"\nAQA_D1_DATABASE_ID = "${databaseId}"\nAQA_D1_DATABASE_NAME = "katya-article-qa"\n\n[[d1_databases]]\nbinding = "DB"\ndatabase_name = "katya-article-qa"\ndatabase_id = "${databaseId}"\nmigrations_dir = "migrations"\n`;
}

export function preflightConfig(config) {
  const required = ['name = "katya-article-qa"', 'AQA_ENABLED = "false"', 'AQA_D1_DATABASE_NAME = "katya-article-qa"', 'binding = "DB"', 'migrations_dir = "migrations"'];
  for (const marker of required) if (!config.includes(marker)) throw new Error(`missing Article Q&A config marker: ${marker}`);
  if (config.includes('[[queues.') || config.includes('[[services]]') || config.includes('resolveOverride')) throw new Error('queue, Pages service, and cross-zone origin overrides are not allowed');
  if (/REPLACE_WITH_/u.test(config)) throw new Error('Article Q&A config still contains a placeholder');
  const id = config.match(/^database_id = "([^"]+)"$/mu)?.[1];
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(id || '')) throw new Error('Article Q&A D1 database_id must be a UUID');
  return true;
}

const args = process.argv.slice(2);
if (args.length) {
  if (args[0] === '--preflight' && args.length === 2) {
    preflightConfig(readFileSync(resolve(args[1]), 'utf8'));
    console.log('Article Q&A config preflight passed');
  } else {
  const outIndex = args.indexOf('--out');
  const out = outIndex >= 0 ? args[outIndex + 1] : '';
  if (!out || args.length !== 2) throw new Error('usage: AQA_D1_DATABASE_ID=<uuid> AQA_D1_DATABASE_NAME=<name> node scripts/generate-article-qa-config.mjs --out <new-file>');
  const target = resolve(out);
  if (existsSync(target)) throw new Error(`refusing to overwrite existing file: ${target}`);
  writeFileSync(target, renderConfig(process.env.AQA_D1_DATABASE_ID, process.env.AQA_D1_DATABASE_NAME), { flag: 'wx', mode: 0o600 });
  console.log(`Wrote new Article Q&A Wrangler config: ${target}`);
  }
}
