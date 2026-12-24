import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import yaml from 'js-yaml';
import { escapeHtml, LANGUAGES, renderArticle, renderHome, renderNotFound, renderService, renderSitemap, routeFor } from '../scripts/build-pages.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const contentYaml = read('content/content.yaml');
const articlesYaml = read('content/articles.yaml');
const site = yaml.load(contentYaml);
const article = (slug, lang, source = articlesYaml) => renderArticle(read('scripts/templates/article.html'), contentYaml, source, slug, lang);
const service = (slug, lang, source = contentYaml) => renderService(read('scripts/templates/service.html'), source, articlesYaml, slug, lang);

test('articles and the personal-training page link one phrase in the text to the right service', () => {
  for (const [slug, target] of [['instagram-facebook-paid-advertising', 'paid-advertising'], ['marketing-consultant-small-business', 'marketing-strategy']]) {
    const link = yaml.load(articlesYaml).articles.find(item => item.slug === slug).blocks.find(block => block.service_link).service_link;
    for (const lang of LANGUAGES) assert.ok(article(slug, lang).includes(`<a href="${routeFor(lang, 'service', target)}">${escapeHtml(link.text[lang])}</a>`), `${lang}/${slug}`);
  }
  for (const lang of LANGUAGES) assert.match(service('personal-social-media-training', lang), new RegExp(`<p>[^<]+<a href="${routeFor(lang, 'service', 'lectures-workshops')}">`));
  const broken = articlesYaml.replace('text: {he: "ניהול פרסום ממומן בפייסבוק ובאינסטגרם"', 'text: {he: "ביטוי שאינו בפסקה"');
  assert.throws(() => article('instagram-facebook-paid-advertising', 'he', broken), /exactly once/);
});

test('extra service sections render every heading, paragraph and point', () => {
  for (const slug of ['paid-advertising', 'lectures-workshops']) {
    const item = site.services.items.find(entry => entry.slug === slug);
    const { sections } = item.page || item.marketing_page;
    for (const lang of LANGUAGES) {
      const html = service(slug, lang);
      for (const section of sections) {
        assert.ok(html.includes(`<h2>${escapeHtml(section.title[lang])}</h2>`));
        for (const value of [...(section.paragraphs || []), ...(section.points || [])]) assert.ok(html.includes(`>${escapeHtml(value[lang])}</`));
      }
    }
  }
});

test('owner-supplied dates reach the Article data and the sitemap, and bad dates fail the build', () => {
  const dated = (published, updated) => articlesYaml.replace(/(slug: organic-instagram-marketing\n    order: 1\n    published: )null/, `$1${published}${updated ? `\n    updated: ${updated}` : ''}`);
  const source = dated('2026-01-05', '"2026-02-01"');
  const html = article('organic-instagram-marketing', 'he', source);
  assert.match(html, /"datePublished":"2026-01-05","dateModified":"2026-02-01"/);
  assert.equal(renderSitemap(source).split('<lastmod>2026-02-01</lastmod>').length - 1, 3);
  assert.doesNotMatch(renderSitemap(), /lastmod/);
  assert.throws(() => renderSitemap(dated('"05/01/2026"')), /YYYY-MM-DD/);
  assert.throws(() => renderSitemap(dated('2026-02-01', '2026-01-05')), /earlier published date/);
});

test('404 page is not indexable and links home, services and articles in every language', () => {
  const html = renderNotFound(read('scripts/templates/404.html'), contentYaml);
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.doesNotMatch(html, /rel="(?:canonical|alternate)"|\{\{/);
  assert.equal(html.split('<h1').length - 1, 1);
  const main = html.match(/<main\b[\s\S]*<\/main>/)[0];
  for (const lang of LANGUAGES) for (const href of [routeFor(lang, 'home'), routeFor(lang, 'articles'), routeFor(lang, 'service', 'paid-advertising')]) assert.ok(main.includes(`href="${href}"`), href);
});

test('analytics stays off without an ID, and with one it loads on the page and counts WhatsApp clicks', () => {
  const home = source => renderHome(read('index.html'), source);
  const withId = id => contentYaml.replace('ga4_measurement_id: null', `ga4_measurement_id: ${id}`);
  assert.doesNotMatch(renderNotFound(read('scripts/templates/404.html'), contentYaml) + service('paid-advertising', 'he'), /googletagmanager|analytics\.js/);
  assert.match(home(withId('G-TEST123')), /gtag\/js\?id=G-TEST123"><\/script>\s*<script defer src="\/js\/analytics\.js" data-ga4-id="G-TEST123">/);
  assert.throws(() => home(withId('UA-1')), /ga4_measurement_id/);

  let click;
  const window = {};
  const document = { currentScript: { dataset: { ga4Id: 'G-TEST123' } }, addEventListener: (_type, handler) => { click = handler; } };
  vm.runInNewContext(read('js/analytics.js'), { window, document, Date });
  click({ target: { closest: () => null } });
  assert.equal(window.dataLayer.length, 2);
  click({ target: { closest: () => ({}) } });
  assert.deepEqual([...window.dataLayer[2]], ['event', 'whatsapp_click']);
});
