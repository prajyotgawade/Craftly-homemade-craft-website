/**
 * Tracking-event processing (Phase 8E) — the ONE path that turns a raw
 * Shiprocket status into shipment + order changes.
 *
 * Webhooks, the polling fallback and the admin "Re-check status" button all
 * call `processShippingEvent`, so behaviour cannot drift between them:
 *
 *   1. every event is stored ONCE (unique provider+event_key) → replays are
 *      a no-op,
 *   2. the raw status is mapped through `statusMap.ts` (never parsed here),
 *   3. the shipment row always records the raw wording,
 *   4. the order only moves FORWARD, one legal step at a time, through the
 *      same `update_order_status` SQL function manual shipping uses
 *      (history + notifications identical),
 *   5. RTO/failed/cancelled → `needs_attention` ONLY: flagged for the
 *      admin, never auto-cancelled, never touching money.
 *
 * Pure module: the store and order mover are injected, so Node tests drive
 * the whole flow with in-memory doubles. No env, no `server-only`.
 */

import type { OrderStatus } from "@/types";
import {
  mapShiprocketStatus,
  pathToOrderStatus,
  shouldAdvanceShipment,
  type MappedShipmentStatus,
} from "./statusMap";
import type { ShipmentRecord, ShipmentStore } from "./mockShipmentStore";

/** Moves an order through the legal transition engine, one step at a time. */
export interface OrderMover {
  getOrderStatus(orderId: string): Promise<OrderStatus | null>;
  moveOrder(
    orderId: string,
    target: OrderStatus,
    meta: { courier?: string; trackingId?: string; trackingUrl?: string; note?: string }
  ): Promise<{ applied: boolean; error?: string }>;
}

export interface ShippingRuntime {
  store: ShipmentStore;
  mover: OrderMover;
}

export interface IncomingShippingEvent {
  /** Carrier AWB — the primary lookup key (webhooks always include it). */
  awb?: string | null;
  /** Craftly order number, if the payload carries our `order_id`. */
  orderNumber?: string | null;
  /** Raw status wording (`current_status` / `sr-status-label`). */
  label?: string | null;
  statusId?: number | string | null;
  /** Provider timestamp — part of the idempotency key when present. */
  timestamp?: string | null;
  /** Latest activity description, shown on the customer card. */
  activity?: string | null;
  /** ETD string from the payload, when present ("YYYY-MM-DD" or ISO). */
  etd?: string | null;
  payload: Record<string, unknown>;
  /** Raw request body — hash fallback for the event key. */
  rawBody?: string | null;
  source: "webhook" | "polling" | "recheck";
}

export type ProcessOutcome =
  /** No identifiers / not a status event — acknowledged, nothing done. */
  | "ignored"
  /** This exact event was already handled (redelivery or double poll). */
  | "duplicate"
  /** No shipment row matches the AWB (booked outside Craftly, cancelled). */
  | "no_shipment"
  /** Status recorded; recognised but not one we model. */
  | "recorded"
  /** Shipment row updated and (maybe) the order moved forward. */
  | "applied";

export interface ProcessResult {
  outcome: ProcessOutcome;
  mapped: MappedShipmentStatus | null;
  shipmentId: string | null;
  /** Order statuses actually applied, in order (empty when none). */
  appliedSteps: OrderStatus[];
  needsAttention: boolean;
}

/**
 * SHA-256 via Web Crypto — available in Node ≥18 AND the browser, because
 * the mock repository runs this same engine client-side.
 */
