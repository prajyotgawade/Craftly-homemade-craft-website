"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Package, AlertCircle } from "lucide-react";
import { Order } from "@/types";
import { useAuth } from "@/context/AuthContext";
import {
  orderRepository,
  ORDERS_UPDATED_EVENT,
} from "@/lib/repositories/orderRepository";
import { isSupabaseMode } from "@/lib/config/dataMode";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { OrderCard } from "@/components/account/OrderCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/utils";

type FilterTab = "all" | "active" | "delivered" | "cancelled";
const PAGE_SIZE = 10;

function OrdersContent() {
  const router = useRouter();
  const { user } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<FilterTab>("all");
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);

  const loadOrders = useCallback(
    async (showSkeleton = true) => {
      if (!user) return;
      if (showSkeleton) setIsLoading(true);
      setLoadError(null);
      try {
        const list = await orderRepository.getOrdersByUser(user.id);
        setOrders(list);
      } catch {
        setLoadError("We couldn't load your orders right now. Please try again.");
      } finally {
        if (showSkeleton) setIsLoading(false);
      }
    },
    [user]
  );

  useEffect(() => {
    loadOrders(true);

    const handleUpdate = () => loadOrders(false);
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "craftly_orders_v1") loadOrders(false);
    };

    window.addEventListener(ORDERS_UPDATED_EVENT, handleUpdate);
    window.addEventListener("storage", handleStorage);

    // Poll faster in mock mode (localStorage edits); in Supabase mode, poll
    // gently only while the tab is visible so tapping filter tabs stays snappy.
    const pollMs = isSupabaseMode() ? 20000 : 4000;
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      void loadOrders(false);
    }, pollMs);

    return () => {
      window.removeEventListener(ORDERS_UPDATED_EVENT, handleUpdate);
      window.removeEventListener("storage", handleStorage);
      clearInterval(interval);
    };
  }, [loadOrders]);

  const handleTabChange = (tab: FilterTab) => {
    setActiveTab(tab);
    setVisibleCount(PAGE_SIZE);
  };

  const filteredOrders = orders.filter((ord) => {
    if (activeTab === "all") return true;
    if (activeTab === "active") {
      return (
        ord.orderStatus === "pending_payment" ||
        ord.orderStatus === "payment_verification" ||
        ord.orderStatus === "confirmed" ||
        ord.orderStatus === "packed" ||
        ord.orderStatus === "shipped" ||
        ord.orderStatus === "out_for_delivery"
      );
    }
    if (activeTab === "delivered") {
      return ord.orderStatus === "delivered";
    }
    if (activeTab === "cancelled") {
      return ord.orderStatus === "cancelled";
    }
    return true;
  });

  const visibleOrders = filteredOrders.slice(0, visibleCount);
  const hasMore = filteredOrders.length > visibleCount;

  const activeCount = orders.filter(
    (o) => o.orderStatus !== "delivered" && o.orderStatus !== "cancelled"
  ).length;
  const deliveredCount = orders.filter((o) => o.orderStatus === "delivered").length;
  const cancelledCount = orders.filter((o) => o.orderStatus === "cancelled").length;

  const emptyCopy: Record<FilterTab, { title: string; description: string }> = {
    all: {
      title: "No orders yet",
      description:
        "Support independent Indian artists. Discover curated ceramics, floral art, handmade jewellery, and home decor.",
    },
    active: {
      title: "No active orders",
      description:
        "You have no orders currently in progress. Browse our handcrafted collections to place your next order.",
    },
    delivered: {
      title: "No delivered orders yet",
      description:
        "Completed deliveries will appear here once your parcels arrive.",
    },
    cancelled: {
      title: "No cancelled orders",
      description: "None of your orders have been cancelled.",
    },
  };

  return (
    <div className="space-y-6 py-2">
      {/* Header and Back Link */}
      <div>
        <Link
          href="/account"
          className="inline-flex items-center gap-1.5 min-h-[44px] text-caption font-medium text-text-secondary hover:text-text-primary transition-colors mb-1"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Account</span>
        </Link>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-display-sm font-bold text-text-primary">
              My Orders
            </h1>
            <p className="text-caption text-text-secondary">
              Track your handcrafted orders and view past purchases ({orders.length} total)
            </p>
          </div>

          <Link
            href="/categories"
            className="inline-flex items-center justify-center self-start sm:self-auto h-11 px-5 min-h-[44px] text-body-sm font-medium rounded-xl bg-surface-soft text-text-primary hover:bg-border/60 border border-border/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Explore More Crafts
          </Link>
        </div>
      </div>

      {/* Filter Tabs */}
      {!isLoading && (
        <div
          role="tablist"
          aria-label="Filter orders by status"
          className="flex items-center gap-2 border-b border-border/80 pb-2 overflow-x-auto no-scrollbar"
        >
          {(
            [
              { id: "all", label: "All", count: orders.length },
              { id: "active", label: "Active", count: activeCount },
              { id: "delivered", label: "Delivered", count: deliveredCount },
              { id: "cancelled", label: "Cancelled", count: cancelledCount },
            ] as const
          ).map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => handleTabChange(tab.id)}
                className={cn(
                  "px-4 py-2 rounded-xl text-caption transition-colors whitespace-nowrap min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  isSelected
                    ? "bg-primary text-white font-semibold shadow-soft-xs"
                    : "text-text-secondary font-medium hover:text-text-primary hover:bg-surface-soft"
                )}
              >
                {tab.label} ({tab.count})
              </button>
            );
          })}
        </div>
      )}

      {/* Orders List / Loading / Error / Empty State */}
      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-40 w-full rounded-2xl" />
        </div>
      ) : loadError ? (
        <div className="p-6 rounded-2xl bg-surface border border-status-error/30 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-status-error mx-auto" />
          <p className="text-body-sm text-text-primary font-medium">{loadError}</p>
          <Button variant="secondary" size="md" onClick={() => loadOrders(true)}>
            Retry
          </Button>
        </div>
      ) : visibleOrders.length > 0 ? (
        <div className="space-y-4">
          {visibleOrders.map((ord) => (
            <OrderCard key={ord.id} order={ord} />
          ))}

          {hasMore && (
            <div className="flex justify-center pt-2">
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
              >
                Load more ({filteredOrders.length - visibleCount} remaining)
              </Button>
            </div>
          )}
        </div>
      ) : (
        <EmptyState
          icon={<Package className="w-8 h-8 text-primary" />}
          title={emptyCopy[activeTab].title}
          description={emptyCopy[activeTab].description}
          actionLabel="Browse Crafts"
          onAction={() => router.push("/categories")}
        />
      )}
    </div>
  );
}

export default function OrdersPage() {
  return (
    <AuthGuard>
      <OrdersContent />
    </AuthGuard>
  );
}
