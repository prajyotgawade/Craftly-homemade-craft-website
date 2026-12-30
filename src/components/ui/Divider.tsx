import React from "react";
import { cn } from "@/lib/utils";

export interface DividerProps extends React.HTMLAttributes<HTMLDivElement> {
  orientation?: "horizontal" | "vertical";
  label?: string;
}

/**
 * Divider component with optional centered text label.
 *
 * @example
 * ```tsx
 * <Divider label="or sign in with" />
 * <Divider orientation="vertical" className="h-6" />
 * ```
 */
export const Divider: React.FC<DividerProps> = ({
  orientation = "horizontal",
  label,
  className,
  ...props
}) => {
  if (orientation === "vertical") {
    return (
      <div
        role="separator"
        aria-orientation="vertical"
        className={cn("w-[1px] bg-border h-full self-stretch", className)}
        {...props}
      />
    );
  }

  if (label) {
    return (
      <div
        role="separator"
        aria-orientation="horizontal"
        className={cn("relative flex items-center my-4 w-full", className)}
        {...props}
      >
        <div className="flex-grow border-t border-border" />
        <span className="flex-shrink mx-3 text-caption text-text-muted uppercase tracking-wider font-semibold">
          {label}
        </span>
        <div className="flex-grow border-t border-border" />
      </div>
    );
  }

  return (
    <hr
      role="separator"
      className={cn("border-0 border-t border-border my-4 w-full", className)}
      {...props}
    />
  );
};

