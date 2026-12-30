"use client";

import React, { forwardRef } from "react";
import { motion, HTMLMotionProps } from "framer-motion";
import { cn } from "@/lib/utils";
import { Spinner } from "./Spinner";
import { tapScale } from "@/lib/motion";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "outline";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

export interface ButtonProps
  extends Omit<HTMLMotionProps<"button">, "children"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  children?: React.ReactNode;
  fullWidth?: boolean;
}

/**
 * Primary action button for Craftly.
 * Supports smooth tap spring micro-interaction, loading spinner, and keyboard focus.
 *
 * @example
 * ```tsx
 * <Button variant="primary" size="md" onClick={() => alert("Added to cart")}>
 *   Add to Cart
 * </Button>
 * ```
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "primary",
      size = "md",
      isLoading = false,
      leftIcon,
      rightIcon,
      children,
      className,
      disabled,
      fullWidth = false,
      ...props
    },
    ref
  ) => {
    const baseStyles =
      "relative inline-flex items-center justify-center font-medium select-none transition-colors duration-150 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-55 disabled:pointer-events-none disabled:cursor-not-allowed";

    const variantStyles: Record<ButtonVariant, string> = {
      primary:
        "bg-primary text-text-inverse hover:bg-primary-hover shadow-soft-sm active:bg-primary-hover",
      secondary:
        "bg-surface-soft text-text-primary hover:bg-border/60 active:bg-border/80 border border-border/80",
      outline:
        "bg-transparent text-text-primary border border-border hover:bg-surface-soft hover:border-text-secondary/30",
      ghost:
        "bg-transparent text-text-secondary hover:bg-surface-soft hover:text-text-primary",
    };

    const sizeStyles: Record<ButtonSize, string> = {
      sm: "h-9 px-3.5 text-caption min-h-[36px]",
      md: "h-11 px-5 text-body-sm min-h-[44px]", // 44px touch target standard
      lg: "h-12 px-6 text-body min-h-[48px]",
      icon: "h-11 w-11 p-0 min-h-[44px] min-w-[44px]",
    };

    const isDisabled = disabled || isLoading;

    return (
      <motion.button
        ref={ref}
        whileTap={isDisabled ? undefined : tapScale}
        disabled={isDisabled}
        aria-busy={isLoading}
        className={cn(
          baseStyles,
          variantStyles[variant],
          sizeStyles[size],
          fullWidth && "w-full",
          className
        )}
        {...props}
      >
        {isLoading && (
          <span className="absolute inset-0 flex items-center justify-center">
            <Spinner
              size={size === "sm" ? "xs" : "sm"}
              variant={variant === "primary" ? "white" : "primary"}
            />
          </span>
        )}
        <span
          className={cn(
            "inline-flex items-center justify-center gap-2",
            isLoading && "invisible"
          )}
        >
          {leftIcon && <span className="inline-flex shrink-0">{leftIcon}</span>}
          {children}
          {rightIcon && <span className="inline-flex shrink-0">{rightIcon}</span>}
        </span>
      </motion.button>
    );
  }
);

Button.displayName = "Button";

