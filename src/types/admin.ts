import type {
  BannerSlide,
  Category,
  Order,
  OrderStatus,
  Product,
  Review,
} from "./index";

/** Admin panel role. Customers never receive an admin role. */
export type AdminRole = "admin" | "seller";

/** Resolved admin/seller identity used throughout the admin panel. */
export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  sellerId?: string;
  displayName?: string;
}

/** Date range filters used on dashboard and reports. */
export type DateRangeFilter = "today" | "7d" | "30d" | "all";

export interface SalesDataPoint {
  /** YYYY-MM-DD */
  date: string;
  label: string;
  orders: number;
  revenue: number;
}

export interface TopProductSummary {
  productId: string;
  title: string;
  sellerId: string;
  sellerName: string;
  quantitySold: number;
  revenue: number;
}

export interface DashboardStats {
  orders: number;
  revenue: number;
  needsAction: number;
  lowStock: number;
  commissionEarned: number;
  pendingPayout: number;
}

export interface AttentionItem {
  type: "payment_verification" | "to_pack" | "to_ship" | "low_stock";
  count: number;
  label: string;
  description: string;
  href: string;
}

export interface DashboardData {
  range: DateRangeFilter;
  stats: DashboardStats;
  attention: AttentionItem[];
  salesSeries: SalesDataPoint[];
  topProducts: TopProductSummary[];
  recentOrders: Order[];
}

export interface AdminOrderFilters {
  search?: string;
  status?: OrderStatus | "needs_action" | "all";
  range?: DateRangeFilter;
  dateFrom?: string;
  dateTo?: string;
  sellerId?: string;
  page?: number;
  limit?: number;
}

