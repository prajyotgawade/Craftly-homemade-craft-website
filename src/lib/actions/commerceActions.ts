"use server";

import { revalidatePath } from "next/cache";
import type { Order, OrderStatus, PaymentMethod } from "@/types";
import type { PayoutRecord } from "@/types/admin";
import type { Database, Json } from "@/types/database";
import type {
  CreateOrderInput,
  UpdateOrderStatusMeta,
} from "@/lib/repositories/orderRepository";
import {
  getServerAuthContext,
  type ServerAuthContext,
} from "@/lib/supabase/server";
import {
  databaseErrorCode,
  mapOrderRow,
  mapPayoutRow,
  orderEngineMessage,
} from "@/lib/supabase/commerceMappers";
// Activate the process-wide error reporter (server-only) for this entry.
import "@/lib/monitoring";
import { logServerError } from "@/lib/supabase/serverLogger";
import { paymentsConfig } from "@/config/payments";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { isSupabaseMode } from "@/lib/config/dataMode";
import { validateUtr } from "@/lib/orderMath";

type OrderHeaderRow = Database["public"]["Views"]["admin_orders"]["Row"];
type OrderItemRow = Database["public"]["Views"]["admin_order_items"]["Row"];
type HistoryRow = Database["public"]["Views"]["admin_order_history"]["Row"];

export interface ActionFailure {
  ok: false;
  code: string;
  message: string;
  details?: string[];
}

export type ActionResult<T> = { ok: true; data: T } | ActionFailure;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(code: string, message: string, details?: string[]): ActionFailure {
  return { ok: false, code, message, details };
}

function engineFailure(
  error: { message?: string } | null,
  meta: { action: string; role?: string; orderId?: string; sellerId?: string }
): ActionFailure {
  const code = databaseErrorCode(error) || "UNKNOWN";
  logServerError("server_action_failure", {
    action: meta.action,
    code,
    role: meta.role,
    orderId: meta.orderId,
    sellerId: meta.sellerId,
    detail: error?.message,
  });
  return fail(code, orderEngineMessage(error));
}

async function requireContext(): Promise<
  { ok: true; context: ServerAuthContext } | ActionFailure
> {
  const context = await getServerAuthContext();
  if (!context) {
    return fail("AUTH_REQUIRED", "Please sign in again.");
  }
  return { ok: true, context };
}

async function loadOrder(
  context: ServerAuthContext,
  orderId: string
): Promise<Order | null> {
  const supabase = context.supabase;

  if (context.role === "admin") {
    const { data: header } = await supabase
      .from("admin_orders")
      .select("*")
      .eq("id", orderId)
      .maybeSingle();
    if (!header) return null;
    const [{ data: items }, { data: history }] = await Promise.all([
      supabase.from("admin_order_items").select("*").eq("order_id", orderId),
      supabase
        .from("admin_order_history")
        .select("*")
        .eq("order_id", orderId)
        .order("created_at", { ascending: true }),
    ]);
    return mapOrderRow(
      header as OrderHeaderRow,
      (items || []) as OrderItemRow[],
      (history || []) as HistoryRow[]
    );
  }

  if (context.role === "seller" && context.seller) {
    const { data: header } = await supabase
      .from("seller_orders")
      .select("*")
      .eq("id", orderId)
      .maybeSingle();
    if (!header) return null;
    const [{ data: items }, { data: history }] = await Promise.all([
      supabase.from("seller_order_items").select("*").eq("order_id", orderId),
      supabase
        .from("seller_order_history")
        .select("*")
        .eq("order_id", orderId)
        .order("created_at", { ascending: true }),
    ]);
    return mapOrderRow(header, items || [], history || []);
  }

  const { data: header } = await supabase
    .from("customer_orders")
    .select("*")
    .eq("id", orderId)
    .maybeSingle();
  if (!header) return null;
  const [{ data: items }, { data: history }] = await Promise.all([
    supabase.from("customer_order_items").select("*").eq("order_id", orderId),
    supabase
      .from("customer_order_history")
      .select("*")
      .eq("order_id", orderId)
      .order("created_at", { ascending: true }),
  ]);
  return mapOrderRow(header, items || [], history || []);
}

