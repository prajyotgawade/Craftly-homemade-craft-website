"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Category, Product, Review } from "@/types";
import type { BannerSlide, CreateReviewInput } from "@/types";
import type { AdminSettings } from "@/types/admin";
import type { Database } from "@/types/database";
import type {
  AdminProductInput,
  BannerInput,
  CategoryInput,
} from "@/lib/repositories/adminRepositories";
import {
  getServerAuthContext,
  type ServerAuthContext,
} from "@/lib/supabase/server";
import {
  mapBannerRow,
  mapCategoryRow,
  mapProductCatalogRow,
  mapReviewRow,
  mapSettingsRow,
} from "@/lib/supabase/catalogMappers";
import { toFriendlySupabaseError } from "@/lib/supabase/errors";
// Activate the process-wide error reporter (server-only) for this entry.
import "@/lib/monitoring";
import { logServerError } from "@/lib/supabase/serverLogger";
import { validateSlugFormat } from "@/lib/admin/productValidation";
import {
  MAX_PRODUCT_IMAGES,
  isImageKitUrl,
  normalizeImageAssets,
  sanitizeImageUrl,
} from "@/lib/images";
import { canDeleteImageFile } from "@/lib/imagekit/folders";
import { getImageKitClient } from "@/lib/imagekit/server";
import { enforceRateLimit } from "@/lib/security/rateLimit";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Review text sanitiser (Phase 8F): control characters and zero-width
 * characters are stripped, output is trimmed and length-capped. Stored as
 * plain text and rendered through React escaping — never as HTML.
 *
 * Not exported: "use server" files may only export async functions.
 */
function sanitizeReviewText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, "")
    .replace(/[\u200b-\u200f\u2028\u2029\ufeff]/g, "")
    .trim()
    .slice(0, maxLength);
}

function isUuid(value: string | undefined | null): value is string {
  return Boolean(value && UUID_RE.test(value));
}

type Db = SupabaseClient<Database>;

function revalidateCatalog(): void {
  revalidatePath("/", "layout");
}

async function requireStaff(
  adminOnly = false
): Promise<ServerAuthContext> {
  const context = await getServerAuthContext();
  if (!context) throw new Error("Please sign in again.");

  if (adminOnly) {
    if (context.role !== "admin") {
      throw new Error("You do not have permission to do that.");
    }
  } else if (context.role !== "admin" && context.role !== "seller") {
    throw new Error("You do not have permission to do that.");
  }

  if (context.role === "seller" && !context.seller) {
    throw new Error("Your seller account is not linked yet.");
  }

  return context;
}

async function getCatalogProduct(
  supabase: Db,
  productId: string
): Promise<Product> {
  const { data, error } = await supabase
    .from("product_catalog")
    .select("*")
    .eq("id", productId)
    .single();

  if (error || !data) {
    throw toFriendlySupabaseError(error, "The product could not be loaded.");
  }
  return mapProductCatalogRow(data);
}

function assertProductInput(input: AdminProductInput): void {
  if (input.title.trim().length < 3) {
    throw new Error("Title must be at least 3 characters.");
  }
  const slugError = validateSlugFormat(input.slug.trim().toLowerCase());
  if (slugError) throw new Error(slugError);
  if (!Number.isFinite(input.price) || input.price < 0) {
    throw new Error("Enter a valid selling price.");
  }
  if (!Number.isFinite(input.mrp) || input.mrp < input.price) {
    throw new Error("MRP must be greater than or equal to the selling price.");
  }
  if (!isUuid(input.categoryId)) {
    throw new Error("Select a category.");
  }
  if (!input.images?.length) {
    throw new Error("Add at least one product image.");
  }
  if (input.images.length > MAX_PRODUCT_IMAGES) {
    throw new Error(`You can add up to ${MAX_PRODUCT_IMAGES} images.`);
  }
  if (
    input.images.some(
      (image) => !image?.url || !sanitizeImageUrl(image.url)
    )
  ) {
    throw new Error("Product images must be https:// URLs or /images/... paths.");
  }
}

