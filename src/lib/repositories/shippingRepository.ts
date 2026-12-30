/**
 * Shipping repository (Phase 8E) — the ONE entry point the admin/seller UI
 * uses, mirroring `adminRepository`:
 *
 *   * supabase mode → delegates to the server actions in
 *     `src/lib/actions/shippingActions.ts` (role re-verified in the DB),
 *   * mock mode     → runs the Mock ShippingService + a localStorage-backed
 *     shipment store entirely in the browser, transitioning orders through
 *     the same `adminRepository` the manual "Ship order" form uses.
 *
 * Both branches speak the same types, so the order-detail page has no
 * mode-specific code. Errors surface as `ShippingError(code, message)` —
 * codes match the server actions exactly.
 */

import { isSupabaseMode } from "@/lib/config/dataMode";
import type { Order, OrderStatus } from "@/types";
import type {
  CourierOfferView,
  CustomerTrackingView,
  ShippingSetup,
} from "@/lib/actions/shippingActions";
import type { DeliveryEstimate } from "@/lib/shipping/serviceability";
import type { ShipmentRecord } from "@/lib/shipping/mockShipmentStore";
import type { OrderMover } from "@/lib/shipping/sync";
import type { ShippingAddress } from "@/lib/shipping/types";
import {
  firstAddressError,
  normalizeAddress,
} from "@/lib/shipping/address";

export class ShippingError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "ShippingError";
    this.code = code;
  }
}

export interface CreateShipmentResultView {
  shipment: ShipmentRecord;
  order: Order;
}

export interface RecheckResultView {
  shipment: ShipmentRecord;
  appliedSteps: OrderStatus[];
  needsAttention: boolean;
}

type AdminScope = { role: "admin" | "seller"; sellerId?: string };

// ---------------------------------------------------------------------------
// Supabase branch: server actions (each re-verifies the role from the DB)
// ---------------------------------------------------------------------------

async function callAction<T>(
  action: () => Promise<{ ok: true; data: T } | { ok: false; code: string; message: string }>
): Promise<T> {
  const result = await action();
  if (!result.ok) throw new ShippingError(result.code, result.message);
  return result.data;
}

// ---------------------------------------------------------------------------
// Mock branch helpers (browser)
// ---------------------------------------------------------------------------

let browserStore: import("@/lib/shipping/mockShipmentStore").MockShipmentStore | null = null;

async function getBrowserStore() {
  if (!browserStore) {
    const { MockShipmentStore } = await import("@/lib/shipping/mockShipmentStore");
    browserStore = new MockShipmentStore("craftly.mock.shipments");
  }
  return browserStore;
}

async function findMockOrder(scope: AdminScope, orderId: string): Promise<Order> {
  const { readOrders } = await import("@/lib/repositories/orderRepository");
  const order = readOrders().find((entry) => entry.id === orderId);
  if (!order) throw new ShippingError("ORDER_NOT_FOUND", "Order not found.");

  if (scope.role === "seller") {
    const owns = order.items.some((item) => item.sellerId === scope.sellerId);
    if (!owns) throw new ShippingError("ORDER_NOT_FOUND", "Order not found.");
  } else if (scope.role !== "admin") {
    throw new ShippingError("FORBIDDEN", "Shipping actions are for admins and sellers.");
  }
  return order;
}

interface MockBookingInput {
  orderNumber: string;
  email: string;
  address: ShippingAddress;
  items: Array<{ name: string; sku: string; units: number; unitPrice: number }>;
  pickupLocation: string;
  weightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
}

async function buildMockBooking(
  scope: AdminScope,
  orderId: string
): Promise<{
  order: Order;
  booking: MockBookingInput;
  profile: { weightGrams: number; lengthCm: number; widthCm: number; heightCm: number };
  pincode: string;
}> {
  const order = await findMockOrder(scope, orderId);
  if (order.orderStatus !== "confirmed" && order.orderStatus !== "packed") {
    throw new ShippingError(
      "ORDER_NOT_SHIPPABLE",
      "Shipments can be created for confirmed or packed orders."
    );
  }

  const normalized = normalizeAddress(
    order.shippingAddress as unknown as Record<string, unknown>
  );
  if (!normalized.ok) {
    throw new ShippingError(
      "INVALID_ADDRESS",
      firstAddressError(normalized.errors) ??
        "The delivery address is incomplete."
    );
  }

  const { packageProfile } = await import("@/lib/shipping/orderProfile");
  const productMap = await loadMockProductProfiles(
    order.items.map((item) => item.productId)
  );
  const parcelItems = order.items.map((item) => {
    const profile = productMap.get(item.productId);
    return {
      units: item.quantity,
      weightGrams: profile?.weightGrams ?? 300,
      lengthCm: profile?.lengthCm ?? 15,
      widthCm: profile?.widthCm ?? 12,
      heightCm: profile?.heightCm ?? 8,
    };
  });
  const profile = packageProfile(parcelItems);

  return {
    order,
    profile,
    pincode: normalized.address.pincode,
    booking: {
      orderNumber: order.orderNumber,
      email: order.customerEmail ?? "customer@example.com",
      address: normalized.address,
      items: order.items.map((item) => ({
        name: item.title.slice(0, 60),
        sku: item.productId.slice(0, 24),
        units: item.quantity,
        unitPrice: item.unitPrice,
      })),
      pickupLocation: "Primary",
      ...profile,
    },
  };
}

