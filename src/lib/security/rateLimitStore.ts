/**
 * Pure rate-limit store primitives (Phase 8F).
 *
 * Split from `rateLimit.ts` so this file stays free of `server-only` and
 * env reads — Node tests import it directly. The server-only facade
 * (Supabase adapter + store selection) lives in `rateLimit.ts`.
 */

export interface RateLimitDecision {
  allowed: boolean;
  /** Seconds until the next attempt is allowed (0 when allowed). */
  retryAfterSec: number;
}

export interface RateLimitStore {
  /** Records one attempt for `key` and reports whether it is allowed. */
  hit(key: string, limit: number, windowSec: number): Promise<RateLimitDecision>;
}

/** In-memory sliding window: bounded, self-pruning, per server instance. */
export class MemoryRateLimitStore implements RateLimitStore {
  private readonly hits = new Map<string, number[]>();
  private readonly maxKeys: number;

  constructor(maxKeys = 5000) {
    this.maxKeys = maxKeys;
  }

  async hit(key: string, limit: number, windowSec: number): Promise<RateLimitDecision> {
    const now = Date.now();
    const cutoff = now - windowSec * 1000;
    const list = (this.hits.get(key) ?? []).filter((at) => at > cutoff);

    if (list.length >= limit) {
      this.hits.set(key, list);
      const oldest = list[0] ?? now;
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((oldest + windowSec * 1000 - now) / 1000)),
      };
    }

    list.push(now);
    this.hits.set(key, list);

    // Keep the map bounded: drop the oldest keys first.
    if (this.hits.size > this.maxKeys) {
      for (const existingKey of this.hits.keys()) {
        if (this.hits.size <= this.maxKeys) break;
        if (existingKey !== key) this.hits.delete(existingKey);
      }
    }

    return { allowed: true, retryAfterSec: 0 };
  }
}