export interface PaginatedOrders {
  orders: Order[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

export type AdminProductStatus =
  | "all"
  | "active"
  | "inactive"
  | "out_of_stock"
  | "archived";

export interface AdminProductFilters {
  search?: string;
  categoryId?: string;
  status?: AdminProductStatus;
  sellerId?: string;
  page?: number;
  limit?: number;
}

export interface PaginatedAdminProducts {
  products: Product[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface CategoryWithCount extends Category {
  productCount: number;
}

export interface AdminReviewFilters {
  rating?: number;
  productId?: string;
  sellerId?: string;
  visibility?: "all" | "visible" | "hidden";
  page?: number;
  limit?: number;
}

export interface AdminReviewRow extends Review {
  productTitle: string;
  sellerId: string;
  sellerName: string;
}

export interface PaginatedAdminReviews {
  reviews: AdminReviewRow[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

/** Seller profile managed from the admin panel. */
export interface AdminSeller {
  id: string;
  sellerId: string;
  displayName: string;
  email: string;
  phone?: string;
  businessName: string;
  city?: string;
  state?: string;
  payoutUpiId?: string;
  payoutBankDetails?: {
    accountNumber: string;
    ifscCode: string;
    beneficiaryName: string;
    bankName?: string;
  };
  /**
   * Razorpay Route linked account id (optional, admin-managed). Only used
   * when `paymentsConfig.payouts.mode === "razorpay_route"`.
   */
  razorpayLinkedAccountId?: string | null;
  /** Shiprocket pickup nickname for this seller's shipments (Phase 8E). */
  pickupLocationName?: string | null;
  isActive: boolean;
  joinedAt: string;
  updatedAt?: string;
}

export interface SellerSummaryRow {
  sellerId: string;
  displayName: string;
  email: string;
  productCount: number;
  grossSales: number;
  commission: number;
  netEarnings: number;
  pendingPayout: number;
  paidOut: number;
  isActive: boolean;
}

export interface PayoutRecord {
  id: string;
  sellerId: string;
  sellerName: string;
  amount: number;
  orderIds: string[];
  reference: string;
  paidAt: string;
  createdAt: string;
}

export interface EarningsLedgerRow {
  orderId: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  deliveredAt?: string;
  productTitle: string;
  itemIds: string[];
  grossSales: number;
  commission: number;
  netEarnings: number;
  /** Courier charge of the newest shipment — informational only (8E). */
  shippingCost?: number;
  payoutStatus: "pending" | "paid";
  payoutId?: string;
  eligible: boolean;
  eligibleOn?: string;
}

export interface SellerEarningsSummary {
  sellerId?: string;
  sellerName: string;
  grossSales: number;
  commissionDeducted: number;
  netEarnings: number;
  eligiblePayout: number;
  pendingPayout: number;
  paidOut: number;
  payoutHistory: PayoutRecord[];
}

export interface AdminEarningsFilters {
  sellerId?: string;
  status?: "all" | "pending" | "eligible" | "paid";
  range?: DateRangeFilter;
  page?: number;
  limit?: number;
}

export interface EarningsData {
  summary: SellerEarningsSummary;
  sellers: SellerSummaryRow[];
  ledger: EarningsLedgerRow[];
  totalLedger: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

/** Store settings editable by admins. Storefront reads these values. */
export interface AdminSettings {
  announcement: {
    enabled: boolean;
    text: string;
    link?: string;
  };
  freeDeliveryThreshold: number;
  flatDeliveryFee: number;
  platformFee: number;
  /** Applies to orders created after saving only. */
  commissionRate: number;
  payoutHoldDays: number;
  supportEmail: string;
  supportWhatsAppNumber: string;
}

/** One image as returned by the storage layer. */
export interface UploadedImage {
  /** Public delivery URL stored on the record. */
  url: string;
  /** ImageKit file id; absent in mock (data URL) mode. */
  fileId?: string | null;
}

export interface ImageUploadOptions {
  /**
   * Server-computed ImageKit folder (e.g. /craftly/products/{sellerId}).
   * The auth route re-verifies it; the client cannot widen it.
   */
  folder?: string;
  /** Upload progress from 0 to 100. */
  onProgress?: (percent: number) => void;
}

/**
 * Image storage abstraction: ImageKit uploads in Supabase mode, local data
 * URLs in mock mode. Phase 8C added the `fileId` result and the structured
 * delete reference so deletes can be re-verified server-side.
 */
export interface ImageStorageService {
  upload(file: File, options?: ImageUploadOptions): Promise<UploadedImage>;
  delete(ref: UploadedImage): Promise<void>;
}

export interface CsvExportOptions {
  filename: string;
  headers: string[];
  rows: (string | number)[][];
}

export interface CourierOption {
  name: string;
  trackingUrlPattern?: string;
}

export const INDIAN_COURIERS: CourierOption[] = [
  {
    name: "BlueDart Express",
    trackingUrlPattern:
      "https://www.bluedart.com/tracking/tracking.asp?trackno={trackingId}",
  },
  {
    name: "Delhivery",
    trackingUrlPattern: "https://www.delhivery.com/track/?track={trackingId}",
  },
  {
    name: "Ecom Express",
    trackingUrlPattern: "https://ecomexpress.in/tracking/{trackingId}",
  },
  {
    name: "XpressBees",
    trackingUrlPattern: "https://xpressbees.com/track/{trackingId}",
  },
  {
    name: "DTDC",
    trackingUrlPattern:
      "https://www.dtdc.in/tracking/tracking.asp?trackno={trackingId}",
  },
  {
    name: "India Post (Speed Post)",
    trackingUrlPattern:
      "https://www.indiapost.gov.in/_layouts/15/DOP.Portal.Tracking/TrackConsignment.aspx?number={trackingId}",
  },
  {
    name: "Shiprocket",
    trackingUrlPattern: "https://shiprocket.co/tracking/{trackingId}",
  },
  { name: "Other" },
];

export interface OrderActionConfig {
  action: OrderStatus;
  label: string;
  variant: "primary" | "secondary" | "outline";
  requiresConfirmation: boolean;
  confirmationMessage?: string;
  requiresInput?: "reason" | "tracking" | "utr";
}

/**
 * Returns only transitions that are valid for the order's current status and
 * the acting role. Sellers must own at least one item in the order. Payment
 * verification and refunds are deliberately excluded — those live in
 * `canVerifyPayment` / `canRefundPayment` and are admin-only.
 */
export function getAllowedOrderActions(
  order: Order,
  role: AdminRole,
  sellerId?: string
): OrderActionConfig[] {
  const isAdmin = role === "admin";
  const ownsOrder =
    !isAdmin &&
    Boolean(sellerId) &&
    order.items.some((item) => item.sellerId === sellerId);

  if (!isAdmin && !ownsOrder) return [];

  const status = order.orderStatus;
  const actions: OrderActionConfig[] = [];

  if (status === "payment_verification") {
    if (!isAdmin) return [];
    return [
      {
        action: "confirmed",
        label: "Verify payment & confirm",
        variant: "primary",
        requiresConfirmation: true,
        confirmationMessage:
          "Confirm that the UPI payment has been received? This marks the order as paid and notifies the customer.",
        requiresInput: "utr",
      },
      {
        action: "cancelled",
        label: "Cancel order",
        variant: "outline",
        requiresConfirmation: true,
        confirmationMessage:
          "Cancel this order? The customer will be notified and any received payment will need a refund.",
        requiresInput: "reason",
      },
    ];
  }

  if (status === "confirmed") {
    actions.push({
      action: "packed",
      label: "Mark as packed",
      variant: "primary",
      requiresConfirmation: false,
    });
    actions.push({
      action: "cancelled",
      label: "Cancel order",
      variant: "outline",
      requiresConfirmation: true,
      confirmationMessage:
        "Cancel this order? The customer will be notified and a refund may be required.",
      requiresInput: "reason",
    });
  }

  if (status === "packed") {
    actions.push({
      action: "shipped",
      label: "Ship order",
      variant: "primary",
      requiresConfirmation: false,
      requiresInput: "tracking",
    });
    actions.push({
      action: "cancelled",
      label: "Cancel order",
      variant: "outline",
      requiresConfirmation: true,
      confirmationMessage:
        "Cancel this order? The customer will be notified and a refund may be required.",
      requiresInput: "reason",
    });
  }

  if (status === "shipped") {
    actions.push({
      action: "out_for_delivery",
      label: "Out for delivery",
      variant: "secondary",
      requiresConfirmation: false,
    });
    actions.push({
      action: "delivered",
      label: "Mark delivered",
      variant: "secondary",
      requiresConfirmation: true,
      confirmationMessage:
        "Mark this order as delivered? The payout hold period starts now.",
    });
  }

  if (status === "out_for_delivery") {
    actions.push({
      action: "delivered",
      label: "Mark delivered",
      variant: "primary",
      requiresConfirmation: true,
      confirmationMessage:
        "Confirm delivery? The payout hold period starts now.",
    });
  }

  return actions;
}

export function canVerifyPayment(order: Order, role: AdminRole): boolean {
  return (
    role === "admin" &&
    order.orderStatus === "payment_verification" &&
    (order.paymentStatus === "verification" ||
      order.paymentStatus === "pending")
  );
}

export function canRefundPayment(order: Order, role: AdminRole): boolean {
  return (
    role === "admin" &&
    (order.paymentStatus === "paid" ||
      order.paymentStatus === "refund_pending") &&
    (order.orderStatus === "cancelled" || order.orderStatus === "delivered")
  );
}

/** Utility used by the layout and repositories. */
export function isAdmin(role: AdminRole | null | undefined): boolean {
  return role === "admin";
}

export function isSeller(role: AdminRole | null | undefined): boolean {
  return role === "seller";
}

export function assertAdmin(role: AdminRole): void {
  if (role !== "admin") {
    throw new Error("This action is restricted to platform administrators.");
  }
}

/** Type guard for storefront banner records with admin fields. */
export interface ManagedBannerSlide extends BannerSlide {
  isActive?: boolean;
  displayOrder?: number;
}
