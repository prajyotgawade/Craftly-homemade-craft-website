"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Flower2,
  Gem,
  Flame,
  Palette,
  Scissors,
  Gift,
  ArrowRight,
  Sparkles,
} from "lucide-react";
import { Category, Product } from "@/types";
import { ProductCard } from "@/components/product/ProductCard";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";

const iconMap: Record<string, React.ElementType> = {
  Flower2,
  Gem,
  Flame,
  Palette,
  Scissors,
  Gift,
};

export interface CategoryRailViewProps {
  categories: Category[];
  products: Product[];
}

export const CategoryRailView: React.FC<CategoryRailViewProps> = ({
  categories,
  products,
}) => {
  const [selectedSlug, setSelectedSlug] = useState<string>(
    categories[0]?.slug || "handmade-flowers"
  );

  const selectedCategory =
    categories.find((c) => c.slug === selectedSlug) || categories[0];

  const categoryProducts = products.filter(
    (p) =>
      p.categorySlug === selectedCategory?.slug ||
      p.categoryId === selectedCategory?.id
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Category header */}
      <div className="space-y-1">
        <h1 className="text-display-sm font-bold text-text-primary">
          Artisan Collections
        </h1>
        <p className="text-caption text-text-secondary">
          Browse by craft, inspired by traditional Indian workshop studios
        </p>
      </div>

      {/* Split Rail Container */}
      <div className="flex flex-row gap-3 sm:gap-6 min-h-[600px] items-start">
        {/* Left Vertical Rail */}
        <nav
          aria-label="Category navigation rail"
          className="w-24 sm:w-48 shrink-0 flex flex-col gap-1.5 bg-surface rounded-2xl border border-border/80 p-1.5 sm:p-2 sticky top-20 shadow-soft-xs"
        >
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-text-muted uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5 text-secondary" />
            Categories
          </div>

          {categories.map((cat) => {
            const isSelected = cat.slug === selectedSlug;
            const Icon = (cat.iconName && iconMap[cat.iconName]) || Gift;

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedSlug(cat.slug)}
                className={cn(
                  "relative flex flex-col sm:flex-row items-center sm:gap-3 p-2 sm:p-2.5 rounded-xl transition-all duration-150 text-center sm:text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  isSelected
                    ? "bg-primary-subtle border border-primary/20 text-primary font-semibold shadow-soft-xs"
                    : "text-text-secondary hover:text-text-primary hover:bg-surface-soft"
                )}
              >

                <div
                  className={cn(
                    "w-9 h-9 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center shrink-0 mb-1 sm:mb-0 transition-transform",
                    isSelected
                      ? "bg-primary text-white scale-105"
                      : "bg-surface-soft text-text-secondary"
                  )}
                >
                  <Icon className="w-4 h-4 sm:w-4 sm:h-4" />
                </div>

                <div className="flex-1 min-w-0">
                  <span className="text-[11px] sm:text-caption font-semibold leading-tight line-clamp-2">
                    {cat.name}
                  </span>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Right Product Grid / Subcategory Area */}
        <main className="flex-1 min-w-0">
          <div key={selectedCategory.id} className="space-y-4 animate-page-enter">
              {/* Category Showcase Header Card */}
              <div className="p-4 sm:p-6 rounded-2xl bg-surface border border-border/80 shadow-soft-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 max-w-lg">
                  <div className="flex items-center gap-2">
                    <h2 className="text-h2 font-bold text-text-primary">
                      {selectedCategory.name}
                    </h2>
                    {selectedCategory.isPopular && (
                      <Badge variant="secondary" size="sm">
                        Popular
                      </Badge>
                    )}
                  </div>
                  <p className="text-caption sm:text-body-sm text-text-secondary">
                    {selectedCategory.description}
                  </p>
                </div>

                <Link
                  href={`/category/${selectedCategory.slug}`}
                  className="shrink-0"
                >
                  <Button
                    variant="primary"
                    size="sm"
                    rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
                  >
                    View All ({categoryProducts.length})
                  </Button>
                </Link>
              </div>

              {/* Products Grid for Selected Category */}
              {categoryProducts.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                  {categoryProducts.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>
              ) : (
                <div className="p-8 text-center bg-surface rounded-2xl border border-border">
                  <p className="text-body-sm text-text-secondary">
                    No products currently listed in this category.
                  </p>
                </div>
              )}
          </div>
        </main>
      </div>
    </div>
  );
};

