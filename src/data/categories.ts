import type { Category } from "@/types";

/**
 * Fallback/local seed categories (intentionally empty for a clean storefront start;
 * live categories are managed in Supabase via `/admin/categories`).
 */
export const initialCategories: Category[] = [];
