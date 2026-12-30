"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { motion, AnimatePresence, PanInfo } from "framer-motion";
import { ChevronLeft, ChevronRight, ArrowRight, Sparkles } from "lucide-react";
import { BannerSlide } from "@/types";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";
import {
  IMAGE_BLUR_DATA_URL,
  IMAGE_SIZES,
  isDisplayableImageSource,
  isOptimizableImageSource,
} from "@/lib/images";

export interface HeroCarouselProps {
  banners: BannerSlide[];
  autoplayInterval?: number;
}

export const HeroCarousel: React.FC<HeroCarouselProps> = ({
  banners,
  autoplayInterval = 5000,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [isPaused, setIsPaused] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const length = banners.length;

  const nextSlide = useCallback(() => {
    setDirection(1);
    setCurrentIndex((prev) => (prev + 1) % length);
  }, [length]);

  const prevSlide = useCallback(() => {
    setDirection(-1);
    setCurrentIndex((prev) => (prev - 1 + length) % length);
  }, [length]);

  const goToSlide = (idx: number) => {
    setDirection(idx > currentIndex ? 1 : -1);
    setCurrentIndex(idx);
  };

  // Autoplay handler
  useEffect(() => {
    if (isPaused || length <= 1) return;

    timerRef.current = setInterval(() => {
      nextSlide();
    }, autoplayInterval);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isPaused, length, autoplayInterval, nextSlide]);

  const handleDragEnd = (_: unknown, info: PanInfo) => {
    const swipeThreshold = 50;
    if (info.offset.x < -swipeThreshold) {
      nextSlide();
    } else if (info.offset.x > swipeThreshold) {
      prevSlide();
    }
  };

  const currentBanner = banners[currentIndex];

  const slideVariants = {
    enter: (dir: number) => ({
      x: dir > 0 ? "100%" : "-100%",
      opacity: 0,
    }),
    center: {
      x: 0,
      opacity: 1,
      transition: { duration: 0.35, ease: [0.25, 1, 0.5, 1] },
    },
    exit: (dir: number) => ({
      x: dir > 0 ? "-100%" : "100%",
      opacity: 0,
      transition: { duration: 0.25, ease: "easeIn" },
    }),
  };

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="Promotional Banners"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={() => setIsPaused(true)}
      onTouchEnd={() => setIsPaused(false)}
      className="relative w-full rounded-3xl overflow-hidden shadow-soft-md bg-text-primary text-text-inverse"
    >
      <div className="relative min-h-[300px] sm:min-h-[340px] flex items-center overflow-hidden">
        <AnimatePresence initial={false} custom={direction} mode="wait">
          <motion.div
            key={currentBanner.id}
            custom={direction}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.2}
            onDragEnd={handleDragEnd}
            className={cn(
              "absolute inset-0 p-6 sm:p-10 flex flex-col justify-between bg-gradient-to-br",
              currentBanner.bgGradient
            )}
          >
            {/* Optional banner artwork from an admin upload. Text sits above a
                dark scrim so contrast stays AA even with busy images. */}
            {currentBanner.imageUrl &&
              isDisplayableImageSource(currentBanner.imageUrl) && (
                <>
                  {isOptimizableImageSource(currentBanner.imageUrl) ? (
                    <Image
                      src={currentBanner.imageUrl}
                      alt=""
                      aria-hidden="true"
                      fill
                      sizes={IMAGE_SIZES.heroBanner}
                      // Only the first hero banner is preloaded; the rest load lazily.
                      priority={banners[0]?.id === currentBanner.id}
                      placeholder="blur"
                      blurDataURL={IMAGE_BLUR_DATA_URL}
                      className="absolute inset-0 h-full w-full object-cover opacity-45"
                    />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={currentBanner.imageUrl}
                      alt=""
                      aria-hidden="true"
                      className="absolute inset-0 h-full w-full object-cover opacity-45"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-r from-black/35 via-black/15 to-transparent" />
                </>
              )}

            {/* Background Texture Overlay */}
            <div className="absolute inset-0 opacity-15 pointer-events-none mix-blend-overlay">
              <svg width="100%" height="100%">
                <defs>
                  <pattern id="bannerDots" width="20" height="20" patternUnits="userSpaceOnUse">
                    <circle cx="10" cy="10" r="1.5" fill="#FFFFFF" />
                  </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#bannerDots)" />
              </svg>
            </div>

            {/* Top Badge */}
            <div className="relative z-10 flex items-center justify-between">
              {currentBanner.badge && (
                <Badge
                  variant="secondary"
                  size="sm"
                  dot
                  className="bg-white/20 text-white border-white/30 backdrop-blur-sm"
                >
                  <Sparkles className="w-3 h-3 text-secondary mr-1" />
                  {currentBanner.badge}
                </Badge>
              )}
            </div>

            {/* Banner Copy & CTA */}
            <div className="relative z-10 max-w-xl space-y-3 sm:space-y-4 my-auto">
              <h2 className="text-display-sm sm:text-display-lg font-bold text-white tracking-tight leading-tight">
                {currentBanner.title}
              </h2>
              <p className="text-body-sm sm:text-body text-white/90 line-clamp-2 leading-relaxed">
                {currentBanner.subtitle}
              </p>

              <div className="pt-2">
                <Link
                  href={currentBanner.ctaLink}
                  className="inline-flex items-center justify-center gap-2 h-11 px-5 min-h-[44px] text-body-sm rounded-xl bg-white text-text-primary hover:bg-surface-soft shadow-soft-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span>{currentBanner.ctaText}</span>
                  <ArrowRight className="w-4 h-4 text-primary" />
                </Link>
              </div>
            </div>

            {/* Spacer for bottom dots */}
            <div className="h-6" />
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Desktop Prev / Next Nav Buttons */}
      <div className="hidden sm:flex absolute inset-y-0 inset-x-3 items-center justify-between pointer-events-none z-20">
        <button
          type="button"
          onClick={prevSlide}
          aria-label="Previous slide"
          className="pointer-events-auto p-2 rounded-full bg-surface/80 hover:bg-surface text-text-primary shadow-soft-sm backdrop-blur-xs transition-colors"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={nextSlide}
          aria-label="Next slide"
          className="pointer-events-auto p-2 rounded-full bg-surface/80 hover:bg-surface text-text-primary shadow-soft-sm backdrop-blur-xs transition-colors"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* Animated Pagination Dots — each button is a ≥24×24px touch target
          (WCAG 2.5.8) with the visual dot centered inside it. */}
      <div className="absolute bottom-3 inset-x-0 flex items-center justify-center z-20 pointer-events-auto">
        {banners.map((_, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => goToSlide(idx)}
            aria-label={`Go to slide ${idx + 1}`}
            className={cn(
              "group flex h-6 min-w-6 items-center justify-center rounded-full transition-all duration-300 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white",
              idx === currentIndex ? "px-1.5" : "px-1"
            )}
          >
            <span
              className={cn(
                "h-2 rounded-full transition-all duration-300",
                idx === currentIndex
                  ? "w-7 bg-white shadow-soft-xs"
                  : "w-2 bg-white/40 group-hover:bg-white/60"
              )}
            />
          </button>
        ))}
      </div>
    </div>
  );
};

