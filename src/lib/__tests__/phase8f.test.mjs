import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildCspHeader } from "../security/csp.ts";
import {
  timingSafeStringEqual,
  extractCronSecret,
  isAuthorizedCron,
} from "../security/secrets.ts";
import { MemoryRateLimitStore } from "../security/rateLimitStore.ts";
import { scrubText, scrubEventData } from "../monitoring/scrub.ts";
import { absoluteUrl, jsonLdEscape, buildProductJsonLd } from "../seo.ts";
import { cn } from "../utils.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

function readProjectFile(relative) {
  return readFileSync(path.join(ROOT, relative), "utf8");
}

// ---------------------------------------------------------------------------
// CSP (Part 1)
// ---------------------------------------------------------------------------

test("production CSP allows only self + payment SDKs and every documented allowance", () => {
  const csp = buildCspHeader({ nodeEnv: "production" });

  // Uniform host allowlist (see csp.ts header): no nonce — prerendered HTML
  // cannot carry one, and a nonce policy blocked every script on static pages.
  assert.match(csp, /script-src 'self' 'unsafe-inline'/);
  assert.doesNotMatch(csp, /nonce/i);
  assert.doesNotMatch(csp, /strict-dynamic/);
  // Inline event handlers stay blocked (React attaches listeners from JS).
  assert.match(csp, /script-src-attr 'none'/);
  assert.match(csp, /https:\/\/checkout\.razorpay\.com/);
  assert.match(csp, /https:\/\/sdk\.cashfree\.com/);
  assert.match(csp, /https:\/\/\*\.supabase\.co/);
  assert.match(csp, /https:\/\/ik\.imagekit\.io/);
  assert.match(csp, /https:\/\/lh3\.googleusercontent\.com/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /upgrade-insecure-requests/);
  // Shiprocket must never be reachable from the browser.
  assert.doesNotMatch(csp, /shiprocket/i);
  // No eval in production.
  assert.doesNotMatch(csp, /'unsafe-eval'/);
  // Every source list must quote `self` — an unquoted `self` is parsed as a
  // hostname and silently blocks same-origin RSC/fetch traffic (Lighthouse).
  assert.doesNotMatch(csp, /(^|[\s;])self([\s;]|$)/);
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /connect-src 'self'/);
  assert.match(csp, /img-src 'self'/);
  assert.match(csp, /frame-src 'self'/);
});

test("development CSP keeps HMR websocket and eval working", () => {
  const csp = buildCspHeader({ nodeEnv: "development" });
  assert.match(csp, /'unsafe-eval'/);
  assert.match(csp, /ws:\/\/localhost:3000/);
  assert.doesNotMatch(csp, /upgrade-insecure-requests/);
  assert.doesNotMatch(csp, /script-src-attr/); // relaxed in dev
});

test("localhost CSP omits upgrade-insecure-requests (breaks local redirects)", () => {
  // Chrome applies `upgrade-insecure-requests` when following redirects, so
  // on localhost an RSC prefetch 307 to /login was rewritten to
  // https://localhost:3000/... → ERR_SSL_PROTOCOL_ERROR console errors.
  const local = buildCspHeader({ nodeEnv: "production", isLocalhost: true });
  assert.doesNotMatch(local, /upgrade-insecure-requests/);
  // Everything else stays identical to the real-host policy.
  const real = buildCspHeader({ nodeEnv: "production", isLocalhost: false });
  assert.match(real, /upgrade-insecure-requests/);
  const dirs = (s) => s.split("; ").filter(Boolean).sort();
  assert.deepEqual(
    dirs(local),
    dirs(real).filter((d) => d !== "upgrade-insecure-requests")
  );
});

// ---------------------------------------------------------------------------
// Timing-safe secrets (Part 1 + Part 2)
// ---------------------------------------------------------------------------

