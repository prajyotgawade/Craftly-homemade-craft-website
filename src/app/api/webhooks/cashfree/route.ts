/**
 * POST /api/webhooks/cashfree
 *
 * Cashfree Payment Gateway webhook receiver (Phase 8D).
 *
 *   1. read the RAW body (decimals and whitespace must survive),
 *   2. verify x-webhook-signature =
 *      Base64(HMAC-SHA256(x-webhook-timestamp + rawBody, clientSecret)),
 *   3. parse and normalise the event,
 *   4. hand it to the SQL status engine (idempotent, amount-checked),
 *   5. answer 200 quickly; failures answer 5xx so Cashfree retries.
 *
 * Only the event id is logged. Subscribe these events in the Cashfree
 * dashboard (Developers > Webhooks):
 *   PAYMENT_SUCCESS_WEBHOOK, PAYMENT_FAILED_WEBHOOK,
 *   PAYMENT_USER_DROPPED_WEBHOOK, REFUND_STATUS_WEBHOOK
 */

import { NextResponse } from "next/server";
import type { Json } from "@/types/database";
import { getCashfreeConfig } from "@/lib/payments/config";
import { normalizeCashfreeEvent } from "@/lib/payments/normalize";
import { createPaymentServiceClient } from "@/lib/payments/serviceClient";
import { verifyCashfreeWebhookSignature } from "@/lib/payments/signatures";
import { applyGatewayEvent } from "@/lib/payments/statusService";
// Activate the process-wide error reporter (server-only) for this entry.
import "@/lib/monitoring";
import { logServerError } from "@/lib/supabase/serverLogger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request): Promise<NextResponse> {
  const rawBody = await request.text();

  const config = getCashfreeConfig();
  if (!config) {
    logServerError("gateway_webhook", {
      action: "webhook_cashfree",
      code: "WEBHOOK_NOT_CONFIGURED",
    });
    return NextResponse.json(
      { error: "not_configured", message: "Cashfree keys are not set." },
      { status: 500 }
    );
  }

  const signature = request.headers.get("x-webhook-signature");
  const timestamp = request.headers.get("x-webhook-timestamp");
  if (
    !verifyCashfreeWebhookSignature(
      rawBody,
      signature,
      timestamp,
      config.webhookSecret
    )
  ) {
    logServerError("gateway_webhook", {
      action: "webhook_cashfree",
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

  // Cashfree documents x-idempotency-key (webhook version >= 2025-01-01) as
  // the duplicate-delivery marker; the normaliser falls back to a body hash.
  const eventId =
    request.headers.get("x-idempotency-key") ??
    request.headers.get("x-idempotency-header");

  const event = normalizeCashfreeEvent(payload, eventId, rawBody);

  if (!event) {
    return NextResponse.json({ received: true, ignored: true });
  }

  const client = createPaymentServiceClient();
  if (!client) {
    logServerError("gateway_webhook", {
      action: "webhook_cashfree",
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
      action: "webhook_cashfree",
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
