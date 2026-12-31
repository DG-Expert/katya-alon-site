import { createHmac } from 'node:crypto';
import { now, escapeHtml } from './domain.js';
import { formatAnswer } from './public-html.js';

const RETRY_DELAYS = [60_000, 300_000, 1_800_000, 7_200_000];
const RESEND_IDEMPOTENCY_WINDOW = 24 * 60 * 60 * 1000;
const QUOTA_RECHECK = 10 * 60_000; // below the 15 minute timer, so the next tick rechecks
// Must stay well inside the Apps Script ledger retention (30 days).
const LEASE_RECOVERY_WINDOW = 7 * 24 * 60 * 60 * 1000;
const GAS_URL = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;
const JOB_SELECT = "SELECT n.*,q.article_id,q.locale,q.first_name,q.email,q.question_text,q.received_at,q.status,q.updated_at,a.answer_text,ar.title,ar.canonical_url FROM notifications n JOIN questions q ON q.id=n.question_id JOIN article_registry ar ON ar.article_id=q.article_id AND ar.locale=q.locale LEFT JOIN answers a ON a.question_id=q.id";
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

// Signed client for the dedicated Apps Script project in qa/mail-gas/. The script
// keeps a send ledger per idempotency key, so retrying an unconfirmed request is safe.
export class GasTransport {
  constructor({ url, secret, fetchImpl = fetch, clock = Date, timeoutMs = 60_000 } = {}) {
    if (!GAS_URL.test(url || '') || String(secret || '').length < 32) throw new Error('gas_configuration_required');
    this.url = url; this.secret = secret; this.fetchImpl = fetchImpl; this.clock = clock; this.timeoutMs = timeoutMs; this.idempotent = true;
  }
  async call(data) {
    const ts = this.clock.now(); const nonce = crypto.randomUUID(); const payload = JSON.stringify(data);
    const sig = createHmac('sha256', this.secret).update(`${ts}.${nonce}.${payload}`, 'utf8').digest('hex');
    try {
      const response = await this.fetchImpl(this.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ts, nonce, payload, sig }), redirect: 'follow', signal: AbortSignal.timeout(this.timeoutMs) });
      if (!response.ok) throw new Error('http');
      const result = await response.json();
      if (!['ok', 'sent', 'quota_deferred', 'uncertain', 'busy', 'rejected'].includes(result?.status)) throw new Error('shape');
      return result;
    } catch { throw Object.assign(new Error('gas_unreachable'), { code: 'gas_unreachable', unconfirmed: true }); }
  }
  async check() {
    const result = await this.call({ action: 'check' });
    if (result.status !== 'ok') throw gasError(result);
    return { remaining: Number(result.remaining) };
  }
  async send(message, { idempotencyKey, recipient }) {
    const result = await this.call({ action: 'send', key: idempotencyKey, recipient, subject: message.subject, html: message.html, ...(recipient === 'visitor' ? { to: message.to } : {}) });
    if (result.status === 'sent') return { accepted: true };
    throw gasError(result);
  }
}

function gasError({ status, code }) {
  const name = /^[a-z_]{1,40}$/.test(code || '') ? `gas_${code}` : `gas_${status}`;
  return Object.assign(new Error(name), { code: name, quota: status === 'quota_deferred', ambiguous: status === 'uncertain', permanent: code === 'invalid_recipient' });
}

