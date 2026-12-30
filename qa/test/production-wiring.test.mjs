import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { preflightConfig, renderConfig } from '../../scripts/generate-article-qa-config.mjs';
import { openSqlite } from '../src/db.js';
import { ArticleQaRepository } from '../src/domain.js';
import { ARTICLE_REGISTRY } from '../src/registry.js';
import worker from '../worker.js';

const article = ARTICLE_REGISTRY.find(item => item.locale === 'he');
const fakeUuid = '00000000-0000-4000-8000-000000000000';
const base = { AQA_ENABLED: 'false', AQA_PUBLIC_HOST: 'katya-alon.com', AQA_ORIGINS: '', AQA_D1_DATABASE_ID: fakeUuid, AQA_D1_DATABASE_NAME: 'katya-article-qa' };
let previousFetch;
afterEach(() => { if (previousFetch) { globalThis.fetch = previousFetch; previousFetch = undefined; } });

function intercept(fetchImpl) { previousFetch = globalThis.fetch; globalThis.fetch = fetchImpl; }
function d1Binding(sqlite) {
  return { prepare(sql) { return { bind(...params) { return { async run() { return sqlite.run(sql, ...params); }, async first() { return sqlite.get(sql, ...params); }, async all() { return { results: sqlite.all(sql, ...params) }; } }; } }; }, async batch(statements) { for (const statement of statements) await statement.run(); return { success: true }; } };
}

test('production path composes without env.PAGES and normal fetch preserves URL/Host', async () => {
  const sqlite = openSqlite();
  try {
    const repo = new ArticleQaRepository(sqlite, { tokenSecret: 'synthetic-worker-token-secret' }); await repo.syncRegistry();
    const submitted = await repo.submit({ articleId: article.articleId, locale: 'he', firstName: 'סינתטי', email: 'synthetic@example.test', question: 'שאלה סינתטית', consent: true, consentVersion: '2026-12-v1', idempotencyKey: 'synthetic-worker-key-123456', website: '' });
    await repo.publish(submitted.id, 'תשובה סינתטית');
    const calls = []; intercept(async request => { calls.push(request); return new Response('<html><body><!--ARTICLE_QA--></body></html>', { headers: { 'Content-Type': 'text/html' } }); });
    const env = { ...base, AQA_ENABLED: 'true', AQA_ORIGINS: 'https://katya-alon.com', AQA_TOKEN_SECRET: 'synthetic-worker-token-secret', AQA_RATE_LIMIT_SALT: 'synthetic-rate-salt', DB: d1Binding(sqlite) };
    const response = await worker.fetch(new Request(`https://katya-alon.com/articles/${article.slug}/`), env); const html = await response.text();
    assert.equal(response.status, 200); assert.match(html, /id="question-/); assert.equal(calls.length, 1);
    assert.equal(new URL(calls[0].url).hostname, 'katya-alon.com'); assert.equal(calls[0].url, `https://katya-alon.com/articles/${article.slug}/`);
  } finally { sqlite.close(); }
});

test('disabled, index, sitemap, unknown and incomplete active config use normal origin fallback', async () => {
  const calls = []; intercept(async request => { calls.push(new URL(request.url).pathname); return new Response(`<html>${calls.at(-1)}</html>`); });
  for (const path of ['/', '/sitemap.xml', '/not-a-route', `/articles/${article.slug}/`]) { const response = await worker.fetch(new Request(`https://katya-alon.com${path}`), base); assert.equal(response.status, 200); }
  const missingSecret = await worker.fetch(new Request(`https://katya-alon.com/articles/${article.slug}/`), { ...base, AQA_ENABLED: 'true', AQA_ORIGINS: 'https://katya-alon.com', DB: {} });
  assert.equal(missingSecret.status, 200); assert.deepEqual(calls, ['/', '/sitemap.xml', '/not-a-route', `/articles/${article.slug}/`, `/articles/${article.slug}/`]);
});

test('config generation requires exact dedicated D1 UUID/name and is new-file-only', async () => {
  assert.throws(() => renderConfig('local', 'katya-article-qa'), /invalid dedicated D1 configuration/); assert.throws(() => renderConfig(fakeUuid, 'other-database'), /invalid dedicated D1 configuration/);
  const dir = await mkdtemp(join(tmpdir(), 'article-qa-config-')); const path = join(dir, 'wrangler.toml'); const config = renderConfig(fakeUuid, 'katya-article-qa');
  assert.match(config, /database_id = "00000000-/); assert.match(config, /AQA_D1_DATABASE_NAME = "katya-article-qa"/); assert.doesNotMatch(config, /TOKEN|SECRET/i); assert.equal(preflightConfig(config), true);
  await writeFile(path, config, { flag: 'wx', mode: 0o600 }); await assert.rejects(() => writeFile(path, config, { flag: 'wx' }), /EEXIST/); await stat(dir); await readFile(path);
});
