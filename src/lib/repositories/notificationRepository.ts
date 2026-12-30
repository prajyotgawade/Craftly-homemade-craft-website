import type { Notification, NotificationType, Order, OrderStatus } from "@/types";
import {
  ORDER_STATUS_TO_NOTIFICATION_TYPE,
  countUnreadNotifications,
  renderNotificationTemplate,
} from "@/lib/notifications";
import { isSupabaseMode } from "@/lib/config/dataMode";
import { lazyAsyncSingleton } from "@/lib/lazy";

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  orderId?: string;
}

export interface NotificationRepository {
  listByUser(userId: string): Promise<Notification[]>;
  getUnreadCount(userId: string): Promise<number>;
  markAsRead(notificationId: string, userId: string): Promise<void>;
  markAllAsRead(userId: string): Promise<void>;
  create(input: CreateNotificationInput): Promise<Notification>;
  createOrderPlacedNotification(order: Order): Promise<Notification>;
  createOrderStatusNotification(
    order: Order,
    status: OrderStatus,
    extra?: { reason?: string }
  ): Promise<Notification | null>;
}

const STORAGE_KEY = "craftly_notifications_v1";
export const NOTIFICATIONS_UPDATED_EVENT = "craftly:notifications-updated";

/**
 * Mock localStorage-backed NotificationRepository.
 * Central template messages come from src/lib/notifications.ts.
 */
export class MockNotificationRepository implements NotificationRepository {
  private emitChange(): void {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT));
    }
  }

  private getStorage(): Notification[] {
    if (typeof window === "undefined") return [];
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      // Normalize legacy entries that used `read` instead of `isRead`
      return parsed.map((item) => {
        const legacy = item as Notification & { read?: boolean };
        return {
          ...legacy,
          isRead:
            typeof legacy.isRead === "boolean"
              ? legacy.isRead
              : Boolean(legacy.read),
        };
      });
    } catch (e) {
      console.error("[MockNotificationRepository] Error reading notifications:", e);
      return [];
    }
  }

  private setStorage(items: Notification[]): void {
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
        this.emitChange();
      } catch (e) {
        console.error("[MockNotificationRepository] Error saving notifications:", e);
      }
    }
  }

  async listByUser(userId: string): Promise<Notification[]> {
    const all = this.getStorage();
    return all
      .filter((n) => n.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async getUnreadCount(userId: string): Promise<number> {
    const userNotifs = await this.listByUser(userId);
    return countUnreadNotifications(userNotifs);
  }

  async markAsRead(notificationId: string, userId: string): Promise<void> {
    const all = this.getStorage();
    let changed = false;
    const next = all.map((n) => {
      if (n.id === notificationId && n.userId === userId && !n.isRead) {
        changed = true;
        return { ...n, isRead: true };
      }
      return n;
    });
    if (changed) {
      this.setStorage(next);
    }
  }

  async markAllAsRead(userId: string): Promise<void> {
    const all = this.getStorage();
    let changed = false;
    const next = all.map((n) => {
      if (n.userId === userId && !n.isRead) {
        changed = true;
        return { ...n, isRead: true };
      }
      return n;
    });
    if (changed) {
      this.setStorage(next);
    }
  }

  async create(input: CreateNotificationInput): Promise<Notification> {
    const all = this.getStorage();
    const notification: Notification = {
      id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: input.userId,
      type: input.type,
      title: input.title,
      message: input.message,
      orderId: input.orderId,
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    this.setStorage([notification, ...all]);
    return notification;
  }

  async createOrderPlacedNotification(order: Order): Promise<Notification> {
    const all = this.getStorage();
    const existing = all.find(
      (n) =>
        n.userId === order.userId &&
        n.orderId === order.id &&
        n.type === "order_placed"
    );
    if (existing) return existing;

    const rendered = renderNotificationTemplate("order_placed", {
      orderNumber: order.orderNumber,
      amount: order.totalPayable,
    });

    return this.create({
      userId: order.userId,
      type: rendered.type,
      title: rendered.title,
      message: rendered.message,
      orderId: order.id,
    });
  }

  async createOrderStatusNotification(
    order: Order,
    status: OrderStatus,
    extra?: { reason?: string }
  ): Promise<Notification | null> {
    const notifType = ORDER_STATUS_TO_NOTIFICATION_TYPE[status];
    if (!notifType) return null;

    const rendered = renderNotificationTemplate(notifType, {
      orderNumber: order.orderNumber,
      amount: order.totalPayable,
      reason: extra?.reason,
    });

    const created = await this.create({
      userId: order.userId,
      type: rendered.type,
      title: rendered.title,
      message: rendered.message,
      orderId: order.id,
    });

    if (status === "cancelled" && order.paymentStatus === "refund_pending") {
      const refundRendered = renderNotificationTemplate("refund_initiated", {
        orderNumber: order.orderNumber,
      });
      await this.create({
        userId: order.userId,
        type: refundRendered.type,
        title: refundRendered.title,
        message: refundRendered.message,
        orderId: order.id,
      });
    }

    return created;
  }
}

export const notificationRepository: NotificationRepository = isSupabaseMode()
  ? // Loaded on first use so supabase-js stays out of the initial bundle.
    lazyAsyncSingleton<NotificationRepository>(() =>
      import("@/lib/supabase/commerceRepositories").then(
        (m) => new m.SupabaseNotificationRepository()
      )
    )
  : new MockNotificationRepository();
