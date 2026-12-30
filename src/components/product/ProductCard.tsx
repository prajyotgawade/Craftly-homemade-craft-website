"use client";

import React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Heart } from "lucide-react";
import { Product } from "@/types";
import { ProductImage } from "./ProductImage";
import { PriceTag } from "@/components/ui/PriceTag";
import { Rating } from "@/components/ui/Rating";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { useWishlist } from "@/context/WishlistContext";
import { cn } from "@/lib/utils";

export interface ProductCardProps {
  product: Product;
  priority?: boolean;
  className?: string;
  action?: React.ReactNode;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  priority,
  className,
  action,
}) => {
  const { isWishlisted, toggleWishlist } = useWishlist();
  const wishlisted = isWishlisted(product.id);
  const cover = product.images?.[0];

  const handleWishlistClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    toggleWishlist(product.id, product.title);
  };

  return (
    <article
      className={cn(
        "group relative flex flex-col bg-surface rounded-2xl border border-border/70 overflow-hidden shadow-soft-xs hover:shadow-soft-md transition-all duration-200 select-none",
        className
      )}
    >
      {/* Clickable Image Container — badges and the wishlist control live
          OUTSIDE the link (Phase 8F): no nested interactive elements, and
          the link's label matches its visible content. */}
      <Link
        href={`/product/${product.slug}`}
        aria-label={`View ${product.title}`}
        className="relative block w-full overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <ProductImage
          imageKey={cover?.url}
          imageAlt={cover?.alt}
          title={product.title}
          category={product.category}
          aspectRatio="4/5"
          priority={priority}
          className="transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />
      </Link>

      {/* Top-left Badges (Bestseller, New) */}
      <div className="absolute top-2.5 left-2.5 flex flex-col gap-1 items-start z-10 pointer-events-none">
        {product.isBestseller && (
          <Badge variant="primary" size="sm" className="shadow-soft-xs backdrop-blur-xs">
            Bestseller
          </Badge>
        )}
        {product.isNew && !product.isBestseller && (
          <Badge variant="secondary" size="sm" className="shadow-soft-xs backdrop-blur-xs">
            New
          </Badge>
        )}
      </div>

      {/* Top-right Wishlist Heart Button */}
      <motion.button
        type="button"
        whileTap={{ scale: 0.8 }}
        onClick={handleWishlistClick}
        aria-label={
          wishlisted
            ? `Remove ${product.title} from wishlist`
            : `Add ${product.title} to wishlist`
        }
        className="absolute top-2.5 right-2.5 z-20 flex items-center justify-center w-9 h-9 rounded-full bg-surface/90 backdrop-blur-md shadow-soft-sm text-text-secondary hover:text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <motion.div
          animate={{ scale: wishlisted ? [1, 1.25, 1] : 1 }}
          transition={{ duration: 0.2 }}
        >
          <Heart
            className={cn(
              "w-4 h-4 transition-colors",
              wishlisted
                ? "fill-primary text-primary"
                : "text-text-primary/70 group-hover:text-primary"
            )}
          />
        </motion.div>
      </motion.button>

      {/* Product Details */}
      <div className="p-3 sm:p-4 flex flex-col flex-1 justify-between gap-2">
        <div className="space-y-1">
          {/* Artisan Seller Moniker */}
          <div className="flex items-center justify-between text-[11px] text-text-muted font-medium">
            <span className="truncate max-w-[80%]">{product.sellerName}</span>
            <span className="text-caption-xs text-text-secondary">
              ★ {product.rating.toFixed(1)}
            </span>
          </div>

          {/* Product Title */}
          <Link
            href={`/product/${product.slug}`}
            className="block focus-visible:outline-none focus-visible:underline"
          >
            <h3 className="text-body-sm font-semibold text-text-primary line-clamp-2 leading-snug group-hover:text-primary transition-colors">
              {product.title}
            </h3>
          </Link>
        </div>

        {/* Rating & Review Count */}
        <div className="flex items-center gap-1.5 pt-0.5">
          <Rating value={product.rating} size="sm" />
          <span className="text-[11px] text-text-muted">
            ({product.reviewCount})
          </span>
        </div>

        {/* Price & Discount */}
        <div className="pt-1 border-t border-border/40">
          <PriceTag
            price={product.price}
            mrp={product.mrp}
            size="sm"
            showDiscountBadge={true}
          />
        </div>

        {/* Custom Card Action Slot (e.g. Move to Cart) */}
        {action && <div className="pt-1">{action}</div>}
      </div>
    </article>
  );
};

export const ProductCardSkeleton: React.FC<{ className?: string }> = ({
  className,
}) => {
  return (
    <div
      className={cn(
        "flex flex-col bg-surface rounded-2xl border border-border/70 overflow-hidden shadow-soft-xs",
        className
      )}
    >
      <Skeleton className="w-full aspect-[4/5] rounded-none" />
      <div className="p-3 sm:p-4 space-y-2.5">
        <Skeleton className="h-3 w-1/3" />
        <Skeleton className="h-4 w-5/6" />
        <Skeleton className="h-4 w-4/6" />
        <div className="flex items-center gap-2 pt-1">
          <Skeleton className="h-3 w-1/2" />
        </div>
        <div className="pt-2 border-t border-border/40 flex items-center justify-between">
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-4 w-1/4" />
        </div>
      </div>
    </div>
  );
};

