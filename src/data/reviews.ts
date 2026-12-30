import type { Review } from "@/types";

/**
 * Fallback/local seed reviews (intentionally empty for a clean storefront start;
 * real customer reviews are stored in Supabase after verified deliveries).
 */
export const initialReviews: Review[] = [];