export async function saveProductAction(
  input: AdminProductInput,
  productId?: string
): Promise<Product> {
  const context = await requireStaff();
  assertProductInput(input);

  const sellerId =
    context.role === "seller" ? context.seller?.id : input.sellerId;
  if (!isUuid(sellerId)) throw new Error("Select a seller.");

  const highlights = (input.highlights || [])
    .map((item) => item.trim())
    .filter(Boolean);
  const specifications = (input.specifications || [])
    .map((spec) => ({
      label: (spec?.label || "").trim(),
      value: (spec?.value || "").trim(),
    }))
    .filter((spec) => spec.label && spec.value);

  const payload: Database["public"]["Tables"]["products"]["Insert"] = {
    seller_id: sellerId,
    category_id: input.categoryId,
    title: input.title.trim(),
    slug: input.slug.trim().toLowerCase(),
    description: input.description.trim(),
    highlights,
    specifications,
    price_inr: Math.round(input.price),
    mrp_inr: Math.round(input.mrp),
    stock: Math.max(0, Math.floor(input.stock || 0)),
    low_stock_threshold: Math.max(0, Math.floor(input.lowStockThreshold ?? 3)),
    weight_grams: Math.max(1, Math.round(input.weightGrams ?? 300)),
    length_cm: Math.max(1, Math.round(input.lengthCm ?? 15)),
    width_cm: Math.max(1, Math.round(input.widthCm ?? 12)),
    height_cm: Math.max(1, Math.round(input.heightCm ?? 8)),
    images: normalizeImageAssets(input.images),
    status: input.isActive === false ? "draft" : "active",
    is_new: Boolean(input.isNew),
    is_featured: Boolean(input.isFeatured),
    // Sellers cannot grant themselves bestseller status; the DB trigger
    // enforces this even if the value is tampered with client-side.
    is_bestseller:
      context.role === "admin" ? Boolean(input.isBestseller) : false,
  };

  let productIdToLoad = productId;

  if (productId) {
    const update = { ...payload };
    if (context.role === "seller") {
      delete (update as { is_bestseller?: boolean }).is_bestseller;
    }
    const { data, error } = await context.supabase
      .from("products")
      .update(update)
      .eq("id", productId)
      .select("id")
      .single();
    if (error) throw toFriendlySupabaseError(error);
    productIdToLoad = data.id;
  } else {
    const { data, error } = await context.supabase
      .from("products")
      .insert(payload)
      .select("id")
      .single();
    if (error) throw toFriendlySupabaseError(error);
    productIdToLoad = data.id;
  }

  const product = await getCatalogProduct(context.supabase, productIdToLoad!);
  revalidateCatalog();
  return product;
}

export interface DeleteImageAssetInput {
  url: string;
  fileId?: string | null;
}

/**
 * Deletes one ImageKit asset after re-verifying that the caller may manage
 * the folder it lives in (sellers: only /craftly/products/{theirSellerId}/,
 * admins: anything under /craftly/).
 *
 * Never throws: the client fires this after a successful save, so a failed
 * delete is logged (with one immediate retry) and left for a later cleanup
 * instead of blocking the user.
 */
export async function deleteImageAssetAction(
  input: DeleteImageAssetInput
): Promise<void> {
  const url = input?.url?.trim() || "";
  const fileId = input?.fileId?.trim() || "";
  // Local placeholders and mock data URLs have nothing to delete.
  if (!fileId || !isImageKitUrl(url)) return;

  let context: ServerAuthContext | null = null;

  const attempt = async (isRetry: boolean): Promise<void> => {
    try {
      if (!context) context = await getServerAuthContext();
      const role = context?.role;
      if (!context || (role !== "admin" && role !== "seller")) {
        logServerError("imagekit_delete_denied", {
          action: "delete_image_asset",
          code: "forbidden",
          role,
        });
        return;
      }

      const imageKit = getImageKitClient();
      // The folder comes from ImageKit itself, never from the client.
      const file = await imageKit.files.get(fileId);
      if (
        !canDeleteImageFile(role, context.seller?.id ?? null, file.filePath ?? null)
      ) {
        logServerError("imagekit_delete_denied", {
          action: "delete_image_asset",
          code: "forbidden",
          role,
          sellerId: context.seller?.id ?? undefined,
        });
        return;
      }

      await imageKit.files.delete(fileId);
    } catch (error) {
      logServerError(
        isRetry ? "imagekit_delete_failed_final" : "imagekit_delete_failed",
        {
          action: "delete_image_asset",
          role: context?.role,
          sellerId: context?.seller?.id ?? undefined,
          detail: error instanceof Error ? error.message : "unknown error",
        }
      );
      if (!isRetry) await attempt(true);
    }
  };

  await attempt(false);
}

