/**
 * Webhook payload -> NormalizedGatewayEvent.
 *
 * Defensive by design: anything we do not recognise returns null and the
 * webhook route answers 200 without touching the database. Shapes follow the
 * official payload samples:
 *   Razorpay  https://razorpay.com/docs/webhooks/
 *   Cashfree  https://www.cashfree.com/docs/api-reference/webhooks/payloads-and-signatures
 */

import { createHash } from "node:crypto";
import type { GatewayOutcome, NormalizedGatewayEvent } from "./types";
import { majorAmountToPaise } from "./money";

type Json = Record<string, unknown>;

function asObject(value: unknown): Json | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Json)
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function eventIdFrom(rawBody: string, fallback: string | null): string {
  return fallback && fallback.trim().length > 0
    ? fallback.trim()
    : `sha256:${createHash("sha256").update(rawBody, "utf8").digest("hex")}`;
}

const RAZORPAY_OUTCOMES: Record<string, GatewayOutcome> = {
  "order.paid": "paid",
  "payment.captured": "paid",
  "payment.authorized": "pending",
  "payment.failed": "failed",
  "refund.created": "pending",
  "refund.processed": "refunded",
};

export function normalizeRazorpayEvent(
  payload: unknown,
  eventIdHeader: string | null,
  rawBody: string
): NormalizedGatewayEvent | null {
  const root = asObject(payload);
  if (!root) return null;

  const eventName = asString(root.event);
  if (!eventName) return null;

  const outcome = RAZORPAY_OUTCOMES[eventName];
  if (!outcome) return null;

  const eventPayload = asObject(root.payload);
  if (!eventPayload) return null;

  const payment = asObject(asObject(eventPayload.payment)?.entity);
  const refund = asObject(asObject(eventPayload.refund)?.entity);
  const order = asObject(asObject(eventPayload.order)?.entity);

  const providerOrderId =
    asString(payment?.order_id) ??
    asString(order?.id) ??
    asString(asObject(eventPayload.order)?.order_id);
  if (!providerOrderId) return null;

  const providerPaymentId = asString(payment?.id) ?? asString(refund?.payment_id);

  let amountPaise: number | null = null;
  if (outcome === "refunded") {
    const refundAmount = asNumber(refund?.amount);
    amountPaise = refundAmount === null ? null : Math.round(refundAmount);
  } else {
    const paymentAmount = asNumber(payment?.amount);
    amountPaise = paymentAmount === null ? null : Math.round(paymentAmount);
  }

  const failureReason =
    asString(payment?.error_reason) ??
    asString(payment?.error_description) ??
    asString(payment?.error_code);

  return {
    provider: "razorpay",
    eventId: eventIdFrom(rawBody, eventIdHeader),
    eventType: eventName,
    providerOrderId,
    providerPaymentId,
    amountPaise,
    outcome,
    method: asString(payment?.method),
    failureReason: outcome === "failed" ? failureReason : null,
    refundId: outcome === "refunded" ? asString(refund?.id) : null,
  };
}

export function normalizeCashfreeEvent(
  payload: unknown,
  eventIdHeader: string | null,
  rawBody: string
): NormalizedGatewayEvent | null {
  const root = asObject(payload);
  if (!root) return null;

  const eventType = asString(root.type);
  if (!eventType) return null;

  const data = asObject(root.data);
  if (!data) return null;

  const order = asObject(data.order);
  const payment = asObject(data.payment);
  const refund = asObject(data.refund);

  const providerOrderId =
    asString(order?.order_id) ?? asString(refund?.order_id) ?? asString(payment?.order_id);
  if (!providerOrderId) return null;

  const providerPaymentId =
    asString(payment?.cf_payment_id) ?? asString(refund?.cf_payment_id);

  let outcome: GatewayOutcome;
  switch (eventType) {
    case "PAYMENT_SUCCESS_WEBHOOK":
      outcome = "paid";
      break;
    case "PAYMENT_FAILED_WEBHOOK":
    case "PAYMENT_USER_DROPPED_WEBHOOK":
      outcome = "failed";
      break;
    case "REFUND_STATUS_WEBHOOK":
    case "AUTO_REFUND_STATUS_WEBHOOK": {
      const refundStatus = asString(refund?.refund_status)?.toUpperCase();
      if (refundStatus === "SUCCESS") outcome = "refunded";
      else if (
        refundStatus === "PENDING" ||
        refundStatus === "PENDING_APPROVAL" ||
        refundStatus === "ONHOLD"
      )
        outcome = "pending";
      else return null; // CANCELLED / REJECTED refunds change nothing.
      break;
    }
    default:
      return null;
  }

  let amountPaise: number | null = null;
  const rawAmount =
    asNumber(outcome === "refunded" ? refund?.refund_amount : payment?.payment_amount) ??
    asNumber(order?.order_amount);
  if (rawAmount !== null) {
    try {
      amountPaise = majorAmountToPaise(rawAmount);
    } catch {
      amountPaise = null;
    }
  }

  const method =
    asString(payment?.payment_group) ??
    firstPaymentMethodKey(asObject(payment?.payment_method));

  const failureReason =
    asString(payment?.payment_message) ??
    asString(asObject(data.error_details)?.error_reason) ??
    asString(asObject(data.error_details)?.error_description);

  return {
    provider: "cashfree",
    eventId: eventIdFrom(rawBody, eventIdHeader),
    eventType,
    providerOrderId,
    providerPaymentId,
    amountPaise,
    outcome,
    method,
    failureReason: outcome === "failed" ? failureReason : null,
    refundId: outcome === "refunded" ? asString(refund?.cf_refund_id) : null,
  };
}

function firstPaymentMethodKey(method: Json | null): string | null {
  if (!method) return null;
  const key = Object.keys(method)[0];
  return key ? key : null;
}
