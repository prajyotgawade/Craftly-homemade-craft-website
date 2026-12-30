/**
 * Applies normalised gateway outcomes through the SQL status engine.
 *
 * The database function `apply_gateway_payment` (migration 006) is the only
 * place payment and order status change. This module only forwards the
 * verified facts to it, so webhooks, checkout verification, reconciliation
 * and refunds all share one code path — and one set of guarantees:
 * idempotent per event, amount-checked, never downgrading.
 */

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/types/database";
import type { NormalizedGatewayEvent } from "./types";

export interface ApplyGatewayEventResult {
  applied: boolean;
  reason: string;
  orderId: string | null;
  orderStatus: string | null;
  paymentStatus: string | null;
}

type RpcClient = SupabaseClient<Database>;

interface ApplyRpcRow {
  applied?: boolean;
  reason?: string;
  order_id?: string | null;
  order_status?: string | null;
  payment_status?: string | null;
}

/** Forwards one verified event to the SQL engine. Throws on RPC failure. */
export async function applyGatewayEvent(
  client: RpcClient,
  event: NormalizedGatewayEvent,
  payload: Json
): Promise<ApplyGatewayEventResult> {
  const { data, error } = await client.rpc("apply_gateway_payment", {
    p_provider: event.provider,
    p_event_id: event.eventId,
    p_event_type: event.eventType,
    p_payload: payload,
    p_provider_order_id: event.providerOrderId,
    p_provider_payment_id: event.providerPaymentId,
    p_gateway_amount_paise: event.amountPaise,
    p_outcome: event.outcome,
    p_method: event.method,
    p_failure_reason: event.failureReason,
    p_refund_id: event.refundId,
  });

  if (error || !data) {
    throw new Error(error?.message ?? "PAYMENT_APPLY_FAILED");
  }

  const result = data as unknown as ApplyRpcRow;

  return {
    applied: Boolean(result.applied),
    reason: String(result.reason ?? "unknown"),
    orderId: result.order_id ?? null,
    orderStatus: result.order_status ?? null,
    paymentStatus: result.payment_status ?? null,
  };
}

/** Records a new payment attempt for an order (amount comes from SQL). */
export async function recordPaymentAttempt(
  client: RpcClient,
  input: {
    orderId: string;
    provider: "razorpay" | "cashfree";
    providerOrderId: string;
  }
): Promise<{ id: string; amount: number; providerOrderId: string }> {
  const { data, error } = await client.rpc("create_payment_attempt", {
    p_order_id: input.orderId,
    p_provider: input.provider,
    p_provider_order_id: input.providerOrderId,
  });

  if (error || !data) {
    throw new Error(error?.message ?? "PAYMENT_ATTEMPT_FAILED");
  }

  const row = data as unknown as {
    id: string;
    amount: number;
    provider_order_id: string;
  };

  return {
    id: row.id,
    amount: row.amount,
    providerOrderId: row.provider_order_id,
  };
}
