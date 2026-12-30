import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openSqlite } from '../src/db.js';
import { ArticleQaRepository } from '../src/domain.js';
import { FakeTransport, NotificationDispatcher, publicReadVerifier } from '../src/notifications.js';
import { SeoDeltaReader } from '../src/seo-delta.js';
import { ARTICLE_REGISTRY } from '../src/registry.js';

const input = (article, key) => ({ articleId: article.articleId, locale: article.locale, firstName: 'יעל', email: 'yael@example.test', question: 'איך מתחילים?', consent: true, consentVersion: '2026-12-v1', idempotencyKey: key, website: '' });

test('dispatcher leases independently, sends safe recipient-specific payloads, and is disabled by default', async () => {
  const db = openSqlite(); const repo = new ArticleQaRepository(db); const article = ARTICLE_REGISTRY[0]; await repo.syncRegistry(); const submitted = await repo.submit(input(article, 'dispatch-key-123456'));
  const ariel = new FakeTransport(); const katya = new FakeTransport(); const dispatcher = new NotificationDispatcher(db, { transports: { ariel, katya }, baseUrl: 'https://katya-alon.com' });
  assert.deepEqual(await new NotificationDispatcher(db, {}).dispatchAvailable(), { processed: 0, disabled: true });
  assert.equal((await dispatcher.dispatchAvailable(1)).processed, 1); assert.equal(ariel.sent.length, 1); assert.match(ariel.sent[0].message.html, /127\.0\.0\.1:18787\/#question-/); assert.equal(ariel.sent[0].message.to, undefined);
  assert.equal((await dispatcher.dispatchAvailable(1)).processed, 1); assert.equal(katya.sent[0].message.html.includes('127.0.0.1'), false); assert.equal(db.get("SELECT COUNT(*) AS n FROM notifications WHERE state='sent'").n, 2);
  db.close();
});

test('visitor dispatch requires a live public anchor and answer, and ambiguous failures do not retry', async () => {
  const db = openSqlite(); const repo = new ArticleQaRepository(db); const article = ARTICLE_REGISTRY[0]; await repo.syncRegistry(); const submitted = await repo.submit(input(article, 'visitor-key-123456')); await repo.publish(submitted.id, 'תשובה מאושרת');
  const visitor = new FakeTransport({ fail: true, ambiguous: true }); const dispatcher = new NotificationDispatcher(db, { transports: { visitor }, publicVerifier: async job => job.question_id === submitted.id });
  await dispatcher.dispatchAvailable(3); const row = db.get("SELECT state,last_error,ambiguous_until FROM notifications WHERE recipient='visitor'"); assert.equal(row.state, 'failed'); assert.equal(row.last_error, 'ambiguous_provider_failure'); assert.ok(row.ambiguous_until); db.close();
});

test('temporary public delay stays pending and ambiguous jobs reject dashboard retry', async () => {
  const db = openSqlite(); const repo = new ArticleQaRepository(db); const article = ARTICLE_REGISTRY[0]; await repo.syncRegistry(); const submitted = await repo.submit(input(article, 'delay-key-123456')); await repo.publish(submitted.id, 'תשובה זמנית');
  const dispatcher = new NotificationDispatcher(db, { transports: { visitor: new FakeTransport() }, publicVerifier: async () => false });
  await dispatcher.dispatchAvailable(3); const pending = db.get("SELECT state,last_error FROM notifications WHERE recipient='visitor'"); assert.equal(pending.state, 'pending'); assert.equal(pending.last_error, 'public_verification_pending');
  const ambiguous = new FakeTransport({ fail: true, ambiguous: true }); const retryDispatcher = new NotificationDispatcher(db, { transports: { visitor: ambiguous }, publicVerifier: async () => true });
  db.run("UPDATE notifications SET available_at=datetime('now','-1 minute') WHERE recipient='visitor'"); await retryDispatcher.dispatchAvailable(1);
  await assert.rejects(() => repo.retryNotification(db.get("SELECT id FROM notifications WHERE recipient='visitor'").id), /not_found/); db.close();
});

test('public verification fetches only the configured canonical article origin', async () => {
  let calls = 0; const fetchImpl = async () => { calls++; return new Response('<article id="question-q1">approved</article>'); };
  const job = { canonical_url: 'https://katya-alon.com/articles/organic-instagram-marketing/', question_id: 'q1', answer_text: 'approved' };
  assert.equal(await publicReadVerifier(job, { baseUrl: 'https://other.example', fetchImpl }), false); assert.equal(calls, 0);
  assert.equal(await publicReadVerifier(job, { baseUrl: 'https://katya-alon.com', fetchImpl }), true); assert.equal(calls, 1);
  assert.equal(await publicReadVerifier({ ...job, canonical_url: 'https://katya-alon.com/private/question/' }, { baseUrl: 'https://katya-alon.com', fetchImpl }), false); assert.equal(calls, 1);
});

test('visitor edit during verification is deferred instead of sending stale text', async () => {
  const db = openSqlite(); const repo = new ArticleQaRepository(db); const article = ARTICLE_REGISTRY[0]; await repo.syncRegistry(); const submitted = await repo.submit(input(article, 'edit-race-key-123456')); await repo.publish(submitted.id, 'ישן');
  const visitor = new FakeTransport(); const dispatcher = new NotificationDispatcher(db, { transports: { visitor }, publicVerifier: async () => { db.run('UPDATE answers SET answer_text=? WHERE question_id=?', 'חדש', submitted.id); return true; } });
  await dispatcher.dispatchAvailable(3); const row = db.get("SELECT state,last_error FROM notifications WHERE recipient='visitor'"); assert.equal(row.state, 'pending'); assert.equal(row.last_error, 'public_verification_pending'); assert.equal(visitor.sent.length, 0); db.close();
});

test('SEO delta is read-only, cursor-stable, includes counts and text-free removals', async () => {
  const db = openSqlite(); const repo = new ArticleQaRepository(db); const article = ARTICLE_REGISTRY[0]; await repo.syncRegistry(); const submitted = await repo.submit(input(article, 'seo-key-12345678')); await repo.publish(submitted.id, 'תשובת SEO');
  const reader = new SeoDeltaReader({ get: (...args) => db.get(...args), all: (...args) => db.all(...args) }); const first = await reader.read(); assert.equal(first.items[0].answer, 'תשובת SEO'); assert.equal(first.items[0].email, undefined); assert.equal(await reader.read({ cursor: first.nextCursor }).then(x => x.items.length), 0);
  await repo.transition(submitted.id, 'unpublished'); const removed = await reader.read({ cursor: '' }); assert.equal(removed.removals.at(-1).id, submitted.id); assert.equal(Object.hasOwn(removed.removals.at(-1), 'question'), false); await assert.rejects(async () => new SeoDeltaReader(db), /readonly_adapter_required/); db.close();
});
