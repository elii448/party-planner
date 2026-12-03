// Best-effort, single-process rate limiting for login attempts. This is not a
// distributed limiter; it raises the cost of online guessing on one server and
// resets on restart, which is reasonable for an MVP with no notifications.

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();
const MAX_ENTRIES = 10_000;

export type RateLimitResult = {
  allowed: boolean;
  retryAfterMs?: number;
};

export function rateLimit(
  key: string,
  limit = 10,
  windowMs = 5 * 60 * 1000,
): RateLimitResult {
  const now = Date.now();

  if (buckets.size > MAX_ENTRIES) {
    for (const [entryKey, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(entryKey);
    }
  }

  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true };
  }

  bucket.count += 1;
  if (bucket.count > limit) {
    return { allowed: false, retryAfterMs: bucket.resetAt - now };
  }
  return { allowed: true };
}

export function resetRateLimit(key: string): void {
  buckets.delete(key);
}

/** Test helper — the module keeps state between tests otherwise. */
export function resetAllRateLimits(): void {
  buckets.clear();
}
