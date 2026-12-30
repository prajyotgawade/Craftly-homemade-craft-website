"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";
import { useRouter } from "next/navigation";
import { Notification } from "@/types";
import { useAuth } from "@/context/AuthContext";
import {
  notificationRepository,
  NOTIFICATIONS_UPDATED_EVENT,
} from "@/lib/repositories/notificationRepository";
import { countUnreadNotifications } from "@/lib/notifications";
import { useToast } from "@/components/ui/Toast";
import { isSupabaseMode } from "@/lib/config/dataMode";

export interface NotificationContextValue {
  notifications: Notification[];
  unreadCount: number;
  isLoading: boolean;
  markAsRead: (notificationId: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  refresh: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextValue | undefined>(
  undefined
);

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user, isAuthenticated } = useAuth();
  const { showToast } = useToast();
  const router = useRouter();

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const initializedUserRef = useRef<string | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());

  const loadNotifications = useCallback(
    async (notifyNew = true) => {
      if (!user || !isAuthenticated) {
        setNotifications([]);
        setIsLoading(false);
        initializedUserRef.current = null;
        seenIdsRef.current = new Set();
        return;
      }

      const list = await notificationRepository.listByUser(user.id);
      setNotifications(list);
      setIsLoading(false);

      if (initializedUserRef.current !== user.id) {
        initializedUserRef.current = user.id;
        seenIdsRef.current = new Set(list.map((n) => n.id));
        return;
      }

      if (notifyNew) {
        const newlyArrived = list.filter(
          (n) => !seenIdsRef.current.has(n.id) && !n.isRead
        );
        newlyArrived.forEach((n) => seenIdsRef.current.add(n.id));

        if (newlyArrived.length > 0) {
          const latest = newlyArrived[0];
          const targetHref = latest.orderId
            ? `/account/orders/${encodeURIComponent(latest.orderId)}`
            : "/notifications";

          showToast({
            type: "info",
            title: latest.title,
            description: latest.message,
            duration: 4500,
            action: {
              label: "View",
              onClick: () => {
                notificationRepository.markAsRead(latest.id, user.id);
                router.push(targetHref);
              },
            },
          });
        }
      } else {
        list.forEach((n) => seenIdsRef.current.add(n.id));
      }
    },
    [user, isAuthenticated, showToast, router]
  );

  useEffect(() => {
    if (!isAuthenticated || !user) {
      setNotifications([]);
      initializedUserRef.current = null;
      seenIdsRef.current = new Set();
      return;
    }

    setIsLoading(true);
    loadNotifications(false);

    const handleCustomUpdate = () => {
      loadNotifications(true);
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === "craftly_notifications_v1") {
        loadNotifications(true);
      }
    };

    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, handleCustomUpdate);
    window.addEventListener("storage", handleStorage);

    // Realtime bell updates in Supabase mode, with a 15 second polling
    // fallback. Mock mode keeps its faster local polling. The Supabase
    // subscription (and supabase-js with it) loads on first use so it stays
    // out of the initial bundle; it only ever runs for signed-in shoppers.
    let unsubscribeRealtime: (() => void) | undefined;
    let realtimeDisposed = false;
    if (isSupabaseMode()) {
      void import("@/lib/supabase/commerceRepositories")
        .then((m) => {
          if (!realtimeDisposed) {
            unsubscribeRealtime = m.subscribeToNotificationChanges(user.id, () => {
              loadNotifications(true);
            });
          }
        })
        .catch((error) => {
          console.error("[NotificationContext] Realtime subscription failed:", error);
        });
    }

    const interval = setInterval(
      () => {
        loadNotifications(true);
      },
      isSupabaseMode() ? 15000 : 4000
    );

    return () => {
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, handleCustomUpdate);
      window.removeEventListener("storage", handleStorage);
      realtimeDisposed = true;
      unsubscribeRealtime?.();
      clearInterval(interval);
    };
  }, [isAuthenticated, user, loadNotifications]);

  const markAsRead = useCallback(
    async (notificationId: string) => {
      if (!user) return;
      await notificationRepository.markAsRead(notificationId, user.id);
      await loadNotifications(false);
    },
    [user, loadNotifications]
  );

  const markAllAsRead = useCallback(async () => {
    if (!user) return;
    await notificationRepository.markAllAsRead(user.id);
    await loadNotifications(false);
  }, [user, loadNotifications]);

  const unreadCount = countUnreadNotifications(notifications);

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        isLoading,
        markAsRead,
        markAllAsRead,
        refresh: () => loadNotifications(false),
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error("useNotifications must be used within a NotificationProvider");
  }
  return ctx;
}
