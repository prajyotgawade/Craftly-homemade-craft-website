/**
 * Courier selection strategy (Phase 8E) — pure.
 *
 * When the admin does not pick a courier explicitly, the configured
 * priority (`SHIPROCKET_COURIER_PRIORITY`) decides:
 *   recommended → first offer (Shiprocket's own ordering),
 *   cheapest    → lowest rate, ties broken by faster ETA,
 *   fastest     → fewest days (unknown ETA sorts last), ties by rate.
 */

import type { CourierOption, CourierPriority } from "./types";

export function selectCourier(
  couriers: CourierOption[],
  priority: CourierPriority = "recommended"
): CourierOption | null {
  if (couriers.length === 0) return null;

  const byRate = [...couriers].sort(
    (a, b) => a.rate - b.rate || (a.estimatedDays ?? 99) - (b.estimatedDays ?? 99)
  );
  const bySpeed = [...couriers].sort(
    (a, b) =>
      (a.estimatedDays ?? Number.MAX_SAFE_INTEGER) -
        (b.estimatedDays ?? Number.MAX_SAFE_INTEGER) || a.rate - b.rate
  );

  switch (priority) {
    case "cheapest":
      return byRate[0];
    case "fastest":
      return bySpeed[0];
    case "recommended":
    default:
      return couriers[0];
  }
}
