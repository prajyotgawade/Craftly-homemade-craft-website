"use client";

import React, { useState, useEffect, useCallback, useTransition } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpDown,
  SlidersHorizontal,
  Check,
  Star,
} from "lucide-react";
import { Category, Product, ProductSortOption } from "@/types";
import { ProductCard, ProductCardSkeleton } from "@/components/product/ProductCard";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { productRepository } from "@/lib/repositories/productRepository";
import { subscribeToDataUpdates } from "@/lib/repositories/mockStore";
import { formatINR } from "@/lib/utils";

export interface CategoryListingViewProps {
  category: Category;
  initialProducts: Product[];
  initialTotal: number;
}

const sortOptions: { id: ProductSortOption; label: string }[] = [
  { id: "relevance", label: "Featured & Relevance" },
  { id: "price_asc", label: "Price: Low to High" },
  { id: "price_desc", label: "Price: High to Low" },
  { id: "rating", label: "Highest Customer Rating" },
  { id: "newest", label: "Newest Arrivals" },
];

const pricePresets = [
  { label: "All Prices", min: undefined, max: undefined },
  { label: "Under ₹750", min: 0, max: 750 },
  { label: "₹750 - ₹1,500", min: 750, max: 1500 },
  { label: "Above ₹1,500", min: 1500, max: 10000 },
];

const ratingPresets = [
  { label: "All Ratings", value: undefined },
  { label: "4.5 ★ and above", value: 4.5 },
  { label: "4.0 ★ and above", value: 4.0 },
  { label: "3.5 ★ and above", value: 3.5 },
];

