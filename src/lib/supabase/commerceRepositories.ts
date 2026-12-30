import type {
  Address,
  Notification,
  Order,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PayoutStatus,
} from "@/types";
import type { Database } from "@/types/database";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  mapAddressRow,
  mapNotificationRow,
  mapOrderRow,
} from "@/lib/supabase/commerceMappers";
import type {
  CreateOrderInput,
  OrderRepository,
  UpdateOrderPaymentInput,
  UpdateOrderStatusMeta,
} from "@/lib/repositories/orderRepository";
import type { NotificationRepository } from "@/lib/repositories/notificationRepository";
import type { AddressRepository } from "@/lib/repositories/addressRepository";
import { CheckoutValidationError } from "@/lib/orderErrors";
import { mergeCartLines, unionWishlistIds } from "@/lib/cartMerge";

type Db = ReturnType<typeof getSupabaseBrowserClient>;
type AddressRow = Database["public"]["Tables"]["addresses"]["Row"];
type CustomerOrderRow = Database["public"]["Views"]["customer_orders"]["Row"];
type CustomerItemRow = Database["public"]["Views"]["customer_order_items"]["Row"];
type CustomerHistoryRow =
  Database["public"]["Views"]["customer_order_history"]["Row"];

async function requireSignedIn(): Promise<{
  supabase: Db;
  userId: string;
}> {
  const supabase = getSupabaseBrowserClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    throw new Error("Please sign in again.");
  }
  return { supabase, userId: user.id };
}

function throwIfError(
  error: { message: string } | null,
  fallback = "Something went wrong. Please try again."
): void {
  if (!error) return;
  if (/MAX_ADDRESSES/.test(error.message)) {
    throw new Error("You can save up to 5 addresses. Remove one to add another.");
  }
  if (/DEFAULT_ADDRESS_REQUIRED/.test(error.message)) {
    throw new Error("Set another address as default first.");
  }
  if (/duplicate key/i.test(error.message)) {
    throw new Error("That item already exists.");
  }
  throw new Error(error.message || fallback);
}

async function loadCustomerOrders(
  supabase: Db,
  orderIds?: string[]
): Promise<Order[]> {
  const headersQuery = orderIds && orderIds.length > 0
    ? supabase
        .from("customer_orders")
        .select("*")
        .in("id", orderIds)
        .order("created_at", { ascending: false })
    : supabase
        .from("customer_orders")
        .select("*")
        .order("created_at", { ascending: false });

  const { data: headers, error } = await headersQuery;
  throwIfError(error);

  const rows = (headers || []) as CustomerOrderRow[];
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);
  const [{ data: items, error: itemError }, { data: history, error: historyError }] =
    await Promise.all([
      supabase.from("customer_order_items").select("*").in("order_id", ids),
      supabase
        .from("customer_order_history")
        .select("*")
        .in("order_id", ids)
        .order("created_at", { ascending: true }),
    ]);
  throwIfError(itemError);
  throwIfError(historyError);

  return rows.map((header) =>
    mapOrderRow(
      header,
      (items || []) as CustomerItemRow[],
      (history || []) as CustomerHistoryRow[]
    )
  );
}

/** Loads one admin/seller visible order, including item + history snapshots. */
export async function loadStaffOrder(
  role: "admin" | "seller",
  orderId: string
): Promise<Order | null> {
  const orders = await loadStaffOrdersByIds(role, [orderId]);
  return orders[0] || null;
}

/** Batch version used by dashboards and paginated admin order lists. */
export async function loadStaffOrdersByIds(
  role: "admin" | "seller",
  orderIds: string[]
): Promise<Order[]> {
  if (orderIds.length === 0) return [];
  const { supabase } = await requireSignedIn();

  if (role === "admin") {
    const [{ data: headers, error }, { data: items }, { data: history }] =
      await Promise.all([
        supabase.from("admin_orders").select("*").in("id", orderIds),
        supabase.from("admin_order_items").select("*").in("order_id", orderIds),
        supabase
          .from("admin_order_history")
          .select("*")
          .in("order_id", orderIds)
          .order("created_at", { ascending: true }),
      ]);
    throwIfError(error);

    const byId = new Map((headers || []).map((header) => [header.id, header]));
    return orderIds
      .map((id) => byId.get(id))
      .filter((header): header is NonNullable<typeof header> => Boolean(header))
      .map((header) => mapOrderRow(header, items || [], history || []));
  }

  const [{ data: headers, error }, { data: items }, { data: history }] =
    await Promise.all([
      supabase.from("seller_orders").select("*").in("id", orderIds),
      supabase.from("seller_order_items").select("*").in("order_id", orderIds),
      supabase
        .from("seller_order_history")
        .select("*")
        .in("order_id", orderIds)
        .order("created_at", { ascending: true }),
    ]);
  throwIfError(error);

  const byId = new Map((headers || []).map((header) => [header.id, header]));
  return orderIds
    .map((id) => byId.get(id))
    .filter((header): header is NonNullable<typeof header> => Boolean(header))
    .map((header) => mapOrderRow(header, items || [], history || []));
}

