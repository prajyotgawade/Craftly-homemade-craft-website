"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Flower2, Gem, Flame, Palette, Scissors, Gift, ArrowRight, Tag } from "lucide-react";
import type { Category } from "@/types";
import { Card, CardContent } from "@/components/ui/Card";
import { categoryRepository } from "@/lib/repositories/categoryRepository";
import { subscribeToDataUpdates } from "@/lib/repositories/mockStore";
import { isSupabaseMode } from "@/lib/config/dataMode";
import { IMAGE_SIZES } from "@/lib/images";
import { CategoryImageIcon } from "@/components/category/CategoryImageIcon";
import { cn } from "@/lib/utils";

const iconMap: Record<string, React.ElementType> = {
  Flower2,
  Gem,
  Flame,
  Palette,
  Scissors,
  Gift,
  Tag,
};

export const CategoriesGrid: React.FC<{ initialCategories: Category[] }> = ({
  initialCategories,
}) => {
  const [categories, setCategories] = useState(initialCategories);

  const refresh = useCallback(async () => {
    setCategories(await categoryRepository.getAll());
  }, []);

  useEffect(() => {
    if (!isSupabaseMode()) {
      void refresh();
    }
    return subscribeToDataUpdates((scope) => {
      if (!scope || scope === "categories" || scope === "products") void refresh();
    });
  }, [refresh]);

  if (categories.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-surface-soft p-10 text-center">
        <p className="text-body-sm font-semibold text-text-primary">
          No categories are active right now
        </p>
        <p className="text-caption text-text-secondary mt-1">
          An admin can add or reactivate categories in the admin panel.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {categories.map((cat) => {
        const Icon = (cat.iconName && iconMap[cat.iconName]) || Gift;

        return (
          <Link
            key={cat.id}
            href={`/search?category=${encodeURIComponent(cat.slug)}`}
            className="group"
          >
            <Card variant="interactive" className="p-5 h-full flex flex-col justify-between">
              <CardContent className="p-0 space-y-3">
                <div className="flex items-center justify-between">
                  <div
                    className={cn(
                      "relative w-12 h-12 rounded-2xl overflow-hidden flex items-center justify-center transition-colors duration-200",
                      cat.imageUrl
                        ? "bg-surface-soft"
                        : "bg-primary-subtle text-primary group-hover:bg-primary group-hover:text-white"
                    )}
                  >
                    <CategoryImageIcon
                      imageUrl={cat.imageUrl}
                      sizes={IMAGE_SIZES.categoryTile}
                      fallback={<Icon className="w-6 h-6" />}
                    />
                  </div>
                  <span className="text-caption font-semibold text-text-muted group-hover:text-primary transition-colors flex items-center gap-1">
                    View <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>

                <div>
                  <h3 className="text-h3 font-semibold text-text-primary group-hover:text-primary transition-colors">
                    {cat.name}
                  </h3>
                  {cat.description && (
                    <p className="mt-1 text-caption text-text-secondary leading-relaxed">
                      {cat.description}
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          </Link>
        );
      })}
    </div>
  );
};
