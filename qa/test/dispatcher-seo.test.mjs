import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { openSqlite } from '../src/db.js';
import { renderQaSection } from '../src/public-html.js';
import { ArticleQaRepository } from '../src/domain.js';
import { createTransports, FakeTransport, GasTransport, NotificationDispatcher, publicReadVerifier } from '../src/notifications.js';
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

// ---- Apps Script MailApp provider: the real qa/mail-gas/Code.gs runs against fake Google services. ----
const GAS_SECRET = 'synthetic-gas-secret-'.padEnd(48, 'x');
const GAS_URL = 'https://script.google.com/macros/s/synthetic-deployment/exec';

function fakeGas({ quota = 100 } = {}) {
  const gas = { quota, mails: [], sendError: null, dropResponse: false, requests: [] };
  const props = new Map([['AQA_MAIL_GAS_SECRET', GAS_SECRET], ['AQA_ARIEL_TO', 'ariel@example.test'], ['AQA_KATYA_TO', 'katya@example.test']]);
  const cache = new Map();
  const context = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v), deleteProperty: k => props.delete(k), getProperties: () => Object.fromEntries(props) }) },
    CacheService: { getScriptCache: () => ({ get: k => cache.get(k) ?? null, put: (k, v) => cache.set(k, v) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    MailApp: { getRemainingDailyQuota: () => gas.quota, sendEmail: mail => { if (gas.sendError) throw new Error(gas.sendError); gas.quota--; gas.mails.push(mail); } },
    Utilities: { Charset: { UTF_8: 'utf8' }, computeHmacSha256Signature: (value, key) => [...new Int8Array(createHmac('sha256', key).update(value, 'utf8').digest())] },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: text => ({ setMimeType: () => text }) }
  });
  vm.runInContext(readFileSync(new URL('../mail-gas/Code.gs', import.meta.url), 'utf8'), context);
  gas.post = body => JSON.parse(context.doPost({ postData: { contents: body } }));
  gas.fetch = async (_url, options) => {
    gas.requests.push(options.body);
    const result = gas.post(options.body);
    if (gas.dropResponse && result.status === 'sent') throw new Error('timeout');
    return new Response(JSON.stringify(result));
  };
  gas.props = props;
  return gas;
}

async function gasFixture({ quota, publish = false, answer = 'תשובה *מודגשת* מאושרת', clockStart = Date.now() + 1000 } = {}) {
  const db = openSqlite(); const repo = new ArticleQaRepository(db); await repo.syncRegistry();
  const { id } = await repo.submit(input(ARTICLE_REGISTRY[0], 'gas-key-1234567890'));
  if (publish) await repo.publish(id, answer);
  const gas = fakeGas({ quota }); let now = clockStart; const clock = { now: () => now };
  // Signature timestamps use real time, as the script checks them against its own clock.
  const transport = new GasTransport({ url: GAS_URL, secret: GAS_SECRET, fetchImpl: gas.fetch });
  const dispatcher = new NotificationDispatcher(db, { transports: { ariel: transport, katya: transport, visitor: transport, recipients: {} }, publicVerifier: async () => true, baseUrl: 'https://katya-alon.com', clock });
  const rows = () => db.all('SELECT recipient,state,attempts,last_error,ambiguous_until FROM notifications ORDER BY recipient');
  return { db, repo, id, gas, dispatcher, transport, rows, advance: ms => { now += ms; } };
}

test('gas: signed delivery reaches fixed internal recipients and the validated visitor', async () => {
  const f = await gasFixture({ publish: true });
  assert.equal((await f.dispatcher.dispatchAvailable(10)).processed, 3);
  assert.deepEqual(f.gas.mails.map(m => m.to).sort(), ['ariel@example.test', 'katya@example.test', 'yael@example.test']);
  assert.ok(f.rows().every(r => r.state === 'sent'));
  const byRecipient = Object.fromEntries(f.gas.mails.map(m => [m.to, m.htmlBody]));
  assert.doesNotMatch(byRecipient['katya@example.test'], /yael@|127\.0\.0\.1/);
  assert.doesNotMatch(byRecipient['ariel@example.test'], /katya-alon\.comhttps/);
  assert.doesNotMatch([...f.gas.props].filter(([k]) => k.startsWith('m:')).join(), /@/);
  f.db.close();
});

