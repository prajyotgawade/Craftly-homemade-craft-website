/**
 * Craftly Admin & Seller Configuration (Local Fallback)
 *
 * In Supabase mode (`NEXT_PUBLIC_DATA_MODE=supabase`), admin and seller access
 * is controlled solely by `public.admin_emails` and `public.sellers` in Postgres.
 * Demo entries have been removed for a clean launch start.
 */

export interface SellerConfigEntry {
  email: string;
  sellerId: string;
  displayName: string;
}

/** Platform owner emails for local mock mode (empty by default). */
export const ADMIN_EMAILS: string[] = [];

/** Seller (artisan) accounts for local mock mode (empty by default). */
export const SELLER_CONFIG: SellerConfigEntry[] = [];

/**
 * Check if a user email has admin access in mock mode.
 */
export function isAdminEmail(email: string): boolean {
  return ADMIN_EMAILS.includes(email.toLowerCase());
}

/**
 * Get seller config for a user email, if they are a configured seller.
 */
export function getSellerConfigByEmail(email: string): SellerConfigEntry | undefined {
  return SELLER_CONFIG.find((s) => s.email.toLowerCase() === email.toLowerCase());
}

/**
 * Get seller config by sellerId.
 */
export function getSellerConfigById(sellerId: string): SellerConfigEntry | undefined {
  return SELLER_CONFIG.find((s) => s.sellerId === sellerId);
}

/**
 * Determine the admin panel role for a user in mock mode.
 */
export function getAdminRole(user: { email: string } | null): "admin" | "seller" | null {
  if (!user?.email) return null;
  const email = user.email.toLowerCase();
  if (ADMIN_EMAILS.includes(email)) return "admin";
  if (SELLER_CONFIG.some((s) => s.email.toLowerCase() === email)) return "seller";
  return null;
}
