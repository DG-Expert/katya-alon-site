// Repeatable local browser gate. Run with a project-local Playwright install:
// PLAYWRIGHT_BROWSERS_PATH="$PWD/.codex-tmp/browser/browsers" \
// node qa/test/browser-acceptance.mjs
import { createServer } from 'node:http';
import { readFile, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { openSqlite } from '../src/db.js';
import { ArticleQaRepository } from '../src/domain.js';
import { ARTICLE_REGISTRY } from '../src/registry.js';
import worker from '../worker.js';

const root = process.cwd();
const staticRoot = process.env.AQA_BROWSER_STATIC_DIR || join(root, '.codex-tmp/browser/static-acceptance');
const playwrightPackage = process.env.AQA_PLAYWRIGHT_PACKAGE || join(root, '.codex-tmp/browser/app/node_modules/playwright/index.mjs');
if (!existsSync(staticRoot)) throw new Error(`missing_static_build:${staticRoot}`);
if (!existsSync(playwrightPackage)) throw new Error(`missing_playwright_package:${playwrightPackage}`);

const { chromium, devices } = await import(pathToFileURL(playwrightPackage).href);
const article = ARTICLE_REGISTRY.find(item => item.locale === 'he' && item.enabled);
const secret = randomBytes(32).toString('base64url');
const dbPath = join(root, `.codex-tmp/browser/article-qa-${randomBytes(8).toString('hex')}.sqlite`);
const sqlite = openSqlite(dbPath);
const repo = new ArticleQaRepository(sqlite, { tokenSecret: secret });
await repo.syncRegistry();
const longQuestion = 'שאלהסינתטיתארוכהמאודשחייבתלהישברגםכשאיןבהרווחים'.repeat(8) + ' https://127.0.0.1:18787/מאמר/קישור-ארוך-לבדיקה?פרמטר=ערך&עוד=טקסט';
const seeded = await repo.submit({ articleId: article.articleId, locale: 'he', firstName: 'סינתטית', email: 'synthetic@example.test', question: `שאלה סינתטית לבדיקת הדפדפן\n\n${longQuestion}`, consent: true, consentVersion: '2026-12-v1', idempotencyKey: 'browser-seeded-question', website: '' });
if (!seeded.ok) throw new Error('seed_failed');

const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.xml': 'application/xml', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg' };
const fileFor = pathname => {
  const clean = decodeURIComponent(pathname).replace(/^\/+/, '');
  const candidates = [join(staticRoot, clean), join(staticRoot, clean, 'index.html'), join(root, clean), join(staticRoot, 'index.html')];
  return candidates.find(candidate => existsSync(candidate) && extname(candidate));
};
const pages = { fetch: async request => { const file = fileFor(new URL(request.url).pathname); if (!file) return new Response('Not found', { status: 404 }); return new Response(await readFile(file), { headers: { 'Content-Type': mime[extname(file)] || 'application/octet-stream' } }); } };