test('gas: quota depletion defers without spending attempts and resumes when quota returns', async () => {
  const f = await gasFixture({ publish: true, quota: 1 });
  assert.equal((await f.dispatcher.dispatchAvailable(10)).quotaDeferred, true);
  assert.equal(f.gas.mails.length, 1);
  for (let day = 0; day < 8; day++) { f.advance(11 * 60_000); assert.equal((await f.dispatcher.dispatchAvailable(10)).quotaDeferred, true); }
  const waiting = f.rows().filter(r => r.state === 'pending');
  assert.equal(waiting.length, 2); assert.ok(waiting.every(r => r.attempts === 0 && r.last_error === 'quota_deferred'));
  // A newer question must not overtake the deferred jobs.
  const newer = await f.repo.submit({ ...input(ARTICLE_REGISTRY[0], 'gas-newer-123456789'), email: 'newer@example.test' });
  f.gas.quota = 2; f.advance(11 * 60_000); await f.dispatcher.dispatchAvailable(10);
  assert.equal(f.gas.mails.length, 3);
  assert.equal(f.db.get("SELECT COUNT(*) AS n FROM notifications WHERE question_id=? AND state='sent'", f.id).n, 3);
  assert.equal(f.db.get("SELECT COUNT(*) AS n FROM notifications WHERE question_id=? AND state='pending'", newer.id).n, 2);
  f.db.close();
});

test('gas: a daily-limit exception is deferred, any other send error needs manual review', async () => {
  const f = await gasFixture();
  f.gas.sendError = 'Service invoked too many times for one day: email.';
  assert.equal((await f.dispatcher.dispatchAvailable(10)).quotaDeferred, true);
  assert.ok(f.rows().every(r => r.state === 'pending' && r.attempts === 0));
  f.gas.sendError = 'Internal error'; f.advance(11 * 60_000); await f.dispatcher.dispatchAvailable(10);
  assert.ok(f.rows().every(r => r.state === 'failed' && r.last_error === 'ambiguous_provider_failure' && r.ambiguous_until));
  await assert.rejects(() => f.repo.retryNotification(f.db.get('SELECT id FROM notifications LIMIT 1').id), /not_found/);
  assert.equal((await f.repo.listAdmin())[0].failed_notification_ids, null);
  f.db.close();
});

test('gas: lost responses and expired leases never send twice', async () => {
  const f = await gasFixture();
  f.gas.dropResponse = true; await f.dispatcher.dispatchAvailable(10);
  assert.ok(f.rows().every(r => r.state === 'pending' && r.last_error === 'gas_unreachable'));
  f.gas.dropResponse = false; f.advance(2 * 60_000); await f.dispatcher.dispatchAvailable(10);
  assert.ok(f.rows().every(r => r.state === 'sent')); assert.equal(f.gas.mails.length, 2);
  // Process died after the send and before the database write.
  f.db.run("UPDATE notifications SET state='processing', claimed_until=?", new Date(Date.now() - 1000).toISOString());
  f.advance(60_000); await f.dispatcher.dispatchAvailable(10);
  assert.ok(f.rows().every(r => r.state === 'sent')); assert.equal(f.gas.mails.length, 2);
  f.db.close();
});

test('gas: overlapping dispatchers send each job once', async () => {
  const f = await gasFixture({ publish: true });
  await Promise.all([f.dispatcher.dispatchAvailable(10), f.dispatcher.dispatchAvailable(10)]);
  assert.equal(f.gas.mails.length, 3);
  f.db.close();
});