test("timingSafeStringEqual matches only exact non-empty secrets", () => {
  assert.equal(timingSafeStringEqual("s3cret", "s3cret"), true);
  assert.equal(timingSafeStringEqual("s3cret", "s3creu"), false);
  assert.equal(timingSafeStringEqual("", ""), false);
  assert.equal(timingSafeStringEqual(null, "s3cret"), false);
  assert.equal(timingSafeStringEqual("s3cret", null), false);
});

test("cron auth reads both header shapes and fails closed", () => {
  const secret = "cron-secret-value";

  const bearer = new Headers({ authorization: `Bearer ${secret}` });
  const header = new Headers({ "x-cron-secret": secret });
  const wrong = new Headers({ "x-cron-secret": "nope" });
  const empty = new Headers();

  assert.equal(extractCronSecret(bearer), secret);
  assert.equal(extractCronSecret(header), secret);
  assert.equal(extractCronSecret(empty), null);

  assert.equal(isAuthorizedCron(bearer, secret), true);
  assert.equal(isAuthorizedCron(header, secret), true);
  assert.equal(isAuthorizedCron(wrong, secret), false);
  assert.equal(isAuthorizedCron(header, null), false); // unset secret → 503
});

// ---------------------------------------------------------------------------
// Rate limiter (Part 1)
// ---------------------------------------------------------------------------

test("MemoryRateLimitStore allows up to the limit then blocks with retryAfter", async () => {
  const store = new MemoryRateLimitStore();

  for (let i = 0; i < 3; i += 1) {
    const decision = await store.hit("order_create:user-1", 3, 60);
    assert.equal(decision.allowed, true, `hit ${i} should be allowed`);
  }

  const blocked = await store.hit("order_create:user-1", 3, 60);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec > 0);
  assert.ok(blocked.retryAfterSec <= 60);

  // Independent key is unaffected.
  const other = await store.hit("order_create:user-2", 3, 60);
  assert.equal(other.allowed, true);
});

test("MemoryRateLimitStore prunes expired attempts (sliding window)", async () => {
  const store = new MemoryRateLimitStore();
  // 1-second window: fill it, wait it out, expect allowance again.
  await store.hit("k", 1, 1);
  assert.equal((await store.hit("k", 1, 1)).allowed, false);
  await new Promise((resolve) => setTimeout(resolve, 1100));
  assert.equal((await store.hit("k", 1, 1)).allowed, true);
});

// ---------------------------------------------------------------------------
// Monitoring scrubbing (Part 2)
// ---------------------------------------------------------------------------

test("scrubText redacts e-mails and long digit runs", () => {
  const text = "contact rahul@example.com or 9876543210 about order";
  const scrubbed = scrubText(text);
  assert.doesNotMatch(scrubbed, /rahul@example\.com/);
  assert.doesNotMatch(scrubbed, /9876543210/);
  assert.match(scrubbed, /about order/);
});

test("scrubEventData deep-redacts PII and secret keys without mutating input", () => {
  const input = {
    area: "checkout",
    email: "a@b.com",
    nested: {
      phone: "9876543210",
      address: "12 Maker Lane",
      safe: "value",
      cardNumber: "4111111111111111",
      utr: "432189012345",
    },
    list: [{ token: "abc" }],
  };
  const snapshot = JSON.stringify(input);
  const output = scrubEventData(input);

  assert.equal(output.email, "[redacted]");
  assert.equal(output.nested.phone, "[redacted]");
  assert.equal(output.nested.address, "[redacted]");
  assert.equal(output.nested.cardNumber, "[redacted]");
  assert.equal(output.nested.utr, "[redacted]");
  assert.equal(output.nested.safe, "value");
  assert.equal(output.list[0].token, "[redacted]");
  assert.equal(JSON.stringify(input), snapshot, "input must not be mutated");
});

// ---------------------------------------------------------------------------
// SEO helpers (Part 3)
// ---------------------------------------------------------------------------

test("absoluteUrl builds canonical URLs from the site origin", () => {
  assert.equal(absoluteUrl("/product/mug"), "https://craftly.in/product/mug");
  assert.equal(absoluteUrl("product/mug"), "https://craftly.in/product/mug");
});

