import type { Notification, NotificationType, OrderStatus } from "../types";

export interface NotificationTemplateContext {
  orderNumber: string;
  amount?: number;
  reason?: string;
}

export interface RenderedNotificationContent {
  type: NotificationType;
  title: string;
  message: string;
}

export const ORDER_STATUS_TO_NOTIFICATION_TYPE: Partial<
  Record<OrderStatus, NotificationType>
> = {
  pending_payment: "order_placed",
  payment_verification: "payment_verification",
  confirmed: "payment_confirmed",
  packed: "order_packed",
  shipped: "order_shipped",
  out_for_delivery: "out_for_delivery",
  delivered: "order_delivered",
  cancelled: "order_cancelled",
};

export const NOTIFICATION_TEMPLATES: Record<
  NotificationType,
  (ctx: NotificationTemplateContext) => { title: string; message: string }
> = {
  order_placed: ({ orderNumber, amount }) => ({
    title: "Order placed",
    message:
      amount !== undefined
        ? `Order #${orderNumber} for ₹${amount.toLocaleString("en-IN")} has been placed.`
        : `Order #${orderNumber} has been placed.`,
  }),
  payment_verification: ({ orderNumber }) => ({
    title: "Payment under verification",
    message: `We received your UPI reference for order #${orderNumber} and are verifying your payment.`,
  }),
  payment_confirmed: ({ orderNumber }) => ({
    title: "Order confirmed",
    message: `Payment confirmed for order #${orderNumber}. Your order is now confirmed.`,
  }),
  order_packed: ({ orderNumber }) => ({
    title: "Order packed",
    message: `Good news! Order #${orderNumber} has been handcrafted, packed, and is ready for dispatch.`,
  }),
  order_shipped: ({ orderNumber }) => ({
    title: "Order shipped",
    message: `Order #${orderNumber} has been shipped and is on its way to you.`,
  }),
  out_for_delivery: ({ orderNumber }) => ({
    title: "Out for delivery",
    message: `Order #${orderNumber} is out for delivery today. Please keep your phone handy.`,
  }),
  order_delivered: ({ orderNumber }) => ({
    title: "Order delivered",
    message: `Order #${orderNumber} has been delivered. We hope you love your handcrafted piece!`,
  }),
  order_cancelled: ({ orderNumber, reason }) => ({
    title: "Order cancelled",
    message: reason
      ? `Order #${orderNumber} was cancelled (${reason}).`
      : `Order #${orderNumber} has been cancelled.`,
  }),
  refund_initiated: ({ orderNumber }) => ({
    title: "Refund initiated",
    message: `Refund initiated for order #${orderNumber}. It will be processed within 5–7 business days.`,
  }),
};

export function renderNotificationTemplate(
  type: NotificationType,
  ctx: NotificationTemplateContext
): RenderedNotificationContent {
  const rendered = NOTIFICATION_TEMPLATES[type](ctx);
  return {
    type,
    title: rendered.title,
    message: rendered.message,
  };
}

export function countUnreadNotifications(notifications: Pick<Notification, "isRead">[]): number {
  return notifications.reduce((count, n) => (n.isRead ? count : count + 1), 0);
}

export function formatUnreadBadgeCount(unreadCount: number): string | null {
  if (unreadCount <= 0) return null;
  if (unreadCount > 9) return "9+";
  return String(unreadCount);
}

export function groupNotificationsByDate<T extends { createdAt: string }>(
  notifications: T[],
  now = new Date()
): { today: T[]; earlier: T[] } {
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();

  const today: T[] = [];
  const earlier: T[] = [];

  for (const item of notifications) {
    const itemMs = new Date(item.createdAt).getTime();
    if (itemMs >= startOfToday) {
      today.push(item);
    } else {
      earlier.push(item);
    }
  }

  return { today, earlier };
}
