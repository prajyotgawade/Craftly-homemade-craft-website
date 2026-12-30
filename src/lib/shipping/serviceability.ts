/**
 * Customer-facing pincode serviceability: caching + rate limiting (8E).
 *
 * The product page and checkout ask "is my pincode deliverable?" far more
 * often than Shiprocket should hear about it, so answers are cached per
 * pincode for a few hours and callers are limited to a small sliding
 * window. Only the friendly outcome (`available` + estimated days) ever
 * reaches the browser — never courier names, charges or internals.
 *
 * Pure module (no env, no `server-only`): the cache class is instantiated
 * by server actions and exercised directly by Node tests.
 */

import type { CourierOption } from "./types";

export interface DeliveryEstimate {
  /** null = "unknown" (Shiprocket not configured) → use the generic ETA. */
  available: boolean | null;
  /** Whole business days until delivery, null when unknown. */
  estimatedDays: number | null;
}

export const SERVICEABILITY_TTL_MS = 4 * 60 * 60 * 1000; // a few hours

/** Best (fewest days) ETA across the courier offers. */
export function estimateFromCouriers(couriers: CourierOption[]): number | null {
  const days = couriers
    .map((courier) => courier.estimatedDays)
    .filter((value): value is number => typeof value === "number" && value > 0);
  if (days.length === 0) return null;
  return Math.max(1, Math.min(...days));
}

export function estimateFor(
  available: boolean,
  couriers: CourierOption[]
): DeliveryEstimate {
  if (!available || couriers.length === 0) {
    return { available: false, estimatedDays: null };
  }
  return { available: true, estimatedDays: estimateFromCouriers(couriers) };
}

interface CacheEntry<T> {
  at: number;
  value: T;
}

/** Tiny TTL map with lazy pruning — no background timers. */
export class TtlCache<T> {
  private readonly entries = new Map<string, CacheEntry<T>>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;

  // Plain fields (not parameter properties) so Node's type-stripping test
  // runner can import this module directly.
  constructor(
    ttlMs: number = SERVICEABILITY_TTL_MS,
    maxEntries = 500,
    now: () => number = Date.now
  ) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.now = now;
  }

  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (this.now() - entry.at > this.ttlMs) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: T): void {
    if (this.entries.size >= this.maxEntries) {
      // Drop the oldest entries so memory stays bounded.
      const cutoff = this.now() - this.ttlMs;
      for (const [existingKey, entry] of this.entries) {
        if (entry.at <= cutoff) this.entries.delete(existingKey);
      }
      while (this.entries.size >= this.maxEntries) {
        const oldest = this.entries.keys().next().value;
        if (oldest === undefined) break;
        this.entries.delete(oldest);
      }
    }
    this.entries.set(key, { at: this.now(), value: value });
  }

  get size(): number {
    return this.entries.size;
  }
}

/**
 * Sliding-window limiter keyed by caller (IP or user id).
 * Rebuilds the window list only when a key is touched.
 */
export class SlidingWindowLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly now: () => number;

  // Plain fields (not parameter properties): see the note on TtlCache.
  constructor(limit: number, windowMs: number, now: () => number = Date.now) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
  }

  /** @returns true when the call is within the limit. */
  allow(key: string): boolean {
    const cutoff = this.now() - this.windowMs;
    const list = (this.hits.get(key) ?? []).filter((at) => at > cutoff);

    if (list.length >= this.limit) {
      this.hits.set(key, list);
      return false;
    }
    list.push(this.now());
    this.hits.set(key, list);

    // Opportunistic cleanup of cold keys keeps the map small.
    if (this.hits.size > 1000) {
      for (const [existingKey, times] of this.hits) {
        if (times.every((at) => at <= cutoff)) this.hits.delete(existingKey);
      }
    }
    return true;
  }
}
