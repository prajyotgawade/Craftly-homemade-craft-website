import type { Order, OrderItem } from "../../types";
import { calculateCommissionSplit } from "../orderMath";

/**
 * Earnings are always derived from the stored order/item fields written at
 * checkout. The platform commission is therefore stable even if the global
 * commission rate changes later.
 */

export function getDeliveredAt(order: Order): string | undefined {
  const delivered = [...(order.statusHistory || [])]
    .reverse()
    .find((entry) => entry.status === "delivered");
  return delivered?.timestamp || (order.orderStatus === "delivered" ? order.updatedAt : undefined);
}

export function addDays(iso: string, days: number): string {
  const date = new Date(iso);
  date.setDate(date.getDate() + days);
  return date.toISOString();
}

export function getPayoutEligibleOn(order: Order, holdDays: number): string | undefined {
  const deliveredAt = getDeliveredAt(order);
  if (!deliveredAt) return undefined;
  return addDays(deliveredAt, Math.max(0, holdDays));
}

export function isPayoutEligible(
  order: Order,
  holdDays: number,
  now: Date = new Date()
): boolean {
  if (order.orderStatus !== "delivered") return false;
  const eligibleOn = getPayoutEligibleOn(order, holdDays);
  if (!eligibleOn) return false;
  return new Date(eligibleOn).getTime() <= now.getTime();
}

export interface ItemEarnings {
  grossSales: number;
  commission: number;
  netEarnings: number;
}

function itemCommission(item: OrderItem): number {
  if (typeof item.platformCommission === "number") return item.platformCommission;
  const rate = typeof item.commissionRate === "number" ? item.commissionRate : 0;
  return calculateCommissionSplit(item.itemTotal, rate).commissionAmount;
}

function itemNet(item: OrderItem): number {
  if (typeof item.sellerEarning === "number") return item.sellerEarning;
  return item.itemTotal - itemCommission(item);
}

export function calculateItemEarnings(
  order: Order,
  sellerId?: string
): ItemEarnings {
  const items = sellerId
    ? order.items.filter((item) => item.sellerId === sellerId)
    : order.items;

  return items.reduce<ItemEarnings>(
    (total, item) => {
      total.grossSales += item.itemTotal;
      total.commission += itemCommission(item);
      total.netEarnings += itemNet(item);
      return total;
    },
    { grossSales: 0, commission: 0, netEarnings: 0 }
  );
}

export interface EarningsTotals {
  grossSales: number;
  commissionDeducted: number;
  netEarnings: number;
  eligiblePayout: number;
  pendingPayout: number;
  paidOut: number;
  deliveredOrders: number;
}

/**
 * Calculates seller earnings from delivered orders only. Unpaid delivered
 * items become "eligible" once the hold period has elapsed; everything else
 * unpaid is reported as pending/on hold.
 */
export function calculateEarningsTotals(
  orders: Order[],
  sellerId: string | undefined,
  holdDays: number,
  now: Date = new Date()
): EarningsTotals {
  const totals: EarningsTotals = {
    grossSales: 0,
    commissionDeducted: 0,
    netEarnings: 0,
    eligiblePayout: 0,
    pendingPayout: 0,
    paidOut: 0,
    deliveredOrders: 0,
  };

  for (const order of orders) {
    if (order.orderStatus !== "delivered") continue;
    const items = sellerId
      ? order.items.filter((item) => item.sellerId === sellerId)
      : order.items;
    if (items.length === 0) continue;

    totals.deliveredOrders += 1;
    const eligible = isPayoutEligible(order, holdDays, now);

    for (const item of items) {
      const commission = itemCommission(item);
      const net = itemNet(item);
      totals.grossSales += item.itemTotal;
      totals.commissionDeducted += commission;
      totals.netEarnings += net;

      if (item.payoutStatus === "paid") {
        totals.paidOut += net;
      } else if (eligible) {
        totals.eligiblePayout += net;
      } else {
        totals.pendingPayout += net;
      }
    }
  }

  return totals;
}

export function getCommissionRateForOrder(order: Order): number {
  if (typeof order.commissionRate === "number") return order.commissionRate;
  const firstItem = order.items[0];
  return firstItem?.commissionRate ?? 0.1;
}
