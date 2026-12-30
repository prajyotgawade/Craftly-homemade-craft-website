/**
 * Pure cart / wishlist merge rules used when a guest signs in and their
 * localStorage copy is folded into the Supabase database.
 *
 * Cart: the higher quantity of the two wins, then the result is capped at
 * live stock and the hard limit of 10 units per line.
 * Wishlist: a plain union of both lists.
 *
 * Kept dependency-free so it can be unit tested without a Supabase client.
 */

export interface CartMergeLine {
  productId: string;
  quantity: number;
}

export const MAX_LINE_QUANTITY = 10;

/**
 * Combines remote and guest lines per product, keeping the higher quantity.
 */
export function maxCartQuantities(
  remote: CartMergeLine[],
  guest: CartMergeLine[]
): Map<string, number> {
  const quantities = new Map<string, number>();

  for (const line of [...remote, ...guest]) {
    if (!line || typeof line.productId !== "string" || !line.productId) continue;
    const quantity = Math.max(1, Math.floor(Number(line.quantity) || 1));
    const current = quantities.get(line.productId) || 0;
    if (quantity > current) quantities.set(line.productId, quantity);
  }

  return quantities;
}

/**
 * Applies the stock/10 cap to merged quantities.
 * `maxForProduct` returns live stock (0 or undefined means the product is
 * gone — the line then collapses to the minimum of 1 so the cart still
 * re-validates it against the live catalog on the next load).
 */
export function capCartQuantities(
  quantities: Map<string, number>,
  maxForProduct: (productId: string) => number
): CartMergeLine[] {
  return [...quantities.entries()].map(([productId, quantity]) => {
    const stock = Math.floor(Number(maxForProduct(productId)) || 0);
    const cap = Math.max(1, Math.min(MAX_LINE_QUANTITY, stock));
    return { productId, quantity: Math.min(quantity, cap) };
  });
}

/** Higher quantity wins, then the stock/10 cap is applied. */
export function mergeCartLines(
  remote: CartMergeLine[],
  guest: CartMergeLine[],
  maxForProduct: (productId: string) => number
): CartMergeLine[] {
  return capCartQuantities(maxCartQuantities(remote, guest), maxForProduct);
}

/** Union of the remote and guest wishlists, de-duplicated and order-stable. */
export function unionWishlistIds(
  remote: string[] | undefined,
  guest: string[] | undefined
): string[] {
  const seen = new Set<string>();
  const union: string[] = [];
  for (const id of [...(remote || []), ...(guest || [])]) {
    if (typeof id !== "string" || !id || seen.has(id)) continue;
    seen.add(id);
    union.push(id);
  }
  return union;
}