function revalidateOrderSurfaces(): void {
  revalidatePath("/account/orders");
  revalidatePath("/admin/orders");
  revalidatePath("/admin");
  revalidatePath("/admin/earnings");
}

function assertEnabledPaymentMethod(method: PaymentMethod): string | null {
  if (method === "cod" && !paymentsConfig.cod.enabled) {
    return "Cash on Delivery is currently disabled.";
  }
  if (method === "razorpay" && !paymentsConfig.enabled.razorpay) {
    return "Razorpay is currently unavailable.";
  }
  if (method === "cashfree" && !paymentsConfig.enabled.cashfree) {
    return "Cashfree is currently unavailable.";
  }
  if (method === "manual_upi" && !paymentsConfig.enabled.manualUpi) {
    return "Manual UPI is currently unavailable.";
  }
  return null;
}

function sanitizeCheckoutItems(
  items: CreateOrderInput["items"]
): { ok: true; items: Json[] } | ActionFailure {
  if (!Array.isArray(items) || items.length === 0) {
    return fail("EMPTY_CART", "Your cart is empty.");
  }
  if (items.length > 20) {
    return fail(
      "TOO_MANY_ITEMS",
      "Please split this order into smaller carts."
    );
  }

  const seen = new Set<string>();
  const clean: Json[] = [];
  for (const item of items) {
    if (!item || typeof item.productId !== "string" || !UUID_RE.test(item.productId)) {
      return fail(
        "PRODUCT_NOT_FOUND",
        "One of the items in your bag is no longer available."
      );
    }
    if (seen.has(item.productId)) {
      return fail("DUPLICATE_PRODUCT", "Each product may appear only once per order.");
    }
    seen.add(item.productId);

    const quantity = Math.floor(Number(item.quantity));
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > 10) {
      return fail("INVALID_QUANTITY", "Quantities must be between 1 and 10.");
    }

    const expected =
      item.expectedUnitPrice === undefined
        ? null
        : Math.round(Number(item.expectedUnitPrice));
    if (expected !== null && (!Number.isFinite(expected) || expected < 0)) {
      return fail("INVALID_ITEM", "One of the cart items is invalid.");
    }

    clean.push({
      product_id: item.productId,
      quantity,
      expected_unit_price: expected,
    } as Json);
  }
  return { ok: true, items: clean };
}

export async function createOrderAction(
  input: CreateOrderInput
): Promise<ActionResult<Order>> {
  const auth = await requireContext();
  if (!auth.ok) return auth;
  const { context } = auth;

  // Order creation is a money-touching endpoint: basic per-user throttle.
  const throttle = await enforceRateLimit({
    scope: "order_create",
    limit: 8,
    windowSec: 600,
    userId: context.authUser.id,
  });
  if (!throttle.ok) return throttle;

  if (!input || typeof input !== "object") {
    return fail("EMPTY_CART", "Your cart is empty.");
  }

  const methodError = assertEnabledPaymentMethod(input.paymentMethod);
  if (methodError) {
    return fail("INVALID_PAYMENT_METHOD", methodError);
  }

  if (!input.shippingAddress?.id || !UUID_RE.test(input.shippingAddress.id)) {
    return fail("ADDRESS_NOT_FOUND", "Select a saved delivery address.");
  }

  const idempotencyKey = String(input.idempotencyKey || "").trim();
  if (idempotencyKey.length < 8 || idempotencyKey.length > 128) {
    return fail(
      "INVALID_IDEMPOTENCY_KEY",
      "A valid checkout session is required. Please refresh and try again."
    );
  }

  const itemResult = sanitizeCheckoutItems(input.items);
  if (!itemResult.ok) return itemResult;

  const { data, error } = await context.supabase.rpc("create_order", {
    p_items: itemResult.items,
    p_address_id: input.shippingAddress.id,
    p_payment_method: input.paymentMethod,
    p_idempotency_key: idempotencyKey,
  });

  if (error || !data) {
    return engineFailure(error, { action: "create_order", role: context.role });
  }

  const order = await loadOrder(context, data.id);
  if (!order) {
    return fail("ORDER_NOT_FOUND", "The order was created but could not be loaded.");
  }

  revalidateOrderSurfaces();
  return { ok: true, data: order };
}

