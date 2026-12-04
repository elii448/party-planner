// Best-effort, single-process rate limiting for login attempts. This is not a
// distributed limiter; it raises the cost of online guessing on one server and
// resets on restart, which is reasonable for an MVP with no notifications.

type Bucket = { count: number; resetAt: number; limit: number };

const buckets = new Map<string, Bucket>();
const MAX_ENTRIES = 10_000;

export type RateLimitResult = {
  allowed: boolean;
  retryAfterMs?: number;
};

/**
 * Keeps the map bounded without weakening the limiter. Keys can carry
 * caller-supplied text (an email address), so the map needs a ceiling; but
 * evicting a bucket that is currently blocking would let an attacker clear a
 * victim's counter. Expired buckets go first, then the oldest bucket that is
 * not blocking anyone.
 */
function evict(now: number): void {
  for (const [entryKey, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(entryKey);
  }

  if (buckets.size < MAX_ENTRIES) return;

  for (const [entryKey, bucket] of buckets) {
    if (bucket.count <= bucket.limit) {
      buckets.delete(entryKey);
      return;
    }
  }
}

export function rateLimit(
  key: string,
  limit = 10,
  windowMs = 5 * 60 * 1000,
): RateLimitResult {
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    if (buckets.size >= MAX_ENTRIES) evict(now);
    // Every remaining bucket is actively blocking. Refuse to grow the map, and
    // fail closed: failing open would hand out unlimited attempts to every new
    // key exactly while the limiter is under pressure.
    if (buckets.size >= MAX_ENTRIES) return { allowed: false, retryAfterMs: windowMs };
    buckets.set(key, { count: 1, resetAt: now + windowMs, limit });
    return { allowed: true };
  }

  bucket.count += 1;
  bucket.limit = limit;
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

/** Test helper — the live bucket count, so the bound is assertable. */
export function rateLimitEntryCount(): number {
  return buckets.size;
}
