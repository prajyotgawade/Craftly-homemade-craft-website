/**
 * The single place a Shiprocket tracking status becomes a Craftly status.
 *
 * Every caller (webhook, polling fallback, admin re-check) maps through this
 * table so an order can never end up in two different states depending on
 * which path reported it first.
 *
 * Two rules drive the design:
 *   * the mapping is FORWARD only — a late "in transit" scan can never move a
 *     delivered order backwards (the SQL engine refuses it anyway),
 *   * delivery problems (RTO, undelivered, cancelled) are flagged for admin
 *     attention and never auto-cancel an order or touch money.
 */

import type { OrderStatus } from "@/types";

/** Craftly's view of a shipment, derived from the raw carrier status. */
export type MappedShipmentStatus =
  /** Booked with the courier, no scan yet (set when the shipment is created). */
  | "booked"
  /** Pickup scheduled / picked up / in transit / hub scans. */
  | "shipped"
  /** Courier is on the way to the customer today. */
  | "out_for_delivery"
  /** Handed over — starts the payout hold and enables verified reviews. */
  | "delivered"
  /** RTO, undelivered or cancelled at the courier: admin must look. */
  | "needs_attention"
  /** Cancelled by us from the admin panel. */
  | "cancelled"
  /** Recognised as a scan, but not a status we model. */
  | "unknown";

/** The only order statuses a tracking event may move an order to. */
export type TrackableOrderStatus = "shipped" | "out_for_delivery" | "delivered";

export interface MappedShiprocketStatus {
  mapped: MappedShipmentStatus;
  /** Order status this event wants, or null when the order must not move. */
  orderStatus: TrackableOrderStatus | null;
}

/**
 * Order transitions, mirroring `update_order_status` in migration 003.
 * Kept local (and asserted against the SQL in tests) so this module stays
 * pure and importable from Node tests.
 */
const ORDER_TRANSITIONS: ReadonlyArray<readonly [OrderStatus, OrderStatus]> = [
  ["pending_payment", "payment_verification"],
  ["pending_payment", "confirmed"],
  ["pending_payment", "cancelled"],
  ["payment_verification", "confirmed"],
  ["payment_verification", "cancelled"],
  ["confirmed", "packed"],
  ["confirmed", "cancelled"],
  ["packed", "shipped"],
  ["packed", "cancelled"],
  ["shipped", "out_for_delivery"],
  ["shipped", "delivered"],
  ["out_for_delivery", "delivered"],
];

/**
 * Status ids Shiprocket documents in its published webhook sample
 * (`sr-status` / `shipment_status_id`). Used only when no label is present.
 * Text labels are always preferred: they are what the dashboard shows.
 */
const DOCUMENTED_STATUS_IDS: Readonly<Record<string, MappedShipmentStatus>> = {
  "6": "shipped", // SHIPPED
  "18": "shipped", // IN TRANSIT
  "20": "shipped", // IN TRANSIT (current status)
};

