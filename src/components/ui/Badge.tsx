import React from "react";
import { cn } from "@/lib/utils";

export type BadgeVariant =
  | "primary"
  | "secondary"
  | "success"
  | "warning"
  | "error"
  | "outline"
  | "muted";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: "sm" | "md";
  dot?: boolean;
}

/**
 * Status or category badge.
 *
 * @example
 * ```tsx
 * <Badge variant="success" dot>In Stock</Badge>
 * <Badge variant="primary">25% OFF</Badge>
 * ```
 */
export const Badge: React.FC<BadgeProps> = ({
  children,
  variant = "primary",
  size = "md",
  dot = false,
  className,
  ...props
}) => {
  const variantStyles: Record<BadgeVariant, { bg: string; text: string; dot: string }> = {
    primary: {
      bg: "bg-primary-subtle text-primary border border-primary/20",
      text: "text-primary",
      dot: "bg-primary",
    },
    secondary: {
      bg: "bg-secondary-subtle text-text-primary border border-secondary/30",
      text: "text-text-primary",
      dot: "bg-secondary",
    },
    success: {
      bg: "bg-status-success-subtle text-status-success border border-status-success/20",
      text: "text-status-success",
      dot: "bg-status-success",
    },
    warning: {
      bg: "bg-status-warning-subtle text-status-warning border border-status-warning/20",
      text: "text-status-warning",
      dot: "bg-status-warning",
    },
    error: {
      bg: "bg-status-error-subtle text-status-error border border-status-error/20",
      text: "text-status-error",
      dot: "bg-status-error",
    },
    outline: {
      bg: "bg-transparent text-text-secondary border border-border",
      text: "text-text-secondary",
      dot: "bg-text-secondary",
    },
    muted: {
      bg: "bg-surface-soft text-text-secondary border border-border/60",
      text: "text-text-secondary",
      dot: "bg-text-muted",
    },
  };

  const sizeStyles = {
    sm: "px-2 py-0.5 text-[11px] font-medium leading-none",
    md: "px-2.5 py-1 text-caption font-semibold",
  };

  const current = variantStyles[variant];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full select-none",
        current.bg,
        sizeStyles[size],
        className
      )}
      {...props}
    >
      {dot && (
        <span
          className={cn("w-1.5 h-1.5 rounded-full shrink-0", current.dot)}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
};