export async function updateOrderStatusAction(
  orderId: string,
  newStatus: OrderStatus,
  meta: UpdateOrderStatusMeta = {}
): Promise<ActionResult<Order>> {
  const auth = await requireContext();
  if (!auth.ok) return auth;
  const { context } = auth;

  if (!UUID_RE.test(orderId)) {
    return fail("ORDER_NOT_FOUND", "Order not found.");
  }

  const { data, error } = await context.supabase.rpc("update_order_status", {
    p_order_id: orderId,
    p_new_status: newStatus,
    p_reason: meta.reason ?? null,
    p_note: meta.note ?? null,
    p_courier: meta.tracking?.courier ?? null,
    p_tracking_id: meta.tracking?.trackingId ?? null,
    p_tracking_url: meta.tracking?.trackingUrl ?? null,
    p_payment_reference: meta.paymentReference ?? null,
  });

  if (error || !data) {
    return engineFailure(error, {
      action: "update_order_status",
      role: context.role,
      orderId,
    });
  }

  const order = await loadOrder(context, data.id);
  if (!order) {
    return fail("ORDER_NOT_FOUND", "The order could not be loaded after the update.");
  }

  revalidateOrderSurfaces();
  return { ok: true, data: order };
}

export async function submitPaymentReferenceAction(
  orderId: string,
  utr: string
): Promise<ActionResult<Order>> {
  const auth = await requireContext();
  if (!auth.ok) return auth;
  const { context } = auth;

  const throttle = await enforceRateLimit({
    scope: "payment",
    limit: 20,
    windowSec: 600,
    userId: context.authUser.id,
  });
  if (!throttle.ok) return throttle;

  // Server-side UTR shape check (12 digits) before it reaches the ledger.
  const utrCheck = validateUtr(utr);
  if (!utrCheck.isValid || !utrCheck.cleanUtr) {
    return fail("INVALID_UTR", utrCheck.error || "Enter a valid 12-digit UTR.");
  }
  utr = utrCheck.cleanUtr;

  if (!UUID_RE.test(orderId)) {
    return fail("ORDER_NOT_FOUND", "Order not found.");
  }

  const { data, error } = await context.supabase.rpc("submit_payment_reference", {
    p_order_id: orderId,
    p_utr: utr,
  });
  if (error || !data) {
    return engineFailure(error, {
      action: "submit_payment_reference",
      role: context.role,
      orderId,
    });
  }

  const order = await loadOrder(context, data.id);
  if (!order) return fail("ORDER_NOT_FOUND", "The order could not be loaded.");

  revalidateOrderSurfaces();
  return { ok: true, data: order };
}

export async function confirmSimulatedGatewayPaymentAction(
  orderId: string,
  provider: "razorpay" | "cashfree"
): Promise<ActionResult<Order>> {
  const auth = await requireContext();
  if (!auth.ok) return auth;
  const { context } = auth;

  // Phase 8F: the simulated "mark as paid" bridge is demo-only. In Supabase
  // mode real payments are confirmed by server-verified webhooks, and the
  // matching SQL grant was revoked from authenticated users (migration 008),
  // so a forged server-action call can never reach the ledger.
  if (isSupabaseMode()) {
    return fail(
      "SIMULATION_DISABLED",
      "Simulated payments are unavailable. Payment is confirmed by the gateway."
    );
  }

  if (!UUID_RE.test(orderId)) {
    return fail("ORDER_NOT_FOUND", "Order not found.");
  }

  const { data, error } = await context.supabase.rpc(
    "confirm_simulated_gateway_payment",
    { p_order_id: orderId, p_provider: provider }
  );
  if (error || !data) {
    return engineFailure(error, {
      action: "confirm_simulated_gateway_payment",
      role: context.role,
      orderId,
    });
  }

  const order = await loadOrder(context, data.id);
  if (!order) return fail("ORDER_NOT_FOUND", "The order could not be loaded.");

  revalidateOrderSurfaces();
  return { ok: true, data: order };
}

