"use client";

import type {
  AdminProductFilters,
  AdminReviewFilters,
  AdminReviewRow,
  AdminRole,
  AdminSeller,
  CategoryWithCount,
  PaginatedAdminProducts,
  PaginatedAdminReviews,
} from "@/types/admin";
import type { Review } from "@/types";
import type { Json } from "@/types/database";
import { getSupabaseBrowserClient } from "./client";
import { toFriendlySupabaseError } from "./errors";
import {
  mapBannerRow,
  mapCategoryRow,
  mapProductCatalogRow,
  mapReviewRow,
} from "./catalogMappers";

function escapeSearchTerm(value: string): string {
  return value.replace(/[%_,()]/g, " ").trim();
}

function sellerScope(role: AdminRole, sellerId?: string): string | undefined {
  return role === "seller" ? sellerId : undefined;
}

function payoutString(payout: Json, key: string): string | undefined {
  if (!payout || typeof payout !== "object" || Array.isArray(payout)) {
    return undefined;
  }
  const value = payout[key];
  return typeof value === "string" ? value : undefined;
}

function payoutBank(
  payout: Json
): AdminSeller["payoutBankDetails"] | undefined {
  if (!payout || typeof payout !== "object" || Array.isArray(payout)) {
    return undefined;
  }
  const bank = payout.payoutBankDetails;
  if (!bank || typeof bank !== "object" || Array.isArray(bank)) return undefined;
  const accountNumber = bank.accountNumber;
  const ifscCode = bank.ifscCode;
  const beneficiaryName = bank.beneficiaryName;
  const bankName = bank.bankName;
  if (
    typeof accountNumber !== "string" ||
    typeof ifscCode !== "string" ||
    typeof beneficiaryName !== "string"
  ) {
    return undefined;
  }
  return {
    accountNumber,
    ifscCode,
    beneficiaryName,
    bankName: typeof bankName === "string" ? bankName : undefined,
  };
}

export async function listAdminProducts(
  role: AdminRole,
  sellerId: string | undefined,
  filters: AdminProductFilters = {}
): Promise<PaginatedAdminProducts> {
  const scopedSellerId = sellerScope(role, sellerId) || filters.sellerId;
  if (role === "seller" && !scopedSellerId) {
    return { products: [], total: 0, page: 1, limit: 10, hasMore: false };
  }

  const page = Math.max(1, filters.page || 1);
  const limit = Math.max(1, filters.limit || 10);
  let request = getSupabaseBrowserClient()
    .from("product_catalog")
    .select("*", { count: "exact" });

  if (scopedSellerId) request = request.eq("seller_id", scopedSellerId);
  if (filters.categoryId) request = request.eq("category_id", filters.categoryId);

  switch (filters.status || "all") {
    case "active":
      request = request.eq("status", "active");
      break;
    case "inactive":
      request = request.eq("status", "draft");
      break;
    case "archived":
      request = request.eq("status", "archived");
      break;
    case "out_of_stock":
      request = request.neq("status", "archived").lte("stock", 0);
      break;
    default:
      break;
  }

  if (filters.search?.trim()) {
    const term = escapeSearchTerm(filters.search);
    if (term) {
      request = request.or(
        `title.ilike.%${term}%,slug.ilike.%${term}%,seller_name.ilike.%${term}%,category_name.ilike.%${term}%`
      );
    }
  }

  const from = (page - 1) * limit;
  const { data, error, count } = await request
    .order("created_at", { ascending: false })
    .range(from, from + limit - 1);
  if (error) throw toFriendlySupabaseError(error);

  const total = count ?? 0;
  return {
    products: (data || []).map(mapProductCatalogRow),
    total,
    page,
    limit,
    hasMore: from + limit < total,
  };
}

export async function getAdminProduct(
  role: AdminRole,
  sellerId: string | undefined,
  productId: string
): Promise<ReturnType<typeof mapProductCatalogRow> | null> {
  const { data, error } = await getSupabaseBrowserClient()
    .from("product_catalog")
    .select("*")
    .eq("id", productId)
    .maybeSingle();
  if (error) throw toFriendlySupabaseError(error);
  if (!data) return null;

  const product = mapProductCatalogRow(data);
  if (role === "seller" && product.sellerId !== sellerId) return null;
  return product;
}

export async function listAdminCategories(): Promise<CategoryWithCount[]> {
  const supabase = getSupabaseBrowserClient();
  const [{ data: categories, error }, { data: products, error: productsError }] =
    await Promise.all([
      supabase.from("categories").select("*").order("sort_order", { ascending: true }),
      supabase.from("products").select("category_id").neq("status", "archived"),
    ]);

  if (error) throw toFriendlySupabaseError(error);
  if (productsError) throw toFriendlySupabaseError(productsError);

  const counts = new Map<string, number>();
  (products || []).forEach((row) => {
    counts.set(row.category_id, (counts.get(row.category_id) ?? 0) + 1);
  });

  return (categories || []).map((row) => ({
    ...mapCategoryRow(row),
    productCount: counts.get(row.id) ?? 0,
  }));
}

