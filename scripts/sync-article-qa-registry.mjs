import { ARTICLE_REGISTRY } from '../qa/src/registry.js';

const required = ['CLOUDFLARE_ACCOUNT_ID', 'AQA_D1_DATABASE_ID', 'AQA_CLOUDFLARE_API_TOKEN'];
for (const key of required) if (!process.env[key]) throw new Error(`missing_${key.toLowerCase()}`);
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(process.env.AQA_D1_DATABASE_ID)) throw new Error('invalid_dedicated_d1_id');

const endpoint = `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/d1/database/${process.env.AQA_D1_DATABASE_ID}/query`;
async function query(sql, params = []) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.AQA_CLOUDFLARE_API_TOKEN}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ sql, params })
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.success !== true) throw new Error(`d1_query_failed_${response.status}`);
  return body.result?.[0]?.results || [];
}

export async function syncRegistry() {
  for (let offset = 0; offset < ARTICLE_REGISTRY.length; offset += 10) {
    const batch = ARTICLE_REGISTRY.slice(offset, offset + 10);
    const values = batch.map(() => '(?,?,?,?,?,?,?)').join(',');
    const params = batch.flatMap(item => [item.articleId, item.locale, item.slug, item.title, item.canonicalUrl, item.sourceVersion, item.enabled ? 1 : 0]);
    await query(`INSERT INTO article_registry (article_id,locale,slug,title,canonical_url,source_version,enabled) VALUES ${values} ON CONFLICT(article_id,locale) DO UPDATE SET slug=excluded.slug,title=excluded.title,canonical_url=excluded.canonical_url,source_version=excluded.source_version,enabled=excluded.enabled`, params);
  }
  const actual = await query('SELECT article_id,locale,slug,title,canonical_url,source_version,enabled FROM article_registry ORDER BY article_id,locale');
  const expected = ARTICLE_REGISTRY.map(item => ({ ...item, enabled: item.enabled ? 1 : 0 })).sort((a, b) => `${a.articleId}|${a.locale}`.localeCompare(`${b.articleId}|${b.locale}`));
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error('article_registry_drift');
  return { count: actual.length, locales: Object.fromEntries(['he', 'en', 'ru'].map(locale => [locale, actual.filter(item => item.locale === locale).length])) };
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(JSON.stringify(await syncRegistry()));
