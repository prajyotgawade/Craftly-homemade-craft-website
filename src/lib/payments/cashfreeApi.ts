/**
 * Cashfree Payment Gateway REST client (server only).
 *
 * Follows https://www.cashfree.com/docs/api-reference/payments/latest :
 *   POST /orders                       create an order -> payment_session_id
 *   GET  /orders/:id                   fetch an order (ACTIVE | PAID | ...)
 *   GET  /orders/:id/payments          payment attempts for an order
 *   POST /orders/:id/refunds           create a refund
 *
 * Every call sends `x-api-version`, `x-client-id` and `x-client-secret`.
 * Amounts on the wire are rupees with two decimals; the caller converts from
 * paise through money.ts.
 */

import "server-only";
import { getCashfreeConfig } from "./config";
import { GatewayApiError } from "./razorpayApi";
import { paiseToRupees } from "./money";

export const CASHFREE_API_VERSION = "2026-01-01";

export interface CashfreeOrder {
  cf_order_id: string;
  order_id: string;
  entity: string;
  order_amount: number;
  order_currency: string;
  order_status: "ACTIVE" | "PAID" | "EXPIRED" | "TERMINATED" | "TERMINATION_REQUESTED";
  payment_session_id?: string;
  order_note?: string;
}

export interface CashfreePayment {
  cf_payment_id: string | number;
  order_id: string;
  entity: string;
  payment_amount: number;
  payment_currency: string;
  payment_status:
    | "SUCCESS"
    | "NOT_ATTEMPTED"
    | "FAILED"
    | "USER_DROPPED"
    | "VOID"
    | "CANCELLED"
    | "PENDING";
  payment_message?: string | null;
  payment_group?: string | null;
  payment_method?: Record<string, unknown> | null;
}

export interface CashfreeRefund {
  cf_refund_id: string;
  cf_payment_id: string | number;
  refund_id: string;
  order_id: string;
  entity: string;
  refund_amount: number;
  refund_status: string;
}

async function cashfreeFetch<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const config = getCashfreeConfig();
  if (!config) {
    throw new GatewayApiError(0, "CASHFREE_NOT_CONFIGURED");
  }

  let response: Response;
  try {
    response = await fetch(`${config.apiBase}${path}`, {
      ...init,
      cache: "no-store",
      headers: {
        "x-api-version": CASHFREE_API_VERSION,
        "x-client-id": config.clientId,
        "x-client-secret": config.clientSecret,
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new GatewayApiError(0, "GATEWAY_UNREACHABLE");
  }

  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }

  if (!response.ok) {
    const error = body as { message?: string; code?: string } | null;
    throw new GatewayApiError(
      response.status,
      error?.message ?? error?.code ?? `CASHFREE_HTTP_${response.status}`
    );
  }

  return body as T;
}

export async function createCashfreeOrder(input: {
  /** Our own unique order id (order number + attempt suffix). */
  orderId: string;
  amountPaise: number;
  note: string;
  returnUrl: string;
  notifyUrl?: string;
  customerId: string;
  customerEmail: string;
  customerPhone: string;
  customerName: string;
  /** Minutes before the session expires (default 30, matches our window). */
  expiryMinutes?: number;
}): Promise<CashfreeOrder> {
  const expiry = new Date(
    Date.now() + (input.expiryMinutes ?? 30) * 60 * 1000
  ).toISOString();

  return cashfreeFetch<CashfreeOrder>("/orders", {
    method: "POST",
    body: JSON.stringify({
      order_amount: paiseToRupees(input.amountPaise),
      order_currency: "INR",
      order_id: input.orderId,
      order_note: input.note.slice(0, 200),
      order_expiry_time: expiry,
      customer_details: {
        customer_id: input.customerId,
        customer_email: input.customerEmail,
        customer_phone: input.customerPhone,
        customer_name: input.customerName,
      },
      order_meta: {
        return_url: input.returnUrl.slice(0, 250),
        ...(input.notifyUrl
          ? { notify_url: input.notifyUrl.slice(0, 250) }
          : {}),
      },
    }),
  });
}

export async function fetchCashfreeOrder(
  orderId: string
): Promise<CashfreeOrder> {
  return cashfreeFetch<CashfreeOrder>(
    `/orders/${encodeURIComponent(orderId)}`
  );
}

export async function listCashfreePayments(
  orderId: string
): Promise<CashfreePayment[]> {
  const result = await cashfreeFetch<CashfreePayment[]>(
    `/orders/${encodeURIComponent(orderId)}/payments`
  );
  return Array.isArray(result) ? result : [];
}

export async function refundCashfreeOrder(input: {
  orderId: string;
  /** Our deterministic refund id, so retries never refund twice. */
  refundId: string;
  amountPaise: number;
  note?: string;
}): Promise<CashfreeRefund> {
  return cashfreeFetch<CashfreeRefund>(
    `/orders/${encodeURIComponent(input.orderId)}/refunds`,
    {
      method: "POST",
      body: JSON.stringify({
        refund_amount: paiseToRupees(input.amountPaise),
        refund_id: input.refundId,
        refund_speed: "STANDARD",
        ...(input.note ? { refund_note: input.note.slice(0, 100) } : {}),
      }),
    }
  );
}
