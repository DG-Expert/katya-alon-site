import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { openSqlite, SqliteAdapter } from '../src/db.js';
import { ArticleQaRepository } from '../src/domain.js';
import { ARTICLE_REGISTRY } from '../src/registry.js';
import worker from '../worker.js';

const article = ARTICLE_REGISTRY.find(item => item.locale === 'he' && item.enabled);
const ORIGIN = 'https://katya-alon.com';
const A = 'browser-a-0000000001'; const B = 'browser-b-0000000002';
const submission = { articleId: article.articleId, locale: 'he', firstName: 'סינתטית', email: 'synthetic@example.test', question: 'שאלה', consent: true, consentVersion: '2026-12-v1', idempotencyKey: 'votes-seed-00000001', website: '' };
const seeded = async () => {
  const db = openSqlite(); const repo = new ArticleQaRepository(db, { tokenSecret: 'vote-test' });
  await repo.syncRegistry(); const { id } = await repo.submit(submission); await repo.publish(id, 'תשובה');
  return { db, repo, id };
};
// Same result shapes as the real D1 binding (changes live in meta).
const d1 = db => ({
  prepare: sql => ({ bind: (...params) => ({
    run: async () => ({ success: true, meta: { changes: Number(db.run(sql, ...params).changes) } }),
    first: async () => db.get(sql, ...params),
    all: async () => ({ results: db.all(sql, ...params) })
  }) }),
  batch: async statements => { for (const statement of statements) await statement.run(); }
});

test('one vote per browser and answer: repeat, switch, undo, distinct voters', async () => {
  const { db, repo, id } = await seeded();
  const counts = async (token, vote) => { const r = await repo.helpful(id, token, vote); return [r.helpfulCount, r.unhelpfulCount, r.counted]; };
  assert.deepEqual(await counts(A, 'up'), [1, 0, true]);
  assert.deepEqual(await counts(A, 'up'), [1, 0, false]);
  assert.deepEqual(await counts(B, 'down'), [1, 1, true]);
  assert.deepEqual(await counts(A, 'down'), [0, 2, true]);
  assert.deepEqual(await counts(A, 'none'), [0, 1, true]);
  assert.deepEqual(await counts(A, 'none'), [0, 1, false]);
  assert.deepEqual(await repo.voteState(article.articleId, 'he', B), [{ id, helpfulCount: 0, unhelpfulCount: 1, vote: 'down' }]);
  await assert.rejects(() => repo.helpful(id, A, 'sideways'), /invalid_vote/);
  await assert.rejects(() => repo.helpful(id, A, 'up', 'another-article:he'), /not_found/);
  await repo.transition(id, 'unpublished');
  await assert.rejects(() => repo.helpful(id, A, 'up'), /not_found/);
  assert.deepEqual(await repo.voteState(article.articleId, 'he', B), []);
  db.close();
});

test('003 upgrades a populated database: legacy votes become up votes and lost counts are recovered', () => {
  const raw = new DatabaseSync(':memory:'); const sql = name => raw.exec(readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  sql('001_article_qa.sql'); sql('002_dispatcher_seo.sql');
  raw.exec('PRAGMA foreign_keys=OFF');
  raw.exec("INSERT INTO public_questions VALUES('q','a','he','n','q','a','t','t','t',0); INSERT INTO helpful_votes VALUES('q','d1','t'); INSERT INTO helpful_votes VALUES('q','d2','t')");
  sql('003_answer_votes.sql');
  const db = new SqliteAdapter(raw);
  assert.equal(db.get('SELECT helpful_count AS n FROM public_questions').n, 2);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM helpful_votes WHERE vote=1').n, 2);
  // The previous Worker's insert keeps working between the migration and the deploy.
  db.run("INSERT OR IGNORE INTO helpful_votes(question_id,token_digest,created_at) VALUES('q','d3','t')");
  assert.equal(db.get("SELECT vote FROM helpful_votes WHERE token_digest='d3'").vote, 1);
  assert.throws(() => db.run("UPDATE helpful_votes SET vote=2"), /CHECK/);
  db.close();
});

test('Worker vote API: origin, body, legacy payload, rate limit and storage failure', async () => {
  const { db, id } = await seeded();
  const env = { AQA_ENABLED: 'true', AQA_PUBLIC_HOST: 'katya-alon.com', AQA_ORIGINS: ORIGIN, AQA_D1_DATABASE_ID: '00000000-0000-4000-8000-000000000000', AQA_D1_DATABASE_NAME: 'katya-article-qa', DB: d1(db), AQA_TOKEN_SECRET: 'vote-test', AQA_RATE_LIMIT_SALT: 'salt' };
  const post = (path, body, { origin = ORIGIN, environment = env } = {}) => {
    const request = new Request(`${ORIGIN}/api/article-qa/${encodeURIComponent(article.articleId)}/${path}`, { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.7', ...(origin ? { Origin: origin } : {}) }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    Object.defineProperty(request, 'cf', { value: {} });
    return worker.fetch(request, environment);
  };
  assert.equal((await post(`vote/${id}`, { token: A, vote: 'up' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await post(`vote/${id}`, { token: A, vote: 'up' }, { origin: null })).status, 403);
  assert.equal((await post('votes', { token: A }, { origin: null })).status, 403);
  assert.equal((await post(`vote/${id}`, 'null')).status, 400);
  assert.equal((await post(`vote/${id}`, { token: 'short' })).status, 400);
  assert.equal((await post('vote/missing', { token: A })).status, 404);
  const legacy = await post(`vote/${id}`, { token: A });
  assert.equal(legacy.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await legacy.json(), { ok: true, counted: true, helpfulCount: 1, unhelpfulCount: 0, vote: 'up' });
  assert.equal((await (await post('votes?locale=he', { token: A })).json()).items[0].vote, 'up');
  const statuses = []; for (let i = 0; i < 30; i++) statuses.push((await post(`vote/${id}`, { token: A, vote: 'up' })).status);
  assert.equal(statuses.at(-1), 429);
  const broken = { ...env, DB: { prepare() { throw new Error('down'); } } };
  assert.equal((await post('votes', { token: A }, { environment: broken })).status, 503);
  db.close();
});

test('composed article never forwards conditional headers to the static origin', async () => {
  const { db } = await seeded(); const previous = globalThis.fetch;
  const env = { AQA_ENABLED: 'true', AQA_PUBLIC_HOST: 'katya-alon.com', AQA_ORIGINS: ORIGIN, AQA_D1_DATABASE_ID: '00000000-0000-4000-8000-000000000000', AQA_D1_DATABASE_NAME: 'katya-article-qa', DB: d1(db), AQA_TOKEN_SECRET: 'vote-test', AQA_RATE_LIMIT_SALT: 'salt' };
  globalThis.fetch = async request => request.headers.has('If-Modified-Since') ? new Response(null, { status: 304 }) : new Response('<main><!--ARTICLE_QA--></main>', { headers: { 'Last-Modified': 'Thu, 31 Dec 2026 07:00:00 GMT' } });
  try {
    const response = await worker.fetch(new Request(article.canonicalUrl, { headers: { 'If-Modified-Since': 'Thu, 31 Dec 2026 07:00:00 GMT' } }), env);
    assert.equal(response.status, 200); assert.equal(response.headers.get('Last-Modified'), null);
    assert.match(await response.text(), /data-qa-votes/);
  } finally { globalThis.fetch = previous; db.close(); }
});
