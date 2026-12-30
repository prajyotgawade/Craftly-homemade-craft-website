import React from "react";
import { cn } from "@/lib/utils";
import { Button } from "./Button";

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  className?: string;
}

/**
 * Clean Empty / Placeholder state component.
 *
 * @example
 * ```tsx
 * <EmptyState
 *   icon={<ShoppingBag className="w-12 h-12 text-primary" />}
 *   title="Your cart is empty"
 *   description="Looks like you haven't added any handcrafted items yet."
 *   actionLabel="Explore Best Crafts"
 *   onAction={() => router.push("/categories")}
 * />
 * ```
 */
export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  className,
}) => {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center p-8 sm:p-12 max-w-md mx-auto my-8",
        className
      )}
    >
      {icon && (
        <div className="flex items-center justify-center w-20 h-20 mb-5 rounded-3xl bg-primary-subtle text-primary border border-primary/10 shadow-soft-sm">
          {icon}
        </div>
      )}

      <h3 className="text-h2 font-semibold text-text-primary tracking-tight">
        {title}
      </h3>

      <p className="mt-2 text-body-sm text-text-secondary leading-relaxed max-w-xs sm:max-w-sm">
        {description}
      </p>

      {(actionLabel || secondaryActionLabel) && (
        <div className="flex flex-col sm:flex-row items-center gap-3 mt-6 w-full max-w-xs">
          {actionLabel && onAction && (
            <Button
              variant="primary"
              size="md"
              fullWidth
              onClick={onAction}
            >
              {actionLabel}
            </Button>
          )}

          {secondaryActionLabel && onSecondaryAction && (
            <Button
              variant="secondary"
              size="md"
              fullWidth
              onClick={onSecondaryAction}
            >
              {secondaryActionLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  );
};

