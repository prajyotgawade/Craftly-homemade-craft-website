import React from "react";
import { formatINR, calculateDiscount, cn } from "@/lib/utils";

export interface PriceTagProps {
  price: number;
  mrp?: number;
  size?: "sm" | "md" | "lg";
  showDiscountBadge?: boolean;
  className?: string;
}

/**
 * Standardized Price tag with selling price, strike-through MRP, and discount percentage.
 *
 * @example
 * ```tsx
 * <PriceTag price={799} mrp={1299} size="md" showDiscountBadge />
 * ```
 */
export const PriceTag: React.FC<PriceTagProps> = ({
  price,
  mrp,
  size = "md",
  showDiscountBadge = true,
  className,
}) => {
  const discount = mrp ? calculateDiscount(price, mrp) : 0;
  const hasDiscount = discount > 0;

  const sizeStyles = {
    sm: {
      price: "text-body-sm font-bold text-text-primary",
      mrp: "text-[12px]",
      badge: "text-[10px] px-1.5 py-0.5",
    },
    md: {
      price: "text-h3 font-bold text-text-primary",
      mrp: "text-caption",
      badge: "text-caption px-2 py-0.5",
    },
    lg: {
      price: "text-h1 font-bold text-text-primary",
      mrp: "text-body-sm",
      badge: "text-caption px-2.5 py-1",
    },
  };

  return (
    <div className={cn("inline-flex items-baseline gap-2 flex-wrap", className)}>
      {/* Current Selling Price */}
      <span className={sizeStyles[size].price}>{formatINR(price)}</span>

      {/* Original MRP */}
      {hasDiscount && mrp && (
        <span
          className={cn(
            "text-text-muted line-through decoration-text-muted/60 font-medium",
            sizeStyles[size].mrp
          )}
          aria-label={`Original price ${formatINR(mrp)}`}
        >
          {formatINR(mrp)}
        </span>
      )}

      {/* Discount Badge */}
      {hasDiscount && showDiscountBadge && (
        <span
          className={cn(
            "font-semibold bg-status-success-subtle text-status-success rounded-md border border-status-success/20",
            sizeStyles[size].badge
          )}
        >
          {discount}% OFF
        </span>
      )}
    </div>
  );
};