export async function recordSimulatedGatewayFailureAction(
  orderId: string,
  provider: "razorpay" | "cashfree",
  cancelled: boolean
): Promise<ActionResult<Order>> {
  const auth = await requireContext();
  if (!auth.ok) return auth;
  const { context } = auth;

  // Demo-only bridge — see confirmSimulatedGatewayPaymentAction.
  if (isSupabaseMode()) {
    return fail(
      "SIMULATION_DISABLED",
      "Simulated payments are unavailable. Payment is confirmed by the gateway."
    );
  }

  if (!UUID_RE.test(orderId)) {
    return fail("ORDER_NOT_FOUND", "Order not found.");
  }

  const { data, error } = await context.supabase.rpc(
    "record_simulated_gateway_failure",
    { p_order_id: orderId, p_provider: provider, p_cancelled: cancelled }
  );
  if (error || !data) {
    return engineFailure(error, {
      action: "record_simulated_gateway_failure",
      role: context.role,
      orderId,
    });
  }

  const order = await loadOrder(context, data.id);
  if (!order) return fail("ORDER_NOT_FOUND", "The order could not be loaded.");

  return { ok: true, data: order };
}

export async function setPendingPaymentMethodAction(
  orderId: string,
  paymentMethod: PaymentMethod
): Promise<ActionResult<Order>> {
  const auth = await requireContext();
  if (!auth.ok) return auth;
  const { context } = auth;

  if (!UUID_RE.test(orderId)) {
    return fail("ORDER_NOT_FOUND", "Order not found.");
  }

  const { data, error } = await context.supabase.rpc(
    "set_pending_order_payment_method",
    { p_order_id: orderId, p_payment_method: paymentMethod }
  );
  if (error || !data) {
    return engineFailure(error, {
      action: "set_pending_order_payment_method",
      role: context.role,
      orderId,
    });
  }

  const order = await loadOrder(context, data.id);
  if (!order) return fail("ORDER_NOT_FOUND", "The order could not be loaded.");

  return { ok: true, data: order };
}

