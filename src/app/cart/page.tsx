"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShoppingBag,
  Trash2,
  Heart,
  ArrowRight,
  ShieldCheck,
  Truck,
  Sparkles,
  AlertCircle,
} from "lucide-react";
import { useCart } from "@/context/CartContext";
import { useWishlist } from "@/context/WishlistContext";
import { ProductImage } from "@/components/product/ProductImage";
import { PriceTag } from "@/components/ui/PriceTag";
import { QuantityStepper } from "@/components/ui/QuantityStepper";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatINR } from "@/lib/utils";
import { useStoreSettings } from "@/hooks/useStoreSettings";

export default function CartPage() {
  const router = useRouter();
  const settings = useStoreSettings();
  const {
    items,
    itemCount,
    subtotal,
    totalMrp,
    totalSavings,
    deliveryFee,
    platformFee,
    totalPayable,
    isFreeDelivery,
    amountNeededForFreeDelivery,
    removeItem,
    updateQuantity,
  } = useCart();

  const { toggleWishlist, isWishlisted } = useWishlist();

  const handleSaveForLater = (productId: string, productTitle: string) => {
    // Add to wishlist if not already wishlisted
    if (!isWishlisted(productId)) {
      toggleWishlist(productId, productTitle);
    }
    // Remove from cart
    removeItem(productId);
  };

  if (items.length === 0) {
    return (
      <div className="py-12 max-w-2xl mx-auto">
        <EmptyState
          icon={<ShoppingBag className="w-12 h-12 text-primary" />}
          title="Your Shopping Bag is Empty"
          description="You haven't added any authentic Indian artisan creations to your cart yet. Explore our curated collections to get started."
          actionLabel="Explore Collections"
          onAction={() => router.push("/categories")}
        />
      </div>
    );
  }

  return (
    <div className="py-2 space-y-6 pb-24 lg:pb-8">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-display-sm font-bold text-text-primary">
            Shopping Bag ({itemCount})
          </h1>
          <p className="text-caption text-text-secondary">
            Carefully packaged and directly shipped from artisan studios
          </p>
        </div>

        <Link
          href="/categories"
          className="hidden sm:inline-flex items-center justify-center gap-2 h-9 px-3.5 text-caption font-medium rounded-xl text-text-secondary hover:bg-surface-soft hover:text-text-primary transition-colors"
        >
          Continue Shopping <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {/* Free Delivery Goal Banner */}
      <div
        className={`p-3.5 sm:p-4 rounded-2xl border transition-all ${
          isFreeDelivery
            ? "bg-status-success-subtle border-status-success/30 text-status-success"
            : "bg-secondary-subtle border-secondary/40 text-text-primary"
        }`}
      >
        <div className="flex items-center gap-3">
          <div
            className={`p-2 rounded-xl shrink-0 ${
              isFreeDelivery
                ? "bg-status-success text-white"
                : "bg-secondary text-text-primary"
            }`}
          >
            <Truck className="w-4 h-4" />
          </div>

          <div className="flex-1 min-w-0">
            {isFreeDelivery ? (
              <p className="text-body-sm font-semibold">
                🎉 Congratulations! You have unlocked FREE Express Delivery across India.
              </p>
            ) : (
              <div>
                <p className="text-body-sm font-semibold">
                  Add <strong className="text-primary">{formatINR(amountNeededForFreeDelivery)}</strong> more to get FREE Delivery!
                </p>
                <div className="w-full bg-border/60 h-1.5 rounded-full mt-2 overflow-hidden">
                  <div
                    className="bg-primary h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.min(
                        100,
                        (subtotal / Math.max(1, settings.freeDeliveryThreshold)) * 100
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Grid: Cart Items (Left) + Price Summary (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Cart Items List */}
        <div className="lg:col-span-8 space-y-3">
          {items.map((item) => {
            const maxStock = Math.min(item.product.stock || 10, 10);
            const isMaxQty = item.quantity >= maxStock;

            return (
              <div
                key={item.id}
                className="p-4 sm:p-5 rounded-2xl bg-surface border border-border/80 shadow-soft-xs space-y-3 transition-all"
              >
                  <div className="flex gap-4">
                    {/* Thumbnail */}
                    <Link
                      href={`/product/${item.product.slug}`}
                      className="relative w-20 h-24 sm:w-24 sm:h-28 rounded-xl overflow-hidden shrink-0 border border-border/60"
                    >
                      <ProductImage
                        imageKey={item.product.images[0]?.url}
                        imageAlt={item.product.images[0]?.alt}
                        title={item.product.title}
                        category={item.product.category}
                        aspectRatio="4/5"
                        sizes="(max-width: 640px) 96px, 112px"
                        className="w-full h-full"
                      />
                    </Link>

                    {/* Details */}
                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            href={`/product/${item.product.slug}`}
                            className="text-body-sm font-semibold text-text-primary hover:text-primary transition-colors line-clamp-2"
                          >
                            {item.product.title}
                          </Link>

                          <button
                            type="button"
                            onClick={() => removeItem(item.productId)}
                            aria-label={`Remove ${item.product.title} from cart`}
                            className="p-1.5 text-text-muted hover:text-status-error rounded-lg hover:bg-surface-soft transition-colors shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <span className="text-[12px] text-text-muted">
                          Studio: {item.product.sellerName}
                        </span>
                      </div>

                      {/* Price */}
                      <div className="pt-2">
                        <PriceTag
                          price={item.product.price}
                          mrp={item.product.mrp}
                          size="sm"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Bottom Actions Row: Stepper + Save for Later */}
                  <div className="flex items-center justify-between pt-3 border-t border-border/40 gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        handleSaveForLater(item.productId, item.product.title)
                      }
                      className="inline-flex items-center gap-1.5 text-caption font-semibold text-text-secondary hover:text-primary transition-colors"
                    >
                      <Heart className="w-3.5 h-3.5 text-primary" />
                      <span>Move to Wishlist</span>
                    </button>

                    <div className="flex items-center gap-2">
                      <QuantityStepper
                        value={item.quantity}
                        min={1}
                        max={maxStock}
                        size="sm"
                        onChange={(qty) => updateQuantity(item.productId, qty)}
                      />
                    </div>
                  </div>

                  {/* Stock cap notice */}
                  {isMaxQty && (
                    <div className="flex items-center gap-1.5 text-[11px] text-status-warning font-medium pt-1">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      <span>Maximum available stock ({maxStock} units) reached.</span>
                    </div>
                  )}
              </div>
            );
          })}
        </div>

        {/* Right: Order Financial Summary Card */}
        <div className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
          <div className="p-5 sm:p-6 rounded-3xl bg-surface border border-border/80 shadow-soft-sm space-y-4">
            <h2 className="text-h3 font-bold text-text-primary border-b border-border/60 pb-3">
              Order Summary
            </h2>

            <div className="space-y-3 text-body-sm">
              <div className="flex items-center justify-between text-text-secondary">
                <span>Total Items (MRP)</span>
                <span className="text-text-primary font-medium">{formatINR(totalMrp)}</span>
              </div>

              {totalSavings > 0 && (
                <div className="flex items-center justify-between text-status-success font-medium">
                  <span>Product Discount</span>
                  <span>- {formatINR(totalSavings)}</span>
                </div>
              )}

              <div className="flex items-center justify-between text-text-secondary">
                <span>Standard Delivery</span>
                <span>
                  {deliveryFee === 0 ? (
                    <span className="text-status-success font-semibold">FREE</span>
                  ) : (
                    formatINR(deliveryFee)
                  )}
                </span>
              </div>

              {platformFee > 0 && (
                <div className="flex items-center justify-between text-text-secondary">
                  <span>Platform Fee</span>
                  <span>{formatINR(platformFee)}</span>
                </div>
              )}

              <div className="pt-3 border-t border-border flex items-baseline justify-between">
                <div>
                  <span className="text-h3 font-bold text-text-primary block">
                    Total Payable
                  </span>
                  <span className="text-[11px] text-text-muted">
                    All taxes and packaging included
                  </span>
                </div>
                <span className="text-h2 font-bold text-text-primary">
                  {formatINR(totalPayable)}
                </span>
              </div>
            </div>

            {/* Savings Pill */}
            {totalSavings > 0 && (
              <div className="p-2.5 rounded-xl bg-status-success-subtle border border-status-success/30 text-center text-caption font-semibold text-status-success flex items-center justify-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>You are saving {formatINR(totalSavings)} on this order</span>
              </div>
            )}

            {/* Desktop Proceed Button */}
            <div className="hidden sm:block pt-2">
              <Button
                variant="primary"
                size="lg"
                fullWidth
                onClick={() => router.push("/checkout")}
                rightIcon={<ArrowRight className="w-5 h-5" />}
              >
                Proceed to Checkout
              </Button>
            </div>

            {/* Trust Assurances */}
            <div className="pt-3 border-t border-border/60 space-y-2 text-caption-xs text-text-muted">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-status-success shrink-0" />
                <span>Prepaid orders only via Razorpay & UPI QR</span>
              </div>
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-primary shrink-0" />
                <span>Safe doorstep delivery with live tracking</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* MOBILE STICKY BOTTOM CHECKOUT BAR */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-surface/95 backdrop-blur-md border-t border-border p-3 pb-safe shadow-bottom-nav">
        <div className="flex items-center justify-between gap-4">
          <div>
            <span className="text-[11px] text-text-muted block">Total Payable</span>
            <span className="text-h3 font-bold text-text-primary leading-tight">
              {formatINR(totalPayable)}
            </span>
          </div>

          <Button
            variant="primary"
            size="md"
            fullWidth
            onClick={() => router.push("/checkout")}
            className="flex-1"
            rightIcon={<ArrowRight className="w-4 h-4" />}
          >
            Checkout
          </Button>
        </div>
      </div>
    </div>
  );
}
