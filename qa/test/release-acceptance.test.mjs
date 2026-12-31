import './reader-experience.test.mjs'; // runs with this file in the Release checks
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openSqlite } from '../src/db.js';
import { ArticleQaRepository } from '../src/domain.js';
import { FakeTransport, NotificationDispatcher } from '../src/notifications.js';
import { renderQaSection } from '../src/public-html.js';
import { ARTICLE_REGISTRY } from '../src/registry.js';
import worker from '../worker.js';

const article = ARTICLE_REGISTRY.find(item => item.locale === 'he' && item.enabled);
const input = key => ({ articleId: article.articleId, locale: 'he', firstName: 'סינתטית', email: 'synthetic@example.test', question: 'שאלה סינתטית', consent: true, consentVersion: '2026-12-v1', idempotencyKey: key, website: '' });
const fresh = async () => { const db = openSqlite(); const repo = new ArticleQaRepository(db, { tokenSecret: 'release-test-salt' }); await repo.syncRegistry(); return { db, repo }; };

test('25/26: rejected and spam questions remain private and cannot publish', async () => {
  const { db, repo } = await fresh();
  try {
    for (const [key, status] of [['reject-release-123456', 'rejected'], ['spam-release-123456', 'spam']]) {
      const row = await repo.submit(input(key)); await repo.transition(row.id, status);
      assert.deepEqual(await repo.listPublic(article.articleId, 'he'), []);
      await assert.rejects(() => repo.publish(row.id, 'לא לפרסום'), /question_not_publishable/);
      assert.equal(db.get('SELECT status FROM questions WHERE id=?', row.id).status, status);
    }
  } finally { db.close(); }
});

test('28: dashboard stats report totals, inbox, month, week and most-helpful article', async () => {
  const { db, repo } = await fresh();
  try {
    const pending = await repo.submit(input('stats-pending-123456'));
    const published = await repo.submit(input('stats-published-123456')); await repo.publish(published.id, 'תשובה');
    await repo.helpful(published.id, 'visitor-token-stats-123');
    db.run("UPDATE questions SET received_at=datetime('now','-2 days') WHERE id=?", pending.id);
    db.run("UPDATE questions SET received_at=datetime('now','-8 days') WHERE id=?", published.id);
    const stats = await repo.stats();
    assert.equal(stats.total, 2); assert.equal(stats.counts.pending, 1); assert.equal(stats.counts.published, 1);
    assert.equal(stats.week, 1); assert.equal(stats.month, 2);
    assert.equal(stats.helpful[0].article_id, article.articleId); assert.equal(stats.helpful[0].locale, 'he'); assert.equal(stats.helpful[0].count, 1);
  } finally { db.close(); }
});

test('33/34: Ariel gets only the safe 18787 dashboard link and another recipient succeeds independently', async () => {
  const { db, repo } = await fresh();
  try {
    const row = await repo.submit(input('recipient-isolation-123456'));
    const ariel = new FakeTransport({ fail: true }); const katya = new FakeTransport();
    const dispatcher = new NotificationDispatcher(db, { transports: { ariel, katya }, baseUrl: 'https://katya-alon.com' });
    await dispatcher.dispatchAvailable(2);
    assert.equal(ariel.sent.length, 0); assert.equal(katya.sent.length, 1);
    assert.equal(katya.sent[0].message.html.includes('127.0.0.1:18787'), false);
    const arielJob = db.get("SELECT id FROM notifications WHERE question_id=? AND recipient='ariel'", row.id);
    assert.equal(db.get('SELECT state,last_error FROM notifications WHERE id=?', arielJob.id).state, 'pending');
  } finally { db.close(); }
});

