import { D1Adapter } from './src/d1.js';
import { ArticleQaRepository } from './src/domain.js';
import { trustedPlatformKey, consumePublicRateLimit } from './src/rate-limit.js';
import { ARTICLE_REGISTRY } from './src/registry.js';
import { renderQaSection } from './src/public-html.js';

const MAX_BODY = 16_384;
const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
const readJson = async request => {
  const declared = Number(request.headers.get('Content-Length'));
  if (declared > MAX_BODY) throw new Error('too_large');
  const text = await request.text(); if (text.length > MAX_BODY) throw new Error('too_large');
  return JSON.parse(text);
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // The zone sends http:// here before the origin can redirect it, so these routes redirect it themselves.
    if (url.protocol === 'http:' && url.hostname === env.AQA_PUBLIC_HOST && env.AQA_ALLOW_INSECURE_LOCAL !== 'true' && ['GET', 'HEAD'].includes(request.method)) {
      url.protocol = 'https:'; url.port = '';
      return Response.redirect(url.href, 301);
    }
    const match = url.pathname.match(/^\/api\/article-qa\/([^/]+)(?:\/(vote|votes|submit)(?:\/([^/]+))?)?$/);
    const articlePath = url.pathname.match(/^(\/|\/(en|ru)\/)articles\/([a-z0-9-]+)\/?$/);
    const sitemapPath = url.pathname === '/sitemap.xml';
    const matchingPath = match || articlePath || sitemapPath;
    if (!matchingPath) return fetchOrigin(request, env);
    if (!isValidatedConfig(url, env) || env.AQA_ENABLED !== 'true') {
      return match ? json(404, { ok: false, error: 'not_found' }) : fetchOrigin(request, env);
    }
    if (sitemapPath) return composeSitemap(request, env);
    if (!match && !articlePath) return json(404, { ok: false, error: 'not_found' });
    if (!match) return composeArticle(request, env, url, articlePath);
    if (!env.DB) return json(503, { ok: false, error: 'unavailable' });
    const articleId = decodeURIComponent(match[1]); const action = match[2]; const questionId = match[3];
    const repo = new ArticleQaRepository(new D1Adapter(env.DB), { tokenSecret: env.AQA_TOKEN_SECRET || '' });
    if (!action && request.method === 'GET') return json(200, { ok: true, items: await repo.listPublic(articleId, url.searchParams.get('locale') || 'he', url.searchParams.get('limit') || 20) });
    if (action === 'submit' && request.method === 'POST') {
      const platformKey = trustedPlatformKey(request);
      if (!platformKey || !(await consumePublicRateLimit(new D1Adapter(env.DB), platformKey, { salt: env.AQA_RATE_LIMIT_SALT || env.AQA_TOKEN_SECRET || '' }))) return json(429, { ok: false, error: 'rate_limited' });
      const origin = request.headers.get('Origin');
      if (!origin || !(env.AQA_ORIGINS || '').split(',').map(v => v.trim()).includes(origin)) return json(403, { ok: false, error: 'origin' });
      let body; try { body = await readJson(request); } catch (error) { return json(error.message === 'too_large' ? 413 : 400, { ok: false, error: 'body' }); }
      const result = await repo.submit({ ...body, articleId });
      return result.ok ? json(result.replay ? 200 : 201, { ok: true, id: result.id, replay: Boolean(result.replay) }) : json(422, { ok: false, error: result.field });
    }
    // vote/<answer> sets one vote; votes returns this browser's selections. The token travels in the body, never the URL.
    if ((action === 'vote' || action === 'votes') && request.method === 'POST') {
      if ((action === 'vote') !== Boolean(questionId)) return json(404, { ok: false, error: 'not_found' });
      const origin = request.headers.get('Origin');
      if (!origin || !(env.AQA_ORIGINS || '').split(',').map(v => v.trim()).includes(origin)) return json(403, { ok: false, error: 'origin' });
      try {
        if (action === 'vote') {
          const platformKey = trustedPlatformKey(request);
          if (!platformKey || !(await consumePublicRateLimit(new D1Adapter(env.DB), `vote:${platformKey}`, { salt: env.AQA_RATE_LIMIT_SALT, limit: 30 }))) return json(429, { ok: false, error: 'rate_limited' });
        }
        let body; try { body = await readJson(request); } catch (error) { return json(error.message === 'too_large' ? 413 : 400, { ok: false, error: 'body' }); }
        if (action === 'votes') return json(200, { ok: true, items: await repo.voteState(articleId, url.searchParams.get('locale') || 'he', body?.token) });
        return json(200, await repo.helpful(questionId, body?.token, body?.vote, articleId));
      } catch (error) {
        if (error.message === 'not_found') return json(404, { ok: false, error: 'not_found' });
        if (error.message === 'invalid_vote' || error.message === 'invalid_vote_token') return json(400, { ok: false, error: 'body' });
        return json(503, { ok: false, error: 'unavailable' });
      }
    }
    return json(405, { ok: false, error: 'method' });
  }
};

