"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Heart, ShoppingBag, ArrowRight } from "lucide-react";
import { Product } from "@/types";
import { useWishlist } from "@/context/WishlistContext";
import { useCart } from "@/context/CartContext";
import { productRepository } from "@/lib/repositories/productRepository";
import { ProductCard, ProductCardSkeleton } from "@/components/product/ProductCard";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/Toast";

export default function WishlistPage() {
  const router = useRouter();
  const { wishlistIds, toggleWishlist, count } = useWishlist();
  const { addItem } = useCart();
  const { showToast } = useToast();

  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isCancelled = false;

    if (wishlistIds.length === 0) {
      setProducts([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    productRepository.getProductsByIds(wishlistIds).then((items) => {
      if (!isCancelled) {
        setProducts(items);
        setIsLoading(false);
      }
    });

    return () => {
      isCancelled = true;
    };
  }, [wishlistIds]);

  const handleMoveToCart = (product: Product) => {
    // Add to cart
    addItem(product, 1);
    // Remove from wishlist
    toggleWishlist(product.id);
    showToast({
      type: "success",
      title: "Moved to Shopping Bag",
      description: `${product.title} has been moved to your bag.`,
    });
  };

  return (
    <div className="space-y-6 py-2">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-display-sm font-bold text-text-primary">
            My Wishlist ({count})
          </h1>
          <p className="text-caption text-text-secondary">
            {count > 0
              ? `${count} handcrafted creation${count === 1 ? "" : "s"} saved to your personal collection`
              : "Your saved favorites will appear here"}
          </p>
        </div>

        {count > 0 && (
          <Link
            href="/categories"
            className="hidden sm:inline-flex items-center justify-center gap-2 h-9 px-3.5 text-caption font-medium rounded-xl bg-surface-soft text-text-primary hover:bg-border/60 border border-border/80 transition-colors"
          >
            Explore More Crafts <ArrowRight className="w-4 h-4 text-primary" />
          </Link>
        )}
      </div>

      {isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <ProductCardSkeleton key={idx} />
          ))}
        </div>
      ) : products.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {products.map((product) => (
            <div key={product.id}>
              <ProductCard
                product={product}
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    fullWidth
                    onClick={() => handleMoveToCart(product)}
                    leftIcon={<ShoppingBag className="w-3.5 h-3.5 text-primary" />}
                    className="text-caption font-semibold mt-1"
                  >
                    Move to Bag
                  </Button>
                }
              />
            </div>
          ))}
        </div>
      ) : (
        <div className="py-12">
          <EmptyState
            icon={<Heart className="w-10 h-10 text-primary" />}
            title="Your Wishlist is Empty"
            description="Explore our authentic collections of Indian crafts and tap the heart icon to save your favorite treasures."
            actionLabel="Discover Artisan Crafts"
            onAction={() => router.push("/categories")}
          />
        </div>
      )}
    </div>
  );
}
