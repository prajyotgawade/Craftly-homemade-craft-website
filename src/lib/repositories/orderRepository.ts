import type {
  Address,
  Order,
  OrderItem,
  OrderStatus,
  OrderTracking,
  PaymentMethod,
  PaymentStatus,
} from "@/types";
import { featureFlags } from "@/config/features";
import { mockOrders } from "@/data/mockOrders";
import { productRepository } from "./productRepository";
import { notificationRepository } from "./notificationRepository";
import { getSettingsSync } from "./settingsRepository";
import { STORAGE_KEYS } from "./mockStore";
import {
  calculateOrderTotals,
  findExistingIdempotentOrder,
} from "@/lib/orderMath";
import {
  isOrderTransitionAllowed,
  resolvePaymentStatusOnCancellation,
} from "@/lib/orderStatus";
import {
  CheckoutValidationError,
  InvalidOrderTransitionError,
} from "@/lib/orderErrors";
import { isSupabaseMode } from "@/lib/config/dataMode";
import { lazyAsyncSingleton } from "@/lib/lazy";

export {
  CheckoutValidationError,
  InvalidOrderTransitionError,
} from "@/lib/orderErrors";

export interface CreateOrderItemInput {
  productId: string;
  quantity: number;
  expectedUnitPrice?: number;
}

export interface CreateOrderInput {
  userId: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  items: CreateOrderItemInput[];
  shippingAddress: Address;
  paymentMethod: PaymentMethod;
  idempotencyKey: string;
}

export interface UpdateOrderStatusMeta {
  reason?: string;
  note?: string;
  paymentStatus?: PaymentStatus;
  paymentReference?: string;
  paymentMethod?: PaymentMethod;
  tracking?: Partial<OrderTracking>;
}

export interface UpdateOrderPaymentInput {
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  paymentReference?: string;
  paymentMethod?: PaymentMethod;
}

export interface OrderRepository {
  createOrder(input: CreateOrderInput): Promise<Order>;
  getOrderById(orderId: string): Promise<Order | null>;
  getOrdersByUser(userId: string): Promise<Order[]>;
  updateOrderStatus(
    orderId: string,
    newStatus: OrderStatus,
    meta?: UpdateOrderStatusMeta
  ): Promise<Order>;
  updatePaymentStatus(orderId: string, updates: UpdateOrderPaymentInput): Promise<Order>;
}

export const STORAGE_KEY = STORAGE_KEYS.orders;
export const ORDERS_UPDATED_EVENT = "craftly:orders-updated";

function normalizeOrder(order: Order): Order {
  return {
    ...order,
    statusHistory: Array.isArray(order.statusHistory) ? order.statusHistory : [],
    tracking: order.tracking || {},
  };
}

/** Shared order-store read used by both storefront and admin repositories. */
export function readOrders(): Order[] {
  if (typeof window === "undefined") {
    return featureFlags.enableMockOrders ? mockOrders.map(normalizeOrder) : [];
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = featureFlags.enableMockOrders
        ? mockOrders.map(normalizeOrder)
        : [];
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as Order[]).map(normalizeOrder);
  } catch (error) {
    console.error("[OrderStore] Error reading orders:", error);
    return featureFlags.enableMockOrders ? mockOrders.map(normalizeOrder) : [];
  }
}

/** Shared order-store write; notifies storefront and admin listeners. */
export function writeOrders(orders: Order[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(orders));
    window.dispatchEvent(new CustomEvent(ORDERS_UPDATED_EVENT));
  } catch (error) {
    console.error("[OrderStore] Error writing orders:", error);
    throw new Error("Could not save the order. Local storage may be full.");
  }
}

function generateUniqueOrderNumber(existingOrders: Order[]): string {
  const existingSet = new Set(existingOrders.map((o) => o.orderNumber));
  const year = new Date().getFullYear();

  for (let attempt = 0; attempt < 20; attempt++) {
    const num = Math.floor(1000 + Math.random() * 9000);
    const candidate = `CR-${year}-${num}`;
    if (!existingSet.has(candidate)) {
      return candidate;
    }
  }

  return `CR-${year}-${Date.now().toString().slice(-4)}`;
}

/**
 * Pure status transition applier (also directly reusable in unit tests and server code).
 */