export async function archiveProductAction(productId: string): Promise<void> {
  const context = await requireStaff();
  const { error } = await context.supabase
    .from("products")
    .update({ status: "archived" })
    .eq("id", productId)
    .select("id")
    .single();
  if (error) throw toFriendlySupabaseError(error);
  revalidateCatalog();
}

export async function setProductsActiveAction(
  productIds: string[],
  active: boolean
): Promise<number> {
  const context = await requireStaff();
  if (productIds.length === 0) return 0;
  const { data, error } = await context.supabase
    .from("products")
    .update({ status: active ? "active" : "draft" })
    .in("id", productIds)
    .neq("status", "archived")
    .select("id");
  if (error) throw toFriendlySupabaseError(error);
  revalidateCatalog();
  return data?.length ?? 0;
}

export async function updateStockAction(
  productId: string,
  stock: number
): Promise<Product> {
  const context = await requireStaff();
  const { error } = await context.supabase
    .from("products")
    .update({ stock: Math.max(0, Math.floor(stock)) })
    .eq("id", productId)
    .select("id")
    .single();
  if (error) throw toFriendlySupabaseError(error);
  const product = await getCatalogProduct(context.supabase, productId);
  revalidateCatalog();
  return product;
}

// ---------------------------------------------------------------- categories

export async function saveCategoryAction(
  input: CategoryInput,
  categoryId?: string
): Promise<Category> {
  const context = await requireStaff(true);
  const name = input.name.trim();
  if (name.length < 2) throw new Error("Category name is required.");
  const slug = input.slug.trim().toLowerCase();
  const slugError = validateSlugFormat(slug);
  if (slugError) throw new Error(slugError);

  const imageUrl = input.imageUrl?.trim()
    ? sanitizeImageUrl(input.imageUrl)
    : null;
  if (input.imageUrl?.trim() && !imageUrl) {
    throw new Error("Category image must be an https:// URL or /images/... path.");
  }
  const imageFileId = imageUrl ? input.imageFileId?.trim() || null : null;

  let sortOrder = 1;
  if (!categoryId) {
    const { data } = await context.supabase
      .from("categories")
      .select("sort_order")
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    sortOrder = (data?.sort_order ?? 0) + 1;
  }

  if (categoryId) {
    const { data, error } = await context.supabase
      .from("categories")
      .update({
        name,
        slug,
        description: input.description?.trim() || null,
        icon_name: input.iconName || "Gift",
        color_theme: input.colorTheme || "from-amber-100 to-orange-50",
        image_url: imageUrl,
        image_file_id: imageFileId,
        is_active: input.isActive ?? true,
        is_popular: input.isPopular ?? false,
      })
      .eq("id", categoryId)
      .select("*")
      .single();
    if (error) throw toFriendlySupabaseError(error);
    revalidateCatalog();
    return mapCategoryRow(data);
  }

  const { data, error } = await context.supabase
    .from("categories")
    .insert({
      name,
      slug,
      description: input.description?.trim() || null,
      icon_name: input.iconName || "Gift",
      color_theme: input.colorTheme || "from-amber-100 to-orange-50",
      image_url: imageUrl,
      image_file_id: imageFileId,
      sort_order: sortOrder,
      is_active: input.isActive ?? true,
      is_popular: input.isPopular ?? false,
    })
    .select("*")
    .single();
  if (error) throw toFriendlySupabaseError(error);
  revalidateCatalog();
  return mapCategoryRow(data);
}

export async function setCategoryActiveAction(
  categoryId: string,
  active: boolean
): Promise<void> {
  const context = await requireStaff(true);
  const { error } = await context.supabase
    .from("categories")
    .update({ is_active: active })
    .eq("id", categoryId);
  if (error) throw toFriendlySupabaseError(error);
  revalidateCatalog();
}

