"use server";

/**
 * Server actions for real gateway payments (Phase 8D).
 *
 * Security rules enforced here and, again, inside the SQL status engine:
 *   * every action requires a session; order access is decided by the
 *     database (customer_orders / admin_orders views + RLS), never by input,
 *   * amounts always come from the order row (total_payable) — a client can
 *     never supply an amount,
 *   * payment status only changes after a signature check or a server-to-
 *     server gateway fetch, through `apply_gateway_payment`,
 *   * secrets stay in server-only modules and are never returned.
 *
 * Mock mode and Manual UPI do not use this file at all.
 */

import { headers } from "next/headers";
import type { Json } from "@/types/database";
import { paymentsConfig } from "@/config/payments";
import {
  getServerAuthContext,
  type ServerAuthContext,
} from "@/lib/supabase/server";
// Activate the process-wide error reporter (server-only) for this entry.
import "@/lib/monitoring";
import { logServerError } from "@/lib/supabase/serverLogger";
import {
  getCashfreeConfig,
  getPaymentAvailability,
  getRazorpayConfig,
} from "@/lib/payments/config";
import {
  createCashfreeOrder,
  refundCashfreeOrder,
} from "@/lib/payments/cashfreeApi";
import {
  GatewayApiError,
  createRazorpayOrder,
  fetchRazorpayPayment,
  refundRazorpayPayment,
} from "@/lib/payments/razorpayApi";
import { rupeesToPaise } from "@/lib/payments/money";
import {
  loadLatestAttempt,
  loadOrderAttempts,
  recheckAttempt,
} from "@/lib/payments/recheck";
import { applyGatewayEvent } from "@/lib/payments/statusService";
import { verifyRazorpayCheckoutSignature } from "@/lib/payments/signatures";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import type { NormalizedGatewayEvent, PaymentAvailability } from "@/lib/payments/types";

export type ActionResult<T> = { ok: true; data: T } | ActionFailure;

export interface ActionFailure {
  ok: false;
  code: string;
  message: string;
  details?: string[];
}

type GatewayProviderId = "razorpay" | "cashfree";

