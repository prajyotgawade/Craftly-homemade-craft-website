"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Package, Plus } from "lucide-react";
import type { Product } from "@/types";
import { useAdminUser } from "@/components/admin/AdminLayout";
import { adminRepository } from "@/lib/repositories/adminRepositories";
import { AdminErrorState, AdminPageHeader } from "@/components/admin/AdminUI";
import { ProductForm } from "@/components/admin/ProductForm";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { Button } from "@/components/ui/Button";

export default function AdminProductFormPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const adminUser = useAdminUser();
  const isNew = !id || id === "new";

  const [product, setProduct] = useState<Product | null>(null);
  const [isLoading, setIsLoading] = useState(!isNew);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (isNew || !id) return;
    setIsLoading(true);
    setError(null);
    try {
      const result = await adminRepository.getProduct(
        adminUser.role,
        adminUser.sellerId,
        id
      );
      setProduct(result);
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Could not load the product."
      );
    } finally {
      setIsLoading(false);
    }
  }, [adminUser.role, adminUser.sellerId, id, isNew]);

  useEffect(() => {
    void load();
  }, [load]);

  if (isNew) {
    return (
      <div>
        <AdminPageHeader
          title="Add product"
          description="Create a new listing for the Craftly storefront. Fields marked * are required."
          backHref="/admin/products"
          actions={
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Plus className="w-4 h-4" />}
              onClick={() => window.location.assign("/admin/products")}
            >
              All products
            </Button>
          }
        />
        <ProductForm mode="create" />
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading product">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (error) {
    return <AdminErrorState message={error} onRetry={() => void load()} />;
  }

  if (!product) {
    return (
      <div>
        <AdminPageHeader title="Product not found" backHref="/admin/products" />
        <EmptyState
          icon={<Package className="w-10 h-10" />}
          title="Product unavailable"
          description="This product does not exist, or it belongs to another seller."
          actionLabel="Back to products"
          onAction={() => window.location.assign("/admin/products")}
        />
      </div>
    );
  }

  return (
    <div>
      <AdminPageHeader
        title="Edit product"
        description={`Editing ${product.title}. Changes appear in the storefront immediately after saving.`}
        backHref="/admin/products"
      />
      <ProductForm mode="edit" product={product} />
    </div>
  );
}
