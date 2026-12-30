"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ArrowRight } from "lucide-react";
import { Product } from "@/types";
import { ProductCard, ProductCardSkeleton } from "@/components/product/ProductCard";
import { cn } from "@/lib/utils";

export interface ProductRowProps {
  title: string;
  subtitle?: string;
  viewAllHref: string;
  products: Product[];
  isLoading?: boolean;
}

export const ProductRow: React.FC<ProductRowProps> = ({
  title,
  subtitle,
  viewAllHref,
  products,
  isLoading = false,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    isDown: boolean;
    startX: number;
    startScrollLeft: number;
    didDrag: boolean;
  }>({ isDown: false, startX: 0, startScrollLeft: 0, didDrag: false });

  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const updateScrollButtons = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(maxScroll > 4 && el.scrollLeft < maxScroll - 4);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    updateScrollButtons();
    const rafId = window.requestAnimationFrame(updateScrollButtons);

    el.addEventListener("scroll", updateScrollButtons, { passive: true });
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(updateScrollButtons);
      resizeObserver.observe(el);
    } else {
      window.addEventListener("resize", updateScrollButtons);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      el.removeEventListener("scroll", updateScrollButtons);
      if (resizeObserver) {
        resizeObserver.disconnect();
      } else {
        window.removeEventListener("resize", updateScrollButtons);
      }
    };
  }, [products.length, isLoading, updateScrollButtons]);

  const scroll = (direction: "left" | "right") => {
    const el = scrollRef.current;
    if (!el) return;

    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const step = Math.max(220, Math.round(el.clientWidth * 0.75));
    const target =
      direction === "left"
        ? Math.max(0, el.scrollLeft - step)
        : Math.min(maxScroll, el.scrollLeft + step);

    if (typeof el.scrollTo === "function") {
      el.scrollTo({ left: target, behavior: "smooth" });
    } else {
      el.scrollLeft = target;
    }
  };

  // Allow desktop mouse drag-to-scroll without blocking card Link clicks.
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !scrollRef.current) return;
    dragStateRef.current = {
      isDown: true,
      startX: e.pageX,
      startScrollLeft: scrollRef.current.scrollLeft,
      didDrag: false,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    const el = scrollRef.current;
    if (!state.isDown || !el) return;

    const deltaX = e.pageX - state.startX;
    if (!state.didDrag && Math.abs(deltaX) > 6) {
      state.didDrag = true;
      setIsDragging(true);
    }
    if (state.didDrag) {
      e.preventDefault();
      el.scrollLeft = state.startScrollLeft - deltaX;
    }
  };

  const stopMouseDrag = () => {
    if (!dragStateRef.current.isDown) return;
    dragStateRef.current.isDown = false;
    setIsDragging(false);
    // Reset didDrag right after the click phase so the next click works normally.
    window.setTimeout(() => {
      dragStateRef.current.didDrag = false;
    }, 0);
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (dragStateRef.current.didDrag) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el) return;
    // Support Shift + vertical wheel on desktop mice for horizontal scrolling.
    if (e.shiftKey && Math.abs(e.deltaY) > 0) {
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    }
  };

  const showControls = canScrollLeft || canScrollRight;

  if (!isLoading && products.length === 0) {
    return null;
  }

  return (
    <section className="space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-h2 font-bold text-text-primary">{title}</h2>
          {subtitle && (
            <p className="text-caption text-text-secondary">{subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {showControls && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => scroll("left")}
                disabled={!canScrollLeft}
                aria-label={`Scroll ${title} left`}
                className={cn(
                  "min-w-[44px] min-h-[44px] w-11 h-11 flex items-center justify-center rounded-full border border-border bg-surface text-text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  canScrollLeft
                    ? "hover:bg-surface-soft active:scale-95 shadow-soft-xs cursor-pointer"
                    : "opacity-35 text-text-muted cursor-not-allowed"
                )}
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => scroll("right")}
                disabled={!canScrollRight}
                aria-label={`Scroll ${title} right`}
                className={cn(
                  "min-w-[44px] min-h-[44px] w-11 h-11 flex items-center justify-center rounded-full border border-border bg-surface text-text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  canScrollRight
                    ? "hover:bg-surface-soft active:scale-95 shadow-soft-xs cursor-pointer"
                    : "opacity-35 text-text-muted cursor-not-allowed"
                )}
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          )}

          <Link
            href={viewAllHref}
            className="text-caption font-semibold text-primary hover:text-primary-hover inline-flex items-center gap-1 shrink-0 min-h-[44px] px-1.5 rounded-lg"
          >
            View all <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Scrollable Horizontal Product Track */}
      <div
        ref={scrollRef}
        role="region"
        aria-label={`${title} products`}
        tabIndex={0}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={stopMouseDrag}
        onMouseLeave={stopMouseDrag}
        onClickCapture={handleClickCapture}
        onWheel={handleWheel}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") {
            e.preventDefault();
            scroll("left");
          } else if (e.key === "ArrowRight") {
            e.preventDefault();
            scroll("right");
          }
        }}
        className={cn(
          "flex gap-3.5 overflow-x-auto snap-x snap-proximity pb-2 pt-1 -mx-4 px-4 sm:mx-0 sm:px-0 no-scrollbar overscroll-x-contain select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-2xl",
          isDragging ? "cursor-grabbing snap-none" : "sm:cursor-grab"
        )}
      >
        {isLoading
          ? Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="w-[180px] sm:w-[220px] md:w-[236px] shrink-0 snap-start"
              >
                <ProductCardSkeleton />
              </div>
            ))
          : products.map((product) => (
              <div
                key={product.id}
                className="w-[180px] sm:w-[220px] md:w-[236px] shrink-0 snap-start"
              >
                <ProductCard product={product} />
              </div>
            ))}
      </div>
    </section>
  );
};
