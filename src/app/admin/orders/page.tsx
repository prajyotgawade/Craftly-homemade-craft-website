"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Package, ChevronRight, SearchX, RotateCcw } from "lucide-react";
import type { AdminOrderFilters, DateRangeFilter, PaginatedOrders } from "@/types/admin";
import type { OrderStatus } from "@/types";
import { useAdminUser } from "@/components/admin/AdminLayout";
import { adminRepository } from "@/lib/repositories/adminRepositories";
import {
  AdminErrorState,
  AdminPageHeader,
  AdminPagination,
  AdminSkeleton,
  PaymentStatusBadge,
} from "@/components/admin/AdminUI";
import { Card } from "@/components/ui/Card";
import { SearchInput } from "@/components/ui/SearchInput";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { formatINR, cn } from "@/lib/utils";
import { ORDERS_UPDATED_EVENT } from "@/lib/repositories/orderRepository";

type StatusTab = NonNullable<AdminOrderFilters["status"]>;

const STATUS_TABS: Array<{ value: StatusTab; label: string }> = [
  { value: "all", label: "All" },
  { value: "needs_action", label: "Needs action" },
  { value: "pending_payment", label: "Pending" },
  { value: "payment_verification", label: "Verify" },
  { value: "confirmed", label: "Confirmed" },
  { value: "packed", label: "Packed" },
  { value: "shipped", label: "Shipped" },
  { value: "out_for_delivery", label: "Out for delivery" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
];

const RANGE_OPTIONS: Array<{ value: DateRangeFilter; label: string }> = [
  { value: "all", label: "All time" },
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getInitialStatus(): StatusTab {
  if (typeof window === "undefined") return "all";
  const status = new URLSearchParams(window.location.search).get("status");
  const known = STATUS_TABS.find((tab) => tab.value === status);
  return known?.value || "all";
}

export default function AdminOrdersPage() {
  const adminUser = useAdminUser();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [status, setStatus] = useState<StatusTab>(getInitialStatus);
  const [range, setRange] = useState<DateRangeFilter>("all");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PaginatedOrders | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await adminRepository.listOrders(adminUser.role, adminUser.sellerId, {
        search: debouncedSearch,
        status,
        range,
        page,
        limit: 10,
      });
      setData(result);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load orders.");
    } finally {
      setIsLoading(false);
    }
  }, [adminUser.role, adminUser.sellerId, debouncedSearch, status, range, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const refresh = () => void load();
    window.addEventListener(ORDERS_UPDATED_EVENT, refresh);
    return () => window.removeEventListener(ORDERS_UPDATED_EVENT, refresh);
  }, [load]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (debouncedSearch) count += 1;
    if (status !== "all") count += 1;
    if (range !== "all") count += 1;
    return count;
  }, [debouncedSearch, status, range]);

  const resetFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setStatus("all");
    setRange("all");
    setPage(1);
  };

  return (
    <div>
      <AdminPageHeader
        title="Orders"
        description={
          adminUser.role === "admin"
            ? "Search, verify payments, pack and ship orders across every seller."
            : "Orders that include your products. Customer details for other sellers are never shown."
        }
      />

      <Card className="p-4 mb-4 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="flex-1">
            <SearchInput
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onClear={() => setSearch("")}
              placeholder="Search order number, customer, phone or product…"
              aria-label="Search orders"
            />
          </div>
          <div className="flex items-center gap-2">
            <Select
              aria-label="Filter by date"
              options={RANGE_OPTIONS}
              value={range}
              onChange={(event) => {
                setRange(event.target.value as DateRangeFilter);
                setPage(1);
              }}
              className="min-w-[150px]"
            />
            {activeFilterCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={resetFilters}
                leftIcon={<RotateCcw className="w-4 h-4" />}
              >
                Reset
              </Button>
            )}
          </div>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1" role="group" aria-label="Order status">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => {
                setStatus(tab.value);
                setPage(1);
              }}
              aria-pressed={status === tab.value}
              className={cn(
                "shrink-0 min-h-[36px] px-3 rounded-full text-caption font-semibold border transition-colors",
                status === tab.value
                  ? "bg-primary text-text-inverse border-primary"
                  : "bg-surface text-text-secondary border-border hover:border-primary/40 hover:text-text-primary"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </Card>

      {error ? (
        <AdminErrorState message={error} onRetry={() => void load()} />
      ) : isLoading || !data ? (
        <AdminSkeleton rows={6} />
      ) : data.orders.length === 0 ? (
        <EmptyState
          icon={<SearchX className="w-10 h-10" />}
          title="No orders found"
          description={
            activeFilterCount
              ? "Try clearing the filters or searching for a different order."
              : "Orders will appear here as customers check out."
          }
          actionLabel={activeFilterCount ? "Clear filters" : undefined}
          onAction={activeFilterCount ? resetFilters : undefined}
        />
      ) : (
        <>
          {/* Mobile cards */}
          <div className="md:hidden space-y-3">
            {data.orders.map((order) => (
              <Link key={order.id} href={`/admin/orders/${order.id}`} className="block">
                <Card variant="interactive" className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-body-sm font-bold text-text-primary">
                        {order.orderNumber}
                      </p>
                      <p className="text-[11px] text-text-muted">{formatDate(order.createdAt)}</p>
                    </div>
                    <StatusBadge status={order.orderStatus} size="sm" />
                  </div>
                  <p className="mt-3 text-body-sm font-medium text-text-primary">
                    {order.customerName || order.shippingAddress.fullName}
                  </p>
                  <p className="text-caption text-text-secondary">
                    {order.items.reduce((total, item) => total + item.quantity, 0)} item(s) ·{" "}
                    {order.shippingAddress.city}, {order.shippingAddress.state}
                  </p>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <PaymentStatusBadge status={order.paymentStatus} />
                    <span className="text-body-sm font-bold text-text-primary">
                      {formatINR(order.itemsTotal)}
                    </span>
                  </div>
                </Card>
              </Link>
            ))}
          </div>

          {/* Desktop table */}
          <Card className="hidden md:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <caption className="sr-only">Admin orders</caption>
                <thead className="bg-surface-soft border-b border-border">
                  <tr>
                    <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Order</th>
                    <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Customer</th>
                    <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Items</th>
                    <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Total</th>
                    <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Payment</th>
                    <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Status</th>
                    <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Placed</th>
                    <th className="px-4 py-3"><span className="sr-only">Open</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.orders.map((order) => (
                    <tr key={order.id} className="hover:bg-surface-soft/60">
                      <td className="px-4 py-3">
                        <Link
                          href={`/admin/orders/${order.id}`}
                          className="text-body-sm font-semibold text-text-primary hover:text-primary"
                        >
                          {order.orderNumber}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-body-sm text-text-primary">
                          {order.customerName || order.shippingAddress.fullName}
                        </p>
                        <p className="text-[11px] text-text-muted">
                          {order.shippingAddress.city}, {order.shippingAddress.state}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-caption text-text-secondary">
                        {order.items.reduce((total, item) => total + item.quantity, 0)}
                      </td>
                      <td className="px-4 py-3 text-body-sm font-semibold text-text-primary tabular-nums">
                        {formatINR(order.itemsTotal)}
                      </td>
                      <td className="px-4 py-3">
                        <PaymentStatusBadge status={order.paymentStatus} />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={order.orderStatus} size="sm" />
                      </td>
                      <td className="px-4 py-3 text-caption text-text-secondary whitespace-nowrap">
                        {formatDate(order.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/admin/orders/${order.id}`}
                          aria-label={`Open order ${order.orderNumber}`}
                          className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-text-secondary hover:bg-surface-soft hover:text-primary"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <AdminPagination
            page={data.page}
            hasMore={data.hasMore}
            total={data.total}
            limit={data.limit}
            onPageChange={setPage}
            label="orders"
          />
        </>
      )}

      {data && data.orders.length > 0 && (
        <p className="mt-4 text-[11px] text-text-muted flex items-center gap-1.5">
          <Package className="w-3.5 h-3.5" aria-hidden="true" />
          Showing only orders {adminUser.role === "seller" ? "that contain your items" : "across all sellers"}.
        </p>
      )}
    </div>
  );
}
