# Craftly — Artisan Handcrafted E-Commerce Web App (PWA)

Craftly is a mobile-first handcrafted-products e-commerce web application for the Indian market, designed with Google-grade frontend craft, 60fps micro-interactions, WCAG AA accessibility, and a scalable multi-seller marketplace architecture.

---

## Tech Stack (Phase 1)

- **Framework**: Next.js 14 (App Router) + React 18
- **Language**: TypeScript (strict mode)
- **Styling**: Tailwind CSS with custom design tokens & CSS variables
- **Motion**: Framer Motion 11 (spring transitions, layout animations, drag gestures)
- **Icons**: Lucide React
- **Typography**: Plus Jakarta Sans (`next/font/google`)
- **PWA**: Web App Manifest, theme color, maskable SVG/PNG icons

---

## Phase 8A — Supabase Auth & Catalog

Phase 8A adds real Google authentication, database-backed roles, and a Supabase
catalog while keeping the mock demo available:

```bash
# Default demo experience (no account required)
NEXT_PUBLIC_DATA_MODE=mock

# Supabase auth, catalog and full commerce (orders, cart, wishlist, admin)
NEXT_PUBLIC_DATA_MODE=supabase
```

The database schema, RLS policies, demo seed, table-by-table scope, and a
step-by-step beginner setup guide live in
[`docs/SUPABASE_SETUP.md`](docs/SUPABASE_SETUP.md).

- Migrations: `supabase/migrations/`
- Demo seed: `supabase/seed.sql`
- SQL proof scripts: `supabase/tests/`
- Env template: `.env.example` (copy to `.env.local`, never commit it)

Money remains integer whole rupees everywhere.

---

## Phase 8B — Supabase Commerce (Orders, Cart, Admin)

Phase 8B moves the rest of the shop onto Supabase: addresses, cart, wishlist,
orders, notifications, seller/admin dashboards and review eligibility. The UI
does not change — only the repository implementations swap when
`NEXT_PUBLIC_DATA_MODE=supabase`.

**What the database now owns**

- A server-side order engine written in SQL: `create_order` re-prices every
  item from the `products` table (client prices are never trusted), checks
  stock, computes totals/commission, decrements stock and writes the order,
  its items and a status-history row in one transaction. Idempotency keys
  make retries safe.
- Status transitions (`update_order_status`), manual-UPI reference submission
  (`submit_payment_reference`), simulated gateway success/failure, refunds,
  payout marking and cart sync are all SQL functions with per-role rules —
  customers, sellers and admins each get their own allowed moves.
- Row Level Security on every new table plus role-scoped views
  (`customer_*`, `seller_*`, `admin_*`), so even a leaked API key cannot read
  another customer's orders or a seller's earnings.
- Rate limiting for `create_order` / `submit_payment_reference` inside the
  database, and structured JSON error logging on the server actions (never
  raw database errors in the UI).

**Apply the SQL in this exact order** (Supabase SQL editor or `psql`, as the
project owner):

1. `supabase/migrations/20261206000001_initial_schema.sql` — profiles, roles,
   catalog tables, triggers, views
2. `supabase/migrations/20261206000002_rls_policies.sql` — RLS and grants for
   the Phase 8A tables
3. `supabase/migrations/20261206000003_commerce_schema.sql` — Phase 8B:
   addresses, cart, wishlist, orders, notifications and the SQL order engine
4. `supabase/migrations/20261206000004_commerce_rls.sql` — Phase 8B: RLS for
   the new tables, role-scoped views, grants
5. `supabase/migrations/20261206000005_imagekit_images.sql` — Phase 8C:
   jsonb product images, category/banner file ids, upload rate-limit guard
6. `supabase/seed.sql` — demo sellers, products, orders, settings (re-runnable)
7. `supabase/tests/*.sql` — optional proof scripts, run one at a time