async function sha256Hex(material: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(material)
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Deterministic replay key:
 *   with a provider timestamp → `awb:status:timestamp` (what Shiprocket
 *   docs suggest), otherwise a hash of the raw body so byte-identical
 *   redeliveries collide and distinct events never do.
 */
export async function computeEventKey(event: IncomingShippingEvent): Promise<string> {
  const awb = (event.awb ?? "").trim();
  const status = (event.label ?? String(event.statusId ?? "")).trim();
  const timestamp = (event.timestamp ?? "").trim();

  if (awb && status && timestamp) {
    return `${awb}:${status}:${timestamp}`.toLowerCase();
  }
  const material =
    event.rawBody?.trim() ||
    JSON.stringify(event.payload ?? {});
  return `hash:${await sha256Hex(material)}`;
}

function parseEtd(etd: string | null | undefined): string | null {
  if (!etd) return null;
  const parsed = Date.parse(etd);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

export async function processShippingEvent(
  runtime: ShippingRuntime,
  event: IncomingShippingEvent
): Promise<ProcessResult> {
  const empty: ProcessResult = {
    outcome: "ignored",
    mapped: null,
    shipmentId: null,
    appliedSteps: [],
    needsAttention: false,
  };

  const awb = (event.awb ?? "").trim();
  if (!awb) return empty; // Unknown/irrelevant payload: acknowledge safely.

  const shipment = await runtime.store.getShipmentByAwB(awb);
  if (!shipment) return { ...empty, outcome: "no_shipment" };

  // 1. Idempotency first: a replay must not touch anything.
  const recorded = await runtime.store.recordEvent({
    provider: "shiprocket",
    eventKey: await computeEventKey(event),
    shipmentId: shipment.id,
    orderId: shipment.orderId,
    awb,
    rawStatus: event.label ?? null,
    mappedStatus: null,
    payload: event.payload,
  });
  if (recorded.duplicate) {
    return { ...empty, outcome: "duplicate", shipmentId: shipment.id };
  }

  // 2. Map through the single status table.
  const { mapped, orderStatus } = mapShiprocketStatus({
    label: event.label,
    statusId: event.statusId,
  });

  const rawStatus = (event.label ?? "").trim() || shipment.status;
  const lastActivityAt =
    (event.timestamp && !Number.isNaN(Date.parse(event.timestamp))
      ? new Date(event.timestamp).toISOString()
      : null) ?? new Date().toISOString();

  // 3. The shipment row ALWAYS records the raw wording.
  const patch: Parameters<ShipmentStore["updateShipment"]>[1] = {
    status: rawStatus,
    lastActivity: (event.activity ?? event.label ?? "").trim() || shipment.lastActivity,
    lastActivityAt,
  };

  const advance = shouldAdvanceShipment(shipment.mappedStatus, mapped);
  if (advance) {
    patch.mappedStatus = mapped;
  }
  if (advance && mapped === "shipped" && !shipment.pickupScheduledAt &&
      /\bPICKUP\b/.test(rawStatus.toUpperCase())) {
    patch.pickupScheduledAt = lastActivityAt;
  }
  const etd = parseEtd(event.etd);
  if (etd && mapped !== "needs_attention") {
    patch.estimatedDelivery = etd;
  }

  const updated = await runtime.store.updateShipment(shipment.id, patch);
  if (!updated) return { ...empty, outcome: "no_shipment", mapped };

  if (mapped === "unknown") {
    return {
      outcome: "recorded",
      mapped,
      shipmentId: shipment.id,
      appliedSteps: [],
      needsAttention: false,
    };
  }

  const needsAttention =
    mapped === "needs_attention" || mapped === "cancelled";

  // 4. Order movement: forward-only, one legal step at a time.
  const appliedSteps: OrderStatus[] = [];
  if (orderStatus) {
    const current = await runtime.mover.getOrderStatus(shipment.orderId);
    if (current) {
      const path = pathToOrderStatus(current, orderStatus);
      for (const step of path ?? []) {
        const result = await runtime.mover.moveOrder(shipment.orderId, step, {
          courier: step === "shipped" ? updated.courierName ?? undefined : undefined,
          trackingId: step === "shipped" ? awb : undefined,
          trackingUrl: step === "shipped" ? updated.trackingUrl ?? undefined : undefined,
          note: step === "shipped" ? `Booked via Shiprocket (${updated.courierName ?? "courier"})` : undefined,
        });
        if (!result.applied) break; // Race or backward move: stop cleanly.
        appliedSteps.push(step);
      }
    }
  }

  return {
    outcome: "applied",
    mapped,
    shipmentId: shipment.id,
    appliedSteps,
    needsAttention,
  };
}
