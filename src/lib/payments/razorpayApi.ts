/**
 * Razorpay REST client (server only).
 *
 * Follows https://razorpay.com/docs/api/ :
 *   POST /v1/orders                     create an order (amount in paise)
 *   GET  /v1/orders/:id                 fetch an order
 *   GET  /v1/payments/:id               fetch a payment
 *   GET  /v1/payments?order_id=         list payments for an order
 *   POST /v1/payments/:id/refund        create a refund (amount in paise)
 *
 * Auth is HTTP Basic key_id:key_secret. No SDK dependency: the endpoints are
 * small and the signatures we care about are implemented in signatures.ts.
 */

import "server-only";
import { getRazorpayConfig } from "./config";

const RAZORPAY_API_BASE = "https://api.razorpay.com/v1";

export class GatewayApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "GatewayApiError";
    this.status = status;
  }
}

interface RazorpayErrorBody {
  error?: { code?: string; description?: string };
}

export interface RazorpayOrder {
  id: string;
  entity: string;
  amount: number;
  currency: string;
  receipt: string;
  status: "created" | "attempted" | "paid";
  attempts?: number;
  notes?: Record<string, string>;
}

export interface RazorpayPayment {
  id: string;
  entity: string;
  amount: number;
  currency: string;
  status: "created" | "authorized" | "captured" | "refunded" | "failed";
  order_id: string;
  method?: string | null;
  captured?: boolean;
  amount_refunded?: number;
  error_code?: string | null;
  error_description?: string | null;
}

export interface RazorpayRefund {
  id: string;
  entity: string;
  amount: number;
  currency: string;
  payment_id: string;
  status: "pending" | "processed" | "failed";
}

async function razorpayFetch<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const config = getRazorpayConfig();
  if (!config) {
    throw new GatewayApiError(0, "RAZORPAY_NOT_CONFIGURED");
  }

  const credentials = Buffer.from(
    `${config.keyId}:${config.keySecret}`,
    "utf8"
  ).toString("base64");

  let response: Response;
  try {
    response = await fetch(`${RAZORPAY_API_BASE}${path}`, {
      ...init,
      cache: "no-store",
      headers: {
        Authorization: `Basic ${credentials}`,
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
    const error = (body as RazorpayErrorBody | null)?.error;
    throw new GatewayApiError(
      response.status,
      error?.description ?? error?.code ?? `RAZORPAY_HTTP_${response.status}`
    );
  }

  return body as T;
}

export async function createRazorpayOrder(input: {
  amountPaise: number;
  receipt: string;
  notes: Record<string, string>;
}): Promise<RazorpayOrder> {
  return razorpayFetch<RazorpayOrder>("/orders", {
    method: "POST",
    body: JSON.stringify({
      amount: input.amountPaise,
      currency: "INR",
      // Capture immediately so a successful checkout is never left
      // authorized-only; `payment.captured` then matches what we record.
      payment_capture: 1,
      receipt: input.receipt,
      notes: input.notes,
    }),
  });
}

export async function fetchRazorpayOrder(
  orderId: string
): Promise<RazorpayOrder> {
  return razorpayFetch<RazorpayOrder>(
    `/orders/${encodeURIComponent(orderId)}`
  );
}

export async function fetchRazorpayPayment(
  paymentId: string
): Promise<RazorpayPayment> {
  return razorpayFetch<RazorpayPayment>(
    `/payments/${encodeURIComponent(paymentId)}`
  );
}

export async function listRazorpayPaymentsForOrder(
  orderId: string
): Promise<RazorpayPayment[]> {
  const result = await razorpayFetch<{ items?: RazorpayPayment[] }>(
    `/payments?order_id=${encodeURIComponent(orderId)}`
  );
  return Array.isArray(result?.items) ? result.items : [];
}

export async function refundRazorpayPayment(input: {
  paymentId: string;
  amountPaise: number;
  idempotencyKey: string;
}): Promise<RazorpayRefund> {
  return razorpayFetch<RazorpayRefund>(
    `/payments/${encodeURIComponent(input.paymentId)}/refund`,
    {
      method: "POST",
      body: JSON.stringify({
        amount: input.amountPaise,
        speed: "normal",
      }),
      headers: {
        // Official idempotency header: retries never double refund.
        "X-Refund-Idempotency": input.idempotencyKey,
      },
    }
  );
}
