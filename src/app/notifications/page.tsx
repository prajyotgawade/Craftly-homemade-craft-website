"use client";

import React from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  Package,
  Truck,
  CheckCircle2,
  XCircle,
  Clock,
  CheckCheck,
} from "lucide-react";
import { Notification, NotificationType } from "@/types";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { useNotifications } from "@/context/NotificationContext";
import { groupNotificationsByDate } from "@/lib/notifications";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/utils";

function getNotificationIcon(type: NotificationType) {
  switch (type) {
    case "order_delivered":
    case "payment_confirmed":
      return <CheckCircle2 className="w-4 h-4 text-status-success" />;
    case "order_shipped":
    case "out_for_delivery":
      return <Truck className="w-4 h-4 text-primary" />;
    case "order_cancelled":
      return <XCircle className="w-4 h-4 text-status-error" />;
    case "payment_verification":
    case "refund_initiated":
      return <Clock className="w-4 h-4 text-status-warning" />;
    default:
      return <Package className="w-4 h-4 text-primary" />;
  }
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function NotificationsContent() {
  const router = useRouter();
  const { notifications, unreadCount, isLoading, markAsRead, markAllAsRead } =
    useNotifications();

  const handleOpen = async (notif: Notification) => {
    if (!notif.isRead) {
      await markAsRead(notif.id);
    }
    if (notif.orderId) {
      router.push(`/account/orders/${encodeURIComponent(notif.orderId)}`);
    } else {
      router.push("/account/orders");
    }
  };

  const { today, earlier } = groupNotificationsByDate(notifications);

  const renderSection = (title: string, items: Notification[]) => {
    if (items.length === 0) return null;
    return (
      <section className="space-y-3" aria-label={title}>
        <h2 className="text-caption font-semibold text-text-muted uppercase tracking-wider px-1">
          {title}
        </h2>
        <div className="space-y-2.5">
          {items.map((notif) => (
            <button
              key={notif.id}
              type="button"
              onClick={() => handleOpen(notif)}
              className={cn(
                "w-full text-left p-4 rounded-2xl border transition-all flex items-start gap-3.5 min-h-[68px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                notif.isRead
                  ? "bg-surface border-border/70 hover:border-border"
                  : "bg-primary-subtle/20 border-primary/30 shadow-soft-xs hover:border-primary/50"
              )}
            >
              <div className="w-9 h-9 rounded-xl bg-surface-soft border border-border/60 flex items-center justify-center shrink-0 mt-0.5">
                {getNotificationIcon(notif.type)}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-body-sm font-semibold text-text-primary truncate">
                    {notif.title}
                  </h3>
                  <span className="text-[11px] text-text-muted shrink-0">
                    {formatTimestamp(notif.createdAt)}
                  </span>
                </div>
                <p className="text-caption text-text-secondary mt-1 leading-relaxed">
                  {notif.message}
                </p>
              </div>

              {!notif.isRead && (
                <span
                  aria-label="Unread"
                  className="w-2.5 h-2.5 rounded-full bg-primary shrink-0 mt-2"
                />
              )}
            </button>
          ))}
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-6 py-2 max-w-2xl">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-display-sm font-bold text-text-primary">
              Notifications
            </h1>
            {unreadCount > 0 && (
              <Badge variant="primary" size="sm">
                {unreadCount} unread
              </Badge>
            )}
          </div>
          <p className="text-caption text-text-secondary">
            Order confirmations, shipping updates, and status alerts
          </p>
        </div>

        {unreadCount > 0 && (
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={markAllAsRead}
            leftIcon={<CheckCheck className="w-4 h-4 text-primary" />}
          >
            Mark all as read
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
        </div>
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={<Bell className="w-8 h-8 text-primary" />}
          title="No notifications yet"
          description="When you place an order or your parcel status changes, updates will appear right here."
          actionLabel="View My Orders"
          onAction={() => router.push("/account/orders")}
        />
      ) : (
        <div className="space-y-6">
          {renderSection("Today", today)}
          {renderSection("Earlier", earlier)}
        </div>
      )}
    </div>
  );
}

export default function NotificationsPage() {
  return (
    <AuthGuard>
      <NotificationsContent />
    </AuthGuard>
  );
}