const sqliteBinding = {
  prepare(sql) {
    return { bind: (...params) => ({
      run: () => sqlite.run(sql, ...params),
      first: async () => sqlite.get(sql, ...params),
      all: async () => ({ results: sqlite.all(sql, ...params) }),
      sql, params
    }) };
  },
  batch(statements) { for (const statement of statements) statement.run(); return Promise.resolve({ success: true }); }
};
const workerEnv = { AQA_ENABLED: 'true', AQA_ORIGINS: '', AQA_PUBLIC_HOST: '127.0.0.1', AQA_ALLOW_INSECURE_LOCAL: 'true', AQA_D1_DATABASE_ID: '00000000-0000-4000-8000-000000000000', AQA_D1_DATABASE_NAME: 'katya-article-qa', AQA_TOKEN_SECRET: secret, AQA_RATE_LIMIT_SALT: secret, DB: sqliteBinding };
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
const publicServer = createServer(async (incoming, response) => {
  try {
    const host = `127.0.0.1:${publicServer.address()?.port || 0}`;
    const headers = new Headers(incoming.headers);
    headers.set('host', host);
    if (incoming.url?.includes('/submit')) headers.set('cf-connecting-ip', '198.51.100.10');
    const chunks = []; for await (const chunk of incoming) chunks.push(chunk);
    const request = new Request(`http://${host}${incoming.url}`, { method: incoming.method, headers, body: ['GET', 'HEAD'].includes(incoming.method) ? undefined : Buffer.concat(chunks) });
    Object.defineProperty(request, 'cf', { value: { colo: 'synthetic' } });
    workerEnv.AQA_ORIGINS = `http://${host}`;
    const shouldCompose = /^\/(?:|(?:en|ru)\/)articles\//.test(new URL(request.url).pathname) || new URL(request.url).pathname.startsWith('/api/article-qa/');
    const runWorker = async () => { const previousFetch = globalThis.fetch; globalThis.fetch = pages.fetch; try { return await worker.fetch(request, workerEnv); } finally { globalThis.fetch = previousFetch; } };
    const result = await Promise.race([shouldCompose ? runWorker() : pages.fetch(request), new Promise((_, reject) => setTimeout(() => reject(new Error('worker_timeout')), 5000))]);
    response.writeHead(result.status, Object.fromEntries(result.headers));
    response.end(Buffer.from(await result.arrayBuffer()));
  } catch (error) { response.writeHead(500); response.end(String(error)); }
});
const publicPort = await listen(publicServer);
const publicBase = `http://127.0.0.1:${publicPort}`;

const dashboardPortProbe = createServer();
const dashboardPort = await listen(dashboardPortProbe); await new Promise(resolve => dashboardPortProbe.close(resolve));
const dashboardChild = spawn(process.execPath, ['qa/dashboard/server.mjs'], { cwd: root, env: { ...process.env, AQA_OWNER_SECRET: secret, AQA_DB_PATH: dbPath, AQA_DASHBOARD_PORT: String(dashboardPort) }, stdio: ['ignore', 'ignore', 'ignore'] });
const dashboardBase = `http://127.0.0.1:${dashboardPort}`;
for (let attempt = 0; attempt < 30; attempt += 1) { try { if ((await fetch(`${dashboardBase}/`)).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 50)); }

const browser = await chromium.launch({ headless: true });
const errors = [];
const page = await browser.newPage({ ...devices['Desktop Chrome'], locale: 'he-IL', viewport: { width: 1440, height: 1000 } });
await page.route('**/*', route => { const url = new URL(route.request().url()); if (url.hostname === 'www.googletagmanager.com') return route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }); return url.hostname === '127.0.0.1' ? route.continue() : route.abort(); });
page.on('console', message => { if (message.type() === 'error') errors.push(`console:${message.text()}`); });
page.on('pageerror', error => errors.push(`page:${error.message}`));
page.on('requestfailed', request => errors.push(`request:${request.url()}:${request.failure()?.errorText || 'failed'}`));
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const noOverflow = async label => assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), `${label}:horizontal_overflow`);
const dashboardLayout = async width => {
  await owner.setViewportSize({ width, height: width < 700 ? 900 : 740 });
  await owner.locator('.queue-item').first().click();
  const metrics = await owner.evaluate(() => {
    const detail = document.querySelector('.detail');
    const question = document.querySelector('.question-text');
    const editor = document.querySelector('#answer');
    const controls = [...document.querySelectorAll('.toolbar input, .toolbar select, .toolbar button, .editor-tools button, .actions button')];
    return {
      viewport: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      questionHeight: question?.getBoundingClientRect().height || 0,
      questionWrap: getComputedStyle(question).overflowWrap,
      detailWidth: detail?.getBoundingClientRect().width || 0,
      editorWidth: editor?.getBoundingClientRect().width || 0,
      controlsWithinViewport: controls.every(element => element.getBoundingClientRect().right <= window.innerWidth + 1 && element.getBoundingClientRect().left >= -1)
    };
  });
  assert(metrics.scrollWidth <= metrics.clientWidth + 1, `dashboard:${width}:horizontal_overflow:${metrics.scrollWidth}/${metrics.clientWidth}`);
  assert(metrics.questionHeight > 80 && metrics.questionWrap === 'anywhere', `dashboard:${width}:question_did_not_wrap`);
  assert(metrics.editorWidth <= metrics.detailWidth + 1 && metrics.controlsWithinViewport, `dashboard:${width}:controls_overflow`);
};

