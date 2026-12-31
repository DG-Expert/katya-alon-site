import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import yaml from 'js-yaml';
import { buildPages, enabledServices, LANGUAGES, renderHome, renderSitemap, renderWorkshops, routeFor, urlFor, workshopPageEnabled } from '../scripts/build-pages.mjs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const projectRoot = new URL('../', import.meta.url);
const readProjectFile = path => readFileSync(new URL(path, projectRoot), 'utf8');
const withWorkshop = workshopPageEnabled(yaml.load(readProjectFile('content/content.yaml')));
const workshopFiles = withWorkshop ? ['workshops.html'] : [];
const pageCount = LANGUAGES.length * (withWorkshop ? 20 : 19);
const episodeSlugs = yaml.load(readProjectFile('content/podcasts.yaml')).episodes.map(episode => episode.slug);
const serviceSlugs = enabledServices(yaml.load(readProjectFile('content/content.yaml'))).map(service => service.slug);

test('robots.txt allows Googlebot and advertises the canonical sitemap', () => {
  const robots = readProjectFile('robots.txt');
  assert.match(robots, /^User-agent: Googlebot$/m);
  assert.match(robots, /^Allow: \/$/m);
  assert.match(robots, /^Sitemap: https:\/\/katya-alon\.com\/sitemap\.xml$/m);
  assert.doesNotMatch(robots, /^Disallow:/m);
});

