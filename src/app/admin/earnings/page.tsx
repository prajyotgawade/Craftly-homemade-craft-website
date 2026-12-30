"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  IndianRupee,
  Wallet,
  TrendingUp,
  Download,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  AlertCircle,
} from "lucide-react";
import type {
  AdminEarningsFilters,
  EarningsData,
  EarningsLedgerRow,
  SellerSummaryRow,
} from "@/types/admin";
import { useAdminUser } from "@/components/admin/AdminLayout";
import { adminRepository, AdminValidationError } from "@/lib/repositories/adminRepositories";
import {
  AdminErrorState,
  AdminPageHeader,
  AdminPagination,
  AdminSkeleton,
} from "@/components/admin/AdminUI";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/Toast";
import { formatINR, cn } from "@/lib/utils";
import { downloadCsv, formatCsvCurrency, toCsv } from "@/lib/admin/csv";
import { subscribeToDataUpdates } from "@/lib/repositories/mockStore";
import { ORDERS_UPDATED_EVENT } from "@/lib/repositories/orderRepository";

const STATUS_FILTERS: Array<{ value: NonNullable<AdminEarningsFilters["status"]>; label: string }> = [
  { value: "all", label: "All" },
  { value: "eligible", label: "Eligible" },
  { value: "pending", label: "On hold" },
  { value: "paid", label: "Paid" },
];

const RANGE_OPTIONS = [
  { value: "all", label: "All time" },
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];

