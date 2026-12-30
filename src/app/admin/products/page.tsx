"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Plus,
  Pencil,
  Archive,
  SearchX,
  Package,
  CheckCircle2,
  XCircle,
  Loader2,
  AlertTriangle,
} from "lucide-react";
import type {
  AdminProductFilters,
  AdminProductStatus,
  CategoryWithCount,
  PaginatedAdminProducts,
} from "@/types/admin";
import type { Product } from "@/types";
import { useAdminUser } from "@/components/admin/AdminLayout";
import { adminRepository } from "@/lib/repositories/adminRepositories";
import {
  AdminErrorState,
  AdminPageHeader,
  AdminPagination,
  AdminSkeleton,
} from "@/components/admin/AdminUI";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { SearchInput } from "@/components/ui/SearchInput";
import { Switch } from "@/components/ui/Switch";
import { EmptyState } from "@/components/ui/EmptyState";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ProductImage } from "@/components/product/ProductImage";
import { useToast } from "@/components/ui/Toast";
import { formatINR, cn } from "@/lib/utils";
import { subscribeToDataUpdates } from "@/lib/repositories/mockStore";
import { getLowStockThreshold } from "@/lib/admin/productValidation";

const STATUS_OPTIONS: Array<{ value: AdminProductStatus; label: string }> = [
  { value: "all", label: "All products" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "out_of_stock", label: "Out of stock" },
  { value: "archived", label: "Archived" },
];

function isUploadedImage(src?: string): boolean {
  return Boolean(src && (src.startsWith("data:") || src.startsWith("http") || src.startsWith("blob:")));
}

const ProductThumb: React.FC<{ product: Product; size?: string }> = ({
  product,
  size = "w-12 h-12",
}) => {
  const image = product.images[0]?.url;
  if (isUploadedImage(image)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={image}
        alt=""
        className={cn("rounded-xl object-cover border border-border shrink-0", size)}
      />
    );
  }
  return (
    <ProductImage
      imageKey={image}
      title={product.title}
      aspectRatio="1/1"
      className={cn("rounded-xl shrink-0", size)}
    />
  );
};

