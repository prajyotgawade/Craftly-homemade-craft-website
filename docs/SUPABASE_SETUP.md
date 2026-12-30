# Supabase Setup — Phase 8A & 8B (Beginner Guide)

This guide covers **authentication, roles, the public catalog (Phase 8A)** and
the **full commerce stack — orders, cart, wishlist, addresses, notifications,
admin/seller dashboards (Phase 8B)**. Everything is switched by one variable,
so the localStorage mock demo keeps working when Supabase is off.

## What is live in Phase 8A + 8B

| Area | Mock mode | Supabase mode |
| --- | --- | --- |
| Sign-in | Demo admin/seller picker | Google OAuth only |
| Roles | `src/config/admins.ts` | `profiles.role` in Postgres |
| Categories | localStorage | `categories` table |
| Products | localStorage | `products` + `product_catalog` view |
| Banners | localStorage | `banners` table |
| Reviews | localStorage | `reviews` table + rating view |
| Store settings | localStorage | `store_settings` table |
| Addresses, cart, wishlist | localStorage | `addresses`, `cart_items`, `wishlist_items` tables |
| Orders, payments, refunds | localStorage | `orders` + server-side SQL order engine |
| Notifications | localStorage | `notifications` table + realtime |
| Admin orders/earnings/dashboard | Mock stores | `admin_*` views, `seller_earnings`, `admin_dashboard` |
| Image uploads | Browser data URLs | Pasted image URLs only (Phase 8C) |

The switch is one environment variable:

```env
NEXT_PUBLIC_DATA_MODE=mock      # default, no Supabase account needed
NEXT_PUBLIC_DATA_MODE=supabase  # real auth + catalog
```

Money is stored everywhere as **integer whole Indian rupees** (`price_inr`,
`mrp_inr`, `flat_delivery_fee`, etc.). `commission_rate` is the only ratio
(`0.10` means 10%). There are no floating-point money columns.

---

## 1. Create the Supabase project

1. Go to <https://supabase.com/dashboard> and create a project.
2. Wait for the database to finish provisioning.
3. Open **Project Settings → API** and copy:
   - **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
   - **anon/public key** → `NEXT_PUBLIC_SUPABASE_ANON_KEY`

The **service_role** key is not used by Phases 8A/8B. Never put it in a
`NEXT_PUBLIC_*` variable or import it into client code — all database writes
go through RLS-protected tables, role-scoped views and server actions.

## 2. Apply the database migrations

The SQL is versioned in `supabase/migrations/` and must run in this order:

1. `20261206000001_initial_schema.sql` — tables, enums, triggers, views.
2. `20261206000002_rls_policies.sql` — row-level security and grants.
3. `20261206000003_commerce_schema.sql` — **Phase 8B**: addresses, cart,
   wishlist, orders, notifications, the SQL order engine (`create_order`,
   `update_order_status`, `submit_payment_reference`, `refund_order`,
   `mark_payout`, `sync_cart`, rate limiting) and its triggers.
4. `20261206000004_commerce_rls.sql` — **Phase 8B**: RLS for every new table,
   the `customer_*` / `seller_*` / `admin_*` views, `seller_earnings`,
   review-eligibility guards and the admin dashboard aggregates.
5. `20261206000005_imagekit_images.sql` — **Phase 8C**: converts
   `products.images` to jsonb (`{url, fileId, alt}`), adds
   `image_file_id` to categories/banners, and grants the
   `imagekit_auth_guard` upload rate limit to `authenticated` only.

Use either the Supabase CLI or the SQL editor.

### Option A — Supabase CLI (recommended)

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

Then load the demo data:

```bash
npx supabase db execute --file supabase/seed.sql
```

> `db execute` may not exist in every CLI version. If it is unavailable, paste
> `supabase/seed.sql` into the SQL editor instead.

### Option B — SQL editor

Open **SQL Editor** in the Supabase dashboard and run the files in order:

1. `supabase/migrations/20261206000001_initial_schema.sql`
2. `supabase/migrations/20261206000002_rls_policies.sql`
3. `supabase/migrations/20261206000003_commerce_schema.sql`
4. `supabase/migrations/20261206000004_commerce_rls.sql`
5. `supabase/migrations/20261206000005_imagekit_images.sql`
6. `supabase/seed.sql`

