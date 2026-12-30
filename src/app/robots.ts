import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/seo";

/**
 * robots.txt (Phase 8F): public crawl, private surfaces disallowed.
 * Private pages are additionally marked `noindex` by src/middleware.ts
 * (x-robots-tag) and by their own page metadata.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/admin",
          "/account",
          "/checkout",
          "/cart",
          "/orders",
          "/wishlist",
          "/notifications",
          "/search",
          "/api",
          "/auth",
          "/order-success",
          "/payment-failed",
          "/design-system",
          "/offline",
        ],
      },
    ],
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
