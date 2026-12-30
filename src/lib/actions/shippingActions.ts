"use server";

/**
 * Shipping server actions (Phase 8E).
 *
 * Every action that touches Shiprocket re-verifies the caller's role FROM
 * THE DATABASE before doing anything:
 *   * admin   → any order,
 *   * seller  → only orders containing that seller's own items
 *               (checked twice: scoped view + explicit `is_seller_of_order`),
 *   * customer→ always denied, even for their own order.
 *
 * Credentials never appear here (they live in server-only `config.ts`), and
 * the only thing ever returned to a customer-facing caller is the friendly
 * delivery estimate — courier names, rates and wallet messages are
 * admin/seller-only.
 *
 * Status transitions reuse `adminRepository.shipOrder` → the SAME
 * `update_order_status` SQL function + notifications as manual shipping.
 */

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { Order, OrderStatus } from "@/types";
import type { Database } from "@/types/database";
import type { ActionFailure, ActionResult } from "./commerceActions";
import {
  getServerAuthContext,
  type ServerAuthContext,
} from "@/lib/supabase/server";
// Activate the process-wide error reporter (server-only) for this entry.
import "@/lib/monitoring";
import { logServerError } from "@/lib/supabase/serverLogger";
import { adminRepository } from "@/lib/repositories/adminRepositories";
import { getShippingMode, getShiprocketConfig, type ShippingMode } from "@/lib/shipping/config";
import { getShippingService, selectCourier } from "@/lib/shipping/service";
import {
  firstAddressError,
  isValidPincode,
  normalizeAddress,
} from "@/lib/shipping/address";
import {
  estimateFor,
  SERVICEABILITY_TTL_MS,
  SlidingWindowLimiter,
  TtlCache,
  type DeliveryEstimate,
} from "@/lib/shipping/serviceability";
import {
  getShippingRuntime,
} from "@/lib/shipping/runtime";
import { processShippingEvent } from "@/lib/shipping/sync";
import { ShippingApiError } from "@/lib/shipping/shiprocketClient";
import { canManageShipments } from "@/lib/shipping/permissions";
import { packageProfile } from "@/lib/shipping/orderProfile";
import type { ShipmentRecord } from "@/lib/shipping/mockShipmentStore";

type OrderHeaderRow = Database["public"]["Views"]["admin_orders"]["Row"];
type OrderItemRow = Database["public"]["Views"]["admin_order_items"]["Row"];

function fail(code: string, message: string): ActionFailure {
  return { ok: false, code, message };
}

function serviceFailure(error: unknown, action: string): ActionFailure {
  if (error instanceof ShippingApiError) {
    return fail(error.code, error.message);
  }
  logServerError("shipping_action", {
    action,
    code: "SHIPPING_ACTION_FAILED",
    detail: error instanceof Error ? error.message : "unknown",
  });
  return fail("SHIPPING_FAILED", "Shipping request failed — try again.");
}

// ---------------------------------------------------------------------------
// Access control
// ---------------------------------------------------------------------------