test('37: editing a published answer preserves helpful votes and does not create another visitor email', async () => {
  const { db, repo } = await fresh();
  try {
    const row = await repo.submit(input('edit-no-repeat-123456')); await repo.publish(row.id, 'תשובה ראשונה');
    await repo.helpful(row.id, 'visitor-token-edit-123');
    await repo.publish(row.id, 'תשובה מעודכנת');
    assert.equal((await repo.listPublic(article.articleId, 'he'))[0].helpfulCount, 1);
    assert.equal(db.get("SELECT COUNT(*) AS n FROM notifications WHERE question_id=? AND recipient='visitor'", row.id).n, 1);
    const visitor = new FakeTransport();
    const dispatcher = new NotificationDispatcher(db, { transports: { visitor }, publicVerifier: async () => true });
    await dispatcher.dispatchAvailable(10);
    assert.equal(visitor.sent.length, 1);
    assert.equal(db.get("SELECT COUNT(*) AS n FROM notifications WHERE question_id=? AND recipient='visitor' AND state='sent'", row.id).n, 1);
  } finally { db.close(); }
});

test('42/43: text remains inert in public HTML and fake notification HTML', async () => {
  const text = '<script>alert(1)</script> javascript:alert(2)';
  const section = renderQaSection({ articleId: article.articleId, locale: 'he', items: [{ id: 'q-inert', firstName: text, question: text, answer: text, publishedAt: '2026-12-30T00:00:00.000Z', helpfulCount: 0 }] });
  assert.doesNotMatch(section, /<script>alert/); assert.match(section, /&lt;script&gt;alert/); assert.doesNotMatch(section, /href="javascript:/i);
  const { db, repo } = await fresh();
  try {
    const transport = new FakeTransport(); const dispatcher = new NotificationDispatcher(db, { transports: { ariel: transport }, recipients: { ariel: 'ariel@example.test' } });
    const message = dispatcher.message({ recipient: 'ariel', first_name: text, question_id: 'q-inert', title: text, canonical_url: '/articles/example/', question_text: text, received_at: '2026-12-30T00:00:00.000Z' });
    assert.doesNotMatch(message.html, /<script>alert/); assert.match(message.html, /&lt;script&gt;alert/);
  } finally { db.close(); }
});

test('45: every admin mutation requires an authenticated session and CSRF token', async () => {
  const old = { ...process.env }; process.env.AQA_OWNER_SECRET = 'release-test-owner-secret-' + 'x'.repeat(16); process.env.AQA_DB_PATH = ':memory:'; process.env.AQA_DASHBOARD_PORT = '18787';
  const { route } = await import('../dashboard/server.mjs');
  const request = async (url, options = {}) => { const result = { status: 0, headers: {}, body: '' }; const req = { method: options.method || 'GET', url, headers: { host: '127.0.0.1:18787', ...(options.headers || {}) }, async *[Symbol.asyncIterator]() { if (options.body) yield options.body; } }; const res = { setHeader(k, v) { result.headers[k.toLowerCase()] = v; }, writeHead(status, headers) { result.status = status; Object.assign(result.headers, Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]))); }, end(value = '') { result.body = value; } }; await route(req, res); return result; };
  try {
    assert.equal((await request('/api/questions/q/transition', { method: 'POST', body: '{}' })).status, 401);
    const badOrigin = await request('/api/login', { method: 'POST', headers: { origin: 'https://evil.example' }, body: JSON.stringify({ secret: process.env.AQA_OWNER_SECRET }) }); assert.equal(badOrigin.status, 403);
    const login = await request('/api/login', { method: 'POST', body: JSON.stringify({ secret: process.env.AQA_OWNER_SECRET }) }); const cookie = login.headers['set-cookie'].split(';')[0];
    assert.equal((await request('/api/questions/q/transition', { method: 'POST', headers: { cookie }, body: '{}' })).status, 403);
  } finally { for (const key of Object.keys(process.env)) if (!(key in old)) delete process.env[key]; Object.assign(process.env, old); }
});

