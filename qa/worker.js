import { D1Adapter } from './src/db.js';
import { ArticleQaRepository } from './src/domain.js';
import { trustedPlatformKey } from './src/rate-limit.js';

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
    if (env.AQA_ENABLED !== 'true') return json(404, { ok: false, error: 'not_found' });
    const url = new URL(request.url); const match = url.pathname.match(/^\/api\/article-qa\/([^/]+)(?:\/(vote|submit))?$/);
    if (!match) return json(404, { ok: false, error: 'not_found' });
    if (!env.DB) return json(503, { ok: false, error: 'unavailable' });
    const articleId = decodeURIComponent(match[1]); const action = match[2];
    const repo = new ArticleQaRepository(new D1Adapter(env.DB), { tokenSecret: env.AQA_TOKEN_SECRET || '' });
    if (!action && request.method === 'GET') return json(200, { ok: true, items: await repo.listPublic(articleId, url.searchParams.get('locale') || 'he', url.searchParams.get('limit') || 20) });
    if (action === 'submit' && request.method === 'POST') {
      const platformKey = trustedPlatformKey(request);
      if (!platformKey || (env.AQA_LIMITER && !(await env.AQA_LIMITER.limit({ key: platformKey })).success)) return json(429, { ok: false, error: 'rate_limited' });
      const origin = request.headers.get('Origin');
      if (!origin || !(env.AQA_ORIGINS || '').split(',').map(v => v.trim()).includes(origin)) return json(403, { ok: false, error: 'origin' });
      let body; try { body = await readJson(request); } catch (error) { return json(error.message === 'too_large' ? 413 : 400, { ok: false, error: 'body' }); }
      const result = await repo.submit({ ...body, articleId });
      return result.ok ? json(result.replay ? 200 : 201, { ok: true, id: result.id, replay: Boolean(result.replay) }) : json(422, { ok: false, error: result.field });
    }
    if (action === 'vote' && request.method === 'POST') {
      let body; try { body = await readJson(request); } catch { return json(400, { ok: false, error: 'body' }); }
      try { return json(200, await repo.helpful(articleId, body.token)); } catch { return json(404, { ok: false, error: 'not_found' }); }
    }
    return json(405, { ok: false, error: 'method' });
  }
};
