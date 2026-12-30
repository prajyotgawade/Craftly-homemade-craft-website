import type {
  AdminEarningsFilters,
  AdminOrderFilters,
  AdminRole,
  AdminSeller,
  DashboardData,
  EarningsData,
  EarningsLedgerRow,
  PaginatedOrders,
  PayoutRecord,
  SellerSummaryRow,
} from "@/types/admin";
import type { DateRangeFilter } from "@/types/admin";
import type { Order, OrderStatus } from "@/types";
import type { Database, Json } from "@/types/database";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  loadStaffOrder,
  loadStaffOrdersByIds,
} from "@/lib/supabase/commerceRepositories";
import type { SellerInput } from "@/lib/repositories/adminRepositories";

type Db = ReturnType<typeof getSupabaseBrowserClient>;
type SellerRow = Database["public"]["Tables"]["sellers"]["Row"];

function requireRole(role: AdminRole): void {
  if (role !== "admin") {
    throw new Error("You do not have permission to perform this action.");
  }
}

function throwIfError(error: { message: string } | null): void {
  if (!error) return;
  if (/duplicate key/i.test(error.message)) {
    throw new Error("Another seller already uses that email.");
  }
  throw new Error(error.message);
}

function cleanSearch(value: string): string {
  return value.replace(/[%,()]/g, " ").trim();
}

function sellerView(role: AdminRole): "admin_orders" | "seller_orders" {
  return role === "admin" ? "admin_orders" : "seller_orders";
}

function itemView(
  role: AdminRole
): "admin_order_items" | "seller_order_items" {
  return role === "admin" ? "admin_order_items" : "seller_order_items";
}