test('sitemap contains exactly the reciprocal multilingual canonical endpoints', () => {
  const sitemap = readProjectFile('sitemap.xml');
  assert.match(sitemap, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(sitemap, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9" xmlns:xhtml="http:\/\/www\.w3\.org\/1999\/xhtml">/);

  const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  assert.equal(locations.length, pageCount);
  assert.equal(new Set(locations).size, pageCount);
  for (const lang of LANGUAGES) {
    for (const slug of serviceSlugs) assert.ok(locations.includes(urlFor(lang, 'service', slug)), `${lang}/${slug} missing from sitemap`);
  }
  assert.equal(sitemap, renderSitemap(readProjectFile('content/articles.yaml')));
  assert.ok(locations.every(location => !location.includes('?')));
  assert.equal((sitemap.match(/<url>/g) || []).length, locations.length);
  assert.equal((sitemap.match(/<\/url>/g) || []).length, locations.length);
  const entries = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(match => match[1]);
  for (const entry of entries) {
    const location = entry.match(/<loc>([^<]+)<\/loc>/)[1];
    const path = new URL(location).pathname;
    const [, section, slug = ''] = path.match(/\/(articles|services|podcasts)\/([^/]+)\/$/) || [];
    const page = section === 'services' ? 'service' : section === 'podcasts' ? 'episode' : slug ? 'article' : path.endsWith('/articles/') ? 'articles' : path.endsWith('/podcasts/') ? 'podcasts' : path.endsWith('workshops.html') ? 'workshops' : 'home';
    for (const lang of LANGUAGES) assert.ok(entry.includes(`hreflang="${lang}" href="${urlFor(lang, page, slug)}"`));
    assert.ok(entry.includes(`hreflang="x-default" href="${urlFor('he', page, slug)}"`));
    assert.equal((entry.match(/<xhtml:link /g) || []).length, 4);
  }
  assert.doesNotMatch(sitemap, /[?&]layout=|application\/ld\+json/);
  assert.match(sitemap, /<\/urlset>\s*$/);
});

// Release output carries content-hash cache-busting queries (versionAssets); the rendered source does not.
const unversioned = html => html.replace(/(\.(?:css|js))\?v=[0-9a-f]{10}"/g, '$1"');

test('Pages staging ships prerendered HTML, crawl-control files and nothing private', () => {
  const workflow = readProjectFile('.github/workflows/release.yml');
  const stagingStep = workflow.match(/      - name: Stage only public static files\n        run: \|\n([\s\S]*?)(?=\n      - name:)/)?.[1];
  assert.ok(stagingStep, 'release workflow staging step was not found');

  const script = stagingStep
    .split('\n')
    .map(line => line.replace(/^          /, ''))
    .join('\n');
  const runnerTemp = mkdtempSync(join(tmpdir(), 'katya-pages-stage-'));

  try {
    const result = spawnSync('bash', ['-eu', '-o', 'pipefail', '-c', script], {
      cwd: projectRoot,
      env: { ...process.env, RUNNER_TEMP: runnerTemp },
      encoding: 'utf8'
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);

    for (const file of ['robots.txt', 'sitemap.xml']) {
      assert.equal(
        readFileSync(join(runnerTemp, 'pages', file), 'utf8'),
        readProjectFile(file),
        `${file} must be staged byte-for-byte`
      );
    }

    const stage = join(runnerTemp, 'pages');
    assert.deepEqual(readdirSync(stage).sort(), ['404.html', 'articles', 'assets', 'content', 'css', 'en', 'index.html', 'js', 'podcasts', 'privacy', 'robots.txt', 'ru', 'services', 'sitemap.xml', 'workshops.html']);
    assert.deepEqual(readdirSync(join(stage, 'en')).sort(), ['articles', 'index.html', 'podcasts', 'privacy', 'services', 'workshops.html']);
    assert.deepEqual(readdirSync(join(stage, 'ru')).sort(), ['articles', 'index.html', 'podcasts', 'privacy', 'services', 'workshops.html']);
    for (const directory of ['services', 'en/services', 'ru/services']) assert.deepEqual(readdirSync(join(stage, directory)).sort(), serviceSlugs.sort());
    assert.deepEqual(readdirSync(join(stage, 'content')).sort(), ['articles.yaml', 'content.yaml', 'podcasts.yaml', ...(withWorkshop ? ['workshop.yaml'] : [])]);
    assert.equal(unversioned(readFileSync(join(stage, 'index.html'), 'utf8')), renderHome(readProjectFile('index.html'), readProjectFile('content/content.yaml')));
    if (withWorkshop) assert.equal(unversioned(readFileSync(join(stage, 'workshops.html'), 'utf8')), renderWorkshops(readProjectFile('workshops.html'), readProjectFile('content/workshop.yaml')));
    for (const [lang, directory] of [['he', ''], ['en', 'en'], ['ru', 'ru']]) {
      const prefix = directory ? `${directory}/` : '';
      assert.equal(unversioned(readFileSync(join(stage, prefix, 'index.html'), 'utf8')), renderHome(readProjectFile('index.html'), readProjectFile('content/content.yaml'), lang));
      if (withWorkshop) assert.equal(unversioned(readFileSync(join(stage, prefix, 'workshops.html'), 'utf8')), renderWorkshops(readProjectFile('workshops.html'), readProjectFile('content/workshop.yaml'), lang));
    }
    for (const file of ['', 'en/', 'ru/'].flatMap(prefix => ['index.html', ...workshopFiles].map(name => `${prefix}${name}`))) {
      const html = readFileSync(join(stage, file), 'utf8');
      assert.match(html, /<link rel="canonical" href="https:\/\/katya-alon\.com\/(?:en\/|ru\/)?(?:workshops\.html)?">/);
      assert.equal((html.match(/rel="alternate"/g) || []).length, 4);
      assert.doesNotMatch(html, /HMAC|SECRET|CLOUDFLARE_|GAS_URL|script\.google|workers\.dev|turnstile_site_key/i);
      assert.doesNotMatch(html, /(?:href|src)="\.\//);
      assert.match(html, /<meta property="og:image" content="https:\/\/katya-alon\.com\/assets\/images\/share-(?:he|en|ru)\.jpg">/);
      assert.match(html, /<script type="application\/ld\+json">/);
      assert.doesNotMatch(html, /cdn\.tailwindcss\.com/);
    }
    const tailwindCss = readFileSync(join(stage, 'css', 'tailwind.css'), 'utf8');
    assert.ok(tailwindCss.length > 1_000, 'compiled Tailwind CSS should contain the used utilities');
    assert.match(tailwindCss, /\.lg\\:hidden/);
  } finally {
    rmSync(runnerTemp, { recursive: true, force: true });
  }
});

test('page generation is deterministic', () => {
  const first = mkdtempSync(join(tmpdir(), 'katya-pages-first-'));
  const second = mkdtempSync(join(tmpdir(), 'katya-pages-second-'));
  const slugs = ['organic-instagram-marketing', 'instagram-facebook-paid-advertising', 'instagram-followers-no-customers', 'social-media-marketing-yourself', 'marketing-consultant-small-business', 'instagram-marketing-myths-2026', 'instagram-marketing-funnel', 'instagram-posting-frequency-2026', 'facebook-instagram-advertising-cost', 'how-to-market-yourself'];
  const paths = LANGUAGES.flatMap(lang => {
    const prefix = lang === 'he' ? '' : `${lang}/`;
    return [`${prefix}index.html`, ...workshopFiles.map(file => `${prefix}${file}`), `${prefix}articles/index.html`, `${prefix}podcasts/index.html`, ...episodeSlugs.map(slug => `${prefix}podcasts/${slug}/index.html`), ...slugs.map(slug => `${prefix}articles/${slug}/index.html`),
      ...serviceSlugs.map(slug => `${prefix}services/${slug}/index.html`)];
  });
  assert.equal(paths.length, pageCount);
  try {
    buildPages(first);
    buildPages(second);
    for (const path of paths) assert.equal(readFileSync(join(first, path), 'utf8'), readFileSync(join(second, path), 'utf8'), path);
  } finally {
    rmSync(first, { recursive: true, force: true });
    rmSync(second, { recursive: true, force: true });
  }
});

test('release runs only when started manually', () => {
  const workflow = readProjectFile('.github/workflows/release.yml');
  const triggers = workflow.match(/\non:\n([\s\S]*?)(?=\n\S)/)?.[1] || '';
  assert.deepEqual(triggers.match(/^  [a-z_]+(?=:)/gm), ['  workflow_dispatch']);
});

test('release keeps validate -> prerender check -> Workers -> Pages order', () => {
  const workflow = readProjectFile('.github/workflows/release.yml');
  const job = name => workflow.match(new RegExp(`\\n  ${name}:\\n([\\s\\S]*?)(?=\\n  [a-z-]+:\\n|$)`))?.[1] || '';
  assert.match(job('deploy-worker'), /needs: validate/);
  assert.match(job('prepare-article-qa'), /vars\.AQA_ENABLED/);
  assert.match(job('prepare-article-qa'), /AQA_CLOUDFLARE_API_TOKEN/);
  assert.match(job('prepare-article-qa'), /mode="\$\{AQA_ENABLED:-unset\}"/);
  assert.match(job('prepare-article-qa'), /unset\)/);
  assert.match(job('prepare-article-qa'), /false\)/);
  assert.match(job('prepare-article-qa'), /true\)/);
  assert.match(job('deploy-article-qa'), /needs: \[validate, prepare-article-qa\]/);
  assert.match(job('deploy-article-qa'), /if: needs\.prepare-article-qa\.outputs\.deploy == 'true'/);
  assert.match(job('deploy-article-qa'), /AQA_ENABLED: \$\{\{ needs\.prepare-article-qa\.outputs\.enabled \}\}/);
  assert.match(job('deploy-article-qa'), /workers_dev = false/);
  assert.match(job('deploy-article-qa'), /routes = \[\]/);
  assert.match(job('deploy-article-qa'), /if: needs\.prepare-article-qa\.outputs\.enabled == 'true'/);
  assert.doesNotMatch(job('deploy-article-qa'), /secrets\.CLOUDFLARE_API_TOKEN/);
  assert.match(job('build-pages'), /needs: \[deploy-worker, prepare-article-qa, deploy-article-qa\]/);
  assert.match(job('build-pages'), /if: always\(\)/);
  assert.match(job('build-pages'), /needs\.deploy-article-qa\.result == 'skipped'/);
  assert.doesNotMatch(job('build-pages'), /outputs\.deploy/);
  assert.match(job('deploy-pages'), /needs: build-pages/);
  const validate = job('validate');
  assert.ok(validate.indexOf('npm ci') < validate.indexOf('node scripts/build-pages.mjs'));
  assert.ok(validate.indexOf('node scripts/build-pages.mjs') < validate.indexOf('node --test'));
  const pages = job('build-pages');
  assert.ok(pages.indexOf('npm ci') < pages.indexOf('node scripts/build-pages.mjs'));
  assert.ok(pages.indexOf('node scripts/build-pages.mjs') < pages.indexOf('-type l'), 'symlink check must cover generated output');
});
