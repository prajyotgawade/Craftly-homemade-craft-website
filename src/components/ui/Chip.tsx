"use client";

import React from "react";
import { motion } from "framer-motion";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { tapScale } from "@/lib/motion";

export interface ChipProps {
  label: string;
  selected?: boolean;
  onSelect?: () => void;
  onDismiss?: () => void;
  icon?: React.ReactNode;
  disabled?: boolean;
  className?: string;
}

/**
 * Filter chip component with active toggle and dismissible options.
 *
 * @example
 * ```tsx
 * <Chip
 *   label="Candles"
 *   selected={activeCategory === "candles"}
 *   onSelect={() => setActiveCategory("candles")}
 * />
 * ```
 */
export const Chip: React.FC<ChipProps> = ({
  label,
  selected = false,
  onSelect,
  onDismiss,
  icon,
  disabled = false,
  className,
}) => {
  return (
    <motion.button
      type="button"
      whileTap={disabled ? undefined : tapScale}
      disabled={disabled}
      onClick={onSelect}
      role="checkbox"
      aria-checked={selected}
      className={cn(
        "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-caption font-medium border transition-colors select-none min-h-[36px]",
        selected
          ? "bg-primary text-text-inverse border-primary shadow-soft-xs"
          : "bg-surface text-text-secondary border-border hover:bg-surface-soft hover:text-text-primary",
        disabled && "opacity-50 cursor-not-allowed pointer-events-none",
        className
      )}
    >
      {icon && <span className="inline-flex shrink-0">{icon}</span>}
      <span>{label}</span>
      {onDismiss && (
        <span
          role="button"
          tabIndex={0}
          aria-label={`Remove ${label}`}
          onClick={(e) => {
            e.stopPropagation();
            onDismiss();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.stopPropagation();
              onDismiss();
            }
          }}
          className={cn(
            "p-0.5 rounded-full hover:bg-black/15 transition-colors ml-0.5",
            selected ? "hover:bg-white/20" : "hover:bg-border"
          )}
        >
          <X className="w-3.5 h-3.5" />
        </span>
      )}
    </motion.button>
  );
};

