"use client";

import React from "react";
import Link from "next/link";
import {
  Flower2,
  Gem,
  Flame,
  Palette,
  Scissors,
  Gift,
  ArrowRight,
} from "lucide-react";
import { Category } from "@/types";
import { cn } from "@/lib/utils";
import { IMAGE_SIZES } from "@/lib/images";
import { CategoryImageIcon } from "@/components/category/CategoryImageIcon";

const iconMap: Record<string, React.ElementType> = {
  Flower2,
  Gem,
  Flame,
  Palette,
  Scissors,
  Gift,
};

export interface CategoryTileGridProps {
  categories: Category[];
}

export const CategoryTileGrid: React.FC<CategoryTileGridProps> = ({
  categories,
}) => {
  if (categories.length === 0) return null;

  return (
    <section className="space-y-3.5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-h2 font-bold text-text-primary">Shop by Craft</h2>
          <p className="text-caption text-text-secondary">
            Curated collections lovingly crafted by Indian artisans
          </p>
        </div>
        <Link
          href="/categories"
          className="text-caption font-semibold text-primary hover:text-primary-hover flex items-center gap-1 shrink-0"
        >
          View all <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* 3-column tile grid on mobile, 6-column on desktop */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 sm:gap-3.5">
        {categories.map((cat) => {
          const Icon = (cat.iconName && iconMap[cat.iconName]) || Gift;

          return (
            <Link
              key={cat.id}
              href={`/category/${cat.slug}`}
              className="group flex flex-col items-center text-center p-3 sm:p-4 rounded-2xl bg-surface border border-border/70 shadow-soft-xs hover:shadow-soft-md hover:border-primary/40 transition-all duration-200 select-none"
            >
              <div
                className={cn(
                  "relative w-12 h-12 sm:w-14 sm:h-14 rounded-2xl overflow-hidden flex items-center justify-center mb-2.5 transition-transform duration-200 group-hover:scale-110 shadow-soft-xs",
                  cat.imageUrl
                    ? "bg-surface-soft"
                    : "bg-gradient-to-br",
                  !cat.imageUrl &&
                    (cat.colorTheme || "from-amber-100 to-orange-50 text-primary")
                )}
              >
                <CategoryImageIcon
                  imageUrl={cat.imageUrl}
                  sizes={IMAGE_SIZES.categoryTile}
                  fallback={
                    <Icon className="w-6 h-6 sm:w-7 sm:h-7 text-primary stroke-[1.8]" />
                  }
                />
              </div>
              <span className="text-caption sm:text-body-sm font-semibold text-text-primary line-clamp-1 group-hover:text-primary transition-colors">
                {cat.name}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
};

