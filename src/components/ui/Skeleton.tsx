import React from "react";
import { cn } from "@/lib/utils";

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "rectangular" | "circular" | "rounded";
}

/**
 * Skeleton loader component for skeleton screens during data fetching.
 *
 * @example
 * ```tsx
 * <Skeleton className="w-full h-48 rounded-2xl" />
 * <Skeleton variant="circular" className="w-12 h-12" />
 * ```
 */
export const Skeleton: React.FC<SkeletonProps> = ({
  className,
  variant = "rounded",
  ...props
}) => {
  const variantStyles = {
    rectangular: "rounded-none",
    circular: "rounded-full",
    rounded: "rounded-xl",
  };

  return (
    <div
      role="status"
      aria-label="Loading content"
      className={cn(
        "animate-pulse bg-surface-muted/70",
        variantStyles[variant],
        className
      )}
      {...props}
    >
      <span className="sr-only">Loading...</span>
    </div>
  );
};

