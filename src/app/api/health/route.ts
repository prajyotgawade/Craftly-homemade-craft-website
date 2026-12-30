/**
 * GET /api/health — lightweight liveness + database check for uptime
 * monitoring (Phase 8F).
 *
 * Returns no configuration details: only status words and timings. The
 * response is never cached. `db: "error"` answers 503 so monitors can alert
 * on a broken database, not just a dead process.
 */

import { NextResponse } from "next/server";
import { createPaymentServiceClient } from "@/lib/payments/serviceClient";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const DB_TIMEOUT_MS = 2500;

export async function GET(): Promise<NextResponse> {
  const startedAt = Date.now();
  const body: Record<string, string | number> = {
    status: "ok",
    time: new Date().toISOString(),
    uptimeSec: Math.round(process.uptime()),
    db: "not_configured",
  };
  let statusCode = 200;

  const client = createPaymentServiceClient();
  if (client) {
    try {
      const { error } = await client
        .from("store_settings")
        .select("id")
        .limit(1)
        .abortSignal(AbortSignal.timeout(DB_TIMEOUT_MS));
      body.db = error ? "error" : "ok";
      if (error) statusCode = 503;
    } catch {
      body.db = "error";
      statusCode = 503;
    }
  }

  body.dbMs = Date.now() - startedAt;

  return NextResponse.json(body, {
    status: statusCode,
    headers: { "cache-control": "no-store" },
  });
}