interface ShippingAccess {
  context: ServerAuthContext;
  role: "admin" | "seller";
  sellerId: string | null;
  orderId: string;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Re-verifies role from the DB and loads the order through the caller's
 * scoped view (admins see all, sellers only their own orders). Customers
 * are rejected before any shipping code runs.
 */
async function requireShippingAccess(
  orderId: unknown
): Promise<{ ok: true; access: ShippingAccess } | ActionFailure> {
  if (typeof orderId !== "string" || !UUID_RE.test(orderId)) {
    return fail("INVALID_ORDER", "Order not found.");
  }

  const context = await getServerAuthContext();
  if (!context) return fail("AUTH_REQUIRED", "Please sign in again.");

  // Load through the role-scoped view first: a seller simply cannot read
  // an order that contains none of their items (RLS), and a customer's
  // read proves nothing about shipping rights.
  const view =
    context.role === "admin"
      ? "admin_orders"
      : context.role === "seller"
        ? "seller_orders"
        : "customer_orders";
  const { data: header } = await context.supabase
    .from(view)
    .select("*")
    .eq("id", orderId)
    .maybeSingle();

  let sellerOwnsOrder = true;
  if (context.role === "seller") {
    const { data: owns } = await context.supabase.rpc("is_seller_of_order", {
      target_order_id: orderId,
    });
    sellerOwnsOrder = Boolean(owns);
  }

  if (!canManageShipments(context.role, Boolean(header), sellerOwnsOrder)) {
    // Customers (and sellers poking at foreign orders) get the same answer.
    return fail(
      context.role === "customer" ? "FORBIDDEN" : "ORDER_NOT_FOUND",
      context.role === "customer"
        ? "Shipping actions are for admins and sellers."
        : "Order not found."
    );
  }

  return {
    ok: true,
    access: {
      context,
      role: context.role === "seller" ? "seller" : "admin",
      sellerId: context.seller?.id ?? null,
      orderId,
    },
  };
}

// ---------------------------------------------------------------------------
// Order data needed for booking
// ---------------------------------------------------------------------------

interface ShippingOrderData {
  orderNumber: string;
  status: OrderStatus;
  email: string;
  addressRaw: Record<string, unknown>;
  items: Array<{
    productId: string;
    title: string;
    units: number;
    unitPrice: number;
    sellerId: string;
    weightGrams: number;
    lengthCm: number;
    widthCm: number;
    heightCm: number;
  }>;
}

async function loadShippingOrder(
  access: ShippingAccess
): Promise<ShippingOrderData | null> {
  const { context, orderId, role } = access;
  const itemView =
    role === "admin" ? "admin_order_items" : "seller_order_items";

  const [{ data: header }, { data: items }] = await Promise.all([
    context.supabase
      .from(role === "admin" ? "admin_orders" : "seller_orders")
      .select("*")
      .eq("id", orderId)
      .maybeSingle(),
    context.supabase.from(itemView).select("*").eq("order_id", orderId),
  ]);
  if (!header) return null;

  const orderItems = (items ?? []) as OrderItemRow[];
  const productIds = [...new Set(orderItems.map((item) => item.product_id))];
  const { data: products } = productIds.length
    ? await context.supabase
        .from("products")
        .select("id, weight_grams, length_cm, width_cm, height_cm")
        .in("id", productIds)
    : { data: [] };

  const productMap = new Map(
    ((products ?? []) as Array<{
      id: string;
      weight_grams: number;
      length_cm: number;
      width_cm: number;
      height_cm: number;
    }>).map((product) => [product.id, product])
  );

  const headerRow = header as OrderHeaderRow;

  return {
    orderNumber: headerRow.order_number,
    status: headerRow.order_status as OrderStatus,
    email: headerRow.customer_email,
    addressRaw: (headerRow.shipping_address ?? {}) as Record<string, unknown>,
    items: orderItems.map((item) => {
      const product = productMap.get(item.product_id);
      return {
        productId: item.product_id,
        title: item.title,
        units: item.quantity,
        unitPrice: item.unit_price,
        sellerId: item.seller_id,
        weightGrams: product?.weight_grams ?? 300,
        lengthCm: product?.length_cm ?? 15,
        widthCm: product?.width_cm ?? 12,
        heightCm: product?.height_cm ?? 8,
      };
    }),
  };
}

/** Exact Shiprocket pickup nickname: seller override → store default. */
async function resolvePickup(
  access: ShippingAccess
): Promise<{ location: string; pincode: string }> {
  const config = getShiprocketConfig();
  let location = config?.pickupLocation ?? "Primary";
  let pincode = config?.pickupPincode ?? "110001";

  const { data: settings } = await access.context.supabase
    .from("store_settings")
    .select("pickup_location_name, pickup_pincode")
    .eq("id", 1)
    .maybeSingle();
  if (settings?.pickup_location_name) location = settings.pickup_location_name;
  if (settings?.pickup_pincode) pincode = settings.pickup_pincode;

  if (access.role === "seller" && access.sellerId) {
    const { data: seller } = await access.context.supabase
      .from("sellers")
      .select("pickup_location_name")
      .eq("id", access.sellerId)
      .maybeSingle();
    if (seller?.pickup_location_name) location = seller.pickup_location_name;
  }

  return { location, pincode };
}

function requireLiveMode(): ActionFailure | null {
  const mode = getShippingMode();
  if (mode === "disabled") {
    return fail(
      "SHIPPING_NOT_CONFIGURED",
      "Shiprocket is not configured on this server."
    );
  }
  return null;
}

// ---------------------------------------------------------------------------
// Availability (no secrets — safe for the client to ask)
// ---------------------------------------------------------------------------

export interface ShippingSetup {
  mode: ShippingMode;
}

export async function getShippingSetupAction(): Promise<ShippingSetup> {
  return { mode: getShippingMode() };
}

// ---------------------------------------------------------------------------
// 1. Check couriers (serviceability + rates)
// ---------------------------------------------------------------------------

export interface CourierOfferView {
  courierId: number;
  courierName: string;
  rate: number;
  estimatedDays: number | null;
  etd: string | null;
}

export async function checkCouriersAction(
  orderId: string
): Promise<ActionResult<{ couriers: CourierOfferView[]; weightGrams: number }>> {
  const accessResult = await requireShippingAccess(orderId);
  if (!accessResult.ok) return accessResult;
  const notConfigured = requireLiveMode();
  if (notConfigured) return notConfigured;

  const access = accessResult.access;
  const order = await loadShippingOrder(access);
  if (!order) return fail("ORDER_NOT_FOUND", "Order not found.");

  const address = normalizeAddress(order.addressRaw);
  if (!address.ok) {
    return fail(
      "INVALID_ADDRESS",
      firstAddressError(address.errors) ?? "The delivery address is incomplete."
    );
  }

  const profile = packageProfile(order.items);
  const pickup = await resolvePickup(access);

  try {
    const result = await getShippingService().checkServiceability({
      pickupPincode: pickup.pincode,
      deliveryPincode: address.address.pincode,
      weightGrams: profile.weightGrams,
      cod: false,
    });
    return {
      ok: true,
      data: {
        weightGrams: profile.weightGrams,
        couriers: result.couriers.map((courier) => ({
          courierId: courier.courierId,
          courierName: courier.courierName,
          rate: courier.rate,
          estimatedDays: courier.estimatedDays,
          etd: courier.etd,
        })),
      },
    };
  } catch (error) {
    return serviceFailure(error, "check_couriers");
  }
}

// ---------------------------------------------------------------------------
// 2. Create shipment (adhoc order + AWB) → order becomes `shipped`
// ---------------------------------------------------------------------------

export async function createShipmentAction(
  orderId: string,
  courierId?: number
): Promise<ActionResult<{ shipment: ShipmentRecord; order: Order }>> {
  const accessResult = await requireShippingAccess(orderId);
  if (!accessResult.ok) return accessResult;
  const notConfigured = requireLiveMode();
  if (notConfigured) return notConfigured;

  const access = accessResult.access;
  const order = await loadShippingOrder(access);
  if (!order) return fail("ORDER_NOT_FOUND", "Order not found.");

  if (order.status !== "confirmed" && order.status !== "packed") {
    return fail(
      "ORDER_NOT_SHIPPABLE",
      "Shipments can be created for confirmed or packed orders."
    );
  }
  if (order.items.length === 0) {
    return fail("ORDER_EMPTY", "This order has no items to ship.");
  }

  const normalized = normalizeAddress(order.addressRaw);
  if (!normalized.ok) {
    return fail(
      "INVALID_ADDRESS",
      firstAddressError(normalized.errors) ?? "The delivery address is incomplete."
    );
  }

  const profile = packageProfile(order.items);
  const pickup = await resolvePickup(access);
  const service = getShippingService();
  const runtime = getShippingRuntime();
  if (!runtime) {
    return fail(
      "SHIPPING_NOT_CONFIGURED",
      "The server key (SUPABASE_SERVICE_ROLE_KEY) is not set."
    );
  }

  // Declared value comes from the order's own items — never from the client.
  const shipmentInput = {
    orderNumber: order.orderNumber,
    email: order.email,
    address: normalized.address,
    items: order.items.map((item) => ({
      name: item.title.slice(0, 60),
      sku: item.productId.slice(0, 24),
      units: item.units,
      unitPrice: item.unitPrice,
    })),
    pickupLocation: pickup.location,
    ...profile,
  };

  try {
    // 1. Book the adhoc order (panel entry only — no wallet spend yet).
    const created = await service.createShipment(shipmentInput);

    // 2. Resolve the courier: explicit choice, or the configured priority.
    const serviceability = await service.checkServiceability({
      pickupPincode: pickup.pincode,
      deliveryPincode: normalized.address.pincode,
      weightGrams: profile.weightGrams,
      cod: false,
    });
    const chosen =
      serviceability.couriers.find((entry) => entry.courierId === courierId) ??
      selectCourier(
        serviceability.couriers,
        getShiprocketConfig()?.courierPriority ?? "recommended"
      );
    if (!chosen) {
      return fail(
        "NO_COURIER",
        "No courier is serviceable for this address right now."
      );
    }

    // 3. Persist the booking (before AWB, so a failure still leaves a trail).
    const record = await runtime.store.insertShipment({
      orderId: access.orderId,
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
      estimatedDelivery: etdToIso(chosen.etd, chosen.estimatedDays),
      ...profile,
    });

    // 4. Assign the AWB (this is what spends the wallet balance).
    const assigned = await service.assignCourier(created.shipmentId, chosen.courierId);
    const shipment = await runtime.store.updateShipment(record.id, {
      awbCode: assigned.awbCode,
      courierName: assigned.courierName,
      courierId: assigned.courierId,
      trackingUrl: assigned.trackingUrl,
      courierCharge: assigned.charge ?? chosen.rate,
      status: "AWB ASSIGNED",
    });
    if (!shipment) return fail("SHIPPING_FAILED", "Could not save the shipment.");

    // 5. Same transition path as manual shipping (pack first if needed).
    let updatedOrder: Order;
    try {
      if (order.status === "confirmed") {
        await adminRepository.updateOrderStatus(
          access.role,
          access.sellerId ?? undefined,
          access.orderId,
          "packed"
        );
      }
      updatedOrder = await adminRepository.shipOrder(
        access.role,
        access.sellerId ?? undefined,
        access.orderId,
        assigned.courierName,
        assigned.awbCode,
        assigned.trackingUrl
      );
    } catch (error) {
      // Booking exists but the status engine refused (e.g. concurrent
      // change): surface it — the admin can re-check or cancel the booking.
      logServerError("shipping_action", {
        action: "create_shipment_transition",
        code: "ORDER_TRANSITION_FAILED",
        orderId: access.orderId,
        detail: error instanceof Error ? error.message : "unknown",
      });
      return fail(
        "ORDER_TRANSITION_FAILED",
        "Shipment booked, but the order status could not be updated."
      );
    }

    revalidatePath(`/admin/orders/${access.orderId}`);
    revalidatePath("/admin/orders");
    return { ok: true, data: { shipment, order: updatedOrder } };
  } catch (error) {
    return serviceFailure(error, "create_shipment");
  }
}

function etdToIso(etd: string | null, days: number | null): string | null {
  if (etd) {
    const parsed = Date.parse(etd);
    if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
  }
  if (typeof days === "number" && days > 0) {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date.toISOString();
  }
  return null;
}

// ---------------------------------------------------------------------------
// 3. Shipment documents / pickup / cancel
// ---------------------------------------------------------------------------

async function loadShipmentForAccess(
  shipmentId: unknown
): Promise<
  | { ok: true; access: ShippingAccess; shipment: ShipmentRecord }
  | ActionFailure
> {
  if (typeof shipmentId !== "string" || shipmentId.length === 0) {
    return fail("INVALID_SHIPMENT", "Shipment not found.");
  }
  const runtime = getShippingRuntime();
  if (!runtime) {
    return fail(
      "SHIPPING_NOT_CONFIGURED",
      "The server key (SUPABASE_SERVICE_ROLE_KEY) is not set."
    );
  }
  const shipment = await runtime.store.getShipment(shipmentId);
  if (!shipment) return fail("INVALID_SHIPMENT", "Shipment not found.");

  const accessResult = await requireShippingAccess(shipment.orderId);
  if (!accessResult.ok) return accessResult;
  return { ok: true, access: accessResult.access, shipment };
}

async function refreshShipment(
  runtime: NonNullable<ReturnType<typeof getShippingRuntime>>,
  shipmentId: string
): Promise<ShipmentRecord | null> {
  return runtime.store.getShipment(shipmentId);
}

export async function getShipmentDocumentAction(
  shipmentId: string,
  kind: "label" | "manifest"
): Promise<ActionResult<{ url: string }>> {
  const loaded = await loadShipmentForAccess(shipmentId);
  if (!loaded.ok) return loaded;
  const notConfigured = requireLiveMode();
  if (notConfigured) return notConfigured;

  const { shipment } = loaded;
  if (!shipment.shiprocketShipmentId) {
    return fail("NO_SHIPMENT_ID", "This booking has no Shiprocket shipment id.");
  }
  if (kind === "label" && !shipment.awbCode) {
    return fail("NO_AWB", "Assign an AWB before generating a label.");
  }

  const runtime = getShippingRuntime();
  if (!runtime) {
    return fail("SHIPPING_NOT_CONFIGURED", "Shipping is not configured.");
  }

  try {
    const service = getShippingService();
    const document =
      kind === "label"
        ? await service.getLabel(shipment.shiprocketShipmentId)
        : await service.getManifest(shipment.shiprocketShipmentId);

    const patch =
      kind === "label" ? { labelUrl: document.url } : { manifestUrl: document.url };
    await runtime.store.updateShipment(shipment.id, patch);
    revalidatePath(`/admin/orders/${shipment.orderId}`);
    return { ok: true, data: { url: document.url } };
  } catch (error) {
    return serviceFailure(error, `generate_${kind}`);
  }
}

export async function schedulePickupAction(
  shipmentId: string
): Promise<ActionResult<{ shipment: ShipmentRecord }>> {
  const loaded = await loadShipmentForAccess(shipmentId);
  if (!loaded.ok) return loaded;
  const notConfigured = requireLiveMode();
  if (notConfigured) return notConfigured;

  const { shipment } = loaded;
  if (!shipment.shiprocketShipmentId) {
    return fail("NO_SHIPMENT_ID", "This booking has no Shiprocket shipment id.");
  }
  const runtime = getShippingRuntime();
  if (!runtime) return fail("SHIPPING_NOT_CONFIGURED", "Shipping is not configured.");

  try {
    const result = await getShippingService().generatePickup(
      shipment.shiprocketShipmentId
    );
    const updated = await runtime.store.updateShipment(shipment.id, {
      pickupScheduledAt: shipment.pickupScheduledAt ?? new Date().toISOString(),
      status: result.scheduled ? "PICKUP SCHEDULED" : shipment.status,
    });
    revalidatePath(`/admin/orders/${shipment.orderId}`);
    return { ok: true, data: { shipment: updated ?? shipment } };
  } catch (error) {
    return serviceFailure(error, "generate_pickup");
  }
}

export async function cancelShipmentAction(
  shipmentId: string
): Promise<ActionResult<{ shipment: ShipmentRecord }>> {
  const loaded = await loadShipmentForAccess(shipmentId);
  if (!loaded.ok) return loaded;
  const notConfigured = requireLiveMode();
  if (notConfigured) return notConfigured;

  const { shipment } = loaded;
  const runtime = getShippingRuntime();
  if (!runtime) return fail("SHIPPING_NOT_CONFIGURED", "Shipping is not configured.");

  try {
    const result = await getShippingService().cancelShipment({
      shiprocketOrderId: shipment.shiprocketOrderId ?? undefined,
      awb: shipment.awbCode ?? undefined,
    });
    if (!result.cancelled) {
      return fail(
        "CANCEL_FAILED",
        "Shiprocket could not cancel this shipment — contact the courier if it already shipped."
      );
    }
    // Deliberately does NOT touch the order: no auto-cancel, no refunds.
    const updated = await runtime.store.updateShipment(shipment.id, {
      mappedStatus: "cancelled",
      status: "CANCELLED BY SELLER",
      lastActivity: "Shipment cancelled from Craftly",
      lastActivityAt: new Date().toISOString(),
    });
    revalidatePath(`/admin/orders/${shipment.orderId}`);
    return { ok: true, data: { shipment: updated ?? shipment } };
  } catch (error) {
    return serviceFailure(error, "cancel_shipment");
  }
}

// ---------------------------------------------------------------------------
// 4. Re-check status (pulls the latest tracking through the sync engine)
// ---------------------------------------------------------------------------

export async function recheckShipmentAction(
  shipmentId: string
): Promise<
  ActionResult<{
    shipment: ShipmentRecord;
    appliedSteps: OrderStatus[];
    needsAttention: boolean;
  }>
> {
  const loaded = await loadShipmentForAccess(shipmentId);
  if (!loaded.ok) return loaded;
  const notConfigured = requireLiveMode();
  if (notConfigured) return notConfigured;

  const { shipment } = loaded;
  if (!shipment.awbCode) {
    return fail("NO_AWB", "No AWB has been assigned to this shipment yet.");
  }
  const runtime = getShippingRuntime();
  if (!runtime) return fail("SHIPPING_NOT_CONFIGURED", "Shipping is not configured.");

  try {
    const track = await getShippingService().track(shipment.awbCode);
    const result = await processShippingEvent(runtime, {
      awb: shipment.awbCode,
      label: track.status,
      activity: track.activities[0]?.label ?? null,
      etd: track.etd,
      payload: { source: "recheck", tracking: track },
      source: "recheck",
    });

    const refreshed = await refreshShipment(runtime, shipment.id);
    revalidatePath(`/admin/orders/${shipment.orderId}`);
    return {
      ok: true,
      data: {
        shipment: refreshed ?? shipment,
        appliedSteps: result.appliedSteps,
        needsAttention: result.needsAttention || result.mapped === "needs_attention",
      },
    };
  } catch (error) {
    return serviceFailure(error, "recheck_shipment");
  }
}

// ---------------------------------------------------------------------------
// 5. Read + note (UI hydration, RTO alert note)
// ---------------------------------------------------------------------------

export async function getOrderShipmentsAction(
  orderId: string
): Promise<ActionResult<ShipmentRecord[]>> {
  const accessResult = await requireShippingAccess(orderId);
  if (!accessResult.ok) return accessResult;
  const runtime = getShippingRuntime();
  if (!runtime) return fail("SHIPPING_NOT_CONFIGURED", "Shipping is not configured.");

  const shipments = await runtime.store.listShipmentsForOrder(orderId);
  return { ok: true, data: shipments };
}

export async function saveShipmentNoteAction(
  shipmentId: string,
  note: string
): Promise<ActionResult<{ shipment: ShipmentRecord }>> {
  const loaded = await loadShipmentForAccess(shipmentId);
  if (!loaded.ok) return loaded;
  if (loaded.access.role !== "admin") {
    return fail("FORBIDDEN", "Only admins can edit delivery notes.");
  }
  const runtime = getShippingRuntime();
  if (!runtime) return fail("SHIPPING_NOT_CONFIGURED", "Shipping is not configured.");

  const clean = note.trim().slice(0, 500);
  const updated = await runtime.store.updateShipment(loaded.shipment.id, {
    attentionNote: clean || null,
  });
  return { ok: true, data: { shipment: updated ?? loaded.shipment } };
}

// ---------------------------------------------------------------------------
// 6. Customer-facing pincode check (public, cached, rate-limited)
// ---------------------------------------------------------------------------

const estimateCache = new TtlCache<DeliveryEstimate>(SERVICEABILITY_TTL_MS);
const pincodeLimiter = new SlidingWindowLimiter(12, 10 * 60 * 1000); // 12 / 10 min

/**
 * `available: null` means "unknown — use the generic estimate": Shiprocket
 * is not configured or errored, and the storefront must keep working.
 */
export async function checkDeliveryAvailabilityAction(
  pincode: unknown
): Promise<ActionResult<DeliveryEstimate>> {
  const clean = typeof pincode === "string" ? pincode.trim() : "";
  if (!isValidPincode(clean)) {
    return fail("INVALID_PINCODE", "Enter a valid 6-digit Indian PIN code.");
  }

  const caller =
    headers().get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers().get("x-real-ip") ||
    "anonymous";
  if (!pincodeLimiter.allow(caller)) {
    return fail("RATE_LIMITED", "Too many checks — try again in a few minutes.");
  }

  const cached = estimateCache.get(clean);
  if (cached) return { ok: true, data: cached };

  const mode = getShippingMode();
  if (mode === "disabled") {
    // Graceful: storefront falls back to its generic estimate.
    return { ok: true, data: { available: null, estimatedDays: null } };
  }

  try {
    const config = getShiprocketConfig();
    const result = await getShippingService().checkServiceability({
      pickupPincode: config?.pickupPincode ?? "110001",
      deliveryPincode: clean,
      weightGrams: 500,
      cod: false,
    });
    const estimate = estimateFor(result.available, result.couriers);
    estimateCache.set(clean, estimate);
    return { ok: true, data: estimate };
  } catch (error) {
    if (error instanceof ShippingApiError && error.code === "PINCODE_NOT_SERVICEABLE") {
      const estimate: DeliveryEstimate = { available: false, estimatedDays: null };
      estimateCache.set(clean, estimate);
      return { ok: true, data: estimate };
    }
    // Any other failure: unknown → generic estimate (never break the page).
    logServerError("shipping_action", {
      action: "check_delivery_availability",
      code: "SERVICEABILITY_FAILED",
      detail: error instanceof Error ? error.message : "unknown",
    });
    return { ok: true, data: { available: null, estimatedDays: null } };
  }
}

// ---------------------------------------------------------------------------
// 7. Customer tracking card (read-only, friendly fields only)
// ---------------------------------------------------------------------------

export interface CustomerTrackingView {
  courier: string | null;
  awb: string | null;
  trackingUrl: string | null;
  estimatedDelivery: string | null;
  /** Raw provider wording (e.g. "IN TRANSIT") — shown as the latest scan. */
  status: string;
  lastActivity: string | null;
  lastActivityAt: string | null;
}

/**
 * Tracking details for the CALLER'S OWN order, shown on the customer
 * tracking card. Ownership is proven by RLS (`customer_orders` only
 * exposes the caller's orders, and the `shipments` select policy checks
 * `is_order_owner`) — this action only READS; customers can never trigger
 * shipping calls (that is enforced in `requireShippingAccess`).
 */
export async function getCustomerTrackingAction(
  orderId: unknown
): Promise<ActionResult<CustomerTrackingView | null>> {
  if (typeof orderId !== "string" || !UUID_RE.test(orderId)) {
    return fail("INVALID_ORDER", "Order not found.");
  }
  const context = await getServerAuthContext();
  if (!context) return fail("AUTH_REQUIRED", "Please sign in again.");

  const { data: orderRow } = await context.supabase
    .from("customer_orders")
    .select("id")
    .eq("id", orderId)
    .maybeSingle();
  if (!orderRow) return fail("ORDER_NOT_FOUND", "Order not found.");

  const { data: shipments, error } = await context.supabase
    .from("shipments")
    .select(
      "awb_code, courier_name, tracking_url, estimated_delivery, status, last_activity, last_activity_at"
    )
    .eq("order_id", orderId)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) {
    logServerError("shipping_action", {
      action: "get_customer_tracking",
      code: "SHIPMENTS_READ_FAILED",
      detail: error.message,
    });
    return { ok: true, data: null }; // Never break the order page.
  }

  const row = shipments?.[0];
  if (!row) return { ok: true, data: null };

  return {
    ok: true,
    data: {
      courier: row.courier_name,
      awb: row.awb_code,
      trackingUrl: row.tracking_url,
      estimatedDelivery: row.estimated_delivery,
      status: row.status,
      lastActivity: row.last_activity,
      lastActivityAt: row.last_activity_at,
    },
  };
}
