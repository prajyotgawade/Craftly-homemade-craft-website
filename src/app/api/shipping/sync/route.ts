/**
 * POST /api/shipping/sync
 *
 * Tracking polling fallback (Phase 8E) — belt to the webhook's braces.
 *
 * Checks every ACTIVE shipment (AWB assigned, not delivered/cancelled)
 * that has not been touched for 5 minutes, asks the carrier for its
 * latest scan, and pushes it through the exact same
 * `processShippingEvent` engine the webhook uses — so a missed webhook
 * can never produce a different result than a delivered one.
 *
 * Protected by `CRON_SECRET`: send it as `x-cron-secret: <secret>` or as
 * `Authorization: Bearer <secret>` (Vercel Cron does the latter).
 * Rate limiting: batch cap (50) + 5-minute staleness window per shipment.
 *
 * Ready for a Vercel Cron entry (wired in Phase 8F), e.g.:
 *   { "path": "/api/shipping/sync", "schedule": "0,10,20,30,40,50 * * * *" }
 */

import { NextResponse } from "next/server";
import { getCronSecret } from "@/lib/payments/config";
import { isAuthorizedCron } from "@/lib/security/secrets";
import { getShippingMode } from "@/lib/shipping/config";
import { getShippingService } from "@/lib/shipping/service";
import { getShippingRuntime } from "@/lib/shipping/runtime";
import { processShippingEvent } from "@/lib/shipping/sync";
// Activate the process-wide error reporter (server-only) for this entry.
import "@/lib/monitoring";
import { logServerError } from "@/lib/supabase/serverLogger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const BATCH_LIMIT = 50;
const STALE_MINUTES = 5;

export async function POST(request: Request): Promise<NextResponse> {
  const secret = getCronSecret();
  if (!secret) {
    return NextResponse.json(
      { error: "not_configured", message: "CRON_SECRET is not set." },
      { status: 503 }
    );
  }
  if (!isAuthorizedCron(request.headers, secret)) {
    return NextResponse.json(
      { error: "unauthorized", message: "Missing or invalid cron secret." },
      { status: 401 }
    );
  }

  const mode = getShippingMode();
  const runtime = getShippingRuntime();
  if (!runtime) {
    logServerError("shipping_sync", {
      action: "poll_shipments",
      code: "SERVICE_CLIENT_UNAVAILABLE",
    });
    return NextResponse.json(
      { error: "not_configured", message: "Service role key is not set." },
      { status: 503 }
    );
  }

  let shipments;
  try {
    shipments = await runtime.store.listActiveShipments({
      limit: BATCH_LIMIT,
      staleMinutes: STALE_MINUTES,
    });
  } catch (error) {
    logServerError("shipping_sync", {
      action: "poll_shipments",
      code: "LIST_FAILED",
      detail: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "query_failed", message: "Could not list shipments." },
      { status: 500 }
    );
  }

  if (shipments.length === 0) {
    return NextResponse.json({ mode, checked: 0, updated: 0, applied: 0 });
  }

  const service = getShippingService();
  let updated = 0;
  let applied = 0;
  let failed = 0;

  for (const shipment of shipments) {
    if (!shipment.awbCode) continue;
    try {
      const track = await service.track(shipment.awbCode);
      // No timestamp → the event key hashes the stable {awb,status} payload,
      // so polling the same scan twice is recognised as a duplicate.
      const result = await processShippingEvent(runtime, {
        awb: shipment.awbCode,
        label: track.status,
        activity: track.activities[0]?.label ?? null,
        etd: track.etd,
        payload: { awb: shipment.awbCode, status: track.status, source: "polling" },
        source: "polling",
      });
      if (result.outcome === "applied") {
        updated += 1;
        applied += result.appliedSteps.length;
      } else if (result.outcome === "recorded") {
        updated += 1;
      }
    } catch (error) {
      // One unreachable carrier must not stall the batch.
      failed += 1;
      logServerError("shipping_sync", {
        action: "poll_shipments",
        code: "TRACK_FAILED",
        detail: `shipment:${shipment.id} ${
          error instanceof Error ? error.message : "unknown"
        }`.slice(0, 200),
      });
    }
  }

  return NextResponse.json({
    mode,
    checked: shipments.length,
    updated,
    applied,
    failed,
  });
}

// Vercel Cron invokes routes via GET; keep POST for manual/external triggers.
export async function GET(request: Request): Promise<NextResponse> {
  return POST(request);
}
