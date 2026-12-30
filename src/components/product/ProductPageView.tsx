"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PackageX } from "lucide-react";
import type { Product, Review, ReviewSummary } from "@/types";
import { ProductDetails } from "@/components/product/ProductDetails";
import { ProductCardSkeleton } from "@/components/product/ProductCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { productRepository } from "@/lib/repositories/productRepository";
import { subscribeToDataUpdates } from "@/lib/repositories/mockStore";
import { isSupabaseMode } from "@/lib/config/dataMode";

interface ProductState {
  product: Product;
  summary: ReviewSummary;
  reviews: Review[];
  related: Product[];
}

export interface ProductPageViewProps {
  slug: string;
  initialProduct?: Product;
  initialSummary?: ReviewSummary;
  initialReviews?: Review[];
  initialRelated?: Product[];
}

export const ProductPageView: React.FC<ProductPageViewProps> = ({
  slug,
  initialProduct,
  initialSummary,
  initialReviews,
  initialRelated,
}) => {
  const hasInitial = Boolean(initialProduct && initialSummary);
  const [state, setState] = useState<ProductState | null>(() =>
    initialProduct && initialSummary
      ? {
          product: initialProduct,
          summary: initialSummary,
          reviews: initialReviews ?? [],
          related: initialRelated ?? [],
        }
      : null
  );
  const [isLoading, setIsLoading] = useState(!hasInitial);
  const [notFound, setNotFound] = useState(false);

  const refresh = useCallback(async () => {
    if (!slug) return;
    const product = await productRepository.getProductBySlug(slug);
    if (!product) {
      setNotFound(true);
      setState(null);
      setIsLoading(false);
      return;
    }
    const [summary, reviews, related] = await Promise.all([
      productRepository.getReviewSummary(product.id),
      productRepository.getReviews(product.id, { sort: "recent", page: 1, limit: 5 }),
      productRepository.getRelatedProducts(product.id, product.categorySlug, 6),
    ]);
    setNotFound(false);
    setState({ product, summary, reviews: reviews.reviews, related });
    setIsLoading(false);
  }, [slug]);

  useEffect(() => {
    if (!hasInitial || !isSupabaseMode()) {
      void refresh();
    }
    return subscribeToDataUpdates((scope) => {
      if (!scope || scope === "products" || scope === "reviews") void refresh();
    });
  }, [hasInitial, refresh]);

  if (isLoading) {
    return (
      <div className="space-y-6 py-2" aria-busy="true" aria-label="Loading product">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="aspect-square rounded-3xl bg-surface-muted/70 animate-pulse" />
          <div className="space-y-4">
            <div className="h-8 w-3/4 rounded-xl bg-surface-muted/70 animate-pulse" />
            <div className="h-5 w-1/3 rounded-lg bg-surface-muted/70 animate-pulse" />
            <div className="h-24 w-full rounded-2xl bg-surface-muted/70 animate-pulse" />
            <div className="grid grid-cols-2 gap-4">
              <ProductCardSkeleton />
              <ProductCardSkeleton />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (notFound || !state) {
    return (
      <div className="py-8">
        <EmptyState
          icon={<PackageX className="w-10 h-10" />}
          title="This piece is no longer available"
          description="The product may have been archived or hidden by the seller. Explore other handmade creations from our artisans."
          actionLabel="Browse categories"
          onAction={() => window.location.assign("/categories")}
          secondaryActionLabel="Back to home"
          onSecondaryAction={() => window.location.assign("/")}
        />
        <div className="text-center">
          <Link href="/search">
            <Button variant="ghost" size="sm">Search all products</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="py-2">
      <ProductDetails
        key={`${state.product.id}:${state.product.updatedAt || ""}:${state.summary.total}:${
          state.reviews[0]?.id || "none"
        }`}
        product={state.product}
        reviewSummary={state.summary}
        initialReviews={state.reviews}
        relatedProducts={state.related}
      />
    </div>
  );
};
