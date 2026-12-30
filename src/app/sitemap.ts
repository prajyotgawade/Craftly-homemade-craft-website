import type { MetadataRoute } from "next";
import { categoryRepository } from "@/lib/repositories/categoryRepository";
import { productRepository } from "@/lib/repositories/productRepository";
import { absoluteUrl } from "@/lib/seo";

/**
 * sitemap.xml (Phase 8F): home, category pages and every active, in-stock
 * product. Private surfaces are excluded by robots.txt and middleware
 * noindex headers — they are never listed here.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const lastModified = new Date();

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: absoluteUrl("/"),
      lastModified,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: absoluteUrl("/categories"),
      lastModified,
      changeFrequency: "daily",
      priority: 0.8,
    },
  ];

  const [categories, productsRes] = await Promise.all([
    categoryRepository.getAll(),
    productRepository.getProducts({ page: 1, limit: 500 }),
  ]);

  const categoryEntries: MetadataRoute.Sitemap = categories.map((category) => ({
    url: absoluteUrl(`/category/${category.slug}`),
    lastModified,
    changeFrequency: "weekly" as const,
    priority: 0.7,
  }));

  const productEntries: MetadataRoute.Sitemap = productsRes.products
    .filter((product) => product.isActive !== false && product.isArchived !== true)
    .map((product) => ({
      url: absoluteUrl(`/product/${product.slug}`),
      lastModified: product.updatedAt
        ? new Date(product.updatedAt)
        : lastModified,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    }));

  return [...staticEntries, ...categoryEntries, ...productEntries];
}
