"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Package,
  IndianRupee,
  AlertTriangle,
  TrendingUp,
  Boxes,
  Wallet,
  ChevronRight,
  ShoppingBag,
} from "lucide-react";
import type { DashboardData, DateRangeFilter } from "@/types/admin";
import { useAdminUser } from "@/components/admin/AdminLayout";
import { adminRepository } from "@/lib/repositories/adminRepositories";
import {
  AdminErrorState,
  AdminPageHeader,
  AdminStatCard,
  AdminSkeleton,
} from "@/components/admin/AdminUI";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatINR, cn } from "@/lib/utils";
import { subscribeToDataUpdates } from "@/lib/repositories/mockStore";
import { ORDERS_UPDATED_EVENT } from "@/lib/repositories/orderRepository";

const RANGES: Array<{ value: DateRangeFilter; label: string }> = [
  { value: "today", label: "Today" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "all", label: "All time" },
];

const SalesChart: React.FC<{ data: DashboardData["salesSeries"] }> = ({ data }) => {
  if (data.length === 0) {
    return (
      <p className="text-caption text-text-secondary py-10 text-center">
        No paid orders in this period yet.
      </p>
    );
  }
  const max = Math.max(1, ...data.map((point) => point.revenue));

  return (
    <div>
      <div className="flex items-end gap-1.5 sm:gap-2 h-48 overflow-x-auto pb-1" aria-hidden="true">
        {data.map((point) => (
          <div key={point.date} className="flex-1 min-w-[18px] flex flex-col items-center gap-1.5">
            <span className="text-[10px] text-text-muted tabular-nums">
              {point.revenue > 0 ? formatINR(point.revenue) : ""}
            </span>
            <div
              className={cn(
                "w-full rounded-t-md transition-all",
                point.revenue > 0 ? "bg-primary/80 hover:bg-primary" : "bg-surface-muted"
              )}
              style={{ height: `${Math.max(3, (point.revenue / max) * 150)}px` }}
              title={`${point.label}: ${formatINR(point.revenue)} from ${point.orders} order(s)`}
            />
            <span className="text-[9px] sm:text-[10px] text-text-muted whitespace-nowrap">
              {point.label}
            </span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>Sales by date</caption>
        <thead>
          <tr>
            <th>Date</th>
            <th>Orders</th>
            <th>Revenue</th>
          </tr>
        </thead>
        <tbody>
          {data.map((point) => (
            <tr key={point.date}>
              <td>{point.label}</td>
              <td>{point.orders}</td>
              <td>{formatINR(point.revenue)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default function AdminDashboardPage() {
  const adminUser = useAdminUser();
  const [range, setRange] = useState<DateRangeFilter>("30d");
  const [data, setData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const next = await adminRepository.getDashboardData(
        adminUser.role,
        adminUser.sellerId,
        range
      );
      setData(next);
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Could not load the dashboard."
      );
    } finally {
      setIsLoading(false);
    }
  }, [adminUser.role, adminUser.sellerId, range]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const refresh = () => void load();
    const unsubscribe = subscribeToDataUpdates(refresh);
    window.addEventListener(ORDERS_UPDATED_EVENT, refresh);
    return () => {
      unsubscribe();
      window.removeEventListener(ORDERS_UPDATED_EVENT, refresh);
    };
  }, [load]);

  const isAdmin = adminUser.role === "admin";

  return (
    <div>
      <AdminPageHeader
        title={`Namaste, ${(adminUser.displayName || adminUser.name).split(" ")[0]}`}
        description={
          isAdmin
            ? "A live view of orders, revenue and everything that needs attention across Craftly."
            : "Your studio at a glance — orders, sales and payouts for your own products."
        }
        actions={
          <div className="inline-flex rounded-xl border border-border bg-surface p-1" role="group" aria-label="Date range">
            {RANGES.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setRange(option.value)}
                aria-pressed={range === option.value}
                className={cn(
                  "min-h-[36px] px-2.5 sm:px-3 rounded-lg text-caption font-semibold transition-colors",
                  range === option.value
                    ? "bg-primary text-text-inverse"
                    : "text-text-secondary hover:bg-surface-soft hover:text-text-primary"
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        }
      />

      {error ? (
        <AdminErrorState message={error} onRetry={() => void load()} />
      ) : isLoading || !data ? (
        <AdminSkeleton rows={5} />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-3 sm:gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <AdminStatCard
              label="Orders"
              value={String(data.stats.orders)}
              hint="Orders placed in this period"
              icon={Package}
            />
            <AdminStatCard
              label={isAdmin ? "Revenue" : "Your sales"}
              value={formatINR(data.stats.revenue)}
              hint="Paid, non-cancelled orders"
              icon={IndianRupee}
              tone="success"
            />
            <AdminStatCard
              label={isAdmin ? "Commission earned" : "Commission deducted"}
              value={formatINR(data.stats.commissionEarned)}
              hint="Calculated from stored order fields"
              icon={isAdmin ? TrendingUp : Wallet}
              tone="warning"
            />
            <AdminStatCard
              label={isAdmin ? "Needs attention" : "Pending payout"}
              value={
                isAdmin
                  ? String(data.stats.needsAction)
                  : formatINR(data.stats.pendingPayout)
              }
              hint={
                isAdmin
                  ? `${data.stats.lowStock} low-stock product${data.stats.lowStock === 1 ? "" : "s"}`
                  : "Eligible + within hold period"
              }
              icon={isAdmin ? AlertTriangle : Wallet}
              tone={isAdmin ? "error" : "neutral"}
            />
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Card className="p-5">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-h3 font-semibold text-text-primary">Sales trend</h3>
                  <p className="text-caption text-text-secondary">
                    Paid order value for the selected period
                  </p>
                </div>
                <ShoppingBag className="w-5 h-5 text-text-muted" aria-hidden="true" />
              </div>
              <SalesChart data={data.salesSeries} />
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-h3 font-semibold text-text-primary">
                  Needs your attention
                </h3>
                <Link
                  href="/admin/orders?status=needs_action"
                  className="text-caption font-semibold text-primary hover:underline"
                >
                  View orders
                </Link>
              </div>
              {data.attention.length === 0 ? (
                <div className="py-8 text-center">
                  <Boxes className="w-8 h-8 text-status-success mx-auto" aria-hidden="true" />
                  <p className="mt-2 text-body-sm font-semibold text-text-primary">
                    All caught up
                  </p>
                  <p className="text-caption text-text-secondary">
                    No payments, packing or shipping tasks right now.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {data.attention.map((item) => (
                    <li key={item.type}>
                      <Link
                        href={item.href}
                        className="flex items-center gap-3 py-3 min-h-[56px] group"
                      >
                        <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-status-warning-subtle text-status-warning shrink-0">
                          <AlertTriangle className="w-5 h-5" aria-hidden="true" />
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-body-sm font-semibold text-text-primary group-hover:text-primary">
                            {item.count} × {item.label}
                          </span>
                          <span className="block text-caption text-text-secondary">
                            {item.description}
                          </span>
                        </span>
                        <ChevronRight className="w-4 h-4 text-text-muted" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <Card className="p-5">
              <h3 className="text-h3 font-semibold text-text-primary mb-3">Top products</h3>
              {data.topProducts.length === 0 ? (
                <p className="text-caption text-text-secondary py-6 text-center">
                  No product sales in this period.
                </p>
              ) : (
                <ol className="space-y-3">
                  {data.topProducts.map((product, index) => (
                    <li key={product.productId} className="flex items-center gap-3">
                      <span className="w-6 h-6 rounded-lg bg-surface-soft text-text-secondary text-[11px] font-bold flex items-center justify-center shrink-0">
                        {index + 1}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-body-sm font-medium text-text-primary truncate">
                          {product.title}
                        </p>
                        <p className="text-[11px] text-text-muted">
                          {product.quantitySold} sold · {product.sellerName}
                        </p>
                      </div>
                      <span className="text-caption font-semibold text-text-primary tabular-nums">
                        {formatINR(product.revenue)}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-h3 font-semibold text-text-primary">Recent orders</h3>
                <Link
                  href="/admin/orders"
                  className="text-caption font-semibold text-primary hover:underline"
                >
                  View all
                </Link>
              </div>
              {data.recentOrders.length === 0 ? (
                <EmptyState
                  icon={<Package className="w-10 h-10" />}
                  title="No orders yet"
                  description="New orders will appear here as customers check out."
                  className="my-2"
                />
              ) : (
                <ul className="divide-y divide-border">
                  {data.recentOrders.map((order) => (
                    <li key={order.id}>
                      <Link
                        href={`/admin/orders/${order.id}`}
                        className="flex items-center gap-3 py-3 min-h-[56px] group"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-body-sm font-semibold text-text-primary group-hover:text-primary">
                            {order.orderNumber}
                          </p>
                          <p className="text-caption text-text-secondary truncate">
                            {order.customerName || order.shippingAddress.fullName} ·{" "}
                            {formatINR(order.itemsTotal)}
                          </p>
                        </div>
                        <StatusBadge status={order.orderStatus} size="sm" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
