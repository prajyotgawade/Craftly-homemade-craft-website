/**
 * POST /api/webhooks/razorpay
 *
 * Razorpay webhook receiver (Phase 8D).
 *
 * Order of operations is deliberate:
 *   1. read the RAW body (never parsed, never re-serialised),
 *   2. verify X-Razorpay-Signature with HMAC-SHA256 + the webhook secret,
 *   3. parse and normalise the event,
 *   4. hand it to the SQL status engine (idempotent, amount-checked),
 *   5. answer 200 quickly; failures answer 5xx so Razorpay retries.
 *
 * Only the event id is ever logged — never the payload, amounts or ids of
 * customers. Subscribe these events in the Razorpay dashboard:
 *   order.paid, payment.captured, payment.failed, payment.authorized,
 *   refund.processed
 */

import { NextResponse } from "next/server";
import type { Json } from "@/types/database";
import { getRazorpayConfig } from "@/lib/payments/config";
import { normalizeRazorpayEvent } from "@/lib/payments/normalize";
import { createPaymentServiceClient } from "@/lib/payments/serviceClient";
import { verifyRazorpayWebhookSignature } from "@/lib/payments/signatures";
import { applyGatewayEvent } from "@/lib/payments/statusService";
// Activate the process-wide error reporter (server-only) for this entry.
import "@/lib/monitoring";
import { logServerError } from "@/lib/supabase/serverLogger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request): Promise<NextResponse> {
  const rawBody = await request.text();

  const config = getRazorpayConfig();
  if (!config?.webhookSecret) {
    logServerError("gateway_webhook", {
      action: "webhook_razorpay",
      code: "WEBHOOK_NOT_CONFIGURED",
    });
    return NextResponse.json(
      { error: "not_configured", message: "Webhook secret is not set." },
      { status: 500 }
    );
  }

  const signature = request.headers.get("x-razorpay-signature");
  if (!verifyRazorpayWebhookSignature(rawBody, signature, config.webhookSecret)) {
    logServerError("gateway_webhook", {
      action: "webhook_razorpay",
      code: "INVALID_SIGNATURE",
    });
    return NextResponse.json(
      { error: "invalid_signature", message: "Signature verification failed." },
      { status: 401 }
    );
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { error: "invalid_payload", message: "Malformed JSON body." },
      { status: 400 }
    );
  }

  const event = normalizeRazorpayEvent(
    payload,
    request.headers.get("x-razorpay-event-id"),
    rawBody
  );

  // Unknown or irrelevant event: acknowledge so Razorpay stops retrying.
  if (!event) {
    return NextResponse.json({ received: true, ignored: true });
  }

  const client = createPaymentServiceClient();
  if (!client) {
    logServerError("gateway_webhook", {
      action: "webhook_razorpay",
      code: "SERVICE_CLIENT_UNAVAILABLE",
      detail: `event:${event.eventId}`,
    });
    return NextResponse.json(
      { error: "not_configured", message: "Server key is not set." },
      { status: 503 }
    );
  }

  try {
    const result = await applyGatewayEvent(client, event, payload as Json);
    return NextResponse.json({
      received: true,
      applied: result.applied,
      reason: result.reason,
    });
  } catch (error) {
    logServerError("gateway_webhook", {
      action: "webhook_razorpay",
      code: "APPLY_FAILED",
      detail: `event:${event.eventId} ${
        error instanceof Error ? error.message : "unknown"
      }`.slice(0, 200),
    });
    return NextResponse.json(
      { error: "processing_failed", message: "Could not record the event." },
      { status: 500 }
    );
  }
}
