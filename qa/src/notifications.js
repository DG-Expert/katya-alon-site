import { now, escapeHtml } from './domain.js';

const RETRY_DELAYS = [60_000, 300_000, 1_800_000, 7_200_000];
const RESEND_IDEMPOTENCY_WINDOW = 24 * 60 * 60 * 1000;
const MAILBOX = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+$/;

export class FakeTransport {
  constructor({ fail = false, ambiguous = false } = {}) { this.fail = fail; this.ambiguous = ambiguous; this.sent = []; }
  async send(message, options) {
    if (this.fail) throw Object.assign(new Error('fake_provider_failure'), { ambiguous: this.ambiguous });
    this.sent.push({ message, idempotencyKey: options.idempotencyKey });
    return { accepted: true, providerId: `fake:${options.idempotencyKey}` };
  }
}

// Optional owner-approved adapter. It is never constructed by default and never logs its key.
export class ResendTransport {
  constructor({ apiKey, from, endpoint = 'https://api.resend.com/emails', fetchImpl = fetch } = {}) {
    if (!apiKey || !from) throw new Error('resend_configuration_required');
    this.apiKey = apiKey; this.from = from; this.endpoint = endpoint; this.fetchImpl = fetchImpl;
  }
  async send(message, { idempotencyKey }) {
    const response = await this.fetchImpl(this.endpoint, { method: 'POST', headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey }, body: JSON.stringify({ from: this.from, to: [message.to], subject: message.subject, html: message.html }) });
    if (!response.ok) throw Object.assign(new Error(`provider_http_${response.status}`), { ambiguous: response.status >= 500 });
    return response.json();
  }
}

export function createTransports(env = {}, { fake = false } = {}) {
  if (fake) return { ariel: new FakeTransport(), katya: new FakeTransport(), visitor: new FakeTransport(), recipients: {} };
  if (env.AQA_MAIL_ENABLED !== 'true') return null;
  if (!MAILBOX.test(env.AQA_ARIEL_TO || '') || !MAILBOX.test(env.AQA_KATYA_TO || '')) throw new Error('recipient_configuration_required');
  return {
    ariel: new ResendTransport({ apiKey: env.AQA_ARIEL_RESEND_API_KEY, from: env.AQA_ARIEL_MAIL_FROM || env.AQA_MAIL_FROM, endpoint: env.AQA_ARIEL_RESEND_ENDPOINT || undefined }),
    katya: new ResendTransport({ apiKey: env.AQA_KATYA_RESEND_API_KEY, from: env.AQA_KATYA_MAIL_FROM || env.AQA_MAIL_FROM, endpoint: env.AQA_KATYA_RESEND_ENDPOINT || undefined }),
    visitor: new ResendTransport({ apiKey: env.AQA_VISITOR_RESEND_API_KEY, from: env.AQA_VISITOR_MAIL_FROM || env.AQA_MAIL_FROM, endpoint: env.AQA_VISITOR_RESEND_ENDPOINT || undefined }),
    recipients: { ariel: env.AQA_ARIEL_TO, katya: env.AQA_KATYA_TO }
  };
}

export class NotificationDispatcher {
  constructor(db, { transports, recipients = {}, publicVerifier, clock = Date, maxAttempts = 4, baseUrl = '', ownerDashboardBaseUrl = 'http://127.0.0.1:18787' } = {}) { this.db = db; this.transports = transports; this.recipients = recipients; this.publicVerifier = publicVerifier; this.clock = clock; this.maxAttempts = maxAttempts; this.baseUrl = baseUrl; this.ownerDashboardBaseUrl = ownerDashboardBaseUrl; }

  async dispatchAvailable(limit = 10) {
    if (!this.transports) return { processed: 0, disabled: true };
    const jobs = [];
    for (let i = 0; i < limit; i++) { const job = await this.claim(); if (!job) break; jobs.push(job); }
    await Promise.all(jobs.map(job => this.dispatch(job)));
    return { processed: jobs.length, disabled: false };
  }

  async claim() {
    const timestamp = new Date(this.clock.now()).toISOString();
    const lease = new Date(this.clock.now() + 5 * 60_000).toISOString();
    // D1 has no callback transaction API. Claim with a conditional update, then
    // re-read; concurrent dispatchers lose the update and do not send the job.
    const row = await this.db.get("SELECT n.*,q.article_id,q.locale,q.first_name,q.email,q.question_text,q.received_at,q.status,q.updated_at,a.answer_text,ar.title,ar.canonical_url FROM notifications n JOIN questions q ON q.id=n.question_id JOIN article_registry ar ON ar.article_id=q.article_id AND ar.locale=q.locale LEFT JOIN answers a ON a.question_id=q.id WHERE n.state='pending' AND n.available_at<=? AND (n.claimed_until IS NULL OR n.claimed_until<?) ORDER BY n.available_at, CASE n.recipient WHEN 'ariel' THEN 0 WHEN 'katya' THEN 1 WHEN 'visitor' THEN 2 ELSE 3 END, n.id LIMIT 1", timestamp, timestamp);
    if (!row) return null;
    const result = await this.db.run("UPDATE notifications SET state='processing',claimed_until=?,attempts=attempts+1,idempotency_key=COALESCE(idempotency_key,id) WHERE id=? AND state='pending' AND (claimed_until IS NULL OR claimed_until<?)", lease, row.id, timestamp);
    if (!result.changes) return null;
    return { ...row, idempotency_key: row.idempotency_key || row.id };
  }

