"use client";

import React, { Suspense, useState, useEffect, useRef, useCallback } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Search, Clock, Trash2, Sparkles, X } from "lucide-react";
import { Product, ProductSortOption } from "@/types";
import { SearchInput } from "@/components/ui/SearchInput";
import { Chip } from "@/components/ui/Chip";
import { ProductCard, ProductCardSkeleton } from "@/components/product/ProductCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { Badge } from "@/components/ui/Badge";
import { productRepository } from "@/lib/repositories/productRepository";
import { subscribeToDataUpdates } from "@/lib/repositories/mockStore";

const RECENT_SEARCHES_KEY = "craftly_recent_searches_v1";

const SORT_LABELS: Record<ProductSortOption, string> = {
  relevance: "Featured",
  newest: "Fresh from the Studio",
  rating: "Most Loved",
  price_asc: "Price: Low to High",
  price_desc: "Price: High to Low",
};

function isValidSort(val: string | null): val is ProductSortOption {
  return (
    val === "relevance" ||
    val === "newest" ||
    val === "rating" ||
    val === "price_asc" ||
    val === "price_desc"
  );
}

function SearchPageContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const urlQuery = searchParams.get("q") || "";
  const urlCategory = searchParams.get("category") || "";
  const rawSort = searchParams.get("sort");
  const urlSort: ProductSortOption | undefined = isValidSort(rawSort) ? rawSort : undefined;

  const [query, setQuery] = useState(urlQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(urlQuery.trim());
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<Product[]>([]);
  const [popularSearches, setPopularSearches] = useState<string[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);

  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  const hasActiveFilter = Boolean(debouncedQuery || urlCategory || urlSort);

  // Sync URL `q` changes (e.g. back/forward navigation)
  useEffect(() => {
    setQuery(urlQuery);
    setDebouncedQuery(urlQuery.trim());
  }, [urlQuery]);

  // Load recent searches from localStorage & popular searches from repo
  useEffect(() => {
    try {
      const savedRecent = localStorage.getItem(RECENT_SEARCHES_KEY);
      if (savedRecent) {
        const parsed = JSON.parse(savedRecent);
        if (Array.isArray(parsed)) {
          setRecentSearches(parsed.slice(0, 6));
        }
      }
    } catch {
      // ignore
    }

    productRepository
      .getPopularSearches()
      .then((pop) => {
        setPopularSearches(pop);
      })
      .catch(() => {
        // Ignore non-critical popular search load failure
      });
  }, []);

  useEffect(() => {
    return subscribeToDataUpdates((scope) => {
      if (!scope || scope === "products" || scope === "reviews") {
        setDataVersion((version) => version + 1);
      }
    });
  }, []);

  const addRecentSearch = useCallback((term: string) => {
    const trimmed = term.trim();
    if (!trimmed) return;

    setRecentSearches((prev) => {
      const updated = [
        trimmed,
        ...prev.filter((item) => item.toLowerCase() !== trimmed.toLowerCase()),
      ].slice(0, 6);
      try {
        localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  }, []);

  const removeRecentSearch = (term: string) => {
    setRecentSearches((prev) => {
      const updated = prev.filter((item) => item !== term);
      try {
        localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  };

  const clearAllRecent = () => {
    setRecentSearches([]);
    try {
      localStorage.removeItem(RECENT_SEARCHES_KEY);
    } catch {
      // ignore
    }
  };

  const clearUrlFilters = () => {
    router.replace(pathname, { scroll: false });
  };

  // Debounce user input by 300ms
  const handleQueryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setQuery(val);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      setDebouncedQuery(val.trim());
    }, 300);
  };

  const handleSelectSearchTerm = (term: string) => {
    setQuery(term);
    setDebouncedQuery(term);
    addRecentSearch(term);
  };

  const handleSearchSubmit = (term: string) => {
    if (term.trim()) {
      addRecentSearch(term.trim());
    }
  };

  // Execute search or filtered browse whenever query, category, or sort changes
  useEffect(() => {
    let isCancelled = false;

    if (!hasActiveFilter) {
      setResults([]);
      setIsSearching(false);
      setHasSearched(false);
      return;
    }

    setIsSearching(true);
    setHasSearched(true);

    const request =
      debouncedQuery && !urlCategory && !urlSort
        ? productRepository.searchProducts(debouncedQuery, 20)
        : productRepository
            .getProducts({
              query: debouncedQuery || undefined,
              category: urlCategory || undefined,
              sort: urlSort || "relevance",
              limit: 24,
            })
            .then((res) => res.products);

    request
      .then((data) => {
        if (!isCancelled) {
          setResults(data);
          if (debouncedQuery) {
            addRecentSearch(debouncedQuery);
          }
        }
      })
      .catch(() => {
        if (!isCancelled) {
          setResults([]);
        }
      })
      .finally(() => {
        if (!isCancelled) {
          setIsSearching(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [debouncedQuery, urlCategory, urlSort, hasActiveFilter, addRecentSearch, dataVersion]);

  const categoryLabel = urlCategory
    ? urlCategory
        .split("-")
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ")
    : "";

  return (
    <div className="space-y-6 max-w-5xl py-2">
      {/* Top Search Bar */}
      <div className="space-y-2">
        <h1 className="text-h2 font-bold text-text-primary">
          Search Handcrafted Goods
        </h1>
        <SearchInput
          placeholder="Search for pottery, soy candles, terracotta, crochet..."
          value={query}
          onChange={handleQueryChange}
          onSearch={handleSearchSubmit}
          onClear={() => {
            setQuery("");
            setDebouncedQuery("");
            if (!urlCategory && !urlSort) {
              setResults([]);
              setHasSearched(false);
            }
          }}
        />

        {(urlCategory || urlSort) && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {urlCategory && (
              <Badge variant="primary" size="sm">
                Category: {categoryLabel}
              </Badge>
            )}
            {urlSort && (
              <Badge variant="secondary" size="sm">
                Sorted by: {SORT_LABELS[urlSort]}
              </Badge>
            )}
            <button
              type="button"
              onClick={clearUrlFilters}
              className="inline-flex items-center gap-1 text-caption font-medium text-text-secondary hover:text-primary min-h-[32px] px-2 rounded-lg"
            >
              <X className="w-3.5 h-3.5" /> Clear filter
            </button>
          </div>
        )}
      </div>

      {/* BEFORE TYPING (and no URL category/sort filter): Recent & Popular searches */}
      {!hasActiveFilter && !query && (
        <div className="space-y-6 pt-2">
          {/* Recent Searches */}
          {recentSearches.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-caption font-semibold text-text-muted uppercase tracking-wider flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" /> Recent Searches
                </span>
                <button
                  type="button"
                  onClick={clearAllRecent}
                  className="text-caption text-text-muted hover:text-status-error flex items-center gap-1 transition-colors min-h-[36px] px-2"
                >
                  <Trash2 className="w-3 h-3" /> Clear
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {recentSearches.map((term) => (
                  <Chip
                    key={term}
                    label={term}
                    onSelect={() => handleSelectSearchTerm(term)}
                    onDismiss={() => removeRecentSearch(term)}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Popular Searches */}
          {popularSearches.length > 0 && (
            <div className="space-y-2.5">
              <span className="text-caption font-semibold text-text-muted uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-secondary" /> Popular Indian Crafts
              </span>

              <div className="flex flex-wrap gap-2">
                {popularSearches.map((term) => (
                  <Chip
                    key={term}
                    label={term}
                    onSelect={() => handleSelectSearchTerm(term)}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Initial Search Guide */}
          <div className="pt-6">
            <EmptyState
              icon={<Search className="w-10 h-10 text-primary" />}
              title="Discover Authentic Creations"
              description="Search by craft title, artisan creator, or material (e.g. 'terracotta', 'crepe paper', 'beeswax')."
            />
          </div>
        </div>
      )}

      {/* RESULTS (from typed query OR URL category/sort filter) */}
      {(hasActiveFilter || query) && (
        <div className="space-y-4 pt-1">
          {/* Status Header */}
          <div className="flex items-center justify-between">
            <p className="text-body-sm text-text-secondary">
              {isSearching ? (
                "Searching studio catalog..."
              ) : hasSearched ? (
                <>
                  Showing <strong className="text-text-primary">{results.length}</strong> handcrafted item{results.length === 1 ? "" : "s"}
                  {debouncedQuery ? <> for &ldquo;{debouncedQuery}&rdquo;</> : null}
                </>
              ) : null}
            </p>
          </div>

          {/* Results Grid / Loading / Empty */}
          {isSearching ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {Array.from({ length: 4 }).map((_, idx) => (
                <ProductCardSkeleton key={idx} />
              ))}
            </div>
          ) : results.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {results.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          ) : (
            <div className="py-8">
              <EmptyState
                icon={<Search className="w-10 h-10 text-text-muted" />}
                title={
                  debouncedQuery
                    ? `No creations found for "${debouncedQuery}"`
                    : "No matching creations found"
                }
                description="We couldn't find any artisan items matching this selection. Try broader terms or browse another craft category."
                actionLabel="Explore All Categories"
                onAction={() => router.push("/categories")}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6 max-w-5xl py-2">
          <div className="h-8 w-56 bg-surface-muted/70 rounded-xl animate-pulse" />
          <div className="h-12 w-full bg-surface-muted/70 rounded-2xl animate-pulse" />
        </div>
      }
    >
      <SearchPageContent />
    </Suspense>
  );
}
