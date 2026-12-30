const hex = bytes => [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');

export async function rateLimitDigest(salt, trustedKey) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(salt)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(trustedKey)));
}

// The key is derived from trusted platform context by the caller. Only the digest is stored.
export class SaltedRateLimiter {
  constructor({ salt, windowMs = 60_000, limit = 5, clock = Date }) { this.salt = salt; this.windowMs = windowMs; this.limit = limit; this.clock = clock; this.buckets = new Map(); }
  async allow(trustedKey) {
    if (typeof trustedKey !== 'string' || !trustedKey) return false;
    const digest = await rateLimitDigest(this.salt, trustedKey);
    const now = this.clock.now(); const current = this.buckets.get(digest);
    if (!current || current.until <= now) { this.buckets.set(digest, { until: now + this.windowMs, count: 1 }); return true; }
    if (current.count >= this.limit) return false; current.count += 1; return true;
  }
}

export async function consumePublicRateLimit(db, trustedKey, { salt, windowMs = 60_000, limit = 5, clock = Date } = {}) {
  if (typeof trustedKey !== 'string' || !trustedKey || typeof salt !== 'string' || !salt) return false;
  const digest = await rateLimitDigest(salt, trustedKey);
  const now = clock.now();
  const started = new Date(now).toISOString();
  const expires = new Date(now + windowMs).toISOString();
  await db.run('DELETE FROM public_rate_limit_buckets WHERE expires_at<=?', started);
  const row = await db.get('SELECT request_count,expires_at FROM public_rate_limit_buckets WHERE bucket_digest=?', digest);
  if (!row || row.expires_at <= started) {
    await db.run('INSERT INTO public_rate_limit_buckets(bucket_digest,window_started_at,expires_at,request_count) VALUES(?,?,?,1) ON CONFLICT(bucket_digest) DO UPDATE SET window_started_at=excluded.window_started_at,expires_at=excluded.expires_at,request_count=1', digest, started, expires);
    return true;
  }
  if (Number(row.request_count) >= limit) return false;
  const result = await db.run('UPDATE public_rate_limit_buckets SET request_count=request_count+1 WHERE bucket_digest=? AND request_count<?', digest, limit);
  return Boolean(result.changes);
}

export function trustedPlatformKey(request) {
  // CF-Connecting-IP is trusted only when the request carries Cloudflare's platform marker.
  // A direct/local request has no rate-limit identity and is rejected by callers.
  if (!request.cf || typeof request.cf !== 'object') return null;
  const ip = request.headers.get('CF-Connecting-IP');
  return ip ? `cf:${ip}` : null;
}
