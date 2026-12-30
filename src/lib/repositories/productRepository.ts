import type {
  Product,
  ProductFilterParams,
  PaginatedProducts,
  ProductSortOption,
  Review,
  ReviewSummary,
  ReviewSortOption,
  CreateReviewInput,
} from "@/types";
import { initialProducts } from "@/data/products";
import { initialReviews } from "@/data/reviews";
import {
  STORAGE_KEYS,
  makeId,
  readCollection,
  writeCollection,
} from "./mockStore";
import { calculateReviewSummary } from "@/lib/reviewStats";
import { isSupabaseMode } from "@/lib/config/dataMode";
import { normalizeImageAssets } from "@/lib/images";
import { lazyAsyncSingleton } from "@/lib/lazy";

export interface IProductRepository {
  getProducts(params?: ProductFilterParams): Promise<PaginatedProducts>;
  getProductBySlug(slug: string): Promise<Product | null>;
  getProductById(id: string): Promise<Product | null>;
  getProductsByIds(ids: string[]): Promise<Product[]>;
  getRelatedProducts(
    productId: string,
    categorySlug: string,
    limit?: number
  ): Promise<Product[]>;
  getNewArrivals(limit?: number): Promise<Product[]>;
  getBestsellers(limit?: number): Promise<Product[]>;
  getFeatured(limit?: number): Promise<Product[]>;
  searchProducts(query: string, limit?: number): Promise<Product[]>;
  getPopularSearches(): Promise<string[]>;

  getReviews(
    productId: string,
    options?: { sort?: ReviewSortOption; page?: number; limit?: number }
  ): Promise<{ reviews: Review[]; total: number; hasMore: boolean }>;
  getReviewSummary(productId: string): Promise<ReviewSummary>;
  addReview(input: CreateReviewInput): Promise<Review>;
}

const simulateDelay = (ms = 180): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

function isStorefrontVisible(product: Product): boolean {
  return product.isActive !== false && product.isArchived !== true;
}

function readProducts(): Product[] {
  // Hydrate rows written before Phase 8C, where images were plain strings.
  return readCollection<Product>(STORAGE_KEYS.products, initialProducts).map(
    (product) => ({ ...product, images: normalizeImageAssets(product.images) })
  );
}

function readReviews(): Review[] {
  return readCollection<Review>(STORAGE_KEYS.reviews, initialReviews);
}

function recalculateProductRating(productId: string): void {
  const products = readProducts();
  const index = products.findIndex((product) => product.id === productId);
  if (index === -1) return;

  const summary = calculateReviewSummary(readReviews(), productId);
  products[index] = {
    ...products[index],
    rating: summary.average,
    reviewCount: summary.total,
  };
  writeCollection(STORAGE_KEYS.products, products, "products");
}

class MockProductRepository implements IProductRepository {
  async getProducts(params: ProductFilterParams = {}): Promise<PaginatedProducts> {
    await simulateDelay();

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

    let filtered = readProducts().filter(isStorefrontVisible);

    if (category) {
      filtered = filtered.filter(
        (product) =>
          product.categorySlug.toLowerCase() === category.toLowerCase() ||
          product.categoryId.toLowerCase() === category.toLowerCase()
      );
    }
    if (minPrice !== undefined) filtered = filtered.filter((p) => p.price >= minPrice);
    if (maxPrice !== undefined) filtered = filtered.filter((p) => p.price <= maxPrice);
    if (minRating !== undefined && minRating > 0) {
      filtered = filtered.filter((p) => p.rating >= minRating);
    }
    if (isNew !== undefined) {
      filtered = filtered.filter((p) => Boolean(p.isNew) === isNew);
    }
    if (isBestseller !== undefined) {
      filtered = filtered.filter((p) => Boolean(p.isBestseller) === isBestseller);
    }

    if (query && query.trim()) {
      const q = query.trim().toLowerCase();
      filtered = filtered.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.sellerName.toLowerCase().includes(q) ||
          p.tags.some((tag) => tag.toLowerCase().includes(q)) ||
          p.materials?.some((material) => material.toLowerCase().includes(q))
      );
    }

    filtered = this.sortProducts(filtered, sort);

    const total = filtered.length;
    const startIndex = (page - 1) * limit;
    const products = filtered.slice(startIndex, startIndex + limit);

