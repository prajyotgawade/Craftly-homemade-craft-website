import type { OrderStatus, PaymentStatus } from "../types";

export const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ["payment_verification", "confirmed", "cancelled"],
  payment_verification: ["confirmed", "cancelled"],
  confirmed: ["packed", "cancelled"],
  packed: ["shipped", "cancelled"],
  shipped: ["out_for_delivery", "delivered"],
  out_for_delivery: ["delivered"],
  delivered: [],
  cancelled: [],
};

export const CANCELLABLE_ORDER_STATUSES: OrderStatus[] = [
  "pending_payment",
  "payment_verification",
  "confirmed",
];

export const ORDER_TIMELINE_STEPS: Array<{
  status: OrderStatus;
  label: string;
}> = [
  { status: "pending_payment", label: "Order placed" },
  { status: "confirmed", label: "Payment confirmed" },
  { status: "packed", label: "Packed" },
  { status: "shipped", label: "Shipped" },
  { status: "out_for_delivery", label: "Out for delivery" },
  { status: "delivered", label: "Delivered" },
];

export function getAllowedNextStatuses(current: OrderStatus): OrderStatus[] {
  return ALLOWED_ORDER_TRANSITIONS[current] ?? [];
}

export function isOrderTransitionAllowed(
  current: OrderStatus,
  next: OrderStatus
): boolean {
  return getAllowedNextStatuses(current).includes(next);
}

export function canCancelOrder(status: OrderStatus): boolean {
  return CANCELLABLE_ORDER_STATUSES.includes(status);
}

export function resolvePaymentStatusOnCancellation(
  currentPaymentStatus: PaymentStatus
): PaymentStatus {
  if (currentPaymentStatus === "paid") {
    return "refund_pending";
  }
  return currentPaymentStatus;
}
