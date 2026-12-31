import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import yaml from 'js-yaml';
import { buildPages, enabledServices, workshopPageEnabled, renderPrivacy, escapeHtml, LANGUAGES, renderArticle, renderHome, renderNotFound, renderService, renderSitemap, routeFor } from '../scripts/build-pages.mjs';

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
  const dated = (published, updated) => articlesYaml.replace(/(slug: organic-instagram-marketing\n    order: 1\n    published: ).*(?:\n    updated: .*)?/, `$1${published}${updated ? `\n    updated: ${updated}` : ''}`);
  const source = dated('2026-01-05', '"2026-02-01"');
  const html = article('organic-instagram-marketing', 'he', source);
  assert.match(html, /"datePublished":"2026-01-05","dateModified":"2026-02-01"/);
  assert.match(html, /<p class="article-dates" data-updated-label="[^"<]+"><span>[^<]+<time datetime="2026-01-05">[^<]+<\/time><\/span><span>[^<]+<time datetime="2026-02-01">[^<]+<\/time><\/span><\/p>/);
  assert.equal(renderSitemap(source).split('<lastmod>2026-02-01</lastmod>').length - 1, 3);
  assert.doesNotMatch(renderSitemap(articlesYaml.replace(/^    (published|updated): .*$/gm, '    $1: null')), /lastmod/);
  assert.throws(() => renderSitemap(dated('"05/01/2026"')), /YYYY-MM-DD/);
  assert.throws(() => renderSitemap(dated('2026-02-01', '2026-01-05')), /earlier published date/);
});

test('404 page is not indexable and links home, services and articles in every language', () => {
  const html = renderNotFound(read('scripts/templates/noindex.html'), contentYaml);
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.doesNotMatch(html, /rel="(?:canonical|alternate)"|\{\{/);
  assert.equal(html.split('<h1').length - 1, 1);
  const main = html.match(/<main\b[\s\S]*<\/main>/)[0];
  for (const lang of LANGUAGES) for (const href of [routeFor(lang, 'home'), routeFor(lang, 'articles'), routeFor(lang, 'service', 'paid-advertising')]) assert.ok(main.includes(`href="${href}"`), href);
});

test('analytics stays off without an ID, and with one it loads on the page and counts WhatsApp clicks', () => {
  const home = source => renderHome(read('index.html'), source);
  const withId = id => contentYaml.replace(/ga4_measurement_id: .*/, `ga4_measurement_id: ${id}`);
  const off = withId('null');
  assert.doesNotMatch(home(off) + renderNotFound(read('scripts/templates/noindex.html'), off) + service('paid-advertising', 'he', off), /googletagmanager|analytics\.js/);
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

test('the workshop switch removes or restores every public trace of the page', () => {
  const as = enabled => contentYaml.replace(/(workshop_page:\n  enabled: )(?:true|false)/, `$1${enabled}`);
  for (const enabled of [true, false]) {
    const outputs = [renderHome(read('index.html'), as(enabled)), service('paid-advertising', 'he', as(enabled)), renderSitemap(articlesYaml, as(enabled))];
    for (const html of outputs) assert.equal(html.includes('workshops.html'), enabled);
  }
  assert.throws(() => renderSitemap(articlesYaml, as('maybe').replace('enabled: maybe', 'enabled: "no"')), /workshop_page/);

  const stage = mkdtempSync(join(tmpdir(), 'katya-workshop-'));
  try {
    mkdirSync(join(stage, 'content'));
    for (const file of ['workshops.html', 'content/workshop.yaml']) cpSync(new URL(`../${file}`, import.meta.url), join(stage, file));
    buildPages(stage);
    const enabled = workshopPageEnabled(site);
    const redirects = LANGUAGES.map(lang => [lang, join(lang === 'he' ? '' : lang, 'workshops.html')]);
    for (const [lang, file] of redirects) {
      const html = readFileSync(join(stage, file), 'utf8');
      const target = `https://katya-alon.com${routeFor(lang, 'service', 'lectures-workshops')}`;
      assert.equal(html.includes(`<meta http-equiv="refresh" content="0; url=${target}">`), !enabled, file);
      if (!enabled) assert.match(html, /<meta name="robots" content="noindex">/);
    }
    assert.equal(existsSync(join(stage, 'content/workshop.yaml')), enabled);
    if (!enabled) for (const file of readdirSync(stage, { recursive: true }).filter(name => name.endsWith('.html'))) assert.doesNotMatch(readFileSync(join(stage, file), 'utf8'), /workshops\.html/, file);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
});

test('privacy page carries the registration notice, and the measurement text only while analytics is on', () => {
  const workshopYaml = read('content/workshop.yaml');
  const notice = yaml.load(workshopYaml).form.privacy_notice;
  for (const lang of LANGUAGES) {
    const render = source => renderPrivacy(read('scripts/templates/noindex.html'), source, workshopYaml, lang);
    const off = render(contentYaml.replace(/ga4_measurement_id: .*/, 'ga4_measurement_id: null'));
    const on = render(contentYaml.replace(/ga4_measurement_id: .*/, 'ga4_measurement_id: G-TEST123'));
    assert.match(off, /<meta name="robots" content="noindex">/);
    assert.ok(off.includes(escapeHtml(notice[lang])));
    for (const paragraph of site.privacy.questions_paragraphs) assert.ok(off.includes(escapeHtml(paragraph[lang])));
    for (const paragraph of site.privacy.analytics_paragraphs) {
      assert.ok(!off.includes(escapeHtml(paragraph[lang])));
      assert.ok(on.includes(escapeHtml(paragraph[lang])));
    }
    assert.ok(service('paid-advertising', lang).includes(`href="${routeFor(lang, 'privacy')}"`));
  }
});

test('every WhatsApp link opens with a message about the topic of its page', () => {
  const hrefs = html => [...html.matchAll(/href="(https:\/\/wa\.me\/[^"]*)"/g)].map(match => match[1].replaceAll('&#39;', "'").replaceAll('&amp;', '&'));
  const text = href => new URL(href).searchParams.get('text');
  const messages = site.whatsapp_messages;
  for (const lang of LANGUAGES) {
    const home = hrefs(renderHome(read('index.html'), contentYaml, lang));
    assert.equal(home.length, 3);
    for (const href of home) assert.equal(text(href), messages.home[lang]);
    for (const item of yaml.load(articlesYaml).articles) {
      const links = hrefs(article(item.slug, lang));
      assert.equal(links.length, 2, `${lang}/${item.slug}: one button after the article, one link in the footer`);
      for (const href of links) assert.ok(text(href).includes(item.title[lang]), `${lang}/${item.slug}`);
    }
    const footers = new Set();
    for (const item of enabledServices(site)) {
      const footer = hrefs(service(item.slug, lang).match(/<footer\b[\s\S]*<\/footer>/)[0]);
      assert.deepEqual(footer, [item.details.contact_cta.href[lang]], `${lang}/${item.slug}`);
      footers.add(text(footer[0]));
    }
    assert.equal(footers.size, enabledServices(site).length, 'each service has its own message');
  }
  const stage = mkdtempSync(join(tmpdir(), 'katya-whatsapp-'));
  try {
    buildPages(stage);
    for (const file of readdirSync(stage, { recursive: true }).filter(name => name.endsWith('.html'))) {
      for (const href of hrefs(readFileSync(join(stage, file), 'utf8'))) assert.ok(text(href) && !text(href).includes('{title}'), `${file}: ${href}`);
    }
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
});