    return {
      products,
      total,
      page,
      limit,
      hasMore: startIndex + limit < total,
    };
  }

  async getProductBySlug(slug: string): Promise<Product | null> {
    await simulateDelay(100);
    return (
      readProducts().find(
        (product) => product.slug === slug && isStorefrontVisible(product)
      ) || null
    );
  }

  async getProductById(id: string): Promise<Product | null> {
    await simulateDelay(100);
    return readProducts().find((product) => product.id === id) || null;
  }

  async getProductsByIds(ids: string[]): Promise<Product[]> {
    await simulateDelay(120);
    return readProducts().filter(
      (product) => ids.includes(product.id) && isStorefrontVisible(product)
    );
  }

  async getRelatedProducts(
    productId: string,
    categorySlug: string,
    limit = 4
  ): Promise<Product[]> {
    await simulateDelay(100);
    return readProducts()
      .filter(
        (product) =>
          product.id !== productId &&
          product.categorySlug === categorySlug &&
          isStorefrontVisible(product)
      )
      .slice(0, limit);
  }

  async getNewArrivals(limit = 6): Promise<Product[]> {
    await simulateDelay(100);
    return readProducts()
      .filter((product) => product.isNew && isStorefrontVisible(product))
      .slice(0, limit);
  }

  async getBestsellers(limit = 6): Promise<Product[]> {
    await simulateDelay(100);
    return readProducts()
      .filter((product) => product.isBestseller && isStorefrontVisible(product))
      .slice(0, limit);
  }

  async getFeatured(limit = 6): Promise<Product[]> {
    await simulateDelay(100);
    return readProducts()
      .filter((product) => product.isFeatured && isStorefrontVisible(product))
      .slice(0, limit);
  }

  async searchProducts(query: string, limit = 8): Promise<Product[]> {
    await simulateDelay(120);
    if (!query.trim()) return [];
    const q = query.trim().toLowerCase();
    return readProducts()
      .filter(
        (product) =>
          isStorefrontVisible(product) &&
          (product.title.toLowerCase().includes(q) ||
            product.description.toLowerCase().includes(q) ||
            product.category.toLowerCase().includes(q) ||
            product.sellerName.toLowerCase().includes(q) ||
            product.tags.some((tag) => tag.toLowerCase().includes(q)))
      )
      .slice(0, limit);
  }

  async getPopularSearches(): Promise<string[]> {
    await simulateDelay(60);
    const active = readProducts().filter(isStorefrontVisible);
    const categories = Array.from(
      new Set(active.map((product) => product.category).filter(Boolean))
    );
    return categories.slice(0, 6);
  }

  async getReviews(
    productId: string,
    options: { sort?: ReviewSortOption; page?: number; limit?: number } = {}
  ): Promise<{ reviews: Review[]; total: number; hasMore: boolean }> {
    await simulateDelay(100);
    const { sort = "recent", page = 1, limit = 5 } = options;

    let items = readReviews().filter(
      (review) => review.productId === productId && !review.isHidden
    );

    switch (sort) {
      case "highest":
        items = [...items].sort((a, b) => b.rating - a.rating);
        break;
      case "lowest":
        items = [...items].sort((a, b) => a.rating - b.rating);
        break;
      default:
        items = [...items].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
    }

    const total = items.length;
    const startIndex = (page - 1) * limit;
    return {
      reviews: items.slice(startIndex, startIndex + limit),
      total,
      hasMore: startIndex + limit < total,
    };
  }

  async getReviewSummary(productId: string): Promise<ReviewSummary> {
    await simulateDelay(80);
    return calculateReviewSummary(readReviews(), productId);
  }

  async addReview(input: CreateReviewInput): Promise<Review> {
    await simulateDelay(220);
    const currentReviews = readReviews();

    if (input.userId && input.orderId) {
      const duplicate = currentReviews.find(
        (review) =>
          review.productId === input.productId &&
          review.userId === input.userId &&
          review.orderId === input.orderId
      );
      if (duplicate) {
        throw new Error("You have already reviewed this product for this order.");
      }
    }

    const newReview: Review = {
      id: makeId("rev_user"),
      productId: input.productId,
      orderId: input.orderId,
      userId: input.userId || makeId("usr_guest"),
      userName: input.authorName.trim() || "Craftly Customer",
      rating: Math.min(5, Math.max(1, input.rating)),
      title: input.title.trim(),
      comment: input.comment.trim(),
      verifiedPurchase: true,
      isHidden: false,
      createdAt: new Date().toISOString(),
    };

    writeCollection(STORAGE_KEYS.reviews, [newReview, ...currentReviews], "reviews");
    recalculateProductRating(input.productId);
    return newReview;
  }

  private sortProducts(products: Product[], sort: ProductSortOption): Product[] {
    switch (sort) {
      case "price_asc":
        return [...products].sort((a, b) => a.price - b.price);
      case "price_desc":
        return [...products].sort((a, b) => b.price - a.price);
      case "rating":
        return [...products].sort((a, b) => b.rating - a.rating);
      case "newest":
        return [...products].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
      default:
        return products;
    }
  }
}

export const productRepository: IProductRepository = isSupabaseMode()
  ? // Loaded on first use so supabase-js stays out of the initial bundle.
    lazyAsyncSingleton<IProductRepository>(() =>
      import("@/lib/supabase/catalogRepositories").then(
        (m) => new m.SupabaseProductRepository()
      )
    )
  : new MockProductRepository();
