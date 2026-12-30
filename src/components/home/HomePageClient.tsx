"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { BannerSlide, Category, Product } from "@/types";
import { HeroCarousel } from "@/components/home/HeroCarousel";
import { CategoryTileGrid } from "@/components/home/CategoryTileGrid";
import { ProductRow } from "@/components/home/ProductRow";
import { AllProductsGrid } from "@/components/home/AllProductsGrid";
import { bannerRepository } from "@/lib/repositories/bannerRepository";
import { categoryRepository } from "@/lib/repositories/categoryRepository";
import { productRepository } from "@/lib/repositories/productRepository";
import { subscribeToDataUpdates } from "@/lib/repositories/mockStore";
import { isSupabaseMode } from "@/lib/config/dataMode";

export interface HomePageClientProps {
  initialBanners: BannerSlide[];
  initialCategories: Category[];
  initialNewArrivals: Product[];
  initialBestsellers: Product[];
  initialAllProducts: Product[];
  initialAllTotal: number;
}

/**
 * Storefront home content. Server-rendered seeds provide the first paint, then
 * this component refreshes from the shared mock stores so admin edits appear
 * without a hard reload.
 */
export const HomePageClient: React.FC<HomePageClientProps> = ({
  initialBanners,
  initialCategories,
  initialNewArrivals,
  initialBestsellers,
  initialAllProducts,
  initialAllTotal,
}) => {
  const [banners, setBanners] = useState(initialBanners);
  const [categories, setCategories] = useState(initialCategories);
  const [newArrivals, setNewArrivals] = useState(initialNewArrivals);
  const [bestsellers, setBestsellers] = useState(initialBestsellers);
  const [allProducts, setAllProducts] = useState(initialAllProducts);
  const [allTotal, setAllTotal] = useState(initialAllTotal);

  const refresh = useCallback(async () => {
    const [nextBanners, nextCategories, nextNew, nextBest, nextAll] = await Promise.all([
      bannerRepository.getActive(),
      categoryRepository.getAll(),
      productRepository.getNewArrivals(6),
      productRepository.getBestsellers(6),
      productRepository.getProducts({ page: 1, limit: 8 }),
    ]);
    setBanners(nextBanners);
    setCategories(nextCategories);
    setNewArrivals(nextNew);
    setBestsellers(nextBest);
    setAllProducts(nextAll.products);
    setAllTotal(nextAll.total);
  }, []);

  useEffect(() => {
    // In mock mode, refresh after paint so localStorage admin edits appear;
    // in Supabase mode, ISR + revalidatePath already keep seeds fresh.
    const refreshTimer = !isSupabaseMode()
      ? window.setTimeout(() => {
          void refresh();
        }, 300)
      : null;
    const unsubscribe = subscribeToDataUpdates((scope) => {
      if (
        !scope ||
        scope === "products" ||
        scope === "categories" ||
        scope === "banners" ||
        scope === "reviews"
      ) {
        void refresh();
      }
    });
    return () => {
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      unsubscribe();
    };
  }, [refresh]);

  const catalogKey = allProducts
    .map((product) => `${product.id}:${product.stock}:${product.isActive ? 1 : 0}`)
    .join("|");

  return (
    <div className="space-y-8 sm:space-y-10 pb-6">
      {banners.length > 0 ? <HeroCarousel banners={banners} /> : null}

      <CategoryTileGrid categories={categories} />

      <ProductRow
        title="Fresh from the Studio"
        subtitle="Newly handcrafted drops added this week"
        viewAllHref="/search?sort=newest"
        products={newArrivals}
      />

      <ProductRow
        title="Most Loved by Patrons"
        subtitle="Handmade pieces with the highest community ratings"
        viewAllHref="/search?sort=rating"
        products={bestsellers}
      />

      <AllProductsGrid
        key={catalogKey}
        initialProducts={allProducts}
        initialTotal={allTotal}
      />
    </div>
  );
};