export function applyOrderStatusTransition(
  current: Order,
  newStatus: OrderStatus,
  meta: UpdateOrderStatusMeta = {},
  now = new Date().toISOString()
): Order {
  if (!isOrderTransitionAllowed(current.orderStatus, newStatus)) {
    throw new InvalidOrderTransitionError(current.orderStatus, newStatus);
  }

  let nextPaymentStatus: PaymentStatus = meta.paymentStatus ?? current.paymentStatus;
  if (newStatus === "confirmed" && !meta.paymentStatus && current.paymentStatus !== "paid") {
    nextPaymentStatus = "paid";
  } else if (newStatus === "payment_verification" && !meta.paymentStatus) {
    nextPaymentStatus = "verification";
  } else if (newStatus === "cancelled" && !meta.paymentStatus) {
    nextPaymentStatus = resolvePaymentStatusOnCancellation(current.paymentStatus);
  }

  const nextTracking: OrderTracking = meta.tracking
    ? {
        ...current.tracking,
        ...meta.tracking,
      }
    : current.tracking;

  const historyNote = meta.reason || meta.note;
  const nextHistory = [
    ...current.statusHistory,
    {
      status: newStatus,
      timestamp: now,
      ...(historyNote ? { note: historyNote } : {}),
    },
  ];

  return {
    ...current,
    orderStatus: newStatus,
    paymentStatus: nextPaymentStatus,
    paymentReference: meta.paymentReference ?? current.paymentReference,
    paymentMethod: meta.paymentMethod ?? current.paymentMethod,
    tracking: nextTracking,
    cancellationReason:
      newStatus === "cancelled"
        ? meta.reason || current.cancellationReason
        : current.cancellationReason,
    statusHistory: nextHistory,
    updatedAt: now,
  };
}

/**
 * Mock localStorage-backed OrderRepository.
 * Centralizes all order state transitions through `updateOrderStatus` and
 * creates customer notifications automatically.
 */
export class MockOrderRepository implements OrderRepository {
  private getStorage(): Order[] {
    return readOrders();
  }

  private setStorage(orders: Order[]): void {
    writeOrders(orders);
  }

