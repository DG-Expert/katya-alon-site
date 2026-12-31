import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { openSqlite } from '../src/db.js';
import { ArticleQaRepository } from '../src/domain.js';
import { formatAnswer } from '../src/public-html.js';
import { ARTICLE_REGISTRY } from '../src/registry.js';
import worker from '../worker.js';

const article = ARTICLE_REGISTRY.find(item => item.locale === 'he' && item.enabled);
const d1 = db => ({ prepare: sql => ({ bind: (...params) => ({ run: async () => ({ meta: db.run(sql, ...params) }), first: async () => db.get(sql, ...params), all: async () => ({ results: db.all(sql, ...params) }) }) }) });
const envFor = DB => ({ AQA_ENABLED: 'true', AQA_PUBLIC_HOST: 'katya-alon.com', AQA_ORIGINS: 'https://katya-alon.com', AQA_D1_DATABASE_ID: '00000000-0000-4000-8000-000000000000', AQA_D1_DATABASE_NAME: 'katya-article-qa', DB, AQA_TOKEN_SECRET: 'reader-test', AQA_RATE_LIMIT_SALT: 'salt' });
const CTA = '<p class="service-cta"><a href="https://wa.me/972547838645?text=x">WhatsApp</a></p>';
const PAGE = `<script type="application/ld+json">{"@graph":[{"@type":"Article","dateModified":"2026-11-02"}]}</script><p class="article-dates" data-updated-label="עודכן:"><span>פורסם: <time datetime="2026-11-01">1 בנובמבר 2026</time></span><span>עודכן: <time datetime="2026-11-02">2 בנובמבר 2026</time></span></p>${CTA}<!--ARTICLE_QA-->`;

test('http requests on the Worker routes redirect to the same https address', async () => {
  const env = envFor({});
  for (const path of ['/articles/', `/articles/${article.slug}/?a=1`, '/en/articles/x/', '/sitemap.xml']) {
    const response = await worker.fetch(new Request(`http://katya-alon.com${path}`), env);
    assert.equal(response.status, 301, path);
    assert.equal(response.headers.get('Location'), `https://katya-alon.com${path}`);
  }
  assert.equal((await worker.fetch(new Request('http://katya-alon.com/api/article-qa/x/submit', { method: 'POST', body: '{}' }), env)).status, 404);
  assert.equal((await worker.fetch(new Request('http://other.example/articles/'), env)).status, 404);
});

test('answers keep paragraphs and lists, and the dashboard preview matches the site', async () => {
  const db = openSqlite(); const repo = new ArticleQaRepository(db); await repo.syncRegistry();
  const { id } = await repo.submit({ articleId: article.articleId, locale: 'he', firstName: 'סינתטית', email: 'synthetic@example.test', question: 'שאלה', consent: true, consentVersion: '2026-12-v1', idempotencyKey: 'reader-seed-0000001', website: '' });
  await repo.saveDraft(id, '  פתיחה   קצרה:\r\n- אחת \r\n-  שתיים\r\n\r\n\r\n\r\nסיום $& ');
  assert.equal(db.get('SELECT answer_text AS t FROM answers').t, 'פתיחה קצרה:\n- אחת\n- שתיים\n\nסיום $&');
  await assert.rejects(() => repo.saveDraft(id, 'a\n<b>'), /invalid_answer/);
  await repo.publish(id, 'פתיחה:\n- אחת\n- שתיים\n\nסיום $&');
  const stored = db.get('SELECT answer_text AS t FROM public_questions').t;
  assert.equal(formatAnswer(stored), '<p>פתיחה:</p><ul><li>אחת</li><li>שתיים</li></ul><p>סיום $&amp;</p>');

  const source = readFileSync(new URL('../dashboard/public/app.js', import.meta.url), 'utf8');
  const pick = name => source.match(new RegExp(`const ${name}=.*?;(?=const |\\n)`))[0];
  const preview = vm.runInNewContext(`${source.match(/const esc=.*?\[c\]\)\)?;/)[0]}${source.match(/const inline=.*?;(?=const render)/)[0]}${pick('render')}render`);
  for (const text of [stored, 'א\nב', '- א\n- ב\nג', '*א* [ב](/articles/)', '']) assert.equal(preview(text), formatAnswer(text));

  const previous = globalThis.fetch; globalThis.fetch = async () => new Response(PAGE);
  try {
    const html = await (await worker.fetch(new Request(article.canonicalUrl), envFor(d1(db)))).text();
    assert.ok(html.includes(formatAnswer(stored)));
    assert.equal(html.split(CTA).length, 3);
    const modified = html.match(/"dateModified":"([^"]+)"/)[1];
    const dates = html.match(/<p class="article-dates"[\s\S]*?<\/p>/)[0];
    assert.deepEqual([...dates.matchAll(/datetime="([^"]+)"/g)].map(match => match[1]), ['2026-11-01', modified.slice(0, 10)]);
    await repo.transition(id, 'unpublished');
    const empty = await (await worker.fetch(new Request(article.canonicalUrl), envFor(d1(db)))).text();
    assert.equal(empty.split(CTA).length, 2);
  } finally { globalThis.fetch = previous; db.close(); }
});

test('Q&A Analytics events carry only the article and its language', () => {
  const source = readFileSync(new URL('../../js/articles.js', import.meta.url), 'utf8');
  const sent = [];
  const track = vm.runInNewContext(`${source.match(/const trackQa = .*;/)[0]}trackQa`, { window: { gtag: (...args) => sent.push(args) }, document: { documentElement: { lang: 'ru' } } });
  track({ dataset: { articleId: 'some-article:ru' } }, 'submit');
  assert.equal(JSON.stringify(sent), '[["event","article_qa_submit",{"article_slug":"some-article","article_language":"ru"}]]');
  assert.equal(source.match(/gtag/g).length, 1);
  assert.match(source, /ru: 'Не удалось отправить вопрос/);
});
