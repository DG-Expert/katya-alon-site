import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { openSqlite } from '../src/db.js';
import { ArticleQaRepository, validateSubmission } from '../src/domain.js';
import { SaltedRateLimiter } from '../src/rate-limit.js';
import { ARTICLE_REGISTRY } from '../src/registry.js';
import { CloudflareD1RestAdapter, D1Adapter, OutboundD1Adapter, createArticleQaDb } from '../src/db.js';
import worker from '../worker.js';

let db; let repo; let previousFetch; const article = ARTICLE_REGISTRY.find(a => a.locale === 'he'); const other = ARTICLE_REGISTRY.find(a => a.locale === 'he' && a.articleId !== article.articleId);
const input = extra => ({ articleId: article.articleId, locale: 'he', firstName: 'יעל כהן', email: 'yael@example.test', question: 'איך מתחילים?', consent: true, consentVersion: '2026-12-v1', idempotencyKey: 'fixed-key-123456', website: '', ...extra });
beforeEach(async () => { previousFetch = globalThis.fetch; db = openSqlite(); repo = new ArticleQaRepository(db, { tokenSecret: 'test-salt' }); await repo.syncRegistry(); });
afterEach(() => { globalThis.fetch = previousFetch; db.close(); });

test('migration creates private and public tables with article registry', async () => {
  assert.equal(db.get("SELECT name FROM sqlite_master WHERE type='table' AND name='questions'").name, 'questions');
  assert.equal(db.get("SELECT name FROM sqlite_master WHERE type='table' AND name='public_questions'").name, 'public_questions');
  assert.equal(db.get('SELECT COUNT(*) AS n FROM article_registry').n, ARTICLE_REGISTRY.length);
});

test('valid submission is private, consent and limits are server enforced', async () => {
  const result = await repo.submit(input()); assert.equal(result.ok, true); assert.equal(result.status, 'pending');
  assert.equal(db.get('SELECT email FROM questions WHERE id=?', result.id).email, 'yael@example.test');
  assert.equal(db.get('SELECT COUNT(*) AS n FROM public_questions').n, 0);
  for (const bad of [input({ consent: false }), input({ question: '<script>alert(1)</script>' }), input({ website: 'bot' }), input({ consentVersion: 'old' }), input({ articleId: 'missing:he' })]) assert.equal((await repo.submit(bad)).ok, false);
});

test('idempotency is database-backed and creates exactly one pair of outbox rows', async () => {
  const first = await repo.submit(input()); const second = await repo.submit(input({ firstName: 'שינוי' }));
  assert.equal(second.replay, true); assert.equal(second.id, first.id);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM questions').n, 1); assert.equal(db.get('SELECT COUNT(*) AS n FROM notifications').n, 2);
});

test('publication creates only safe projection and supports edit, unpublish and tombstone', async () => {
  const { id } = await repo.submit(input()); await repo.publish(id, 'תשובה בפסקה אחת.');
  let rows = await repo.listPublic(article.articleId, 'he'); assert.equal(rows.length, 1); assert.equal(rows[0].answer, 'תשובה בפסקה אחת.'); assert.equal(rows[0].email, undefined);
  await repo.publish(id, 'תשובה מעודכנת.'); rows = await repo.listPublic(article.articleId, 'he'); assert.equal(rows[0].id, id); assert.equal(rows[0].answer, 'תשובה מעודכנת.');
  await repo.transition(id, 'unpublished'); assert.deepEqual(await repo.listPublic(article.articleId, 'he'), []); await repo.transition(id, 'erasure_pending'); assert.equal(db.get('SELECT question_id FROM deletion_tombstones WHERE question_id=?', id).question_id, id);
});

test('drafts, optimistic versioning, redaction and confirmed erase stay private/audited', async () => {
  const { id } = await repo.submit(input());
  await repo.saveDraft(id, 'טיוטה פנימית', 1); assert.deepEqual(await repo.listPublic(article.articleId, 'he'), []);
  await assert.rejects(() => repo.publish(id, 'תשובה', 'ariel', 1), /stale_version/);
  await repo.redact(id, 'יעל', 'שאלה מנוסחת מחדש'); await repo.transition(id, 'erasure_pending');
  await repo.erase(id); assert.equal(db.get('SELECT status FROM questions WHERE id=?', id).status, 'erased');
  assert.equal(db.get('SELECT question_text FROM questions WHERE id=?', id).question_text, '[erased]');
});

