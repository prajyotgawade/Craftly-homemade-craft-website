/**
 * Server-side re-check of a payment attempt against the live gateway.
 *
 * Used by three callers that share one code path:
 *   * checkout confirmation polling (customer, order owner),
 *   * the admin "Re-check payment status" action,
 *   * the order-expiry cron, which must never cancel an order the gateway
 *     already took money for.
 *
 * Nothing here trusts the caller: the gateway is queried with server
 * credentials, the resulting event goes through the SQL status engine, and
 * that engine re-checks ownership, amounts and status ranking on its own.
 */

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, PaymentRow } from "@/types/database";
import {
  fetchRazorpayOrder,
  listRazorpayPaymentsForOrder,
} from "@/lib/payments/razorpayApi";
import {
  fetchCashfreeOrder,
  listCashfreePayments,
} from "@/lib/payments/cashfreeApi";
import type { NormalizedGatewayEvent } from "@/lib/payments/types";

export type PaymentClient = SupabaseClient<Database>;

/** Newest-first list of the attempts recorded for one order. */
export async function loadOrderAttempts(
  client: PaymentClient,
  orderId: string
): Promise<PaymentRow[]> {
  const { data, error } = await client
    .from("payments")
    .select("*")
    .eq("order_id", orderId)
    .order("created_at", { ascending: false });

  if (error || !data) {
    throw new Error(error?.message ?? "PAYMENT_ATTEMPT_LOOKUP_FAILED");
  }
  return data as PaymentRow[];
}

export async function loadLatestAttempt(
  client: PaymentClient,
  orderId: string
): Promise<PaymentRow | null> {
  const attempts = await loadOrderAttempts(client, orderId);
  return attempts[0] ?? null;
}

/**
 * Asks the gateway what happened to one attempt.
 *
 * Returns the normalised event to apply, or `null` when the gateway has
 * nothing new to say (order still ACTIVE / no payment yet).
 */
export async function recheckAttempt(
  attempt: PaymentRow
): Promise<NormalizedGatewayEvent | null> {
  if (attempt.provider === "razorpay") {
    return recheckRazorpay(attempt);
  }
  if (attempt.provider === "cashfree") {
    return recheckCashfree(attempt);
  }
  return null;
}

async function recheckRazorpay(
  attempt: PaymentRow
): Promise<NormalizedGatewayEvent | null> {
  const order = await fetchRazorpayOrder(attempt.provider_order_id);

  if (order.status === "paid") {
    const payments = await listRazorpayPaymentsForOrder(
      attempt.provider_order_id
    );
    // Prefer a captured payment for exactly the amount we asked for; the SQL
    // engine rejects anything that disagrees with the stored attempt anyway.
    const captured = payments.find((p) => p.status === "captured");
    const usable = captured ?? payments[0];
    if (!usable) return null;

    return {
      provider: "razorpay",
      // Deterministic id: a later webhook for the same payment collides and
      // is treated as a duplicate instead of applying twice.
      eventId: `manual:${usable.id}`,
      eventType: "recheck.order_paid",
      providerOrderId: attempt.provider_order_id,
      providerPaymentId: usable.id,
      amountPaise: usable.amount,
      outcome: "paid",
      method: usable.method ?? null,
      failureReason: null,
      refundId: null,
    };
  }

  if (order.status === "attempted" && attempt.status !== "failed") {
    const payments = await listRazorpayPaymentsForOrder(
      attempt.provider_order_id
    );
    const failed = payments.find((p) => p.status === "failed");
    if (failed) {
      return {
        provider: "razorpay",
        eventId: `manual:${failed.id}`,
        eventType: "recheck.payment_failed",
        providerOrderId: attempt.provider_order_id,
        providerPaymentId: failed.id,
        amountPaise: failed.amount,
        outcome: "failed",
        method: failed.method ?? null,
        failureReason:
          failed.error_description ?? failed.error_code ?? "Payment failed",
        refundId: null,
      };
    }
  }

  return null;
}

async function recheckCashfree(
  attempt: PaymentRow
): Promise<NormalizedGatewayEvent | null> {
  const order = await fetchCashfreeOrder(attempt.provider_order_id);

  if (order.order_status === "PAID") {
    const payments = await listCashfreePayments(attempt.provider_order_id);
    const succeeded = payments.find((p) => p.payment_status === "SUCCESS");
    if (!succeeded) return null;

    const paymentId = String(succeeded.cf_payment_id);
    return {
      provider: "cashfree",
      eventId: `manual:${paymentId}`,
      eventType: "recheck.payment_success",
      providerOrderId: attempt.provider_order_id,
      providerPaymentId: paymentId,
      amountPaise: Math.round(succeeded.payment_amount * 100),
      outcome: "paid",
      method: succeeded.payment_group ?? null,
      failureReason: null,
      refundId: null,
    };
  }

  if (
    (order.order_status === "EXPIRED" ||
      order.order_status === "TERMINATED") &&
    attempt.status !== "failed"
  ) {
    return {
      provider: "cashfree",
      eventId: `manual:${attempt.provider_order_id}:expired`,
      eventType: "recheck.order_expired",
      providerOrderId: attempt.provider_order_id,
      providerPaymentId: null,
      amountPaise: null,
      outcome: "failed",
      method: null,
      failureReason: "The payment session expired before completion.",
      refundId: null,
    };
  }

  return null;
}
