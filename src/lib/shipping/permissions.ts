/**
 * Shipping permission rules (Phase 8E) — pure and testable.
 *
 * The server actions call this AFTER loading the order through the
 * caller's RLS-scoped view and AFTER asking the database whether the
 * caller's seller owns items in the order. Keeping the decision itself
 * pure means the customer-denied / seller-scoped / admin-any matrix is
 * covered by Node tests without a database.
 */

export type ShippingRole = "admin" | "seller" | "customer" | string;

/**
 * May this caller perform shipping actions on this order?
 *   * admin    → any order they can read (admins read all),
 *   * seller   → only orders both readable AND containing their own items,
 *   * customer → never, even for their own order.
 */
export function canManageShipments(
  role: ShippingRole,
  orderVisible: boolean,
  sellerOwnsOrder: boolean
): boolean {
  if (!orderVisible) return false;
  if (role === "admin") return true;
  if (role === "seller") return sellerOwnsOrder;
  return false;
}
