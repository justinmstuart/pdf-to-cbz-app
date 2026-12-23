export interface RateLimitOptions {
  maxRequests: number;
  windowMs: number;
  now?: number;
  maxBuckets?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
  resetAt: number;
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const DEFAULT_MAX_BUCKETS = 10_000;
const buckets = new Map<string, RateLimitBucket>();

function pruneBuckets(now: number, maxBuckets: number): void {
  if (buckets.size < maxBuckets) return;

  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) {
      buckets.delete(key);
    }
  }

  while (buckets.size >= maxBuckets) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey === undefined) break;
    buckets.delete(oldestKey);
  }
}

export function checkRateLimit(
  key: string,
  {
    maxRequests,
    windowMs,
    now = Date.now(),
    maxBuckets = DEFAULT_MAX_BUCKETS,
  }: RateLimitOptions,
): RateLimitResult {
  const current = buckets.get(key);

  if (!current || current.resetAt <= now) {
    if (!current) {
      pruneBuckets(now, maxBuckets);
    }
    const resetAt = now + windowMs;
    buckets.set(key, { count: 1, resetAt });
    return { allowed: true, retryAfterSeconds: 0, resetAt };
  }

  if (current.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
      resetAt: current.resetAt,
    };
  }

  current.count += 1;
  return { allowed: true, retryAfterSeconds: 0, resetAt: current.resetAt };
}

export function getClientIp(
  headers: Headers,
  trustProxyHeaders = false,
): string | null {
  if (trustProxyHeaders) {
    const forwardedFor = headers.get('x-forwarded-for');
    if (forwardedFor) {
      const firstHop = forwardedFor.split(',')[0]?.trim();
      if (firstHop) return firstHop;
    }

    const realIp = headers.get('x-real-ip')?.trim();
    if (realIp) return realIp;
  }

  // The Web Request API does not expose the socket address. Return null
  // instead of collapsing every caller into a shared "unknown" bucket, which
  // would let one client exhaust the limit for everyone.
  return null;
}

export function refundRateLimit(
  key: string,
  resetAt: number,
  now = Date.now(),
): void {
  const current = buckets.get(key);
  if (!current || current.resetAt !== resetAt || current.resetAt <= now) {
    return;
  }
  if (current.count > 0) {
    current.count -= 1;
  }
}

export function resetRateLimit(): void {
  buckets.clear();
}