function checkoutError(failure: {
  code: string;
  message: string;
  details?: string[];
}): Error {
  const codes = new Set([
    "EMPTY_CART",
    "OUT_OF_STOCK",
    "PRICE_CHANGED",
    "PRODUCT_NOT_FOUND",
    "ADDRESS_NOT_FOUND",
  ]);
  if (codes.has(failure.code)) {
    return new CheckoutValidationError(
      failure.code as ConstructorParameters<typeof CheckoutValidationError>[0],
      failure.message,
      failure.details
    );
  }
  return new Error(failure.message);
}

export class SupabaseOrderRepository implements OrderRepository {
  async createOrder(input: CreateOrderInput): Promise<Order> {
    const { createOrderAction } = await import("@/lib/actions/commerceActions");
    const result = await createOrderAction(input);
    if (!result.ok) throw checkoutError(result);
    return result.data;
  }

  async getOrderById(orderId: string): Promise<Order | null> {
    const { supabase } = await requireSignedIn();
    const orders = await loadCustomerOrders(supabase, [orderId]);
    return orders[0] || null;
  }

  async getOrdersByUser(_userId: string): Promise<Order[]> {
    void _userId;
    const { supabase } = await requireSignedIn();
    return loadCustomerOrders(supabase);
  }

  async updateOrderStatus(
    orderId: string,
    newStatus: OrderStatus,
    meta: UpdateOrderStatusMeta = {}
  ): Promise<Order> {
    const { updateOrderStatusAction } = await import(
      "@/lib/actions/commerceActions"
    );
    const result = await updateOrderStatusAction(orderId, newStatus, meta);
    if (!result.ok) throw new Error(result.message);
    return result.data;
  }

  async updatePaymentStatus(
    orderId: string,
    updates: UpdateOrderPaymentInput
  ): Promise<Order> {
    const actions = await import("@/lib/actions/commerceActions");
    const current = await this.getOrderById(orderId);
    if (!current) throw new Error("Order not found.");

    // Demo gateway bridge (8B only; real gateway webhooks arrive in 8D).
    if (updates.orderStatus === "confirmed") {
      const provider =
        updates.paymentMethod === "cashfree" || current.paymentMethod === "cashfree"
          ? "cashfree"
          : "razorpay";
      const result = await actions.confirmSimulatedGatewayPaymentAction(
        orderId,
        provider
      );
      if (!result.ok) throw new Error(result.message);
      return result.data;
    }

    if (updates.orderStatus === "payment_verification") {
      const result = await actions.submitPaymentReferenceAction(
        orderId,
        updates.paymentReference || ""
      );
      if (!result.ok) throw new Error(result.message);
      return result.data;
    }

    if (updates.orderStatus === current.orderStatus) {
      let latest = current;

      if (
        updates.paymentMethod &&
        updates.paymentMethod !== current.paymentMethod &&
        current.orderStatus === "pending_payment"
      ) {
        const methodResult = await actions.setPendingPaymentMethodAction(
          orderId,
          updates.paymentMethod
        );
        if (!methodResult.ok) throw new Error(methodResult.message);
        latest = methodResult.data;
      }

      if (
        latest.orderStatus === "pending_payment" &&
        (updates.paymentStatus === "failed" || updates.paymentStatus === "pending")
      ) {
        const provider = updates.paymentMethod || latest.paymentMethod;
        if (provider === "razorpay" || provider === "cashfree") {
          const failureResult = await actions.recordSimulatedGatewayFailureAction(
            orderId,
            provider,
            updates.paymentStatus === "pending"
          );
          if (!failureResult.ok) throw new Error(failureResult.message);
          latest = failureResult.data;
        }
      }

      return latest;
    }

    const result = await actions.updateOrderStatusAction(
      orderId,
      updates.orderStatus as OrderStatus,
      {
        paymentStatus: updates.paymentStatus as PaymentStatus,
        paymentReference: updates.paymentReference,
        paymentMethod: updates.paymentMethod as PaymentMethod | undefined,
      }
    );
    if (!result.ok) throw new Error(result.message);
    return result.data;
  }
}

