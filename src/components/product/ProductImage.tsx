"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import {
  Flower2,
  Gem,
  Flame,
  Palette,
  Scissors,
  Gift,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  IMAGE_BLUR_DATA_URL,
  IMAGE_SIZES,
  isDisplayableImageSource,
  isOptimizableImageSource,
} from "@/lib/images";

export interface ProductImageProps {
  imageKey?: string;
  title: string;
  category?: string;
  /** Per-image accessibility text; the title is used when omitted. */
  imageAlt?: string | null;
  className?: string;
  aspectRatio?: "4/5" | "1/1" | "16/9";
  showWatermark?: boolean;
  /** Responsive `sizes` hint for next/image; defaults to the card size. */
  sizes?: string;
  /** Preload this image (first visible card / hero only). */
  priority?: boolean;
}

interface MotifConfig {
  gradient: string;
  icon: React.ElementType;
  accentBg: string;
  motifColor: string;
  label: string;
}

const motifMap: Record<string, MotifConfig> = {
  "art:peony_blush": {
    gradient: "from-rose-100 via-[#FDF5E3] to-[#F9EBE7]",
    icon: Flower2,
    accentBg: "bg-rose-200/50",
    motifColor: "text-rose-600",
    label: "Crepe Paper Peony",
  },
  "art:wildflower_cloche": {
    gradient: "from-amber-100 via-[#FBF8F4] to-[#F9EBE7]",
    icon: Flower2,
    accentBg: "bg-amber-200/50",
    motifColor: "text-amber-700",
    label: "Wildflower Cloche",
  },
  "art:sunflower_linen": {
    gradient: "from-yellow-100 via-[#FDF5E3] to-amber-100",
    icon: Flower2,
    accentBg: "bg-yellow-200/50",
    motifColor: "text-yellow-700",
    label: "Linen Sunflower",
  },
  "art:terracotta_jhumka": {
    gradient: "from-[#F9EBE7] via-[#F4EEE7] to-orange-100",
    icon: Gem,
    accentBg: "bg-primary-subtle",
    motifColor: "text-primary",
    label: "Terracotta Jhumka",
  },
  "art:resin_pendant": {
    gradient: "from-sky-100 via-[#FBF8F4] to-indigo-100",
    icon: Gem,
    accentBg: "bg-sky-200/50",
    motifColor: "text-sky-700",
    label: "Floral Resin Pendant",
  },
  "art:brass_ring": {
    gradient: "from-amber-100 via-[#F4EEE7] to-yellow-100",
    icon: Gem,
    accentBg: "bg-amber-200/50",
    motifColor: "text-amber-800",
    label: "Hammered Brass Ring",
  },
  "art:saffron_candle": {
    gradient: "from-amber-100 via-[#FDF5E3] to-orange-100",
    icon: Flame,
    accentBg: "bg-orange-200/50",
    motifColor: "text-primary",
    label: "Saffron Candle",
  },
  "art:marigold_pillar": {
    gradient: "from-yellow-100 via-[#FDF5E3] to-amber-100",
    icon: Flame,
    accentBg: "bg-yellow-200/50",
    motifColor: "text-amber-700",
    label: "Marigold Pillar",
  },
  "art:jasmine_diyas": {
    gradient: "from-orange-100 via-[#F4EEE7] to-amber-100",
    icon: Flame,
    accentBg: "bg-primary-subtle",
    motifColor: "text-primary",
    label: "Mogra Clay Diya",
  },
  "art:macrame_sunset": {
    gradient: "from-amber-100 via-stone-100 to-[#F9EBE7]",
    icon: Palette,
    accentBg: "bg-stone-200/60",
    motifColor: "text-amber-900",
    label: "Boho Macrame",
  },
  "art:terracotta_tile": {
    gradient: "from-[#F9EBE7] via-[#F4EEE7] to-stone-100",
    icon: Palette,
    accentBg: "bg-primary-subtle",
    motifColor: "text-primary",
    label: "Terracotta Tile",
  },
  "art:pichwai_frame": {
    gradient: "from-amber-100 via-[#FDF5E3] to-yellow-100",
    icon: Palette,
    accentBg: "bg-amber-200/60",
    motifColor: "text-amber-800",
    label: "Pichwai Art Frame",
  },
  "art:crochet_tote": {
    gradient: "from-emerald-100 via-[#FBF8F4] to-teal-100",
    icon: Scissors,
    accentBg: "bg-emerald-200/50",
    motifColor: "text-emerald-700",
    label: "Crochet Granny Tote",
  },
  "art:crochet_tulip": {
    gradient: "from-rose-100 via-[#FDF5E3] to-emerald-100",
    icon: Scissors,
    accentBg: "bg-rose-200/50",
    motifColor: "text-rose-600",
    label: "Crochet Tulip Companion",
  },
  "art:gift_chai_box": {
    gradient: "from-[#F9EBE7] via-amber-100 to-[#F4EEE7]",
    icon: Gift,
    accentBg: "bg-primary-subtle",
    motifColor: "text-primary",
    label: "Chai Ritual Gift Box",
  },
  "art:brass_bookmark": {
    gradient: "from-amber-100 via-[#FBF8F4] to-yellow-100",
    icon: Gift,
    accentBg: "bg-amber-200/50",
    motifColor: "text-amber-700",
    label: "Brass Lotus Bookmark",
  },
};

