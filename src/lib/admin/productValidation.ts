import type { Product } from "../../types";

export interface PricingValidationResult {
  valid: boolean;
  error?: string;
  discountPercent: number;
}

/** Price must be a positive whole rupee amount and cannot exceed MRP. */
export function validateProductPricing(price: number, mrp: number): PricingValidationResult {
  if (!Number.isFinite(price) || price <= 0) {
    return { valid: false, error: "Selling price must be greater than ₹0.", discountPercent: 0 };
  }
  if (!Number.isFinite(mrp) || mrp <= 0) {
    return { valid: false, error: "MRP must be greater than ₹0.", discountPercent: 0 };
  }
  if (price > mrp) {
    return {
      valid: false,
      error: "Selling price cannot be higher than MRP.",
      discountPercent: 0,
    };
  }
  return {
    valid: true,
    discountPercent: mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0,
  };
}

export function validateSlugFormat(slug: string): string | undefined {
  if (!slug.trim()) return "Slug is required.";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return "Use lowercase letters, numbers and single hyphens only.";
  }
  if (slug.length > 80) return "Slug must be 80 characters or fewer.";
  return undefined;
}

export function isSlugTaken(
  slug: string,
  products: Product[],
  currentProductId?: string
): boolean {
  return products.some(
    (product) =>
      product.slug.toLowerCase() === slug.toLowerCase() &&
      product.id !== currentProductId
  );
}

export function canDeleteCategory(
  categoryId: string,
  products: Product[]
): { allowed: boolean; productCount: number } {
  const productCount = products.filter(
    (product) => product.categoryId === categoryId && !product.isArchived
  ).length;
  return { allowed: productCount === 0, productCount };
}

export const DEFAULT_LOW_STOCK_THRESHOLD = 3;

export function getLowStockThreshold(product: Product): number {
  return typeof product.lowStockThreshold === "number"
    ? product.lowStockThreshold
    : DEFAULT_LOW_STOCK_THRESHOLD;
}

export function isLowStock(product: Product): boolean {
  if (product.isArchived) return false;
  return product.stock <= getLowStockThreshold(product);
}
