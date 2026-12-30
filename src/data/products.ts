import type { Product } from "@/types";

/**
 * Fallback/local seed products (intentionally empty for a clean storefront start;
 * live products are managed in Supabase via `/admin/products`).
 */
export const initialProducts: Product[] = [];
