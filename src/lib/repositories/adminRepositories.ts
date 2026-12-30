import type {
  AdminEarningsFilters,
  AdminOrderFilters,
  AdminProductFilters,
  AdminReviewFilters,
  AdminReviewRow,
  AdminRole,
  AdminSeller,
  AdminSettings,
  AttentionItem,
  CategoryWithCount,
  DashboardData,
  DashboardStats,
  DateRangeFilter,
  EarningsData,
  EarningsLedgerRow,
  PaginatedAdminProducts,
  PaginatedAdminReviews,
  PaginatedOrders,
  PayoutRecord,
  SalesDataPoint,
  SellerSummaryRow,
  TopProductSummary,
} from "@/types/admin";
import {
  getAllowedOrderActions,
  canRefundPayment,
  canVerifyPayment,
} from "@/types/admin";
import type {
  BannerSlide,
  Category,
  ImageAsset,
  Order,
  OrderStatus,
  Product,
  Review,
} from "@/types";
import { initialProducts } from "@/data/products";
import { initialCategories } from "@/data/categories";
import { initialBanners } from "@/data/banners";
import { initialReviews } from "@/data/reviews";
import { initialSellers } from "@/data/sellers";
import { orderRepository, readOrders, writeOrders } from "./orderRepository";
import { STORAGE_KEYS, makeId, readCollection, writeCollection, writeObject } from "./mockStore";
import { getSettingsSync, DEFAULT_ADMIN_SETTINGS, settingsRepository } from "./settingsRepository";
import {
  calculateEarningsTotals,
  calculateItemEarnings,
  getDeliveredAt,
  getPayoutEligibleOn,
  isPayoutEligible,
} from "@/lib/admin/earnings";
import {
  canDeleteCategory,
  isSlugTaken,
  validateProductPricing,
  validateSlugFormat,
  DEFAULT_LOW_STOCK_THRESHOLD,
} from "@/lib/admin/productValidation";
import { calculateReviewSummary } from "@/lib/reviewStats";
import { isSupabaseMode } from "@/lib/config/dataMode";
import { normalizeImageAssets } from "@/lib/images";

const delay = (ms = 160) => new Promise((resolve) => setTimeout(resolve, ms));

/** Loaded only in Supabase mode so mock tests never touch network code. */
async function supabaseAdmin() {
  return import("@/lib/supabase/adminCatalogRepository");
}

async function supabaseActions() {
  return import("@/lib/actions/catalogActions");
}

/** Commerce admin reads/writes live in their own module (Supabase only). */
async function supabaseCommerceAdmin() {
  return import("@/lib/supabase/adminCommerceRepository");
}

export class AdminPermissionError extends Error {
  constructor(message = "You do not have permission to perform this action.") {
    super(message);
    this.name = "AdminPermissionError";
  }
}

export class AdminValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AdminValidationError";
  }
}

function requireAdmin(role: AdminRole): void {
  if (role !== "admin") throw new AdminPermissionError();
}

function requireSellerId(role: AdminRole, sellerId?: string): string {
  if (role === "seller" && !sellerId) {
    throw new AdminPermissionError("Seller account is missing its seller ID.");
  }
  return sellerId || "";
}

function scopeSellerId(
  role: AdminRole,
  sellerId: string | undefined,
  requestedSellerId?: string
): string | undefined {
  if (role === "seller") return requireSellerId(role, sellerId);
  return requestedSellerId || undefined;
}

function ownsProduct(role: AdminRole, sellerId: string | undefined, product: Product): boolean {
  return role === "admin" || product.sellerId === sellerId;
}

function scopeOrderForSeller(order: Order, sellerId: string): Order {
  const items = order.items.filter((item) => item.sellerId === sellerId);
  if (items.length === 0) return order;
  const earnings = calculateItemEarnings(order, sellerId);
  return {
    ...order,
    items,
    itemsTotal: earnings.grossSales,
    discount: items.reduce(
      (total, item) => total + Math.max(0, (item.mrp - item.unitPrice) * item.quantity),
      0
    ),
    commissionAmount: earnings.commission,
    sellerEarning: earnings.netEarnings,
    payoutStatus: items.every((item) => item.payoutStatus === "paid") ? "paid" : "pending",
  };
}

