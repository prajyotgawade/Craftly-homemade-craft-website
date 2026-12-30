/**
 * Structured server-side logging for server actions.
 *
 * Emits one JSON line per event so log platforms can index and alert on it.
 * Only stable identifiers, error codes and status words are recorded — never
 * names, emails, phone numbers, addresses, payment references, raw payloads
 * or credentials. Free-text detail is redacted and truncated as a second line
 * of defence.
 *
 * Runs only on the server (imported exclusively from "use server" modules).
 *
 * The error-tracker mirror goes through the pure reporter registry
 * (`monitoring/registry`), which has no `server-only` marker and no env
 * reads — this module stays reachable from client bundles via `errors.ts`
 * without dragging the Sentry adapter into the browser. In the browser the
 * registry holds the no-op reporter; `next/headers` is required lazily so
 * plain-Node test runners can import this file.
 */

import { getErrorReporter } from "@/lib/monitoring/registry";

export interface ServerLogFields {
  /** Server action or database RPC that failed (e.g. "create_order"). */
  action: string;
  /** Engine sentinel or database error code (e.g. OUT_OF_STOCK, 42501). */
  code?: string;
  /** Actor role, when known (customer | seller | admin). */
  role?: string;
  /** Related record identifiers (UUIDs only). */
  orderId?: string;
  sellerId?: string;
  /** Free-text detail from the error; redacted and truncated before writing. */
  detail?: string;
  /** Request id from middleware; read automatically when omitted. */
  reqId?: string;
}

const EMAIL_RE = /[^\s"'<>]+@[^\s"'<>]+\.[^\s"'<>]+/g;
const MAX_DETAIL_LENGTH = 200;

function sanitizeDetail(detail?: string): string | undefined {
  if (!detail) return undefined;
  const cleaned = detail.replace(EMAIL_RE, "[redacted-email]");
  return cleaned.length > MAX_DETAIL_LENGTH
    ? `${cleaned.slice(0, MAX_DETAIL_LENGTH)}…`
    : cleaned;
}

/** The middleware-issued request id, when running inside a request scope. */
function readRequestId(): string | undefined {
  try {
    // Synchronous require: keeps `next/headers` out of non-Next test runners
    // and lets this helper stay sync. Wrapped in try/catch above.
    const { headers } = require("next/headers") as typeof import("next/headers");
    return headers().get("x-request-id") ?? undefined;
  } catch {
    return undefined;
  }
}

/** Writes a structured error entry to the server log (stdout/stderr). */
export function logServerError(event: string, fields: ServerLogFields): void {
  const detail = sanitizeDetail(fields.detail);
  const reqId = fields.reqId ?? readRequestId();
  const entry = {
    ts: new Date().toISOString(),
    level: "error",
    event,
    action: fields.action,
    ...(fields.code ? { code: fields.code } : {}),
    ...(fields.role ? { role: fields.role } : {}),
    ...(fields.orderId ? { orderId: fields.orderId } : {}),
    ...(fields.sellerId ? { sellerId: fields.sellerId } : {}),
    ...(reqId ? { reqId } : {}),
    ...(detail ? { detail } : {}),
  };

  try {
    console.error(JSON.stringify(entry));
  } catch {
    // Logging must never break a server action.
  }

  // Mirror to the configured error tracker (no-op without SENTRY_DSN).
  // The payload is scrubbed inside the reporter before it leaves the server.
  try {
    getErrorReporter().captureMessage(event, {
      severity: "error",
      area: fields.action,
      tags: {
        ...(fields.code ? { code: fields.code } : {}),
        ...(fields.role ? { role: fields.role } : {}),
        ...(reqId ? { reqId } : {}),
      },
    });
  } catch {
    // Monitoring must never break a server action.
  }
}
