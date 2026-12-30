"use client";

import React, { useState } from "react";
import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

export interface RatingProps {
  value: number; // 0 to 5
  max?: number;
  interactive?: boolean;
  onChange?: (rating: number) => void;
  size?: "sm" | "md" | "lg";
  count?: number; // review count
  showScore?: boolean;
  className?: string;
}

/**
 * Star Rating component for product cards, reviews, and rating forms.
 *
 * @example
 * ```tsx
 * <Rating value={4.8} count={124} showScore />
 * <Rating value={userRating} interactive onChange={setUserRating} />
 * ```
 */
export const Rating: React.FC<RatingProps> = ({
  value,
  max = 5,
  interactive = false,
  onChange,
  size = "md",
  count,
  showScore = false,
  className,
}) => {
  const [hoverValue, setHoverValue] = useState<number | null>(null);

  const starSizes = {
    sm: "w-3.5 h-3.5",
    md: "w-4 h-4",
    lg: "w-6 h-6",
  };

  const activeValue = hoverValue !== null ? hoverValue : value;

  return (
    <div
      className={cn("inline-flex items-center gap-1.5 select-none", className)}
      role={interactive ? "radiogroup" : "img"}
      aria-label={`Rating: ${value} out of ${max} stars`}
    >
      <div className="flex items-center gap-0.5">
        {Array.from({ length: max }, (_, i) => {
          const starNumber = i + 1;
          const isFilled = activeValue >= starNumber;
          const isHalf = activeValue >= starNumber - 0.5 && activeValue < starNumber;

          const starIcon = (
            <Star
              className={cn(
                starSizes[size],
                isFilled
                  ? "fill-secondary text-secondary"
                  : isHalf
                  ? "fill-secondary/60 text-secondary"
                  : "fill-surface-muted text-border"
              )}
            />
          );

          // Display-only ratings render plain spans: a disabled <button>
          // without a label fails WCAG "button name" (Phase 8F).
          if (!interactive) {
            return (
              <span key={starNumber} className="p-0.5">
                {starIcon}
              </span>
            );
          }

          return (
            <button
              key={starNumber}
              type="button"
              onClick={() => onChange && onChange(starNumber)}
              onMouseEnter={() => setHoverValue(starNumber)}
              onMouseLeave={() => setHoverValue(null)}
              className="p-0.5 transition-transform cursor-pointer hover:scale-110 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary rounded"
              aria-label={`Rate ${starNumber} star${starNumber > 1 ? "s" : ""}`}
            >
              {starIcon}
            </button>
          );
        })}
      </div>

      {showScore && (
        <span className="text-caption font-semibold text-text-primary ml-0.5">
          {value.toFixed(1)}
        </span>
      )}

      {count !== undefined && (
        <span className="text-caption text-text-secondary">({count})</span>
      )}
    </div>
  );
};