test('gas: replayed, forged, stale and badly addressed requests send nothing', async () => {
  const f = await gasFixture();
  const sign = (data, { ts = Date.now(), secret = GAS_SECRET } = {}) => {
    const nonce = crypto.randomUUID(); const payload = JSON.stringify(data);
    return JSON.stringify({ ts, nonce, payload, sig: createHmac('sha256', secret).update(`${ts}.${nonce}.${payload}`).digest('hex') });
  };
  const send = { action: 'send', key: 'synthetic:key:1', recipient: 'visitor', to: 'a@example.test', subject: 's', html: '<p>h</p>' };
  assert.equal(f.gas.post(sign(send, { secret: 'wrong'.repeat(10) })).code, 'unauthorized');
  assert.equal(f.gas.post(sign(send, { ts: Date.now() - 6 * 60_000 })).code, 'stale_timestamp');
  assert.equal(f.gas.post(sign({ ...send, to: 'a@example.test,b@example.test' })).code, 'invalid_recipient');
  assert.equal(f.gas.post(sign({ ...send, subject: 's\r\nBcc: x' })).code, 'bad_request');
  assert.equal(f.gas.mails.length, 0);
  const good = sign({ ...send, recipient: 'ariel', to: 'attacker@example.test' });
  assert.equal(f.gas.post(good).status, 'sent'); assert.equal(f.gas.post(good).code, 'replay');
  assert.equal(f.gas.post(sign({ ...send, recipient: 'ariel' })).status, 'sent');
  assert.deepEqual(f.gas.mails.map(m => m.to), ['ariel@example.test']);
  f.db.close();
});

test('gas: a broken setup blocks the run without touching any job', async () => {
  const f = await gasFixture(); f.gas.props.set('AQA_MAIL_GAS_SECRET', 'other'.repeat(10));
  assert.equal((await f.dispatcher.dispatchAvailable(10)).blocked, 'gas_unauthorized');
  assert.ok(f.rows().every(r => r.state === 'pending' && r.attempts === 0 && r.last_error === ''));
  f.db.close();
});

test('gas: the visitor is gated on verified publication of the rendered answer', async () => {
  const f = await gasFixture({ publish: true });
  const page = body => async () => new Response(body);
  const job = { canonical_url: ARTICLE_REGISTRY[0].canonicalUrl, question_id: f.id, answer_text: 'תשובה *מודגשת* מאושרת' };
  const rendered = renderQaSection({ articleId: ARTICLE_REGISTRY[0].articleId, locale: 'he', items: [{ id: f.id, firstName: 'א', question: 'ש', answer: job.answer_text, publishedAt: '2026-12-31T00:00:00.000Z' }] });
  assert.equal(await publicReadVerifier(job, { baseUrl: 'https://katya-alon.com', fetchImpl: page(rendered) }), true);
  f.dispatcher.publicVerifier = async () => false;
  for (let i = 0; i < 6; i++) { await f.dispatcher.dispatchAvailable(10); f.advance(61_000); }
  const visitor = f.rows().find(r => r.recipient === 'visitor');
  assert.equal(visitor.state, 'pending'); assert.equal(visitor.attempts, 0);
  assert.equal(f.gas.mails.some(m => m.to === 'yael@example.test'), false);
  f.db.close();
});

test('mail provider selection is explicit with no fallback', () => {
  const env = { AQA_MAIL_ENABLED: 'true', AQA_GAS_URL: GAS_URL, AQA_GAS_SECRET: GAS_SECRET };
  assert.throws(() => createTransports(env), /mail_provider_required/);
  assert.ok(createTransports({ ...env, AQA_MAIL_PROVIDER: 'gas' }).visitor instanceof GasTransport);
  assert.throws(() => createTransports({ ...env, AQA_MAIL_PROVIDER: 'gas', AQA_GAS_URL: 'https://evil.example/exec' }), /gas_configuration_required/);
  assert.throws(() => createTransports({ ...env, AQA_MAIL_PROVIDER: 'resend' }), /recipient_configuration_required/);
});

test('service templates use the stable checkout and do not enable sending by themselves', () => {
  const unit = name => readFileSync(new URL(`../dashboard/${name}`, import.meta.url), 'utf8');
  for (const name of ['article-qa-dashboard.service', 'article-qa-dispatcher.service']) assert.doesNotMatch(unit(name), /codex-worktrees/);
  assert.match(unit('article-qa-dispatcher.service'), /dispatcher\.env/);
  assert.doesNotMatch(unit('article-qa-dispatcher.service'), /^Environment=/m);
});
