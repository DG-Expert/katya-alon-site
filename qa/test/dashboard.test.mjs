import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

const secret = randomBytes(32).toString('base64url');
process.env.AQA_OWNER_SECRET = secret;
process.env.AQA_DB_PATH = ':memory:';
process.env.AQA_DASHBOARD_PORT = '18787';
const { route } = await import('../dashboard/server.mjs');
const request = async (path, options = {}) => { const result = { status: 0, headers: {}, body: '' }; const req = { method: options.method || 'GET', url: path, headers: { host: '127.0.0.1:18787', ...(options.headers || {}) }, async *[Symbol.asyncIterator]() { if (options.body) yield options.body; } }; const res = { setHeader(k,v){ result.headers[k.toLowerCase()]=v; }, writeHead(status, headers){ result.status=status; Object.assign(result.headers, Object.fromEntries(Object.entries(headers).map(([k,v])=>[k.toLowerCase(),v]))); }, end(value=''){ result.body=value; } }; await route(req,res); result.json = () => JSON.parse(result.body); return result; };

test('dashboard rejects non-loopback host and unauthenticated data', async () => {
  const host = await request('/api/session', { headers: { host: 'localhost:18787' } }); assert.equal(host.status, 421);
  const unauth = await request('/api/dashboard'); assert.equal(unauth.status, 401);
});

test('owner login issues csrf token and dashboard returns sanitized empty state', async () => {
  const bad = await request('/api/login', { method: 'POST', body: JSON.stringify({ secret: 'wrong' }) }); assert.equal(bad.status, 401);
  const good = await request('/api/login', { method: 'POST', body: JSON.stringify({ secret }) }); assert.equal(good.status, 200);
  const cookie = good.headers['set-cookie'].split(';')[0]; const login = good.json(); assert.equal(typeof login.csrf, 'string');
  const data = await request('/api/dashboard', { headers: { cookie } }); assert.equal(data.status, 200); const payload = data.json(); assert.equal(payload.ok, true); assert.deepEqual(payload.items, []);
  const logout = await request('/api/logout', { method: 'POST', headers: { cookie, 'x-csrf-token': login.csrf } }); assert.equal(logout.status, 200);
});