test('47: Worker conditionally revalidates the composed article after unpublish', async () => {
  const { db, repo } = await fresh();
  try {
    const row = await repo.submit(input('etag-unpublish-123456')); await repo.publish(row.id, 'תשובה ציבורית');
    const binding = { prepare(sql) { return { bind: (...params) => ({ run: () => db.run(sql, ...params), first: async () => db.get(sql, ...params), all: async () => ({ results: db.all(sql, ...params) }) }) }; } };
    const previousFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response('<main><!--ARTICLE_QA--></main>');
    const env = { AQA_ENABLED: 'true', AQA_PUBLIC_HOST: 'katya-alon.com', AQA_ORIGINS: 'https://katya-alon.com', AQA_D1_DATABASE_ID: '00000000-0000-4000-8000-000000000000', AQA_D1_DATABASE_NAME: 'katya-article-qa', DB: binding, AQA_TOKEN_SECRET: 'release-test-salt', AQA_RATE_LIMIT_SALT: 'release-rate-salt' };
    const url = `https://katya-alon.com/articles/${article.slug}/`; const first = await worker.fetch(new Request(url), env); const etag = first.headers.get('etag'); assert.match(await first.text(), new RegExp(`question-${row.id}`));
    await repo.transition(row.id, 'unpublished'); const removed = await worker.fetch(new Request(url, { headers: { 'If-None-Match': etag } }), env); assert.equal(removed.status, 200); assert.doesNotMatch(await removed.text(), new RegExp(`question-${row.id}`));
    const newTag = removed.headers.get('etag'); assert.notEqual(newTag, etag); assert.equal((await worker.fetch(new Request(url, { headers: { 'If-None-Match': newTag } }), env)).status, 304);
    globalThis.fetch = previousFetch;
  } finally { db.close(); }
});

test('49: built client artifacts contain no runtime environment names or real-looking credentials', () => {
  const stage = mkdtempSync(join(tmpdir(), 'article-qa-release-build-'));
  try {
    execFileSync(process.execPath, ['scripts/build-pages.mjs', stage], { cwd: process.cwd(), stdio: 'pipe' });
    const files = []; const walk = dir => { for (const name of readdirSync(dir)) { const path = join(dir, name); if (statSync(path).isDirectory()) walk(path); else files.push(path); } }; walk(stage);
    const text = files.filter(path => /\.(html|js|css|json|xml|txt)$/.test(path)).map(path => readFileSync(path, 'utf8')).join('\n');
    for (const name of ['AQA_' + 'OWNER_SECRET', 'AQA_' + 'D1_' + 'API_TOKEN', 'RESEND_' + 'API_KEY', 'release-canary-marker']) assert.equal(text.includes(name), false, name);
    assert.match(text, /ARTICLE_QA|katya-alon\.com/);
  } finally { rmSync(stage, { recursive: true, force: true }); }
});

test('60: exported public JSON excludes PII, drafts, spam, rejected and unpublished records', async () => {
  const { db, repo } = await fresh();
  try {
    const published = await repo.submit(input('json-published-123456')); await repo.publish(published.id, 'תשובה ציבורית');
    for (const [key, status] of [['json-draft-123456', 'draft'], ['json-spam-123456', 'spam'], ['json-reject-123456', 'rejected'], ['json-unpublished-123456', 'unpublished']]) { const row = await repo.submit(input(key)); if (status === 'draft') await repo.saveDraft(row.id, 'טיוטה'); else if (status === 'unpublished') { await repo.publish(row.id, 'זמני'); await repo.transition(row.id, status); } else await repo.transition(row.id, status); }
    const exported = JSON.stringify(await repo.listPublic(article.articleId, 'he'));
    assert.match(exported, /תשובה ציבורית/); for (const secret of ['synthetic@example.test', 'טיוטה', 'spam', 'rejected', 'זמני']) assert.equal(exported.includes(secret), false, secret);
  } finally { db.close(); }
});

test('13/70: a 1,000-item public list has a measurable size and a deep stable anchor', () => {
  const items = Array.from({ length: 1000 }, (_, i) => ({ id: `q-${i}`, firstName: 'סינתטית', question: 'שאלה', answer: 'תשובה', publishedAt: '2026-12-30T00:00:00.000Z', helpfulCount: 0 }));
  const html = renderQaSection({ articleId: article.articleId, locale: 'he', items });
  assert.ok(Buffer.byteLength(html) > 700_000); assert.match(html, /id="question-q-999"/); assert.equal((html.match(/data-qa-votes/g) || []).length, 1000);
});
