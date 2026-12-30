import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderSitemap } from '../../scripts/build-pages.mjs';

test('Article Q&A packaging is dedicated, disabled by default, and queue-compatible', () => {
  const config = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  assert.match(config, /name = "katya-article-qa"/);
  assert.match(config, /AQA_ENABLED = "false"/);
  assert.match(config, /\[\[d1_databases\]\]/);
  assert.match(config, /\[\[queues\.producers\]\]/);
  assert.doesNotMatch(config, /katya-workshop-registration/);
});

test('sitemap emits every source article in every locale without fabricated dates', () => {
  const sitemap = renderSitemap();
  assert.equal((sitemap.match(/<loc>https:\/\/katya-alon\.com\/(?:en\/|ru\/)?articles\/[a-z0-9-]+\//g) || []).length, 24);
  assert.doesNotMatch(sitemap, /<lastmod>/);
  assert.doesNotMatch(sitemap, /dateModified/);
});