  async createOrder(input: CreateOrderInput): Promise<Order> {
    await new Promise((resolve) => setTimeout(resolve, 250));

    if (!input.items || input.items.length === 0) {
      throw new CheckoutValidationError("EMPTY_CART", "Your cart is empty.");
    }

    const allOrders = this.getStorage();

    // Idempotency guard: return existing order for the same checkout attempt
    const existing = findExistingIdempotentOrder(
      allOrders,
      input.userId,
      input.idempotencyKey
    );
    if (existing) {
      return existing;
    }

    // Re-read authoritative product details (price, MRP, stock) from productRepository
    const fetchedProducts = await Promise.all(
      input.items.map((item) => productRepository.getProductById(item.productId))
    );

    const stockIssues: string[] = [];
    const priceChanges: string[] = [];
    const mathInputs: Array<{
      productId: string;
      sellerId: string;
      sellerName: string;
      title: string;
      image: string;
      unitPrice: number;
      mrp: number;
      quantity: number;
    }> = [];

    for (let i = 0; i < input.items.length; i++) {
      const reqItem = input.items[i];
      const prod = fetchedProducts[i];

      if (!prod) {
        throw new CheckoutValidationError(
          "PRODUCT_NOT_FOUND",
          "One of the items in your bag is no longer available. Please review your cart."
        );
      }

      const qty = Math.max(1, Math.floor(reqItem.quantity));
      if (!prod.inStock || prod.stock <= 0) {
        stockIssues.push(`${prod.title} is currently out of stock.`);
      } else if (prod.stock < qty) {
        stockIssues.push(`Only ${prod.stock} unit(s) left for ${prod.title}.`);
      }

      if (
        reqItem.expectedUnitPrice !== undefined &&
        Math.round(reqItem.expectedUnitPrice) !== Math.round(prod.price)
      ) {
        priceChanges.push(
          `${prod.title} price updated from ₹${reqItem.expectedUnitPrice} to ₹${prod.price}.`
        );
      }

      mathInputs.push({
        productId: prod.id,
        sellerId: prod.sellerId,
        sellerName: prod.sellerName,
        title: prod.title,
        image: prod.images[0]?.url || "default",
        unitPrice: prod.price,
        mrp: prod.mrp,
        quantity: qty,
      });
    }

    if (stockIssues.length > 0) {
      throw new CheckoutValidationError(
        "OUT_OF_STOCK",
        "Some items in your bag are out of stock or exceed available quantity.",
        stockIssues
      );
    }

    if (priceChanges.length > 0) {
      throw new CheckoutValidationError(
        "PRICE_CHANGED",
        "Product prices changed since you added them to your bag.",
        priceChanges
      );
    }

    const settings = getSettingsSync();
    const totals = calculateOrderTotals(mathInputs, {
      freeDeliveryThreshold: settings.freeDeliveryThreshold,
      flatDeliveryFee: settings.flatDeliveryFee,
      platformFee: settings.platformFee,
      commissionRate: settings.commissionRate,
    });

    const orderItems: OrderItem[] = mathInputs.map((mi, idx) => {
      const bd = totals.itemBreakdowns[idx];
      return {
        id: `oi_${Date.now()}_${idx + 1}`,
        productId: mi.productId,
        sellerId: mi.sellerId,
        sellerName: mi.sellerName,
        title: mi.title,
        image: mi.image,
        unitPrice: mi.unitPrice,
        mrp: mi.mrp,
        quantity: mi.quantity,
        itemTotal: bd.itemTotal,
        commissionRate: totals.commissionRate,
        platformCommission: bd.platformCommission,
        sellerEarning: bd.sellerEarning,
        payoutStatus: "pending",
      };
    });

    const now = new Date().toISOString();
    const order: Order = {
      id: `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      orderNumber: generateUniqueOrderNumber(allOrders),
      userId: input.userId,
      customerName: input.customerName || input.shippingAddress.fullName,
      customerEmail: input.customerEmail,
      customerPhone: input.customerPhone || input.shippingAddress.phone,
      shippingAddress: { ...input.shippingAddress },
      items: orderItems,
      itemsTotal: totals.itemsTotal,
      discount: totals.discount,
      deliveryFee: totals.deliveryFee,
      platformFee: totals.platformFee,
      totalPayable: totals.totalPayable,
      commissionRate: totals.commissionRate,
      commissionAmount: totals.commissionAmount,
      sellerEarning: totals.sellerEarning,
      payoutStatus: "pending",
      paymentMethod: input.paymentMethod,
      paymentStatus: "pending",
      orderStatus: "pending_payment",
      statusHistory: [{ status: "pending_payment", timestamp: now }],
      tracking: {},
      idempotencyKey: input.idempotencyKey,
      createdAt: now,
      updatedAt: now,
    };

    this.setStorage([order, ...allOrders]);
    await notificationRepository.createOrderPlacedNotification(order);

    return order;
  }

  async getOrderById(orderId: string): Promise<Order | null> {
    await new Promise((resolve) => setTimeout(resolve, 100));
    const all = this.getStorage();
    return all.find((o) => o.id === orderId) || null;
  }

  async getOrdersByUser(userId: string): Promise<Order[]> {
    await new Promise((resolve) => setTimeout(resolve, 120));
    const all = this.getStorage();
    return all
      .filter((o) => o.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async updateOrderStatus(
    orderId: string,
    newStatus: OrderStatus,
    meta: UpdateOrderStatusMeta = {}
  ): Promise<Order> {
    await new Promise((resolve) => setTimeout(resolve, 150));
    const all = this.getStorage();
    const index = all.findIndex((o) => o.id === orderId);

    if (index === -1) {
      throw new Error(`Order ${orderId} not found.`);
    }

    const current = all[index];
    const updatedOrder = applyOrderStatusTransition(current, newStatus, meta);

    const nextOrders = [...all];
    nextOrders[index] = updatedOrder;
    this.setStorage(nextOrders);

    await notificationRepository.createOrderStatusNotification(
      updatedOrder,
      newStatus,
      { reason: meta.reason }
    );

    return updatedOrder;
  }

  async updatePaymentStatus(
    orderId: string,
    updates: UpdateOrderPaymentInput
  ): Promise<Order> {
    const current = await this.getOrderById(orderId);
    if (!current) {
      throw new Error(`Order ${orderId} not found.`);
    }

    if (updates.orderStatus !== current.orderStatus) {
      return this.updateOrderStatus(orderId, updates.orderStatus, {
        paymentStatus: updates.paymentStatus,
        paymentReference: updates.paymentReference,
        paymentMethod: updates.paymentMethod,
      });
    }

    // Same orderStatus (e.g. pending_payment -> failed/cancelled retry)
    await new Promise((resolve) => setTimeout(resolve, 150));
    const all = this.getStorage();
    const index = all.findIndex((o) => o.id === orderId);
    const now = new Date().toISOString();

    const updatedOrder: Order = {
      ...all[index],
      paymentStatus: updates.paymentStatus,
      paymentReference: updates.paymentReference ?? all[index].paymentReference,
      paymentMethod: updates.paymentMethod ?? all[index].paymentMethod,
      updatedAt: now,
    };

    const nextOrders = [...all];
    nextOrders[index] = updatedOrder;
    this.setStorage(nextOrders);
    return updatedOrder;
  }
}

export const orderRepository: OrderRepository = isSupabaseMode()
  ? // Loaded on first use so supabase-js stays out of the initial bundle.
    lazyAsyncSingleton<OrderRepository>(() =>
      import("@/lib/supabase/commerceRepositories").then(
        (m) => new m.SupabaseOrderRepository()
      )
    )
  : new MockOrderRepository();