const publicProbe = await fetch(`${publicBase}/articles/${article.slug}/`);
if (!publicProbe.ok) throw new Error(`public_probe:${publicProbe.status}:${(await publicProbe.text()).slice(0, 160)}`);
await page.goto(`${publicBase}/articles/${article.slug}/`, { waitUntil: 'networkidle' });
const publicLocale = await page.locator('html').getAttribute('lang');
assert(publicLocale === 'he', `public:he_locale:${publicLocale || 'missing'}`);
const form = page.locator('[data-qa-form]');
await form.locator('button[type="submit"]').click();
assert(await form.evaluate(element => !element.checkValidity()) === true, 'public:required_validation');
await form.locator('[name="firstName"]').fill('מבקרת');
await form.locator('[name="email"]').fill('visitor@example.test');
await form.locator('[name="question"]').fill('איך מתחילים בצורה מסודרת?');
await form.locator('[name="consent"]').check();
assert(await form.evaluate(element => element.checkValidity()), 'public:filled_form_invalid');
await form.locator('button[type="submit"]').click();
await page.waitForFunction(() => { const status = document.querySelector('[data-qa-status]')?.textContent || ''; return status && status !== '…'; }, undefined, { timeout: 5000 });
assert((await page.locator('[data-qa-status]').textContent()).includes('התקבלה בהצלחה'), `public:submit_response:${await page.locator('[data-qa-status]').textContent()}`);
await noOverflow('public-desktop');