function formatDate(iso?: string): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function todayInput(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function AdminEarningsPage() {
  const adminUser = useAdminUser();
  const { showToast } = useToast();
  const isAdmin = adminUser.role === "admin";

  const [status, setStatus] = useState<NonNullable<AdminEarningsFilters["status"]>>("all");
  const [range, setRange] = useState<NonNullable<AdminEarningsFilters["range"]>>("all");
  const [sellerFilter, setSellerFilter] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<EarningsData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const [payoutOpen, setPayoutOpen] = useState(false);
  const [payoutSellerId, setPayoutSellerId] = useState("");
  const [payoutSellerName, setPayoutSellerName] = useState("");
  const [eligibleRows, setEligibleRows] = useState<EarningsLedgerRow[]>([]);
  const [selectedOrders, setSelectedOrders] = useState<Set<string>>(new Set());
  const [reference, setReference] = useState("");
  const [paidAt, setPaidAt] = useState(todayInput);
  const [isLoadingEligible, setIsLoadingEligible] = useState(false);
  const [isPaying, setIsPaying] = useState(false);
  const [payoutError, setPayoutError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const filters: AdminEarningsFilters = {
        status,
        range,
        sellerId: sellerFilter || undefined,
        page,
        limit: 10,
      };
      setData(await adminRepository.getEarnings(adminUser.role, adminUser.sellerId, filters));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load earnings.");
    } finally {
      setIsLoading(false);
    }
  }, [adminUser.role, adminUser.sellerId, status, range, sellerFilter, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const refresh = () => void load();
    const unsubscribe = subscribeToDataUpdates((scope) => {
      if (!scope || scope === "payouts" || scope === "orders") refresh();
    });
    window.addEventListener(ORDERS_UPDATED_EVENT, refresh);
    return () => {
      unsubscribe();
      window.removeEventListener(ORDERS_UPDATED_EVENT, refresh);
    };
  }, [load]);

  const sellerOptions = useMemo(
    () => [
      { value: "", label: "All sellers" },
      ...(data?.sellers || []).map((seller) => ({
        value: seller.sellerId,
        label: seller.displayName,
      })),
    ],
    [data?.sellers]
  );

  const selectedAmount = useMemo(() => {
    return eligibleRows
      .filter((row) => selectedOrders.has(row.orderId))
      .reduce((total, row) => total + row.netEarnings, 0);
  }, [eligibleRows, selectedOrders]);

  const openPayout = async (seller: SellerSummaryRow | { sellerId?: string; displayName?: string }) => {
    const targetSellerId = seller.sellerId || "";
    if (!targetSellerId) return;
    setPayoutSellerId(targetSellerId);
    setPayoutSellerName(seller.displayName || targetSellerId);
    setPayoutOpen(true);
    setPayoutError(null);
    setReference("");
    setPaidAt(todayInput());
    setEligibleRows([]);
    setSelectedOrders(new Set());
    setIsLoadingEligible(true);
    try {
      const result = await adminRepository.getEarnings(adminUser.role, adminUser.sellerId, {
        sellerId: targetSellerId,
        status: "eligible",
        page: 1,
        limit: 100,
      });
      setEligibleRows(result.ledger);
      setSelectedOrders(new Set(result.ledger.map((row) => row.orderId)));
    } catch (loadError) {
      setPayoutError(
        loadError instanceof Error ? loadError.message : "Could not load eligible payouts."
      );
    } finally {
      setIsLoadingEligible(false);
    }
  };

  const submitPayout = async () => {
    if (!reference.trim()) {
      setPayoutError("Enter a payout reference (UPI / bank UTR).");
      return;
    }
    if (!paidAt) {
      setPayoutError("Choose the payment date.");
      return;
    }
    if (selectedOrders.size === 0) {
      setPayoutError("Select at least one eligible order.");
      return;
    }
    setIsPaying(true);
    setPayoutError(null);
    try {
      await adminRepository.markPayoutPaid(
        adminUser.role,
        adminUser.sellerId,
        payoutSellerId,
        [...selectedOrders],
        reference,
        new Date(paidAt).toISOString()
      );
      showToast({
        type: "success",
        title: "Payout recorded",
        description: `${formatINR(selectedAmount)} marked paid to ${payoutSellerName}.`,
      });
      setPayoutOpen(false);
      await load();
    } catch (payoutFailure) {
      setPayoutError(
        payoutFailure instanceof AdminValidationError || payoutFailure instanceof Error
          ? payoutFailure.message
          : "Could not record the payout."
      );
    } finally {
      setIsPaying(false);
    }
  };

  const exportOrders = async () => {
    setIsExporting(true);
    try {
      const result = await adminRepository.getEarnings(adminUser.role, adminUser.sellerId, {
        status,
        range,
        sellerId: sellerFilter || undefined,
        page: 1,
        limit: 1000,
      });
      if (result.ledger.length === 0) {
        showToast({ type: "warning", title: "Nothing to export", description: "No earnings rows match these filters." });
        return;
      }
      const csv = toCsv(
        [
          "Order number",
          "Delivered on",
          "Product",
          "Gross sales",
          "Commission",
          "Net earnings",
          "Shipping cost",
          "Payout status",
          "Eligible on",
        ],
        result.ledger.map((row) => [
          row.orderNumber,
          row.deliveredAt ? formatDate(row.deliveredAt) : "",
          row.productTitle,
          formatCsvCurrency(row.grossSales),
          formatCsvCurrency(row.commission),
          formatCsvCurrency(row.netEarnings),
          formatCsvCurrency(row.shippingCost ?? 0),
          row.payoutStatus === "paid" ? "Paid" : row.eligible ? "Eligible" : "On hold",
          row.eligibleOn ? formatDate(row.eligibleOn) : "",
        ])
      );
      downloadCsv(`craftly-earnings-${todayInput()}.csv`, csv);
      showToast({ type: "success", title: "Earnings CSV downloaded" });
    } catch (exportError) {
      showToast({
        type: "error",
        title: "Export failed",
        description: exportError instanceof Error ? exportError.message : "Try again.",
      });
    } finally {
      setIsExporting(false);
    }
  };

  const exportPayouts = () => {
    const payouts = data?.summary.payoutHistory || [];
    if (payouts.length === 0) {
      showToast({ type: "warning", title: "No payouts to export" });
      return;
    }
    const csv = toCsv(
      ["Payout ID", "Seller", "Amount", "Orders", "Reference", "Paid on"],
      payouts.map((payout) => [
        payout.id,
        payout.sellerName,
        formatCsvCurrency(payout.amount),
        payout.orderIds.length,
        payout.reference,
        formatDate(payout.paidAt),
      ])
    );
    downloadCsv(`craftly-payouts-${todayInput()}.csv`, csv);
    showToast({ type: "success", title: "Payouts CSV downloaded" });
  };

  const summary = data?.summary;
  const hasFilters = Boolean(sellerFilter) || status !== "all" || range !== "all";

  return (
    <div>
      <AdminPageHeader
        title="Earnings & payouts"
        description={
          isAdmin
            ? "Commission is calculated from the stored order fields. Payouts unlock after delivery plus the configured hold period."
            : "Your sales, Craftly commission and payout status. Payouts unlock after delivery plus the hold period."
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              onClick={() => void exportOrders()}
              disabled={isExporting}
            >
              Export orders
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Download className="w-4 h-4" />}
              onClick={exportPayouts}
            >
              Export payouts
            </Button>
          </div>
        }
      />

      {error ? (
        <AdminErrorState message={error} onRetry={() => void load()} />
      ) : isLoading || !data || !summary ? (
        <AdminSkeleton rows={6} />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="p-4">
              <p className="text-caption text-text-secondary">Gross sales</p>
              <p className="mt-1 text-h2 font-bold text-text-primary tabular-nums">
                {formatINR(summary.grossSales)}
              </p>
              <p className="mt-1 text-[11px] text-text-muted">Delivered orders only</p>
            </Card>
            <Card className="p-4">
              <p className="text-caption text-text-secondary flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                Commission deducted
              </p>
              <p className="mt-1 text-h2 font-bold text-status-warning tabular-nums">
                −{formatINR(summary.commissionDeducted)}
              </p>
              <p className="mt-1 text-[11px] text-text-muted">Craftly platform fee</p>
            </Card>
            <Card className="p-4">
              <p className="text-caption text-text-secondary">Net earnings</p>
              <p className="mt-1 text-h2 font-bold text-status-success tabular-nums">
                {formatINR(summary.netEarnings)}
              </p>
              <p className="mt-1 text-[11px] text-text-muted">After commission</p>
            </Card>
            <Card className="p-4">
              <p className="text-caption text-text-secondary flex items-center gap-1">
                <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                {isAdmin ? "Pending payout" : "Your pending payout"}
              </p>
              <p className="mt-1 text-h2 font-bold text-primary tabular-nums">
                {formatINR(summary.eligiblePayout + summary.pendingPayout)}
              </p>
              <p className="mt-1 text-[11px] text-text-muted">
                {formatINR(summary.eligiblePayout)} eligible · {formatINR(summary.pendingPayout)} on hold
              </p>
            </Card>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Card className="p-4 flex items-center gap-3">
              <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-status-success-subtle text-status-success">
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-caption text-text-secondary">Eligible to pay out</p>
                <p className="text-body font-bold text-text-primary tabular-nums">
                  {formatINR(summary.eligiblePayout)}
                </p>
              </div>
            </Card>
            <Card className="p-4 flex items-center gap-3">
              <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-status-warning-subtle text-status-warning">
                <Clock className="w-5 h-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-caption text-text-secondary">Within hold period</p>
                <p className="text-body font-bold text-text-primary tabular-nums">
                  {formatINR(summary.pendingPayout)}
                </p>
              </div>
            </Card>
            <Card className="p-4 flex items-center gap-3">
              <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-surface-soft text-text-secondary">
                <IndianRupee className="w-5 h-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-caption text-text-secondary">Already paid out</p>
                <p className="text-body font-bold text-text-primary tabular-nums">
                  {formatINR(summary.paidOut)}
                </p>
              </div>
            </Card>
          </div>

          <div className="flex items-start gap-2 rounded-xl bg-surface-soft border border-border p-3 text-caption text-text-secondary">
            <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Payouts are eligible for delivered orders after the configured hold period.
              Commission is locked to the rate stored on each order, so changing the
              platform rate only affects new orders.
            </span>
          </div>

          {isAdmin && (
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between gap-2 p-4 border-b border-border">
                <div>
                  <h3 className="text-h3 font-semibold text-text-primary">Seller balances</h3>
                  <p className="text-caption text-text-secondary">
                    Pay eligible orders from each seller balance.
                  </p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <caption className="sr-only">Seller earnings summary</caption>
                  <thead className="bg-surface-soft border-b border-border">
                    <tr>
                      <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Seller</th>
                      <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Products</th>
                      <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Gross</th>
                      <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Commission</th>
                      <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Net</th>
                      <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Pending</th>
                      <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Paid</th>
                      <th className="px-4 py-3"><span className="sr-only">Action</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.sellers.map((seller) => (
                      <tr key={seller.sellerId} className="hover:bg-surface-soft/60">
                        <td className="px-4 py-3">
                          <p className="text-body-sm font-semibold text-text-primary">{seller.displayName}</p>
                          <p className="text-[11px] text-text-muted">{seller.email}</p>
                        </td>
                        <td className="px-4 py-3 text-caption text-text-secondary tabular-nums">{seller.productCount}</td>
                        <td className="px-4 py-3 text-caption text-text-primary tabular-nums">{formatINR(seller.grossSales)}</td>
                        <td className="px-4 py-3 text-caption text-status-warning tabular-nums">−{formatINR(seller.commission)}</td>
                        <td className="px-4 py-3 text-caption font-semibold text-status-success tabular-nums">{formatINR(seller.netEarnings)}</td>
                        <td className="px-4 py-3 text-caption text-text-primary tabular-nums">{formatINR(seller.pendingPayout)}</td>
                        <td className="px-4 py-3 text-caption text-text-secondary tabular-nums">{formatINR(seller.paidOut)}</td>
                        <td className="px-4 py-3">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void openPayout(seller)}
                            disabled={seller.pendingPayout <= 0}
                          >
                            Mark paid
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          <Card className="p-4">
            <div className="flex flex-col lg:flex-row lg:items-center gap-3">
              <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1" role="group" aria-label="Payout status">
                {STATUS_FILTERS.map((filter) => (
                  <button
                    key={filter.value}
                    type="button"
                    onClick={() => {
                      setStatus(filter.value);
                      setPage(1);
                    }}
                    aria-pressed={status === filter.value}
                    className={cn(
                      "shrink-0 min-h-[36px] px-3 rounded-full text-caption font-semibold border transition-colors",
                      status === filter.value
                        ? "bg-primary text-text-inverse border-primary"
                        : "bg-surface text-text-secondary border-border hover:border-primary/40 hover:text-text-primary"
                    )}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-col sm:flex-row gap-2 lg:ml-auto">
                {isAdmin && (
                  <Select
                    aria-label="Filter by seller"
                    options={sellerOptions}
                    value={sellerFilter}
                    onChange={(event) => {
                      setSellerFilter(event.target.value);
                      setPage(1);
                    }}
                    className="sm:min-w-[180px]"
                  />
                )}
                <Select
                  aria-label="Filter by date"
                  options={RANGE_OPTIONS}
                  value={range}
                  onChange={(event) => {
                    setRange(event.target.value as NonNullable<AdminEarningsFilters["range"]>);
                    setPage(1);
                  }}
                  className="sm:min-w-[150px]"
                />
                {hasFilters && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setStatus("all");
                      setRange("all");
                      setSellerFilter("");
                      setPage(1);
                    }}
                  >
                    Reset
                  </Button>
                )}
              </div>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="p-4 border-b border-border">
              <h3 className="text-h3 font-semibold text-text-primary">Order ledger</h3>
              <p className="text-caption text-text-secondary">
                Delivered orders grouped by seller. Eligible rows can be included in a payout.
              </p>
            </div>

            {data.ledger.length === 0 ? (
              <EmptyState
                icon={<Wallet className="w-10 h-10" />}
                title="No earnings yet"
                description={
                  hasFilters
                    ? "No delivered orders match these filters."
                    : "Earnings appear here once orders are delivered."
                }
                actionLabel={hasFilters ? "Clear filters" : undefined}
                onAction={
                  hasFilters
                    ? () => {
                        setStatus("all");
                        setRange("all");
                        setSellerFilter("");
                        setPage(1);
                      }
                    : undefined
                }
              />
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left">
                    <caption className="sr-only">Earnings ledger</caption>
                    <thead className="bg-surface-soft border-b border-border">
                      <tr>
                        <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Order</th>
                        <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Delivered</th>
                        <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Product</th>
                        <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Gross</th>
                        <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Commission</th>
                        <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Net</th>
                        <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Shipping</th>
                        <th className="px-4 py-3 text-caption font-semibold text-text-secondary">Payout</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {data.ledger.map((row) => (
                        <tr key={`${row.orderId}-${row.itemIds.join("-")}`} className="hover:bg-surface-soft/60">
                          <td className="px-4 py-3">
                            <p className="text-body-sm font-semibold text-text-primary">{row.orderNumber}</p>
                            <p className="text-[11px] text-text-muted">{row.itemIds.length} item(s)</p>
                          </td>
                          <td className="px-4 py-3 text-caption text-text-secondary whitespace-nowrap">
                            {formatDate(row.deliveredAt)}
                          </td>
                          <td className="px-4 py-3 text-caption text-text-primary max-w-[220px]">
                            <span className="line-clamp-2">{row.productTitle}</span>
                          </td>
                          <td className="px-4 py-3 text-caption text-text-primary tabular-nums">{formatINR(row.grossSales)}</td>
                          <td className="px-4 py-3 text-caption text-status-warning tabular-nums">−{formatINR(row.commission)}</td>
                          <td className="px-4 py-3 text-caption font-semibold text-status-success tabular-nums">{formatINR(row.netEarnings)}</td>
                          <td className="px-4 py-3 text-caption text-text-secondary tabular-nums">
                            {row.shippingCost ? formatINR(row.shippingCost) : "—"}
                          </td>
                          <td className="px-4 py-3">
                            {row.payoutStatus === "paid" ? (
                              <Badge variant="success" size="sm">Paid</Badge>
                            ) : row.eligible ? (
                              <Badge variant="primary" size="sm">Eligible</Badge>
                            ) : (
                              <Badge variant="warning" size="sm">
                                On hold{row.eligibleOn ? ` · ${formatDate(row.eligibleOn)}` : ""}
                              </Badge>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="md:hidden divide-y divide-border">
                  {data.ledger.map((row) => (
                    <div key={`${row.orderId}-${row.itemIds.join("-")}`} className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-body-sm font-semibold text-text-primary">{row.orderNumber}</p>
                          <p className="text-[11px] text-text-muted">Delivered {formatDate(row.deliveredAt)}</p>
                        </div>
                        {row.payoutStatus === "paid" ? (
                          <Badge variant="success" size="sm">Paid</Badge>
                        ) : row.eligible ? (
                          <Badge variant="primary" size="sm">Eligible</Badge>
                        ) : (
                          <Badge variant="warning" size="sm">On hold</Badge>
                        )}
                      </div>
                      <p className="mt-2 text-caption text-text-secondary line-clamp-2">{row.productTitle}</p>
                      <div className="mt-2 grid grid-cols-4 gap-2 text-caption">
                        <div>
                          <p className="text-[11px] text-text-muted">Gross</p>
                          <p className="font-semibold text-text-primary">{formatINR(row.grossSales)}</p>
                        </div>
                        <div>
                          <p className="text-[11px] text-text-muted">Commission</p>
                          <p className="font-semibold text-status-warning">−{formatINR(row.commission)}</p>
                        </div>
                        <div>
                          <p className="text-[11px] text-text-muted">Net</p>
                          <p className="font-semibold text-status-success">{formatINR(row.netEarnings)}</p>
                        </div>
                        <div>
                          <p className="text-[11px] text-text-muted">Shipping</p>
                          <p className="font-semibold text-text-secondary">
                            {row.shippingCost ? formatINR(row.shippingCost) : "—"}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="p-4">
                  <AdminPagination
                    page={data.page}
                    hasMore={data.hasMore}
                    total={data.totalLedger}
                    limit={data.limit}
                    onPageChange={setPage}
                    label="ledger rows"
                  />
                </div>
              </>
            )}
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-h3 font-semibold text-text-primary">Payout history</h3>
              <span className="text-caption text-text-secondary">
                {summary.payoutHistory.length} payout{summary.payoutHistory.length === 1 ? "" : "s"}
              </span>
            </div>
            {summary.payoutHistory.length === 0 ? (
              <p className="text-caption text-text-secondary py-4 text-center">
                No payouts recorded yet.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {summary.payoutHistory.map((payout) => (
                  <li key={payout.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-body-sm font-semibold text-text-primary">
                        {payout.sellerName}
                      </p>
                      <p className="text-[11px] text-text-muted">
                        {formatDate(payout.paidAt)} · Ref {payout.reference} ·{" "}
                        {payout.orderIds.length} order{payout.orderIds.length === 1 ? "" : "s"}
                      </p>
                    </div>
                    <p className="text-body-sm font-bold text-status-success tabular-nums shrink-0">
                      {formatINR(payout.amount)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      <Modal
        isOpen={payoutOpen}
        onClose={() => setPayoutOpen(false)}
        title="Mark payout paid"
        description={`Record the transfer to ${payoutSellerName}. Only eligible delivered orders are included.`}
        size="lg"
      >
        <div className="space-y-4">
          {payoutError && (
            <div role="alert" className="flex items-start gap-2 rounded-xl bg-status-error-subtle border border-status-error/30 p-3 text-caption text-status-error">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{payoutError}</span>
            </div>
          )}

          {isLoadingEligible ? (
            <div className="flex items-center gap-2 py-8 justify-center text-caption text-text-secondary">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              Loading eligible orders…
            </div>
          ) : eligibleRows.length === 0 ? (
            <div className="rounded-xl bg-surface-soft p-4 text-center">
              <p className="text-body-sm font-semibold text-text-primary">
                No eligible orders right now
              </p>
              <p className="text-caption text-text-secondary mt-1">
                Orders become eligible after delivery plus the payout hold period.
              </p>
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-border overflow-hidden">
                <div className="flex items-center justify-between gap-2 bg-surface-soft px-3 py-2">
                  <label className="flex items-center gap-2 text-caption font-semibold text-text-primary">
                    <input
                      type="checkbox"
                      checked={selectedOrders.size === eligibleRows.length}
                      onChange={() =>
                        setSelectedOrders(
                          selectedOrders.size === eligibleRows.length
                            ? new Set()
                            : new Set(eligibleRows.map((row) => row.orderId))
                        )
                      }
                      className="w-4 h-4 accent-primary"
                    />
                    Select all eligible
                  </label>
                  <span className="text-caption font-semibold text-text-primary">
                    {formatINR(selectedAmount)}
                  </span>
                </div>
                <div className="max-h-56 overflow-y-auto divide-y divide-border">
                  {eligibleRows.map((row) => (
                    <label
                      key={row.orderId}
                      className="flex items-start gap-2 px-3 py-2.5 cursor-pointer hover:bg-surface-soft/60"
                    >
                      <input
                        type="checkbox"
                        checked={selectedOrders.has(row.orderId)}
                        onChange={() =>
                          setSelectedOrders((current) => {
                            const next = new Set(current);
                            if (next.has(row.orderId)) next.delete(row.orderId);
                            else next.add(row.orderId);
                            return next;
                          })
                        }
                        className="mt-0.5 w-4 h-4 accent-primary"
                      />
                      <span className="flex-1 min-w-0">
                        <span className="block text-caption font-semibold text-text-primary">
                          {row.orderNumber} · {formatINR(row.netEarnings)}
                        </span>
                        <span className="block text-[11px] text-text-muted truncate">
                          {row.productTitle} · delivered {formatDate(row.deliveredAt)}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <Input
                label="Payout reference"
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                placeholder="UPI / bank UTR, e.g. 423891027364"
                required
              />
              <Input
                label="Payment date"
                type="date"
                value={paidAt}
                onChange={(event) => setPaidAt(event.target.value)}
                max={todayInput()}
                required
              />

              <div className="flex items-center justify-between rounded-xl bg-primary-subtle px-3 py-2">
                <span className="text-caption font-semibold text-primary">
                  {selectedOrders.size} order{selectedOrders.size === 1 ? "" : "s"} selected
                </span>
                <span className="text-body-sm font-bold text-primary tabular-nums">
                  {formatINR(selectedAmount)}
                </span>
              </div>
            </>
          )}

          <div className="flex gap-2 pt-1">
            <Button variant="outline" size="md" fullWidth onClick={() => setPayoutOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="md"
              fullWidth
              isLoading={isPaying}
              disabled={eligibleRows.length === 0 || selectedOrders.size === 0}
              onClick={() => void submitPayout()}
            >
              Mark paid
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
