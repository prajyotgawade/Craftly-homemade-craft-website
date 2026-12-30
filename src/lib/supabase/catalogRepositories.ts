import type {
  BannerSlide,
  Category,
  CreateReviewInput,
  PaginatedProducts,
  Product,
  ProductFilterParams,
  Review,
  ReviewSortOption,
  ReviewSummary,
} from "@/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import type { ICategoryRepository } from "@/lib/repositories/categoryRepository";
import type { BannerRepository } from "@/lib/repositories/bannerRepository";
import type { IProductRepository } from "@/lib/repositories/productRepository";
import { getSupabasePublicClient } from "./publicClient";
import { toFriendlySupabaseError } from "./errors";
import {
  mapBannerRow,
  mapCategoryRow,
  mapProductCatalogRow,
  mapRatingSummaryRow,
  mapReviewRow,
} from "./catalogMappers";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function escapeSearchTerm(value: string): string {
  return value.replace(/[%_,()]/g, " ").trim();
}

export class SupabaseCategoryRepository implements ICategoryRepository {
  private readonly injectedClient?: SupabaseClient<Database>;

  constructor(client?: SupabaseClient<Database>) {
    this.injectedClient = client;
  }

  private get client() {
    return this.injectedClient ?? getSupabasePublicClient();
  }

  async getAll(): Promise<Category[]> {
    const { data, error } = await this.client
      .from("categories")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    if (error) throw toFriendlySupabaseError(error);
    return (data || []).map(mapCategoryRow);
  }

  async getPopular(): Promise<Category[]> {
    const { data, error } = await this.client
      .from("categories")
      .select("*")
      .eq("is_active", true)
      .eq("is_popular", true)
      .order("sort_order", { ascending: true });

    if (error) throw toFriendlySupabaseError(error);
    return (data || []).map(mapCategoryRow);
  }

  async getBySlug(slug: string): Promise<Category | null> {
    const { data, error } = await this.client
      .from("categories")
      .select("*")
      .eq("is_active", true)
      .eq("slug", slug)
      .maybeSingle();

    if (error) throw toFriendlySupabaseError(error);
    return data ? mapCategoryRow(data) : null;
  }

  async getById(id: string): Promise<Category | null> {
    if (!UUID_RE.test(id)) return null;
    const { data, error } = await this.client
      .from("categories")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error) throw toFriendlySupabaseError(error);
    return data ? mapCategoryRow(data) : null;
  }
}

export class SupabaseBannerRepository implements BannerRepository {
  private readonly injectedClient?: SupabaseClient<Database>;

  constructor(client?: SupabaseClient<Database>) {
    this.injectedClient = client;
  }

  private get client() {
    return this.injectedClient ?? getSupabasePublicClient();
  }

  async getActive(): Promise<BannerSlide[]> {
    const { data, error } = await this.client
      .from("banners")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    if (error) throw toFriendlySupabaseError(error);
    return (data || []).map(mapBannerRow);
  }

  async getAll(): Promise<BannerSlide[]> {
    // Anon RLS exposes only active banners; the admin panel uses its own
    // authenticated query to see inactive rows.
    return this.getActive();
  }
}

export class SupabaseProductRepository implements IProductRepository {
  private readonly injectedClient?: SupabaseClient<Database>;

  constructor(client?: SupabaseClient<Database>) {
    this.injectedClient = client;
  }

  private get client() {
    return this.injectedClient ?? getSupabasePublicClient();
  }