All five migrations are idempotent. The seed uses fixed UUIDs, upserts and a
"skip if the demo orders exist" guard, so it is safe to re-run. It seeds 6
sellers, 6 categories, 16 products, 3 banners, 13 reviews and the single
`store_settings` row (free delivery ₹999, ₹60 flat fee, 10% commission, 7-day
payout hold). Phase 8B adds two demo customer auth users with addresses,
cart/wishlist lines, five demo orders covering `delivered`, `shipped`,
`pending_payment` and `payment_verification` states, their status
history, notifications and one already-paid payout — so the admin, seller and
earnings screens have real data the moment you sign in. All product, category
and banner images point at local placeholders in `public/images/`; regenerate
them with `node scripts/generate-placeholders.mjs`. The homepage banner text
sits above a dark scrim, so both placeholder artwork and admin-pasted banner
URLs stay readable.

## 3. Configure Google sign-in

1. In **Google Cloud Console → APIs & Services → Credentials**, create an
   **OAuth client ID** of type *Web application*.
2. Add this **Authorized redirect URI** (replace the project ref):
   ```
   https://<project-ref>.supabase.co/auth/v1/callback
   ```
3. In Supabase, open **Authentication → Providers → Google**, enable it, and
   paste the Google client ID and client secret.
4. In **Authentication → URL Configuration**, set:
   - **Site URL**: `http://localhost:3000` for local development
   - **Additional Redirect URLs**:
     ```
     http://localhost:3000/auth/callback
     https://your-production-domain.com/auth/callback
     ```
5. If your Google OAuth consent screen is still in **Testing**, add the Google
   account you will sign in with under **OAuth consent screen → Test users**.
   Otherwise Google shows "Access blocked" before returning to the app.
6. Add at least one admin email before signing in. The seed already contains:
   ```sql
   insert into public.admin_emails (email) values
     ('admin@craftly.in'),
     ('founder@craftly.in')
   on conflict (email) do nothing;
   ```
   Replace those with the Google account you will actually use. Seller roles are
   resolved by matching the Google email to the seeded `sellers.email` rows.
   Roles are re-synced on every sign-in, so after changing the allow-list, sign
   out and sign in again.

On the first Google sign-in, a database trigger creates the `profiles` row,
copies the name/avatar, and assigns `admin` or `seller` when the email matches
the allow-list or a seller row. Everyone else becomes a `customer`. The role is
read from Postgres on every session restore — never from browser storage or
user metadata.

## 4. Create `.env.local`

Copy the template and fill it in:

```bash
copy .env.example .env.local      # Windows
# cp .env.example .env.local      # macOS/Linux
```

```env
NEXT_PUBLIC_DATA_MODE=supabase
NEXT_PUBLIC_SITE_URL=http://localhost:3000

NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon public key>

# Optional / not used in Phases 8A/8B. Server-only if ever used.
SUPABASE_SERVICE_ROLE_KEY=
```

`.env.local` is ignored by `.gitignore` (`.env*.local`) and must never be
committed. `.env.example` only contains empty placeholders.

## 5. Run and verify

```bash
npm install
npm run dev
```

Checklist:

- [ ] Home page shows seeded products, categories and banners.
- [ ] `/search` and category filters return Supabase rows.
- [ ] Product pages show seeded reviews and ratings.
- [ ] "Continue with Google" opens Google and returns to `/auth/callback`.
- [ ] After sign-in, `/account` shows the real profile; the header shows the
      Google name/avatar.
- [ ] A customer visiting `/admin` is redirected to `/account?notice=admin-only`.
- [ ] An `admin_emails` account can open `/admin` and edit
      products/categories/banners/reviews/settings.
- [ ] A seller whose email is in `sellers.email` sees only their own products
      and seller account.
- [ ] A signed-in customer's bag, wishlist and addresses survive a reload and
      are stored in Supabase (check `cart_items` / `wishlist_items` /
      `addresses` in the table editor).
- [ ] Placing an order with **Pay by UPI (manual)** creates an `orders` row
      with its `order_items` and a `pending_payment` history entry, and
      reduces product stock.
