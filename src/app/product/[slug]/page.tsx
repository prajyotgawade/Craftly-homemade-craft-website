import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { productRepository } from "@/lib/repositories/productRepository";
import { buildProductJsonLd, absoluteUrl } from "@/lib/seo";
import { siteConfig } from "@/config/site";
import { ProductPageView } from "@/components/product/ProductPageView";

// Public product page: ISR + revalidatePath from admin catalog edits.
export const revalidate = 300;

/**
 * Prerenders every active product at build time and registers the route for
 * on-demand ISR (without this, Next renders each product on every request —
 * the difference between an 800 ms TTFB and a cached edge response).
 */
export async function generateStaticParams() {
  const { products } = await productRepository.getProducts({
    page: 1,
    limit: 500,
  });
  return products
    .filter((product) => product.isActive !== false && product.isArchived !== true)
    .map((product) => ({ slug: product.slug }));
}

interface ProductPageProps {
  params: { slug: string };
}

/**
 * Server wrapper (Phase 8F): fetches the product once for SEO (metadata +
 * JSON-LD) and hands the slug to the interactive client view, which owns
 * reviews/related products and live updates.
 */
export async function generateMetadata({
  params,
}: ProductPageProps): Promise<Metadata> {
  const product = await productRepository.getProductBySlug(params.slug);
  if (!product) return { title: "Product Not Found" };

  const priceLabel = `${siteConfig.currency.symbol}${product.price.toLocaleString(
    "en-IN"
  )}`;

  return {
    title: product.title,
    description: product.description.slice(0, 158),
    alternates: { canonical: absoluteUrl(`/product/${product.slug}`) },
    openGraph: {
      type: "website",
      title: product.title,
      description: product.description.slice(0, 158),
      url: absoluteUrl(`/product/${product.slug}`),
      images: product.images[0]?.url
        ? [{ url: product.images[0].url, alt: product.title }]
        : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: `${product.title} — ${priceLabel}`,
      description: product.description.slice(0, 158),
    },
  };
}

export default async function ProductDetailPage({ params }: ProductPageProps) {
  const product = await productRepository.getProductBySlug(params.slug);
  if (!product) notFound();

  // Aggregate rating comes from non-hidden reviews only (repository filters).
  // Reviews and related products are seeded here too (ISR-cached, so this is
  // build/revalidate-time work): the client view paints the full page from
  // these props instead of a skeleton, and refreshes in the background.
  const [summary, reviews, related] = await Promise.all([
    productRepository.getReviewSummary(product.id),
    productRepository.getReviews(product.id, { sort: "recent", page: 1, limit: 5 }),
    productRepository.getRelatedProducts(product.id, product.categorySlug, 6),
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: buildProductJsonLd({ product, summary }) }}
      />
      <ProductPageView
        slug={params.slug}
        initialProduct={product}
        initialSummary={summary}
        initialReviews={reviews.reviews}
        initialRelated={related}
      />
    </>
  );
}
