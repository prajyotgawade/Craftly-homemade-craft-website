/**
 * POST /api/cron/cleanup — daily retention job (Phase 8F).
 *
 * Deletes rows that exist only as operational exhaust:
 *   * `rate_limits`         older than 1 day   (counters outlive their window)
 *   * `rate_limit_events`   older than 7 days  (legacy DB guard, migration 003)
 *   * `shipping_events`     older than 90 days (raw carrier webhook payloads)
 *   * `payment_events`      older than 90 days (raw gateway webhook payloads)
 *
 * Orders, payouts, order history and status records are NEVER touched.
 *
 * Protected by CRON_SECRET (constant-time compare) exactly like the other
 * cron routes; Vercel Cron sends it as `Authorization: Bearer <secret>`.
 * Schedule lives in vercel.json: daily at 03:00 UTC.
 */

import { NextResponse } from "next/server";
import { getCronSecret } from "@/lib/payments/config";
import { isAuthorizedCron } from "@/lib/security/secrets";
import { createPaymentServiceClient } from "@/lib/payments/serviceClient";
// Activate the process-wide error reporter (server-only) for this entry.
import "@/lib/monitoring";
import { logServerError } from "@/lib/supabase/serverLogger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const RETENTION = [
  { table: "rate_limits", column: "window_start", days: 1 },
  { table: "rate_limit_events", column: "created_at", days: 7 },
  { table: "shipping_events", column: "processed_at", days: 90 },
  { table: "payment_events", column: "processed_at", days: 90 },
] as const;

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
    logServerError("cron_cleanup", {
      action: "cleanup",
      code: "SERVICE_CLIENT_UNAVAILABLE",
    });
    return NextResponse.json(
      { error: "not_configured", message: "Service role key is not set." },
      { status: 503 }
    );
  }

  const deleted: Record<string, number> = {};
  let failed = 0;

  for (const rule of RETENTION) {
    const cutoff = new Date(
      Date.now() - rule.days * 24 * 60 * 60 * 1000
    ).toISOString();

    const { error, count } = await client
      .from(rule.table)
      .delete({ count: "exact" })
      .lt(rule.column, cutoff);

    if (error) {
      failed += 1;
      logServerError("cron_cleanup", {
        action: "cleanup",
        code: "DELETE_FAILED",
        detail: `${rule.table}: ${error.message}`,
      });
      continue;
    }
    deleted[rule.table] = count ?? 0;
  }

  return NextResponse.json(
    {
      ok: failed === 0,
      deleted,
      failed,
      time: new Date().toISOString(),
    },
    { headers: { "cache-control": "no-store" } }
  );
}

// Vercel Cron invokes routes via GET; keep POST for manual/external triggers.
export async function GET(request: Request): Promise<NextResponse> {
  return POST(request);
}
