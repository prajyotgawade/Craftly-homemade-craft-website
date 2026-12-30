/**
 * Shipping service factory + courier selection (Phase 8E).
 *
 * One entry point — `getShippingService()` — decides which implementation
 * runs:
 *   * mock data mode             → MockShippingService (no external calls),
 *   * supabase + credentials     → ShiprocketShippingService (live),
 *   * supabase without creds     → MockShippingService as a safe stand-in;
 *     callers must check `getShippingMode()` first so the UI hides the
 *     Shiprocket panel entirely (the feature is "gracefully hidden").
 *
 * Marked `server-only` because the factory reads credentials from env.
 */

import "server-only";
import { getShippingMode, getShiprocketConfig } from "./config";
import { ShiprocketShippingService } from "./shiprocketClient";
import { MockShippingService } from "./mockService";
import type { ShippingService } from "./types";

export type { ShippingService };
export { selectCourier } from "./courierSelect";

/** The service for this request. See module doc for the mode rules. */
export function getShippingService(): ShippingService {
  if (getShippingMode() === "live") {
    const config = getShiprocketConfig();
    if (config) {
      return new ShiprocketShippingService({
        email: config.email,
        password: config.password,
        apiBase: config.apiBase,
        pickupPincode: config.pickupPincode,
        pickupLocation: config.pickupLocation,
      });
    }
  }
  return new MockShippingService();
}
