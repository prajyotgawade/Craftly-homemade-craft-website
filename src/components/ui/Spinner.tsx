import React from "react";
import { cn } from "@/lib/utils";

export interface SpinnerProps extends React.HTMLAttributes<HTMLDivElement> {
  size?: "xs" | "sm" | "md" | "lg";
  variant?: "primary" | "white" | "muted";
}

/**
 * Spinner component for async loading states.
 *
 * @example
 * ```tsx
 * <Spinner size="sm" variant="primary" />
 * ```
 */
export const Spinner: React.FC<SpinnerProps> = ({
  size = "md",
  variant = "primary",
  className,
  ...props
}) => {
  const sizeClasses = {
    xs: "w-3.5 h-3.5 border-2",
    sm: "w-4 h-4 border-2",
    md: "w-6 h-6 border-[2.5px]",
    lg: "w-8 h-8 border-3",
  };

  const variantClasses = {
    primary: "border-primary/20 border-t-primary",
    white: "border-white/20 border-t-white",
    muted: "border-border border-t-text-secondary",
  };

  return (
    <div
      role="status"
      aria-label="Loading"
      className={cn(
        "inline-block rounded-full animate-spin",
        sizeClasses[size],
        variantClasses[variant],
        className
      )}
      {...props}
    >
      <span className="sr-only">Loading...</span>
    </div>
  );
};

