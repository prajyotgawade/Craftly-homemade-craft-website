import type { BannerSlide } from "@/types";

/**
 * Fallback/local seed banners (intentionally empty for a clean storefront start;
 * live banners are managed in Supabase via `/admin/banners`).
 */
export const initialBanners: BannerSlide[] = [];