test('public queries are article and locale isolated; helpful is salted and idempotent', async () => {
  const a = await repo.submit(input()); await repo.publish(a.id, 'א.');
  const b = await repo.submit(input({ articleId: other.articleId, idempotencyKey: 'other-key-123456' })); await repo.publish(b.id, 'ב.');
  assert.equal((await repo.listPublic(article.articleId, 'he')).length, 1); assert.equal((await repo.listPublic(other.articleId, 'he')).length, 1);
  assert.deepEqual(await repo.helpful(a.id, 'visitor-token-123456'), { ok: true, counted: true, helpfulCount: 1, unhelpfulCount: 0, vote: 'up' });
  assert.deepEqual(await repo.helpful(a.id, 'visitor-token-123456'), { ok: true, counted: false, helpfulCount: 1, unhelpfulCount: 0, vote: 'up' });
  assert.equal(db.get('SELECT token_digest FROM helpful_votes').token_digest.includes('visitor-token'), false);
});

test('rate limiting stores only a salted digest and rejects missing platform identity', async () => {
  const limiter = new SaltedRateLimiter({ salt: 'salt', limit: 2, clock: { now: () => 10 } });
  assert.equal(await limiter.allow(null), false); assert.equal(await limiter.allow('cf:203.0.113.9'), true); assert.equal(await limiter.allow('cf:203.0.113.9'), true); assert.equal(await limiter.allow('cf:203.0.113.9'), false);
  assert.equal([...limiter.buckets.keys()][0].includes('203.0.113.9'), false);
});

test('dashboard outbound adapter exposes only named operations', async () => {
  const adapter = new OutboundD1Adapter({ query: async (operation, params) => ({ operation, params }) }, ['listQuestions']);
  assert.deepEqual(await adapter.query('listQuestions', ['he']), { operation: 'listQuestions', params: ['he'] });
  await assert.rejects(() => adapter.query('DROP TABLE questions'), /operation_not_allowed/);
});

test('strict asynchronous D1 binding follows the local repository lifecycle', async () => {
  const binding = new D1Adapter(d1Binding(db)); const strictRepo = new ArticleQaRepository(binding, { tokenSecret: 'test-salt' });
  await strictRepo.syncRegistry(); const submitted = await strictRepo.submit(input({ idempotencyKey: 'strict-d1-key-123456' }));
  await strictRepo.saveDraft(submitted.id, 'טיוטה אסינכרונית'); await strictRepo.publish(submitted.id, 'תשובה מאושרת');
  assert.equal((await strictRepo.listPublic(article.articleId, 'he')).length, 1);
  await assert.rejects(() => strictRepo.transition(submitted.id, 'unpublished', 'ariel', 1), /stale_version/);
  await strictRepo.transition(submitted.id, 'unpublished'); assert.deepEqual(await strictRepo.listPublic(article.articleId, 'he'), []);
});

test('Cloudflare D1 REST adapter sends scoped async query and batch payloads', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify({ success: true, result: [{ results: [{ id: 'q1' }], meta: { changes: 1 } }] }), { status: 200 }); };
  const adapter = new CloudflareD1RestAdapter({ accountId: '0123456789abcdef0123456789abcdef', databaseId: '01234567-89ab-cdef-0123-456789abcdef', apiToken: 'test-token', fetchImpl, endpoint: 'https://api.cloudflare.test/query' });
  assert.deepEqual(await adapter.get('SELECT * FROM questions WHERE id=?', 'q1'), { id: 'q1' });
  await adapter.batch([['UPDATE questions SET status=? WHERE id=?', ['published', 'q1']]]);
  assert.deepEqual(JSON.parse(calls[0].options.body), { sql: 'SELECT * FROM questions WHERE id=?', params: ['q1'] });
  assert.deepEqual(JSON.parse(calls[1].options.body), { batch: [{ sql: 'UPDATE questions SET status=? WHERE id=?', params: ['published', 'q1'] }] });
  assert.equal(calls[0].options.headers.Authorization, 'Bearer test-token');
});

test('scheduled database selection is explicit and SEO cannot reuse the dispatcher token', () => {
  const local = createArticleQaDb({ AQA_DB_PATH: ':memory:' }, { readOnly: true });
  assert.equal(typeof local.run, 'undefined'); assert.equal(typeof local.get, 'function'); local.close();
  assert.throws(() => createArticleQaDb({ AQA_DB_PATH: ':memory:', AQA_D1_ACCOUNT_ID: 'account' }), /aqa_d1_configuration_incomplete/);
  assert.throws(() => createArticleQaDb({ AQA_DB_PATH: ':memory:', AQA_D1_ACCOUNT_ID: '0123456789abcdef0123456789abcdef', AQA_D1_DATABASE_ID: 'db', AQA_D1_API_TOKEN: 'dispatcher-token' }, { readOnly: true }), /seo_readonly_configuration_required/);
  const remoteRead = createArticleQaDb({ AQA_SEO_D1_ACCOUNT_ID: '0123456789abcdef0123456789abcdef', AQA_SEO_D1_DATABASE_ID: '01234567-89ab-cdef-0123-456789abcdef', AQA_SEO_D1_API_TOKEN: 'read-only-token' }, { readOnly: true });
  assert.equal(typeof remoteRead.run, 'undefined'); assert.equal(typeof remoteRead.get, 'function'); remoteRead.close();
});