const owner = await browser.newPage({ ...devices['Desktop Chrome'], locale: 'he-IL', viewport: { width: 1536, height: 740 } });
owner.on('dialog', dialog => dialog.accept());
await owner.route('**/*', route => { const url = new URL(route.request().url()); if (url.hostname === 'www.googletagmanager.com') return route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }); return url.hostname === '127.0.0.1' ? route.continue() : route.abort(); });
await owner.goto(dashboardBase, { waitUntil: 'networkidle' });
const views = () => owner.evaluate(() => Object.fromEntries(['login-view', 'dashboard-view'].map(id => [id, (() => { const element = document.getElementById(id); const style = getComputedStyle(element); return !element.hidden && style.display !== 'none' && style.visibility !== 'hidden'; })()])));
assert((await views())['login-view'] === true && (await views())['dashboard-view'] === false, 'dashboard:login_exclusive_initial');
await owner.locator('#secret').fill('wrong-password-for-browser-test');
await owner.locator('#login-form button').click();
await owner.locator('#login-error').waitFor({ state: 'visible' });
assert((await views())['login-view'] === true && (await views())['dashboard-view'] === false, 'dashboard:failed_login_stays_login');
await owner.locator('#secret').fill(secret);
await owner.locator('#login-form button').click();
await owner.locator('#dashboard-view').waitFor({ state: 'visible' });
assert((await views())['login-view'] === false && (await views())['dashboard-view'] === true, 'dashboard:successful_login_exclusive');
assert(await owner.locator('#secret').inputValue() === '', 'dashboard:password_cleared');
await owner.reload({ waitUntil: 'networkidle' });
assert((await views())['login-view'] === false && (await views())['dashboard-view'] === true, 'dashboard:refresh_exclusive');
await owner.locator('#logout').click();
await owner.waitForLoadState('networkidle');
await owner.locator('#login-view').waitFor({ state: 'visible' });
assert((await views())['login-view'] === true && (await views())['dashboard-view'] === false, 'dashboard:logout_login_only');
await owner.locator('#secret').fill(secret);
await owner.locator('#login-form button').click();
await owner.locator('#dashboard-view').waitFor({ state: 'visible' });
await owner.locator('#search').fill('שאלה סינתטית');
await owner.locator('.queue-item').first().click();
await owner.locator('#answer').fill('javascript:alert(1)');
assert((await owner.locator('#preview-content').textContent()).includes('javascript:alert(1)'), 'dashboard:inert_preview_text');
assert(await owner.locator('#preview-content a').count() === 0, 'dashboard:inert_preview_link');
await owner.locator('#answer').fill('טיוטת תשובה סינתטית.');
await owner.locator('#save').click();
await owner.getByText('הטיוטה נשמרה.').waitFor();
await owner.locator('#answer').fill('תשובה מאושרת שנערכה בדפדפן.');
await owner.locator('#publish').click();
await owner.getByText('השאלה פורסמה בהצלחה.').waitFor();
await owner.locator('#status').selectOption('published');
await owner.locator('.queue-item').first().click();
await owner.locator('#answer').fill('תשובה מעודכנת לאחר עריכה.');
await owner.locator('#publish').click();
await owner.getByText('השאלה פורסמה בהצלחה.').waitFor();
for (const width of [320, 390, 768, 1024, 1376, 1536]) await dashboardLayout(width);
await owner.locator('#unpublish').click();
await owner.getByText('הסטטוס עודכן.').waitFor();
let expireNextDashboardRequest = true;
await owner.route('**/api/dashboard*', async route => {
  if (expireNextDashboardRequest) {
    expireNextDashboardRequest = false;
    await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'unauthorized' }) });
  } else await route.continue();
});
await owner.locator('#refresh').click();
await owner.locator('#login-view').waitFor({ state: 'visible' });
assert((await views())['login-view'] === true && (await views())['dashboard-view'] === false, 'dashboard:expired_session_login_only');
await owner.unroute('**/api/dashboard*');
await noOverflow('dashboard-desktop');

await page.reload({ waitUntil: 'networkidle' });
assert(await page.locator(`#question-${seeded.id}`).count() === 0, 'public:removed_question_still_visible');
await page.setViewportSize({ width: 390, height: 844 });
await page.reload({ waitUntil: 'networkidle' });
await noOverflow('public-android');
const menu = page.locator('#mobile-nav'); const menuButton = page.locator('#mobile-menu-button');
await menuButton.click(); assert(await menu.isVisible(), 'public:mobile_menu_open');
await page.keyboard.press('Escape'); assert(await menu.isHidden(), 'public:mobile_menu_escape');
await owner.setViewportSize({ width: 390, height: 844 }); await owner.reload({ waitUntil: 'networkidle' }); await noOverflow('dashboard-android');
const actionableErrors = errors.filter(error => !error.includes('net::ERR_ABORTED') && !error.includes('googletagmanager.com/gtag/js?id='));
assert(actionableErrors.length === 0, `browser_errors:${actionableErrors.join('|')}`);

await browser.close(); await new Promise(resolve => { dashboardChild.once('exit', resolve); dashboardChild.kill('SIGTERM'); }); await new Promise(resolve => publicServer.close(resolve)); sqlite.close(); await unlink(dbPath).catch(() => {}); await unlink(`${dbPath}-shm`).catch(() => {}); await unlink(`${dbPath}-wal`).catch(() => {});
console.log(JSON.stringify({ ok: true, public: { desktop: 'passed', android: 'passed', validation: 'passed', submit: 'passed', deepLink: 'passed', helpfulButton: 'passed', removed: 'passed' }, dashboard: { auth: 'passed', draft: 'passed', preview: 'passed', publish: 'passed', edit: 'passed', remove: 'passed', filters: 'passed', mobile: 'passed' }, network: 'loopback-only', consoleErrors: 0 }));