export async function listAdminBanners() {
  const { data, error } = await getSupabaseBrowserClient()
    .from("banners")
    .select("*")
    .order("sort_order", { ascending: true });
  if (error) throw toFriendlySupabaseError(error);
  return (data || []).map(mapBannerRow);
}

export async function listAdminReviews(
  role: AdminRole,
  sellerId: string | undefined,
  filters: AdminReviewFilters = {}
): Promise<PaginatedAdminReviews> {
  const page = Math.max(1, filters.page || 1);
  const limit = Math.max(1, filters.limit || 10);
  const supabase = getSupabaseBrowserClient();

  let allowedProductIds: string[] | undefined;
  const scopedSellerId = sellerScope(role, sellerId) || filters.sellerId;
  if (scopedSellerId) {
    const { data, error } = await supabase
      .from("products")
      .select("id")
      .eq("seller_id", scopedSellerId);
    if (error) throw toFriendlySupabaseError(error);
    allowedProductIds = (data || []).map((row) => row.id);
    if (allowedProductIds.length === 0) {
      return { reviews: [], total: 0, page, limit, hasMore: false };
    }
  }

  let request = supabase.from("reviews").select("*", { count: "exact" });
  if (allowedProductIds) request = request.in("product_id", allowedProductIds);
  if (filters.productId) request = request.eq("product_id", filters.productId);
  if (filters.rating) request = request.eq("rating", filters.rating);
  if (filters.visibility === "hidden") {
    request = request.eq("is_hidden", true);
  } else if (filters.visibility === "visible") {
    request = request.eq("is_hidden", false);
  }

  const from = (page - 1) * limit;
  const { data, error, count } = await request
    .order("created_at", { ascending: false })
    .range(from, from + limit - 1);
  if (error) throw toFriendlySupabaseError(error);

  const reviews: Review[] = (data || []).map(mapReviewRow);
  const productIds = [...new Set(reviews.map((review) => review.productId))];

  const productMap = new Map<
    string,
    { title: string; sellerId: string; sellerName: string }
  >();

  if (productIds.length > 0) {
    const [{ data: products }, { data: sellers }] = await Promise.all([
      supabase.from("products").select("id,title,seller_id").in("id", productIds),
      supabase.from("seller_public_profiles").select("id,display_name"),
    ]);
    const sellerNames = new Map(
      (sellers || []).map((seller) => [seller.id, seller.display_name])
    );
    (products || []).forEach((product) => {
      productMap.set(product.id, {
        title: product.title,
        sellerId: product.seller_id,
        sellerName: sellerNames.get(product.seller_id) || "",
      });
    });
  }

  const rows: AdminReviewRow[] = reviews.map((review) => {
    const product = productMap.get(review.productId);
    return {
      ...review,
      productTitle: product?.title || "Deleted product",
      sellerId: product?.sellerId || "",
      sellerName: product?.sellerName || "",
    };
  });

  const total = count ?? 0;
  return { reviews: rows, total, page, limit, hasMore: from + limit < total };
}

export async function listAdminSellerAccounts(
  role: AdminRole,
  sellerId?: string
): Promise<AdminSeller[]> {
  const supabase = getSupabaseBrowserClient();
  let request = supabase
    .from("sellers")
    .select("*")
    .order("display_name", { ascending: true });

  if (role === "seller") {
    if (!sellerId) return [];
    request = request.eq("id", sellerId);
  }

  const { data, error } = await request;
  if (error) throw toFriendlySupabaseError(error);

  return (data || []).map((row) => ({
    id: row.id,
    sellerId: row.id,
    displayName: row.display_name,
    email: row.email,
    phone: row.phone ?? undefined,
    businessName: row.business_name || row.display_name,
    city: row.city ?? undefined,
    state: row.state ?? undefined,
    payoutUpiId:
      payoutString(row.payout_details, "upiId") ||
      payoutString(row.payout_details, "payoutUpiId"),
    payoutBankDetails:
      payoutBank(row.payout_details) ||
      payoutBank({ payoutBankDetails: (row.payout_details as Record<string, Json> | null)?.bankDetails ?? null } as Json),
    razorpayLinkedAccountId: row.razorpay_linked_account_id ?? null,
    pickupLocationName: row.pickup_location_name ?? null,
    isActive: row.is_active,
    joinedAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}