export async function reorderCategoriesAction(
  orderedIds: string[]
): Promise<void> {
  const context = await requireStaff(true);
  await Promise.all(
    orderedIds.map((id, index) =>
      context.supabase
        .from("categories")
        .update({ sort_order: index + 1 })
        .eq("id", id)
        .then(({ error }) => {
          if (error) throw toFriendlySupabaseError(error);
        })
    )
  );
  revalidateCatalog();
}

export async function deleteCategoryAction(
  categoryId: string
): Promise<void> {
  const context = await requireStaff(true);
  const { count, error: countError } = await context.supabase
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("category_id", categoryId);
  if (countError) throw toFriendlySupabaseError(countError);
  if ((count ?? 0) > 0) {
    throw new Error(
      `This category has ${count} product${
        count === 1 ? "" : "s"
      }. Move or archive them before deleting.`
    );
  }

  const { error } = await context.supabase
    .from("categories")
    .delete()
    .eq("id", categoryId);
  if (error) throw toFriendlySupabaseError(error);
  revalidateCatalog();
}

// ------------------------------------------------------------------- banners

export async function saveBannerAction(
  input: BannerInput,
  bannerId?: string
): Promise<BannerSlide> {
  const context = await requireStaff(true);
  if (!input.title.trim()) throw new Error("Banner title is required.");
  if (!input.subtitle.trim()) throw new Error("Banner subtitle is required.");
  if (!input.ctaText.trim() || !input.ctaLink.trim()) {
    throw new Error("CTA text and link are required.");
  }

  const imageUrl = input.imageUrl?.trim()
    ? sanitizeImageUrl(input.imageUrl)
    : null;
  if (input.imageUrl?.trim() && !imageUrl) {
    throw new Error("Banner image must be an https:// URL or /images/... path.");
  }

  let sortOrder = 1;
  if (!bannerId) {
    const { data } = await context.supabase
      .from("banners")
      .select("sort_order")
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    sortOrder = (data?.sort_order ?? 0) + 1;
  }

  const payload = {
    headline: input.title.trim(),
    subtext: input.subtitle.trim(),
    button_label: input.ctaText.trim(),
    link: input.ctaLink.trim(),
    badge: input.badge?.trim() || null,
    bg_gradient: input.bgGradient,
    pattern_type: input.patternType,
    image_url: imageUrl,
    image_file_id: imageUrl ? input.imageFileId?.trim() || null : null,
    is_active: input.isActive ?? true,
  };

  if (bannerId) {
    const { data, error } = await context.supabase
      .from("banners")
      .update(payload)
      .eq("id", bannerId)
      .select("*")
      .single();
    if (error) throw toFriendlySupabaseError(error);
    revalidateCatalog();
    return mapBannerRow(data);
  }

  const { data, error } = await context.supabase
    .from("banners")
    .insert({ ...payload, sort_order: sortOrder })
    .select("*")
    .single();
  if (error) throw toFriendlySupabaseError(error);
  revalidateCatalog();
  return mapBannerRow(data);
}

export async function setBannerActiveAction(
  bannerId: string,
  active: boolean
): Promise<void> {
  const context = await requireStaff(true);
  const { error } = await context.supabase
    .from("banners")
    .update({ is_active: active })
    .eq("id", bannerId);
  if (error) throw toFriendlySupabaseError(error);
  revalidateCatalog();
}

export async function reorderBannersAction(
  orderedIds: string[]
): Promise<void> {
  const context = await requireStaff(true);
  await Promise.all(
    orderedIds.map((id, index) =>
      context.supabase
        .from("banners")
        .update({ sort_order: index + 1 })
        .eq("id", id)
        .then(({ error }) => {
          if (error) throw toFriendlySupabaseError(error);
        })
    )
  );
  revalidateCatalog();
}

export async function deleteBannerAction(bannerId: string): Promise<void> {
  const context = await requireStaff(true);
  const { error } = await context.supabase
    .from("banners")
    .delete()
    .eq("id", bannerId);
  if (error) throw toFriendlySupabaseError(error);
  revalidateCatalog();
}