// ---------------------------------------------------------------------------
// Addresses
// ---------------------------------------------------------------------------
export class SupabaseAddressRepository implements AddressRepository {
  async list(userId: string): Promise<Address[]> {
    const { supabase, userId: authUserId } = await requireSignedIn();
    const { data, error } = await supabase
      .from("addresses")
      .select("*")
      .eq("user_id", authUserId)
      .order("is_default", { ascending: false })
      .order("created_at", { ascending: true });
    throwIfError(error);
    void userId;
    return ((data || []) as AddressRow[]).map(mapAddressRow);
  }

  async getById(id: string): Promise<Address | null> {
    const { supabase } = await requireSignedIn();
    const { data, error } = await supabase
      .from("addresses")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    throwIfError(error);
    return data ? mapAddressRow(data) : null;
  }

  async create(addressInput: Omit<Address, "id">): Promise<Address> {
    const { supabase, userId } = await requireSignedIn();
    const payload: Database["public"]["Tables"]["addresses"]["Insert"] = {
      user_id: userId,
      full_name: addressInput.fullName.trim(),
      phone: addressInput.phone.trim(),
      alternative_phone: addressInput.alternativePhone?.trim() || null,
      pincode: addressInput.pincode.trim(),
      address_line1: addressInput.addressLine1.trim(),
      address_line2: addressInput.addressLine2?.trim() || null,
      landmark: addressInput.landmark?.trim() || null,
      city: addressInput.city.trim(),
      state: addressInput.state.trim(),
      type: addressInput.type || "home",
      is_default: Boolean(addressInput.isDefault),
    };

    const { data, error } = await supabase
      .from("addresses")
      .insert(payload)
      .select("*")
      .single();
    throwIfError(error);
    if (!data) throw new Error("Address could not be saved.");
    return mapAddressRow(data);
  }

  async update(id: string, updates: Partial<Address>): Promise<Address> {
    const { supabase } = await requireSignedIn();

    const { data: current, error: currentError } = await supabase
      .from("addresses")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    throwIfError(currentError);
    if (!current) throw new Error("Address not found.");

    let nextUpdates = updates;
    if (current.is_default && updates.isDefault === false) {
      const { data: others, error: othersError } = await supabase
        .from("addresses")
        .select("id")
        .eq("user_id", current.user_id)
        .neq("id", id)
        .order("created_at", { ascending: true })
        .limit(1);
      throwIfError(othersError);

      const replacement = others?.[0];
      if (replacement) {
        // Promote first so the account always keeps exactly one default.
        const { error: promoteError } = await supabase
          .from("addresses")
          .update({ is_default: true })
          .eq("id", replacement.id);
        throwIfError(promoteError);
      } else {
        nextUpdates = { ...updates, isDefault: true };
      }
    }

    const payload: Database["public"]["Tables"]["addresses"]["Update"] = {};

    if (nextUpdates.fullName !== undefined) payload.full_name = nextUpdates.fullName.trim();
    if (nextUpdates.phone !== undefined) payload.phone = nextUpdates.phone.trim();
    if (nextUpdates.alternativePhone !== undefined) {
      payload.alternative_phone = nextUpdates.alternativePhone?.trim() || null;
    }
    if (nextUpdates.pincode !== undefined) payload.pincode = nextUpdates.pincode.trim();
    if (nextUpdates.addressLine1 !== undefined) {
      payload.address_line1 = nextUpdates.addressLine1.trim();
    }
    if (nextUpdates.addressLine2 !== undefined) {
      payload.address_line2 = nextUpdates.addressLine2?.trim() || null;
    }
    if (nextUpdates.landmark !== undefined) {
      payload.landmark = nextUpdates.landmark?.trim() || null;
    }
    if (nextUpdates.city !== undefined) payload.city = nextUpdates.city.trim();
    if (nextUpdates.state !== undefined) payload.state = nextUpdates.state.trim();
    if (nextUpdates.type !== undefined) payload.type = nextUpdates.type;
    if (nextUpdates.isDefault !== undefined) payload.is_default = nextUpdates.isDefault;

    const { data, error } = await supabase
      .from("addresses")
      .update(payload)
      .eq("id", id)
      .select("*")
      .single();
    throwIfError(error);
    if (!data) throw new Error("Address could not be updated.");
    return mapAddressRow(data);
  }

  async remove(id: string, userId: string): Promise<void> {
    const { supabase, userId: authUserId } = await requireSignedIn();
    void userId;
    const { error } = await supabase
      .from("addresses")
      .delete()
      .eq("id", id)
      .eq("user_id", authUserId);
    throwIfError(error);
  }

  async setDefault(id: string, userId: string): Promise<void> {
    const { supabase, userId: authUserId } = await requireSignedIn();
    void userId;
    const { error } = await supabase
      .from("addresses")
      .update({ is_default: true })
      .eq("id", id)
      .eq("user_id", authUserId);
    throwIfError(error);
  }
}

