/**
 * Shiprocket webhook authentication + payload parsing (Phase 8E).
 *
 * Shiprocket has no HMAC signature — it sends a shared secret in a header.
 * We accept the documented `x-api-key` (and the `x-webhook-token` variant
 * seen in older docs) and compare it in CONSTANT TIME: both sides are
 * SHA-256-hashed first so `timingSafeEqual` always sees equal lengths and
 * neither the token length nor its content leaks through timing.
 *
 * Pure module (node:crypto only) so Node tests can exercise missing token,
 * wrong token, right token and the sample payload end to end.
 */

import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Constant-time equality for the webhook secret.
 * @returns false when either side is missing — never "equal to empty".
 */
export function verifyWebhookToken(
  provided: string | null | undefined,
  expected: string | null | undefined
): boolean {
  if (!expected || !provided) return false;
  const a = createHash("sha256").update(provided, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

/** Reads the shared token from whichever header Shiprocket used. */
export function extractWebhookToken(
  headers: Pick<Headers, "get">
): string | null {
  return headers.get("x-api-key") ?? headers.get("x-webhook-token");
}

export interface ParsedShiprocketWebhook {
  awb: string | null;
  orderNumber: string | null;
  label: string | null;
  statusId: number | string | null;
  timestamp: string | null;
  activity: string | null;
  etd: string | null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Extracts the fields we care about from a Shiprocket webhook body.
 * Unknown/irrelevant events (no AWB) parse to `null` and are acknowledged.
 *
 * Status comes from `current_status` (or the newest scan's label), with
 * `current_status_id` / `shipment_status_id` as the id fallback — the id is
 * what `statusMap.ts` uses when wording is missing.
 */
export function parseShiprocketWebhook(body: unknown): ParsedShiprocketWebhook | null {
  if (typeof body !== "object" || body === null) return null;
  const payload = body as Record<string, unknown>;

  const awb = asString(payload.awb) ?? asString(payload.awb_code);
  if (!awb) return null;

  const scans = Array.isArray(payload.scans) ? payload.scans : [];
  const newestScan = scans.find(
    (scan): scan is Record<string, unknown> =>
      typeof scan === "object" && scan !== null
  );

  const label =
    asString(payload.current_status) ??
    (newestScan ? asString(newestScan["sr-status-label"]) ?? asString(newestScan.status) : null) ??
    asString(payload.shipment_status);

  const statusId =
    payload.current_status_id ??
    payload.shipment_status_id ??
    (newestScan ? newestScan["sr-status"] ?? newestScan.status : null);

  const activity =
    (newestScan ? asString(newestScan.activity) : null) ?? asString(payload.activity);

  return {
    awb,
    orderNumber: asString(payload.order_id) ?? asString(payload.sr_order_id),
    label,
    statusId:
      typeof statusId === "number" || typeof statusId === "string" ? statusId : null,
    timestamp: asString(payload.current_timestamp),
    activity,
    etd: asString(payload.etd),
  };
}
