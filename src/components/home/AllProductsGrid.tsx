"use client";

import React, { useState } from "react";
import { Sparkles } from "lucide-react";
import { Product } from "@/types";
import { ProductCard, ProductCardSkeleton } from "@/components/product/ProductCard";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { productRepository } from "@/lib/repositories/productRepository";

export interface AllProductsGridProps {
  initialProducts: Product[];
  initialTotal: number;
}

export const AllProductsGrid: React.FC<AllProductsGridProps> = ({
  initialProducts,
  initialTotal,
}) => {
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [page, setPage] = useState(1);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(initialProducts.length < initialTotal);

  const loadMore = async () => {
    setIsLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await productRepository.getProducts({
        page: nextPage,
        limit: 8,
      });

      setProducts((prev) => [...prev, ...res.products]);
      setPage(nextPage);
      setHasMore(res.hasMore);
    } catch {
      // gracefully keep current products
    } finally {
      setIsLoadingMore(false);
    }
  };

  if (products.length === 0 && !isLoadingMore) {
    return (
      <section className="space-y-4 pt-2">
        <div>
          <h2 className="text-h2 font-bold text-text-primary">All Handcrafted Goods</h2>
          <p className="text-caption text-text-secondary">
            Explore the complete catalog of slow-made Indian handicrafts
          </p>
        </div>
        <EmptyState
          icon={<Sparkles className="w-10 h-10 text-primary" />}
          title="Catalog launching soon"
          description="New handcrafted collections are being prepared by our artisans. Check back shortly!"
        />
      </section>
    );
  }

  return (
    <section className="space-y-4 pt-2">
      <div>
        <h2 className="text-h2 font-bold text-text-primary">All Handcrafted Goods</h2>
        <p className="text-caption text-text-secondary">
          Explore the complete catalog of slow-made Indian handicrafts
        </p>
      </div>

      {/* 2 columns on mobile, 3 on tablet, 4 on desktop */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
        {products.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}

        {isLoadingMore &&
          Array.from({ length: 4 }).map((_, idx) => (
            <ProductCardSkeleton key={`skeleton-${idx}`} />
          ))}
      </div>

      {/* Load More Button */}
      {hasMore && (
        <div className="flex justify-center pt-6 pb-2">
          <Button
            variant="secondary"
            size="md"
            isLoading={isLoadingMore}
            onClick={loadMore}
            className="min-w-[180px]"
          >
            Load More Products
          </Button>
        </div>
      )}
    </section>
  );
};