Then verify the engine without touching the UI: run each script in
`supabase/tests/` (see that folder's README) in a transaction and roll it
back — each ends with a `PASS: ...` line, and `order_engine_checks.sql`
prints `PASS: order engine checks completed`.

See [How to test the full order flow](#how-to-test-the-full-order-flow) below
for the customer/admin/seller walkthrough.

---

## Phase 8C — ImageKit Images (Upload, Store, Deliver)

Phase 8C replaces pasted URLs and data URLs with real image uploads through
[ImageKit](https://imagekit.io): a server-signed upload route, an admin
uploader with progress/reorder/alt, structured image storage (migration 005)
and `next/image` delivery through a custom ImageKit loader. Mock mode
(`NEXT_PUBLIC_DATA_MODE=mock`) keeps working with local data URLs — the demo
needs no ImageKit account.

**What changed**

- **Secure uploads** — `GET /api/imagekit/auth` signs short-lived (10 minute)
  credentials for logged-in **admins and sellers only**. The role and seller
  link are read from the database on the server, never from the client:
  customers get 403, anonymous callers 401, and every request passes a
  per-user SQL rate limit (60 per 10 minutes via `imagekit_auth_guard`).
  The private key never leaves the server — it is read only in
  `src/lib/imagekit/server.ts`, which is marked `server-only`.
- **Upload constraints** — JPG/PNG/WebP only, max 5 MB, max 8 images per
  product (checked in the browser and again at save time), friendly errors.
  Files are resized to 1600 px on the longest side at quality ~0.85 in the
  browser before upload. File names are generated (unique suffix, no user
  path segments), so uploads cannot escape their folder.
- **Folders** — `/craftly/products/{sellerId}/`, `/craftly/categories/`,
  `/craftly/banners/`. Sellers are clamped to their own product folder
  server-side; only admins may target the category/banner folders.
- **Storage (migration 005)** — `products.images` becomes a jsonb array of
  `{url, fileId, alt}` and `categories`/`banners` gain `image_url` +
  `image_file_id`. Existing `text[]` rows are converted in place; the
  `product_catalog` view and the seed keep working.
- **Deletes** — after a successful save the form fires fire-and-forget
  deletes for images that were removed. The server action re-reads the
  file's folder from ImageKit (never trusting the client), re-verifies
  ownership, retries once and logs failures — a failed delete never blocks
  the admin. Cancel keeps the "Discard unsaved changes?" semantics: nothing
  is deleted without a save.
- **Admin UI** — drag-and-drop plus file picker, per-file progress bars,
  instant previews, drag-to-reorder (first image = cover), per-image alt
  text, Retry on failed uploads, and saving is blocked while uploads are in
  flight. Category and banner forms use the same component for their single
  image (preview, replace, remove). The "paste an image URL" fallback is
  gone.
- **Delivery** — one helper (`src/lib/images.ts`) builds every image URL; the
  custom `next/image` loader appends `tr=w-…,q-…,f-auto` for ImageKit
  sources. Each surface has a correct `sizes` (card, gallery, thumbnails,
  lightbox, cart row, category tile, hero), images use a blur placeholder and
  fixed aspect ratios (no layout shift), `priority` is set only for the first
  hero banner and above-the-fold cards, and a failed image falls back to the
  existing branded placeholder.

### ImageKit setup

1. Create a free account at [imagekit.io](https://imagekit.io) and open
   **Dashboard → Developer options → API keys**.
2. Copy three values: the **URL endpoint** (e.g. `https://ik.imagekit.io/craftly`),
   the **public key** and the **private key**.
3. Fill `.env.local` (see `.env.example`):

   ```bash
   NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/<your-id>
   NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY=<public key>
   IMAGEKIT_PRIVATE_KEY=<private key>   # SERVER-ONLY: never NEXT_PUBLIC_, never logged
   ```

4. Apply `supabase/migrations/20261206000005_imagekit_images.sql` (run it
   after `…000004` and **before** `supabase/seed.sql`).
5. `npm run dev` and upload something — files appear in the ImageKit
   **Media Library** under:
   - `/craftly/products/<sellerId>/` — seller/admin product images
   - `/craftly/categories/` — category tile images (admin)
   - `/craftly/banners/` — hero banner artwork (admin)

Mock mode ignores these variables entirely. If the keys are missing in
Supabase mode, the upload field shows a friendly "not set up yet" error
(route responds 503) instead of crashing.

### Manual test script (Phase 8C)

Run with `NEXT_PUBLIC_DATA_MODE=supabase`, `npm run dev`, and the roles from
[One-time setup](#one-time-setup).

1. **Anonymous cannot obtain credentials** — in a private window open
   `/api/imagekit/auth` directly: expect **401** with
   `{"error":"auth_required"}` — no token, expire or signature.
2. **Customer cannot obtain credentials** — sign in with a Google account
   that is neither admin nor seller, then open `/api/imagekit/auth`: expect
   **403**.
3. **Admin upload** — `/admin/products` → New product → drag 2–3 JPG/PNG/WebP
   files onto the image grid: instant previews, per-file progress bars, then
   committed tiles. Try a `.gif` and a >5 MB file → friendly errors and
   nothing uploads. Try saving while a progress bar is visible → Save stays
   disabled with "Uploading N images…".
4. **Reorder & alt** — drag tiles (or use the ← → buttons) so the intended
   cover is first, type an alt text on one tile, save. Open the storefront
   product page: gallery order matches, the cover is first, image URLs go
   through `ik.imagekit.io` with `tr=w-…` in the query string, and the alt
   text is announced to screen readers.
5. **Credentials are folder-scoped** — as a **seller**, upload a product
   image and inspect the `GET /api/imagekit/auth?folder=…` response in
   DevTools: `folder` is always `/craftly/products/<yourSellerId>` even if a
   different folder was requested. Category/banner folders as a seller →
   403.
6. **Rate limit** — call `/api/imagekit/auth` ~60 times inside 10 minutes
   (e.g. a loop in the DevTools console): the response becomes **429** with a
   friendly message and no credentials. The limiter is per signed-in user.
7. **Media library** — open the ImageKit dashboard: every file sits under
   the right folder with a unique generated name (no raw user file names or
   path segments).
8. **Category & banner** — `/admin/categories` and `/admin/banners`: upload
   one image each, check preview/replace/remove, save, then confirm the home
   page category tile and hero banner show the new artwork (first hero
   banner loads eagerly, the others lazily).
9. **Delete on save** — remove an image from a product (or replace a banner
   image) and save: the old file disappears from the Media Library shortly
   after (a failure is logged server-side and retried, never blocks you).
   Removing an image and pressing **Cancel** keeps the old file — deletions
   happen only after a successful save.
10. **No private key in the browser** — after `npm run build`, search the
    build output for the key value:
    `findstr /s /m "<your-private-key>" .next\*` (PowerShell) → **0 matches**;
    `.next\static\**\*.js` must not contain `IMAGEKIT_PRIVATE_KEY` either.
11. **Mock mode still works** — set `NEXT_PUBLIC_DATA_MODE=mock`, restart:
    uploads still succeed as local data URLs and the storefront renders
    normally.
12. **No layout shift** — load a product page on a throttled connection:
    blur placeholders hold the exact image boxes and nothing jumps when the
    real images arrive; the first hero banner appears without waiting for the
    rest.

> Automated coverage: `src/lib/__tests__/phase8c.test.mjs` — file validation
> (type/size/count), URL builder + next/image loader, upload-auth rules
> (401/403/200/429, folder clamping, TTL), delete permissions
> (seller-vs-seller) and file-name safety.

---

## Phase 8D — Real Payments (Razorpay + Cashfree)

Real, server-verified payments behind the existing `PaymentService`
interface. **Payment status is decided only on the server**, after a
signature check or a server-to-server gateway fetch, and is applied by one
SQL function (`apply_gateway_payment`, migration 006) that is idempotent per
event, amount-checked, and never downgrades a paid order.

What is included:

- `POST /api/webhooks/razorpay` and `POST /api/webhooks/cashfree` — raw-body
  signature verification, **401** on a bad signature, **400** on malformed
  JSON, idempotent through the `payment_events` table, answered quickly, only
  event ids logged.
- Checkout creates the gateway order from the order row (`total_payable`
  rupees → paise in SQL), opens the **official** SDK, and only succeeds after
  the server confirms ("Confirming your payment…" polls for up to ~60s, then
  a calm fallback — never a guessed success).
- `POST /api/cron/expire-orders` — secret-protected expiry of
  `pending_payment` orders older than 30 minutes (stock restored through the
  same SQL rules as a normal cancel), which checks the gateway first so a
  paid order is never cancelled.
- Admin order detail: provider / payment id / method / status, **Re-check
  payment status** (reconciliation) and **Refund via gateway** (full, idempotent).
- Manual UPI, mock mode and the simulation sheet are unchanged; COD stays
  disabled.

### Payments setup

1. **Apply migration 006** after `…000005`:
   `supabase/migrations/20261210000006_gateway_payments.sql`
   (creates `payments`, `payment_events`, the RPCs and the
   `sellers.razorpay_linked_account_id` column).
2. **Service role key** — copy `SUPABASE_SERVICE_ROLE_KEY` into `.env.local`.
   Webhooks and cron have no browser session, so they write with this key;
   customers go through the SECURITY DEFINER RPCs, which re-check ownership
   in SQL either way.
3. **Razorpay** (test mode): Dashboard → Settings → API Keys → generate
   `key_id` / `key_secret`, then Settings → Webhooks → add
   `https://<your-domain>/api/webhooks/razorpay` with the events
   `order.paid`, `payment.authorized`, `payment.captured`, `payment.failed`,
   `refund.processed`. Copy the webhook secret.

   ```bash
   NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_test_xxxxxxxx   # public, safe to expose
   RAZORPAY_KEY_SECRET=xxxxxxxx                     # SERVER-ONLY
   RAZORPAY_WEBHOOK_SECRET=xxxxxxxx                 # SERVER-ONLY
   ```
4. **Cashfree** (sandbox): Dashboard → Credentials → API keys, then
   Developers → Webhooks → add `https://<your-domain>/api/webhooks/cashfree`
   with `PAYMENT_SUCCESS_WEBHOOK`, `PAYMENT_FAILED_WEBHOOK`,
   `PAYMENT_USER_DROPPED_WEBHOOK`, `REFUND_STATUS_WEBHOOK`.

   ```bash
   NEXT_PUBLIC_CASHFREE_ENV=sandbox        # sandbox | production (public)
   CASHFREE_CLIENT_ID=xxxxxxxx              # SERVER-ONLY
   CASHFREE_CLIENT_SECRET=xxxxxxxx          # SERVER-ONLY (also signs webhooks)
   CASHFREE_WEBHOOK_SECRET=xxxxxxxx         # SERVER-ONLY, defaults to the client secret
   ```
5. **Cron secret** for order expiry:

   ```bash
   CRON_SECRET=long-random-string           # SERVER-ONLY
   ```

   ```json
   { "crons": [{ "path": "/api/cron/expire-orders", "schedule": "0,10,20,30,40,50 * * * *" }] }
   ```

   The route also accepts `x-cron-secret: <secret>` for manual runs:
   `curl -X POST -H "x-cron-secret: $CRON_SECRET" http://localhost:3000/api/cron/expire-orders`

A gateway whose keys are missing is simply **not offered in checkout**
(`getPaymentAvailability`), so customers never see a broken option.

### Local webhooks need a tunnel

Gateway webhooks cannot reach `localhost`. Use a tunnel and paste its HTTPS
URL into the dashboard webhook settings, e.g.
[zrok](https://zrok.io/) (`zrok share public 3000`) — many free tunnel
domains are on gateway blocklists, so verify the first delivery in the
dashboard's **Webhook history**. Test-mode webhook deliveries ask for an OTP
(Razorpay: `754081` in test mode).

### Official test instruments

| Gateway | Instrument | Result |
| --- | --- | --- |
| Razorpay | Card `4100 2800 0000 1007`, any future expiry, CVV `123`, OTP `1234` | success |
| Razorpay | UPI `success@razorpay` | success |
| Razorpay | UPI `failure@razorpay` | failure (order stays `pending_payment`, retry allowed) |
| Cashfree | Card `4111 1111 1111 1111`, any future expiry, CVV `123` | success |
| Cashfree | UPI `success@razorpay` / `failure@razorpay` (sandbox UPI IDs) | success / failure |

Never test with a real card on a live key, and never commit test secrets.

### Refunds and payouts

- **Gateway orders** — Admin → Orders → open the order → **Refund via
  gateway** (full amount, deterministic refund id, so retrying cannot refund
  twice). The status becomes `refunded` immediately and the webhook confirms
  it; an already-refunded order reports success without a second call.
- **Manual UPI** — unchanged: the existing "Mark refund processed" flow.
- **Razorpay Route split (optional, off by default)** — set
  `payouts.mode: "razorpay_route"` in `src/config/payments.ts`, add each
  seller's `acc_…` linked account id on **Admin → Sellers**, and complete
  Route KYC. Route transfers are only attempted when the account is linked
  and Route is available; anything else degrades to the manual payout flow.
  There is no Cashfree split. Test it in Razorpay test mode first.

### Go-live checklist

- [ ] Migration 006 applied; `SUPABASE_SERVICE_ROLE_KEY` set server-side only
- [ ] Both gateways switched from test to **live** keys
      (`NEXT_PUBLIC_CASHFREE_ENV=production`, live Razorpay key id/secret)
- [ ] Webhook URLs point at the production domain, are verified in each
      dashboard's webhook history, and use dedicated webhook secrets
- [ ] `CRON_SECRET` set and the expiry cron scheduled
- [ ] Refund webhook events subscribed (`refund.processed` / `REFUND_STATUS_WEBHOOK`)
- [ ] Search the build for leaks: `findstr /s /m "<your-key-secret>" .next\*`
      → **0 matches**; `.next\static\**\*.js` must not contain
      `RAZORPAY_KEY_SECRET`, `CASHFREE_CLIENT_SECRET` or `SUPABASE_SERVICE_ROLE_KEY`
- [ ] End-to-end test in live mode with a real ₹1 payment, then refund it

> Automated coverage: `src/lib/__tests__/phase8d.test.mjs` — signature
> verification (valid/invalid/tampered for both providers), webhook
> idempotency and no-downgrade rules, amount tampering, rupee→paise, plus the
> SQL/route contracts (owner checks, admin-only refunds, raw-body-before-parse,
> cron secret).

---

## Phase 8E — Shipping (Shiprocket)

One-click shipping behind a `ShippingService` interface: check couriers,
create a shipment, print label/manifest, schedule pickup, and follow status
via webhook with a polling fallback. **Manual shipping keeps working** as the
fallback, and when credentials are missing the shipping panel simply hides
itself — nothing else breaks.

### How the pieces fit

- `src/lib/shipping/` — `ShiprocketShippingService` (live),
  `MockShippingService` (demo), `statusMap.ts` (the ONLY status mapper),
  `sync.ts` (the only path that moves a shipment/order), and server-only
  `config.ts` where the credentials live.
- Server actions `src/lib/actions/shippingActions.ts` re-verify the role
  **from the database** on every call: admin → any order, seller → only
  orders containing their own items, customer → always denied.
- Webhook `POST /api/hooks/tracking` — token in the `x-api-key` header,
  compared in constant time, idempotent (every event stored once in
  `shipping_events`), answers 200 fast, unknown events acknowledged.
- Polling fallback `POST /api/shipping/sync` — protected by `CRON_SECRET`,
  checks shipments untouched for 5 minutes (batch of 50) through the exact
  same sync engine, so a missed webhook cannot produce a different result.
- Migration `20261212000007_shipping.sql` — `shipments`, `shipping_events`,
  product weight/dimensions, pickup locations, and the ledger's informational
  **Shipping cost** column.

### Shipping setup

1. Apply `supabase/migrations/20261212000007_shipping.sql` in the Supabase
   SQL editor.
2. Set `SUPABASE_SERVICE_ROLE_KEY` (webhooks, sync and shipment writes need
   it; without it those routes answer 503 instead of failing silently).
3. Shiprocket Dashboard → **Settings → API → Add API user** (an email +
   password just for the API) → set `SHIPROCKET_EMAIL` and
   `SHIPROCKET_PASSWORD`.
4. Shiprocket **Settings → Addresses**: copy the exact pickup location
   nickname → `SHIPROCKET_PICKUP_LOCATION`, and the pickup pincode →
   `SHIPROCKET_PICKUP_PINCODE`.
5. Invent a long random webhook token → `SHIPROCKET_WEBHOOK_TOKEN`.
6. Shiprocket **Settings → API → Webhooks → Add**:
   - **URL:** `https://<your-domain>/api/hooks/tracking`
     (Shiprocket rejects URLs containing `shiprocket`, `kartrocket`, `sr` or
     `kr` — that is why the path is `/api/hooks/tracking`, with no provider
     name in it),
   - **token:** the same value as `SHIPROCKET_WEBHOOK_TOKEN`.
7. Optional: `SHIPROCKET_COURIER_PRIORITY=recommended|cheapest|fastest` for
   auto-picked couriers.
8. There is **no Shiprocket sandbox** — test against the real account.
   Login, serviceability and tracking are free; AWB assignment and pickup
   generation spend wallet balance, so top up a small amount (or book with
   `TEST-` prefixed order ids) and cancel what you do not need.
9. Schedule the polling fallback (Vercel Cron is wired in Phase 8F), or run
   it on demand:

```bash
# Webhook auth — wrong token must be 401, the right one 200:
curl -i -X POST http://localhost:3000/api/hooks/tracking \
  -H "Content-Type: application/json" \
  -H "x-api-key: wrong-token" \
  -d '{"awb":"1234567890","current_status":"IN TRANSIT"}'

curl -i -X POST http://localhost:3000/api/hooks/tracking \
  -H "Content-Type: application/json" \
  -H "x-api-key: $SHIPROCKET_WEBHOOK_TOKEN" \
  -d '{"awb":"1234567890","current_status":"IN TRANSIT"}'

# Polling fallback:
curl -i -X POST http://localhost:3000/api/shipping/sync \
  -H "x-cron-secret: $CRON_SECRET"
```

### Daily use

- **Admin → Orders →** open a `confirmed`/`packed` order → **Shipping** card:
  *Check available couriers* → pick one (or Auto-pick) → *Create shipment* —
  the order becomes `shipped` through the same transition engine as manual
  shipping, the AWB is visible to the customer, and Label / Manifest /
  Schedule pickup / Re-check status / Cancel appear on the card.
- **RTO or a failed delivery** flips the card to *Needs attention* with an
  admin note field. Nothing is ever cancelled or refunded automatically.
- **Sellers** get the same card for their own orders only.
- **Admin → Products → Shipping** section: weight (g) and box size (cm) per
  product — these drive courier rates (defaults: 300 g, 15×12×8 cm).
- **Admin → Sellers → Shipping**: per-seller pickup nickname (falls back to
  the store default). **Admin → Earnings** gains an informational
  **Shipping** column — commission maths is unchanged.
- **Product page / checkout**: the PIN-code checker and checkout estimate
  use the same cached, rate-limited server helper and only ever show
  "Delivery available + estimated days".

> Automated coverage: `src/lib/__tests__/phase8e.test.mjs` — status mapping
> (RTO never reads as delivered, forward-only order paths), webhook token +
> payload parsing, idempotency, permissions matrix, address normalisation,
> token refresh / single 401 retry with mock HTTP, caching and rate limiting,
> plus the SQL/route contracts (server-only config, constant-time webhook,
> provider-free webhook path, migration 007).

---

## Phase 8F — Production Hardening & Launch

Security headers (nonce-based CSP), rate limiting, secret scanning, cron jobs,
health endpoint, structured logging + optional Sentry monitoring, SEO
(metadata, sitemap, robots, JSON-LD), PWA (manifest, service worker, offline
page), legal/trust pages, account deletion and CI are shipped in this phase.

**Everything needed to go live is in [`docs/LAUNCH.md`](docs/LAUNCH.md)** —
env var list, Vercel + Supabase + Google OAuth setup, webhook URLs, migration
order, pre-launch test script, rollback plan and first-week monitoring.

Useful commands:

```bash
npm run check:secrets   # scan build output for leaked secrets (runs in build)
npm run build           # production build + secrets scan
npm test                # unit + contract tests (includes Phase 8F suite)
```

> Production builds fail when `NEXT_PUBLIC_DATA_MODE` is not `supabase`, and
> CI (`.github/workflows/ci.yml`) runs install → lint → type-check → test →
> build on every pull request.

---

## How to test the full order flow

### One-time setup

1. Apply the SQL in this order (Supabase SQL editor, as the project owner):
   `20261206000001` → `20261206000002` → `20261206000003` → `20261206000004` →
   `20261206000005` → `20261206000006` → `20261212000007` → `supabase/seed.sql`.
2. `.env.local`:
   ```bash
   NEXT_PUBLIC_SUPABASE_URL=...
   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
   NEXT_PUBLIC_DATA_MODE=supabase
   ```
   Google sign-in must already work (see `docs/SUPABASE_SETUP.md`).
3. `npm run dev` and open [http://localhost:3000](http://localhost:3000).
4. Make your Google account an admin:
   ```sql
   insert into public.admin_emails (email) values ('you@gmail.com')
   on conflict do nothing;
   ```
   Sign out, then sign in again — `/admin` now opens. (The seed already
   allows `admin@craftly.in`.)
5. Optional seller account: sign in once as `seller@gmail.com`, then run:
   ```sql
   insert into public.sellers (profile_id, display_name, email, is_active)
   select id, 'My Studio', email, true from public.profiles
   where email = 'seller@gmail.com';
   ```
   Sign out and in again — the role becomes `seller`.

> Roles are only refreshed at sign-in. After any `admin_emails` / `sellers`
> change, sign out and sign in again.

### 1. Customer — guest cart, merge, checkout, UTR

1. **Signed out**, open any product (e.g. "Everlasting Crepe Paper Peony
   Bouquet", ₹1299) and add 1–2 items to the bag. Also tap the heart on
   another product (guest wishlist).
2. Sign in with Google. Your guest bag and wishlist are **merged** into your
   account cart/wishlist (quantities are capped to the product's stock).
3. Open the bag → **Checkout** → add/select a shipping address.
4. Choose **Pay by UPI (manual)** → **Place order**.
   - Expected: you land on `/checkout/upi/<orderId>` with a 15-minute timer,
     order number `CR-2026-xxxx`, status **Pending payment**.
   - The engine re-priced everything from the database — the totals match the
     cart because no price changed, and stock for those products drops by the
     ordered quantity immediately.
5. Enter any 12-digit reference (e.g. `432189012345`) and submit.
   - Expected: you land on the order-success page with status **Payment under
     verification**, your bag is now empty, and a notification appears under
     `/notifications` (it updates live — no refresh needed).
6. Visit `/account/orders` → open the order: the timeline shows
   Pending payment → Payment under verification, with the UTR shown as the
   reference. **Cancel** is still available at this stage (cancelling here
   or after confirmation returns the stock).

### 2. Admin — verify the payment

1. Sign in as the admin account → `/admin/orders`.
   - Expected: your new order is listed with status **Verify** (the seed also
     ships `CR-2026-7004` already waiting in this state).
2. Open it → **Verify payment & confirm** → enter the same 12-digit UTR →
   confirm.
   - Expected: status **Confirmed**, payment status **paid**, customer gets a
     notification.
   - Submitting with an empty reference is refused with *"Enter the payment
     reference before confirming."*
3. Try the impossible moves: the buttons for skipping steps (e.g. straight to
   Delivered) simply do not appear, and the database rejects them anyway
   with `INVALID_TRANSITION`.

### 3. Seller — fulfil the order

1. Sign in as the seller account → `/admin/orders`.
   - Expected: **only** orders containing this seller's products are listed;
     other sellers' orders and customer addresses are invisible.
2. Open the order and walk it forward: **Mark as packed** → **Mark as
   shipped** (pick a courier and enter a tracking ID — leaving it blank is
   rejected with *"Select a courier and enter a tracking ID."*) → **Out for
   delivery** → **Mark delivered**.
   - The seller never sees a "verify payment" action; if forced, the server
     answers `FORBIDDEN` (only an admin can confirm payment).
3. The customer's timeline and notifications advance with every step.

### 4. Delivery, review and payout

1. As the customer, reopen the order: each delivered item now offers
   **Write a review**. Reviews are stored as *verified purchases*; a review
   on a product you never bought is refused.
2. As the admin, open `/admin/earnings`:
   - Delivered orders appear with gross sale, 10% commission, net earnings
     and `eligible_on = delivered + 7 days` (the `payout_hold_days` setting).
   - Seed example: `CR-2026-7002` (delivered 12 days ago) is **eligible**;
     `CR-2026-7001` (delivered 6 days ago) is **not** yet.
   - Selecting an ineligible order and marking a payout fails with
     `PAYOUT_NOT_ELIGIBLE`; selecting eligible ones with a payout reference
     (e.g. `423891027364`) creates the payout and flips the items to paid.
3. The seller's own `/admin/earnings` shows only their rows and no customer
   data at all.

### 5. Refund path (optional)

1. As the admin, cancel a **paid/confirmed** order with a reason → status
   **Cancelled**, payment status **refund_pending**, customer notified.
2. Open the order → **Mark refund processed** → enter a note → the payment
   status becomes **refunded**. Stock was already restored at cancel time.

### 6. Safety checks worth trying

- **Stale price**: add a product to the bag, then change its price in
  `/admin/products`, then check out → *"The price of this item changed…"*
  (`PRICE_CHANGED`); the order is not created.
- **Nothing is trusted from the browser**: totals, commission, stock and
  status changes are computed in SQL — editing the request in DevTools does
  not change what is stored.
- **Repeat submit**: double-clicking *Place order* or the UTR submit never
  creates two orders (idempotency key).
- **No dev shortcuts**: the `DevStatusSimulator` panel is hidden in Supabase
  mode (and in production); statuses only move through the real actions
  above.

> Everything above is also proven without the UI by
> `supabase/tests/order_engine_checks.sql` (commission parity with
> TypeScript, oversell, idempotency, per-role transitions, payout hold,
> refunds, review eligibility, cart clamping and rate limiting).

---

## Folder Structure

```
Craftly/
├── public/
│   ├── manifest.json              # PWA manifest (name, colors, standalone)
│   └── icons/                     # PWA maskable SVG and PNG icons
├── src/
│   ├── app/                       # Next.js App Router routes
│   │   ├── layout.tsx             # Root layout with Plus Jakarta Sans & AppShell
│   │   ├── page.tsx               # Home page placeholder
│   │   ├── categories/page.tsx    # Artisan categories list from repository
│   │   ├── wishlist/page.tsx      # Wishlist empty state & browse CTA
│   │   ├── cart/page.tsx          # Cart empty state & shop CTA
│   │   ├── account/page.tsx       # Account shortcuts (Orders, Addresses, Help)
│   │   ├── search/page.tsx        # Search input with popular search chips
│   │   ├── notifications/page.tsx # Notifications with unread indicators
│   │   └── design-system/page.tsx # Interactive Design System showcase
│   ├── components/
│   │   ├── layout/                # Global app shell components
│   │   │   ├── AnnouncementBar.tsx# Dismissible promo strip
│   │   │   ├── TopBar.tsx         # Sticky header with blur and scroll shadow
│   │   │   ├── BottomNav.tsx      # Mobile 5-tab bar with active pill & scroll hide
│   │   │   ├── PageTransition.tsx # Subtle route fade/slide transition
│   │   │   └── AppShell.tsx       # Root wrapper (ToastProvider, topbar, nav)
│   │   └── ui/                    # Reusable, accessible UI components
│   │       ├── Button.tsx         # Primary, secondary, outline, ghost + loading
│   │       ├── IconButton.tsx     # >=44px touch target icon button with badges
│   │       ├── Input.tsx          # Text input with labels and error states
│   │       ├── SearchInput.tsx    # Search input with quick clear
│   │       ├── Badge.tsx          # Status badges with dot indicators
│   │       ├── Chip.tsx           # Interactive selectable & dismissible chips
│   │       ├── Card.tsx           # Default, elevated, flat, interactive
│   │       ├── Skeleton.tsx       # Shimmer loading placeholders
│   │       ├── Toast.tsx          # Lightweight toast provider & hook
│   │       ├── Modal.tsx          # Centered dialog with ESC/backdrop trap
│   │       ├── BottomSheet.tsx    # Mobile drag-to-dismiss sheet
│   │       ├── Rating.tsx         # Star rating (read-only & interactive)
│   │       ├── PriceTag.tsx       # INR formatted price, MRP & discount %
│   │       ├── QuantityStepper.tsx# Minus/Plus stepper with touch bounds
│   │       ├── EmptyState.tsx     # Standard empty & placeholder layout
│   │       ├── Spinner.tsx        # CSS spinner for loading states
│   │       └── Divider.tsx        # Separator with optional label
│   ├── config/
│   │   ├── site.ts                # Brand name, announcement, 10% commission rate
│   │   ├── payments.ts            # Switchable gateways (Razorpay, UPI, COD flag)
│   │   └── features.ts            # Feature toggle flags
│   ├── data/
│   │   └── categories.ts          # Demo categories (editable data model)
│   ├── hooks/
│   │   └── useScrollDirection.ts  # Scroll direction & offset detection
│   ├── lib/
│   │   ├── motion.ts              # Framer Motion curves, springs, variants
│   │   ├── utils.ts               # cn (clsx + twMerge), formatINR, calculateDiscount
│   │   └── repositories/
│   │       └── categoryRepository.ts # Typed repository interface for Supabase swap
│   ├── styles/
│   │   └── globals.css            # CSS variables for design tokens & safe-area
│   └── types/
│       └── index.ts               # Core domain models (Product, Order, Seller, User)
├── tailwind.config.ts             # Tailwind design token mapping
├── tsconfig.json                  # Strict TypeScript configuration
└── package.json
```

---

## How to Run

1. **Install dependencies** (if not already installed):
   ```bash
   npm install
   ```

2. **Start the development server**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

3. **View the Design System & UI Lab**:
   Visit [http://localhost:3000/design-system](http://localhost:3000/design-system) to inspect all color swatches, typography scale, buttons, modals, bottom sheets, ratings, price tags, and toast alerts.

4. **Run Type-check and Lint**:
   ```bash
   npm run type-check
   npm run lint
   ```

5. **Build for Production**:
   ```bash
   npm run build
   ```

---

## How to Change Brand Colors

All colors are controlled by CSS variables in `src/styles/globals.css`. Changing a hex value here automatically updates the entire app and all Tailwind classes:

```css
/* src/styles/globals.css */
:root {
  /* Change the Primary Accent (Terracotta) */
  --primary: #C8553D;
  --primary-hover: #B04630;
  --primary-subtle: #F9EBE7;

  /* Change the Secondary Highlight (Soft Saffron) */
  --secondary: #F2B84B;
  --secondary-hover: #E4A732;
  --secondary-subtle: #FDF5E3;

  /* Change the Background and Surfaces */
  --background: #FBF8F4; /* Warm off-white */
  --surface: #FFFFFF;    /* Clean card surface */
  --surface-soft: #F4EEE7;
}
```

---

## Multi-Seller Marketplace Readiness

All domain types in `src/types/index.ts` are designed from day 1 for multi-seller marketplace expansion:
- **Platform Commission**: Stored per item and order (`commissionRate: 0.10` configurable in `src/config/site.ts`).
- **Financial Breakdown**: Every order stores `itemsTotal`, `platformCommission`, `sellerEarning`, and `payoutStatus` (`unsettled | processing | settled | on_hold`).
- **Repository Pattern**: Components consume typed repository interfaces (e.g., `categoryRepository`), making the future swap to Supabase zero-friction for UI code.

