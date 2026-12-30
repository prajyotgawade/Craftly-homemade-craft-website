import test from "node:test";
import assert from "node:assert/strict";

import { sanitizeNextPath } from "../auth/redirect.ts";
import {
  isDisplayableImageSource,
  sanitizeImageUrl,
} from "../images.ts";
import {
  SupabaseBannerRepository,
  SupabaseCategoryRepository,
  SupabaseProductRepository,
} from "../supabase/catalogRepositories.ts";
import { SupabaseSettingsRepository } from "../supabase/settingsRepository.ts";
import { toFriendlySupabaseError } from "../supabase/errors.ts";

/**
 * Minimal PostgREST-style chain. Every filter returns the same builder and the
 * builder is thenable, mirroring how supabase-js awaits a query.
 */
function createBuilder(result) {
  const builder = {
    select() {
      return builder;
    },
    eq() {
      return builder;
    },
    neq() {
      return builder;
    },
    gt() {
      return builder;
    },
    gte() {
      return builder;
    },
    lt() {
      return builder;
    },
    lte() {
      return builder;
    },
    ilike() {
      return builder;
    },
    in() {
      return builder;
    },
    or() {
      return builder;
    },
    order() {
      return builder;
    },
    limit() {
      return builder;
    },
    range() {
      return builder;
    },
    textSearch() {
      return builder;
    },
    maybeSingle() {
      return Promise.resolve(result);
    },
    single() {
      return Promise.resolve(result);
    },
    then(resolve, reject) {
      return Promise.resolve(result).then(resolve, reject);
    },
  };
  return builder;
}

function createMockClient(result) {
  return {
    from() {
      return createBuilder(result);
    },
  };
}

