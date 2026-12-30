/**
 * POST /api/client-errors — browser error intake (Phase 8F).
 *
 * Client components cannot import the server-only monitoring module, so
 * error boundaries post a tiny, strictly-shaped payload here and the server
 * reports it through the configured adapter (no-op without SENTRY_DSN).
 *
 * Hardening: size caps on every field, e-mail/digit scrubbing, per-IP rate
 * limit, and no acceptance of stacks or arbitrary objects (only what the
 * client actually needs to describe the failure).
 */

import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { getErrorReporter } from "@/lib/monitoring";
import { scrubText } from "@/lib/monitoring/scrub";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const RATE_LIMIT = { scope: "client_error", limit: 30, windowSec: 600 };

function readIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip");
}

export async function POST(request: Request): Promise<NextResponse> {
  const limit = await enforceRateLimit({
    ...RATE_LIMIT,
    userId: readIp(request),
  });
  if (!limit.ok) {
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSec) } }
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  }

  if (typeof payload !== "object" || payload === null) {
    return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  }

  const body = payload as Record<string, unknown>;
  const message =
    typeof body.message === "string" ? scrubText(body.message) : "Client error";
  const digest = typeof body.digest === "string" ? body.digest.slice(0, 64) : "";
  const route =
    typeof body.route === "string" ? scrubText(body.route).slice(0, 200) : "";

  getErrorReporter().captureMessage(message, {
    severity: "error",
    area: "browser",
    tags: {
      ...(digest ? { digest } : {}),
      ...(route ? { route } : {}),
    },
  });

  return new NextResponse(null, { status: 204 });
}
