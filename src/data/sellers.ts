import type { AdminSeller } from "@/types/admin";
import { SELLER_CONFIG } from "@/config/admins";

/**
 * Local fallback seller list (empty in production; live sellers are stored in
 * the `sellers` table in Supabase and managed in `/admin/sellers`).
 */
export const initialSellers: AdminSeller[] = SELLER_CONFIG.map((entry) => ({
  id: `seller_account_${entry.sellerId.replace(/^seller_/, "")}`,
  sellerId: entry.sellerId,
  displayName: entry.displayName,
  email: entry.email,
  businessName: entry.displayName,
  isActive: true,
  joinedAt: "2026-01-10T10:00:00.000Z",
}));
