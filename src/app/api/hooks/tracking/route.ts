/**
 * POST /api/hooks/tracking
 *
 * Carrier tracking webhook (Phase 8E — Shiprocket).
 *
 * NOTE: the path deliberately avoids the words "shiprocket", "kartrocket",
 * "sr" and "kr": Shiprocket rejects webhook URLs containing them. The
 * provider identity lives in config, not in the URL.
 *
 * Order of operations:
 *   1. verify the shared token (`x-api-key`, or `x-webhook-token` from
 *      older docs) in CONSTANT time against `SHIPROCKET_WEBHOOK_TOKEN`,
 *   2. parse the raw body — unknown/irrelevant events are acknowledged,
 *   3. hand it to `processShippingEvent` (idempotent: every event is stored
 *      once in `shipping_events`, replays are no-ops),
 *   4. answer 200 quickly so Shiprocket stops retrying; only genuine
 *      processing failures answer 5xx.
 *
 * Configure in Shiprocket → Settings → API → Webhooks:
 *   URL   = https://<your-domain>/api/hooks/tracking
 *   token = the same value as SHIPROCKET_WEBHOOK_TOKEN
 *
 * Only ever logs the outcome code — never the token or the payload.
 */

import { NextResponse } from "next/server";
import { getWebhookToken } from "@/lib/shipping/config";
import {
  extractWebhookToken,
  parseShiprocketWebhook,
  verifyWebhookToken,
} from "@/lib/shipping/webhook";
import { getShippingRuntime } from "@/lib/shipping/runtime";
import { processShippingEvent } from "@/lib/shipping/sync";
// Activate the process-wide error reporter (server-only) for this entry.
import "@/lib/monitoring";
import { logServerError } from "@/lib/supabase/serverLogger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request): Promise<NextResponse> {
  const expected = getWebhookToken();
  if (!expected) {
    logServerError("shipping_webhook", {
      action: "webhook_carrier",
      code: "WEBHOOK_NOT_CONFIGURED",
    });
    return NextResponse.json(
      { error: "not_configured", message: "SHIPROCKET_WEBHOOK_TOKEN is not set." },
      { status: 503 }
    );
  }

  const provided = extractWebhookToken(request.headers);
  if (!verifyWebhookToken(provided, expected)) {
    logServerError("shipping_webhook", {
      action: "webhook_carrier",
      code: "INVALID_TOKEN",
    });
    return NextResponse.json(
      { error: "invalid_token", message: "Webhook token verification failed." },
      { status: 401 }
    );
  }

  const rawBody = await request.text();
  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { error: "invalid_payload", message: "Malformed JSON body." },
      { status: 400 }
    );
  }

  const parsed = parseShiprocketWebhook(payload);
  if (!parsed) {
    // Unknown/irrelevant event: acknowledge so Shiprocket does not retry.
    return NextResponse.json({ received: true, ignored: true });
  }

  const runtime = getShippingRuntime();
  if (!runtime) {
    logServerError("shipping_webhook", {
      action: "webhook_carrier",
      code: "SERVICE_CLIENT_UNAVAILABLE",
    });
    return NextResponse.json(
      { error: "not_configured", message: "Service role key is not set." },
      { status: 503 }
    );
  }

  try {
    const result = await processShippingEvent(runtime, {
      awb: parsed.awb,
      orderNumber: parsed.orderNumber,
      label: parsed.label,
      statusId: parsed.statusId,
      timestamp: parsed.timestamp,
      activity: parsed.activity,
      etd: parsed.etd,
      payload: payload as Record<string, unknown>,
      rawBody,
      source: "webhook",
    });
    return NextResponse.json({ received: true, outcome: result.outcome });
  } catch (error) {
    logServerError("shipping_webhook", {
      action: "webhook_carrier",
      code: "PROCESS_FAILED",
      detail: error instanceof Error ? error.message : "unknown",
    });
    // 5xx so Shiprocket redelivers; the event key makes the retry safe.
    return NextResponse.json(
      { error: "processing_failed", message: "Could not record the event." },
      { status: 500 }
    );
  }
}
