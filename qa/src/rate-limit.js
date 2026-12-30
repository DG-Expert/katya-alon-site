import { createHmac } from 'node:crypto';

// The key is derived from trusted platform context by the caller. This object stores only a digest.
export class SaltedRateLimiter {
  constructor({ salt, windowMs = 60_000, limit = 5, clock = Date }) { this.salt = salt; this.windowMs = windowMs; this.limit = limit; this.clock = clock; this.buckets = new Map(); }
  allow(trustedKey) {
    if (typeof trustedKey !== 'string' || !trustedKey) return false;
    const digest = createHmac('sha256', this.salt).update(trustedKey).digest('hex');
    const now = this.clock.now(); const current = this.buckets.get(digest);
    if (!current || current.until <= now) { this.buckets.set(digest, { until: now + this.windowMs, count: 1 }); return true; }
    if (current.count >= this.limit) return false; current.count += 1; return true;
  }
}

export function trustedPlatformKey(request) {
  // CF-Connecting-IP is trusted only when the request carries Cloudflare's platform marker.
  // A direct/local request has no rate-limit identity and is rejected by callers.
  if (!request.cf || typeof request.cf !== 'object') return null;
  const ip = request.headers.get('CF-Connecting-IP');
  return ip ? `cf:${ip}` : null;
}