async function loadMockProductProfiles(
  productIds: string[]
): Promise<
  Map<
    string,
    { weightGrams: number; lengthCm: number; widthCm: number; heightCm: number }
  >
> {
  const map = new Map<
    string,
    { weightGrams: number; lengthCm: number; widthCm: number; heightCm: number }
  >();
  if (productIds.length === 0) return map;
  try {
    const { productRepository } = await import("@/lib/repositories/productRepository");
    const products = await productRepository.getProductsByIds(productIds);
    for (const product of products) {
      map.set(product.id, {
        weightGrams: product.weightGrams ?? 300,
        lengthCm: product.lengthCm ?? 15,
        widthCm: product.widthCm ?? 12,
        heightCm: product.heightCm ?? 8,
      });
    }
  } catch {
    // Missing products fall back to the defaults already applied.
  }
  return map;
}

/** Mock-mode order mover: same transition rules, browser persistence. */
function createMockMover(scope: AdminScope): OrderMover {
  return {
    async getOrderStatus(orderId) {
      const { readOrders } = await import("@/lib/repositories/orderRepository");
      return readOrders().find((entry) => entry.id === orderId)?.orderStatus ?? null;
    },
    async moveOrder(orderId, target, meta) {
      try {
        const { adminRepository } = await import("@/lib/repositories/adminRepositories");
        const { readOrders } = await import("@/lib/repositories/orderRepository");
        const order = readOrders().find((entry) => entry.id === orderId);
        if (!order) return { applied: false, error: "order_not_found" };

        if (target === "shipped") {
          await adminRepository.shipOrder(
            scope.role,
            scope.sellerId,
            orderId,
            meta.courier ?? "Courier",
            meta.trackingId ?? "",
            meta.trackingUrl
          );
        } else {
          await adminRepository.updateOrderStatus(
            scope.role,
            scope.sellerId,
            orderId,
            target,
            { note: meta.note }
          );
        }
        return { applied: true };
      } catch (error) {
        return {
          applied: false,
          error: error instanceof Error ? error.message : "failed",
        };
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Public repository
// ---------------------------------------------------------------------------

export const shippingRepository = {
  /** Never throws: the UI must render in every mode. */
  async getSetup(): Promise<ShippingSetup> {
    const actions = await import("@/lib/actions/shippingActions");
    return actions.getShippingSetupAction();
  },

  async checkCouriers(
    scope: AdminScope,
    orderId: string
  ): Promise<{ couriers: CourierOfferView[]; weightGrams: number }> {
    if (isSupabaseMode()) {
      const actions = await import("@/lib/actions/shippingActions");
      return callAction(() => actions.checkCouriersAction(orderId));
    }

    const { booking, profile } = await buildMockBooking(scope, orderId);
    const { MockShippingService } = await import("@/lib/shipping/mockService");
    const service = new MockShippingService();
    const result = await service.checkServiceability({
      pickupPincode: "110001",
      deliveryPincode: booking.address.pincode,
      weightGrams: profile.weightGrams,
    });
    return {
      weightGrams: profile.weightGrams,
      couriers: result.couriers.map((courier) => ({
        courierId: courier.courierId,
        courierName: courier.courierName,
        rate: courier.rate,
        estimatedDays: courier.estimatedDays,
        etd: courier.etd,
      })),
    };
  },

  async createShipment(
    scope: AdminScope,
    orderId: string,
    courierId?: number
  ): Promise<CreateShipmentResultView> {
    if (isSupabaseMode()) {
      const actions = await import("@/lib/actions/shippingActions");
      return callAction(() => actions.createShipmentAction(orderId, courierId));
    }

    const { booking, profile, order } = await buildMockBooking(scope, orderId);
    const { MockShippingService } = await import("@/lib/shipping/mockService");
    const { selectCourier } = await import("@/lib/shipping/courierSelect");
    const service = new MockShippingService();

    const created = await service.createShipment(booking);
    const serviceability = await service.checkServiceability({
      pickupPincode: "110001",
      deliveryPincode: booking.address.pincode,
      weightGrams: profile.weightGrams,
    });
    const chosen =
      serviceability.couriers.find((entry) => entry.courierId === courierId) ??
      selectCourier(serviceability.couriers, "recommended");
    if (!chosen) {
      throw new ShippingError(
        "NO_COURIER",
        "No courier is serviceable for this address right now."
      );
    }

    const store = await getBrowserStore();
    const record = await store.insertShipment({
      orderId,
      sellerId: order.items.every((item) => item.sellerId === order.items[0].sellerId)
        ? order.items[0].sellerId
        : null,
      shiprocketOrderId: created.shiprocketOrderId,
      shiprocketShipmentId: created.shipmentId,
      awbCode: null,
      courierName: null,
      courierId: null,
      trackingUrl: null,
      labelUrl: null,
      manifestUrl: null,
      status: "created",
      mappedStatus: "booked",
      courierCharge: chosen.rate,
      attentionNote: null,
      lastActivity: null,
      lastActivityAt: null,
      pickupScheduledAt: null,
      estimatedDelivery: null,
      ...profile,
    });

    const assigned = await service.assignCourier(created.shipmentId, chosen.courierId);
    const shipment = await store.updateShipment(record.id, {
      awbCode: assigned.awbCode,
      courierName: assigned.courierName,
      courierId: assigned.courierId,
      trackingUrl: assigned.trackingUrl,
      courierCharge: assigned.charge ?? chosen.rate,
      status: "AWB ASSIGNED",
    });
    if (!shipment) throw new ShippingError("SHIPPING_FAILED", "Could not save the shipment.");

    const { adminRepository } = await import("@/lib/repositories/adminRepositories");
    if (order.orderStatus === "confirmed") {
      await adminRepository.updateOrderStatus(scope.role, scope.sellerId, orderId, "packed");
    }
    const updatedOrder = await adminRepository.shipOrder(
      scope.role,
      scope.sellerId,
      orderId,
      assigned.courierName,
      assigned.awbCode,
      assigned.trackingUrl
    );

    return { shipment, order: updatedOrder };
  },

  async getDocument(
    scope: AdminScope,
    shipmentId: string,
    kind: "label" | "manifest"
  ): Promise<{ url: string }> {
    if (isSupabaseMode()) {
      const actions = await import("@/lib/actions/shippingActions");
      return callAction(() => actions.getShipmentDocumentAction(shipmentId, kind));
    }

    const store = await getBrowserStore();
    const shipment = await store.getShipment(shipmentId);
    if (!shipment) throw new ShippingError("INVALID_SHIPMENT", "Shipment not found.");
    if (kind === "label" && !shipment.awbCode) {
      throw new ShippingError("NO_AWB", "Assign an AWB before generating a label.");
    }

    const { MockShippingService } = await import("@/lib/shipping/mockService");
    const service = new MockShippingService();
    const document =
      kind === "label"
        ? await service.getLabel(shipment.shiprocketShipmentId ?? shipmentId)
        : await service.getManifest(shipment.shiprocketShipmentId ?? shipmentId);
    await store.updateShipment(
      shipment.id,
      kind === "label" ? { labelUrl: document.url } : { manifestUrl: document.url }
    );
    return { url: document.url };
  },

  async schedulePickup(
    scope: AdminScope,
    shipmentId: string
  ): Promise<{ shipment: ShipmentRecord }> {
    if (isSupabaseMode()) {
      const actions = await import("@/lib/actions/shippingActions");
      return callAction(() => actions.schedulePickupAction(shipmentId));
    }
    void scope;
    const store = await getBrowserStore();
    const shipment = await store.getShipment(shipmentId);
    if (!shipment) throw new ShippingError("INVALID_SHIPMENT", "Shipment not found.");
    const { MockShippingService } = await import("@/lib/shipping/mockService");
    await new MockShippingService().generatePickup(shipment.shiprocketShipmentId ?? shipmentId);
    const updated = await store.updateShipment(shipment.id, {
      pickupScheduledAt: shipment.pickupScheduledAt ?? new Date().toISOString(),
      status: "PICKUP SCHEDULED",
    });
    return { shipment: updated ?? shipment };
  },

  async cancelShipment(
    scope: AdminScope,
    shipmentId: string
  ): Promise<{ shipment: ShipmentRecord }> {
    if (isSupabaseMode()) {
      const actions = await import("@/lib/actions/shippingActions");
      return callAction(() => actions.cancelShipmentAction(shipmentId));
    }
    void scope;
    const store = await getBrowserStore();
    const shipment = await store.getShipment(shipmentId);
    if (!shipment) throw new ShippingError("INVALID_SHIPMENT", "Shipment not found.");
    const { MockShippingService } = await import("@/lib/shipping/mockService");
    const result = await new MockShippingService().cancelShipment({
      shiprocketOrderId: shipment.shiprocketOrderId ?? undefined,
      awb: shipment.awbCode ?? undefined,
    });
    if (!result.cancelled) {
      throw new ShippingError("CANCEL_FAILED", "Could not cancel this shipment.");
    }
    const updated = await store.updateShipment(shipment.id, {
      mappedStatus: "cancelled",
      status: "CANCELLED BY SELLER",
      lastActivity: "Shipment cancelled from Craftly",
      lastActivityAt: new Date().toISOString(),
    });
    return { shipment: updated ?? shipment };
  },

  async recheck(scope: AdminScope, shipmentId: string): Promise<RecheckResultView> {
    if (isSupabaseMode()) {
      const actions = await import("@/lib/actions/shippingActions");
      return callAction(() => actions.recheckShipmentAction(shipmentId));
    }

    const store = await getBrowserStore();
    const shipment = await store.getShipment(shipmentId);
    if (!shipment) throw new ShippingError("INVALID_SHIPMENT", "Shipment not found.");
    if (!shipment.awbCode) {
      throw new ShippingError("NO_AWB", "No AWB has been assigned to this shipment yet.");
    }

    const { MockShippingService } = await import("@/lib/shipping/mockService");
    const { processShippingEvent } = await import("@/lib/shipping/sync");
    const track = await new MockShippingService().track(shipment.awbCode);
    const result = await processShippingEvent(
      { store, mover: createMockMover(scope) },
      {
        awb: shipment.awbCode,
        label: track.status,
        activity: track.activities[0]?.label ?? null,
        etd: track.etd,
        payload: { source: "recheck", tracking: track },
        source: "recheck",
      }
    );
    const refreshed = await store.getShipment(shipment.id);
    return {
      shipment: refreshed ?? shipment,
      appliedSteps: result.appliedSteps,
      needsAttention: result.needsAttention || result.mapped === "needs_attention",
    };
  },

  async listForOrder(scope: AdminScope, orderId: string): Promise<ShipmentRecord[]> {
    if (isSupabaseMode()) {
      const actions = await import("@/lib/actions/shippingActions");
      return callAction(() => actions.getOrderShipmentsAction(orderId));
    }
    await findMockOrder(scope, orderId); // scope check
    const store = await getBrowserStore();
    return store.listShipmentsForOrder(orderId);
  },

  async saveNote(
    scope: AdminScope,
    shipmentId: string,
    note: string
  ): Promise<{ shipment: ShipmentRecord }> {
    if (isSupabaseMode()) {
      const actions = await import("@/lib/actions/shippingActions");
      return callAction(() => actions.saveShipmentNoteAction(shipmentId, note));
    }
    if (scope.role !== "admin") {
      throw new ShippingError("FORBIDDEN", "Only admins can edit delivery notes.");
    }
    const store = await getBrowserStore();
    const shipment = await store.getShipment(shipmentId);
    if (!shipment) throw new ShippingError("INVALID_SHIPMENT", "Shipment not found.");
    const clean = note.trim().slice(0, 500);
    const updated = await store.updateShipment(shipment.id, {
      attentionNote: clean || null,
    });
    return { shipment: updated ?? shipment };
  },

  /** Customer-facing: never throws — unknown falls back to the generic ETA. */
  async checkDelivery(pincode: string): Promise<DeliveryEstimate> {
    try {
      const actions = await import("@/lib/actions/shippingActions");
      const result = await actions.checkDeliveryAvailabilityAction(pincode);
      return result.ok
        ? result.data
        : { available: null, estimatedDays: null };
    } catch {
      return { available: null, estimatedDays: null };
    }
  },

  /** Customer-facing tracking card data; null when nothing shipped yet. */
  async getCustomerTracking(
    orderId: string
  ): Promise<CustomerTrackingView | null> {
    if (isSupabaseMode()) {
      try {
        const actions = await import("@/lib/actions/shippingActions");
        const result = await actions.getCustomerTrackingAction(orderId);
        return result.ok ? result.data : null;
      } catch {
        return null;
      }
    }
    try {
      const store = await getBrowserStore();
      const row = (await store.listShipmentsForOrder(orderId))[0];
      if (!row) return null;
      return {
        courier: row.courierName,
        awb: row.awbCode,
        trackingUrl: row.trackingUrl,
        estimatedDelivery: row.estimatedDelivery,
        status: row.status,
        lastActivity: row.lastActivity,
        lastActivityAt: row.lastActivityAt,
      };
    } catch {
      return null;
    }
  },
};
