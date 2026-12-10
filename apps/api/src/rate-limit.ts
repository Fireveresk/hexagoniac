export interface RateLimitOptions {
  readonly windowMs: number;
  readonly max: number;
}

export interface RateLimiter {
  /** true — запрос разрешён; false — лимит исчерпан. */
  consume(key: string, now?: number): boolean;
  reset(): void;
}

/**
 * Простой fixed-window лимитер в памяти процесса.
 * Достаточен для MVP; при горизонтальном масштабировании заменяется внешним хранилищем.
 */
export function createRateLimiter({ windowMs, max }: RateLimitOptions): RateLimiter {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  function prune(now: number): void {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }

  function consume(key: string, now = Date.now()): boolean {
    const bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      if (buckets.size > 10_000) prune(now);
      return true;
    }
    if (bucket.count >= max) return false;
    bucket.count += 1;
    return true;
  }

  return {
    consume,
    reset: () => buckets.clear(),
  };
}
