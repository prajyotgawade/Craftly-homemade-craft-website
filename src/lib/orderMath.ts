import type { OrderStatus } from "../types";

export interface OrderMathItemInput {
  productId: string;
  sellerId: string;
  unitPrice: number;
  mrp: number;
  quantity: number;
}

export interface OrderPricingRules {
  freeDeliveryThreshold: number;
  flatDeliveryFee: number;
  platformFee: number;
  commissionRate: number;
}

export interface CommissionSplit {
  commissionAmount: number;
  sellerEarning: number;
}

export interface OrderItemBreakdown {
  productId: string;
  sellerId: string;
  itemTotal: number;
  discount: number;
  platformCommission: number;
  sellerEarning: number;
}

export interface ComputedOrderTotals {
  itemsTotal: number; // Selling total after product discounts
  totalMrp: number;
  discount: number; // Product savings (totalMrp - itemsTotal)
  deliveryFee: number;
  platformFee: number;
  totalPayable: number;
  isFreeDelivery: boolean;
  commissionRate: number;
  commissionAmount: number;
  sellerEarning: number;
  itemBreakdowns: OrderItemBreakdown[];
}

export interface UtrValidationResult {
  isValid: boolean;
  cleanUtr?: string;
  error?: string;
}

/**
 * Computes platform commission and seller earning on item total only.
 * Delivery and platform fees are never included in seller earnings.
 *
 * Uses integer arithmetic that mirrors Postgres `round(numeric)` exactly:
 * commission_rate is stored as numeric(5,4), so the rate is 4 decimal places
 * and exact half-values round up. Plain `Math.round(total * rate)` can land a
 * hair below a .5 boundary (e.g. 1510 * 0.15) and disagree with the SQL
 * order engine, so we round on integer units instead.
 */
export function calculateCommissionSplit(
  itemsTotalAfterDiscount: number,
  commissionRate = 0.1
): CommissionSplit {
  const safeTotal = Math.max(0, Math.round(itemsTotalAfterDiscount));
  const safeRate = Math.max(0, commissionRate);
  const rateUnits = Math.round(safeRate * 10000); // numeric(5,4) precision
  const commissionAmount = Math.floor((safeTotal * rateUnits + 5000) / 10000);
  const sellerEarning = Math.max(0, safeTotal - commissionAmount);

  return {
    commissionAmount,
    sellerEarning,
  };
}

/**
 * Pure config-driven order total & marketplace commission calculator.
 */
export function calculateOrderTotals(
  items: OrderMathItemInput[],
  rules: OrderPricingRules
): ComputedOrderTotals {
  let itemsTotal = 0;
  let totalMrp = 0;

  const itemBreakdowns: OrderItemBreakdown[] = items.map((item) => {
    const qty = Math.max(0, Math.floor(item.quantity));
    const unitPrice = Math.max(0, Math.round(item.unitPrice));
    const mrp = Math.max(unitPrice, Math.round(item.mrp));
    const itemTotal = unitPrice * qty;
    const itemMrpTotal = mrp * qty;
    const itemDiscount = Math.max(0, itemMrpTotal - itemTotal);

    itemsTotal += itemTotal;
    totalMrp += itemMrpTotal;

    const split = calculateCommissionSplit(itemTotal, rules.commissionRate);

    return {
      productId: item.productId,
      sellerId: item.sellerId,
      itemTotal,
      discount: itemDiscount,
      platformCommission: split.commissionAmount,
      sellerEarning: split.sellerEarning,
    };
  });

  const discount = Math.max(0, totalMrp - itemsTotal);
  const isFreeDelivery = itemsTotal === 0 || itemsTotal >= rules.freeDeliveryThreshold;
  const deliveryFee = itemsTotal === 0 ? 0 : isFreeDelivery ? 0 : Math.max(0, Math.round(rules.flatDeliveryFee));
  const platformFee = itemsTotal === 0 ? 0 : Math.max(0, Math.round(rules.platformFee));
  const totalPayable = itemsTotal + deliveryFee + platformFee;

  const orderSplit = calculateCommissionSplit(itemsTotal, rules.commissionRate);

  return {
    itemsTotal,
    totalMrp,
    discount,
    deliveryFee,
    platformFee,
    totalPayable,
    isFreeDelivery,
    commissionRate: rules.commissionRate,
    commissionAmount: orderSplit.commissionAmount,
    sellerEarning: orderSplit.sellerEarning,
    itemBreakdowns,
  };
}

/**
 * Validates a 12-digit Indian UPI UTR / reference number.
 */
export function validateUtr(utr: string): UtrValidationResult {
  if (!utr || typeof utr !== "string") {
    return { isValid: false, error: "Please enter your 12-digit UPI UTR / reference number." };
  }

  const clean = utr.replace(/\s+/g, "").trim();
  if (!/^[0-9]{12}$/.test(clean)) {
    return {
      isValid: false,
      error: "UTR / reference number must be exactly 12 digits (e.g. 432189012345).",
    };
  }

  return { isValid: true, cleanUtr: clean };
}

/**
 * Cart is cleared ONLY once an order reaches 'confirmed' or 'payment_verification'.
 * Failed, cancelled, or pending_payment attempts keep the cart intact so the user can retry.
 */
export function shouldClearCartForOrderStatus(status: OrderStatus): boolean {
  return status === "confirmed" || status === "payment_verification";
}

/**
 * Finds an existing order for the same user + idempotency key to prevent duplicate
 * orders on double-submit, back-button, or page refresh.
 */
export function findExistingIdempotentOrder<
  T extends { userId: string; idempotencyKey?: string }
>(orders: T[], userId: string, idempotencyKey: string): T | null {
  if (!idempotencyKey) return null;
  return (
    orders.find(
      (o) => o.userId === userId && o.idempotencyKey === idempotencyKey
    ) || null
  );
}