async function composeArticle(request, env, url, articlePath) {
  const locale = articlePath[2] || 'he'; const slug = articlePath[3];
  const registry = ARTICLE_REGISTRY.find(item => item.slug === slug && item.locale === locale && item.enabled);
  if (!registry) return fetchOrigin(request, env);
  const unconditional = new Headers(request.headers); unconditional.delete('If-None-Match'); unconditional.delete('If-Modified-Since');
  const origin = await fetchOrigin(new Request(request, { headers: unconditional }), env);
  if (!origin.ok) return origin;
  try {
    const html = await origin.text();
    if (!html.includes('<!--ARTICLE_QA-->')) return new Response(html, origin);
    const repo = new ArticleQaRepository(new D1Adapter(env.DB), { tokenSecret: env.AQA_TOKEN_SECRET || '' });
    const items = await repo.listPublic(registry.articleId, locale, 50);
    const modifiedAt = await repo.publicArticleModifiedAt(registry.articleId, locale);
    // The page's own WhatsApp button, with its message about this article, is repeated after published answers.
    const cta = items.length ? html.match(/<p class="service-cta">[\s\S]*?<\/p>/)?.[0] : '';
    const section = renderQaSection({ articleId: registry.articleId, locale, items, cta });
    const composed = addVisibleModified(addArticleModified(html.replace('<!--ARTICLE_QA-->', () => section), modifiedAt), modifiedAt, locale);
    const etag = `W/"${await digest(composed)}"`;
    if (request.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': 'public, no-cache, must-revalidate' } });
    const headers = new Headers(origin.headers); headers.set('ETag', etag); headers.set('Cache-Control', 'public, no-cache, must-revalidate'); headers.set('Content-Type', 'text/html; charset=utf-8'); for (const name of ['Content-Length', 'Last-Modified', 'Expires', 'Age']) headers.delete(name);
    return new Response(composed, { status: origin.status, headers });
  } catch { return origin; }
}

async function composeSitemap(request, env) {
  const origin = await fetchOrigin(request, env);
  if (!origin.ok || !env.DB) return origin;
  try {
    const modified = await new ArticleQaRepository(new D1Adapter(env.DB)).publicArticleModifiedAtAll();
    const source = await origin.text();
    const sitemap = source.replace(/<url>[\s\S]*?<\/url>/g, block => {
      const location = block.match(/<loc>([^<]+)<\/loc>/)?.[1];
      const article = ARTICLE_REGISTRY.find(item => item.canonicalUrl === location);
      const timestamp = article && modified.get(`${article.articleId}|${article.locale}`);
      return timestamp ? addSitemapLastmod(block, timestamp) : block;
    });
    const etag = `W/"${await digest(sitemap)}"`;
    if (request.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': 'public, no-cache, must-revalidate' } });
    const headers = new Headers(origin.headers); headers.set('ETag', etag); headers.set('Cache-Control', 'public, no-cache, must-revalidate'); headers.set('Content-Type', 'application/xml; charset=utf-8'); headers.delete('Content-Length');
    return new Response(sitemap, { status: origin.status, headers });
  } catch { return origin; }
}

function addSitemapLastmod(block, timestamp) {
  const current = block.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1];
  if (current && Date.parse(current) >= Date.parse(timestamp)) return block;
  return current ? block.replace(/<lastmod>[^<]+<\/lastmod>/, `<lastmod>${timestamp}</lastmod>`) : block.replace('</loc>', `</loc><lastmod>${timestamp}</lastmod>`);
}

function addArticleModified(html, timestamp) {
  if (!timestamp) return html;
  return html.replace(/(<script\b[^>]*type=["']application\/ld\+json["'][^>]*>)([\s\S]*?)(<\/script>)/gi, (_match, open, payload, close) => {
    try {
      const data = JSON.parse(payload);
      const articles = data?.['@graph']?.filter(item => item?.['@type'] === 'Article') || [];
      if (!articles.length) return _match;
      for (const article of articles) if (!article.dateModified || Date.parse(article.dateModified) < Date.parse(timestamp)) article.dateModified = timestamp;
      return `${open}${JSON.stringify(data).replaceAll('<', '\\u003c')}${close}`;
    } catch { return _match; }
  });
}

// Keeps the "updated" date readers see equal to the dateModified above.
function addVisibleModified(html, timestamp, locale) {
  if (!timestamp) return html;
  return html.replace(/<p class="article-dates" data-updated-label="([^"]*)">([\s\S]*?)<\/p>/, (whole, label, spans) => {
    const day = new Date(timestamp).toISOString().slice(0, 10);
    const dates = [...spans.matchAll(/datetime="([^"]+)"/g)].map(match => match[1]);
    if (!dates.length || dates.some(date => date >= day)) return whole;
    const published = spans.match(/<span>[\s\S]*?<\/span>/)[0];
    const text = new Intl.DateTimeFormat({ he: 'he-IL', en: 'en-GB', ru: 'ru-RU' }[locale], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(timestamp));
    return `<p class="article-dates" data-updated-label="${label}">${published}<span>${label} <time datetime="${day}">${text}</time></span></p>`;
  });
}