export async function refundOrderAction(
  orderId: string,
  reason: string
): Promise<ActionResult<Order>> {
  const auth = await requireContext();
  if (!auth.ok) return auth;
  const { context } = auth;

  if (context.role !== "admin") {
    return fail("FORBIDDEN", "You do not have permission to do that.");
  }
  if (!UUID_RE.test(orderId)) {
    return fail("ORDER_NOT_FOUND", "Order not found.");
  }

  // Refund reasons are free text shown in admin history: bound the length and
  // strip control characters before it reaches the database.
  const cleanReason = (reason ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (!cleanReason) {
    return fail("INVALID_REASON", "A refund reason is required.");
  }
  if (cleanReason.length > 500) {
    return fail("INVALID_REASON", "Refund reason must be 500 characters or fewer.");
  }

  const { data, error } = await context.supabase.rpc("refund_order", {
    p_order_id: orderId,
    p_reason: cleanReason,
  });
  if (error || !data) {
    return engineFailure(error, {
      action: "refund_order",
      role: context.role,
      orderId,
    });
  }

  const order = await loadOrder(context, data.id);
  if (!order) return fail("ORDER_NOT_FOUND", "The order could not be loaded.");

  revalidateOrderSurfaces();
  return { ok: true, data: order };
}

export async function markPayoutAction(
  sellerId: string,
  orderIds: string[],
  reference: string,
  paidAt: string
): Promise<ActionResult<PayoutRecord>> {
  const auth = await requireContext();
  if (!auth.ok) return auth;
  const { context } = auth;

  if (context.role !== "admin") {
    return fail("FORBIDDEN", "You do not have permission to do that.");
  }
  if (!UUID_RE.test(sellerId)) {
    return fail("SELLER_NOT_FOUND", "Select a seller.");
  }
  if (!Array.isArray(orderIds) || orderIds.some((id) => !UUID_RE.test(id))) {
    return fail("NO_ORDERS_SELECTED", "No eligible orders selected.");
  }

  const { data, error } = await context.supabase.rpc("mark_payout", {
    p_seller_id: sellerId,
    p_order_ids: orderIds,
    p_reference: reference,
    p_paid_at: paidAt,
  });
  if (error || !data) {
    return engineFailure(error, {
      action: "mark_payout",
      role: context.role,
      sellerId,
    });
  }

  const { data: seller } = await context.supabase
    .from("sellers")
    .select("display_name")
    .eq("id", sellerId)
    .maybeSingle();

  revalidateOrderSurfaces();
  return {
    ok: true,
    data: mapPayoutRow(data, seller?.display_name || "Seller"),
  };
}

export async function syncCartAction(
  items: Array<{ product_id: string; quantity: number }>
): Promise<ActionResult<number>> {
  const auth = await requireContext();
  if (!auth.ok) return auth;
  const { context } = auth;

  const clean = (Array.isArray(items) ? items : [])
    .filter(
      (item) =>
        item &&
        typeof item.product_id === "string" &&
        UUID_RE.test(item.product_id) &&
        Number.isFinite(item.quantity)
    )
    .map((item) => ({
      product_id: item.product_id,
      quantity: Math.max(1, Math.min(10, Math.floor(item.quantity))),
    }));

  const { data, error } = await context.supabase.rpc("sync_cart", {
    p_items: clean,
  });
  if (error) {
    return engineFailure(error, { action: "sync_cart", role: context.role });
  }

  return { ok: true, data: data ?? 0 };
}

/** Replaces the signed-in user's wishlist with the supplied (unioned) IDs. */
export async function syncWishlistAction(
  productIds: string[]
): Promise<ActionResult<string[]>> {
  const auth = await requireContext();
  if (!auth.ok) return auth;
  const { context } = auth;

  const clean = [
    ...new Set(
      (Array.isArray(productIds) ? productIds : []).filter(
        (id): id is string => typeof id === "string" && UUID_RE.test(id)
      )
    ),
  ].slice(0, 200);

  let validIds: string[] = [];
  if (clean.length > 0) {
    const { data: products, error: productError } = await context.supabase
      .from("products")
      .select("id")
      .in("id", clean)
      .eq("status", "active");
    if (productError) {
      return engineFailure(productError, {
        action: "sync_wishlist",
        role: context.role,
      });
    }
    validIds = (products || []).map((product) => product.id);
  }

  const { error: deleteError } = await context.supabase
    .from("wishlist_items")
    .delete()
    .eq("user_id", context.authUser.id);
  if (deleteError) {
    return engineFailure(deleteError, {
      action: "sync_wishlist",
      role: context.role,
    });
  }

  if (validIds.length > 0) {
    const { error: insertError } = await context.supabase
      .from("wishlist_items")
      .insert(
        validIds.map((productId) => ({
          user_id: context.authUser.id,
          product_id: productId,
        }))
      );
    if (insertError) {
      return engineFailure(insertError, {
        action: "sync_wishlist",
        role: context.role,
      });
    }
  }

  revalidatePath("/account/wishlist");
  return { ok: true, data: validIds };
}

// ---------------------------------------------------------------------------
// Helpers for the storefront contexts and review eligibility
// ---------------------------------------------------------------------------
export async function loadMyCartAction(): Promise<
  ActionResult<
    Array<{
      productId: string;
      quantity: number;
    }>
  >
> {
  const auth = await requireContext();
  if (!auth.ok) return auth;
  const { context } = auth;

  const { data, error } = await context.supabase
    .from("cart_items")
    .select("product_id, quantity")
    .order("created_at", { ascending: true });

  if (error) {
    return engineFailure(error, { action: "load_my_cart", role: context.role });
  }
  return {
    ok: true,
    data: (data || []).map((row) => ({
      productId: row.product_id,
      quantity: row.quantity,
    })),
  };
}

export async function loadMyWishlistAction(): Promise<ActionResult<string[]>> {
  const auth = await requireContext();
  if (!auth.ok) return auth;
  const { context } = auth;

  const { data, error } = await context.supabase
    .from("wishlist_items")
    .select("product_id")
    .order("created_at", { ascending: true });

  if (error) {
    return engineFailure(error, {
      action: "load_my_wishlist",
      role: context.role,
    });
  }
  return { ok: true, data: (data || []).map((row) => row.product_id) };
}

export async function checkReviewEligibilityAction(
  productId: string
): Promise<
  ActionResult<{
    canReview: boolean;
    alreadyReviewed: boolean;
    eligibleOrderId?: string;
    reason?: "NOT_DELIVERED" | "ALREADY_REVIEWED";
  }>
> {
  const auth = await requireContext();
  if (!auth.ok) return auth;
  const { context } = auth;

  if (!UUID_RE.test(productId)) {
    return {
      ok: true,
      data: { canReview: false, alreadyReviewed: false, reason: "NOT_DELIVERED" },
    };
  }

  const { data: items, error: itemError } = await context.supabase
    .from("customer_order_items")
    .select("order_id")
    .eq("product_id", productId);

  if (itemError) {
    return engineFailure(itemError, {
      action: "check_review_eligibility",
      role: context.role,
    });
  }

  const orderIds = [...new Set((items || []).map((row) => row.order_id))];
  if (orderIds.length === 0) {
    return {
      ok: true,
      data: { canReview: false, alreadyReviewed: false, reason: "NOT_DELIVERED" },
    };
  }

  const { data: orders, error: orderError } = await context.supabase
    .from("customer_orders")
    .select("id, order_status")
    .in("id", orderIds)
    .eq("order_status", "delivered");

  if (orderError) {
    return engineFailure(orderError, {
      action: "check_review_eligibility",
      role: context.role,
    });
  }

  const { data: reviews, error: reviewError } = await context.supabase
    .from("reviews")
    .select("order_id")
    .eq("product_id", productId)
    .eq("user_id", context.authUser.id);

  if (reviewError) {
    return engineFailure(reviewError, {
      action: "check_review_eligibility",
      role: context.role,
    });
  }

  const reviewed = new Set(
    (reviews || []).map((row) => row.order_id).filter((id): id is string => Boolean(id))
  );
  const eligible = (orders || []).find((row) => !reviewed.has(row.id));

  if (!orders || orders.length === 0) {
    return {
      ok: true,
      data: { canReview: false, alreadyReviewed: false, reason: "NOT_DELIVERED" },
    };
  }

  if (!eligible) {
    return {
      ok: true,
      data: { canReview: false, alreadyReviewed: true, reason: "ALREADY_REVIEWED" },
    };
  }

  return {
    ok: true,
    data: {
      canReview: true,
      alreadyReviewed: false,
      eligibleOrderId: eligible.id,
    },
  };
}

/** Used by the admin repository to resolve a seller's public display name. */
export async function getSellerDisplayNameAction(
  sellerId: string
): Promise<string> {
  try {
    const context = await getServerAuthContext();
    if (!context) return "";
    const { data } = await context.supabase
      .from("sellers")
      .select("display_name")
      .eq("id", sellerId)
      .maybeSingle();
    return data?.display_name || "";
  } catch {
    return "";
  }
}
