import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { openSqlite, CloudflareD1RestAdapter } from '../src/db.js';
import { ArticleQaRepository } from '../src/domain.js';

const root = dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1';
const PORT = Number(process.env.AQA_DASHBOARD_PORT || 8787);
const OWNER_SECRET = process.env.AQA_OWNER_SECRET;
if (!OWNER_SECRET || OWNER_SECRET.length < 32) throw new Error('AQA_OWNER_SECRET must be supplied with at least 32 characters');
const DB_PATH = process.env.AQA_DB_PATH || join(root, '.local', 'article-qa.sqlite');
const remoteD1Values = ['AQA_D1_ACCOUNT_ID', 'AQA_D1_DATABASE_ID', 'AQA_D1_API_TOKEN'].map(key => process.env[key]);
if (remoteD1Values.some(Boolean) && remoteD1Values.some(value => !value)) throw new Error('incomplete_d1_configuration');
const remoteD1Configured = remoteD1Values.every(Boolean);
const db = remoteD1Configured
  ? new CloudflareD1RestAdapter({ accountId: process.env.AQA_D1_ACCOUNT_ID, databaseId: process.env.AQA_D1_DATABASE_ID, apiToken: process.env.AQA_D1_API_TOKEN })
  : (mkdirSync(dirname(DB_PATH), { recursive: true }), openSqlite(DB_PATH));
const repo = new ArticleQaRepository(db, { tokenSecret: process.env.AQA_TOKEN_SECRET || OWNER_SECRET });
const sessions = new Map(); const SESSION_TTL = 30 * 60 * 1000;
const COOKIE = 'aqa_session';
const hash = value => scryptSync(value, 'article-qa-owner-v1', 32);
const ownerHash = hash(OWNER_SECRET);
const json = (res, status, body) => { const data = JSON.stringify(body); res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'" }); res.end(data); };
const html = async res => { const data = await readFile(join(root, 'public', 'index.html')); res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'" }); res.end(data); };
const parseCookie = request => Object.fromEntries((request.headers.cookie || '').split(';').filter(Boolean).map(part => { const [key, ...rest] = part.trim().split('='); return [key, rest.join('=')]; }));
const body = async request => { let text = ''; for await (const chunk of request) { text += chunk; if (text.length > 100_000) throw new Error('too_large'); } return JSON.parse(text || '{}'); };
const allowedHost = request => request.headers.host === `${HOST}:${PORT}`;
const allowedOrigin = request => !request.headers.origin || request.headers.origin === `http://${HOST}:${PORT}`;
const sessionFor = request => { const token = parseCookie(request)[COOKIE]; const session = token && sessions.get(token); if (!session || session.expires < Date.now()) { if (token) sessions.delete(token); return null; } session.expires = Date.now() + SESSION_TTL; return session; };
const csrfOk = (request, session) => request.headers['x-csrf-token'] === session.csrf && allowedOrigin(request);
const requireOwner = (request, res) => { if (!allowedHost(request) || !allowedOrigin(request)) { json(res, 403, { ok: false, error: 'forbidden' }); return null; } const session = sessionFor(request); if (!session) { json(res, 401, { ok: false, error: 'unauthorized' }); return null; } return session; };

export async function route(request, res) {
  if (!allowedHost(request)) return json(res, 421, { ok: false, error: 'host' });
  if (request.method === 'GET' && request.url === '/') return html(res);
  if (request.method === 'GET' && request.url === '/app.js') { const [app, viewState] = await Promise.all([readFile(join(root, 'public', 'app.js')), readFile(join(root, 'public', 'view-state.js'))]); res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(`${app}\n${viewState}`); }
  if (request.method === 'GET' && request.url === '/styles.css') { const data = await readFile(join(root, 'public', 'styles.css')); res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(data); }
  if (request.method === 'POST' && request.url === '/api/login') {
    if (!allowedOrigin(request)) return json(res, 403, { ok: false, error: 'origin' });
    try { const input = await body(request); const given = hash(typeof input.secret === 'string' ? input.secret : ''); if (given.length !== ownerHash.length || !timingSafeEqual(given, ownerHash)) return json(res, 401, { ok: false, error: 'invalid_credentials' }); const token = randomBytes(32).toString('base64url'); sessions.set(token, { csrf: randomBytes(24).toString('base64url'), expires: Date.now() + SESSION_TTL }); res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Secure; Path=/`); return json(res, 200, { ok: true, csrf: sessions.get(token).csrf }); } catch { return json(res, 400, { ok: false, error: 'invalid_request' }); }
  }
  const session = requireOwner(request, res); if (!session) return;
  if (request.method === 'POST' && request.url === '/api/logout') { if (!csrfOk(request, session)) return json(res, 403, { ok: false, error: 'csrf' }); const token = parseCookie(request)[COOKIE]; sessions.delete(token); res.setHeader('Set-Cookie', `${COOKIE}=; Max-Age=0; HttpOnly; SameSite=Strict; Secure; Path=/`); return json(res, 200, { ok: true }); }
  if (request.method === 'GET' && request.url === '/api/session') return json(res, 200, { ok: true, csrf: session.csrf });
  if (request.method === 'GET' && request.url.startsWith('/api/dashboard')) { const url = new URL(request.url, `http://${HOST}:${PORT}`); const [stats, items] = await Promise.all([repo.stats(), repo.listAdmin(Object.fromEntries(url.searchParams))]); return json(res, 200, { ok: true, stats, items }); }
  if (request.method === 'POST' && request.url.startsWith('/api/questions/')) {
    if (!csrfOk(request, session)) return json(res, 403, { ok: false, error: 'csrf' });
    const [, , , id, action] = request.url.split('/'); let input; try { input = await body(request); } catch { return json(res, 400, { ok: false, error: 'body' }); }
    try { if (action === 'draft') return json(res, 200, await repo.saveDraft(id, input.answer, input.version)); if (action === 'publish') return json(res, 200, await repo.publish(id, input.answer, 'ariel', input.version)); if (action === 'redact') { await repo.redact(id, input.firstName, input.question, 'ariel', input.version); return json(res, 200, { ok: true }); } if (action === 'transition') { await repo.transition(id, input.status, 'ariel', input.version); return json(res, 200, { ok: true }); } if (action === 'retry') return json(res, 200, await repo.retryNotification(input.notificationId)); } catch (error) { return json(res, error.message === 'stale_version' ? 409 : 422, { ok: false, error: error.message }); }
  }
  return json(res, 404, { ok: false, error: 'not_found' });
}

export function createDashboardServer({ listen = true } = {}) { const server = createServer((request, res) => route(request, res).catch(() => json(res, 500, { ok: false, error: 'server_error' }))); if (listen) server.listen(PORT, HOST, () => console.log(`article-qa dashboard listening on ${HOST}:${PORT}`)); return server; }
if (process.argv[1] === fileURLToPath(import.meta.url)) createDashboardServer();