async function matchingOrderIds(
  supabase: Db,
  view: "admin_order_items" | "seller_order_items",
  column: "title" | "seller_id",
  value: string
): Promise<string[]> {
  const { data, error } = await supabase
    .from(view)
    .select("order_id")
    .eq(column, value)
    .limit(500);
  throwIfError(error);
  return [...new Set((data || []).map((row) => row.order_id))];
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------
interface DashboardPayload {
  stats: DashboardData["stats"];
  attention: DashboardData["attention"];
  salesSeries: DashboardData["salesSeries"];
  topProducts: DashboardData["topProducts"];
  recentOrderIds: string[];
}

export async function getAdminDashboardData(
  role: AdminRole,
  sellerId: string | undefined,
  range: DateRangeFilter
): Promise<DashboardData> {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase.rpc("admin_dashboard", {
    p_range: range,
    p_seller_id: role === "seller" ? sellerId || null : null,
  });
  throwIfError(error);

  const payload = data as unknown as DashboardPayload;
  const recentOrderIds = payload?.recentOrderIds || [];
  const recentOrders = await loadStaffOrdersByIds(
    role === "admin" ? "admin" : "seller",
    recentOrderIds
  );

  return {
    range,
    stats: payload?.stats || {
      orders: 0,
      revenue: 0,
      needsAction: 0,
      lowStock: 0,
      commissionEarned: 0,
      pendingPayout: 0,
    },
    attention: (payload?.attention || []).filter((item) => item.count > 0),
    salesSeries: payload?.salesSeries || [],
    topProducts: payload?.topProducts || [],
    recentOrders,
  };
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------
export async function listAdminOrders(
  role: AdminRole,
  sellerId: string | undefined,
  filters: AdminOrderFilters = {}
): Promise<PaginatedOrders> {
  const supabase = getSupabaseBrowserClient();
  const page = Math.max(1, filters.page || 1);
  const limit = Math.max(1, filters.limit || 10);
  const start = (page - 1) * limit;
  const view = sellerView(role);
  const items = itemView(role);

  // Admin can optionally focus on one seller; a seller is always scoped by
  // the seller_orders view itself.
  let restrictedIds: string[] | null = null;
  if (role === "admin" && filters.sellerId) {
    restrictedIds = await matchingOrderIds(
      supabase,
      "admin_order_items",
      "seller_id",
      filters.sellerId
    );
    if (restrictedIds.length === 0) {
      return { orders: [], total: 0, page, limit, hasMore: false };
    }
  }

  const search = filters.search?.trim();
  let titleOrderIds: string[] = [];
  if (search) {
    const { data, error } = await supabase
      .from(items)
      .select("order_id")
      .ilike("title", `%${cleanSearch(search)}%`)
      .limit(200);
    throwIfError(error);
    titleOrderIds = [...new Set((data || []).map((row) => row.order_id))];
  }

  let query = supabase.from(view).select("*", { count: "exact" });

  if (restrictedIds) query = query.in("id", restrictedIds);

  if (filters.status && filters.status !== "all") {
    if (filters.status === "needs_action") {
      query = query.in("order_status", ["payment_verification", "confirmed", "packed"]);
    } else {
      query = query.eq("order_status", filters.status);
    }
  }

  if (filters.range && filters.range !== "all") {
    const days = filters.range === "today" ? 1 : filters.range === "7d" ? 7 : 30;
    const since = new Date();
    since.setHours(0, 0, 0, 0);
    since.setDate(since.getDate() - (days - 1));
    query = query.gte("created_at", since.toISOString());
  }
  if (filters.dateFrom) {
    query = query.gte("created_at", new Date(filters.dateFrom).toISOString());
  }
  if (filters.dateTo) {
    const end = new Date(filters.dateTo);
    end.setHours(23, 59, 59, 999);
    query = query.lte("created_at", end.toISOString());
  }

  if (search) {
    const q = cleanSearch(search);
    const parts = [
      `order_number.ilike.%${q}%`,
      `customer_name.ilike.%${q}%`,
      `customer_email.ilike.%${q}%`,
      `customer_phone.ilike.%${q}%`,
    ];
    if (titleOrderIds.length > 0) {
      parts.push(`id.in.(${titleOrderIds.slice(0, 100).join(",")})`);
    }
    query = query.or(parts.join(","));
  }

  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .range(start, start + limit - 1);
  throwIfError(error);

  const headers = data || [];
  const orders = await loadStaffOrdersByIds(
    role === "admin" ? "admin" : "seller",
    headers.map((header) => header.id)
  );
  const total = count || 0;

  return {
    orders,
    total,
    page,
    limit,
    hasMore: start + limit < total,
  };
}

export async function getAdminOrder(
  role: AdminRole,
  orderId: string
): Promise<Order | null> {
  return loadStaffOrder(role === "admin" ? "admin" : "seller", orderId);
}

export async function updateAdminOrderStatus(
  role: AdminRole,
  orderId: string,
  nextStatus: OrderStatus,
  meta: { reason?: string; note?: string } = {}
): Promise<Order> {
  const { updateOrderStatusAction } = await import("@/lib/actions/commerceActions");
  const result = await updateOrderStatusAction(orderId, nextStatus, meta);
  if (!result.ok) throw new Error(result.message);
  return (await getAdminOrder(role, orderId)) || result.data;
}

export async function shipAdminOrder(
  role: AdminRole,
  orderId: string,
  courier: string,
  trackingId: string,
  trackingUrl?: string
): Promise<Order> {
  if (!courier.trim()) throw new Error("Select a courier.");
  if (!trackingId.trim()) throw new Error("Enter a tracking ID.");

  const estimatedDelivery = new Date();
  estimatedDelivery.setDate(estimatedDelivery.getDate() + 4);

  const { updateOrderStatusAction } = await import("@/lib/actions/commerceActions");
  const result = await updateOrderStatusAction(orderId, "shipped", {
    tracking: {
      courier: courier.trim(),
      trackingId: trackingId.trim(),
      trackingUrl: trackingUrl?.trim() || undefined,
      estimatedDelivery: estimatedDelivery.toISOString(),
    },
  });
  if (!result.ok) throw new Error(result.message);
  return (await getAdminOrder(role, orderId)) || result.data;
}

export async function verifyAdminPayment(
  orderId: string,
  reference: string
): Promise<Order> {
  if (!reference.trim()) throw new Error("Payment reference is required.");
  const { updateOrderStatusAction } = await import("@/lib/actions/commerceActions");
  const result = await updateOrderStatusAction(orderId, "confirmed", {
    paymentReference: reference.trim(),
  });
  if (!result.ok) throw new Error(result.message);
  return (await loadStaffOrder("admin", orderId)) || result.data;
}

export async function refundAdminPayment(
  orderId: string,
  reason: string
): Promise<Order> {
  if (!reason.trim()) throw new Error("Refund reason is required.");
  const { refundOrderAction } = await import("@/lib/actions/commerceActions");
  const result = await refundOrderAction(orderId, reason.trim());
  if (!result.ok) throw new Error(result.message);
  return (await loadStaffOrder("admin", orderId)) || result.data;
}

// ---------------------------------------------------------------------------
// Earnings
// ---------------------------------------------------------------------------
interface EarningsPayload {
  summary: EarningsData["summary"];
  sellers: SellerSummaryRow[];
  ledger: EarningsLedgerRow[];
  totalLedger: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

export async function getAdminEarnings(
  role: AdminRole,
  sellerId: string | undefined,
  filters: AdminEarningsFilters = {}
): Promise<EarningsData> {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase.rpc("admin_earnings", {
    p_seller_id: role === "seller" ? sellerId || null : filters.sellerId || null,
    p_status: filters.status || "all",
    p_range: filters.range || "all",
    p_page: filters.page || 1,
    p_limit: filters.limit || 10,
  });
  throwIfError(error);

  const payload = data as unknown as EarningsPayload;
  return {
    summary: payload?.summary || {
      sellerName: "All sellers",
      grossSales: 0,
      commissionDeducted: 0,
      netEarnings: 0,
      eligiblePayout: 0,
      pendingPayout: 0,
      paidOut: 0,
      payoutHistory: [],
    },
    sellers: payload?.sellers || [],
    ledger: payload?.ledger || [],
    totalLedger: payload?.totalLedger || 0,
    page: payload?.page || 1,
    limit: payload?.limit || 10,
    hasMore: Boolean(payload?.hasMore),
  };
}

export async function markAdminPayoutPaid(
  targetSellerId: string,
  orderIds: string[],
  reference: string,
  paidAt: string
): Promise<PayoutRecord> {
  const { markPayoutAction } = await import("@/lib/actions/commerceActions");
  const result = await markPayoutAction(
    targetSellerId,
    orderIds,
    reference,
    paidAt
  );
  if (!result.ok) throw new Error(result.message);
  return result.data;
}

// ---------------------------------------------------------------------------
// Sellers
// ---------------------------------------------------------------------------
export async function listAdminSellerSummaries(
  role: AdminRole
): Promise<SellerSummaryRow[]> {
  requireRole(role);
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase.rpc("admin_earnings", {
    p_seller_id: null,
    p_status: "all",
    p_range: "all",
    p_page: 1,
    p_limit: 1,
  });
  throwIfError(error);
  const payload = data as unknown as EarningsPayload;
  return payload?.sellers || [];
}

function mapSellerRow(row: SellerRow): AdminSeller {
  const details =
    row.payout_details && typeof row.payout_details === "object"
      ? (row.payout_details as Record<string, unknown>)
      : {};
  const bank =
    (details.bankDetails && typeof details.bankDetails === "object"
      ? (details.bankDetails as AdminSeller["payoutBankDetails"])
      : undefined) ||
    (details.payoutBankDetails && typeof details.payoutBankDetails === "object"
      ? (details.payoutBankDetails as AdminSeller["payoutBankDetails"])
      : undefined);

  return {
    id: row.id,
    sellerId: row.id,
    displayName: row.display_name,
    email: row.email,
    phone: row.phone || undefined,
    businessName: row.business_name || row.display_name,
    city: row.city || undefined,
    state: row.state || undefined,
    payoutUpiId:
      typeof details.upiId === "string"
        ? details.upiId
        : typeof details.payoutUpiId === "string"
          ? details.payoutUpiId
          : undefined,
    payoutBankDetails: bank,
    razorpayLinkedAccountId: row.razorpay_linked_account_id ?? null,
    pickupLocationName: row.pickup_location_name ?? null,
    isActive: row.is_active,
    joinedAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function saveAdminSeller(
  role: AdminRole,
  input: SellerInput,
  targetSellerId?: string
): Promise<AdminSeller> {
  requireRole(role);
  const supabase = getSupabaseBrowserClient();

  const displayName = input.displayName.trim();
  const email = input.email.trim().toLowerCase();
  if (displayName.length < 2) throw new Error("Seller name is required.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Enter a valid email address.");
  }

  const payoutDetails: Record<string, Json> = {};
  if (input.payoutUpiId?.trim()) payoutDetails.upiId = input.payoutUpiId.trim();
  if (input.payoutBankDetails) {
    payoutDetails.bankDetails = input.payoutBankDetails as unknown as Json;
  }

  const payload = {
    display_name: displayName,
    email,
    phone: input.phone?.trim() || null,
    business_name: input.businessName?.trim() || displayName,
    city: input.city?.trim() || null,
    state: input.state?.trim() || null,
    payout_details: payoutDetails,
    razorpay_linked_account_id:
      input.razorpayLinkedAccountId?.trim().slice(0, 128) || null,
    // undefined = leave the stored nickname untouched (partial updates).
    pickup_location_name:
      input.pickupLocationName === undefined
        ? undefined
        : input.pickupLocationName.trim().slice(0, 64) || null,
    is_active: input.isActive !== false,
  };

  let data: SellerRow;
  if (targetSellerId) {
    const response = await supabase
      .from("sellers")
      .update(payload)
      .eq("id", targetSellerId)
      .select("*")
      .single();
    throwIfError(response.error);
    if (!response.data) throw new Error("Seller could not be saved.");
    data = response.data;
  } else {
    const response = await supabase
      .from("sellers")
      .insert(payload)
      .select("*")
      .single();
    throwIfError(response.error);
    if (!response.data) throw new Error("Seller could not be saved.");
    data = response.data;
  }

  return mapSellerRow(data);
}
