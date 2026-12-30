/**
 * Shared rate limiting behind a small interface (Phase 8F).
 *
 * Store choice (documented in docs/LAUNCH.md):
 *   * `SupabaseRateLimitStore` — the default in Supabase mode: one
 *     `rate_limits` row per (key, fixed window), incremented atomically by
 *     the `rate_limit_hit` SQL function. Survives serverless cold starts and
 *     works across Vercel instances. Requires SUPABASE_SERVICE_ROLE_KEY.
 *   * `MemoryRateLimitStore` — fallback when the service key or Supabase is
 *     missing (mock mode, local dev): sliding window per instance. Basic
 *     protection only; documented as such.
 *
 * Applied to login-adjacent, order, payment, review and client-error
 * endpoints. The ImageKit upload-auth endpoint keeps its own DB guard
 * (`imagekit_auth_guard` RPC, migration 006).
 *
 * Server-only: reads env to pick the store.
 */

import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { isSupabaseMode } from "@/lib/config/dataMode";

export {
  MemoryRateLimitStore,
  type RateLimitDecision,
  type RateLimitStore,
} from "./rateLimitStore";

import type { RateLimitStore, RateLimitDecision } from "./rateLimitStore";
import { MemoryRateLimitStore } from "./rateLimitStore";

/** Fixed-window counter backed by the `rate_limits` table. */
export class SupabaseRateLimitStore implements RateLimitStore {
  private readonly client: SupabaseClient<Database>;

  constructor(client: SupabaseClient<Database>) {
    this.client = client;
  }

  async hit(key: string, limit: number, windowSec: number): Promise<RateLimitDecision> {
    const { data, error } = await this.client.rpc("rate_limit_hit", {
      p_key: key,
      p_limit: limit,
      p_window_sec: windowSec,
    });

    // Fail open with the in-memory store rather than blocking checkout when
    // the database is briefly unavailable — rate limiting is a guard rail,
    // not a business rule.
    if (error || typeof data !== "number") {
      return memoryFallback.hit(key, limit, windowSec);
    }

    if (data > limit) {
      const now = Date.now();
      const windowStart = Math.floor(now / (windowSec * 1000)) * windowSec * 1000;
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((windowStart + windowSec * 1000 - now) / 1000)),
      };
    }
    return { allowed: true, retryAfterSec: 0 };
  }
}

const memoryFallback = new MemoryRateLimitStore();

let cachedStore: RateLimitStore | null = null;

/** Process-wide store: Supabase when configured, memory otherwise. */
export function getRateLimitStore(): RateLimitStore {
  if (cachedStore) return cachedStore;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (isSupabaseMode() && url && serviceKey) {
    const client = createClient<Database>(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    cachedStore = new SupabaseRateLimitStore(client);
  } else {
    cachedStore = memoryFallback;
  }
  return cachedStore;
}

/** Test helper: swaps the cached store (unit tests only). */
export function setRateLimitStoreForTests(store: RateLimitStore | null): void {
  cachedStore = store;
}

export interface EnforceRateLimitInput {
  /** Stable scope name, e.g. "order_create" — part of the counter key. */
  scope: string;
  limit: number;
  windowSec: number;
  /** User id when known (preferred); falls back to the caller IP. */
  userId?: string | null;
}

export interface RateLimitedResult {
  ok: false;
  code: "RATE_LIMITED";
  message: string;
  retryAfterSec: number;
}

export type RateLimitOutcome = { ok: true } | RateLimitedResult;

/**
 * Records one attempt and returns `{ok:false, code:"RATE_LIMITED"}` when the
 * caller is over the limit — shaped so server actions can return it directly.
 */
export async function enforceRateLimit(
  input: EnforceRateLimitInput
): Promise<RateLimitOutcome> {
  const identity = input.userId || (await callerIp()) || "anonymous";
  const key = `${input.scope}:${identity}`;

  const decision = await getRateLimitStore().hit(key, input.limit, input.windowSec);
  if (decision.allowed) return { ok: true };

  return {
    ok: false,
    code: "RATE_LIMITED",
    message: "Too many attempts. Please wait a moment and try again.",
    retryAfterSec: decision.retryAfterSec,
  };
}

/** First hop of x-forwarded-for (set by Vercel/load balancers). */
async function callerIp(): Promise<string | null> {
  try {
    const { headers } = await import("next/headers");
    const forwarded = headers().get("x-forwarded-for");
    if (forwarded) return forwarded.split(",")[0].trim();
    return headers().get("x-real-ip");
  } catch {
    return null;
  }
}
