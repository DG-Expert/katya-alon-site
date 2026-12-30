import { ARTICLE_REGISTRY } from './registry.js';

export const LIMITS = Object.freeze({ name: 100, email: 254, question: 4000, answer: 12000 });
export const PUBLIC_STATES = new Set(['published']);
const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const NAME = /^[\p{L}\p{M}][\p{L}\p{M}\s'’.-]*$/u;

export function validateSubmission(input, { consentVersion = '2026-12-v1', locale = 'he' } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return fail('body');
  const allowed = new Set(['articleId', 'locale', 'firstName', 'email', 'question', 'consent', 'consentVersion', 'idempotencyKey', 'website', 'challenge']);
  if (Object.keys(input).some(key => !allowed.has(key))) return fail('body');
  const firstName = clean(input.firstName);
  const email = clean(input.email).toLowerCase();
  const question = clean(input.question);
  const idempotencyKey = clean(input.idempotencyKey);
  if (!firstName || firstName.length > LIMITS.name || !NAME.test(firstName)) return fail('firstName');
  if (!email || email.length > LIMITS.email || !EMAIL.test(email) || email.includes('..')) return fail('email');
  if (!question || question.length > LIMITS.question || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/u.test(question)) return fail('question');
  if (input.consent !== true) return fail('consent');
  if (clean(input.consentVersion) !== consentVersion) return fail('consentVersion');
  if (input.website !== '') return fail('bot');
  if (!/^[a-zA-Z0-9_-]{16,128}$/.test(idempotencyKey)) return fail('idempotencyKey');
  if (!['he', 'en', 'ru'].includes(input.locale || locale)) return fail('locale');
  const selectedLocale = input.locale || locale;
  const article = ARTICLE_REGISTRY.find(item => item.articleId === input.articleId && item.locale === selectedLocale && item.enabled);
  if (!article) return fail('articleId');
  return { ok: true, value: { article, firstName, email, question, idempotencyKey, consentVersion, locale: selectedLocale } };
}

function clean(value) { return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : ''; }
function fail(field) { return { ok: false, field }; }
export function now() { return new Date().toISOString(); }
const hmacHex = async (secret, value) => [...new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), new TextEncoder().encode(value)))].map(byte => byte.toString(16).padStart(2, '0')).join('');
export function digestToken(secret, questionId, token) { return hmacHex(secret, `${questionId}:${token}`); }
export function randomId() { return crypto.randomUUID(); }
export function safePublic(row) { return { id: row.question_id, articleId: row.article_id, locale: row.locale, firstName: row.first_name, question: row.question_text, answer: row.answer_text, receivedAt: row.received_at, publishedAt: row.published_at, modifiedAt: row.modified_at, helpfulCount: row.helpful_count }; }
export function escapeHtml(value) { return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

export class ArticleQaRepository {
  constructor(db, { tokenSecret = 'local-test-only' } = {}) { this.db = db; this.tokenSecret = tokenSecret; }

  async syncRegistry(registry = ARTICLE_REGISTRY) {
    for (const a of registry) await this.db.run('INSERT INTO article_registry(article_id,locale,slug,title,canonical_url,source_version,enabled) VALUES(?,?,?,?,?,?,?) ON CONFLICT(article_id,locale) DO UPDATE SET title=excluded.title,canonical_url=excluded.canonical_url,source_version=excluded.source_version,enabled=excluded.enabled', a.articleId, a.locale, a.slug, a.title, a.canonicalUrl, a.sourceVersion, a.enabled ? 1 : 0);
  }

  async submit(input, options = {}) {
    const checked = validateSubmission(input, options);
    if (!checked.ok) return checked;
    const v = checked.value;
    const existing = await this.db.get('SELECT id,status FROM questions WHERE idempotency_key=?', v.idempotencyKey);
    if (existing) return { ok: true, replay: true, id: existing.id, status: existing.status };
    const id = randomId(); const timestamp = now();
    const write = async d => {
      await d.run('INSERT INTO questions(id,article_id,locale,first_name,email,question_text,consent_version,consented_at,received_at,updated_at,status,idempotency_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id, v.article.articleId, v.locale, v.firstName, v.email, v.question, v.consentVersion, timestamp, timestamp, timestamp, 'pending', v.idempotencyKey);
      await d.run('INSERT INTO moderation_events(question_id,event_type,from_status,to_status,actor,created_at) VALUES(?,?,?,?,?,?)', id, 'submitted', null, 'pending', 'public', timestamp);
      await d.run('INSERT INTO notifications(id,question_id,recipient,kind,state,available_at,idempotency_key) VALUES(?,?,?,?,?,?,?)', randomId(), id, 'ariel', 'new_question', 'pending', timestamp, `${id}:ariel:new_question`);
      await d.run('INSERT INTO notifications(id,question_id,recipient,kind,state,available_at,idempotency_key) VALUES(?,?,?,?,?,?,?)', randomId(), id, 'katya', 'new_question', 'pending', timestamp, `${id}:katya:new_question`);
    };
    if (this.db.transaction) await this.db.transaction(write); else await write(this.db);
    return { ok: true, replay: false, id, status: 'pending' };
  }

  async listPublic(articleId, locale = 'he', limit = 20) {
    if (!ARTICLE_REGISTRY.some(a => a.articleId === articleId && a.locale === locale && a.enabled)) return [];
    const rows = await this.db.all('SELECT question_id,article_id,locale,first_name,question_text,answer_text,received_at,published_at,modified_at,helpful_count FROM public_questions WHERE article_id=? AND locale=? ORDER BY published_at DESC, question_id DESC LIMIT ?', articleId, locale, Math.min(Math.max(Number(limit) || 20, 1), 50));
    return rows.map(safePublic);
  }

  async listAdmin({ search = '', status = '', articleId = '', from = '', to = '', sort = 'received', limit = 100 } = {}) {
    const clauses = []; const params = [];
    if (search) { clauses.push('(q.first_name LIKE ? OR q.id LIKE ? OR q.question_text LIKE ?)'); params.push(`%${search}%`, `%${search}%`, `%${search}%`); }
    if (status) { clauses.push('q.status=?'); params.push(status); }
    if (articleId) { clauses.push('q.article_id=?'); params.push(articleId); }
    if (from) { clauses.push('q.received_at>=?'); params.push(from); }
    if (to) { clauses.push('q.received_at<?'); params.push(to); }
    const order = sort === 'activity' ? 'q.updated_at DESC' : 'q.received_at DESC';
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await this.db.all(`SELECT q.id,q.article_id,q.locale,q.first_name,q.email,q.question_text,q.status,q.received_at,q.updated_at,q.version,a.answer_text,ar.title,ar.canonical_url FROM questions q LEFT JOIN answers a ON a.question_id=q.id JOIN article_registry ar ON ar.article_id=q.article_id AND ar.locale=q.locale ${where} ORDER BY ${order},q.id DESC LIMIT ?`, ...params, Math.min(Math.max(Number(limit) || 100, 1), 250));
    return rows.map(row => ({ ...row, email: row.email, question: row.question_text, answer: row.answer_text || '' }));
  }

  async stats() {
    const counts = await this.db.all('SELECT status,COUNT(*) AS count FROM questions GROUP BY status');
    const total = counts.reduce((n, row) => n + Number(row.count), 0);
    const week = await this.db.get("SELECT COUNT(*) AS count FROM questions WHERE received_at >= datetime('now','-7 days')");
    const month = await this.db.get("SELECT COUNT(*) AS count FROM questions WHERE received_at >= datetime('now','-30 days')");
    const top = await this.db.all('SELECT article_id,locale,COUNT(*) AS count FROM questions GROUP BY article_id,locale ORDER BY count DESC LIMIT 5');
    const helpful = await this.db.all('SELECT article_id,locale,SUM(helpful_count) AS count FROM public_questions GROUP BY article_id,locale ORDER BY count DESC LIMIT 5');
    const failures = await this.db.get("SELECT COUNT(*) AS count FROM notifications WHERE state='failed'");
    return { total, counts: Object.fromEntries(counts.map(row => [row.status, Number(row.count)])), week: Number(week?.count || 0), month: Number(month?.count || 0), top, helpful, failures: Number(failures?.count || 0) };
  }

  async retryNotification(id) {
    const result = await this.db.run("UPDATE notifications SET state='pending',available_at=?,claimed_until=NULL WHERE id=? AND state='failed'", now(), id);
    if (!result.changes) throw new Error('not_found');
    return { ok: true };
  }

  async saveDraft(id, answerText, expectedVersion = null, actor = 'ariel') {
    const answer = clean(answerText);
    if (answer.length > LIMITS.answer || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/u.test(answer)) throw new Error('invalid_answer');
    const row = await this.db.get('SELECT status,version FROM questions WHERE id=?', id); if (!row) throw new Error('not_found');
    if (expectedVersion !== null && Number(expectedVersion) !== row.version) throw new Error('stale_version');
    const timestamp = now();
    const write = async d => {
      await d.run('INSERT INTO answers(question_id,answer_text,answered_at,updated_at) VALUES(?,?,?,?) ON CONFLICT(question_id) DO UPDATE SET answer_text=excluded.answer_text,updated_at=excluded.updated_at,version=answers.version+1', id, answer, timestamp, timestamp);
      await d.run('UPDATE questions SET status=?,updated_at=?,version=version+1 WHERE id=? AND version=?', 'draft', timestamp, id, row.version);
      await d.run('INSERT INTO moderation_events(question_id,event_type,from_status,to_status,actor,created_at) VALUES(?,?,?,?,?,?)', id, 'draft_saved', row.status, 'draft', actor, timestamp);
    };
    if (this.db.transaction) await this.db.transaction(write); else await write(this.db);
    return { ok: true, version: row.version + 1 };
  }

  async redact(id, firstName, questionText, actor = 'ariel') {
    const name = clean(firstName); const question = clean(questionText);
    if (!NAME.test(name) || name.length > LIMITS.name || !question || question.length > LIMITS.question || /[<>\u0000-\u001f\u007f]/u.test(question)) throw new Error('invalid_redaction');
    const row = await this.db.get('SELECT status FROM questions WHERE id=?', id); if (!row) throw new Error('not_found');
    const timestamp = now();
    await this.db.run('UPDATE questions SET first_name=?,question_text=?,updated_at=?,version=version+1 WHERE id=?', name, question, timestamp, id);
    await this.db.run('UPDATE public_questions SET first_name=?,question_text=?,modified_at=? WHERE question_id=?', name, question, timestamp, id);
    await this.db.run('INSERT INTO moderation_events(question_id,event_type,from_status,to_status,actor,created_at,note) VALUES(?,?,?,?,?,?,?)', id, 'redact', row.status, row.status, actor, timestamp, 'public text redacted');
  }

  async publish(id, answerText, actor = 'ariel', expectedVersion = null) {
    const answer = clean(answerText);
    if (!answer || answer.length > LIMITS.answer || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(answer)) throw new Error('invalid_answer');
    const row = await this.db.get('SELECT * FROM questions WHERE id=?', id);
    if (!row || ['erased', 'spam', 'rejected'].includes(row.status)) throw new Error('question_not_publishable');
    if (expectedVersion !== null && Number(expectedVersion) !== row.version) throw new Error('stale_version');
    const timestamp = now();
    const write = async d => {
      await d.run('INSERT INTO answers(question_id,answer_text,answered_at,updated_at) VALUES(?,?,?,?) ON CONFLICT(question_id) DO UPDATE SET answer_text=excluded.answer_text,updated_at=excluded.updated_at,version=answers.version+1', id, answer, timestamp, timestamp);
      await d.run('UPDATE questions SET status=?,updated_at=?,version=version+1 WHERE id=?', 'published', timestamp, id);
      await d.run('INSERT INTO public_questions(question_id,article_id,locale,first_name,question_text,answer_text,received_at,published_at,modified_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(question_id) DO UPDATE SET answer_text=excluded.answer_text,modified_at=excluded.modified_at,first_name=excluded.first_name,question_text=excluded.question_text', id, row.article_id, row.locale, row.first_name, row.question_text, answer, row.received_at, timestamp, timestamp);
      await d.run('DELETE FROM public_tombstones WHERE question_id=?', id);
      await d.run('INSERT INTO moderation_events(question_id,event_type,from_status,to_status,actor,created_at) VALUES(?,?,?,?,?,?)', id, 'publish', row.status, 'published', actor, timestamp);
      await d.run('INSERT OR IGNORE INTO notifications(id,question_id,recipient,kind,state,available_at,idempotency_key) VALUES(?,?,?,?,?,?,?)', randomId(), id, 'visitor', 'first_publication', 'pending', timestamp, `${id}:visitor:first_publication`);
    };
    if (this.db.transaction) await this.db.transaction(write); else await write(this.db);
    return { ok: true, id, status: 'published' };
  }

  async transition(id, status, actor = 'ariel', expectedVersion = null) {
    if (!['draft','unpublished','rejected','spam','erasure_pending'].includes(status)) throw new Error('invalid_transition');
    const row = await this.db.get('SELECT status,version FROM questions WHERE id=?', id); if (!row) throw new Error('not_found');
    if (expectedVersion !== null && Number(expectedVersion) !== row.version) throw new Error('stale_version');
    const timestamp = now();
    const publicRow = await this.db.get('SELECT article_id,locale FROM questions WHERE id=?', id);
    const write = async d => {
      await d.run('UPDATE questions SET status=?,updated_at=?,version=version+1 WHERE id=? AND version=?', status, timestamp, id, row.version);
      if (status !== 'draft') {
        await d.run('DELETE FROM public_questions WHERE question_id=?', id);
        await d.run('INSERT OR REPLACE INTO public_tombstones(question_id,article_id,locale,removed_at,reason) VALUES(?,?,?,?,?)', id, publicRow.article_id, publicRow.locale, timestamp, status);
        await d.run("UPDATE notifications SET state='failed',claimed_until=NULL,last_error='stale_status' WHERE question_id=? AND recipient='visitor' AND state IN ('pending','processing')", id);
      }
      if (status === 'erasure_pending') await d.run('INSERT OR REPLACE INTO deletion_tombstones(question_id,deleted_at,reason) VALUES(?,?,?)', id, timestamp, 'confirmed_erasure');
      await d.run('INSERT INTO moderation_events(question_id,event_type,from_status,to_status,actor,created_at) VALUES(?,?,?,?,?,?)', id, status, row.status, status, actor, timestamp);
    };
    if (this.db.transaction) await this.db.transaction(write); else await write(this.db);
  }

  async erase(id, actor = 'ariel') {
    const row = await this.db.get('SELECT status,article_id,locale FROM questions WHERE id=?', id);
    if (!row || row.status !== 'erasure_pending') throw new Error('erase_confirmation_required');
    const timestamp = now();
    const write = async d => {
      await d.run('INSERT OR REPLACE INTO deletion_tombstones(question_id,deleted_at,reason) VALUES(?,?,?)', id, timestamp, 'confirmed_erasure');
      await d.run('DELETE FROM public_questions WHERE question_id=?', id); await d.run('INSERT OR REPLACE INTO public_tombstones(question_id,article_id,locale,removed_at,reason) VALUES(?,?,?,?,?)', id, row.article_id, row.locale, timestamp, 'erased'); await d.run('DELETE FROM answers WHERE question_id=?', id); await d.run('DELETE FROM helpful_votes WHERE question_id=?', id); await d.run('DELETE FROM notifications WHERE question_id=?', id);
      await d.run('UPDATE questions SET first_name=?,email=?,question_text=?,status=?,updated_at=?,version=version+1 WHERE id=?', '[erased]', '', '[erased]', 'erased', timestamp, id);
      await d.run('INSERT INTO moderation_events(question_id,event_type,from_status,to_status,actor,created_at,note) VALUES(?,?,?,?,?,?,?)', id, 'erase', row.status, 'erased', actor, timestamp, 'confirmed erasure');
    };
    if (this.db.transaction) await this.db.transaction(write); else await write(this.db);
  }

  async helpful(id, token) {
    if (typeof token !== 'string' || token.length < 16 || token.length > 256) throw new Error('invalid_vote_token');
    const digest = await digestToken(this.tokenSecret, id, token); const timestamp = now();
    const result = await this.db.run('INSERT OR IGNORE INTO helpful_votes(question_id,token_digest,created_at) VALUES(?,?,?)', id, digest, timestamp);
    if (result.changes) await this.db.run('UPDATE public_questions SET helpful_count=helpful_count+1,modified_at=? WHERE question_id=?', timestamp, id);
    const row = await this.db.get('SELECT helpful_count FROM public_questions WHERE question_id=?', id);
    if (!row) throw new Error('not_found');
    return { ok: true, counted: Boolean(result.changes), helpfulCount: row.helpful_count };
  }
}
