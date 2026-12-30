/**
 * SEO helpers (Phase 8F): canonical URLs, metadata fragments and JSON-LD
 * builders shared by pages and the sitemap.
 *
 * Pure module (no `server-only`) so tests can import it. All values that
 * come from the catalog are escaped before being embedded in JSON-LD so a
 * title containing `</script>` can never break out of the tag.
 */

import type { Product, ReviewSummary } from "@/types";

/** Absolute URL against NEXT_PUBLIC_SITE_URL (falls back to siteConfig.url). */
export function absoluteUrl(path: string): string {
  const base = (
    process.env.NEXT_PUBLIC_SITE_URL ||
    "https://craftly.in"
  ).replace(/\/+$/, "");
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalized}`;
}

/** Escapes a value for safe embedding inside a <script type="application/ld+json"> tag. */
export function jsonLdEscape(value: string): string {
  return value
    .replace(/&/g, "\\u0026")
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/** Serialises an object to JSON safe for a script tag. */
export function toSafeJsonLd(value: unknown): string {
  return jsonLdEscape(JSON.stringify(value));
}

export interface ProductJsonLdInput {
  product: Product;
  summary: ReviewSummary;
}

/**
 * schema.org Product structured data: price, availability and aggregate
 * rating from non-hidden reviews (the repository already filters hidden
 * reviews out of the summary).
 */
export function buildProductJsonLd({ product, summary }: ProductJsonLdInput): string {
  const availability = product.inStock && product.stock > 0
    ? "https://schema.org/InStock"
    : "https://schema.org/OutOfStock";

  const payload = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: product.description,
    sku: product.slug,
    brand: { "@type": "Brand", name: product.sellerName || "Craftly" },
    image: product.images
      .filter((image) => Boolean(image?.url))
      .slice(0, 4)
      .map((image) => image.url),
    offers: {
      "@type": "Offer",
      url: absoluteUrl(`/product/${product.slug}`),
      priceCurrency: "INR",
      price: String(product.price),
      availability,
      itemCondition: "https://schema.org/NewCondition",
    },
    ...(summary.total > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: summary.average.toFixed(1),
            reviewCount: summary.total,
            bestRating: "5",
            worstRating: "1",
          },
        }
      : {}),
  };

  return toSafeJsonLd(payload);
}