test("jsonLdEscape neutralises script-tag breakout", () => {
  const evil = '</script><script>alert(1)</script>';
  const escaped = jsonLdEscape(evil);
  assert.doesNotMatch(escaped, /<\/script>/i);
  assert.match(escaped, /\\u003c/);
});

test("buildProductJsonLd includes price, availability and non-hidden review rating", () => {
  const product = {
    id: "p1",
    sellerId: "s1",
    sellerName: "Meena Pottery",
    title: "Terracotta Vase",
    slug: "terracotta-vase",
    description: "Hand thrown vase",
    category: "Pottery",
    categoryId: "c1",
    categorySlug: "pottery",
    price: 1200,
    mrp: 1500,
    images: [{ url: "https://ik.imagekit.io/x/vase.jpg" }],
    stock: 4,
    inStock: true,
    tags: [],
    rating: 4.5,
    reviewCount: 10,
    createdAt: "2026-01-01T00:00:00.000Z",
  };
  const summary = { average: 4.5, total: 10, distribution: { 1: 0, 2: 0, 3: 0, 4: 2, 5: 8 } };

  const json = buildProductJsonLd({ product, summary });
  const parsed = JSON.parse(json);

  assert.equal(parsed["@type"], "Product");
  assert.equal(parsed.offers.price, "1200");
  assert.equal(parsed.offers.priceCurrency, "INR");
  assert.match(parsed.offers.availability, /InStock$/);
  assert.equal(parsed.aggregateRating.ratingValue, "4.5");
  assert.equal(parsed.aggregateRating.reviewCount, 10);
  assert.match(json, /https:\/\/craftly\.in\/product\/terracotta-vase/);
});

test("buildProductJsonLd omits rating when there are no visible reviews and marks out of stock", () => {
  const product = {
    id: "p2",
    sellerId: "s1",
    sellerName: "Seller",
    title: "Vase",
    slug: "vase",
    description: "d",
    category: "c",
    categoryId: "c1",
    categorySlug: "c",
    price: 100,
    mrp: 100,
    images: [],
    stock: 0,
    inStock: false,
    tags: [],
    rating: 0,
    reviewCount: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
  };
  const summary = { average: 0, total: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };

  const parsed = JSON.parse(buildProductJsonLd({ product, summary }));
  assert.equal(parsed.aggregateRating, undefined);
  assert.match(parsed.offers.availability, /OutOfStock$/);
});

// ---------------------------------------------------------------------------
// File contracts: config, middleware, crons, SEO routes, PWA, legal (Parts 1–5)
// ---------------------------------------------------------------------------

test("next.config sets the static security headers and fails mock production builds", () => {
  const config = readProjectFile("next.config.mjs");

  assert.match(config, /X-Content-Type-Options/);
  assert.match(config, /X-Frame-Options/);
  assert.match(config, /Referrer-Policy/);
  assert.match(config, /Permissions-Policy/);
  // HSTS is host-gated in middleware: static headers would also be sent to
  // plain-HTTP localhost, where browsers honor them and break local dev.
  assert.doesNotMatch(config, /Strict-Transport-Security/);
  assert.match(config, /NEXT_PUBLIC_DATA_MODE !== "supabase"/);
  assert.match(config, /async headers\(\)/);
});

test("middleware issues CSP, request id and noindex for private paths", () => {
  const middleware = readProjectFile("src/middleware.ts");

  assert.match(middleware, /buildCspHeader/);
  assert.match(middleware, /content-security-policy/);
  assert.doesNotMatch(middleware, /x-nonce/); // no nonce: see csp.ts header
  assert.match(middleware, /x-request-id/);
  assert.match(middleware, /x-robots-tag/);
  assert.match(middleware, /noindex/);
  assert.ok(middleware.includes('"/admin"'), "middleware must gate /admin");
  // HSTS: issued only outside localhost (see middleware comment).
  assert.match(middleware, /strict-transport-security/);
  assert.match(middleware, /isLocalHost/);
  assert.match(middleware, /localhost/);
});