const categoryRow = {
  id: "22222222-2222-4222-8222-000000000001",
  name: "Handmade Flowers",
  slug: "handmade-flowers",
  description: "Everlasting botanicals",
  icon_name: "Flower2",
  color_theme: "from-rose-100 to-amber-50",
  image_url: "/images/categories/handmade-flowers.svg",
  sort_order: 1,
  is_active: true,
  is_popular: true,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

const productRow = {
  id: "33333333-3333-4333-8333-000000000001",
  seller_id: "11111111-1111-4111-8111-000000000001",
  seller_name: "Meera Studio",
  category_id: categoryRow.id,
  category_name: categoryRow.name,
  category_slug: categoryRow.slug,
  title: "Crepe Paper Peony",
  slug: "crepe-paper-peony",
  description: "Hand-shaped petals.",
  highlights: ["Handmade"],
  specifications: [{ label: "Material", value: "Crepe paper" }],
  materials: ["Crepe paper"],
  dimensions: "35cm",
  shipping_note: "Ships in 2 days",
  return_note: "7-day replacement",
  tags: ["flowers"],
  price_inr: 1299,
  mrp_inr: 1799,
  stock: 5,
  low_stock_threshold: 3,
  images: ["/images/products/peony-blush.svg"],
  status: "active",
  is_new: true,
  is_bestseller: true,
  is_featured: true,
  created_at: "2026-03-01T10:00:00.000Z",
  updated_at: "2026-03-02T10:00:00.000Z",
  rating_average: 4.5,
  review_count: 8,
  search_vector: "",
};

test("sanitizeNextPath accepts safe relative paths", () => {
  assert.equal(sanitizeNextPath("/orders?tab=active"), "/orders?tab=active");
  assert.equal(sanitizeNextPath("/account"), "/account");
  assert.equal(sanitizeNextPath(null), "/account");
  assert.equal(sanitizeNextPath("/admin", "/"), "/admin");
});

test("sanitizeNextPath blocks open redirects and auth loops", () => {
  assert.equal(sanitizeNextPath("//evil.example"), "/account");
  assert.equal(sanitizeNextPath("https://evil.example"), "/account");
  assert.equal(sanitizeNextPath("\\\\evil.example"), "/account");
  assert.equal(sanitizeNextPath("/auth/callback?code=1"), "/account");
  assert.equal(sanitizeNextPath("/orders\nSet-Cookie: x=y"), "/account");
  assert.equal(sanitizeNextPath("javascript:alert(1)"), "/account");
});

test("sanitizeImageUrl accepts safe pasted image sources", () => {
  assert.equal(
    sanitizeImageUrl("https://cdn.example.com/photo.jpg"),
    "https://cdn.example.com/photo.jpg"
  );
  assert.equal(
    sanitizeImageUrl("/images/products/peony-blush.svg"),
    "/images/products/peony-blush.svg"
  );
  assert.equal(sanitizeImageUrl("  https://example.com/a.png  "), "https://example.com/a.png");
});

test("sanitizeImageUrl rejects unsafe pasted values", () => {
  assert.equal(sanitizeImageUrl("javascript:alert(1)"), null);
  assert.equal(sanitizeImageUrl("//evil.example/a.png"), null);
  assert.equal(sanitizeImageUrl("data:image/png;base64,abc"), null);
  assert.equal(sanitizeImageUrl("images/local.png"), null);
  assert.equal(sanitizeImageUrl("https://"), null);
  assert.equal(sanitizeImageUrl(""), null);
});

test("isDisplayableImageSource distinguishes motif keys from image URLs", () => {
  assert.equal(isDisplayableImageSource("art:peony_blush"), false);
  assert.equal(isDisplayableImageSource("/images/products/peony-blush.svg"), true);
  assert.equal(isDisplayableImageSource("https://cdn.example.com/a.jpg"), true);
  assert.equal(isDisplayableImageSource("data:image/png;base64,abc"), true);
  assert.equal(isDisplayableImageSource(null), false);
});

test("SupabaseCategoryRepository maps public category rows", async () => {
  const repo = new SupabaseCategoryRepository(
    createMockClient({ data: [categoryRow], error: null })
  );
  const categories = await repo.getAll();
  assert.equal(categories.length, 1);
  assert.deepEqual(categories[0], {
    id: categoryRow.id,
    name: "Handmade Flowers",
    slug: "handmade-flowers",
    description: "Everlasting botanicals",
    iconName: "Flower2",
    imageUrl: "/images/categories/handmade-flowers.svg",
    imageFileId: null,
    displayOrder: 1,
    isActive: true,
    isPopular: true,
    colorTheme: "from-rose-100 to-amber-50",
  });
});

test("SupabaseProductRepository maps products and pagination", async () => {
  const repo = new SupabaseProductRepository(
    createMockClient({ data: [productRow], error: null, count: 1 })
  );
  const result = await repo.getProducts({ page: 1, limit: 12 });
  assert.equal(result.total, 1);
  assert.equal(result.hasMore, false);
  assert.equal(result.products[0].price, 1299);
  assert.equal(result.products[0].inStock, true);
  assert.equal(result.products[0].sellerName, "Meera Studio");
  assert.equal(result.products[0].discountPercent, 28);
  assert.equal(result.products[0].specifications?.[0].label, "Material");
});

test("SupabaseProductRepository rejects non-UUID ids before querying", async () => {
  const repo = new SupabaseProductRepository(createMockClient({ data: null }));
  assert.equal(await repo.getProductById("prod_fl_1"), null);
  assert.deepEqual(await repo.getReviews("prod_fl_1"), {
    reviews: [],
    total: 0,
    hasMore: false,
  });
});

test("SupabaseBannerRepository normalises unknown pattern types", async () => {
  const repo = new SupabaseBannerRepository(
    createMockClient({
      data: [
        {
          id: "55555555-5555-4555-8555-000000000001",
          image_url: null,
          headline: "Festive drop",
          subtext: "Handmade gifting",
          button_label: "Shop now",
          link: "/categories",
          badge: "New",
          bg_gradient: "from-rose-500 to-amber-400",
          pattern_type: "unknown",
          sort_order: 1,
          is_active: true,
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-01T00:00:00.000Z",
        },
      ],
      error: null,
    })
  );
  const banners = await repo.getActive();
  assert.equal(banners[0].patternType, "floral");
  assert.equal(banners[0].title, "Festive drop");
});

test("SupabaseSettingsRepository maps the single settings row", async () => {
  const repo = new SupabaseSettingsRepository(
    createMockClient({
      data: {
        id: 1,
        announcement_text: "Free delivery above ₹999",
        announcement_enabled: true,
        announcement_link: "/collections",
        free_delivery_threshold: 999,
        flat_delivery_fee: 60,
        platform_fee: 0,
        commission_rate: 0.1,
        payout_hold_days: 7,
        support_email: "care@craftly.in",
        support_whatsapp: "919876543210",
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
      error: null,
    })
  );
  const settings = await repo.get();
  assert.equal(settings.freeDeliveryThreshold, 999);
  assert.equal(settings.commissionRate, 0.1);
  assert.equal(settings.announcement.text, "Free delivery above ₹999");
});

test("Supabase errors become safe user-facing messages", () => {
  assert.equal(
    toFriendlySupabaseError({ code: "42501" }).message,
    "You do not have permission to do that."
  );
  assert.equal(
    toFriendlySupabaseError({ code: "23505" }).message,
    "That value is already in use. Try a different name or slug."
  );
});