function normalise(label: string): string {
  return label
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

/**
 * Classifies one raw Shiprocket status label.
 *
 * Order matters: return-to-origin and undelivered wording is checked before
 * the generic "delivered" match, because Shiprocket also reports statuses
 * such as "RTO DELIVERED".
 */
function classifyLabel(label: string): MappedShipmentStatus | null {
  const text = normalise(label);
  if (!text) return null;

  // Returns and non-deliveries first — they must never read as a delivery.
  if (/\bRTO\b|\bRETURN(?:ED)? TO ORIGIN\b|\bRETURN TO SENDER\b/.test(text)) {
    return "needs_attention";
  }
  if (
    /\bUNDELIVERED\b|\bDELIVERY ATTEMPTED\b|\bNOT DELIVERED\b|\bNDR\b|\bFAILED\b|\bMISROUTED\b|\bADDRESS ISSUE\b|\bCUSTOMER REFUSED\b|\bDELAYED\b/.test(text)
  ) {
    // "Delayed" only slows the order down: keep moving, no alert.
    return /\bDELAYED\b/.test(text) && !/\bUND|FAILED|NDR|MISROUTED|REFUSED/.test(text)
      ? "shipped"
      : "needs_attention";
  }
  if (/\bCANCEL(?:LED|ED)?\b|\bCANCELATION\b|\bCANCELLATION\b/.test(text)) {
    return "needs_attention";
  }

  if (/\bOUT FOR DELIVERY\b/.test(text)) return "out_for_delivery";
  if (/\bDELIVERED\b/.test(text)) return "delivered";

  // Everything that means the parcel is moving (or waiting to move).
  if (
    /\bPICKUP\b|\bPICKED UP\b|\bSHIP(?:PED)?\b|\bIN TRANSIT\b|\bTRANSIT\b|\bHUB\b|\bFORWARD\b|\bAWB\b|\bLABEL\b|\bPACKED\b|\bREADY TO SHIP\b|\bORDER RECEIVED\b|\bPENDING\b|\bBOOKED\b|\bEXCEPTION\b|\bHELD\b|\bSCANNED\b|\bADDED TO BAG\b|\bRECEIVED AT\b|\bDEPARTED\b|\bARRIVED\b/.test(text)
  ) {
    return "shipped";
  }

  return null;
}

/**
 * Maps one Shiprocket status (webhook payload, track API response or the
 * admin re-check) onto Craftly's shipment + order statuses.
 */
export function mapShiprocketStatus(input: {
  label?: string | null;
  statusId?: number | string | null;
}): MappedShiprocketStatus {
  const fromLabel = input.label ? classifyLabel(input.label) : null;
  const mapped = fromLabel ?? lookupStatusId(input.statusId) ?? "unknown";

  return { mapped, orderStatus: orderStatusFor(mapped) };
}

function lookupStatusId(
  statusId: number | string | null | undefined
): MappedShipmentStatus | null {
  if (statusId === null || statusId === undefined || statusId === "") return null;
  return DOCUMENTED_STATUS_IDS[String(statusId).trim()] ?? null;
}

/** The order status a mapped shipment status should move the order to. */
export function orderStatusFor(mapped: MappedShipmentStatus): TrackableOrderStatus | null {
  switch (mapped) {
    case "shipped":
      return "shipped";
    case "out_for_delivery":
      return "out_for_delivery";
    case "delivered":
      return "delivered";
    default:
      return null;
  }
}

/** True when the shipment still needs webhook/polling attention. */
export function isActiveShipmentStatus(mapped: MappedShipmentStatus): boolean {
  return mapped !== "delivered" && mapped !== "cancelled";
}

/** True when the admin must be alerted about this shipment. */
export function needsAttention(mapped: MappedShipmentStatus): boolean {
  return mapped === "needs_attention" || mapped === "cancelled";
}

/**
 * Shortest legal path of order statuses from `current` to `target`, or null
 * when the transition is impossible (already there, or backwards).
 *
 * Used by the webhook/polling sync so a jump such as confirmed → delivered
 * still travels through packed and shipped — each step through the one
 * `update_order_status` function, with its history and notifications.
 */
export function pathToOrderStatus(
  current: OrderStatus,
  target: TrackableOrderStatus
): OrderStatus[] | null {
  const queue: OrderStatus[][] = [[current]];
  const seen = new Set<OrderStatus>([current]);

  while (queue.length > 0) {
    const path = queue.shift() as OrderStatus[];
    const tail = path[path.length - 1];
    if (tail === target) return path.slice(1);

    for (const [from, to] of ORDER_TRANSITIONS) {
      if (from !== tail || seen.has(to)) continue;
      seen.add(to);
      queue.push([...path, to]);
    }
  }

  return null;
}

/**
 * Whether a new shipment status may replace the one already recorded.
 * Mirrors the SQL ranking rule: never move backwards, never repeat.
 */
export function shouldAdvanceShipment(
  current: MappedShipmentStatus,
  next: MappedShipmentStatus
): boolean {
  return SHIPMENT_RANK[next] > SHIPMENT_RANK[current];
}

/**
 * Attention states sit above "shipped" so an RTO scan after an in-transit
 * scan is still recorded, while a stray older scan never overwrites them.
 */
const SHIPMENT_RANK: Readonly<Record<MappedShipmentStatus, number>> = {
  unknown: 0,
  booked: 1,
  shipped: 2,
  out_for_delivery: 3,
  needs_attention: 4,
  cancelled: 5,
  delivered: 6,
};
