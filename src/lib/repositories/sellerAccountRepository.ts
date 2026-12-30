import type { AdminSeller } from "@/types/admin";
import { initialSellers } from "@/data/sellers";
import { STORAGE_KEYS, readCollection } from "./mockStore";

/**
 * Lightweight account lookup used before an admin role is resolved.
 * This is intentionally outside the role-scoped admin repository.
 */
export function getSellerAccounts(): AdminSeller[] {
  return readCollection<AdminSeller>(STORAGE_KEYS.sellers, initialSellers);
}

export function getSellerAccountByEmail(email: string): AdminSeller | undefined {
  return getSellerAccounts().find(
    (seller) => seller.email.toLowerCase() === email.toLowerCase()
  );
}

export function getSellerAccountBySellerId(
  sellerId: string
): AdminSeller | undefined {
  return getSellerAccounts().find((seller) => seller.sellerId === sellerId);
}
