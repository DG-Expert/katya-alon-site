import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { ARTICLE_REGISTRY } from '../src/registry.js';

const oldEnv = { ...process.env };
const oldFetch = globalThis.fetch;
afterEach(() => { process.env = { ...oldEnv }; globalThis.fetch = oldFetch; });

test('registry sync is idempotent and fails closed on drift', async () => {
  process.env.CLOUDFLARE_ACCOUNT_ID = '0123456789abcdef0123456789abcdef';
  process.env.AQA_D1_DATABASE_ID = '00000000-0000-4000-8000-000000000000';
  process.env.AQA_CLOUDFLARE_API_TOKEN = 'synthetic-dedicated-token';
  const calls = [];
  const expected = ARTICLE_REGISTRY.map(item => ({
    article_id: item.articleId,
    locale: item.locale,
    slug: item.slug,
    title: item.title,
    canonical_url: item.canonicalUrl,
    source_version: item.sourceVersion,
    enabled: item.enabled ? 1 : 0
  }));
  let selectedRows = [...expected].reverse().map(row => ({
    enabled: row.enabled,
    source_version: row.source_version,
    title: row.title,
    article_id: row.article_id,
    canonical_url: row.canonical_url,
    locale: row.locale,
    slug: row.slug
  }));
  globalThis.fetch = async (_url, options) => {
    const payload = JSON.parse(options.body); calls.push(payload);
    const results = payload.sql.startsWith('SELECT') ? selectedRows : [];
    return new Response(JSON.stringify({ success: true, result: [{ results }] }), { status: 200 });
  };
  const { syncRegistry } = await import('../../scripts/sync-article-qa-registry.mjs?test=1');
  assert.deepEqual(await syncRegistry(), { count: 30, locales: { he: 10, en: 10, ru: 10 } });
  assert.equal(calls.length, 4);
  assert.equal(calls.filter(call => call.sql.startsWith('INSERT')).length, 3);
  assert.equal(calls.at(-1).sql.startsWith('SELECT'), true);
  assert.equal(calls[0].params.includes('synthetic-dedicated-token'), false);
  for (const drift of [
    rows => rows.map((row, index) => index === 0 ? { ...row, title: `${row.title} changed` } : row),
    rows => rows.slice(1),
    rows => [...rows, { ...rows[0], article_id: 'stale:he' }],
    rows => rows.map((row, index) => index === 0 ? { ...row, unexpected: true } : row)
  ]) {
    selectedRows = drift(selectedRows);
    await assert.rejects(() => syncRegistry(), /article_registry_drift/);
    selectedRows = [...expected].reverse().map(row => ({
      enabled: row.enabled,
      source_version: row.source_version,
      title: row.title,
      article_id: row.article_id,
      canonical_url: row.canonical_url,
      locale: row.locale,
      slug: row.slug
    }));
  }
});
