import type { CartItem, CartSummary } from "../types";

export const DEFAULT_SHIPPING_RULES = {
  freeDeliveryThreshold: 999, // ₹999
  flatDeliveryFee: 60, // ₹60
  platformFee: 0, // ₹0
};

/**
 * Calculates item subtotal
 */
export function calculateItemTotal(price: number, quantity: number): number {
  if (price < 0 || quantity < 0) return 0;
  return Math.round(price * quantity);
}

/**
 * Calculates total discount savings between MRP and selling price
 */
export function calculateDiscountAmount(
  price: number,
  mrp: number,
  quantity = 1
): number {
  if (mrp <= price || quantity <= 0) return 0;
  return Math.round((mrp - price) * quantity);
}

/**
 * Comprehensive shopping cart financial calculator.
 * Pure function, config-driven, used across Cart, Checkout, and Order summary.
 */
export function calculateCartSummary(
  items: CartItem[],
  customConfig?: {
    freeDeliveryThreshold?: number;
    flatDeliveryFee?: number;
    standardDeliveryFee?: number;
    platformFee?: number;
  }
): CartSummary {
  const freeThreshold =
    customConfig?.freeDeliveryThreshold ??
    DEFAULT_SHIPPING_RULES.freeDeliveryThreshold;
  const standardFee =
    customConfig?.flatDeliveryFee ??
    customConfig?.standardDeliveryFee ??
    DEFAULT_SHIPPING_RULES.flatDeliveryFee;
  const platFee =
    customConfig?.platformFee ?? DEFAULT_SHIPPING_RULES.platformFee;

  if (!items || items.length === 0) {
    return {
      itemCount: 0,
      subtotal: 0,
      totalMrp: 0,
      totalSavings: 0,
      deliveryFee: 0,
      platformFee: 0,
      totalPayable: 0,
      isFreeDelivery: true,
      amountNeededForFreeDelivery: freeThreshold,
    };
  }

  let itemCount = 0;
  let subtotal = 0;
  let totalMrp = 0;

  for (const item of items) {
    const qty = Math.max(0, Math.floor(item.quantity || 0));
    itemCount += qty;

    const price = Math.max(0, item.product?.price || 0);
    const mrp = Math.max(price, item.product?.mrp || price);

    subtotal += price * qty;
    totalMrp += mrp * qty;
  }

  const totalSavings = Math.max(0, totalMrp - subtotal);
  const isFreeDelivery = subtotal >= freeThreshold;
  const deliveryFee = subtotal === 0 ? 0 : isFreeDelivery ? 0 : standardFee;
  const platformFee = subtotal === 0 ? 0 : platFee;
  const totalPayable = subtotal + deliveryFee + platformFee;
  const amountNeededForFreeDelivery = Math.max(0, freeThreshold - subtotal);

  return {
    itemCount,
    subtotal: Math.round(subtotal),
    totalMrp: Math.round(totalMrp),
    totalSavings: Math.round(totalSavings),
    deliveryFee: Math.round(deliveryFee),
    platformFee: Math.round(platformFee),
    totalPayable: Math.round(totalPayable),
    isFreeDelivery,
    amountNeededForFreeDelivery: Math.round(amountNeededForFreeDelivery),
  };
}
