/**
 * POST /api/cron/expire-orders
 *
 * Cancels `pending_payment` orders older than the payment window (30 min),
 * restoring reserved stock through the same rules as the admin cancel path.
 *
 * Protected by `CRON_SECRET`: send it as `x-cron-secret: <secret>` or as
 * `Authorization: Bearer <secret>` (Vercel Cron does the latter when the
 * environment variable is set as `CRON_SECRET`).
 *
 * Before cancelling anything the gateway is consulted for every open attempt,
 * so an order that was actually paid is confirmed instead of cancelled.
 * Paid orders are never touched.
 *
 * Ready for a Vercel Cron entry such as:
 *   { "path": "/api/cron/expire-orders", "schedule": "0,10,20,30,40,50 * * * *" }
 */

import { NextResponse } from "next/server";
import { getCronSecret } from "@/lib/payments/config";
import { isAuthorizedCron } from "@/lib/security/secrets";
import { createPaymentServiceClient } from "@/lib/payments/serviceClient";
import {
  loadOrderAttempts,
  recheckAttempt,
} from "@/lib/payments/recheck";
import { applyGatewayEvent } from "@/lib/payments/statusService";
// Activate the process-wide error reporter (server-only) for this entry.
import "@/lib/monitoring";
import { logServerError } from "@/lib/supabase/serverLogger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PAYMENT_WINDOW_MINUTES = 30;
const BATCH_LIMIT = 50;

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

  const client = createPaymentServiceClient();
  if (!client) {
    logServerError("cron_expire_orders", {
      action: "expire_orders",
      code: "SERVICE_CLIENT_UNAVAILABLE",
    });
    return NextResponse.json(
      { error: "not_configured", message: "Service role key is not set." },
      { status: 503 }
    );
  }

  const cutoff = new Date(
    Date.now() - PAYMENT_WINDOW_MINUTES * 60 * 1000
  ).toISOString();

  const { data: staleOrders, error } = await client
    .from("orders")
    .select("id, order_number, created_at")
    .eq("order_status", "pending_payment")
    .lt("created_at", cutoff)
    .order("created_at", { ascending: true })
    .limit(BATCH_LIMIT);

  if (error || !staleOrders) {
    logServerError("cron_expire_orders", {
      action: "expire_orders",
      code: "ORDER_QUERY_FAILED",
      detail: error?.message,
    });
    return NextResponse.json(
      { error: "query_failed", message: "Could not load pending orders." },
      { status: 500 }
    );
  }

  const cancellable: string[] = [];
  let confirmedByGateway = 0;

  for (const order of staleOrders) {
    try {
      const attempts = await loadOrderAttempts(client, order.id);
      let shouldCancel = true;

      for (const attempt of attempts) {
        // Already final at the gateway: never cancel a paid or in-flight
        // (authorized) payment.
        if (attempt.status === "paid" || attempt.status === "pending") {
          shouldCancel = false;
          break;
        }
        if (attempt.status === "refunded") {
          shouldCancel = false;
          break;
        }

        // Open attempt: ask the gateway before deciding.
        if (attempt.status === "created") {
          const event = await recheckAttempt(attempt);
          if (event) {
            const result = await applyGatewayEvent(client, event, {
              source: "cron_expire",
              order_id: order.id,
            });
            if (result.paymentStatus === "paid") {
              shouldCancel = false;
              confirmedByGateway += 1;
              break;
            }
          }
        }
      }

      if (shouldCancel) cancellable.push(order.id);
    } catch (error) {
      // One unreachable gateway must not stall the whole batch.
      logServerError("cron_expire_orders", {
        action: "expire_orders",
        code: "ORDER_CHECK_FAILED",
        orderId: order.id,
        detail: error instanceof Error ? error.message : "unknown",
      });
    }
  }

  if (cancellable.length === 0) {
    return NextResponse.json({
      checked: staleOrders.length,
      cancelled: [],
      confirmedByGateway,
    });
  }

  const { data: result, error: expireError } = await client.rpc(
    "expire_pending_payment_orders",
    {
      p_order_ids: cancellable,
      p_reason: "The payment window expired before the order was paid.",
    }
  );

  if (expireError || !result) {
    logServerError("cron_expire_orders", {
      action: "expire_orders",
      code: "EXPIRE_FAILED",
      detail: expireError?.message,
    });
    return NextResponse.json(
      { error: "expire_failed", message: "Could not expire orders." },
      { status: 500 }
    );
  }

  const applied = result as { cancelled?: string[]; skipped?: string[] };

  return NextResponse.json({
    checked: staleOrders.length,
    cancelled: applied.cancelled ?? [],
    skipped: applied.skipped ?? [],
    confirmedByGateway,
  });
}

// Vercel Cron invokes routes via GET; keep POST for manual/external triggers.
export async function GET(request: Request): Promise<NextResponse> {
  return POST(request);
}