// ---------------------------------------------------------------------------
// Cart / wishlist (guest storage stays in the contexts; these are DB helpers)
// ---------------------------------------------------------------------------
export interface DbCartLine {
  productId: string;
  quantity: number;
}

export class SupabaseCartRepository {
  async list(): Promise<DbCartLine[]> {
    const { loadMyCartAction } = await import("@/lib/actions/commerceActions");
    const result = await loadMyCartAction();
    if (!result.ok) throw new Error(result.message);
    return result.data;
  }

  async replace(lines: DbCartLine[]): Promise<void> {
    const { syncCartAction } = await import("@/lib/actions/commerceActions");
    const result = await syncCartAction(
      lines.map((line) => ({
        product_id: line.productId,
        quantity: line.quantity,
      }))
    );
    if (!result.ok) throw new Error(result.message);
  }

  async merge(
    guestLines: DbCartLine[],
    maxForProduct: (productId: string) => number
  ): Promise<DbCartLine[]> {
    const remote = await this.list();
    const merged = mergeCartLines(remote, guestLines, maxForProduct);
    await this.replace(merged);
    return merged;
  }
}

export class SupabaseWishlistRepository {
  async list(): Promise<string[]> {
    const { loadMyWishlistAction } = await import("@/lib/actions/commerceActions");
    const result = await loadMyWishlistAction();
    if (!result.ok) throw new Error(result.message);
    return result.data;
  }

  async replace(productIds: string[]): Promise<void> {
    const { syncWishlistAction } = await import("@/lib/actions/commerceActions");
    const result = await syncWishlistAction(productIds);
    if (!result.ok) throw new Error(result.message);
  }

  async merge(guestIds: string[]): Promise<string[]> {
    const remote = await this.list();
    const union = unionWishlistIds(remote, guestIds);
    await this.replace(union);
    return union;
  }
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------
export class SupabaseNotificationRepository implements NotificationRepository {
  async listByUser(_userId: string): Promise<Notification[]> {
    void _userId;
    const { supabase, userId } = await requireSignedIn();
    const { data, error } = await supabase
      .from("notifications")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    throwIfError(error);
    return (data || []).map(mapNotificationRow);
  }

  async getUnreadCount(_userId: string): Promise<number> {
    void _userId;
    const { supabase, userId } = await requireSignedIn();
    const { count, error } = await supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("is_read", false);
    throwIfError(error);
    return count || 0;
  }

  async markAsRead(notificationId: string, _userId: string): Promise<void> {
    void _userId;
    const { supabase } = await requireSignedIn();
    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("id", notificationId);
    throwIfError(error);
  }

  async markAllAsRead(_userId: string): Promise<void> {
    void _userId;
    const { supabase, userId } = await requireSignedIn();
    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", userId)
      .eq("is_read", false);
    throwIfError(error);
  }

  async create(): Promise<Notification> {
    throw new Error("Notifications are created by the order engine.");
  }

  async createOrderPlacedNotification(order: Order): Promise<Notification> {
    const existing = (await this.listByUser(order.userId)).find(
      (item) => item.type === "order_placed" && item.orderId === order.id
    );
    if (existing) return existing;
    throw new Error("Notifications are created by the order engine.");
  }

  async createOrderStatusNotification(
    order: Order,
    status: OrderStatus
  ): Promise<Notification | null> {
    const existing = (await this.listByUser(order.userId)).find(
      (item) =>
        item.orderId === order.id &&
        item.type === this.typeForStatus(status)
    );
    return existing || null;
  }

  private typeForStatus(status: OrderStatus): Notification["type"] | null {
    switch (status) {
      case "pending_payment":
        return "order_placed";
      case "payment_verification":
        return "payment_verification";
      case "confirmed":
        return "payment_confirmed";
      case "packed":
        return "order_packed";
      case "shipped":
        return "order_shipped";
      case "out_for_delivery":
        return "out_for_delivery";
      case "delivered":
        return "order_delivered";
      case "cancelled":
        return "order_cancelled";
      default:
        return null;
    }
  }
}

/** Subscribes to Realtime inserts/updates for the signed-in user's bell. */
export function subscribeToNotificationChanges(
  userId: string,
  onChange: () => void
): () => void {
  const supabase = getSupabaseBrowserClient();
  const channel = supabase
    .channel(`notifications:${userId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "notifications",
        filter: `user_id=eq.${userId}`,
      },
      () => onChange()
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

export function payoutStatusLabel(status: PayoutStatus): string {
  return status === "paid" ? "Paid" : "Pending";
}