- [ ] `/admin/orders` lists the order; verifying the payment with a 12-digit
      UTR moves it to `confirmed` and notifies the customer.
- [ ] `/admin/earnings` shows delivered orders with a 7-day payout hold;
      `/notifications` updates live.
- [ ] `NEXT_PUBLIC_DATA_MODE=mock` still restores the original demo experience.

To test a different account, sign out and sign in again with Google.

For the complete customer → admin → seller walkthrough (including refunds,
reviews and payouts), see
[How to test the full order flow](../README.md#how-to-test-the-full-order-flow)
in the README.

## 6. Prove RLS and the order engine are working

Run these scripts in the SQL editor (as the project owner) after migrations and
seed. They wrap everything in a transaction and roll back.

1. `supabase/tests/rls_checks.sql` — anonymous checks:
   - anon can read only active catalog rows, visible reviews and settings;
   - anon cannot insert categories or update products;
   - anon cannot read seller payout rows or profiles;
   - hidden reviews are invisible to the public.
2. `supabase/tests/rls_authenticated_checks.sql` — simulated signed-in checks:
   - a customer cannot change their own role or write the catalog;
   - a seller cannot read/update another seller's draft products, create
     products for another seller, or change bestseller status;
   - a seller cannot read another seller's payout row;
   - hidden reviews stay invisible to customers and sellers;
   - an admin can see hidden reviews, draft products and update settings.
3. `supabase/tests/commerce_rls_checks.sql` — Phase 8B data isolation:
   - a customer can only read their own orders, addresses, cart and wishlist;
   - a seller sees only their own items/earnings and no customer PII;
   - commission and payout columns never leak to customers;
   - blocked order mutations and admin views behave as designed.
4. `supabase/tests/order_engine_checks.sql` — Phase 8B engine behaviour:
   - SQL and TypeScript commission maths agree (parity table);
   - `create_order` re-prices, snapshots, decrements stock and is idempotent;
   - stale prices, oversell and invalid transitions are rejected;
   - per-role status rules, UTR submission, payout hold, refunds,
     verified-purchase reviews, cart clamping and rate limiting.

Each script prints a `PASS: ...` line when every assertion holds
(`PASS: order engine checks completed` for the last one). You can also verify
manually with the anon key and a signed-in session in the browser console, but
the SQL scripts are the repeatable proof.

## 7. How the code is organised

| File | Purpose |
| --- | --- |
| `src/lib/config/dataMode.ts` | Reads `NEXT_PUBLIC_DATA_MODE` |
| `src/lib/supabase/env.ts` | Public env validation and site URL |
| `src/lib/supabase/client.ts` | Cookie-backed browser client (auth + RLS) |
| `src/lib/supabase/publicClient.ts` | Stateless anon client for public catalog reads |
| `src/lib/supabase/server.ts` | Cookie server client + DB role/seller context |
| `src/lib/supabase/middleware.ts` | Session refresh and route gates |
| `src/middleware.ts` | Next.js matcher for the middleware helper |
| `src/lib/auth/supabaseAuthService.ts` | Google OAuth and DB profile mapping |
| `src/app/auth/callback/route.ts` | PKCE code exchange + safe `next` redirect |
| `src/lib/auth/redirect.ts` | Open-redirect protection for `?next=` |
| `src/lib/supabase/catalogRepositories.ts` | Supabase implementations of catalog interfaces |
| `src/lib/supabase/adminCatalogRepository.ts` | Authenticated admin catalog queries |
| `src/lib/actions/catalogActions.ts` | Server actions with a fresh DB role check |
| `src/lib/supabase/settingsRepository.ts` | Public settings read + admin write action |
| `src/lib/supabase/commerceRepositories.ts` | Supabase implementations of address/cart/wishlist/order/payment repositories |
| `src/lib/actions/commerceActions.ts` | Server actions wrapping the SQL order engine (`create_order`, status changes, UTR, refunds, payouts, cart sync) |
| `src/lib/supabase/commerceMappers.ts` | Row → domain mapping plus user-safe error messages |
| `src/lib/supabase/serverLogger.ts` | Structured JSON error logging for server actions (codes and IDs only, never PII) |
| `src/lib/supabase/adminCommerceRepository.ts` | Admin/seller orders, earnings and dashboard queries through role-scoped views |
| `src/lib/orderMath.ts`, `src/lib/cartMerge.ts` | Shared money maths and guest→account merge rules, parity-tested against SQL |
| `src/types/database.ts` | Generated-style database types |

Admin writes go through server actions. Each action re-reads the caller's
profile and seller row on the server before writing, then relies on RLS as the
final gate. Client-side role checks only control what the UI shows.

Order state, prices, stock, commission and payouts are never accepted from the
browser: the server actions call SQL functions that recompute everything and
raise sentinel errors (`OUT_OF_STOCK`, `PRICE_CHANGED`, `INVALID_TRANSITION`,
`RATE_LIMITED`, …). Those codes are mapped to friendly UI messages; the raw
database text is only written to the structured server log.

## 8. Known limitations (after Phase 8B)

- Product/banner images accept **pasted URLs** only (an `https://` URL or a
  root-relative `/images/...` path). Browser file uploads and storage buckets
  are Phase 8C. Banner URLs render behind the hero copy with a contrast scrim;
  product URLs render directly with a motif fallback if the image fails.
- Payments are still simulated: Razorpay/Cashfree open a demo gateway sheet,
  manual UPI relies on the customer entering a 12-digit UTR and an admin
  verifying it. Real gateway webhooks and refunds are Phase 8D. Cash on
  Delivery exists in code but stays hidden behind `cod.enabled = false`
  (prepaid-only policy).
- Shipping integration (labels, rates, tracking webhooks) is Phase 8E; the
  courier/tracking fields are already stored on the order.
- `create_order` deliberately does **not** clear the cart — the client clears
  it (via `sync_cart`) only once the order is confirmed or the UTR is
  submitted, so a failed payment keeps the bag intact.
- `delivered_at` is derived from the latest `delivered` row in
  `order_status_history`; there is no separate column.
- The customer order list paginates client-side (the repository returns the
  customer's orders and the page slices them).
- Order status can only move through the real admin/seller actions; the
  `DevStatusSimulator` dev panel is hidden in Supabase mode and in production.
- The admin "reset settings" action writes the launch defaults to Supabase.
- ISR/caching is intentionally light in development; admin actions call
  `revalidatePath("/", "layout")` so storefront reads refresh after saves.

## 9. Troubleshooting

**The Google button signs in as "Aditi Sharma"** — the app is still in mock
mode. There is no `.env.local` (or `NEXT_PUBLIC_DATA_MODE` is not `supabase`),
so the button runs the local demo sign-in. Create `.env.local` from
`.env.example`, set `NEXT_PUBLIC_DATA_MODE=supabase`, add the project URL and
anon key, then restart `npm run dev`. The login page shows a "Demo mode is
active" notice while this is the case. Values placed in `.env.example` are
**not loaded** by Next.js; only `.env.local` (or real environment variables)
count.

**`/admin` and `/account` load without redirecting** — when the app uses the
`src/` directory, the Next.js matcher must be `src/middleware.ts`, not a
root-level `middleware.ts`. Verify the dev log compiles `/src/middleware` and
that protected routes return `307` to `/login` while signed out.

**"Supabase is not configured"** — `.env.local` is missing the URL or anon key,
or `NEXT_PUBLIC_DATA_MODE=supabase` was set before restarting `npm run dev`.
Next.js inlines `NEXT_PUBLIC_*` values at build time, so restart after changes.

**Google returns `redirect_uri_mismatch`** — the Google Cloud redirect URI must
be exactly `https://<project-ref>.supabase.co/auth/v1/callback`, and the app's
`/auth/callback` URL must be in Supabase's redirect allow-list.

**Signed in but `/admin` redirects to account** — the signed-in email is not in
`admin_emails` and does not match a `sellers.email` row. Insert it, then sign out
and sign in again so the auth trigger refreshes the profile role.

**Catalog is empty in Supabase mode** — run `supabase/seed.sql`, then check
`select count(*) from public.product_catalog;`. Public reads only see
`status = 'active'` rows.

**RLS script fails at login/role change** — run it as the database owner (SQL
editor), not through the anon API. The scripts use `set local role` and
`request.jwt.claims` to simulate users.
