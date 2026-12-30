/**
 * Shared shipping types (Phase 8E).
 *
 * Deliberately provider-shaped but provider-free: the `ShippingService`
 * interface speaks these types, so the mock implementation, tests and the
 * Shiprocket client all agree on one vocabulary. Nothing here is secret —
 * credentials live in `src/lib/shipping/config.ts` (server-only).
 */

/** Normalised Indian address, ready for a Shiprocket adhoc order. */
export interface ShippingAddress {
  fullName: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string;
  landmark?: string;
  city: string;
  state: string;
  pincode: string;
}

/** One courier offer from a serviceability check. Rates are whole INR. */
export interface CourierOption {
  courierId: number;
  courierName: string;
  /** What the courier charges for this parcel, in INR. */
  rate: number;
  /** Estimated days in transit, as reported by Shiprocket. */
  estimatedDays: number | null;
  /** Human date string ("2026-12-18") when Shiprocket provides one. */
  etd: string | null;
  codAvailable: boolean;
}

export interface ServiceabilityResult {
  available: boolean;
  couriers: CourierOption[];
}

/** Everything needed to book an adhoc order. Money comes from the order. */
export interface CreateShipmentOrderInput {
  /** Craftly order number — becomes Shiprocket's unique `order_id`. */
  orderNumber: string;
  /** Customer email — Shiprocket uses it for shipping notifications. */
  email: string;
  address: ShippingAddress;
  items: Array<{
    name: string;
    sku: string;
    units: number;
    /** Per-unit price in INR (declared value, computed server-side). */
    unitPrice: number;
  }>;
  /** Exact Shiprocket pickup nickname (saved address) for this parcel. */
  pickupLocation: string;
  /** Declared package profile. */
  weightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
}

export interface CreateShipmentResult {
  shiprocketOrderId: string;
  shipmentId: string;
}

export interface AssignCourierResult {
  awbCode: string;
  courierName: string;
  courierId: number | null;
  trackingUrl: string;
  /** Delivery charge Shiprocket reports for the booking (INR), if any. */
  charge: number | null;
}

export interface PickupResult {
  scheduled: boolean;
}

/** A generated shipping document (label PDF / manifest PDF). */
export interface ShippingDocument {
  url: string;
}

export interface TrackActivity {
  status: string;
  label: string;
  location?: string;
  at?: string;
}

export interface TrackResult {
  /** Raw status wording exactly as the courier reported it. */
  status: string;
  /** Nicer label when the API provides one (`sr-status-label`). */
  statusLabel: string | null;
  etd: string | null;
  activities: TrackActivity[];
}

/** Courier pick strategy when the admin does not choose one explicitly. */
export type CourierPriority = "recommended" | "cheapest" | "fastest";

/**
 * The one interface every shipping action talks to. `mockService.ts`
 * implements it for demos/tests, `shiprocketClient.ts` for the real API.
 */
export interface ShippingService {
  /** Verifies credentials (real client: performs a login). */
  authenticate(): Promise<void>;
  checkServiceability(input: {
    pickupPincode: string;
    deliveryPincode: string;
    weightGrams: number;
    cod?: boolean;
  }): Promise<ServiceabilityResult>;
  createShipment(order: CreateShipmentOrderInput): Promise<CreateShipmentResult>;
  /**
   * Books an AWB. The caller resolves the courier (UI selection or
   * `selectCourier(couriers, priority)`); omitting it lets Shiprocket pick.
   */
  assignCourier(shipmentId: string, courierId?: number): Promise<AssignCourierResult>;
  generatePickup(shipmentId: string): Promise<PickupResult>;
  getLabel(shipmentId: string): Promise<ShippingDocument>;
  getManifest(shipmentId: string): Promise<ShippingDocument>;
  cancelShipment(input: {
    shiprocketOrderId?: string;
    awb?: string;
  }): Promise<{ cancelled: boolean }>;
  track(awb: string): Promise<TrackResult>;
}

/** The public tracking page for an AWB (same pattern as INDIAN_COURIERS). */
export function buildTrackingUrl(awb: string): string {
  return `https://shiprocket.co/tracking/${encodeURIComponent(awb)}`;
}