// ------------------------------------------------------------------- reviews

export async function setReviewHiddenAction(
  reviewId: string,
  hidden: boolean
): Promise<void> {
  const context = await requireStaff(true);
  const { error } = await context.supabase
    .from("reviews")
    .update({
      is_hidden: hidden,
      hidden_at: hidden ? new Date().toISOString() : null,
    })
    .eq("id", reviewId);
  if (error) throw toFriendlySupabaseError(error);
  revalidateCatalog();
}

export async function createReviewAction(
  input: CreateReviewInput
): Promise<Review> {
  const context = await getServerAuthContext();
  if (!context) throw new Error("Please sign in to write a review.");

  // Reviews are public: throttle per user (spam / abuse guard).
  const throttle = await enforceRateLimit({
    scope: "review_create",
    limit: 10,
    windowSec: 600,
    userId: context.authUser.id,
  });
  if (!throttle.ok) throw new Error(throttle.message);

  if (!isUuid(input.productId)) {
    throw new Error("That product is no longer available.");
  }
  if (input.rating < 1 || input.rating > 5) {
    throw new Error("Choose a rating between 1 and 5.");
  }
  if (!input.orderId || !isUuid(input.orderId)) {
    throw new Error("Only customers who received this product can review it.");
  }

  const title = sanitizeReviewText(input.title, 120);
  const comment = sanitizeReviewText(input.comment, 2000);
  if (!title && !comment) {
    throw new Error("Write a few words about your experience.");
  }

  const { data: eligible, error: eligibilityError } = await context.supabase.rpc(
    "can_review_order_item",
    {
      p_product_id: input.productId,
      p_order_id: input.orderId,
    }
  );
  if (eligibilityError) throw toFriendlySupabaseError(eligibilityError);
  if (!eligible) {
    throw new Error("Only customers who received this product can review it.");
  }

  const { data, error } = await context.supabase
    .from("reviews")
    .insert({
      product_id: input.productId,
      user_id: context.authUser.id,
      author_name: context.profile.name || "Craftly Customer",
      author_avatar_url: context.profile.avatar_url,
      order_id: input.orderId,
      rating: Math.round(input.rating),
      title,
      comment,
      is_verified_purchase: true,
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("You have already reviewed this product for this order.");
    }
    throw toFriendlySupabaseError(error);
  }

  revalidateCatalog();
  return mapReviewRow(data);
}

// ------------------------------------------------------------------ settings

export async function saveStoreSettingsAction(
  settings: AdminSettings
): Promise<AdminSettings> {
  const context = await requireStaff(true);

  if (settings.freeDeliveryThreshold < 0) {
    throw new Error("Free delivery threshold cannot be negative.");
  }
  if (settings.flatDeliveryFee < 0 || settings.platformFee < 0) {
    throw new Error("Fees cannot be negative.");
  }
  if (settings.commissionRate < 0 || settings.commissionRate > 0.5) {
    throw new Error("Commission must be between 0% and 50%.");
  }
  if (settings.payoutHoldDays < 0 || settings.payoutHoldDays > 60) {
    throw new Error("Payout hold must be between 0 and 60 days.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.supportEmail)) {
    throw new Error("Enter a valid support email.");
  }
  if (!settings.announcement.text.trim()) {
    throw new Error("Announcement text cannot be empty.");
  }

  const { data, error } = await context.supabase
    .from("store_settings")
    .update({
      announcement_text: settings.announcement.text.trim(),
      announcement_enabled: settings.announcement.enabled,
      announcement_link: settings.announcement.link?.trim() || null,
      free_delivery_threshold: Math.round(settings.freeDeliveryThreshold),
      flat_delivery_fee: Math.round(settings.flatDeliveryFee),
      platform_fee: Math.round(settings.platformFee),
      commission_rate: settings.commissionRate,
      payout_hold_days: Math.round(settings.payoutHoldDays),
      support_email: settings.supportEmail.trim(),
      support_whatsapp: settings.supportWhatsAppNumber.trim(),
    })
    .eq("id", 1)
    .select("*")
    .single();

  if (error) throw toFriendlySupabaseError(error);
  revalidateCatalog();
  return mapSettingsRow(data);
}