const categoryFallbacks: Record<string, MotifConfig> = {
  "Handmade Flowers": {
    gradient: "from-rose-100 to-amber-50",
    icon: Flower2,
    accentBg: "bg-rose-200/50",
    motifColor: "text-rose-600",
    label: "Botanical Flower Craft",
  },
  Jewellery: {
    gradient: "from-amber-100 to-orange-50",
    icon: Gem,
    accentBg: "bg-amber-200/50",
    motifColor: "text-amber-700",
    label: "Artisan Jewellery",
  },
  Candles: {
    gradient: "from-orange-100 to-amber-50",
    icon: Flame,
    accentBg: "bg-orange-200/50",
    motifColor: "text-primary",
    label: "Hand-poured Candle",
  },
  "Wall Art": {
    gradient: "from-stone-100 to-amber-50",
    icon: Palette,
    accentBg: "bg-stone-200/50",
    motifColor: "text-amber-900",
    label: "Wall Art & Macrame",
  },
  "Crochet & Knitting": {
    gradient: "from-emerald-100 to-amber-50",
    icon: Scissors,
    accentBg: "bg-emerald-200/50",
    motifColor: "text-emerald-700",
    label: "Crochet Craft",
  },
  Gifts: {
    gradient: "from-red-100 to-amber-50",
    icon: Gift,
    accentBg: "bg-red-200/50",
    motifColor: "text-primary",
    label: "Artisan Gift",
  },
};

export const ProductImage: React.FC<ProductImageProps> = ({
  imageKey,
  title,
  category,
  imageAlt,
  className,
  aspectRatio = "4/5",
  showWatermark = false,
  sizes = IMAGE_SIZES.productCard,
  priority = false,
}) => {
  const [failed, setFailed] = useState(false);
  const canRenderImage = isDisplayableImageSource(imageKey);
  const showImage = canRenderImage && !failed;
  // next/image only handles http(s)/site paths; data: and blob: previews
  // (admin uploads before saving) fall back to a plain <img>.
  const optimizeImage = showImage && isOptimizableImageSource(imageKey);

  useEffect(() => {
    setFailed(false);
  }, [imageKey]);

  const config =
    (imageKey && motifMap[imageKey]) ||
    (category && categoryFallbacks[category]) || {
      gradient: "from-amber-100 via-[#FDF5E3] to-[#F9EBE7]",
      icon: Sparkles,
      accentBg: "bg-secondary-subtle",
      motifColor: "text-secondary",
      label: "Artisan Craft",
    };

  const IconComponent = config.icon;

  const aspectClasses = {
    "4/5": "aspect-[4/5]",
    "1/1": "aspect-square",
    "16/9": "aspect-video",
  };

  return (
    <div
      role="img"
      aria-label={
        showImage
          ? imageAlt
            ? `${title} — ${imageAlt}`
            : `${title} product image`
          : `${title} - Handcrafted ${config.label}`
      }
      className={cn(
        "relative w-full overflow-hidden flex flex-col items-center justify-center select-none bg-gradient-to-br",
        config.gradient,
        aspectClasses[aspectRatio],
        className
      )}
    >
      {optimizeImage ? (
        <Image
          src={imageKey as string}
          alt=""
          fill
          sizes={sizes}
          priority={priority}
          placeholder="blur"
          blurDataURL={IMAGE_BLUR_DATA_URL}
          className="absolute inset-0 h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageKey}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <>
          {/* Subtle handcrafted background dot texture (pure CSS avoids duplicate SVG IDs) */}
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-35 pointer-events-none"
            style={{
              backgroundImage:
                "radial-gradient(rgba(31, 27, 22, 0.2) 1.25px, transparent 1.25px)",
              backgroundSize: "20px 20px",
            }}
          />

          {/* Decorative center halo */}
          <div
            className={cn(
              "w-20 h-20 sm:w-24 sm:h-24 rounded-full flex items-center justify-center shadow-soft-sm transition-transform duration-300 group-hover:scale-105",
              config.accentBg
            )}
          >
            <IconComponent
              className={cn("w-10 h-10 sm:w-12 sm:h-12 stroke-[1.8]", config.motifColor)}
            />
          </div>

          {/* Optional artisan motif label (disabled on cards/thumbnails to keep clean) */}
          {showWatermark && (
            <div className="absolute bottom-2.5 inset-x-3 flex items-center justify-between text-[11px] font-semibold text-text-primary/70 tracking-tight">
              <span className="truncate max-w-[90%]">{config.label}</span>
            </div>
          )}
        </>
      )}
    </div>
  );
};