export default function AdminProductsPage() {
  const adminUser = useAdminUser();
  const { showToast } = useToast();

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [status, setStatus] = useState<AdminProductStatus>("all");
  const [categoryId, setCategoryId] = useState("");
  const [categories, setCategories] = useState<CategoryWithCount[]>([]);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PaginatedAdminProducts | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [savingStockId, setSavingStockId] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<Product | null>(null);
  const [isArchiving, setIsArchiving] = useState(false);

  const isAdmin = adminUser.role === "admin";

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    adminRepository
      .listCategories(adminUser.role)
      .then((items) => {
        if (!cancelled) setCategories(items);
      })
      .catch(() => {
        // Category filter is optional; the list still works without it.
      });
    return () => {
      cancelled = true;
    };
  }, [adminUser.role, isAdmin]);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const filters: AdminProductFilters = {
        search: debouncedSearch,
        status,
        categoryId: categoryId || undefined,
        page,
        limit: 10,
      };
      const result = await adminRepository.listProducts(
        adminUser.role,
        adminUser.sellerId,
        filters
      );
      setData(result);
      setSelected(new Set());
      setStockDrafts(
        Object.fromEntries(result.products.map((product) => [product.id, String(product.stock)]))
      );
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Could not load products."
      );
    } finally {
      setIsLoading(false);
    }
  }, [adminUser.role, adminUser.sellerId, debouncedSearch, status, categoryId, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const unsubscribe = subscribeToDataUpdates((scope) => {
      if (!scope || scope === "products" || scope === "categories") void load();
    });
    return unsubscribe;
  }, [load]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (debouncedSearch) count += 1;
    if (status !== "all") count += 1;
    if (categoryId) count += 1;
    return count;
  }, [debouncedSearch, status, categoryId]);

  const resetFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setStatus("all");
    setCategoryId("");
    setPage(1);
  };

  const toggleSelected = (productId: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (!data) return;
    const allSelected = data.products.every((product) => selected.has(product.id));
    setSelected(allSelected ? new Set() : new Set(data.products.map((product) => product.id)));
  };

  const setProductActive = async (product: Product, active: boolean) => {
    setBusyIds((current) => new Set(current).add(product.id));
    try {
      await adminRepository.setProductsActive(
        adminUser.role,
        adminUser.sellerId,
        [product.id],
        active
      );
      showToast({
        type: "success",
        title: active ? "Product activated" : "Product deactivated",
        description: `${product.title} is ${active ? "live in the storefront" : "hidden from shoppers"}.`,
      });
      await load();
    } catch (toggleError) {
      showToast({
        type: "error",
        title: "Could not update product",
        description: toggleError instanceof Error ? toggleError.message : "Try again.",
      });
    } finally {
      setBusyIds((current) => {
        const next = new Set(current);
        next.delete(product.id);
        return next;
      });
    }
  };

  const bulkSetActive = async (active: boolean) => {
    if (selected.size === 0) return;
    setBulkBusy(true);
    try {
      const changed = await adminRepository.setProductsActive(
        adminUser.role,
        adminUser.sellerId,
        [...selected],
        active
      );
      showToast({
        type: "success",
        title: `${changed} product${changed === 1 ? "" : "s"} ${active ? "activated" : "deactivated"}`,
      });
      await load();
    } catch (bulkError) {
      showToast({
        type: "error",
        title: "Bulk update failed",
        description: bulkError instanceof Error ? bulkError.message : "Try again.",
      });
    } finally {
      setBulkBusy(false);
    }
  };

  const saveStock = async (product: Product) => {
    const draft = stockDrafts[product.id];
    const value = Number(draft);
    if (draft === undefined || Number.isNaN(value) || value < 0) {
      setStockDrafts((current) => ({ ...current, [product.id]: String(product.stock) }));
      showToast({ type: "warning", title: "Enter a valid stock quantity" });
      return;
    }
    if (Math.floor(value) === product.stock) return;

    setSavingStockId(product.id);
    try {
      await adminRepository.updateStock(
        adminUser.role,
        adminUser.sellerId,
        product.id,
        Math.floor(value)
      );
      showToast({
        type: "success",
        title: "Stock updated",
        description: `${product.title}: ${Math.floor(value)} in stock.`,
      });
      await load();
    } catch (stockError) {
      setStockDrafts((current) => ({ ...current, [product.id]: String(product.stock) }));
      showToast({
        type: "error",
        title: "Could not update stock",
        description: stockError instanceof Error ? stockError.message : "Try again.",
      });
    } finally {
      setSavingStockId(null);
    }
  };

  const confirmArchive = async () => {
    if (!archiveTarget) return;
    setIsArchiving(true);
    try {
      await adminRepository.archiveProduct(
        adminUser.role,
        adminUser.sellerId,
        archiveTarget.id
      );
      showToast({
        type: "success",
        title: "Product archived",
        description: `${archiveTarget.title} is no longer visible in the storefront.`,
      });
      setArchiveTarget(null);
      await load();
    } catch (archiveError) {
      showToast({
        type: "error",
        title: "Could not archive product",
        description: archiveError instanceof Error ? archiveError.message : "Try again.",
      });
    } finally {
      setIsArchiving(false);
    }
  };

  const allSelected = Boolean(
    data && data.products.length > 0 && data.products.every((product) => selected.has(product.id))
  );

  return (
    <div>
      <AdminPageHeader
        title="Products"
        description={
          isAdmin
            ? "Manage the catalogue across every seller. Deactivated products disappear from the storefront immediately."
            : "Manage your studio's products, stock and storefront visibility."
        }
        actions={
          <Link href="/admin/products/new">
            <Button variant="primary" size="md" leftIcon={<Plus className="w-4 h-4" />}>
              Add product
            </Button>
          </Link>
        }
      />

      <Card className="p-4 mb-4 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="flex-1">
            <SearchInput
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onClear={() => setSearch("")}
              placeholder="Search by title, slug, category or seller…"
              aria-label="Search products"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 lg:flex">
            <Select
              aria-label="Filter by status"
              options={STATUS_OPTIONS}
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as AdminProductStatus);
                setPage(1);
              }}
              className="min-w-[140px]"
            />
            {isAdmin && (
              <Select
                aria-label="Filter by category"
                options={[
                  { value: "", label: "All categories" },
                  ...categories.map((category) => ({
                    value: category.id,
                    label: category.name,
                  })),
                ]}
                value={categoryId}
                onChange={(event) => {
                  setCategoryId(event.target.value);
                  setPage(1);
                }}
                className="min-w-[150px]"
              />
            )}
            {activeFilterCount > 0 && (
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                Reset
              </Button>
            )}
          </div>
        </div>

        {selected.size > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-xl bg-primary-subtle border border-primary/20 px-3 py-2">
            <p className="text-caption font-semibold text-primary flex-1">
              {selected.size} selected
            </p>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                isLoading={bulkBusy}
                leftIcon={<CheckCircle2 className="w-4 h-4" />}
                onClick={() => void bulkSetActive(true)}
              >
                Activate
              </Button>
              <Button
                variant="secondary"
                size="sm"
                isLoading={bulkBusy}
                leftIcon={<XCircle className="w-4 h-4" />}
                onClick={() => void bulkSetActive(false)}
              >
                Deactivate
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
                Clear
              </Button>
            </div>
          </div>
        )}
      </Card>

      {error ? (
        <AdminErrorState message={error} onRetry={() => void load()} />
      ) : isLoading || !data ? (
        <AdminSkeleton rows={6} />
      ) : data.products.length === 0 ? (
        <EmptyState
          icon={<Package className="w-10 h-10" />}
          title="No products found"
          description={
            activeFilterCount
              ? "Try clearing the filters or searching for a different product."
              : "Add your first product to start selling on Craftly."
          }
          actionLabel={activeFilterCount ? "Clear filters" : "Add product"}
          onAction={
            activeFilterCount
              ? resetFilters
              : () => window.location.assign("/admin/products/new")
          }
        />
      ) : (
        <>
          <div className="hidden md:block">
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <caption className="sr-only">Products</caption>
                  <thead className="bg-surface-soft border-b border-border">
                    <tr>
                      <th className="px-3 py-3 w-10">
                        <input
                          type="checkbox"
                          checked={allSelected}
                          onChange={toggleSelectAll}
                          aria-label="Select all products on this page"
                          className="w-4 h-4 accent-primary"
                        />
                      </th>
                      <th className="px-3 py-3 text-caption font-semibold text-text-secondary">Product</th>
                      <th className="px-3 py-3 text-caption font-semibold text-text-secondary">Category</th>
                      <th className="px-3 py-3 text-caption font-semibold text-text-secondary">Price</th>
                      <th className="px-3 py-3 text-caption font-semibold text-text-secondary">Stock</th>
                      <th className="px-3 py-3 text-caption font-semibold text-text-secondary">Active</th>
                      <th className="px-3 py-3 text-caption font-semibold text-text-secondary">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.products.map((product) => {
                      const threshold = getLowStockThreshold(product);
                      const low = !product.isArchived && product.stock <= threshold;
                      return (
                        <tr key={product.id} className={cn("hover:bg-surface-soft/60", product.isArchived && "opacity-70")}>
                          <td className="px-3 py-3">
                            <input
                              type="checkbox"
                              checked={selected.has(product.id)}
                              onChange={() => toggleSelected(product.id)}
                              aria-label={`Select ${product.title}`}
                              className="w-4 h-4 accent-primary"
                            />
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-3 min-w-[220px]">
                              <ProductThumb product={product} />
                              <div className="min-w-0">
                                <p className="text-body-sm font-semibold text-text-primary truncate max-w-[240px]">
                                  {product.title}
                                </p>
                                <p className="text-[11px] text-text-muted truncate max-w-[240px]">
                                  {product.slug}
                                </p>
                                <p className="text-[11px] text-text-muted">{product.sellerName}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3 text-caption text-text-secondary">{product.category}</td>
                          <td className="px-3 py-3">
                            <p className="text-body-sm font-semibold text-text-primary tabular-nums">
                              {formatINR(product.price)}
                            </p>
                            {product.mrp > product.price && (
                              <p className="text-[11px] text-text-muted line-through tabular-nums">
                                {formatINR(product.mrp)}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2">
                              <Input
                                type="number"
                                min={0}
                                step={1}
                                aria-label={`Stock for ${product.title}`}
                                value={stockDrafts[product.id] ?? String(product.stock)}
                                onChange={(event) =>
                                  setStockDrafts((current) => ({
                                    ...current,
                                    [product.id]: event.target.value,
                                  }))
                                }
                                onBlur={() => void saveStock(product)}
                                onKeyDown={(event) => {
                                  if (event.key === "Enter") {
                                    event.currentTarget.blur();
                                  }
                                }}
                                disabled={product.isArchived}
                                className="w-20 h-9 text-center"
                              />
                              {savingStockId === product.id && (
                                <Loader2 className="w-4 h-4 animate-spin text-text-muted" aria-hidden="true" />
                              )}
                              {low && savingStockId !== product.id && (
                                <AlertTriangle className="w-4 h-4 text-status-warning" aria-label="Low stock" />
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            {product.isArchived ? (
                              <Badge variant="muted" size="sm">Archived</Badge>
                            ) : (
                              <Switch
                                checked={product.isActive !== false}
                                onCheckedChange={(checked) => void setProductActive(product, checked)}
                                disabled={busyIds.has(product.id)}
                                aria-label={`${product.isActive !== false ? "Deactivate" : "Activate"} ${product.title}`}
                              />
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-1">
                              <Link
                                href={`/admin/products/${product.id}`}
                                aria-label={`Edit ${product.title}`}
                                className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-text-secondary hover:bg-surface-soft hover:text-primary"
                              >
                                <Pencil className="w-4 h-4" />
                              </Link>
                              {!product.isArchived && (
                                <button
                                  type="button"
                                  onClick={() => setArchiveTarget(product)}
                                  aria-label={`Archive ${product.title}`}
                                  className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-text-secondary hover:bg-status-error-subtle hover:text-status-error"
                                >
                                  <Archive className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          <div className="md:hidden space-y-3">
            {data.products.map((product) => {
              const threshold = getLowStockThreshold(product);
              const low = !product.isArchived && product.stock <= threshold;
              return (
                <Card key={product.id} className="p-4">
                  <div className="flex gap-3">
                    <input
                      type="checkbox"
                      checked={selected.has(product.id)}
                      onChange={() => toggleSelected(product.id)}
                      aria-label={`Select ${product.title}`}
                      className="mt-1 w-4 h-4 accent-primary shrink-0"
                    />
                    <ProductThumb product={product} size="w-16 h-16" />
                    <div className="flex-1 min-w-0">
                      <p className="text-body-sm font-semibold text-text-primary line-clamp-2">
                        {product.title}
                      </p>
                      <p className="text-[11px] text-text-muted">{product.category} · {product.sellerName}</p>
                      <div className="mt-1 flex items-center gap-2">
                        <span className="text-body-sm font-bold text-text-primary">{formatINR(product.price)}</span>
                        {product.mrp > product.price && (
                          <span className="text-[11px] text-text-muted line-through">{formatINR(product.mrp)}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <label className="text-caption text-text-secondary" htmlFor={`stock-${product.id}`}>
                        Stock
                      </label>
                      <Input
                        id={`stock-${product.id}`}
                        type="number"
                        min={0}
                        step={1}
                        value={stockDrafts[product.id] ?? String(product.stock)}
                        onChange={(event) =>
                          setStockDrafts((current) => ({
                            ...current,
                            [product.id]: event.target.value,
                          }))
                        }
                        onBlur={() => void saveStock(product)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") event.currentTarget.blur();
                        }}
                        disabled={product.isArchived}
                        className="w-20 h-9 text-center"
                      />
                      {low && <AlertTriangle className="w-4 h-4 text-status-warning" aria-label="Low stock" />}
                    </div>
                    {product.isArchived ? (
                      <Badge variant="muted" size="sm">Archived</Badge>
                    ) : (
                      <Switch
                        checked={product.isActive !== false}
                        onCheckedChange={(checked) => void setProductActive(product, checked)}
                        disabled={busyIds.has(product.id)}
                        aria-label={`${product.isActive !== false ? "Deactivate" : "Activate"} ${product.title}`}
                      />
                    )}
                  </div>

                  <div className="mt-3 pt-3 border-t border-border flex items-center justify-end gap-2">
                    <Link href={`/admin/products/${product.id}`} className="flex-1">
                      <Button variant="secondary" size="sm" fullWidth leftIcon={<Pencil className="w-4 h-4" />}>
                        Edit
                      </Button>
                    </Link>
                    {!product.isArchived && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setArchiveTarget(product)}
                        leftIcon={<Archive className="w-4 h-4" />}
                      >
                        Archive
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>

          <AdminPagination
            page={data.page}
            hasMore={data.hasMore}
            total={data.total}
            limit={data.limit}
            onPageChange={setPage}
            label="products"
          />
        </>
      )}

      <ConfirmDialog
        isOpen={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={confirmArchive}
        title="Archive product?"
        description={
          archiveTarget
            ? `${archiveTarget.title} will be removed from the storefront and hidden from customers. You can still find it under the Archived filter.`
            : undefined
        }
        confirmLabel="Archive product"
        variant="danger"
        isLoading={isArchiving}
      />

      {data && data.products.length > 0 && (
        <p className="mt-4 text-[11px] text-text-muted flex items-center gap-1.5">
          <SearchX className="w-3.5 h-3.5" aria-hidden="true" />
          {isAdmin
            ? "Showing products across all sellers."
            : "Showing only your studio's products."}
        </p>
      )}
    </div>
  );
}
