"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  Heart,
  Share2,
  ShoppingBag,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Check,
} from "lucide-react";
import { Product, ReviewSummary, Review } from "@/types";
import { ProductGallery } from "./ProductGallery";
import { DeliveryChecker } from "./DeliveryChecker";
import { ProductReviews } from "./ProductReviews";
import { ProductRow } from "@/components/home/ProductRow";
import { PriceTag } from "@/components/ui/PriceTag";
import { Rating } from "@/components/ui/Rating";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { QuantityStepper } from "@/components/ui/QuantityStepper";
import { Accordion, AccordionItem } from "@/components/ui/Accordion";
import { useWishlist } from "@/context/WishlistContext";
import { useCart } from "@/context/CartContext";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";
import { useStoreSettings } from "@/hooks/useStoreSettings";

export interface ProductDetailsProps {
  product: Product;
  reviewSummary: ReviewSummary;
  initialReviews: Review[];
  relatedProducts: Product[];
}

export const ProductDetails: React.FC<ProductDetailsProps> = ({
  product,
  reviewSummary,
  initialReviews,
  relatedProducts,
}) => {
  const router = useRouter();
  const { isWishlisted, toggleWishlist } = useWishlist();
  const { addItem, getItemQuantity, updateQuantity } = useCart();
  const { showToast } = useToast();
  const settings = useStoreSettings();

  const [quantity, setQuantity] = useState(1);

  const wishlisted = isWishlisted(product.id);
  const cartQty = getItemQuantity(product.id);
  const isOutOfStock = !product.inStock || product.stock <= 0;
  const isLowStock = product.stock > 0 && product.stock <= 5;

  const handleShare = async () => {
    const shareData = {
      title: product.title,
      text: `Check out this authentic handcrafted ${product.title} on Craftly!`,
      url: typeof window !== "undefined" ? window.location.href : "",
    };

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch {
        // User cancelled or fell back
      }
    }

    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(window.location.href);
      showToast({
        type: "success",
        title: "Link Copied!",
        description: "Product link copied to your clipboard.",
      });
    }
  };

  const handleAddToCart = () => {
    if (isOutOfStock) return;
    addItem(product, quantity);
  };

  const handleBuyNow = () => {
    if (isOutOfStock) return;
    addItem(product, quantity);
    router.push("/cart");
  };

  const scrollToReviews = () => {
    const el = document.getElementById("reviews-section");
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
    }
  };

  // Accordion content configuration
  const accordionItems: AccordionItem[] = [
    {
      id: "description",
      title: "Artisan Story & Craft Description",
      defaultOpen: true,
      content: (
        <div className="space-y-3">
          <p>{product.description}</p>
          {product.artisanStory && (
            <div className="p-3.5 rounded-xl bg-surface-soft border border-border/80">
              <span className="text-caption font-semibold text-text-primary block mb-1">
                From the Artist&apos;s Studio
              </span>
              <p className="text-caption text-text-secondary italic">
                &ldquo;{product.artisanStory}&rdquo;
              </p>
            </div>
          )}
        </div>
      ),
    },
    ...(product.highlights && product.highlights.length > 0
      ? [
          {
            id: "highlights",
            title: "Product Highlights",
            defaultOpen: true,
            content: (
              <ul className="space-y-1.5 list-disc list-inside">
                {product.highlights.map((h, i) => (
                  <li key={i} className="text-body-sm text-text-secondary">
                    {h}
                  </li>
                ))}
              </ul>
            ),
          },
        ]
      : []),
    ...(product.specifications && product.specifications.length > 0
      ? [
          {
            id: "specifications",
            title: "Specifications & Details",
            defaultOpen: false,
            content: (
              <div className="divide-y divide-border/40 text-body-sm">
                {product.specifications.map((spec, i) => (
                  <div key={i} className="py-2 flex items-baseline justify-between gap-4">
                    <span className="text-text-muted font-medium w-1/3 shrink-0">
                      {spec.label}
                    </span>
                    <span className="text-text-primary text-right flex-1">
                      {spec.value}
                    </span>
                  </div>
                ))}
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-12 pb-20 sm:pb-8">
      {/* Top Grid: Gallery (Left) + Details (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left: Gallery Column */}
        <div className="lg:col-span-6 lg:sticky lg:top-24">
          <ProductGallery
            images={product.images}
            title={product.title}
            category={product.category}
          />
        </div>

        {/* Right: Info & Actions Column */}
        <div className="lg:col-span-6 space-y-6">
          {/* Header Metadata */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Link
                href={`/category/${product.categorySlug}`}
                className="text-caption font-semibold text-primary hover:underline"
              >
                {product.category}
              </Link>

              {/* Action Icons (Wishlist & Share) */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleShare}
                  aria-label="Share this craft"
                  className="p-2 rounded-xl text-text-secondary hover:text-text-primary hover:bg-surface-soft transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <Share2 className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => toggleWishlist(product.id, product.title)}
                  aria-label={wishlisted ? "Remove from wishlist" : "Add to wishlist"}
                  className="p-2 rounded-xl text-text-secondary hover:text-primary hover:bg-surface-soft transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <Heart
                    className={cn(
                      "w-5 h-5 transition-colors",
                      wishlisted
                        ? "fill-primary text-primary"
                        : "text-text-secondary"
                    )}
                  />
                </button>
              </div>
            </div>

            <h1 className="text-h2 sm:text-h1 font-bold text-text-primary tracking-tight leading-tight">
              {product.title}
            </h1>

            <div className="flex items-center gap-2 text-caption text-text-secondary pt-0.5">
              <span>By {product.sellerName}</span>
              <span>•</span>
              <button
                type="button"
                onClick={scrollToReviews}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-surface-soft hover:bg-border/60 transition-colors text-text-primary font-medium"
              >
                <Rating value={product.rating} size="sm" />
                <span className="text-[12px] font-semibold">{product.rating.toFixed(1)}</span>
                <span className="text-text-muted">({product.reviewCount} reviews)</span>
              </button>
            </div>
          </div>

          {/* Pricing & Tax block */}
          <div className="p-4 rounded-2xl bg-surface border border-border/70 space-y-1 shadow-soft-xs">
            <PriceTag price={product.price} mrp={product.mrp} size="lg" />
            <p className="text-[12px] text-text-muted">
              Inclusive of all taxes • Free shipping on orders above ₹{settings.freeDeliveryThreshold}
            </p>

            {/* Stock indicator */}
            <div className="pt-2 flex items-center gap-2 text-caption font-medium">
              {isOutOfStock ? (
                <Badge variant="error" dot>
                  Out of Stock
                </Badge>
              ) : isLowStock ? (
                <Badge variant="warning" dot>
                  Only {product.stock} left in studio!
                </Badge>
              ) : (
                <Badge variant="success" dot>
                  In Stock (Ready to Ship)
                </Badge>
              )}
            </div>
          </div>

          {/* Desktop Quantity & Action Buttons */}
          <div className="hidden sm:block space-y-4">
            <div className="flex items-center gap-3">
              <span className="text-caption font-semibold text-text-secondary">
                Quantity:
              </span>
              <QuantityStepper
                value={cartQty > 0 ? cartQty : quantity}
                min={1}
                max={Math.min(product.stock || 10, 10)}
                onChange={(val) => {
                  if (cartQty > 0) {
                    updateQuantity(product.id, val);
                  } else {
                    setQuantity(val);
                  }
                }}
                disabled={isOutOfStock}
              />
              {cartQty > 0 && (
                <span className="text-caption text-status-success font-medium flex items-center gap-1">
                  <Check className="w-4 h-4" /> ({cartQty} in cart)
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
              <Button
                variant="secondary"
                size="lg"
                fullWidth
                disabled={isOutOfStock}
                onClick={handleAddToCart}
                leftIcon={<ShoppingBag className="w-5 h-5 text-primary" />}
              >
                {cartQty > 0 ? "Add More to Bag" : "Add to Bag"}
              </Button>

              <Button
                variant="primary"
                size="lg"
                fullWidth
                disabled={isOutOfStock}
                onClick={handleBuyNow}
                rightIcon={<ArrowRight className="w-5 h-5" />}
              >
                Buy Now
              </Button>
            </div>
          </div>

          {/* Accordion: Description, Highlights, Specifications */}
          <Accordion items={accordionItems} allowMultiple />

          {/* Delivery Checker & Serviceability */}
          <DeliveryChecker
            shippingNote={product.shippingNote}
            returnNote={product.returnNote}
          />
        </div>
      </div>

      {/* Reviews & Ratings Section */}
      <ProductReviews
        productId={product.id}
        initialSummary={reviewSummary}
        initialReviews={initialReviews}
      />

      {/* Related Products Snap Scroll */}
      {relatedProducts.length > 0 && (
        <div className="pt-6 border-t border-border">
          <ProductRow
            title="More Handcrafted Creations Like This"
            subtitle={`Explore more artisan pieces in ${product.category}`}
            viewAllHref={`/category/${product.categorySlug}`}
            products={relatedProducts}
          />
        </div>
      )}

      {/* MOBILE STICKY BOTTOM ACTION BAR */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-surface/95 backdrop-blur-md border-t border-border p-3 pb-safe shadow-bottom-nav">
        <div className="flex items-center gap-3">
          <div className="flex flex-col">
            <span className="text-[11px] text-text-muted">Total Price</span>
            <span className="text-body font-bold text-text-primary">
              ₹{(product.price * (cartQty > 0 ? cartQty : quantity)).toLocaleString("en-IN")}
            </span>
          </div>

          <div className="flex-1 flex items-center gap-2">
            <Button
              variant="secondary"
              size="md"
              fullWidth
              disabled={isOutOfStock}
              onClick={handleAddToCart}
              className="text-caption font-semibold"
            >
              {cartQty > 0 ? `In Bag (${cartQty})` : "Add to Bag"}
            </Button>

            <Button
              variant="primary"
              size="md"
              fullWidth
              disabled={isOutOfStock}
              onClick={handleBuyNow}
              className="text-caption font-semibold"
            >
              Buy Now
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

