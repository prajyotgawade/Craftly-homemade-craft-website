"use client";

import React from "react";
import { Plus, Minus } from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { tapScale } from "@/lib/motion";

export interface QuantityStepperProps {
  value: number;
  min?: number;
  max?: number;
  onChange: (quantity: number) => void;
  disabled?: boolean;
  size?: "sm" | "md";
  className?: string;
}

/**
 * Accessible Quantity Stepper with >=44px touch targets.
 *
 * @example
 * ```tsx
 * <QuantityStepper
 *   value={qty}
 *   min={1}
 *   max={10}
 *   onChange={(newQty) => setQty(newQty)}
 * />
 * ```
 */
export const QuantityStepper: React.FC<QuantityStepperProps> = ({
  value,
  min = 1,
  max = 99,
  onChange,
  disabled = false,
  size = "md",
  className,
}) => {
  const isMin = value <= min;
  const isMax = value >= max;

  const handleDecrement = () => {
    if (!isMin && !disabled) {
      onChange(value - 1);
    }
  };

  const handleIncrement = () => {
    if (!isMax && !disabled) {
      onChange(value + 1);
    }
  };

  const sizeStyles = {
    sm: {
      container: "h-9",
      btn: "w-8 h-8",
      text: "w-8 text-caption",
      icon: "w-3.5 h-3.5",
    },
    md: {
      container: "h-11", // 44px touch target
      btn: "w-10 h-10",
      text: "w-10 text-body-sm",
      icon: "w-4 h-4",
    },
  };

  return (
    <div
      role="group"
      aria-label="Quantity selector"
      className={cn(
        "inline-flex items-center bg-surface border border-border rounded-xl shadow-soft-xs p-0.5 select-none",
        sizeStyles[size].container,
        disabled && "opacity-50 pointer-events-none",
        className
      )}
    >
      <motion.button
        type="button"
        whileTap={isMin || disabled ? undefined : tapScale}
        onClick={handleDecrement}
        disabled={isMin || disabled}
        aria-label="Decrease quantity"
        className={cn(
          "flex items-center justify-center rounded-lg text-text-secondary hover:text-text-primary hover:bg-surface-soft transition-colors disabled:opacity-30 disabled:cursor-not-allowed",
          sizeStyles[size].btn
        )}
      >
        <Minus className={sizeStyles[size].icon} />
      </motion.button>

      <span
        aria-live="polite"
        className={cn(
          "font-semibold text-center text-text-primary tabular-nums",
          sizeStyles[size].text
        )}
      >
        {value}
      </span>

      <motion.button
        type="button"
        whileTap={isMax || disabled ? undefined : tapScale}
        onClick={handleIncrement}
        disabled={isMax || disabled}
        aria-label="Increase quantity"
        className={cn(
          "flex items-center justify-center rounded-lg text-text-secondary hover:text-text-primary hover:bg-surface-soft transition-colors disabled:opacity-30 disabled:cursor-not-allowed",
          sizeStyles[size].btn
        )}
      >
        <Plus className={sizeStyles[size].icon} />
      </motion.button>
    </div>
  );
};