export function createTransports(env = {}, { fake = false } = {}) {
  if (fake) return { ariel: new FakeTransport(), katya: new FakeTransport(), visitor: new FakeTransport(), recipients: {} };
  if (env.AQA_MAIL_ENABLED !== 'true') return null;
  // The provider is always chosen explicitly; there is no fallback between providers.
  if (env.AQA_MAIL_PROVIDER === 'gas') {
    const gas = new GasTransport({ url: env.AQA_GAS_URL, secret: env.AQA_GAS_SECRET });
    return { ariel: gas, katya: gas, visitor: gas, recipients: {} };
  }
  if (env.AQA_MAIL_PROVIDER !== 'resend') throw new Error('mail_provider_required');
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
    await this.recoverExpired();
    const probe = Object.values(this.transports).find(transport => typeof transport?.check === 'function');
    if (probe) {
      // Checked before any claim: a broken setup or an empty quota costs no job an attempt.
      let remaining;
      try { ({ remaining } = await probe.check()); } catch (error) { return { processed: 0, disabled: false, blocked: error.code || 'gas_unreachable' }; }
      if (!(remaining >= 1)) { await this.deferForQuota(); return { processed: 0, disabled: false, quotaDeferred: true }; }
    }
    let processed = 0;
    // Jobs still waiting for publication do not use up the batch.
    for (let scanned = 0; processed < limit && scanned < limit * 5; scanned++) {
      const job = await this.claim(); if (!job) break;
      const outcome = await this.dispatch(job);
      if (outcome === 'quota') { await this.deferForQuota(); return { processed, disabled: false, quotaDeferred: true }; }
      if (outcome !== 'waiting') processed++;
    }
    return { processed, disabled: false };
  }

  // A lease that expired means the process stopped mid-send. Only a transport with
  // its own send ledger may retry it; otherwise a person has to check.
  async recoverExpired() {
    const timestamp = new Date(this.clock.now()).toISOString();
    if (Object.values(this.transports).some(transport => transport?.idempotent)) {
      await this.db.run("UPDATE notifications SET state='pending',claimed_until=NULL,available_at=?,last_error='lease_expired' WHERE state='processing' AND claimed_until<? AND claimed_until>?", timestamp, timestamp, new Date(this.clock.now() - LEASE_RECOVERY_WINDOW).toISOString());
    }
    await this.db.run("UPDATE notifications SET state='failed',claimed_until=NULL,last_error='ambiguous_provider_failure',ambiguous_until=? WHERE state='processing' AND claimed_until<?", timestamp, timestamp);
  }

  async deferForQuota() {
    await this.db.run("UPDATE notifications SET available_at=?,last_error=CASE WHEN last_error IN ('gas_unreachable','lease_expired') THEN last_error ELSE 'quota_deferred' END WHERE state='pending' AND available_at<=?", new Date(this.clock.now() + QUOTA_RECHECK).toISOString(), new Date(this.clock.now()).toISOString());
  }

  async claim() {
    const timestamp = new Date(this.clock.now()).toISOString();
    const lease = new Date(this.clock.now() + 5 * 60_000).toISOString();
    // D1 has no callback transaction API. Claim with a conditional update, then
    // re-read; concurrent dispatchers lose the update and do not send the job.
    // Quota-deferred jobs go first so newer questions cannot starve them.
    const row = await this.db.get(`${JOB_SELECT} WHERE n.state='pending' AND n.available_at<=? AND (n.claimed_until IS NULL OR n.claimed_until<?) ORDER BY CASE n.last_error WHEN 'quota_deferred' THEN 0 ELSE 1 END, n.available_at, q.received_at, CASE n.recipient WHEN 'ariel' THEN 0 WHEN 'katya' THEN 1 WHEN 'visitor' THEN 2 ELSE 3 END, n.id LIMIT 1`, timestamp, timestamp);
    if (!row) return null;
    const result = await this.db.run("UPDATE notifications SET state='processing',claimed_until=?,attempts=attempts+1,idempotency_key=COALESCE(idempotency_key,id) WHERE id=? AND state='pending' AND available_at<=? AND (claimed_until IS NULL OR claimed_until<?)", lease, row.id, timestamp, timestamp);
    if (!result.changes) return null;
    return { ...row, attempts: Number(row.attempts) + 1, idempotency_key: row.idempotency_key || row.id };
  }

  async dispatch(job) {
    const current = await this.db.get(`${JOB_SELECT} WHERE n.id=? AND n.state='processing'`, job.id);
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
    const message = this.message(job);
    if (job.recipient === 'visitor' && !MAILBOX.test(message.to || '')) return this.finish(job, 'failed', 'invalid_recipient');
    try { await transport.send(message, { idempotencyKey: job.idempotency_key, recipient: job.recipient }); }
    catch (error) {
      if (!error.quota) return this.retryOrFail(job, error);
      await this.defer(job, 'quota_deferred', QUOTA_RECHECK); return 'quota';
    }
    return this.finish(job, 'sent', '');
  }

  message(job) {
    const subject = job.recipient === 'visitor' ? 'קטיה ענתה לשאלה שלך באתר' : `שאלה חדשה באתר קטיה אלון | ${job.title}`;
    const canonical = String(job.canonical_url || '');
    const articleLink = /^https?:\/\//i.test(canonical) ? canonical : `${this.baseUrl}${canonical}`;
    const link = `${articleLink}#question-${job.question_id}`;
    const safe = value => escapeHtml(value);
    const greeting = job.recipient === 'visitor' ? `שלום ${safe(job.first_name)},` : `שם פרטי: ${safe(job.first_name)}`;
    const answer = job.recipient === 'visitor' ? `<p>תודה על השאלה שלך.</p><p><a href="${safe(link)}">לצפייה בתשובה</a></p><p>קטיה אלון</p>` : `<p>${greeting}</p><p>מזהה קצר: ${safe(job.question_id.slice(0, 8))}</p><p>מאמר: <a href="${safe(articleLink)}">${safe(job.title)}</a></p><p>${safe(job.question_text)}</p><p>התקבל: ${safe(job.received_at)}</p>${job.recipient === 'ariel' ? `<p>קישור פנימי: ${safe(`${this.ownerDashboardBaseUrl}/#question-${job.question_id}`)}</p>` : ''}`;
    return { to: this.recipients[job.recipient] || (job.recipient === 'visitor' ? job.email : undefined), subject: subject.replace(/[\r\n]+/g, ' '), html: answer };
  }

  async finish(job, state, error) { await this.db.run("UPDATE notifications SET state=?,claimed_until=NULL,sent_at=?,last_error=?,ambiguous_until=NULL WHERE id=? AND state='processing'", state, state === 'sent' ? now() : null, error, job.id); }
  async deferPublicVerification(job) { await this.defer(job, 'public_verification_pending', RETRY_DELAYS[0]); return 'waiting'; }
  // Waiting is not a failed attempt, so it never uses up the retry budget.
  async defer(job, reason, delay) { return this.db.run("UPDATE notifications SET state='pending',claimed_until=NULL,attempts=MAX(attempts-1,0),available_at=?,last_error=? WHERE id=? AND state='processing'", new Date(this.clock.now() + delay).toISOString(), reason, job.id); }
  async retryOrFail(job, error) {
    const attempts = Number(job.attempts); const exhausted = attempts >= this.maxAttempts;
    // Unconfirmed on the last attempt: it may have been sent, so block blind retries.
    if (error.ambiguous || (exhausted && error.unconfirmed)) return this.db.run("UPDATE notifications SET state='failed',claimed_until=NULL,last_error='ambiguous_provider_failure',ambiguous_until=? WHERE id=? AND state='processing'", new Date(this.clock.now() + RESEND_IDEMPOTENCY_WINDOW).toISOString(), job.id);
    if (error.permanent || exhausted) return this.finish(job, 'failed', error.permanent ? error.code : 'max_attempts');
    const delay = RETRY_DELAYS[Math.min(attempts - 1, RETRY_DELAYS.length - 1)]; return this.db.run("UPDATE notifications SET state='pending',claimed_until=NULL,available_at=?,last_error=? WHERE id=? AND state='processing'", new Date(this.clock.now() + delay).toISOString(), error.code || 'provider_failure', job.id);
  }
}

export const publicReadVerifier = async (job, { baseUrl = '', fetchImpl = fetch } = {}) => {
  let target; let base;
  try { target = new URL(job.canonical_url); base = new URL(baseUrl); } catch { return false; }
  if (target.origin !== base.origin || target.search || target.hash || !/^\/(?:en\/|ru\/)?articles\/[a-z0-9-]+\/$/.test(target.pathname) || !['http:', 'https:'].includes(target.protocol)) return false;
  const response = await fetchImpl(target.toString(), { redirect: 'error' });
  if (!response.ok) return false;
  const html = await response.text();
  // The Worker renders answers through formatAnswer; plain escaped text stays accepted.
  const answer = job.answer_text || '';
  return html.includes(`id="question-${job.question_id}"`) && (html.includes(formatAnswer(answer)) || html.includes(escapeHtml(answer)));
};