  async dispatch(job) {
    const current = await this.db.get("SELECT n.*,q.article_id,q.locale,q.first_name,q.email,q.question_text,q.received_at,q.status,q.updated_at,a.answer_text,ar.title,ar.canonical_url FROM notifications n JOIN questions q ON q.id=n.question_id JOIN article_registry ar ON ar.article_id=q.article_id AND ar.locale=q.locale LEFT JOIN answers a ON a.question_id=q.id WHERE n.id=? AND n.state='processing'", job.id);
    if (!current) return null;
    job = { ...job, ...current, idempotency_key: current.idempotency_key || job.idempotency_key || job.id };
    if (job.recipient === 'visitor') {
      if (job.status !== 'published') return this.finish(job, 'failed', 'stale_status');
      if (!this.publicVerifier) return this.finish(job, 'failed', 'public_verification_required');
      try { if (!(await this.publicVerifier(job))) return this.deferPublicVerification(job); } catch { return this.deferPublicVerification(job); }
      const latest = await this.db.get("SELECT n.state,q.status,q.updated_at,a.answer_text FROM notifications n JOIN questions q ON q.id=n.question_id LEFT JOIN answers a ON a.question_id=q.id WHERE n.id=? AND n.state='processing'", job.id);
      if (!latest) return null;
      if (latest.status !== 'published') return this.finish(job, 'failed', 'stale_status');
      if (latest.updated_at !== job.updated_at || latest.answer_text !== job.answer_text) return this.deferPublicVerification(job);
    } else if (['erased', 'spam', 'rejected'].includes(job.status)) return this.finish(job, 'failed', 'stale_status');
    const transport = this.transports[job.recipient]; if (!transport) return this.finish(job, 'failed', 'transport_unconfigured');
    try { await transport.send(this.message(job), { idempotencyKey: job.idempotency_key }); return this.finish(job, 'sent', ''); }
    catch (error) { return this.retryOrFail(job, error); }
  }

  message(job) {
    const subject = job.recipient === 'visitor' ? 'קטיה ענתה לשאלה שלך באתר' : `שאלה חדשה באתר קטיה אלון | ${job.title}`;
    const canonical = String(job.canonical_url || '');
    const articleLink = /^https?:\/\//i.test(canonical) ? canonical : `${this.baseUrl}${canonical}`;
    const link = `${articleLink}#question-${job.question_id}`;
    const safe = value => escapeHtml(value);
    const greeting = job.recipient === 'visitor' ? `שלום ${safe(job.first_name)},` : `שם פרטי: ${safe(job.first_name)}`;
    const answer = job.recipient === 'visitor' ? `<p>תודה על השאלה שלך.</p><p><a href="${safe(link)}">לצפייה בתשובה</a></p><p>קטיה אלון</p>` : `<p>${greeting}</p><p>מזהה קצר: ${safe(job.question_id.slice(0, 8))}</p><p>מאמר: <a href="${safe(`${this.baseUrl}${job.canonical_url}`)}">${safe(job.title)}</a></p><p>${safe(job.question_text)}</p><p>התקבל: ${safe(job.received_at)}</p>${job.recipient === 'ariel' ? `<p>קישור פנימי: ${safe(`${this.ownerDashboardBaseUrl}/#question-${job.question_id}`)}</p>` : ''}`;
    return { to: this.recipients[job.recipient] || (job.recipient === 'visitor' ? job.email : undefined), subject: subject.replace(/[\r\n]+/g, ' '), html: answer };
  }

  async finish(job, state, error) { await this.db.run("UPDATE notifications SET state=?,claimed_until=NULL,sent_at=?,last_error=?,ambiguous_until=NULL WHERE id=? AND state='processing'", state, state === 'sent' ? now() : null, error, job.id); }
  async deferPublicVerification(job) { return this.db.run("UPDATE notifications SET state='pending',claimed_until=NULL,available_at=?,last_error=? WHERE id=? AND state='processing'", new Date(this.clock.now() + RETRY_DELAYS[0]).toISOString(), 'public_verification_pending', job.id); }
  async retryOrFail(job, error) {
    const attempts = Number(job.attempts); const ambiguousUntil = error.ambiguous ? new Date(this.clock.now() + RESEND_IDEMPOTENCY_WINDOW).toISOString() : null;
    if (error.ambiguous || attempts >= this.maxAttempts) return this.db.run("UPDATE notifications SET state='failed',claimed_until=NULL,last_error=?,ambiguous_until=? WHERE id=? AND state='processing'", error.ambiguous ? 'ambiguous_provider_failure' : 'max_attempts', ambiguousUntil, job.id);
    const delay = RETRY_DELAYS[Math.min(attempts - 1, RETRY_DELAYS.length - 1)]; return this.db.run("UPDATE notifications SET state='pending',claimed_until=NULL,available_at=?,last_error=? WHERE id=? AND state='processing'", new Date(this.clock.now() + delay).toISOString(), 'provider_failure', job.id);
  }
}

export const publicReadVerifier = async (job, { baseUrl = '', fetchImpl = fetch } = {}) => {
  let target; let base;
  try { target = new URL(job.canonical_url); base = new URL(baseUrl); } catch { return false; }
  if (target.origin !== base.origin || target.search || target.hash || !/^\/(?:en\/|ru\/)?articles\/[a-z0-9-]+\/$/.test(target.pathname) || !['http:', 'https:'].includes(target.protocol)) return false;
  const response = await fetchImpl(target.toString(), { redirect: 'error' });
  if (!response.ok) return false;
  const html = await response.text();
  return html.includes(`id="question-${job.question_id}"`) && html.includes(escapeHtml(job.answer_text || ''));
};
