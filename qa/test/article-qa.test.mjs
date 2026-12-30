import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { openSqlite } from '../src/db.js';
import { ArticleQaRepository, validateSubmission } from '../src/domain.js';
import { SaltedRateLimiter } from '../src/rate-limit.js';
import { ARTICLE_REGISTRY } from '../src/registry.js';
import { OutboundD1Adapter } from '../src/db.js';

let db; let repo; const article = ARTICLE_REGISTRY.find(a => a.locale === 'he'); const other = ARTICLE_REGISTRY.find(a => a.locale === 'he' && a.articleId !== article.articleId);
const input = extra => ({ articleId: article.articleId, locale: 'he', firstName: 'יעל כהן', email: 'yael@example.test', question: 'איך מתחילים?', consent: true, consentVersion: '2026-12-v1', idempotencyKey: 'fixed-key-123456', website: '', ...extra });
beforeEach(async () => { db = openSqlite(); repo = new ArticleQaRepository(db, { tokenSecret: 'test-salt' }); await repo.syncRegistry(); });
afterEach(() => db.close());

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
  assert.deepEqual(await repo.helpful(a.id, 'visitor-token-123456'), { ok: true, counted: true, helpfulCount: 1 });
  assert.deepEqual(await repo.helpful(a.id, 'visitor-token-123456'), { ok: true, counted: false, helpfulCount: 1 });
  assert.equal(db.get('SELECT token_digest FROM helpful_votes').token_digest.includes('visitor-token'), false);
});

test('rate limiting stores only a salted digest and rejects missing platform identity', () => {
  const limiter = new SaltedRateLimiter({ salt: 'salt', limit: 2, clock: { now: () => 10 } });
  assert.equal(limiter.allow(null), false); assert.equal(limiter.allow('cf:203.0.113.9'), true); assert.equal(limiter.allow('cf:203.0.113.9'), true); assert.equal(limiter.allow('cf:203.0.113.9'), false);
  assert.equal([...limiter.buckets.keys()][0].includes('203.0.113.9'), false);
});

test('dashboard outbound adapter exposes only named operations', async () => {
  const adapter = new OutboundD1Adapter({ query: async (operation, params) => ({ operation, params }) }, ['listQuestions']);
  assert.deepEqual(await adapter.query('listQuestions', ['he']), { operation: 'listQuestions', params: ['he'] });
  await assert.rejects(() => adapter.query('DROP TABLE questions'), /operation_not_allowed/);
});

test('validation rejects unknown fields and malformed names/email', () => {
  assert.equal(validateSubmission(input({ extra: 'x' })).field, 'body');
  assert.equal(validateSubmission(input({ firstName: '<img>' })).field, 'firstName');
  assert.equal(validateSubmission(input({ email: 'x\n@example.test' })).field, 'email');
});