interface OrderHeader {
  id: string;
  order_number: string;
  user_id: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  total_payable: number;
  payment_method: string;
  payment_status: string;
  order_status: string;
  created_at: string;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(code: string, message: string, details?: string[]): ActionFailure {
  return { ok: false, code, message, details };
}

function logFailure(
  action: string,
  code: string,
  role?: string,
  orderId?: string,
  detail?: string
): void {
  logServerError("server_action_failure", { action, code, role, orderId, detail });
}

async function requireContext(): Promise<
  { ok: true; context: ServerAuthContext } | ActionFailure
> {
  const context = await getServerAuthContext();
  if (!context) return fail("AUTH_REQUIRED", "Please sign in again.");
  return { ok: true, context };
}

/**
 * Loads the order header through a read view, so the database decides who may
 * see it: customers get their own rows, admins get every row, everyone else
 * gets nothing.
 */
async function loadOrderHeader(
  context: ServerAuthContext,
  orderId: string
): Promise<OrderHeader | null> {
  const view = context.role === "admin" ? "admin_orders" : "customer_orders";
  const { data } = await context.supabase
    .from(view)
    .select("*")
    .eq("id", orderId)
    .maybeSingle();
  return (data as OrderHeader | null) ?? null;
}

function rpcMessage(error: { message?: string } | null): string {
  const message = error?.message ?? "";
  if (message.includes("ORDER_NOT_FOUND")) {
    return "This order could not be found. Please try again.";
  }
  if (message.includes("INVALID_TRANSITION")) {
    return "This order is not awaiting a payment.";
  }
  if (message.includes("ALREADY_PAID")) {
    return "This order has already been paid for.";
  }
  if (message.includes("PROVIDER_ORDER_REQUIRED")) {
    return "The payment session could not be created. Please try again.";
  }
  if (message.includes("amount_mismatch")) {
    return "The payment amount did not match this order.";
  }
  return "We could not update the payment. Please try again.";
}

function requestOrigin(): string {
  try {
    const origin = headers().get("origin");
    if (origin) return origin;
  } catch {
    // fall through to the configured site origin
  }
  return process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
}

/* ------------------------------------------------------------------ */
/* Availability                                                        */
/* ------------------------------------------------------------------ */

/**
 * Tells checkout which gateways can actually be offered right now. Only
 * public values (key id, environment name, enabled flags) leave the server.
 */
export async function getPaymentAvailabilityAction(): Promise<
  ActionResult<PaymentAvailability>
> {
  return { ok: true, data: getPaymentAvailability() };
}

/* ------------------------------------------------------------------ */
/* Create a gateway payment                                            */
/* ------------------------------------------------------------------ */

export interface CreateGatewayPaymentData {
  provider: GatewayProviderId;
  orderId: string;
  orderNumber: string;
  providerOrderId: string;
  amountPaise: number;
  /** Razorpay public key id (never the secret). */
  keyId?: string;
  /** Cashfree payment session to hand to the official JS SDK. */
  paymentSessionId?: string;
  environment?: "sandbox" | "production";
}

/**
 * Creates the gateway-side order for a pending order and records the attempt.
 * The amount is read from the order row in SQL (`create_payment_attempt`),
 * never from the caller.
 */
export async function createGatewayPaymentAction(
  orderId: string,
  provider: GatewayProviderId
): Promise<ActionResult<CreateGatewayPaymentData>> {
  const auth = await requireContext();
  if (!("context" in auth)) return auth;

  // Money-touching endpoint: per-user throttle (Phase 8F).
  const throttle = await enforceRateLimit({
    scope: "payment",
    limit: 20,
    windowSec: 600,
    userId: auth.context.authUser.id,
  });
  if (!throttle.ok) return throttle;

  if (!UUID_RE.test(orderId)) return fail("INVALID_ORDER", "Invalid order.");
  if (provider !== "razorpay" && provider !== "cashfree") {
    return fail("INVALID_PROVIDER", "Unknown payment provider.");
  }
  if (!paymentsConfig.enabled[provider]) {
    return fail(
      "PROVIDER_DISABLED",
      "That payment method is currently unavailable."
    );
  }

  const header = await loadOrderHeader(auth.context, orderId);
  if (!header) {
    return fail("ORDER_NOT_FOUND", "This order could not be found.");
  }
  if (header.order_status !== "pending_payment") {
    return fail(
      "INVALID_TRANSITION",
      "This order is not awaiting a payment."
    );
  }
  if (header.payment_status === "paid" || header.payment_status === "refunded") {
    return fail("ALREADY_PAID", "This order has already been paid for.");
  }

  let amountPaise: number;
  try {
    amountPaise = rupeesToPaise(header.total_payable);
  } catch {
    return fail("INVALID_AMOUNT", "This order has an invalid amount.");
  }

  const origin = requestOrigin();

  try {
    if (provider === "razorpay") {
      const config = getRazorpayConfig();
      if (!config) {
        return fail(
          "NOT_CONFIGURED",
          "Razorpay is not configured on this store yet."
        );
      }

      const order = await createRazorpayOrder({
        amountPaise,
        receipt: header.order_number.slice(0, 40),
        notes: { orderId: header.id, orderNumber: header.order_number },
      });

      const attempt = await auth.context.supabase.rpc(
        "create_payment_attempt",
        {
          p_order_id: header.id,
          p_provider: "razorpay",
          p_provider_order_id: order.id,
        }
      );
      if (attempt.error || !attempt.data) {
        logFailure(
          "create_gateway_payment",
          "CREATE_ATTEMPT_FAILED",
          auth.context.role,
          header.id,
          attempt.error?.message
        );
        return fail(
          "PAYMENT_ATTEMPT_FAILED",
          rpcMessage(attempt.error)
        );
      }

      return {
        ok: true,
        data: {
          provider,
          orderId: header.id,
          orderNumber: header.order_number,
          providerOrderId: order.id,
          amountPaise,
          keyId: config.keyId,
        },
      };
    }

    const config = getCashfreeConfig();
    if (!config) {
      return fail(
        "NOT_CONFIGURED",
        "Cashfree is not configured on this store yet."
      );
    }

    // Cashfree order ids accept only [A-Za-z0-9_-] (3-45 chars).
    const providerOrderId = `${header.order_number}_${Date.now()
      .toString(36)}`
      .replace(/[^A-Za-z0-9_-]/g, "")
      .slice(0, 45);

    const digits = (header.customer_phone ?? "").replace(/\D/g, "");
    const phone = digits.length >= 10 ? digits.slice(-10) : "9999999999";

    const order = await createCashfreeOrder({
      orderId: providerOrderId,
      amountPaise,
      note: `Craftly order ${header.order_number}`,
      returnUrl: `${origin}/checkout?step=payment&retryOrderId=${encodeURIComponent(
        header.id
      )}`,
      notifyUrl: `${origin}/api/webhooks/cashfree`,
      customerId: auth.context.authUser.id.replace(/-/g, "").slice(0, 50),
      customerEmail: header.customer_email,
      customerPhone: phone,
      customerName: header.customer_name,
    });

    const attempt = await auth.context.supabase.rpc(
      "create_payment_attempt",
      {
        p_order_id: header.id,
        p_provider: "cashfree",
        p_provider_order_id: order.order_id || providerOrderId,
      }
    );
    if (attempt.error || !attempt.data) {
      logFailure(
        "create_gateway_payment",
        "CREATE_ATTEMPT_FAILED",
        auth.context.role,
        header.id,
        attempt.error?.message
      );
      return fail("PAYMENT_ATTEMPT_FAILED", rpcMessage(attempt.error));
    }

    return {
      ok: true,
      data: {
        provider,
        orderId: header.id,
        orderNumber: header.order_number,
        providerOrderId: order.order_id || providerOrderId,
        amountPaise,
        paymentSessionId: order.payment_session_id,
        environment: config.environment,
      },
    };
  } catch (error) {
    const message =
      error instanceof GatewayApiError
        ? error.message
        : error instanceof Error
          ? error.message
          : "unknown";
    logFailure(
      "create_gateway_payment",
      "GATEWAY_ERROR",
      auth.context.role,
      header.id,
      message
    );
    if (error instanceof GatewayApiError && error.message === "GATEWAY_UNREACHABLE") {
      return fail(
        "GATEWAY_UNREACHABLE",
        "We could not reach the payment gateway. Please try again."
      );
    }
    return fail(
      "GATEWAY_ERROR",
      "We could not start the payment. Please try again."
    );
  }
}

/* ------------------------------------------------------------------ */
/* Verify Razorpay checkout (signature + server fetch)                 */
/* ------------------------------------------------------------------ */

export interface VerifyPaymentData {
  applied: boolean;
  reason: string;
  paymentStatus: string;
  orderStatus: string;
}

/**
 * Confirms a Razorpay checkout redirect/modal result.
 *
 * The signature is checked with the key secret, then the payment is fetched
 * server-to-server so the amount and order id come from Razorpay, not from
 * the browser.
 */
export async function verifyRazorpayPaymentAction(input: {
  orderId: string;
  providerOrderId: string;
  providerPaymentId: string;
  signature: string;
}): Promise<ActionResult<VerifyPaymentData>> {
  const auth = await requireContext();
  if (!("context" in auth)) return auth;

  const throttle = await enforceRateLimit({
    scope: "payment",
    limit: 20,
    windowSec: 600,
    userId: auth.context.authUser.id,
  });
  if (!throttle.ok) return throttle;

  const config = getRazorpayConfig();
  if (!config) {
    return fail("NOT_CONFIGURED", "Razorpay is not configured on this store yet.");
  }

  if (
    !input?.orderId ||
    !input.providerOrderId ||
    !input.providerPaymentId ||
    !input.signature
  ) {
    return fail("INVALID_REQUEST", "The payment response was incomplete.");
  }

  const signatureValid = verifyRazorpayCheckoutSignature(
    { orderId: input.providerOrderId, paymentId: input.providerPaymentId },
    input.signature,
    config.keySecret
  );
  if (!signatureValid) {
    logFailure(
      "verify_razorpay_payment",
      "INVALID_SIGNATURE",
      auth.context.role,
      input.orderId
    );
    return fail(
      "INVALID_SIGNATURE",
      "We could not verify this payment. Please contact support if you were charged."
    );
  }

  const attempt = await loadLatestAttempt(auth.context.supabase, input.orderId);
  if (!attempt || attempt.provider !== "razorpay") {
    return fail("ORDER_NOT_FOUND", "This order could not be found.");
  }
  if (attempt.provider_order_id !== input.providerOrderId) {
    return fail(
      "INVALID_REQUEST",
      "The payment does not belong to this order."
    );
  }

  try {
    const payment = await fetchRazorpayPayment(input.providerPaymentId);
    if (payment.order_id !== input.providerOrderId) {
      return fail("INVALID_REQUEST", "The payment does not belong to this order.");
    }

    const event: NormalizedGatewayEvent = {
      provider: "razorpay",
      // Same deterministic id a later webhook/re-check would use, so the
      // event can only ever be applied once.
      eventId: `manual:${payment.id}`,
      eventType: payment.status === "captured" ? "checkout.captured" : "checkout.authorized",
      providerOrderId: payment.order_id,
      providerPaymentId: payment.id,
      amountPaise: payment.amount,
      outcome: payment.status === "captured" ? "paid" : "pending",
      method: payment.method ?? null,
      failureReason: payment.status === "failed"
        ? (payment.error_description ?? payment.error_code ?? "Payment failed")
        : null,
      refundId: null,
    };

    return await applyAndReport(auth.context, input.orderId, event);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    logFailure(
      "verify_razorpay_payment",
      "GATEWAY_ERROR",
      auth.context.role,
      input.orderId,
      message
    );
    if (error instanceof GatewayApiError && error.message === "GATEWAY_UNREACHABLE") {
      return fail(
        "GATEWAY_UNREACHABLE",
        "We could not reach the payment gateway. Please try again."
      );
    }
    return fail(
      "GATEWAY_ERROR",
      "We could not confirm this payment yet. Please try again."
    );
  }
}

async function applyAndReport(
  context: ServerAuthContext,
  orderId: string,
  event: NormalizedGatewayEvent
): Promise<ActionResult<VerifyPaymentData>> {
  const header = await loadOrderHeader(context, orderId);
  if (!header) return fail("ORDER_NOT_FOUND", "This order could not be found.");

  try {
    const result = await applyGatewayEvent(
      context.supabase,
      event,
      { source: "server_action", order_id: orderId } as Json
    );

    return {
      ok: true,
      data: {
        applied: result.applied,
        reason: result.reason,
        paymentStatus: result.paymentStatus ?? header.payment_status,
        orderStatus: result.orderStatus ?? header.order_status,
      },
    };
  } catch (error) {
    logFailure(
      "apply_gateway_payment",
      "APPLY_FAILED",
      context.role,
      orderId,
      error instanceof Error ? error.message : "unknown"
    );
    return fail(
      "PAYMENT_UPDATE_FAILED",
      "We could not record the payment result. Please try again."
    );
  }
}

/* ------------------------------------------------------------------ */
/* Re-check (customer polling + admin reconciliation)                  */
/* ------------------------------------------------------------------ */

export interface RecheckPaymentData {
  paymentStatus: string;
  orderStatus: string;
  provider: string | null;
  providerPaymentId: string | null;
  applied: boolean;
  reason: string;
}

/**
 * Asks the gateway what happened to the latest attempt of an order and
 * applies the result through the SQL engine. Used by checkout confirmation
 * polling and by the admin "Re-check payment status" button. Safe to call
 * repeatedly: events are idempotent and paid status never downgrades.
 */
export async function recheckOrderPaymentAction(
  orderId: string
): Promise<ActionResult<RecheckPaymentData>> {
  const auth = await requireContext();
  if (!("context" in auth)) return auth;
  if (!UUID_RE.test(orderId)) return fail("INVALID_ORDER", "Invalid order.");

  const header = await loadOrderHeader(auth.context, orderId);
  if (!header) return fail("ORDER_NOT_FOUND", "This order could not be found.");

  const attempt = await loadLatestAttempt(auth.context.supabase, orderId);

  if (!attempt) {
    return {
      ok: true,
      data: {
        paymentStatus: header.payment_status,
        orderStatus: header.order_status,
        provider: null,
        providerPaymentId: null,
        applied: false,
        reason: "no_payment_attempt",
      },
    };
  }

  // Nothing to ask the gateway about: already final.
  if (attempt.status === "paid" || attempt.status === "refunded") {
    return {
      ok: true,
      data: {
        paymentStatus: header.payment_status,
        orderStatus: header.order_status,
        provider: attempt.provider,
        providerPaymentId: attempt.provider_payment_id,
        applied: false,
        reason: attempt.status,
      },
    };
  }

  if (attempt.provider !== "razorpay" && attempt.provider !== "cashfree") {
    return {
      ok: true,
      data: {
        paymentStatus: header.payment_status,
        orderStatus: header.order_status,
        provider: attempt.provider,
        providerPaymentId: attempt.provider_payment_id,
        applied: false,
        reason: "unsupported_provider",
      },
    };
  }

  try {
    const event = await recheckAttempt(attempt);
    if (!event) {
      return {
        ok: true,
        data: {
          paymentStatus: header.payment_status,
          orderStatus: header.order_status,
          provider: attempt.provider,
          providerPaymentId: attempt.provider_payment_id,
          applied: false,
          reason: "still_pending",
        },
      };
    }

    const result = await applyGatewayEvent(
      auth.context.supabase,
      event,
      { source: "recheck", order_id: orderId } as Json
    );

    return {
      ok: true,
      data: {
        paymentStatus: result.paymentStatus ?? header.payment_status,
        orderStatus: result.orderStatus ?? header.order_status,
        provider: attempt.provider,
        providerPaymentId: event.providerPaymentId ?? attempt.provider_payment_id,
        applied: result.applied,
        reason: result.reason,
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    logFailure(
      "recheck_payment",
      "GATEWAY_ERROR",
      auth.context.role,
      orderId,
      message
    );
    if (error instanceof GatewayApiError && error.message === "GATEWAY_UNREACHABLE") {
      return fail(
        "GATEWAY_UNREACHABLE",
        "We could not reach the payment gateway right now. Please try again."
      );
    }
    return fail(
      "GATEWAY_ERROR",
      "We could not check the payment status right now. Please try again."
    );
  }
}

/* ------------------------------------------------------------------ */
/* Refund via gateway (admin only)                                     */
/* ------------------------------------------------------------------ */

export interface RefundPaymentData {
  paymentStatus: string;
  provider: string;
  refundId: string;
  amountPaise: number;
}

/**
 * Full refund of a paid gateway order, executed against the gateway API and
 * then recorded through the same status engine the webhook uses. Idempotent:
 * an already-refunded attempt is reported as success without a second call.
 */
export async function refundViaGatewayAction(
  orderId: string,
  reason: string
): Promise<ActionResult<RefundPaymentData>> {
  const auth = await requireContext();
  if (!("context" in auth)) return auth;
  if (auth.context.role !== "admin") {
    return fail("FORBIDDEN", "Only admins can refund a payment.");
  }
  if (!UUID_RE.test(orderId)) return fail("INVALID_ORDER", "Invalid order.");

  const attempts = await loadOrderAttempts(auth.context.supabase, orderId);
  const attempt = attempts.find(
    (row) => row.status === "paid" || row.status === "partially_refunded"
  );

  if (!attempt) {
    return fail(
      "REFUND_NOT_ALLOWED",
      "This order has no paid gateway payment to refund."
    );
  }
  if (attempt.status === "refunded") {
    return {
      ok: true,
      data: {
        paymentStatus: "refunded",
        provider: attempt.provider,
        refundId: attempt.refund_id ?? "",
        amountPaise: attempt.refunded_amount || attempt.amount,
      },
    };
  }

  const refundAmountPaise = attempt.amount - attempt.refunded_amount;
  if (refundAmountPaise <= 0) {
    return fail("REFUND_NOT_ALLOWED", "This payment has already been refunded.");
  }

  let refundId: string;
  try {
    if (attempt.provider === "razorpay") {
      if (!getRazorpayConfig()) {
        return fail("NOT_CONFIGURED", "Razorpay is not configured on this store yet.");
      }
      const refund = await refundRazorpayPayment({
        paymentId: attempt.provider_payment_id ?? "",
        amountPaise: refundAmountPaise,
        // Deterministic key: retrying never refunds twice.
        idempotencyKey: `refund_${attempt.id.replace(/-/g, "")}`.slice(0, 60),
      });
      refundId = refund.id;
    } else if (attempt.provider === "cashfree") {
      if (!getCashfreeConfig()) {
        return fail("NOT_CONFIGURED", "Cashfree is not configured on this store yet.");
      }
      const refund = await refundCashfreeOrder({
        orderId: attempt.provider_order_id,
        refundId: `RF${attempt.id.replace(/-/g, "")}`.slice(0, 40),
        amountPaise: refundAmountPaise,
        note: reason || "Craftly refund",
      });
      refundId = refund.cf_refund_id;
    } else {
      return fail(
        "REFUND_NOT_ALLOWED",
        "Manual UPI payments are refunded from the existing manual flow."
      );
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    logFailure(
      "refund_via_gateway",
      "GATEWAY_ERROR",
      auth.context.role,
      orderId,
      message
    );
    if (error instanceof GatewayApiError && error.message === "GATEWAY_UNREACHABLE") {
      return fail(
        "GATEWAY_UNREACHABLE",
        "We could not reach the payment gateway. Please try again."
      );
    }
    return fail(
      "GATEWAY_ERROR",
      "The refund could not be started at the gateway. Please try again."
    );
  }

  const event: NormalizedGatewayEvent = {
    provider: attempt.provider === "cashfree" ? "cashfree" : "razorpay",
    eventId: `refund:${attempt.id}`,
    eventType: "refund.requested",
    providerOrderId: attempt.provider_order_id,
    providerPaymentId: attempt.provider_payment_id,
    amountPaise: refundAmountPaise,
    outcome: "refunded",
    method: attempt.method,
    failureReason: null,
    refundId,
  };

  try {
    const result = await applyGatewayEvent(
      auth.context.supabase,
      event,
      { source: "admin_refund", order_id: orderId, reason } as Json
    );
    return {
      ok: true,
      data: {
        paymentStatus: result.paymentStatus ?? "refunded",
        provider: event.provider,
        refundId,
        amountPaise: refundAmountPaise,
      },
    };
  } catch (error) {
    logFailure(
      "refund_via_gateway",
      "APPLY_FAILED",
      auth.context.role,
      orderId,
      error instanceof Error ? error.message : "unknown"
    );
    // The money is already moving; surface success-with-note instead of a
    // misleading failure. The webhook will confirm the status.
    return {
      ok: true,
      data: {
        paymentStatus: attempt.status,
        provider: event.provider,
        refundId,
        amountPaise: refundAmountPaise,
      },
    };
  }
}

/** Exposed for the admin payment card: gateway identity of the last attempt. */
export async function loadPaymentAttemptAction(
  orderId: string
): Promise<ActionResult<{ provider: string; providerPaymentId: string | null; status: string; amountPaise: number } | null>> {
  const auth = await requireContext();
  if (!("context" in auth)) return auth;
  if (!UUID_RE.test(orderId)) return fail("INVALID_ORDER", "Invalid order.");

  const attempt = await loadLatestAttempt(auth.context.supabase, orderId);
  if (!attempt) return { ok: true, data: null };

  return {
    ok: true,
    data: {
      provider: attempt.provider,
      providerPaymentId: attempt.provider_payment_id,
      status: attempt.status,
      amountPaise: attempt.amount,
    },
  };
}
