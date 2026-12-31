import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const ARTICLE_QA_ROUTES = [
  'katya-alon.com/articles/*',
  'katya-alon.com/en/articles/*',
  'katya-alon.com/ru/articles/*',
  'katya-alon.com/sitemap.xml',
  'katya-alon.com/api/article-qa/*'
];

export function renderConfig(databaseId, databaseName, enabled = 'false') {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(databaseId || '') || databaseName !== 'katya-article-qa' || !['true', 'false'].includes(enabled)) throw new Error('invalid dedicated D1 configuration');
  const routes = enabled === 'true'
    ? `\nroutes = [\n${ARTICLE_QA_ROUTES.map(pattern => `  { pattern = "${pattern}", zone_name = "katya-alon.com" },`).join('\n')}\n]\n`
    : '\nroutes = []\n';
  const origins = enabled === 'true' ? 'https://katya-alon.com' : '';
  return `name = "katya-article-qa"\nmain = "worker.js"\ncompatibility_date = "2025-01-01"\nworkers_dev = false${routes}\n[vars]\nAQA_ENABLED = "${enabled}"\nAQA_ORIGINS = "${origins}"\nAQA_PUBLIC_HOST = "katya-alon.com"\nAQA_D1_DATABASE_ID = "${databaseId}"\nAQA_D1_DATABASE_NAME = "katya-article-qa"\n\n[[d1_databases]]\nbinding = "DB"\ndatabase_name = "katya-article-qa"\ndatabase_id = "${databaseId}"\nmigrations_dir = "migrations"\n`;
}

export function preflightConfig(config) {
  const enabled = config.match(/^AQA_ENABLED = "(true|false)"$/mu)?.[1];
  const required = ['name = "katya-article-qa"', 'AQA_D1_DATABASE_NAME = "katya-article-qa"', 'binding = "DB"', 'migrations_dir = "migrations"'];
  for (const marker of required) if (!config.includes(marker)) throw new Error(`missing Article Q&A config marker: ${marker}`);
  if (!enabled) throw new Error('missing or invalid AQA_ENABLED setting');
  if (config.includes('[[queues.') || config.includes('[[services]]') || config.includes('resolveOverride')) throw new Error('queue, Pages service, and cross-zone origin overrides are not allowed');
  if (/REPLACE_WITH_/u.test(config)) throw new Error('Article Q&A config still contains a placeholder');
  const routes = [...config.matchAll(/^  \{ pattern = "([^"]+)", zone_name = "([^"]+)" \},$/gmu)].map(match => `${match[1]}|${match[2]}`);
  const expectedRoutes = ARTICLE_QA_ROUTES.map(pattern => `${pattern}|katya-alon.com`);
  if (enabled === 'true' && JSON.stringify(routes) !== JSON.stringify(expectedRoutes)) throw new Error('enabled Article Q&A config must contain only the scoped article routes');
  if (enabled === 'false' && (routes.length || !/^routes = \[\]$/mu.test(config))) throw new Error('disabled Article Q&A config must explicitly contain routes = []');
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
  writeFileSync(target, renderConfig(process.env.AQA_D1_DATABASE_ID, process.env.AQA_D1_DATABASE_NAME, process.env.AQA_ENABLED || 'false'), { flag: 'wx', mode: 0o600 });
  console.log(`Wrote new Article Q&A Wrangler config: ${target}`);
  }
}