async function fetchOrigin(request, env) {
  const url = new URL(request.url);
  if (!validPublicHost(url, env)) return new Response('Not found', { status: 404 });
  // The Worker route is intentionally narrow. The normal same-host fetch is
  // sent to the existing DNS/origin path and preserves the original URL/Host.
  return fetch(request);
}

function validPublicHost(url, env) {
  const local = env.AQA_ALLOW_INSECURE_LOCAL === 'true' && env.AQA_PUBLIC_HOST === '127.0.0.1';
  return (url.protocol === 'https:' || (url.protocol === 'http:' && local))
    && /^[a-z0-9.-]+$/i.test(env.AQA_PUBLIC_HOST || '')
    && url.hostname === env.AQA_PUBLIC_HOST;
}

function isValidatedConfig(url, env) {
  if (!validPublicHost(url, env) || !env.DB || !env.AQA_TOKEN_SECRET || !env.AQA_RATE_LIMIT_SALT) return false;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(env.AQA_D1_DATABASE_ID || '')) return false;
  if (env.AQA_D1_DATABASE_NAME !== 'katya-article-qa') return false;
  const local = env.AQA_ALLOW_INSECURE_LOCAL === 'true' && env.AQA_PUBLIC_HOST === '127.0.0.1';
  const publicOrigin = local ? url.origin : `https://${env.AQA_PUBLIC_HOST}`;
  return (env.AQA_ORIGINS || '').split(',').map(value => value.trim()).includes(publicOrigin);
}

async function digest(value) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].map(byte => byte.toString(16).padStart(2, '0')).join(''); }