function orderBelongsToSeller(order: Order, sellerId: string): boolean {
  return order.items.some((item) => item.sellerId === sellerId);
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function getRangeStart(range: DateRangeFilter, now = new Date()): Date | undefined {
  if (range === "all") return undefined;
  if (range === "today") return startOfDay(now);
  const days = range === "7d" ? 7 : 30;
  const start = startOfDay(now);
  start.setDate(start.getDate() - (days - 1));
  return start;
}

function isInRange(iso: string, range: DateRangeFilter): boolean {
  const start = getRangeStart(range);
  return !start || new Date(iso).getTime() >= start.getTime();
}

function isPaidRevenueOrder(order: Order): boolean {
  return order.paymentStatus === "paid" && order.orderStatus !== "cancelled";
}

function sellerDisplayName(sellerId: string, sellers: AdminSeller[]): string {
  return sellers.find((seller) => seller.sellerId === sellerId)?.displayName || sellerId;
}

function getSellerAccounts(): AdminSeller[] {
  return readCollection<AdminSeller>(STORAGE_KEYS.sellers, initialSellers);
}

function getProductsStore(): Product[] {
  // Hydrate rows written before Phase 8C, where images were plain strings.
  return readCollection<Product>(STORAGE_KEYS.products, initialProducts).map(
    (product) => ({ ...product, images: normalizeImageAssets(product.images) })
  );
}

function getCategoriesStore(): Category[] {
  return readCollection<Category>(STORAGE_KEYS.categories, initialCategories);
}

function getBannersStore(): BannerSlide[] {
  return readCollection<BannerSlide>(STORAGE_KEYS.banners, initialBanners);
}

function getReviewsStore(): Review[] {
  return readCollection<Review>(STORAGE_KEYS.reviews, initialReviews);
}

function getPayoutsStore(): PayoutRecord[] {
  return readCollection<PayoutRecord>(STORAGE_KEYS.payouts, []);
}

export interface AdminProductInput {
  title: string;
  slug: string;
  description: string;
  categoryId: string;
  sellerId: string;
  price: number;
  mrp: number;
  stock: number;
  lowStockThreshold?: number;
  images: ImageAsset[];
  highlights?: string[];
  specifications?: Array<{ label: string; value: string }>;
  /** Shipping profile (Phase 8E): grams + box size in cm. */
  weightGrams?: number;
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
  isNew?: boolean;
  isBestseller?: boolean;
  isFeatured?: boolean;
  isActive?: boolean;
}

export interface CategoryInput {
  name: string;
  slug: string;
  description?: string;
  iconName?: string;
  colorTheme?: string;
  /** Single category image; undefined keeps the stored value. */
  imageUrl?: string | null;
  /** ImageKit file id paired with imageUrl (null for local placeholders). */
  imageFileId?: string | null;
  isActive?: boolean;
  isPopular?: boolean;
}

export interface BannerInput {
  badge?: string;
  title: string;
  subtitle: string;
  ctaText: string;
  ctaLink: string;
  bgGradient: string;
  patternType: BannerSlide["patternType"];
  imageUrl?: string;
  /** ImageKit file id paired with imageUrl (null for local placeholders). */
  imageFileId?: string | null;
  isActive?: boolean;
}

export interface SellerInput {
  displayName: string;
  email: string;
  phone?: string;
  businessName?: string;
  city?: string;
  state?: string;
  payoutUpiId?: string;
  payoutBankDetails?: AdminSeller["payoutBankDetails"];
  /** Razorpay Route linked account (optional; Phase 8D). */
  razorpayLinkedAccountId?: string;
  /** Shiprocket pickup nickname (Phase 8E); falls back to store default. */
  pickupLocationName?: string;
  isActive?: boolean;
}

function recalculateProductReviewStats(productId: string): void {
  const products = getProductsStore();
  const index = products.findIndex((product) => product.id === productId);
  if (index === -1) return;
  const summary = calculateReviewSummary(getReviewsStore(), productId);
  products[index] = {
    ...products[index],
    rating: summary.average,
    reviewCount: summary.total,
  };
  writeCollection(STORAGE_KEYS.products, products, "products");
}

function toSellerSummary(
  seller: AdminSeller,
  products: Product[],
  orders: Order[],
  holdDays: number,
  now = new Date()
): SellerSummaryRow {
  const totals = calculateEarningsTotals(orders, seller.sellerId, holdDays, now);
  return {
    sellerId: seller.sellerId,
    displayName: seller.displayName,
    email: seller.email,
    productCount: products.filter(
      (product) => product.sellerId === seller.sellerId && !product.isArchived
    ).length,
    grossSales: totals.grossSales,
    commission: totals.commissionDeducted,
    netEarnings: totals.netEarnings,
    pendingPayout: totals.eligiblePayout + totals.pendingPayout,
    paidOut: totals.paidOut,
    isActive: seller.isActive,
  };
}

class AdminRepository {
  // ---------------------------------------------------------------- dashboard
  async getDashboardData(
    role: AdminRole,
    sellerId: string | undefined,
    range: DateRangeFilter = "30d"
  ): Promise<DashboardData> {
    if (isSupabaseMode()) {
      const { getAdminDashboardData } = await supabaseCommerceAdmin();
      return getAdminDashboardData(role, sellerId, range);
    }
    await delay();
    const scopedSellerId = scopeSellerId(role, sellerId);
    const settings = getSettingsSync();
    const sellers = getSellerAccounts();
    const orders = readOrders().filter((order) => isInRange(order.createdAt, range));
    const products = getProductsStore();
    const scopedOrders = orders.filter(
      (order) => !scopedSellerId || orderBelongsToSeller(order, scopedSellerId)
    );
    const scopedProducts = products.filter(
      (product) =>
        !product.isArchived && (!scopedSellerId || product.sellerId === scopedSellerId)
    );

    const revenueOrders = scopedOrders.filter(isPaidRevenueOrder);
    const revenue = revenueOrders.reduce((total, order) => {
      if (!scopedSellerId) return total + order.itemsTotal;
      return total + calculateItemEarnings(order, scopedSellerId).grossSales;
    }, 0);
    const commissionEarned = revenueOrders.reduce((total, order) => {
      if (!scopedSellerId) return total + order.commissionAmount;
      return total + calculateItemEarnings(order, scopedSellerId).commission;
    }, 0);

    const delivered = readOrders().filter(
      (order) =>
        order.orderStatus === "delivered" &&
        (!scopedSellerId || orderBelongsToSeller(order, scopedSellerId))
    );
    const earnings = calculateEarningsTotals(
      delivered,
      scopedSellerId,
      settings.payoutHoldDays
    );

    const needsActionOrders = scopedOrders.filter((order) =>
      ["payment_verification", "confirmed", "packed"].includes(order.orderStatus)
    );
    const lowStockProducts = scopedProducts.filter(
      (product) =>
        product.stock <= (product.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD)
    );

    const stats: DashboardStats = {
      orders: scopedOrders.length,
      revenue,
      needsAction: needsActionOrders.length,
      lowStock: lowStockProducts.length,
      commissionEarned,
      pendingPayout: earnings.eligiblePayout + earnings.pendingPayout,
    };

    const attention = ([
      {
        type: "payment_verification",
        count: scopedOrders.filter(
          (order) => order.orderStatus === "payment_verification"
        ).length,
        label: "Payments to verify",
        description: "Manual UPI payments waiting for confirmation",
        href: "/admin/orders?status=payment_verification",
      },
      {
        type: "to_pack",
        count: scopedOrders.filter((order) => order.orderStatus === "confirmed").length,
        label: "Orders to pack",
        description: "Paid orders ready for packing",
        href: "/admin/orders?status=confirmed",
      },
      {
        type: "to_ship",
        count: scopedOrders.filter((order) => order.orderStatus === "packed").length,
        label: "Orders to ship",
        description: "Packed orders awaiting a courier",
        href: "/admin/orders?status=packed",
      },
      {
        type: "low_stock",
        count: lowStockProducts.length,
        label: "Low stock products",
        description: "At or below the low-stock threshold",
        href: "/admin/products?status=active",
      },
    ] as AttentionItem[]).filter((item) => item.count > 0);

    const salesSeries = this.buildSalesSeries(scopedOrders, range, scopedSellerId);

    const topMap = new Map<string, TopProductSummary>();
    for (const order of revenueOrders) {
      for (const item of order.items) {
        if (scopedSellerId && item.sellerId !== scopedSellerId) continue;
        const existing = topMap.get(item.productId);
        if (existing) {
          existing.quantitySold += item.quantity;
          existing.revenue += item.itemTotal;
        } else {
          topMap.set(item.productId, {
            productId: item.productId,
            title: item.title,
            sellerId: item.sellerId,
            sellerName: sellerDisplayName(item.sellerId, sellers),
            quantitySold: item.quantity,
            revenue: item.itemTotal,
          });
        }
      }
    }
    const topProducts = [...topMap.values()]
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    const recentOrders = [...scopedOrders]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 5)
      .map((order) =>
        scopedSellerId ? scopeOrderForSeller(order, scopedSellerId) : order
      );

    return { range, stats, attention, salesSeries, topProducts, recentOrders };
  }

  private buildSalesSeries(
    orders: Order[],
    range: DateRangeFilter,
    sellerId?: string
  ): SalesDataPoint[] {
    const buckets = new Map<string, SalesDataPoint>();
    const now = new Date();
    const days = range === "today" ? 1 : range === "7d" ? 7 : range === "30d" ? 30 : 0;

    if (days > 0) {
      for (let i = days - 1; i >= 0; i--) {
        const date = new Date(now);
        date.setDate(date.getDate() - i);
        const key = date.toISOString().slice(0, 10);
        buckets.set(key, {
          date: key,
          label: date.toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
          orders: 0,
          revenue: 0,
        });
      }
    }

    for (const order of orders) {
      if (!isPaidRevenueOrder(order)) continue;
      const key = order.createdAt.slice(0, 10);
      const label = new Date(order.createdAt).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
      });
      const bucket = buckets.get(key) || { date: key, label, orders: 0, revenue: 0 };
      bucket.orders += 1;
      bucket.revenue += sellerId
        ? calculateItemEarnings(order, sellerId).grossSales
        : order.itemsTotal;
      buckets.set(key, bucket);
    }

    return [...buckets.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(range === "all" ? -12 : undefined);
  }

  // ------------------------------------------------------------------- orders
  async listOrders(
    role: AdminRole,
    sellerId: string | undefined,
    filters: AdminOrderFilters = {}
  ): Promise<PaginatedOrders> {
    if (isSupabaseMode()) {
      const { listAdminOrders } = await supabaseCommerceAdmin();
      return listAdminOrders(role, sellerId, filters);
    }
    await delay(120);
    const scopedSellerId = scopeSellerId(role, sellerId, filters.sellerId);
    const page = Math.max(1, filters.page || 1);
    const limit = Math.max(1, filters.limit || 10);

    let orders = readOrders().filter(
      (order) => !scopedSellerId || orderBelongsToSeller(order, scopedSellerId)
    );

    if (filters.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      orders = orders.filter(
        (order) =>
          order.orderNumber.toLowerCase().includes(q) ||
          (order.customerName || "").toLowerCase().includes(q) ||
          (order.customerEmail || "").toLowerCase().includes(q) ||
          (order.customerPhone || "").includes(q) ||
          order.items.some((item) => item.title.toLowerCase().includes(q))
      );
    }

    if (filters.status && filters.status !== "all") {
      if (filters.status === "needs_action") {
        orders = orders.filter((order) =>
          ["payment_verification", "confirmed", "packed"].includes(order.orderStatus)
        );
      } else {
        orders = orders.filter((order) => order.orderStatus === filters.status);
      }
    }

    if (filters.range && filters.range !== "all") {
      orders = orders.filter((order) => isInRange(order.createdAt, filters.range!));
    }
    if (filters.dateFrom) {
      orders = orders.filter(
        (order) => new Date(order.createdAt).getTime() >= new Date(filters.dateFrom!).getTime()
      );
    }
    if (filters.dateTo) {
      const end = new Date(filters.dateTo);
      end.setHours(23, 59, 59, 999);
      orders = orders.filter(
        (order) => new Date(order.createdAt).getTime() <= end.getTime()
      );
    }

    orders.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    const total = orders.length;
    const start = (page - 1) * limit;
    const pageOrders = orders.slice(start, start + limit).map((order) =>
      scopedSellerId ? scopeOrderForSeller(order, scopedSellerId) : order
    );

    return { orders: pageOrders, total, page, limit, hasMore: start + limit < total };
  }

  async getOrder(
    role: AdminRole,
    sellerId: string | undefined,
    orderId: string
  ): Promise<Order | null> {
    if (isSupabaseMode()) {
      const { getAdminOrder } = await supabaseCommerceAdmin();
      return getAdminOrder(role, orderId);
    }
    await delay(100);
    const scopedSellerId = scopeSellerId(role, sellerId);
    const order = readOrders().find((item) => item.id === orderId) || null;
    if (!order) return null;
    if (scopedSellerId) {
      if (!orderBelongsToSeller(order, scopedSellerId)) return null;
      return scopeOrderForSeller(order, scopedSellerId);
    }
    return order;
  }

  async updateOrderStatus(
    role: AdminRole,
    sellerId: string | undefined,
    orderId: string,
    nextStatus: OrderStatus,
    meta: { reason?: string; note?: string } = {}
  ): Promise<Order> {
    if (isSupabaseMode()) {
      const { updateAdminOrderStatus } = await supabaseCommerceAdmin();
      return updateAdminOrderStatus(role, orderId, nextStatus, meta);
    }
    const scopedSellerId = scopeSellerId(role, sellerId);
    const order = readOrders().find((item) => item.id === orderId);
    if (!order) throw new AdminValidationError("Order not found.");
    if (scopedSellerId && !orderBelongsToSeller(order, scopedSellerId)) {
      throw new AdminPermissionError();
    }

    const allowed = getAllowedOrderActions(order, role, scopedSellerId || undefined).some(
      (action) => action.action === nextStatus
    );
    if (!allowed) {
      throw new AdminValidationError(
        "That status change is not allowed from the order's current state."
      );
    }

    const updated = await orderRepository.updateOrderStatus(orderId, nextStatus, {
      reason: meta.reason,
      note: meta.note,
    });
    return scopedSellerId ? scopeOrderForSeller(updated, scopedSellerId) : updated;
  }

  async shipOrder(
    role: AdminRole,
    sellerId: string | undefined,
    orderId: string,
    courier: string,
    trackingId: string,
    trackingUrl?: string
  ): Promise<Order> {
    if (isSupabaseMode()) {
      const { shipAdminOrder } = await supabaseCommerceAdmin();
      return shipAdminOrder(role, orderId, courier, trackingId, trackingUrl);
    }
    const scopedSellerId = scopeSellerId(role, sellerId);
    if (!courier.trim()) throw new AdminValidationError("Select a courier.");
    if (!trackingId.trim()) throw new AdminValidationError("Enter a tracking ID.");

    const order = readOrders().find((item) => item.id === orderId);
    if (!order) throw new AdminValidationError("Order not found.");
    if (order.orderStatus !== "packed") {
      throw new AdminValidationError("Only packed orders can be shipped.");
    }
    if (scopedSellerId && !orderBelongsToSeller(order, scopedSellerId)) {
      throw new AdminPermissionError();
    }

    const estimatedDelivery = new Date();
    estimatedDelivery.setDate(estimatedDelivery.getDate() + 4);

    const updated = await orderRepository.updateOrderStatus(orderId, "shipped", {
      tracking: {
        courier: courier.trim(),
        trackingId: trackingId.trim(),
        trackingUrl: trackingUrl?.trim() || undefined,
        estimatedDelivery: estimatedDelivery.toISOString(),
      },
    });
    return scopedSellerId ? scopeOrderForSeller(updated, scopedSellerId) : updated;
  }

  async verifyPayment(
    role: AdminRole,
    sellerId: string | undefined,
    orderId: string,
    reference: string
  ): Promise<Order> {
    if (isSupabaseMode()) {
      requireAdmin(role);
      const { verifyAdminPayment } = await supabaseCommerceAdmin();
      return verifyAdminPayment(orderId, reference);
    }
    requireAdmin(role);
    void sellerId;
    if (!reference.trim()) throw new AdminValidationError("Payment reference is required.");
    const order = readOrders().find((item) => item.id === orderId);
    if (!order) throw new AdminValidationError("Order not found.");
    if (!canVerifyPayment(order, role)) {
      throw new AdminValidationError("This payment is not awaiting verification.");
    }

    return orderRepository.updateOrderStatus(orderId, "confirmed", {
      paymentStatus: "paid",
      paymentReference: reference.trim(),
    });
  }

  async refundPayment(
    role: AdminRole,
    sellerId: string | undefined,
    orderId: string,
    reason: string
  ): Promise<Order> {
    if (isSupabaseMode()) {
      requireAdmin(role);
      const { refundAdminPayment } = await supabaseCommerceAdmin();
      return refundAdminPayment(orderId, reason);
    }
    requireAdmin(role);
    void sellerId;
    if (!reason.trim()) throw new AdminValidationError("Refund reason is required.");
    const order = readOrders().find((item) => item.id === orderId);
    if (!order) throw new AdminValidationError("Order not found.");
    if (!canRefundPayment(order, role)) {
      throw new AdminValidationError("This order is not eligible for a refund.");
    }

    const updated = await orderRepository.updatePaymentStatus(orderId, {
      paymentStatus: "refunded",
      orderStatus: order.orderStatus,
    });

    const all = readOrders();
    const index = all.findIndex((item) => item.id === orderId);
    if (index !== -1) {
      all[index] = {
        ...updated,
        statusHistory: [
          ...updated.statusHistory,
          {
            status: updated.orderStatus,
            timestamp: new Date().toISOString(),
            note: `Refund processed: ${reason.trim()}`,
          },
        ],
      };
      writeOrders(all);
      return all[index];
    }
    return updated;
  }

  // ----------------------------------------------------------------- products
  async listProducts(
    role: AdminRole,
    sellerId: string | undefined,
    filters: AdminProductFilters = {}
  ): Promise<PaginatedAdminProducts> {
    if (isSupabaseMode()) {
      const { listAdminProducts } = await supabaseAdmin();
      return listAdminProducts(role, sellerId, filters);
    }
    await delay(120);
    const scopedSellerId = scopeSellerId(role, sellerId, filters.sellerId);
    const page = Math.max(1, filters.page || 1);
    const limit = Math.max(1, filters.limit || 10);
    const status = filters.status || "all";

    let products = getProductsStore().filter(
      (product) => !scopedSellerId || product.sellerId === scopedSellerId
    );

    if (status !== "archived" && status !== "all") {
      products = products.filter((product) => !product.isArchived);
    }
    if (status === "archived") products = products.filter((product) => product.isArchived);
    if (status === "active") {
      products = products.filter(
        (product) => !product.isArchived && product.isActive !== false
      );
    }
    if (status === "inactive") {
      products = products.filter(
        (product) => !product.isArchived && product.isActive === false
      );
    }
    if (status === "out_of_stock") {
      products = products.filter(
        (product) => !product.isArchived && product.stock <= 0
      );
    }
    if (filters.categoryId) {
      products = products.filter((product) => product.categoryId === filters.categoryId);
    }
    if (filters.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      products = products.filter(
        (product) =>
          product.title.toLowerCase().includes(q) ||
          product.slug.toLowerCase().includes(q) ||
          product.sellerName.toLowerCase().includes(q) ||
          product.category.toLowerCase().includes(q)
      );
    }

    products.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    const total = products.length;
    const start = (page - 1) * limit;

    return {
      products: products.slice(start, start + limit),
      total,
      page,
      limit,
      hasMore: start + limit < total,
    };
  }

  async getProduct(
    role: AdminRole,
    sellerId: string | undefined,
    productId: string
  ): Promise<Product | null> {
    if (isSupabaseMode()) {
      const { getAdminProduct } = await supabaseAdmin();
      return getAdminProduct(role, sellerId, productId);
    }
    await delay(80);
    const product = getProductsStore().find((item) => item.id === productId) || null;
    if (!product) return null;
    if (!ownsProduct(role, sellerId, product)) return null;
    return product;
  }

  async saveProduct(
    role: AdminRole,
    sellerId: string | undefined,
    input: AdminProductInput,
    productId?: string
  ): Promise<Product> {
    if (isSupabaseMode()) {
      void sellerId;
      const { saveProductAction } = await supabaseActions();
      return saveProductAction(input, productId);
    }
    await delay(200);
    const scopedSellerId = scopeSellerId(role, sellerId);
    const products = getProductsStore();
    const existing = productId
      ? products.find((product) => product.id === productId)
      : undefined;

    if (productId && !existing) throw new AdminValidationError("Product not found.");
    if (existing && !ownsProduct(role, sellerId, existing)) {
      throw new AdminPermissionError();
    }

    const targetSellerId = scopedSellerId || input.sellerId;
    if (!targetSellerId) throw new AdminValidationError("Select a seller.");
    const seller = getSellerAccounts().find((item) => item.sellerId === targetSellerId);
    if (!seller) throw new AdminValidationError("Selected seller was not found.");

    const title = input.title.trim();
    if (title.length < 3) throw new AdminValidationError("Title must be at least 3 characters.");

    const slug = input.slug.trim().toLowerCase();
    const slugError = validateSlugFormat(slug);
    if (slugError) throw new AdminValidationError(slugError);
    if (isSlugTaken(slug, products, productId)) {
      throw new AdminValidationError("That slug is already used by another product.");
    }

    const pricing = validateProductPricing(Number(input.price), Number(input.mrp));
    if (!pricing.valid) throw new AdminValidationError(pricing.error || "Invalid pricing.");

    const category = getCategoriesStore().find(
      (item) => item.id === input.categoryId
    );
    if (!category) throw new AdminValidationError("Select a category.");

    const stock = Math.max(0, Math.floor(Number(input.stock) || 0));
    const now = new Date().toISOString();
    const base: Product = {
      id: existing?.id || makeId("prod"),
      sellerId: targetSellerId,
      sellerName: seller.displayName,
      title,
      slug,
      description: input.description.trim(),
      category: category.name,
      categoryId: category.id,
      categorySlug: category.slug,
      price: Math.round(Number(input.price)),
      mrp: Math.round(Number(input.mrp)),
      discountPercent: pricing.discountPercent,
      images: normalizeImageAssets(input.images),
      stock,
      stockQuantity: stock,
      inStock: stock > 0,
      isNew: Boolean(input.isNew),
      isBestseller: Boolean(input.isBestseller),
      isFeatured: Boolean(input.isFeatured),
      isActive: input.isActive !== false,
      isArchived: existing?.isArchived || false,
      lowStockThreshold:
        input.lowStockThreshold !== undefined
          ? Math.max(0, Math.floor(Number(input.lowStockThreshold)))
          : existing?.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD,
      tags: existing?.tags || [],
      rating: existing?.rating ?? 0,
      reviewCount: existing?.reviewCount ?? 0,
      highlights: input.highlights?.map((item) => item.trim()).filter(Boolean) || [],
      specifications:
        input.specifications
          ?.map((item) => ({ label: item.label.trim(), value: item.value.trim() }))
          .filter((item) => item.label && item.value) || [],
      shippingNote: existing?.shippingNote,
      returnNote: existing?.returnNote,
      weightGrams: Math.max(
        1,
        Math.round(Number(input.weightGrams) || existing?.weightGrams || 300)
      ),
      lengthCm: Math.max(
        1,
        Math.round(Number(input.lengthCm) || existing?.lengthCm || 15)
      ),
      widthCm: Math.max(
        1,
        Math.round(Number(input.widthCm) || existing?.widthCm || 12)
      ),
      heightCm: Math.max(
        1,
        Math.round(Number(input.heightCm) || existing?.heightCm || 8)
      ),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    const next = existing
      ? products.map((product) => (product.id === existing.id ? base : product))
      : [base, ...products];
    writeCollection(STORAGE_KEYS.products, next, "products");
    return base;
  }

  async archiveProduct(
    role: AdminRole,
    sellerId: string | undefined,
    productId: string
  ): Promise<void> {
    if (isSupabaseMode()) {
      void role;
      void sellerId;
      const { archiveProductAction } = await supabaseActions();
      return archiveProductAction(productId);
    }
    const product = await this.getProduct(role, sellerId, productId);
    if (!product) throw new AdminValidationError("Product not found.");
    const products = getProductsStore().map((item) =>
      item.id === productId
        ? {
            ...item,
            isArchived: true,
            isActive: false,
            archivedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }
        : item
    );
    writeCollection(STORAGE_KEYS.products, products, "products");
  }

  async setProductsActive(
    role: AdminRole,
    sellerId: string | undefined,
    productIds: string[],
    active: boolean
  ): Promise<number> {
    if (isSupabaseMode()) {
      void role;
      void sellerId;
      const { setProductsActiveAction } = await supabaseActions();
      return setProductsActiveAction(productIds, active);
    }
    const scopedSellerId = scopeSellerId(role, sellerId);
    const idSet = new Set(productIds);
    let changed = 0;
    const products = getProductsStore().map((product) => {
      if (!idSet.has(product.id) || product.isArchived) return product;
      if (scopedSellerId && product.sellerId !== scopedSellerId) return product;
      changed += 1;
      return { ...product, isActive: active, updatedAt: new Date().toISOString() };
    });
    writeCollection(STORAGE_KEYS.products, products, "products");
    return changed;
  }

  async updateStock(
    role: AdminRole,
    sellerId: string | undefined,
    productId: string,
    stock: number
  ): Promise<Product> {
    if (isSupabaseMode()) {
      void role;
      void sellerId;
      const { updateStockAction } = await supabaseActions();
      return updateStockAction(productId, stock);
    }
    const product = await this.getProduct(role, sellerId, productId);
    if (!product) throw new AdminValidationError("Product not found.");
    const nextStock = Math.max(0, Math.floor(stock));
    const products = getProductsStore().map((item) =>
      item.id === productId
        ? {
            ...item,
            stock: nextStock,
            stockQuantity: nextStock,
            inStock: nextStock > 0,
            updatedAt: new Date().toISOString(),
          }
        : item
    );
    writeCollection(STORAGE_KEYS.products, products, "products");
    return products.find((item) => item.id === productId)!;
  }

  // --------------------------------------------------------------- categories
  async listCategories(role: AdminRole): Promise<CategoryWithCount[]> {
    requireAdmin(role);
    if (isSupabaseMode()) {
      const { listAdminCategories } = await supabaseAdmin();
      return listAdminCategories();
    }
    await delay(80);
    const products = getProductsStore();
    return getCategoriesStore()
      .map((category) => ({
        ...category,
        productCount: products.filter(
          (product) => product.categoryId === category.id && !product.isArchived
        ).length,
      }))
      .sort((a, b) => a.displayOrder - b.displayOrder);
  }

  async saveCategory(
    role: AdminRole,
    sellerId: string | undefined,
    input: CategoryInput,
    categoryId?: string
  ): Promise<Category> {
    requireAdmin(role);
    void sellerId;
    if (isSupabaseMode()) {
      const { saveCategoryAction } = await supabaseActions();
      return saveCategoryAction(input, categoryId);
    }
    const categories = getCategoriesStore();
    const existing = categoryId
      ? categories.find((category) => category.id === categoryId)
      : undefined;
    if (categoryId && !existing) throw new AdminValidationError("Category not found.");

    const name = input.name.trim();
    if (name.length < 2) throw new AdminValidationError("Category name is required.");
    const slug = input.slug.trim().toLowerCase();
    const slugError = validateSlugFormat(slug);
    if (slugError) throw new AdminValidationError(slugError);
    if (
      categories.some(
        (category) =>
          category.slug.toLowerCase() === slug && category.id !== categoryId
      )
    ) {
      throw new AdminValidationError("That category slug is already in use.");
    }

    const category: Category = {
      id: existing?.id || makeId("cat"),
      name,
      slug,
      description: input.description?.trim(),
      iconName: input.iconName || existing?.iconName || "Gift",
      colorTheme: input.colorTheme || existing?.colorTheme || "from-amber-100 to-orange-50",
      imageUrl:
        input.imageUrl !== undefined
          ? input.imageUrl?.trim() || undefined
          : existing?.imageUrl,
      imageFileId:
        input.imageUrl !== undefined
          ? input.imageFileId ?? null
          : existing?.imageFileId ?? null,
      displayOrder:
        existing?.displayOrder ??
        Math.max(0, ...categories.map((item) => item.displayOrder)) + 1,
      isActive: input.isActive !== undefined ? input.isActive : existing?.isActive ?? true,
      isPopular:
        input.isPopular !== undefined ? input.isPopular : existing?.isPopular ?? false,
    };

    const next = existing
      ? categories.map((item) => (item.id === existing.id ? category : item))
      : [...categories, category];
    writeCollection(STORAGE_KEYS.categories, next, "categories");
    return category;
  }

  async setCategoryActive(
    role: AdminRole,
    sellerId: string | undefined,
    categoryId: string,
    active: boolean
  ): Promise<void> {
    requireAdmin(role);
    void sellerId;
    if (isSupabaseMode()) {
      const { setCategoryActiveAction } = await supabaseActions();
      return setCategoryActiveAction(categoryId, active);
    }
    const categories = getCategoriesStore().map((category) =>
      category.id === categoryId ? { ...category, isActive: active } : category
    );
    writeCollection(STORAGE_KEYS.categories, categories, "categories");
  }

  async reorderCategories(
    role: AdminRole,
    sellerId: string | undefined,
    orderedIds: string[]
  ): Promise<void> {
    requireAdmin(role);
    void sellerId;
    if (isSupabaseMode()) {
      const { reorderCategoriesAction } = await supabaseActions();
      return reorderCategoriesAction(orderedIds);
    }
    const categories = getCategoriesStore().map((category) => {
      const index = orderedIds.indexOf(category.id);
      return index === -1 ? category : { ...category, displayOrder: index + 1 };
    });
    writeCollection(STORAGE_KEYS.categories, categories, "categories");
  }

  async deleteCategory(
    role: AdminRole,
    sellerId: string | undefined,
    categoryId: string
  ): Promise<void> {
    requireAdmin(role);
    void sellerId;
    if (isSupabaseMode()) {
      const { deleteCategoryAction } = await supabaseActions();
      return deleteCategoryAction(categoryId);
    }
    const check = canDeleteCategory(categoryId, getProductsStore());
    if (!check.allowed) {
      throw new AdminValidationError(
        `This category has ${check.productCount} product${
          check.productCount === 1 ? "" : "s"
        }. Move or archive them before deleting.`
      );
    }
    writeCollection(
      STORAGE_KEYS.categories,
      getCategoriesStore().filter((category) => category.id !== categoryId),
      "categories"
    );
  }

  // ------------------------------------------------------------------ banners
  async listBanners(role: AdminRole): Promise<BannerSlide[]> {
    requireAdmin(role);
    if (isSupabaseMode()) {
      const { listAdminBanners } = await supabaseAdmin();
      return listAdminBanners();
    }
    await delay(80);
    return getBannersStore().sort(
      (a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)
    );
  }

  async saveBanner(
    role: AdminRole,
    sellerId: string | undefined,
    input: BannerInput,
    bannerId?: string
  ): Promise<BannerSlide> {
    requireAdmin(role);
    void sellerId;
    if (isSupabaseMode()) {
      const { saveBannerAction } = await supabaseActions();
      return saveBannerAction(input, bannerId);
    }
    const banners = getBannersStore();
    const existing = bannerId ? banners.find((banner) => banner.id === bannerId) : undefined;
    if (bannerId && !existing) throw new AdminValidationError("Banner not found.");
    if (!input.title.trim()) throw new AdminValidationError("Banner title is required.");
    if (!input.subtitle.trim()) throw new AdminValidationError("Banner subtitle is required.");
    if (!input.ctaText.trim() || !input.ctaLink.trim()) {
      throw new AdminValidationError("CTA text and link are required.");
    }

    const banner: BannerSlide = {
      id: existing?.id || makeId("banner"),
      badge: input.badge?.trim(),
      title: input.title.trim(),
      subtitle: input.subtitle.trim(),
      ctaText: input.ctaText.trim(),
      ctaLink: input.ctaLink.trim(),
      bgGradient: input.bgGradient,
      patternType: input.patternType,
      imageUrl:
        input.imageUrl !== undefined
          ? input.imageUrl.trim() || undefined
          : existing?.imageUrl,
      imageFileId:
        input.imageUrl !== undefined
          ? input.imageFileId ?? null
          : existing?.imageFileId ?? null,
      isActive: input.isActive !== undefined ? input.isActive : existing?.isActive ?? true,
      displayOrder:
        existing?.displayOrder ?? Math.max(0, ...banners.map((item) => item.displayOrder ?? 0)) + 1,
    };

    const next = existing
      ? banners.map((item) => (item.id === existing.id ? banner : item))
      : [...banners, banner];
    writeCollection(STORAGE_KEYS.banners, next, "banners");
    return banner;
  }

  async setBannerActive(
    role: AdminRole,
    sellerId: string | undefined,
    bannerId: string,
    active: boolean
  ): Promise<void> {
    requireAdmin(role);
    void sellerId;
    if (isSupabaseMode()) {
      const { setBannerActiveAction } = await supabaseActions();
      return setBannerActiveAction(bannerId, active);
    }
    writeCollection(
      STORAGE_KEYS.banners,
      getBannersStore().map((banner) =>
        banner.id === bannerId ? { ...banner, isActive: active } : banner
      ),
      "banners"
    );
  }

  async reorderBanners(
    role: AdminRole,
    sellerId: string | undefined,
    orderedIds: string[]
  ): Promise<void> {
    requireAdmin(role);
    void sellerId;
    if (isSupabaseMode()) {
      const { reorderBannersAction } = await supabaseActions();
      return reorderBannersAction(orderedIds);
    }
    const banners = getBannersStore().map((banner) => {
      const index = orderedIds.indexOf(banner.id);
      return index === -1 ? banner : { ...banner, displayOrder: index + 1 };
    });
    writeCollection(STORAGE_KEYS.banners, banners, "banners");
  }

  async deleteBanner(
    role: AdminRole,
    sellerId: string | undefined,
    bannerId: string
  ): Promise<void> {
    requireAdmin(role);
    void sellerId;
    if (isSupabaseMode()) {
      const { deleteBannerAction } = await supabaseActions();
      return deleteBannerAction(bannerId);
    }
    writeCollection(
      STORAGE_KEYS.banners,
      getBannersStore().filter((banner) => banner.id !== bannerId),
      "banners"
    );
  }

  // ------------------------------------------------------------------ reviews
  async listReviews(
    role: AdminRole,
    sellerId: string | undefined,
    filters: AdminReviewFilters = {}
  ): Promise<PaginatedAdminReviews> {
    if (isSupabaseMode()) {
      const { listAdminReviews } = await supabaseAdmin();
      return listAdminReviews(role, sellerId, filters);
    }
    await delay(120);
    const scopedSellerId = scopeSellerId(role, sellerId, filters.sellerId);
    const products = getProductsStore();
    const productMap = new Map(products.map((product) => [product.id, product]));
    const allowedProductIds = scopedSellerId
      ? new Set(
          products
            .filter((product) => product.sellerId === scopedSellerId)
            .map((product) => product.id)
        )
      : undefined;

    let reviews = getReviewsStore().filter(
      (review) => !allowedProductIds || allowedProductIds.has(review.productId)
    );
    if (filters.rating) reviews = reviews.filter((review) => review.rating === filters.rating);
    if (filters.productId) {
      reviews = reviews.filter((review) => review.productId === filters.productId);
    }
    if (filters.visibility === "hidden") {
      reviews = reviews.filter((review) => review.isHidden);
    } else if (filters.visibility === "visible") {
      reviews = reviews.filter((review) => !review.isHidden);
    }

    reviews.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    const total = reviews.length;
    const page = Math.max(1, filters.page || 1);
    const limit = Math.max(1, filters.limit || 10);
    const start = (page - 1) * limit;

    const rows: AdminReviewRow[] = reviews.slice(start, start + limit).map((review) => {
      const product = productMap.get(review.productId);
      return {
        ...review,
        productTitle: product?.title || "Deleted product",
        sellerId: product?.sellerId || "",
        sellerName: product?.sellerName || "",
      };
    });

    return { reviews: rows, total, page, limit, hasMore: start + limit < total };
  }

  async setReviewHidden(
    role: AdminRole,
    sellerId: string | undefined,
    reviewId: string,
    hidden: boolean
  ): Promise<void> {
    if (isSupabaseMode()) {
      void sellerId;
      const { setReviewHiddenAction } = await supabaseActions();
      return setReviewHiddenAction(reviewId, hidden);
    }
    const review = getReviewsStore().find((item) => item.id === reviewId);
    if (!review) throw new AdminValidationError("Review not found.");
    const product = getProductsStore().find((item) => item.id === review.productId);
    if (!product) throw new AdminValidationError("Product not found.");
    if (role === "seller") {
      const scopedSellerId = requireSellerId(role, sellerId);
      if (product.sellerId !== scopedSellerId) throw new AdminPermissionError();
      throw new AdminPermissionError("Sellers cannot hide reviews.");
    }

    const reviews = getReviewsStore().map((item) =>
      item.id === reviewId
        ? {
            ...item,
            isHidden: hidden,
            hiddenAt: hidden ? new Date().toISOString() : undefined,
          }
        : item
    );
    writeCollection(STORAGE_KEYS.reviews, reviews, "reviews");
    recalculateProductReviewStats(review.productId);
  }

  // ----------------------------------------------------------------- earnings
  async getEarnings(
    role: AdminRole,
    sellerId: string | undefined,
    filters: AdminEarningsFilters = {}
  ): Promise<EarningsData> {
    if (isSupabaseMode()) {
      const { getAdminEarnings } = await supabaseCommerceAdmin();
      return getAdminEarnings(role, sellerId, filters);
    }
    await delay(140);
    const scopedSellerId = scopeSellerId(role, sellerId, filters.sellerId);
    const settings = getSettingsSync();
    const sellers = getSellerAccounts();
    const orders = readOrders().filter((order) => order.orderStatus === "delivered");
    const payouts = getPayoutsStore();

    const summaryTotals = calculateEarningsTotals(
      orders,
      scopedSellerId,
      settings.payoutHoldDays
    );
    const summarySeller = scopedSellerId
      ? sellers.find((seller) => seller.sellerId === scopedSellerId)
      : undefined;

    const ledger: EarningsLedgerRow[] = [];
    // Mock shipments live in localStorage; courier charges are shown in the
    // ledger's "Shipping cost" column (informational only, 8E).
    const shippingByOrder = new Map<string, number>();
    try {
      const { MockShipmentStore } = await import("@/lib/shipping/mockShipmentStore");
      const shipmentStore = new MockShipmentStore("craftly.mock.shipments");
      for (const order of orders) {
        const shipments = await shipmentStore.listShipmentsForOrder(order.id);
        const newest = shipments[shipments.length - 1];
        shippingByOrder.set(order.id, newest?.courierCharge ?? 0);
      }
    } catch {
      // No shipments recorded → every row shows 0.
    }
    for (const order of orders) {
      if (filters.range && filters.range !== "all" && !isInRange(order.createdAt, filters.range)) {
        continue;
      }
      const sellerGroups = new Map<string, typeof order.items>();
      for (const item of order.items) {
        if (scopedSellerId && item.sellerId !== scopedSellerId) continue;
        const group = sellerGroups.get(item.sellerId) || [];
        group.push(item);
        sellerGroups.set(item.sellerId, group);
      }

      for (const [itemSellerId, items] of sellerGroups) {
        const grossSales = items.reduce((total, item) => total + item.itemTotal, 0);
        const commission = items.reduce(
          (total, item) => total + item.platformCommission,
          0
        );
        const netEarnings = items.reduce((total, item) => total + item.sellerEarning, 0);
        const paid = items.every((item) => item.payoutStatus === "paid");
        const eligible = isPayoutEligible(order, settings.payoutHoldDays);
        const payout = payouts.find(
          (record) =>
            record.sellerId === itemSellerId &&
            record.orderIds.includes(order.id)
        );

        ledger.push({
          orderId: order.id,
          orderNumber: order.orderNumber,
          orderStatus: order.orderStatus,
          deliveredAt: getDeliveredAt(order),
          productTitle:
            items.length === 1 ? items[0].title : `${items[0].title} + ${items.length - 1} more`,
          itemIds: items.map((item) => item.id),
          grossSales,
          commission,
          netEarnings,
          shippingCost: shippingByOrder.get(order.id) ?? 0,
          payoutStatus: paid ? "paid" : "pending",
          payoutId: payout?.id,
          eligible,
          eligibleOn: getPayoutEligibleOn(order, settings.payoutHoldDays),
        });
      }
    }

    const filteredLedger = ledger.filter((row) => {
      if (filters.status === "paid") return row.payoutStatus === "paid";
      if (filters.status === "pending") return row.payoutStatus === "pending";
      if (filters.status === "eligible") return row.payoutStatus === "pending" && row.eligible;
      return true;
    });

    const page = Math.max(1, filters.page || 1);
    const limit = Math.max(1, filters.limit || 10);
    const start = (page - 1) * limit;

    const sellerRows =
      role === "admin"
        ? sellers.map((seller) =>
            toSellerSummary(seller, getProductsStore(), readOrders(), settings.payoutHoldDays)
          )
        : [];

    return {
      summary: {
        sellerId: scopedSellerId || undefined,
        sellerName: summarySeller?.displayName || (scopedSellerId ? "Seller" : "All sellers"),
        grossSales: summaryTotals.grossSales,
        commissionDeducted: summaryTotals.commissionDeducted,
        netEarnings: summaryTotals.netEarnings,
        eligiblePayout: summaryTotals.eligiblePayout,
        pendingPayout: summaryTotals.pendingPayout,
        paidOut: summaryTotals.paidOut,
        payoutHistory: payouts
          .filter((record) => !scopedSellerId || record.sellerId === scopedSellerId)
          .sort((a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime()),
      },
      sellers: sellerRows,
      ledger: filteredLedger.slice(start, start + limit),
      totalLedger: filteredLedger.length,
      page,
      limit,
      hasMore: start + limit < filteredLedger.length,
    };
  }

  async markPayoutPaid(
    role: AdminRole,
    sellerId: string | undefined,
    targetSellerId: string,
    orderIds: string[],
    reference: string,
    paidAt: string
  ): Promise<PayoutRecord> {
    if (isSupabaseMode()) {
      requireAdmin(role);
      const { markAdminPayoutPaid } = await supabaseCommerceAdmin();
      return markAdminPayoutPaid(targetSellerId, orderIds, reference, paidAt);
    }
    requireAdmin(role);
    void sellerId;
    if (!targetSellerId) throw new AdminValidationError("Select a seller.");
    if (!reference.trim()) throw new AdminValidationError("Payout reference is required.");
    if (!paidAt) throw new AdminValidationError("Payment date is required.");
    if (orderIds.length === 0) throw new AdminValidationError("No eligible orders selected.");

    const settings = getSettingsSync();
    const sellers = getSellerAccounts();
    const seller = sellers.find((item) => item.sellerId === targetSellerId);
    if (!seller) throw new AdminValidationError("Seller not found.");

    const orders = readOrders();
    const orderIdSet = new Set(orderIds);
    const itemIds: string[] = [];
    let amount = 0;

    for (const order of orders) {
      if (!orderIdSet.has(order.id)) continue;
      if (!isPayoutEligible(order, settings.payoutHoldDays)) {
        throw new AdminValidationError(
          `${order.orderNumber} is still in its payout hold period.`
        );
      }
      for (const item of order.items) {
        if (item.sellerId !== targetSellerId || item.payoutStatus === "paid") continue;
        itemIds.push(item.id);
        amount += item.sellerEarning;
      }
    }

    if (amount <= 0 || itemIds.length === 0) {
      throw new AdminValidationError("There is no unpaid eligible amount for this seller.");
    }

    const payout: PayoutRecord = {
      id: makeId("payout"),
      sellerId: targetSellerId,
      sellerName: seller.displayName,
      amount,
      orderIds: [...new Set(orderIds)],
      reference: reference.trim(),
      paidAt,
      createdAt: new Date().toISOString(),
    };

    const itemIdSet = new Set(itemIds);
    const nextOrders = orders.map((order) => {
      if (!orderIdSet.has(order.id)) return order;
      const items = order.items.map((item) =>
        itemIdSet.has(item.id) ? { ...item, payoutStatus: "paid" as const } : item
      );
      return {
        ...order,
        items,
        payoutStatus: items.every((item) => item.payoutStatus === "paid")
          ? ("paid" as const)
          : ("pending" as const),
        updatedAt: new Date().toISOString(),
      };
    });

    writeOrders(nextOrders);
    writeCollection(STORAGE_KEYS.payouts, [payout, ...getPayoutsStore()], "payouts");
    return payout;
  }

  // ------------------------------------------------------------------ sellers
  async listSellerAccounts(role: AdminRole): Promise<AdminSeller[]> {
    if (isSupabaseMode()) {
      const context = await import("@/lib/supabase/client").then((m) =>
        m.getSupabaseBrowserClient()
      );
      const { listAdminSellerAccounts } = await supabaseAdmin();
      // Sellers see only their own row; admins see everyone.
      if (role === "seller") {
        const {
          data: { user },
        } = await context.auth.getUser();
        if (!user) return [];
        const { data: profile } = await context
          .from("profiles")
          .select("role")
          .eq("id", user.id)
          .maybeSingle();
        if (profile?.role !== "seller") return [];
        const { data: ownSeller } = await context
          .from("sellers")
          .select("id")
          .eq("profile_id", user.id)
          .maybeSingle();
        return listAdminSellerAccounts(role, ownSeller?.id);
      }
      return listAdminSellerAccounts(role);
    }
    requireAdmin(role);
    await delay(80);
    return getSellerAccounts();
  }

  async listSellers(role: AdminRole): Promise<SellerSummaryRow[]> {
    if (isSupabaseMode()) {
      requireAdmin(role);
      const { listAdminSellerSummaries } = await supabaseCommerceAdmin();
      return listAdminSellerSummaries(role);
    }
    requireAdmin(role);
    await delay(100);
    const settings = getSettingsSync();
    const products = getProductsStore();
    const orders = readOrders();
    return getSellerAccounts().map((seller) =>
      toSellerSummary(seller, products, orders, settings.payoutHoldDays)
    );
  }

  async saveSeller(
    role: AdminRole,
    sellerId: string | undefined,
    input: SellerInput,
    targetSellerId?: string
  ): Promise<AdminSeller> {
    if (isSupabaseMode()) {
      requireAdmin(role);
      const { saveAdminSeller } = await supabaseCommerceAdmin();
      return saveAdminSeller(role, input, targetSellerId);
    }
    requireAdmin(role);
    void sellerId;
    const sellers = getSellerAccounts();
    const existing = targetSellerId
      ? sellers.find((seller) => seller.sellerId === targetSellerId)
      : undefined;
    if (targetSellerId && !existing) throw new AdminValidationError("Seller not found.");

    const displayName = input.displayName.trim();
    const email = input.email.trim().toLowerCase();
    if (displayName.length < 2) throw new AdminValidationError("Seller name is required.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AdminValidationError("Enter a valid email address.");
    }
    if (
      sellers.some(
        (seller) =>
          seller.email.toLowerCase() === email &&
          seller.sellerId !== targetSellerId
      )
    ) {
      throw new AdminValidationError("Another seller already uses that email.");
    }

    const seller: AdminSeller = {
      id: existing?.id || makeId("seller_account"),
      sellerId:
        existing?.sellerId ||
        `seller_${displayName.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")}`,
      displayName,
      email,
      phone: input.phone?.trim(),
      businessName: input.businessName?.trim() || displayName,
      city: input.city?.trim(),
      state: input.state?.trim(),
      payoutUpiId: input.payoutUpiId?.trim(),
      payoutBankDetails: input.payoutBankDetails,
      pickupLocationName: input.pickupLocationName?.trim() || null,
      razorpayLinkedAccountId: input.razorpayLinkedAccountId?.trim() || null,
      isActive: input.isActive !== false,
      joinedAt: existing?.joinedAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const next = existing
      ? sellers.map((item) => (item.sellerId === existing.sellerId ? seller : item))
      : [...sellers, seller];
    writeCollection(STORAGE_KEYS.sellers, next, "sellers");
    return seller;
  }

  // ----------------------------------------------------------------- settings
  async getSettings(role: AdminRole): Promise<AdminSettings> {
    requireAdmin(role);
    if (isSupabaseMode()) {
      return settingsRepository.get();
    }
    await delay(80);
    return getSettingsSync();
  }

  async updateSettings(
    role: AdminRole,
    sellerId: string | undefined,
    settings: AdminSettings
  ): Promise<AdminSettings> {
    requireAdmin(role);
    void sellerId;
    if (settings.freeDeliveryThreshold < 0) {
      throw new AdminValidationError("Free delivery threshold cannot be negative.");
    }
    if (settings.flatDeliveryFee < 0 || settings.platformFee < 0) {
      throw new AdminValidationError("Fees cannot be negative.");
    }
    if (settings.commissionRate < 0 || settings.commissionRate > 0.5) {
      throw new AdminValidationError("Commission must be between 0% and 50%.");
    }
    if (settings.payoutHoldDays < 0 || settings.payoutHoldDays > 60) {
      throw new AdminValidationError("Payout hold must be between 0 and 60 days.");
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.supportEmail)) {
      throw new AdminValidationError("Enter a valid support email.");
    }
    if (!settings.announcement.text.trim()) {
      throw new AdminValidationError("Announcement text cannot be empty.");
    }
    return settingsRepository.update(settings);
  }

  async resetSettings(role: AdminRole): Promise<AdminSettings> {
    requireAdmin(role);
    return settingsRepository.update(DEFAULT_ADMIN_SETTINGS);
  }

  // -------------------------------------------------------------------- misc
  getSettingsSyncForOrders(): AdminSettings {
    // Orders still use local mock state in Phase 8A, so this synchronous
    // helper keeps returning the local/default settings.
    return getSettingsSync();
  }
}

export const adminRepository = new AdminRepository();