  async getProducts(
    params: ProductFilterParams = {}
  ): Promise<PaginatedProducts> {
    const {
      category,
      sort = "relevance",
      minPrice,
      maxPrice,
      minRating,
      query,
      isNew,
      isBestseller,
      page = 1,
      limit = 12,
    } = params;

    let request = this.client
      .from("product_catalog")
      .select("*", { count: "exact" })
      .eq("status", "active");

    if (category) {
      if (UUID_RE.test(category)) {
        request = request.eq("category_id", category);
      } else {
        request = request.ilike("category_slug", category);
      }
    }
    if (minPrice !== undefined) request = request.gte("price_inr", minPrice);
    if (maxPrice !== undefined) request = request.lte("price_inr", maxPrice);
    if (minRating !== undefined && minRating > 0) {
      request = request.gte("rating_average", minRating);
    }
    if (isNew !== undefined) request = request.eq("is_new", isNew);
    if (isBestseller !== undefined) {
      request = request.eq("is_bestseller", isBestseller);
    }
    if (query?.trim()) {
      const term = escapeSearchTerm(query);
      if (term) {
        request = request.textSearch("search_vector", term, {
          type: "websearch",
          config: "english",
        });
      }
    }

    switch (sort) {
      case "price_asc":
        request = request.order("price_inr", { ascending: true });
        break;
      case "price_desc":
        request = request.order("price_inr", { ascending: false });
        break;
      case "rating":
        request = request.order("rating_average", { ascending: false });
        break;
      case "newest":
      case "relevance":
      default:
        request = request.order("created_at", { ascending: false });
        break;
    }

    const from = (page - 1) * limit;
    const { data, error, count } = await request.range(
      from,
      from + limit - 1
    );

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

  async getProductBySlug(slug: string): Promise<Product | null> {
    const { data, error } = await this.client
      .from("product_catalog")
      .select("*")
      .eq("slug", slug)
      .eq("status", "active")
      .maybeSingle();
    if (error) throw toFriendlySupabaseError(error);
    return data ? mapProductCatalogRow(data) : null;
  }

  async getProductById(id: string): Promise<Product | null> {
    if (!UUID_RE.test(id)) return null;
    const { data, error } = await this.client
      .from("product_catalog")
      .select("*")
      .eq("id", id)
      .eq("status", "active")
      .maybeSingle();
    if (error) throw toFriendlySupabaseError(error);
    return data ? mapProductCatalogRow(data) : null;
  }

  async getProductsByIds(ids: string[]): Promise<Product[]> {
    const valid = ids.filter((id) => UUID_RE.test(id));
    if (valid.length === 0) return [];
    const { data, error } = await this.client
      .from("product_catalog")
      .select("*")
      .in("id", valid)
      .eq("status", "active");
    if (error) throw toFriendlySupabaseError(error);

    const map = new Map(
      (data || []).map((row) => {
        const product = mapProductCatalogRow(row);
        return [product.id, product] as const;
      })
    );
    return ids.map((id) => map.get(id)).filter((p): p is Product => Boolean(p));
  }

  async getRelatedProducts(
    productId: string,
    categorySlug: string,
    limit = 4
  ): Promise<Product[]> {
    if (!categorySlug) return [];
    const { data, error } = await this.client
      .from("product_catalog")
      .select("*")
      .eq("status", "active")
      .eq("category_slug", categorySlug)
      .neq("id", productId)
      .limit(limit);
    if (error) throw toFriendlySupabaseError(error);
    return (data || []).map(mapProductCatalogRow);
  }

  async getNewArrivals(limit = 6): Promise<Product[]> {
    const { data, error } = await this.client
      .from("product_catalog")
      .select("*")
      .eq("status", "active")
      .eq("is_new", true)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw toFriendlySupabaseError(error);
    return (data || []).map(mapProductCatalogRow);
  }

  async getBestsellers(limit = 6): Promise<Product[]> {
    const { data, error } = await this.client
      .from("product_catalog")
      .select("*")
      .eq("status", "active")
      .eq("is_bestseller", true)
      .order("rating_average", { ascending: false })
      .limit(limit);
    if (error) throw toFriendlySupabaseError(error);
    return (data || []).map(mapProductCatalogRow);
  }

  async getFeatured(limit = 6): Promise<Product[]> {
    const { data, error } = await this.client
      .from("product_catalog")
      .select("*")
      .eq("status", "active")
      .eq("is_featured", true)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw toFriendlySupabaseError(error);
    return (data || []).map(mapProductCatalogRow);
  }

  async searchProducts(query: string, limit = 8): Promise<Product[]> {
    const term = escapeSearchTerm(query);
    if (!term) return [];
    const { data, error } = await this.client
      .from("product_catalog")
      .select("*")
      .eq("status", "active")
      .textSearch("search_vector", term, {
        type: "websearch",
        config: "english",
      })
      .limit(limit);
    if (error) throw toFriendlySupabaseError(error);
    return (data || []).map(mapProductCatalogRow);
  }

  async getPopularSearches(): Promise<string[]> {
    const { data, error } = await this.client
      .from("categories")
      .select("name")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .limit(6);
    if (error || !data) return [];
    return data.map((row) => row.name).filter(Boolean);
  }

  async getReviews(
    productId: string,
    options: { sort?: ReviewSortOption; page?: number; limit?: number } = {}
  ): Promise<{ reviews: Review[]; total: number; hasMore: boolean }> {
    if (!UUID_RE.test(productId)) {
      return { reviews: [], total: 0, hasMore: false };
    }
    const { sort = "recent", page = 1, limit = 5 } = options;
    let request = this.client
      .from("reviews")
      .select("*", { count: "exact" })
      .eq("product_id", productId)
      .eq("is_hidden", false);

    if (sort === "highest") {
      request = request.order("rating", { ascending: false });
    } else if (sort === "lowest") {
      request = request.order("rating", { ascending: true });
    } else {
      request = request.order("created_at", { ascending: false });
    }

    const from = (page - 1) * limit;
    const { data, error, count } = await request.range(from, from + limit - 1);
    if (error) throw toFriendlySupabaseError(error);

    const total = count ?? 0;
    return {
      reviews: (data || []).map(mapReviewRow),
      total,
      hasMore: from + limit < total,
    };
  }

  async getReviewSummary(productId: string): Promise<ReviewSummary> {
    if (!UUID_RE.test(productId)) {
      return { average: 0, total: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };
    }
    const { data, error } = await this.client
      .from("product_rating_summary")
      .select("*")
      .eq("product_id", productId)
      .maybeSingle();

    if (error) throw toFriendlySupabaseError(error);
    if (!data) {
      return { average: 0, total: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };
    }
    return mapRatingSummaryRow(data);
  }

  async addReview(input: CreateReviewInput): Promise<Review> {
    // Writing reviews needs the caller's JWT, so it runs in a server action.
    const { createReviewAction } = await import("@/lib/actions/catalogActions");
    return createReviewAction(input);
  }
}
