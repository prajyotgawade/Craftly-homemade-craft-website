"use client";

import React, { forwardRef } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SearchInputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  onClear?: () => void;
  onSearch?: (value: string) => void;
}

/**
 * Search input field with search icon and quick clear button.
 *
 * @example
 * ```tsx
 * <SearchInput
 *   placeholder="Search handcrafted candles, pottery..."
 *   value={query}
 *   onChange={(e) => setQuery(e.target.value)}
 *   onClear={() => setQuery("")}
 * />
 * ```
 */
export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(
  ({ value, onChange, onClear, onSearch, className, placeholder = "Search handcrafted items...", ...props }, ref) => {
    const hasValue = Boolean(value && String(value).length > 0);

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter" && onSearch) {
        onSearch(String(value || ""));
      }
    };

    return (
      <div className="relative flex items-center w-full">
        <Search
          aria-hidden="true"
          className="absolute left-3.5 w-4 h-4 text-text-secondary pointer-events-none"
        />

        <input
          ref={ref}
          type="search"
          role="searchbox"
          aria-label="Search items"
          value={value}
          onChange={onChange}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={cn(
            "w-full h-11 pl-10 pr-10 bg-surface-soft text-text-primary placeholder:text-text-muted text-body-sm rounded-xl border border-border/80 transition-all duration-150 focus:bg-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none",
            className
          )}
          {...props}
        />

        {hasValue && onClear && (
          <button
            type="button"
            onClick={onClear}
            aria-label="Clear search input"
            className="absolute right-3 p-1 text-text-secondary hover:text-text-primary rounded-full hover:bg-border/60 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    );
  }
);

SearchInput.displayName = "SearchInput";