test('validation rejects unknown fields and malformed names/email', () => {
  assert.equal(validateSubmission(input({ extra: 'x' })).field, 'body');
  assert.equal(validateSubmission(input({ firstName: '<img>' })).field, 'firstName');
  assert.equal(validateSubmission(input({ email: 'x\n@example.test' })).field, 'email');
});

function d1Binding(sqlite) {
  return {
    prepare(sql) {
      return { bind(...params) {
        return {
          async run() { return { success: true, meta: { changes: Number(sqlite.run(sql, ...params).changes) } }; }, // real D1 result shape
          async first() { return sqlite.get(sql, ...params); },
          async all() { return { results: sqlite.all(sql, ...params) }; }
        };
      } };
    },
    async batch(statements) { for (const statement of statements) await statement.run(); return { success: true }; }
  };
}

function pages(html, status = 200) { return { fetch: async () => new Response(html, { status, headers: { 'Content-Type': 'text/html' } }) }; }

test('Worker composes published semantic HTML, preserves static fallback, and revalidates by ETag', async () => {
  const submitted = await repo.submit(input({ idempotencyKey: 'worker-key-123456' })); await repo.publish(submitted.id, 'פסקה ראשונה.\n\n- נקודה אחת');
  const staticHtml = '<html><body><main><!--ARTICLE_QA--></main></body></html>';
  globalThis.fetch = pages(staticHtml).fetch;
  const env = { AQA_ENABLED: 'true', AQA_PUBLIC_HOST: 'katya-alon.com', AQA_ORIGINS: 'https://katya-alon.com', AQA_D1_DATABASE_ID: '00000000-0000-4000-8000-000000000000', AQA_D1_DATABASE_NAME: 'katya-article-qa', DB: d1Binding(db), AQA_TOKEN_SECRET: 'test-salt', AQA_RATE_LIMIT_SALT: 'test-rate-salt' };
  const request = new Request('https://katya-alon.com/articles/organic-instagram-marketing/');
  const response = await worker.fetch(request, env); const html = await response.text();
  assert.equal(response.status, 200); assert.match(html, /id="question-/); assert.match(html, /פסקה ראשונה/); assert.match(html, /data-qa-vote="up"/); assert.doesNotMatch(html, /yael@example\.test/);
  const etag = response.headers.get('ETag'); assert.ok(etag);
  const cached = await worker.fetch(new Request(request, { headers: { 'If-None-Match': etag } }), env); assert.equal(cached.status, 304);
  const off = await worker.fetch(request, { AQA_ENABLED: 'false', AQA_PUBLIC_HOST: 'katya-alon.com' }); assert.equal(await off.text(), staticHtml);
});

test('Worker rejects unknown article paths without touching the origin and keeps API vote IDs explicit', async () => {
  globalThis.fetch = pages('unexpected').fetch;
  const env = { AQA_ENABLED: 'true', AQA_PUBLIC_HOST: 'katya-alon.com', AQA_ORIGINS: 'https://katya-alon.com', AQA_D1_DATABASE_ID: '00000000-0000-4000-8000-000000000000', AQA_D1_DATABASE_NAME: 'katya-article-qa', DB: d1Binding(db), AQA_TOKEN_SECRET: 'test-salt', AQA_RATE_LIMIT_SALT: 'test-rate-salt' };
  const unknown = await worker.fetch(new Request('https://katya-alon.com/articles/not-registered/'), env); assert.equal(unknown.status, 200); assert.equal(await unknown.text(), 'unexpected');
  const missingVote = await worker.fetch(new Request(`https://katya-alon.com/api/article-qa/${encodeURIComponent(article.articleId)}/vote`, { method: 'POST', body: '{}' }), env); assert.equal(missingVote.status, 404);
});

test('Worker tracks meaningful public timestamps in Article JSON-LD and sitemap only', async () => {
  const staticHtml = '<html><head><script data-x="1" type="application/ld+json">{"@context":"https://schema.org","@graph":[{"headline":"Test","@type":"Article"}]}</script></head><body><!--ARTICLE_QA--></body></html>';
  const otherArticle = ARTICLE_REGISTRY.find(item => item.locale === 'he' && item.articleId !== article.articleId);
  const staticSitemap = `<urlset><url><loc>${article.canonicalUrl}</loc></url><url><loc>${otherArticle.canonicalUrl}</loc></url><url><loc>https://katya-alon.com/</loc></url></urlset>`;
  let originHtml = staticHtml; let originSitemap = staticSitemap;
  const pagesOrigin = { fetch: async request => new Response(new URL(request.url).pathname === '/sitemap.xml' ? originSitemap : originHtml, { headers: { 'Content-Type': 'text/html' } }) };
  globalThis.fetch = pagesOrigin.fetch;
  const env = { AQA_ENABLED: 'true', AQA_PUBLIC_HOST: 'katya-alon.com', AQA_ORIGINS: 'https://katya-alon.com', AQA_D1_DATABASE_ID: '00000000-0000-4000-8000-000000000000', AQA_D1_DATABASE_NAME: 'katya-article-qa', DB: d1Binding(db), AQA_TOKEN_SECRET: 'test-salt', AQA_RATE_LIMIT_SALT: 'test-rate-salt' };
  const request = new Request(article.canonicalUrl);
  const before = await worker.fetch(request, env); const beforeHtml = await before.text(); const beforeJson = JSON.parse(beforeHtml.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/)[1]);
  assert.equal(beforeJson['@graph']?.some(item => item['@type'] === 'Article' && item.dateModified), false);

  const submitted = await repo.submit(input({ idempotencyKey: 'timestamp-key-123456' }));
  await repo.publish(submitted.id, 'תשובה ציבורית');
  db.run("UPDATE moderation_events SET created_at='2026-12-30T10:00:00.000Z' WHERE question_id=? AND event_type='publish'", submitted.id);
  const published = await worker.fetch(request, env); const publishedHtml = await published.text();
  const publishedJson = JSON.parse(publishedHtml.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/)[1]);
  assert.equal(publishedJson['@graph'].find(item => item['@type'] === 'Article').dateModified, '2026-12-30T10:00:00.000Z');
  const publishedSitemap = await (await worker.fetch(new Request('https://katya-alon.com/sitemap.xml'), env)).text();
  assert.match(publishedSitemap, new RegExp(`<loc>${article.canonicalUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}<\\/loc><lastmod>2026-12-30T10:00:00\\.000Z`));
  assert.doesNotMatch(publishedSitemap, new RegExp(`<loc>${otherArticle.canonicalUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}<\\/loc><lastmod>`));
  originHtml = staticHtml.replace('"@type":"Article"', '"@type":"Article","dateModified":"2026-12-30T11:00:00.000Z"');
  originSitemap = staticSitemap.replace('</loc></url><url>', '</loc><lastmod>2026-12-30T11:00:00.000Z</lastmod></url><url>');
  const later = await worker.fetch(request, env); const laterJson = JSON.parse((await later.text()).match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/)[1]);
  assert.equal(laterJson['@graph'].find(item => item['@type'] === 'Article').dateModified, '2026-12-30T11:00:00.000Z');
  const laterSitemap = await (await worker.fetch(new Request('https://katya-alon.com/sitemap.xml'), env)).text(); assert.match(laterSitemap, /2026-12-30T11:00:00\.000Z/);
  originHtml = staticHtml; originSitemap = staticSitemap;

  const modifiedBeforeVote = await repo.publicArticleModifiedAt(article.articleId, 'he');
  await repo.helpful(submitted.id, 'visitor-token-123456');
  assert.equal(await repo.publicArticleModifiedAt(article.articleId, 'he'), modifiedBeforeVote);
  const draft = await repo.submit(input({ idempotencyKey: 'timestamp-draft-123456' })); await repo.saveDraft(draft.id, 'טיוטה');
  assert.equal(await repo.publicArticleModifiedAt(article.articleId, 'he'), modifiedBeforeVote);

  await repo.publish(submitted.id, 'תשובה מעודכנת');
  db.run("UPDATE moderation_events SET created_at='2026-12-30T10:05:00.000Z' WHERE question_id=? AND event_type='publish' AND from_status='published'", submitted.id);
  const edited = await worker.fetch(request, env); const editedJson = JSON.parse((await edited.text()).match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/)[1]);
  assert.equal(editedJson['@graph'].find(item => item['@type'] === 'Article').dateModified, '2026-12-30T10:05:00.000Z');

  await repo.transition(submitted.id, 'unpublished');
  db.run("UPDATE moderation_events SET created_at='2026-12-30T10:10:00.000Z' WHERE question_id=? AND event_type='unpublished'", submitted.id);
  const removed = await worker.fetch(request, env); const removedJson = JSON.parse((await removed.text()).match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/)[1]);
  assert.equal(removedJson['@graph'].find(item => item['@type'] === 'Article').dateModified, '2026-12-30T10:10:00.000Z');
  const removedSitemap = await (await worker.fetch(new Request('https://katya-alon.com/sitemap.xml'), env)).text();
  assert.match(removedSitemap, /2026-12-30T10:10:00\.000Z/);
});
