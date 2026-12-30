import type {
  BannerSlide,
  Category,
  Product,
  Review,
  ReviewSummary,
} from "@/types";
import type { AdminSettings } from "@/types/admin";
import type { Database, Json } from "@/types/database";
import { calculateDiscount } from "@/lib/utils";
import { normalizeImageAssets } from "@/lib/images";

type CategoryRow = Database["public"]["Tables"]["categories"]["Row"];
type BannerRow = Database["public"]["Tables"]["banners"]["Row"];
type ReviewRow = Database["public"]["Tables"]["reviews"]["Row"];
type SettingsRow = Database["public"]["Tables"]["store_settings"]["Row"];
type ProductCatalogRow = Database["public"]["Views"]["product_catalog"]["Row"];
type RatingSummaryRow =
  Database["public"]["Views"]["product_rating_summary"]["Row"];

export function mapCategoryRow(row: CategoryRow): Category {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description ?? undefined,
    iconName: row.icon_name ?? undefined,
    imageUrl: row.image_url ?? undefined,
    imageFileId: row.image_file_id ?? null,
    displayOrder: row.sort_order,
    isActive: row.is_active,
    isPopular: row.is_popular,
    colorTheme: row.color_theme ?? undefined,
  };
}

function parseSpecifications(
  value: Json
): Array<{ label: string; value: string }> {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (entry): entry is { label: string; value: string } =>
        typeof entry === "object" &&
        entry !== null &&
        !Array.isArray(entry) &&
        typeof (entry as { label?: unknown }).label === "string" &&
        typeof (entry as { value?: unknown }).value === "string"
    )
    .map((entry) => ({ label: entry.label, value: entry.value }));
}

export function mapProductCatalogRow(row: ProductCatalogRow): Product {
  const isArchived = row.status === "archived";
  const isActive =
    row.status === "active" ? true : row.status === "draft" ? false : undefined;

  return {
    id: row.id,
    sellerId: row.seller_id,
    sellerName: row.seller_name || "Craftly Seller",
    title: row.title,
    slug: row.slug,
    description: row.description,
    category: row.category_name || "Uncategorised",
    categoryId: row.category_id,
    categorySlug: row.category_slug || "",
    price: row.price_inr,
    mrp: row.mrp_inr,
    discountPercent: calculateDiscount(row.price_inr, row.mrp_inr),
    images: normalizeImageAssets(row.images),
    stock: row.stock,
    stockQuantity: row.stock,
    inStock: row.stock > 0,
    isNew: row.is_new,
    isBestseller: row.is_bestseller,
    isFeatured: row.is_featured,
    isActive,
    isArchived: isArchived || undefined,
    lowStockThreshold: row.low_stock_threshold,
    tags: row.tags || [],
    rating: Number(row.rating_average ?? 0),
    reviewCount: row.review_count ?? 0,
    materials: row.materials || [],
    dimensions: row.dimensions ?? undefined,
    highlights: row.highlights || [],
    specifications: parseSpecifications(row.specifications),
    shippingNote: row.shipping_note ?? undefined,
    returnNote: row.return_note ?? undefined,
    weightGrams: row.weight_grams,
    lengthCm: row.length_cm,
    widthCm: row.width_cm,
    heightCm: row.height_cm,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapBannerRow(row: BannerRow): BannerSlide {
  const patternType =
    row.pattern_type === "dots" || row.pattern_type === "waves"
      ? row.pattern_type
      : "floral";

  return {
    id: row.id,
    badge: row.badge ?? undefined,
    title: row.headline,
    subtitle: row.subtext,
    ctaText: row.button_label,
    ctaLink: row.link,
    bgGradient: row.bg_gradient,
    patternType,
    imageUrl: row.image_url ?? undefined,
    imageFileId: row.image_file_id ?? null,
    isActive: row.is_active,
    displayOrder: row.sort_order,
  };
}

export function mapReviewRow(row: ReviewRow): Review {
  return {
    id: row.id,
    productId: row.product_id,
    orderId: row.order_id ?? undefined,
    userId: row.user_id,
    userName: row.author_name,
    userAvatarUrl: row.author_avatar_url ?? undefined,
    rating: row.rating,
    title: row.title,
    comment: row.comment,
    verifiedPurchase: row.is_verified_purchase,
    isHidden: row.is_hidden,
    hiddenAt: row.hidden_at ?? undefined,
    createdAt: row.created_at,
  };
}

function toCount(value: Json | undefined): number {
  return typeof value === "number" ? value : 0;
}

export function mapRatingSummaryRow(row: RatingSummaryRow): ReviewSummary {
  const distribution = (row.distribution || {}) as Record<string, Json>;
  return {
    average: Number(row.average ?? 0),
    total: row.total ?? 0,
    distribution: {
      1: toCount(distribution["1"]),
      2: toCount(distribution["2"]),
      3: toCount(distribution["3"]),
      4: toCount(distribution["4"]),
      5: toCount(distribution["5"]),
    },
  };
}

export function mapSettingsRow(row: SettingsRow): AdminSettings {
  return {
    announcement: {
      enabled: row.announcement_enabled,
      text: row.announcement_text,
      link: row.announcement_link ?? undefined,
    },
    freeDeliveryThreshold: row.free_delivery_threshold,
    flatDeliveryFee: row.flat_delivery_fee,
    platformFee: row.platform_fee,
    commissionRate: Number(row.commission_rate),
    payoutHoldDays: row.payout_hold_days,
    supportEmail: row.support_email,
    supportWhatsAppNumber: row.support_whatsapp,
  };
}
