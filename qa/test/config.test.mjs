import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderSitemap } from '../../scripts/build-pages.mjs';
import { ARTICLE_REGISTRY } from '../src/registry.js';

test('Article Q&A packaging is dedicated, disabled by default, and has no queue dependency', () => {
  const config = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  assert.match(config, /name = "katya-article-qa"/);
  assert.match(config, /AQA_ENABLED = "false"/);
  assert.match(config, /\[\[d1_databases\]\]/);
  assert.doesNotMatch(config, /\[\[queues\./);
  assert.doesNotMatch(config, /katya-workshop-registration/);
});

test('sitemap emits every source article in every locale with source dates', () => {
  const sitemap = renderSitemap();
  assert.equal((sitemap.match(/<loc>https:\/\/katya-alon\.com\/(?:en\/|ru\/)?articles\/[a-z0-9-]+\//g) || []).length, ARTICLE_REGISTRY.filter(item => item.enabled).length);
  assert.match(sitemap, /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
});
