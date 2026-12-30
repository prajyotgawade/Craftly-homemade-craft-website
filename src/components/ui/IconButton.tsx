"use client";

import React, { forwardRef } from "react";
import { motion, HTMLMotionProps } from "framer-motion";
import { cn } from "@/lib/utils";
import { tapScale } from "@/lib/motion";

export type IconButtonVariant = "ghost" | "secondary" | "outline" | "primary";
export type IconButtonSize = "sm" | "md" | "lg";

export interface IconButtonProps
  extends Omit<HTMLMotionProps<"button">, "children"> {
  "aria-label": string; // Strict accessibility requirement
  icon: React.ReactNode;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
  badge?: number | string | boolean;
}

/**
 * Accessible Icon Button with >=44px touch targets on mobile and badge indicator.
 *
 * @example
 * ```tsx
 * <IconButton
 *   aria-label="View Shopping Cart"
 *   icon={<ShoppingBag className="w-5 h-5" />}
 *   badge={3}
 *   onClick={() => router.push("/cart")}
 * />
 * ```
 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  (
    {
      "aria-label": ariaLabel,
      icon,
      variant = "ghost",
      size = "md",
      badge,
      className,
      disabled,
      ...props
    },
    ref
  ) => {
    const baseStyles =
      "relative inline-flex items-center justify-center rounded-xl transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none";

    const variantStyles: Record<IconButtonVariant, string> = {
      ghost:
        "bg-transparent text-text-primary hover:bg-surface-soft active:bg-border/40",
      secondary:
        "bg-surface-soft text-text-primary hover:bg-border/60 active:bg-border/80 border border-border/60",
      outline:
        "bg-transparent text-text-primary border border-border hover:bg-surface-soft",
      primary:
        "bg-primary text-text-inverse hover:bg-primary-hover shadow-soft-sm",
    };

    const sizeStyles: Record<IconButtonSize, string> = {
      sm: "w-9 h-9 min-w-[36px] min-h-[36px]",
      md: "w-11 h-11 min-w-[44px] min-h-[44px]", // 44px touch target
      lg: "w-12 h-12 min-w-[48px] min-h-[48px]",
    };

    return (
      <motion.button
        ref={ref}
        whileTap={disabled ? undefined : tapScale}
        aria-label={ariaLabel}
        disabled={disabled}
        className={cn(baseStyles, variantStyles[variant], sizeStyles[size], className)}
        {...props}
      >
        {icon}

        {/* Badge Indicator */}
        {badge !== undefined && badge !== false && (
          <span className="absolute -top-1 -right-1 flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold text-white bg-primary rounded-full border-2 border-background shadow-soft-xs animate-in zoom-in-75">
            {typeof badge === "boolean" ? "" : badge}
          </span>
        )}
      </motion.button>
    );
  }
);

IconButton.displayName = "IconButton";