export const CategoryListingView: React.FC<CategoryListingViewProps> = ({
  category,
  initialProducts,
  initialTotal,
}) => {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();

  // Read state from URL query parameters
  const currentSort = (searchParams.get("sort") as ProductSortOption) || "relevance";
  const currentMinPrice = searchParams.get("minPrice")
    ? Number(searchParams.get("minPrice"))
    : undefined;
  const currentMaxPrice = searchParams.get("maxPrice")
    ? Number(searchParams.get("maxPrice"))
    : undefined;
  const currentMinRating = searchParams.get("minRating")
    ? Number(searchParams.get("minRating"))
    : undefined;

  // BottomSheet states
  const [isSortOpen, setIsSortOpen] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);

  // Temporary filter modal states
  const [tempMinPrice, setTempMinPrice] = useState<number | undefined>(currentMinPrice);
  const [tempMaxPrice, setTempMaxPrice] = useState<number | undefined>(currentMaxPrice);
  const [tempMinRating, setTempMinRating] = useState<number | undefined>(currentMinRating);

  // Product listing state
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [totalCount, setTotalCount] = useState<number>(initialTotal);
  const [isLoading, setIsLoading] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);

  useEffect(() => {
    return subscribeToDataUpdates((scope) => {
      if (!scope || scope === "products" || scope === "categories" || scope === "reviews") {
        setDataVersion((version) => version + 1);
      }
    });
  }, []);

  // Synchronize URL query params
  const updateQueryParams = useCallback(
    (paramsToUpdate: Record<string, string | null>) => {
      const current = new URLSearchParams(Array.from(searchParams.entries()));

      Object.entries(paramsToUpdate).forEach(([key, val]) => {
        if (val === null || val === undefined || val === "") {
          current.delete(key);
        } else {
          current.set(key, val);
        }
      });

      const search = current.toString();
      const query = search ? `?${search}` : "";
      startTransition(() => {
        router.replace(`${pathname}${query}`, { scroll: false });
      });
    },
    [searchParams, pathname, router]
  );

  // Fetch filtered data when searchParams change
  useEffect(() => {
    let isCancelled = false;

    async function fetchFiltered() {
      setIsLoading(true);
      try {
        const res = await productRepository.getProducts({
          category: category.slug,
          sort: currentSort,
          minPrice: currentMinPrice,
          maxPrice: currentMaxPrice,
          minRating: currentMinRating,
          page: 1,
          limit: 20,
        });

        if (!isCancelled) {
          setProducts(res.products);
          setTotalCount(res.total);
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }

    fetchFiltered();

    return () => {
      isCancelled = true;
    };
  }, [category.slug, currentSort, currentMinPrice, currentMaxPrice, currentMinRating, dataVersion]);

  // Handle Sort selection
  const handleSelectSort = (sortId: ProductSortOption) => {
    updateQueryParams({ sort: sortId === "relevance" ? null : sortId });
    setIsSortOpen(false);
  };

  // Handle Filter apply
  const handleApplyFilters = () => {
    updateQueryParams({
      minPrice: tempMinPrice !== undefined ? String(tempMinPrice) : null,
      maxPrice: tempMaxPrice !== undefined ? String(tempMaxPrice) : null,
      minRating: tempMinRating !== undefined ? String(tempMinRating) : null,
    });
    setIsFilterOpen(false);
  };

  // Handle clear all filters
  const handleClearAllFilters = () => {
    setTempMinPrice(undefined);
    setTempMaxPrice(undefined);
    setTempMinRating(undefined);
    updateQueryParams({
      sort: null,
      minPrice: null,
      maxPrice: null,
      minRating: null,
    });
    setIsFilterOpen(false);
  };

  // Open filter sheet and sync temp state
  const handleOpenFilterSheet = () => {
    setTempMinPrice(currentMinPrice);
    setTempMaxPrice(currentMaxPrice);
    setTempMinRating(currentMinRating);
    setIsFilterOpen(true);
  };

  const hasActiveFilters =
    currentSort !== "relevance" ||
    currentMinPrice !== undefined ||
    currentMaxPrice !== undefined ||
    currentMinRating !== undefined;

  const currentSortLabel =
    sortOptions.find((s) => s.id === currentSort)?.label || "Sort";

  return (
    <div className="space-y-4 pb-8">
      {/* Header with Back Button and Category Meta */}
      <div className="flex items-center justify-between pt-1">
        <div className="flex items-center gap-3">
          <Link
            href="/categories"
            aria-label="Back to categories"
            className="p-2 -ml-2 rounded-xl text-text-secondary hover:text-text-primary hover:bg-surface-soft transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>

          <div>
            <h1 className="text-h2 font-bold text-text-primary leading-tight">
              {category.name}
            </h1>
            <p className="text-caption text-text-secondary">
              {isLoading ? "Updating products..." : `${totalCount} handcrafted items`}
            </p>
          </div>
        </div>
      </div>

      {/* Sticky Filter & Sort Bar */}
      <div className="flex items-center gap-2 py-2 sticky top-[60px] z-20 bg-background/95 backdrop-blur-md">
        {/* Sort Trigger Button */}
        <Button
          variant={currentSort !== "relevance" ? "primary" : "secondary"}
          size="sm"
          onClick={() => setIsSortOpen(true)}
          leftIcon={<ArrowUpDown className="w-3.5 h-3.5" />}
          className="flex-1 sm:flex-none justify-between sm:justify-center"
        >
          <span className="truncate max-w-[130px]">{currentSortLabel}</span>
        </Button>

        {/* Filter Trigger Button */}
        <Button
          variant={
            currentMinPrice !== undefined || currentMinRating !== undefined
              ? "primary"
              : "secondary"
          }
          size="sm"
          onClick={handleOpenFilterSheet}
          leftIcon={<SlidersHorizontal className="w-3.5 h-3.5" />}
          className="flex-1 sm:flex-none justify-between sm:justify-center"
        >
          Filters
          {(currentMinPrice !== undefined || currentMinRating !== undefined) && (
            <span className="ml-1.5 w-2 h-2 rounded-full bg-secondary" />
          )}
        </Button>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={handleClearAllFilters}
            className="text-caption font-semibold text-primary hover:underline px-2 hidden sm:inline-block"
          >
            Clear all
          </button>
        )}
      </div>

      {/* Active Filter Chips */}
      {hasActiveFilters && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {currentSort !== "relevance" && (
            <Chip
              label={`Sort: ${currentSortLabel}`}
              selected
              onDismiss={() => updateQueryParams({ sort: null })}
            />
          )}

          {currentMinPrice !== undefined && (
            <Chip
              label={`Price: ${formatINR(currentMinPrice)} - ${
                currentMaxPrice ? formatINR(currentMaxPrice) : "Above"
              }`}
              selected
              onDismiss={() =>
                updateQueryParams({ minPrice: null, maxPrice: null })
              }
            />
          )}

          {currentMinRating !== undefined && (
            <Chip
              label={`Rating: ${currentMinRating}★ +`}
              selected
              onDismiss={() => updateQueryParams({ minRating: null })}
            />
          )}

          <button
            type="button"
            onClick={handleClearAllFilters}
            className="text-caption text-text-muted hover:text-text-primary underline px-2 sm:hidden"
          >
            Reset
          </button>
        </div>
      )}

      {/* Product Grid / Loading / Empty State */}
      {isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 pt-2">
          {Array.from({ length: 6 }).map((_, idx) => (
            <ProductCardSkeleton key={idx} />
          ))}
        </div>
      ) : products.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 pt-2">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      ) : (
        <div className="py-10">
          <EmptyState
            title="No Handicrafts Found"
            description="We couldn't find any products matching your selected filters. Try resetting the filters to view all artisan creations in this category."
            actionLabel="Reset Filters"
            onAction={handleClearAllFilters}
          />
        </div>
      )}

      {/* SORT BOTTOM SHEET */}
      <BottomSheet
        isOpen={isSortOpen}
        onClose={() => setIsSortOpen(false)}
        title="Sort Products"
      >
        <div className="space-y-1.5 py-1">
          {sortOptions.map((opt) => {
            const isSelected = currentSort === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectSort(opt.id)}
                className="w-full flex items-center justify-between p-3.5 rounded-xl text-left hover:bg-surface-soft transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span
                  className={
                    isSelected
                      ? "text-body-sm font-semibold text-primary"
                      : "text-body-sm text-text-primary"
                  }
                >
                  {opt.label}
                </span>
                {isSelected && (
                  <Check className="w-5 h-5 text-primary stroke-[2.5]" />
                )}
              </button>
            );
          })}
        </div>
      </BottomSheet>

      {/* FILTER BOTTOM SHEET */}
      <BottomSheet
        isOpen={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        title="Filter Products"
      >
        <div className="space-y-5 py-2">
          {/* Price Range Filter */}
          <div className="space-y-2">
            <h4 className="text-caption font-semibold text-text-primary uppercase tracking-wider">
              Price Range
            </h4>
            <div className="grid grid-cols-2 gap-2">
              {pricePresets.map((preset) => {
                const isSelected =
                  tempMinPrice === preset.min && tempMaxPrice === preset.max;

                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setTempMinPrice(preset.min);
                      setTempMaxPrice(preset.max);
                    }}
                    className={`p-3 rounded-xl border text-caption font-medium transition-colors text-center ${
                      isSelected
                        ? "bg-primary text-white border-primary shadow-soft-xs"
                        : "bg-surface text-text-primary border-border hover:bg-surface-soft"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Rating Filter */}
          <div className="space-y-2">
            <h4 className="text-caption font-semibold text-text-primary uppercase tracking-wider">
              Minimum Rating
            </h4>
            <div className="grid grid-cols-2 gap-2">
              {ratingPresets.map((preset) => {
                const isSelected = tempMinRating === preset.value;

                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setTempMinRating(preset.value)}
                    className={`p-3 rounded-xl border text-caption font-medium transition-colors flex items-center justify-center gap-1.5 ${
                      isSelected
                        ? "bg-primary text-white border-primary shadow-soft-xs"
                        : "bg-surface text-text-primary border-border hover:bg-surface-soft"
                    }`}
                  >
                    <Star className="w-3.5 h-3.5 fill-current" />
                    <span>{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-3 pt-3 border-t border-border">
            <Button
              variant="outline"
              size="md"
              fullWidth
              onClick={() => {
                setTempMinPrice(undefined);
                setTempMaxPrice(undefined);
                setTempMinRating(undefined);
              }}
            >
              Reset
            </Button>

            <Button
              variant="primary"
              size="md"
              fullWidth
              onClick={handleApplyFilters}
            >
              Apply Filters
            </Button>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
};

