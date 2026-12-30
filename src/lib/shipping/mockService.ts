/**
 * Mock `ShippingService` (Phase 8E).
 *
 * Used for `NEXT_PUBLIC_DATA_MODE=mock` and whenever Shiprocket credentials
 * are absent, so the whole flow — couriers, AWB, label, pickup, tracking
 * progression — can be demoed and tested without a Shiprocket account or
 * any network access.
 *
 * Pure module (no `server-only`, no env reads): safe to import from Node
 * tests. Documents:
 *   * pincode "699999" is the demo "not serviceable" pincode,
 *   * every `track()` call advances the parcel one step forward:
 *     LABEL GENERATED → PICKED UP → IN TRANSIT → OUT FOR DELIVERY → DELIVERED,
 *   * label/manifest URLs point at the local mock document route.
 */

import { buildTrackingUrl } from "./types";
import type {
  AssignCourierResult,
  CreateShipmentOrderInput,
  CreateShipmentResult,
  PickupResult,
  ServiceabilityResult,
  ShippingDocument,
  ShippingService,
  TrackResult,
} from "./types";

/** The demo pincode that reports "not serviceable". */
export const MOCK_UNSERVICEABLE_PINCODE = "699999";

const MOCK_COURIERS = [
  { id: 401, name: "Delhivery Surface" },
  { id: 402, name: "Blue Dart Express" },
  { id: 403, name: "Xpressbees" },
  { id: 404, name: "Ekart Logistics" },
];

const MOCK_PROGRESS = [
  "LABEL GENERATED",
  "PICKED UP",
  "IN TRANSIT",
  "OUT FOR DELIVERY",
  "DELIVERED",
];

/** Module-level so every booking gets a distinct id across instances. */
let shipmentCounter = 0;

/** Per-AWB progression step, kept in server process memory (mock only). */
const progress = new Map<string, number>();

/** Test helper: forgets every tracked parcel. */
export function resetMockTracking(): void {
  progress.clear();
}

function deterministicNumber(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export class MockShippingService implements ShippingService {
  async authenticate(): Promise<void> {
    // Nothing to authenticate in mock mode.
  }

  async checkServiceability(input: {
    pickupPincode?: string;
    deliveryPincode: string;
    weightGrams: number;
    cod?: boolean;
  }): Promise<ServiceabilityResult> {
    const pincode = input.deliveryPincode.trim();
    if (!/^[1-9][0-9]{5}$/.test(pincode) || pincode === MOCK_UNSERVICEABLE_PINCODE) {
      return { available: false, couriers: [] };
    }

    const weightFactor = Math.max(0, Math.ceil(input.weightGrams / 500));
    const laneFactor = deterministicNumber(pincode) % 3;

    return {
      available: true,
      couriers: MOCK_COURIERS.map((courier, index) => ({
        courierId: courier.id,
        courierName: courier.name,
        rate: 45 + weightFactor * 15 + laneFactor * 10 + index * 5,
        estimatedDays: 2 + ((deterministicNumber(pincode) + index) % 4),
        etd: null,
        codAvailable: false,
      })),
    };
  }

  async createShipment(
    order: CreateShipmentOrderInput
  ): Promise<CreateShipmentResult> {
    shipmentCounter += 1;
    return {
      shiprocketOrderId: `MOCK-${order.orderNumber}`,
      shipmentId: `mock-${Date.now().toString(36)}-${shipmentCounter}`,
    };
  }

  async assignCourier(
    shipmentId: string,
    courierId?: number
  ): Promise<AssignCourierResult> {
    const courier =
      MOCK_COURIERS.find((entry) => entry.id === courierId) ?? MOCK_COURIERS[0];
    const seed = deterministicNumber(shipmentId);
    const awb = `MOCK${String(10000000 + (seed % 89999999))}`;

    return {
      awbCode: awb,
      courierName: courier.name,
      courierId: courier.id,
      trackingUrl: buildTrackingUrl(awb),
      charge: 60 + (seed % 4) * 15,
    };
  }

  async generatePickup(_shipmentId: string): Promise<PickupResult> {
    return { scheduled: true };
  }

  async getLabel(shipmentId: string): Promise<ShippingDocument> {
    return { url: `/api/shipping/mock-document?type=label&ref=${encodeURIComponent(shipmentId)}` };
  }

  async getManifest(shipmentId: string): Promise<ShippingDocument> {
    return { url: `/api/shipping/mock-document?type=manifest&ref=${encodeURIComponent(shipmentId)}` };
  }

  async cancelShipment(_input: {
    shiprocketOrderId?: string;
    awb?: string;
  }): Promise<{ cancelled: boolean }> {
    return { cancelled: true };
  }

  async track(awb: string): Promise<TrackResult> {
    const step = progress.get(awb) ?? 0;
    progress.set(awb, Math.min(step + 1, MOCK_PROGRESS.length - 1));

    const status = MOCK_PROGRESS[Math.min(step, MOCK_PROGRESS.length - 1)];
    const activities = MOCK_PROGRESS.slice(0, Math.min(step + 1, MOCK_PROGRESS.length))
      .reverse()
      .map((entry, index) => ({
        status: entry,
        label: entry,
        location: "Mock Hub",
        at: new Date(Date.now() - index * 60 * 60 * 1000).toISOString(),
      }));

    return {
      status,
      statusLabel: status,
      etd: null,
      activities,
    };
  }
}
