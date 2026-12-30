import { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { categoryRepository } from "@/lib/repositories/categoryRepository";
import { productRepository } from "@/lib/repositories/productRepository";
import { CategoryListingView } from "@/components/category/CategoryListingView";
import { ProductCardSkeleton } from "@/components/product/ProductCard";
import { siteConfig } from "@/config/site";
import { absoluteUrl } from "@/lib/seo";

interface CategoryPageProps {
  params: {
    slug: string;
  };
}

export async function generateStaticParams() {
  const categories = await categoryRepository.getAll();
  return categories.map((c) => ({
    slug: c.slug,
  }));
}

// Public category listing: ISR, invalidated by admin revalidatePath.
export const revalidate = 300;

export async function generateMetadata({
  params,
}: CategoryPageProps): Promise<Metadata> {
  const category = await categoryRepository.getBySlug(params.slug);

  if (!category) {
    return {
      title: "Category Not Found",
    };
  }

  return {
    title: `${category.name} - Handcrafted Goods | ${siteConfig.name}`,
    description:
      category.description ||
      `Explore unique artisan ${category.name} handcrafted in India.`,
    alternates: { canonical: absoluteUrl(`/category/${category.slug}`) },
    openGraph: {
      title: `${category.name} | ${siteConfig.name}`,
      description:
        category.description ||
        `Explore unique artisan ${category.name} handcrafted in India.`,
      url: absoluteUrl(`/category/${category.slug}`),
      images: category.imageUrl
        ? [{ url: category.imageUrl, alt: category.name }]
        : undefined,
    },
  };
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  const category = await categoryRepository.getBySlug(params.slug);

  if (!category) {
    notFound();
  }

  const initialProductsRes = await productRepository.getProducts({
    category: category.slug,
    limit: 20,
  });

  return (
    <Suspense
      fallback={
        <div className="space-y-4 py-2">
          <div className="h-8 w-48 bg-surface-muted rounded animate-pulse" />
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <ProductCardSkeleton key={i} />
            ))}
          </div>
        </div>
      }
    >
      <CategoryListingView
        category={category}
        initialProducts={initialProductsRes.products}
        initialTotal={initialProductsRes.total}
      />
    </Suspense>
  );
}
