"use client";

import React, { useState } from "react";
import { motion, AnimatePresence, PanInfo } from "framer-motion";
import { Maximize2, X, ChevronLeft, ChevronRight } from "lucide-react";
import { ProductImage } from "./ProductImage";
import { cn } from "@/lib/utils";
import { IMAGE_SIZES } from "@/lib/images";
import type { ImageAsset } from "@/types";

export interface ProductGalleryProps {
  images: ImageAsset[];
  title: string;
  category: string;
}

export const ProductGallery: React.FC<ProductGalleryProps> = ({
  images,
  title,
  category,
}) => {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const displayImages: ImageAsset[] =
    images.length > 0 ? images : [{ url: "default" }];

  const handleNext = () => {
    setSelectedIndex((prev) => (prev + 1) % displayImages.length);
  };

  const handlePrev = () => {
    setSelectedIndex((prev) => (prev - 1 + displayImages.length) % displayImages.length);
  };

  const handleDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x < -40) {
      handleNext();
    } else if (info.offset.x > 40) {
      handlePrev();
    }
  };

  return (
    <div className="space-y-3">
      {/* Main Image Container */}
      <div className="relative rounded-3xl overflow-hidden bg-surface border border-border/70 shadow-soft-sm group">
        <motion.div
          key={selectedIndex}
          initial={{ opacity: 0.85 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2 }}
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.15}
          onDragEnd={handleDragEnd}
          className="cursor-zoom-in"
          onClick={() => setIsFullscreen(true)}
        >
          <ProductImage
            imageKey={displayImages[selectedIndex]?.url}
            imageAlt={displayImages[selectedIndex]?.alt}
            title={title}
            category={category}
            aspectRatio="4/5"
            sizes={IMAGE_SIZES.galleryMain}
            priority
            className="w-full"
          />
        </motion.div>

        {/* Fullscreen Zoom Trigger Button */}
        <button
          type="button"
          onClick={() => setIsFullscreen(true)}
          aria-label="View fullscreen image"
          className="absolute bottom-3 right-3 p-2 rounded-xl bg-surface/90 text-text-primary backdrop-blur-md shadow-soft-sm hover:bg-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Maximize2 className="w-4 h-4" />
        </button>

        {/* Desktop Prev / Next Navigation Arrows */}
        {displayImages.length > 1 && (
          <div className="hidden sm:flex absolute inset-y-0 inset-x-2 items-center justify-between pointer-events-none">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handlePrev();
              }}
              aria-label="Previous photo"
              className="pointer-events-auto p-2 rounded-full bg-surface/80 hover:bg-surface text-text-primary shadow-soft-sm backdrop-blur-sm transition-all opacity-0 group-hover:opacity-100"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleNext();
              }}
              aria-label="Next photo"
              className="pointer-events-auto p-2 rounded-full bg-surface/80 hover:bg-surface text-text-primary shadow-soft-sm backdrop-blur-sm transition-all opacity-0 group-hover:opacity-100"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Mobile Carousel Dots */}
        {displayImages.length > 1 && (
          <div className="sm:hidden absolute bottom-3 inset-x-0 flex items-center justify-center gap-1.5 pointer-events-none">
            {displayImages.map((_, idx) => (
              <span
                key={idx}
                className={cn(
                  "h-1.5 rounded-full transition-all duration-200",
                  idx === selectedIndex ? "w-5 bg-primary" : "w-1.5 bg-text-primary/30"
                )}
              />
            ))}
          </div>
        )}
      </div>

      {/* Desktop Thumbnail Selector Rail */}
      {displayImages.length > 1 && (
        <div className="flex items-center gap-3 overflow-x-auto pb-1 pt-0.5">
          {displayImages.map((img, idx) => {
            const isSelected = idx === selectedIndex;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setSelectedIndex(idx)}
                aria-label={`Select photo ${idx + 1}`}
                className={cn(
                  "relative w-16 h-20 rounded-xl overflow-hidden border-2 transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  isSelected
                    ? "border-primary shadow-soft-xs scale-[1.02]"
                    : "border-border/80 opacity-70 hover:opacity-100"
                )}
              >
                <ProductImage
                  imageKey={img.url}
                  imageAlt={img.alt}
                  title={`${title} thumbnail ${idx + 1}`}
                  category={category}
                  aspectRatio="4/5"
                  sizes={IMAGE_SIZES.galleryThumb}
                  className="w-full h-full pointer-events-none"
                />
              </button>
            );
          })}
        </div>
      )}

      {/* FULLSCREEN LIGHTBOX MODAL */}
      <AnimatePresence>
        {isFullscreen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Fullscreen image gallery"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-4"
          >
            {/* Close Button */}
            <button
              type="button"
              onClick={() => setIsFullscreen(false)}
              aria-label="Close fullscreen view"
              className="absolute top-4 right-4 z-50 p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <X className="w-6 h-6" />
            </button>

            {/* Prev / Next controls */}
            {displayImages.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={handlePrev}
                  aria-label="Previous photo"
                  className="absolute left-4 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors z-40"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  aria-label="Next photo"
                  className="absolute right-4 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors z-40"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              </>
            )}

            {/* Centered Large Image */}
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="max-w-md w-full rounded-2xl overflow-hidden shadow-2xl"
            >
              <ProductImage
                imageKey={displayImages[selectedIndex]?.url}
                imageAlt={displayImages[selectedIndex]?.alt}
                title={title}
                category={category}
                aspectRatio="4/5"
                sizes={IMAGE_SIZES.galleryLightbox}
                className="w-full"
              />
            </motion.div>

            {/* Bottom dots */}
            {displayImages.length > 1 && (
              <div className="absolute bottom-6 flex items-center gap-2">
                {displayImages.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setSelectedIndex(i)}
                    aria-label={`Slide ${i + 1}`}
                    className={cn(
                      "h-2 rounded-full transition-all",
                      i === selectedIndex ? "w-6 bg-white" : "w-2 bg-white/40"
                    )}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

