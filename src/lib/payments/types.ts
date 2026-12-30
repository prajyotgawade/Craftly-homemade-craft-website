/**
 * Shared payment types for the gateway layer (Phase 8D).
 *
 * Everything in this file is transport agnostic: no fetch, no Supabase, no
 * Next.js imports, so the normalisation and evaluation logic stays unit
 * testable in plain Node.
 */

export type GatewayProvider = "razorpay" | "cashfree";

/** Outcome of a single gateway event. Mirrors the SQL engine's vocabulary. */
export type GatewayOutcome = "paid" | "failed" | "refunded" | "pending";

/** Status of one payment attempt as stored in `payments.status`. */
export type PaymentAttemptStatus =
  | "created"
  | "pending"
  | "paid"
  | "failed"
  | "refunded"
  | "partially_refunded";

/**
 * A gateway webhook (or a server-side verification) reduced to the exact
 * fields the SQL status engine needs. Amounts are always paise.
 */
export interface NormalizedGatewayEvent {
  provider: GatewayProvider;
  /**
   * Idempotency key. Webhooks use the provider's event id header; manual
   * verification synthesises a deterministic id so replays collide.
   */
  eventId: string;
  /** Gateway event name (stored as `payments.raw_status`). */
  eventType: string;
  providerOrderId: string;
  providerPaymentId: string | null;
  /** Amount exactly as the gateway reports it, in paise. Null when unknown. */
  amountPaise: number | null;
  outcome: GatewayOutcome;
  method: string | null;
  failureReason: string | null;
  refundId: string | null;
}

/** Which gateways the server can actually serve right now. */
export interface PaymentAvailability {
  /** `mock` runs the simulated sheet, `supabase` runs real gateways. */
  mode: "mock" | "supabase";
  razorpay: boolean;
  cashfree: boolean;
  /** Public Razorpay key id — only present when Razorpay is configured. */
  razorpayKeyId: string | null;
  /** `sandbox` | `production` — only present when Cashfree is configured. */
  cashfreeEnvironment: "sandbox" | "production" | null;
}
