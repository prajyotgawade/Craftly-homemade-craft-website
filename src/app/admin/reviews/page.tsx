"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Star,
  Eye,
  EyeOff,
  MessageSquare,
  SearchX,
  ShieldCheck,
  Lock,
} from "lucide-react";
import type {
  AdminReviewFilters,
  AdminReviewRow,
  PaginatedAdminReviews,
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
import { Select } from "@/components/ui/Select";
import { EmptyState } from "@/components/ui/EmptyState";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { subscribeToDataUpdates } from "@/lib/repositories/mockStore";
import { cn } from "@/lib/utils";

const RATING_OPTIONS = [
  { value: "", label: "All ratings" },
  { value: "5", label: "5 stars" },
  { value: "4", label: "4 stars" },
  { value: "3", label: "3 stars" },
  { value: "2", label: "2 stars" },
  { value: "1", label: "1 star" },
];

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

const Stars: React.FC<{ rating: number }> = ({ rating }) => (
  <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map((star) => (
      <Star
        key={star}
        className={cn(
          "w-3.5 h-3.5",
          star <= rating ? "fill-status-warning text-status-warning" : "text-border"
        )}
        aria-hidden="true"
      />
    ))}
  </span>
);

export default function AdminReviewsPage() {
  const adminUser = useAdminUser();
  const { showToast } = useToast();
  const isAdmin = adminUser.role === "admin";

  const [rating, setRating] = useState("");
  const [productId, setProductId] = useState("");
  const [visibility, setVisibility] = useState<NonNullable<AdminReviewFilters["visibility"]>>("all");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PaginatedAdminReviews | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<AdminReviewRow | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const filters: AdminReviewFilters = {
        rating: rating ? Number(rating) : undefined,
        productId: productId || undefined,
        visibility,
        page,
        limit: 10,
      };
      setData(await adminRepository.listReviews(adminUser.role, adminUser.sellerId, filters));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load reviews.");
    } finally {
      setIsLoading(false);
    }
  }, [adminUser.role, adminUser.sellerId, rating, productId, visibility, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    adminRepository
      .listProducts(adminUser.role, adminUser.sellerId, { page: 1, limit: 100, status: "all" })
      .then((result) => {
        if (!cancelled) setProducts(result.products);
      })
      .catch(() => {
        // Product filter is optional.
      });
    return () => {
      cancelled = true;
    };
  }, [adminUser.role, adminUser.sellerId]);

  useEffect(() => {
    const unsubscribe = subscribeToDataUpdates((scope) => {
      if (!scope || scope === "reviews" || scope === "products") void load();
    });
    return unsubscribe;
  }, [load]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (rating) count += 1;
    if (productId) count += 1;
    if (visibility !== "all") count += 1;
    return count;
  }, [rating, productId, visibility]);

  const resetFilters = () => {
    setRating("");
    setProductId("");
    setVisibility("all");
    setPage(1);
  };

  const toggleHidden = async () => {
    if (!target) return;
    setIsUpdating(true);
    const willHide = !target.isHidden;
    try {
      await adminRepository.setReviewHidden(
        adminUser.role,
        adminUser.sellerId,
        target.id,
        willHide
      );
      showToast({
        type: "success",
        title: willHide ? "Review hidden" : "Review restored",
        description: willHide
          ? "The review is removed from the product page and rating average."
          : "The review is visible again and included in the rating average.",
      });
      setTarget(null);
      await load();
    } catch (updateError) {
      showToast({
        type: "error",
        title: "Could not update review",
        description: updateError instanceof Error ? updateError.message : "Try again.",
      });
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div>
      <AdminPageHeader
        title="Reviews"
        description={
          isAdmin
            ? "Moderate customer reviews across the marketplace. Hiding a review removes it from the storefront and recalculates the product rating."
            : "Read-only view of reviews for your products. Craftly admins handle moderation."
        }
      />

      <Card className="p-4 mb-4">
        <div className="flex flex-col sm:flex-row gap-2">
          <Select
            aria-label="Filter by rating"
            options={RATING_OPTIONS}
            value={rating}
            onChange={(event) => {
              setRating(event.target.value);
              setPage(1);
            }}
            className="sm:max-w-[160px]"
          />
          <Select
            aria-label="Filter by product"
            options={[
              { value: "", label: "All products" },
              ...products.map((product) => ({ value: product.id, label: product.title })),
            ]}
            value={productId}
            onChange={(event) => {
              setProductId(event.target.value);
              setPage(1);
            }}
            className="flex-1"
          />
          <Select
            aria-label="Filter by visibility"
            options={[
              { value: "all", label: "All reviews" },
              { value: "visible", label: "Visible" },
              { value: "hidden", label: "Hidden" },
            ]}
            value={visibility}
            onChange={(event) => {
              setVisibility(event.target.value as NonNullable<AdminReviewFilters["visibility"]>);
              setPage(1);
            }}
            className="sm:max-w-[160px]"
          />
          {activeFilterCount > 0 && (
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              Reset
            </Button>
          )}
        </div>
      </Card>

      {error ? (
        <AdminErrorState message={error} onRetry={() => void load()} />
      ) : isLoading || !data ? (
        <AdminSkeleton rows={5} />
      ) : data.reviews.length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="w-10 h-10" />}
          title="No reviews found"
          description={
            activeFilterCount
              ? "Try clearing the filters to see all reviews."
              : "Customer reviews will appear here after delivery."
          }
          actionLabel={activeFilterCount ? "Clear filters" : undefined}
          onAction={activeFilterCount ? resetFilters : undefined}
        />
      ) : (
        <>
          <div className="space-y-3">
            {data.reviews.map((review) => (
              <Card
                key={review.id}
                className={cn("p-4", review.isHidden && "bg-surface-soft/60 opacity-80")}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Stars rating={review.rating} />
                      <span className="text-caption font-semibold text-text-primary">
                        {review.userName}
                      </span>
                      {review.verifiedPurchase && (
                        <Badge variant="success" size="sm">
                          <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                          Verified
                        </Badge>
                      )}
                      {review.isHidden && <Badge variant="muted" size="sm">Hidden</Badge>}
                    </div>
                    <p className="mt-1.5 text-body-sm font-semibold text-text-primary">
                      {review.title}
                    </p>
                    <p className="mt-0.5 text-caption text-text-secondary leading-relaxed">
                      {review.comment}
                    </p>
                    <p className="mt-1.5 text-[11px] text-text-muted">
                      {review.productTitle}
                      {isAdmin && review.sellerName ? ` · ${review.sellerName}` : ""} ·{" "}
                      {formatDate(review.createdAt)}
                    </p>
                  </div>

                  {isAdmin ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={
                        review.isHidden ? (
                          <Eye className="w-4 h-4" />
                        ) : (
                          <EyeOff className="w-4 h-4" />
                        )
                      }
                      onClick={() => setTarget(review)}
                    >
                      {review.isHidden ? "Unhide" : "Hide"}
                    </Button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] text-text-muted">
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                      Read-only
                    </span>
                  )}
                </div>
              </Card>
            ))}
          </div>

          <AdminPagination
            page={data.page}
            hasMore={data.hasMore}
            total={data.total}
            limit={data.limit}
            onPageChange={setPage}
            label="reviews"
          />
        </>
      )}

      {data && data.reviews.length > 0 && (
        <p className="mt-4 text-[11px] text-text-muted flex items-center gap-1.5">
          <SearchX className="w-3.5 h-3.5" aria-hidden="true" />
          {isAdmin
            ? "Hidden reviews are excluded from product rating averages."
            : "Showing reviews for your products only."}
        </p>
      )}

      <ConfirmDialog
        isOpen={Boolean(target)}
        onClose={() => setTarget(null)}
        onConfirm={toggleHidden}
        title={target?.isHidden ? "Unhide review?" : "Hide review?"}
        description={
          target
            ? target.isHidden
              ? "The review will be visible on the product page again and included in the rating average."
              : "The review will disappear from the product page and no longer count toward the product's rating average."
            : undefined
        }
        confirmLabel={target?.isHidden ? "Unhide review" : "Hide review"}
        variant={target?.isHidden ? "primary" : "danger"}
        isLoading={isUpdating}
      />
    </div>
  );
}
