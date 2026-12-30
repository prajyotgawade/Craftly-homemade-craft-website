/**
 * Generates supabase/seed.sql from the demo catalog in src/data.
 *
 * Run: node --import ./src/lib/__tests__/register-aliases.mjs scripts/generate-seed.mjs
 *
 * IDs are deterministic UUIDs so screenshots, tests and manual RLS checks can
 * reference stable records. Money is written as whole integer rupees.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { initialProducts } from "../src/data/products.ts";
import { initialCategories } from "../src/data/categories.ts";
import { initialBanners } from "../src/data/banners.ts";
import { initialReviews } from "../src/data/reviews.ts";
import { initialSellers } from "../src/data/sellers.ts";
import { DEFAULT_ADMIN_SETTINGS } from "../src/lib/repositories/settingsRepository.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const uuid = (group, index) =>
  `${group}-${group.slice(0, 4)}-4${group.slice(0, 3)}-8${group.slice(
    0,
    3
  )}-${String(index).padStart(12, "0")}`;

const sellerUuid = (index) => uuid("11111111", index);
const categoryUuid = (index) => uuid("22222222", index);
const productUuid = (index) => uuid("33333333", index);
const reviewUuid = (index) => uuid("44444444", index);
const bannerUuid = (index) => uuid("55555555", index);
const reviewerUuid = (index) => uuid("66666666", index);

const sellers = new Map();
initialSellers.forEach((seller, index) => {
  sellers.set(seller.sellerId, {
    uuid: sellerUuid(index + 1),
    row: seller,
  });
});

const categories = new Map();
initialCategories.forEach((category, index) => {
  categories.set(category.id, {
    uuid: categoryUuid(index + 1),
    row: category,
  });
});

const products = new Map();
initialProducts.forEach((product, index) => {
  products.set(product.id, {
    uuid: productUuid(index + 1),
    row: product,
  });
});

const imageSlugs = {
  "art:peony_blush": "peony-blush",
  "art:wildflower_cloche": "wildflower-cloche",
  "art:sunflower_linen": "sunflower-linen",
  "art:terracotta_jhumka": "terracotta-jhumka",
  "art:resin_pendant": "resin-pendant",
  "art:brass_ring": "brass-ring",
  "art:saffron_candle": "saffron-candle",
  "art:marigold_pillar": "marigold-pillar",
  "art:jasmine_diyas": "jasmine-diyas",
  "art:macrame_sunset": "macrame-sunset",
  "art:terracotta_tile": "terracotta-tile",
  "art:pichwai_frame": "pichwai-frame",
  "art:crochet_tote": "crochet-tote",
  "art:crochet_tulip": "crochet-tulip",
  "art:gift_chai_box": "gift-chai-box",
  "art:brass_bookmark": "brass-bookmark",
};

const q = (value) => {
  if (value === null || value === undefined) return "null";
  return `'${String(value).replace(/'/g, "''")}'`;
};
const qi = (value) => (value === null || value === undefined ? "null" : String(value));
const qb = (value) => (value ? "true" : "false");
const textArray = (items) =>
  `array[${(items || []).map((item) => q(item)).join(", ")}]::text[]`;
const json = (value) => `${q(JSON.stringify(value ?? null))}::jsonb`;
const specJson = (specs) => json(specs || []);

const lines = [];
lines.push("-- ===========================================================================");
lines.push("-- Craftly demo seed data");
lines.push("-- ===========================================================================");
lines.push("-- Run after both migrations. Safe to re-run: fixed UUIDs and upserts.");
lines.push("-- Demo admins: admin@craftly.in and founder@craftly.in (replace in production).");
lines.push("-- Seeded seller emails are from src/config/admins.ts for mock parity.");
lines.push("-- All money columns are whole integer INR.");
lines.push("-- ===========================================================================");
lines.push("");
lines.push("begin;");
lines.push("");
lines.push("-- Demo platform admins. Remove or replace these in production.");
lines.push(
  "insert into public.admin_emails (email) values\n  ('admin@craftly.in'),\n  ('founder@craftly.in')\non conflict (email) do nothing;"
);
lines.push("");

lines.push("-- Sellers (profiles are linked automatically on first Google sign-in)");
initialSellers.forEach((seller, index) => {
  const id = sellerUuid(index + 1);
  const payout = {
    payoutUpiId: seller.payoutUpiId ?? null,
    payoutBankDetails: seller.payoutBankDetails ?? null,
  };
  lines.push(
    `insert into public.sellers (id, display_name, email, phone, business_name, city, state, payout_details, is_active) values (${q(
      id
    )}, ${q(seller.displayName)}, ${q(seller.email)}, ${q(seller.phone)}, ${q(
      seller.businessName
    )}, ${q(seller.city)}, ${q(seller.state)}, ${json(payout)}, true)
on conflict (id) do update set
  display_name = excluded.display_name,
  email = excluded.email,
  phone = excluded.phone,
  business_name = excluded.business_name,
  city = excluded.city,
  state = excluded.state,
  payout_details = excluded.payout_details;`
  );
});
lines.push("");

lines.push("-- Categories");
initialCategories.forEach((category, index) => {
  const id = categoryUuid(index + 1);
  lines.push(
    `insert into public.categories (id, name, slug, description, icon_name, color_theme, image_url, sort_order, is_active, is_popular) values (${q(
      id
    )}, ${q(category.name)}, ${q(category.slug)}, ${q(category.description)}, ${q(
      category.iconName
    )}, ${q(category.colorTheme)}, ${q(
      `/images/categories/${category.slug}.svg`
    )}, ${qi(category.displayOrder)}, ${qb(category.isActive)}, ${qb(
      category.isPopular
    )})
on conflict (id) do update set
  name = excluded.name,
  slug = excluded.slug,
  description = excluded.description,
  icon_name = excluded.icon_name,
  color_theme = excluded.color_theme,
  image_url = excluded.image_url,
  sort_order = excluded.sort_order,
  is_active = excluded.is_active,
  is_popular = excluded.is_popular;`
  );
});
lines.push("");

lines.push("-- Products");
initialProducts.forEach((product, index) => {
  const id = productUuid(index + 1);
  const seller = sellers.get(product.sellerId);
  const category = categories.get(product.categoryId);
  if (!seller || !category) throw new Error(`Missing relation for ${product.id}`);
  const status = product.isArchived
    ? "archived"
    : product.isActive === false
      ? "draft"
      : "active";
  const images = (product.images || []).map((image) => {
    const key = typeof image === "string" ? image : image.url;
    const slug = imageSlugs[key];
    if (!slug) throw new Error(`No placeholder mapping for ${key}`);
    return { url: `/images/products/${slug}.svg` };
  });
  lines.push(
    `insert into public.products (id, seller_id, category_id, title, slug, description, highlights, specifications, materials, dimensions, shipping_note, return_note, tags, price_inr, mrp_inr, stock, low_stock_threshold, images, status, is_new, is_bestseller, is_featured, created_at) values (${q(
      id
    )}, ${q(seller.uuid)}, ${q(category.uuid)}, ${q(product.title)}, ${q(
      product.slug
    )}, ${q(product.description)}, ${textArray(product.highlights)}, ${specJson(
      product.specifications
    )}, ${textArray(product.materials)}, ${q(product.dimensions)}, ${q(
      product.shippingNote
    )}, ${q(product.returnNote)}, ${textArray(product.tags)}, ${qi(
      product.price
    )}, ${qi(product.mrp)}, ${qi(product.stock)}, ${qi(
      product.lowStockThreshold ?? 3
    )}, ${json(images)}, ${q(status)}, ${qb(product.isNew)}, ${qb(
      product.isBestseller
    )}, ${qb(product.isFeatured)}, ${q(product.createdAt)})
on conflict (id) do update set
  seller_id = excluded.seller_id,
  category_id = excluded.category_id,
  title = excluded.title,
  slug = excluded.slug,
  description = excluded.description,
  highlights = excluded.highlights,
  specifications = excluded.specifications,
  materials = excluded.materials,
  dimensions = excluded.dimensions,
  shipping_note = excluded.shipping_note,
  return_note = excluded.return_note,
  tags = excluded.tags,
  price_inr = excluded.price_inr,
  mrp_inr = excluded.mrp_inr,
  stock = excluded.stock,
  low_stock_threshold = excluded.low_stock_threshold,
  images = excluded.images,
  status = excluded.status,
  is_new = excluded.is_new,
  is_bestseller = excluded.is_bestseller,
  is_featured = excluded.is_featured;`
  );
});
lines.push("");

lines.push("-- Banners");
initialBanners.forEach((banner, index) => {
  const id = bannerUuid(index + 1);
  lines.push(
    `insert into public.banners (id, image_url, headline, subtext, button_label, link, badge, bg_gradient, pattern_type, sort_order, is_active) values (${q(
      id
    )}, ${q(`/images/banners/banner-${index + 1}.svg`)}, ${q(
      banner.title
    )}, ${q(banner.subtitle)}, ${q(banner.ctaText)}, ${q(banner.ctaLink)}, ${q(
      banner.badge
    )}, ${q(banner.bgGradient)}, ${q(banner.patternType)}, ${qi(
      banner.displayOrder
    )}, true)
on conflict (id) do update set
  image_url = excluded.image_url,
  headline = excluded.headline,
  subtext = excluded.subtext,
  button_label = excluded.button_label,
  link = excluded.link,
  badge = excluded.badge,
  bg_gradient = excluded.bg_gradient,
  pattern_type = excluded.pattern_type,
  sort_order = excluded.sort_order,
  is_active = excluded.is_active;`
  );
});
lines.push("");

lines.push("-- Reviews (seeded demo authors intentionally have no auth account)");
initialReviews.forEach((review, index) => {
  const id = reviewUuid(index + 1);
  const product = products.get(review.productId);
  if (!product) throw new Error(`Missing product for review ${review.id}`);
  const reviewerId = reviewerUuid(index + 1);
  lines.push(
    `insert into public.reviews (id, product_id, user_id, author_name, rating, title, comment, is_verified_purchase, is_hidden, created_at) values (${q(
      id
    )}, ${q(product.uuid)}, ${q(reviewerId)}, ${q(review.userName)}, ${qi(
      review.rating
    )}, ${q(review.title)}, ${q(review.comment)}, ${qb(
      review.verifiedPurchase
    )}, false, ${q(review.createdAt)})
on conflict (id) do update set
  product_id = excluded.product_id,
  author_name = excluded.author_name,
  rating = excluded.rating,
  title = excluded.title,
  comment = excluded.comment,
  is_verified_purchase = excluded.is_verified_purchase,
  is_hidden = excluded.is_hidden;`
  );
});
lines.push("");

lines.push("-- Store settings");
const settings = DEFAULT_ADMIN_SETTINGS;
lines.push(
  `insert into public.store_settings (id, announcement_text, announcement_enabled, announcement_link, free_delivery_threshold, flat_delivery_fee, platform_fee, commission_rate, payout_hold_days, support_email, support_whatsapp) values (1, ${q(
    settings.announcement.text
  )}, ${qb(settings.announcement.enabled)}, ${q(
    settings.announcement.link
  )}, ${qi(settings.freeDeliveryThreshold)}, ${qi(settings.flatDeliveryFee)}, ${qi(
    settings.platformFee
  )}, ${settings.commissionRate}, ${qi(settings.payoutHoldDays)}, ${q(
    settings.supportEmail
  )}, ${q(settings.supportWhatsAppNumber)})
on conflict (id) do update set
  announcement_text = excluded.announcement_text,
  announcement_enabled = excluded.announcement_enabled,
  announcement_link = excluded.announcement_link,
  free_delivery_threshold = excluded.free_delivery_threshold,
  flat_delivery_fee = excluded.flat_delivery_fee,
  platform_fee = excluded.platform_fee,
  commission_rate = excluded.commission_rate,
  payout_hold_days = excluded.payout_hold_days,
  support_email = excluded.support_email,
  support_whatsapp = excluded.support_whatsapp;`
);

lines.push("");
lines.push("commit;");
lines.push("");
lines.push("-- Reference UUIDs");
lines.push("-- sellers:    11111111-1111-4111-8111-000000000001 … 000006");
lines.push("-- categories: 22222222-2222-4222-8222-000000000001 … 000006");
lines.push("-- products:   33333333-3333-4333-8333-000000000001 … 000016");
lines.push("-- banners:    55555555-5555-4555-8555-000000000001 … 000003");
lines.push("-- reviews:    44444444-4444-4444-8444-000000000001 … 000009");
lines.push("");

mkdirSync(path.join(root, "supabase"), { recursive: true });
writeFileSync(path.join(root, "supabase", "seed.sql"), lines.join("\n"), "utf8");
console.log(
  `Wrote supabase/seed.sql (${initialProducts.length} products, ${initialReviews.length} reviews, ${initialCategories.length} categories, ${initialBanners.length} banners).`
);