test("session middleware forwards injected request headers to the render pass", () => {
  const session = readProjectFile("src/lib/supabase/middleware.ts");
  assert.match(session, /requestHeaders/);
  assert.match(session, /forwardedHeaders/);
});

test("vercel.json registers the three cron routes", () => {
  const vercel = JSON.parse(readProjectFile("vercel.json"));
  const paths = vercel.crons.map((cron) => cron.path);

  assert.deepEqual(paths.sort(), [
    "/api/cron/cleanup",
    "/api/cron/expire-orders",
    "/api/shipping/sync",
  ]);
  for (const cron of vercel.crons) {
    assert.match(cron.schedule, /\S/, `schedule missing for ${cron.path}`);
  }
});

test("every cron route rejects requests without the shared secret", () => {
  const files = [
    "src/app/api/cron/expire-orders/route.ts",
    "src/app/api/cron/cleanup/route.ts",
    "src/app/api/shipping/sync/route.ts",
  ];
  for (const file of files) {
    const source = readProjectFile(file);
    assert.match(source, /isAuthorizedCron\(/, file);
    assert.match(source, /status: 401/, file);
    assert.match(source, /status: 503/, file);
  }
});

test("health endpoint exposes no secrets and reports a DB check", () => {
  const source = readProjectFile("src/app/api/health/route.ts");
  assert.match(source, /"status": "ok"|status: "ok"/);
  assert.match(source, /db/);
  assert.match(source, /no-store/);
  // No env var reads beyond the service client factory.
  assert.doesNotMatch(source, /process\.env\.(SUPABASE|RAZORPAY|CASHFREE|IMAGEKIT|SHIPROCKET)/);
});

test("cleanup cron deletes only operational exhaust, never orders", () => {
  const source = readProjectFile("src/app/api/cron/cleanup/route.ts");
  assert.match(source, /rate_limits/);
  assert.match(source, /rate_limit_events/);
  assert.match(source, /shipping_events/);
  assert.match(source, /payment_events/);
  assert.doesNotMatch(source, /\.from\("orders"\)\s*\.delete/);
});

test("robots.txt disallows every private surface and advertises the sitemap", () => {
  const source = readProjectFile("src/app/robots.ts");
  for (const forbidden of ["/admin", "/account", "/checkout", "/api", "/auth"]) {
    assert.ok(source.includes(`"${forbidden}"`), `robots must disallow ${forbidden}`);
  }
  assert.match(source, /sitemap/);
});

test("sitemap covers home, categories and products", () => {
  const source = readProjectFile("src/app/sitemap.ts");
  assert.match(source, /absoluteUrl\("\/"\)/);
  assert.match(source, /categoryRepository\.getAll/);
  assert.match(source, /getProducts/);
});

test("product page ships JSON-LD and generateMetadata; home/category revalidate on admin edits", () => {
  const product = readProjectFile("src/app/product/[slug]/page.tsx");
  assert.match(product, /generateMetadata/);
  assert.match(product, /application\/ld\+json/);
  assert.match(product, /buildProductJsonLd/);
  assert.match(product, /export const revalidate/);
  // generateStaticParams is what makes Next prerender/ISR the route — without
  // it every product request is server-rendered (slow TTFB, Lighthouse).
  assert.match(product, /export async function generateStaticParams/);

  const home = readProjectFile("src/app/page.tsx");
  assert.match(home, /export const revalidate/);

  const category = readProjectFile("src/app/category/[slug]/page.tsx");
  assert.match(category, /export const revalidate/);
  assert.match(category, /alternates/);

  // Admin edits must bust the public cache.
  const actions = readProjectFile("src/lib/actions/catalogActions.ts");
  assert.match(actions, /revalidatePath/);
});

test("service worker never caches API or authenticated responses", () => {
  const sw = readProjectFile("public/sw.js");

  for (const prefix of ["/api/", "/admin", "/account", "/checkout"]) {
    assert.ok(sw.includes(`"${prefix}"`), `sw must pass through ${prefix}`);
  }
  assert.match(sw, /request\.mode === "navigate"/);
  assert.doesNotMatch(sw, /cache\.put\(request.*\bPOST\b/);
});

test("manifest declares 192/512 + separate maskable icons, scope and theme color", () => {
  const manifest = JSON.parse(readProjectFile("public/manifest.json"));

  assert.equal(manifest.scope, "/");
  assert.equal(manifest.theme_color, "#B24A33");
  assert.equal(manifest.background_color, "#FBF8F4");

  const sizes = manifest.icons.map((icon) => icon.sizes);
  assert.ok(sizes.includes("192x192"));
  assert.ok(sizes.includes("512x512"));

  const purposes = manifest.icons.flatMap((icon) => String(icon.purpose).split(" "));
  assert.ok(purposes.includes("any"));
  assert.ok(purposes.includes("maskable"));
});

test("legal content exists for all six documents with the draft-review comment", () => {
  const files = [
    "src/content/legal/terms.ts",
    "src/content/legal/privacy.ts",
    "src/content/legal/refunds.ts",
    "src/content/legal/shipping.ts",
    "src/content/legal/contact.ts",
    "src/content/legal/about.ts",
  ];
  for (const file of files) {
    const source = readProjectFile(file);
    assert.match(
      source,
      /Draft — review with a legal professional before launch/,
      `${file} must carry the legal-review comment`
    );
    assert.match(source, /export const \w+Document: LegalDocument/, file);
  }

  const index = readProjectFile("src/content/legal/index.ts");
  assert.match(index, /legalLinks/);
  assert.match(index, /aboutDocument/);
});

test("footer and account page surface the policies and GSTIN", () => {
  const footer = readProjectFile("src/components/layout/Footer.tsx");
  assert.match(footer, /GSTIN/);
  assert.match(footer, /legalLinks/);
  assert.match(footer, /businessDetails/);

  const account = readProjectFile("src/app/account/page.tsx");
  assert.match(account, /About &amp; policies/);
  assert.match(account, /legalLinks/);
});

test("cookie notice is dismissible, links the privacy policy and mentions essential storage", () => {
  const notice = readProjectFile("src/components/legal/CookieNotice.tsx");
  assert.match(notice, /localStorage\.setItem/);
  assert.match(notice, /href="\/privacy"|href=\{"/);
  assert.match(notice, /essential storage/i);
});

test("delete-account flow blocks in-progress orders and anonymises orders server-side", () => {
  const action = readProjectFile("src/lib/actions/accountActions.ts");
  assert.match(action, /ORDERS_IN_PROGRESS/);
  assert.match(action, /prepare_account_deletion/);
  assert.match(action, /deleteUser/);
  assert.match(action, /getServerAuthContext/);

  const migration = readProjectFile(
    "supabase/migrations/20261212000008_security_ops.sql"
  );
  assert.match(migration, /create or replace function public\.prepare_account_deletion/);
  assert.match(migration, /orders_scrubbed/);
  assert.match(migration, /on delete set null/);
  assert.match(migration, /rate_limit_hit/);
  assert.match(migration, /revoke execute on function public\.confirm_simulated_gateway_payment/);

  const details = readProjectFile("src/app/account/details/page.tsx");
  assert.match(details, /Delete my account/);
  assert.match(details, /deleteAccountAction/);
});

test("review text is sanitised and review/order/payment endpoints are rate limited", () => {
  const catalog = readProjectFile("src/lib/actions/catalogActions.ts");
  assert.match(catalog, /sanitizeReviewText/);
  assert.match(catalog, /enforceRateLimit/);

  const commerce = readProjectFile("src/lib/actions/commerceActions.ts");
  assert.match(commerce, /scope: "order_create"/);
  assert.match(commerce, /scope: "payment"/);
  assert.match(commerce, /validateUtr/);

  const payments = readProjectFile("src/lib/actions/paymentActions.ts");
  assert.match(payments, /scope: "payment"/);

  const callback = readProjectFile("src/app/auth/callback/route.ts");
  assert.match(callback, /scope: "auth_callback"/);
});

test("server actions validate refund reasons and simulated payments are disabled in supabase mode", () => {
  const commerce = readProjectFile("src/lib/actions/commerceActions.ts");
  assert.match(commerce, /INVALID_REASON/);
  assert.match(commerce, /500 characters/);
  assert.match(commerce, /SIMULATION_DISABLED/);
  assert.match(commerce, /isSupabaseMode\(\)/);
});

test("structured logs carry request ids and never emit raw PII detail", () => {
  const logger = readProjectFile("src/lib/supabase/serverLogger.ts");
  assert.match(logger, /x-request-id/);
  assert.match(logger, /redacted-email/);
  assert.match(logger, /MAX_DETAIL_LENGTH/);
  assert.doesNotMatch(logger, /console\.log/);

  // serverLogger is reachable from client bundles (errors.ts), so it may only
  // import the pure reporter registry — never the server-only adapter.
  assert.match(logger, /monitoring\/registry/);
  assert.doesNotMatch(logger, /from "@\/lib\/monitoring"/);
  const registry = readProjectFile("src/lib/monitoring/registry.ts");
  assert.doesNotMatch(registry, /import "server-only"/);
  assert.doesNotMatch(registry, /process\.env/);

  // Every server entry that logs must activate the adapter.
  const entries = [
    "src/lib/actions/commerceActions.ts",
    "src/app/api/cron/cleanup/route.ts",
    "src/app/api/webhooks/razorpay/route.ts",
    "src/app/api/client-errors/route.ts",
  ];
  for (const file of entries) {
    assert.match(readProjectFile(file), /@\/lib\/monitoring/, file);
  }
});

test("mock document route is demo-only and header-safe", () => {
  const source = readProjectFile("src/app/api/shipping/mock-document/route.ts");
  assert.match(source, /getShippingMode\(\) !== "mock"/);
  assert.match(source, /safeRef/);
  assert.doesNotMatch(source, /filename="\$\{kind\}-\$\{ref\}/);
});

test("no dangerouslySetInnerHTML outside the escaped JSON-LD helper", () => {
  const hits = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(tsx|ts)$/.test(full)) {
        const source = readFileSync(full, "utf8");
        if (source.includes("dangerouslySetInnerHTML")) hits.push(path.relative(ROOT, full));
      }
    }
  };
  walk(path.join(ROOT, "src"));

  // Only the product page (escaped JSON-LD) may embed raw HTML.
  assert.deepEqual(hits, [path.join("src", "app", "product", "[slug]", "page.tsx")]);
});

test("theme tokens meet WCAG AA and display-only ratings are not buttons", () => {
  const css = readProjectFile("src/styles/globals.css");
  // Contrast-safe values verified with Lighthouse mobile audits (Phase 8F).
  assert.match(css, /--primary: #B24A33/); // white-on-primary ≥ 4.5:1
  assert.match(css, /--text-muted: #6E6659/); // muted-on-white ≥ 4.5:1
  assert.match(css, /--success: #1F7A46/); // success-on-subtle ≥ 4.5:1

  const rating = readProjectFile("src/components/ui/Rating.tsx");
  assert.match(rating, /if \(!interactive\)/);
  assert.match(rating, /<span key=\{starNumber\}/);
  // Never a disabled <button> without an accessible name.
  assert.doesNotMatch(rating, /disabled=\{!interactive\}/);
});

test("product cards keep badges and wishlist buttons outside the link", () => {
  const card = readProjectFile("src/components/product/ProductCard.tsx");
  // Nested interactive elements + label/visible-text mismatch both failed
  // the Lighthouse accessibility audit before this restructure.
  const linkSection = card.slice(
    card.indexOf("{/* Clickable Image Container"),
    card.indexOf("{/* Top-left Badges")
  );
  assert.ok(!linkSection.includes("motion.button"), "no button inside the link");
  assert.ok(!linkSection.includes("<Badge"), "no badges inside the link");
});

test("cn keeps custom font-size classes and text colors independent", () => {
  // tailwind-merge used to treat `text-caption` as a color, stripping
  // `text-text-inverse` from primary buttons (dark text on primary — the
  // Lighthouse color-contrast failure on the product page).
  assert.equal(
    cn("text-text-inverse", "text-caption"),
    "text-text-inverse text-caption"
  );
  assert.equal(
    cn("bg-primary text-text-inverse text-caption font-semibold"),
    "bg-primary text-text-inverse text-caption font-semibold"
  );
  // Same bug in reverse: a size class must not strip an explicit color.
  assert.equal(
    cn("text-text-muted text-caption"),
    "text-text-muted text-caption"
  );
  // Genuine conflicts still collapse (later class wins).
  assert.equal(cn("text-sm text-caption"), "text-caption");
  assert.equal(cn("text-text-inverse text-text-primary"), "text-text-primary");
});

test("launch runbook documents every env var, webhooks, rollback and backups", () => {
  const doc = readProjectFile("docs/LAUNCH.md");

  const requiredVars = [
    "NEXT_PUBLIC_DATA_MODE",
    "NEXT_PUBLIC_SITE_URL",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT",
    "NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY",
    "IMAGEKIT_PRIVATE_KEY",
    "NEXT_PUBLIC_RAZORPAY_KEY_ID",
    "RAZORPAY_KEY_SECRET",
    "RAZORPAY_WEBHOOK_SECRET",
    "NEXT_PUBLIC_CASHFREE_ENV",
    "CASHFREE_CLIENT_ID",
    "CASHFREE_CLIENT_SECRET",
    "CASHFREE_WEBHOOK_SECRET",
    "CRON_SECRET",
    "SENTRY_DSN",
    "SHIPROCKET_EMAIL",
    "SHIPROCKET_PASSWORD",
    "SHIPROCKET_WEBHOOK_TOKEN",
  ];
  for (const variable of requiredVars) {
    assert.ok(doc.includes(variable), `LAUNCH.md must document ${variable}`);
  }

  for (const section of [
    "Rollback plan",
    "Backups",
    "First-week monitoring",
    "Go-live checklist",
    "Pre-launch test script",
    "Soft launch",
    "Google sign-in",
    "migrations",
  ]) {
    assert.ok(doc.includes(section), `LAUNCH.md must cover "${section}"`);
  }
});

test("CI workflow runs install, lint, type-check, tests and build", () => {
  const workflow = readProjectFile(".github/workflows/ci.yml");

  assert.match(workflow, /npm ci/);
  assert.match(workflow, /npm run lint/);
  assert.match(workflow, /npm run type-check/);
  assert.match(workflow, /npm test/);
  assert.match(workflow, /npm run build/);
  assert.match(workflow, /pull_request/);
});

test("package.json wires the secrets scan into the build", () => {
  const pkg = JSON.parse(readProjectFile("package.json"));
  assert.equal(pkg.scripts.build, "next build && node scripts/check-secrets.mjs");
  assert.equal(pkg.scripts["check:secrets"], "node scripts/check-secrets.mjs");
});

test("check-secrets scans client bundles for names and the whole build for values", () => {
  const source = readProjectFile("scripts/check-secrets.mjs");

  assert.match(source, /SECRET_ENV_NAMES/);
  assert.match(source, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(source, /RAZORPAY_KEY_SECRET/);
  assert.match(source, /CRON_SECRET/);
  assert.match(source, /sb_secret_/);
  assert.match(source, /process\.exit\(1\)/);
  assert.match(source, /NEXT_PUBLIC_/); // public vars exempt by design
});

test("RLS check script lists tables without row level security", () => {
  const source = readProjectFile("supabase/checks/rls_check.sql");
  assert.match(source, /not c\.relrowsecurity/);
  assert.match(source, /RLS DISABLED/);
});
