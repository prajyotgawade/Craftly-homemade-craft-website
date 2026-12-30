# Craftly — Launch Runbook

> **Who this is for:** someone deploying Craftly for the first time, with no
> prior Vercel/Supabase experience. Follow it top to bottom. Every command is
> written to be copied and pasted.
>
> **What you need before you start:** a GitHub account, a Vercel account, a
> Supabase account, a domain name (e.g. `craftly.in`), a Google Cloud project
> (for Google sign-in), and accounts with Razorpay/Cashfree (optional at
> launch) and Shiprocket (optional at launch).

---

## Table of contents

1. [How the app fits together](#1-how-the-app-fits-together)
2. [Environment variables (the complete list)](#2-environment-variables-the-complete-list)
3. [Deploy: GitHub → Vercel](#3-deploy-github--vercel)
4. [Custom domain + DNS](#4-custom-domain--dns)
5. [Supabase: production project, URL config, migrations](#5-supabase-production-project-url-config-migrations)
6. [Google sign-in](#6-google-sign-in)
7. [Payment and shipping webhooks](#7-payment-and-shipping-webhooks)
8. [First admin, sellers, catalog](#8-first-admin-sellers-catalog)
9. [Cron jobs and health checks](#9-cron-jobs-and-health-checks)
10. [Soft launch plan (recommended)](#10-soft-launch-plan-recommended)
11. [Pre-launch test script](#11-pre-launch-test-script)
12. [Go-live checklist](#12-go-live-checklist)
13. [Rollback plan](#13-rollback-plan)
14. [Backups](#14-backups)
15. [First-week monitoring](#15-first-week-monitoring)
16. [Security & SEO features shipped in Phase 8F](#16-security--seo-features-shipped-in-phase-8f)

---

## 1. How the app fits together

- **Vercel** hosts the Next.js app. Every push to `main` becomes a deployment.
- **Supabase** is the database, login session store and file of record for
  orders. Row Level Security (RLS) protects every table.
- **ImageKit** stores and serves product images.
- **Razorpay / Cashfree / Manual UPI** take prepaid payments (switchable in
  `src/config/payments.ts`).
- **Shiprocket** books couriers and tracks parcels (server-side only).
- **Cron jobs** (`vercel.json`) expire unpaid orders, poll shipping status and
  clean old rows every day.

Three environments exist, and they are **not** interchangeable:

| Environment | Vercel name   | Data mode | Gateway keys      | Purpose                    |
| ----------- | ------------- | --------- | ----------------- | -------------------------- |
| Development | your laptop   | `mock`    | none (simulated)  | `npm run dev`              |
| Preview     | `*-preview`   | `supabase`| **test** keys     | PR review before merging   |
| Production  | production    | `supabase`| **live** keys     | real customers             |

> **Hard rule (enforced by the build):** a production build with
> `NEXT_PUBLIC_DATA_MODE=mock` **fails**. Mock mode and the dev simulators
> cannot ship to customers.

---

## 2. Environment variables (the complete list)

Set these in **Vercel → Project → Settings → Environment Variables**. Set each
one for the environments marked below: **[P]** production, **[V]** preview,
 **[D]** development (your `.env.local`).

| Variable | Type | Envs | Where to get the value |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_DATA_MODE` | public | P, V, D | `supabase` for P and V; `mock` for D |
| `NEXT_PUBLIC_SITE_URL` | public | P, V, D | `https://yourdomain.com` (no trailing slash); `http://localhost:3000` for D |
| `NEXT_PUBLIC_SUPABASE_URL` | public | P, V, D | Supabase → Project Settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public | P, V, D | Supabase → Project Settings → API → anon public key |
| `SUPABASE_SERVICE_ROLE_KEY` | **server-only** | P, V, D | Supabase → Project Settings → API → service_role secret |
| `NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT` | public | P, V, D | ImageKit → URL endpoints, e.g. `https://ik.imagekit.io/craftly` |
| `NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY` | public | P, V, D | ImageKit → API keys → **public** key |
| `IMAGEKIT_PRIVATE_KEY` | **server-only** | P, V, D | ImageKit → API keys → **private** key |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | public | P, V | Razorpay → Settings → API Keys → Key ID (test key for V) |
| `RAZORPAY_KEY_SECRET` | **server-only** | P, V | Same page → Key Secret |
| `RAZORPAY_WEBHOOK_SECRET` | **server-only** | P, V | Razorpay → Settings → Webhooks → secret you set (see §7) |
| `NEXT_PUBLIC_CASHFREE_ENV` | public | P, V | `production` for P, `sandbox` for V |
| `CASHFREE_CLIENT_ID` | **server-only** | P, V | Cashfree → Credentials → Client ID |
| `CASHFREE_CLIENT_SECRET` | **server-only** | P, V | Cashfree → Credentials → Client Secret |
| `CASHFREE_WEBHOOK_SECRET` | **server-only** | P, V | Cashfree webhook secret (defaults to Client Secret if unset) |
| `CRON_SECRET` | **server-only** | P, V | Generate: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `SENTRY_DSN` | **server-only** | P, V (optional) | Sentry.io → Project → Settings → Client Keys (DSN). Leave empty = monitoring off |
| `SHIPROCKET_EMAIL` | **server-only** | P, V (optional) | Shiprocket → Settings → API → API user email |
| `SHIPROCKET_PASSWORD` | **server-only** | P, V | Same API user password |
| `SHIPROCKET_WEBHOOK_TOKEN` | **server-only** | P, V | Any long random string; paste into Shiprocket webhook settings too |
| `SHIPROCKET_PICKUP_LOCATION` | **server-only** | P, V (optional) | Pickup nickname saved in Shiprocket (e.g. `Primary`) |
| `SHIPROCKET_PICKUP_PINCODE` | **server-only** | P, V (optional) | 6-digit pickup pincode |
| `SHIPROCKET_COURIER_PRIORITY` | **server-only** | P, V | `recommended` (default), `cheapest` or `fastest` |

Notes:

- Anything **public** is embedded in the browser bundle on purpose — it is not
  a secret. Anything **server-only** must never be prefixed `NEXT_PUBLIC_`.
- `npm run check:secrets` (runs automatically inside `npm run build`) fails
  the build if a server-only name or value appears in the build output.
- Minimum for a working soft launch: everything marked P **except** the
  Razorpay, Cashfree and Shiprocket rows (Manual UPI needs no keys).

---

## 3. Deploy: GitHub → Vercel

1. **Push the code to GitHub** (if not already):
   ```bash
   cd Craftly
   git init
   git add .
   git commit -m "Craftly launch"
   git branch -M main
   git remote add origin https://github.com/<you>/craftly.git
   git push -u origin main
   ```
2. **Import to Vercel:** go to [vercel.com/new](https://vercel.com/new), pick
   the GitHub repo. Vercel detects Next.js automatically.
   - Framework Preset: **Next.js**
   - Build Command: `npm run build` (default)
3. **Add the environment variables** from §2 *before* the first deploy
   (Environment → add each row, tick Production + Preview).
4. Click **Deploy**. Wait for the green ✓.
5. Open the deployment URL (`craftly-xxxx.vercel.app`) and check the homepage
   loads with real styling.

> **Plan requirement:** Vercel Hobby allows **one cron job per day**. The
> schedules in `vercel.json` (every 10 min, every 5 min, daily) require
> **Vercel Pro**. On Hobby, keep only `/api/cron/cleanup` and run the other
> two manually or on a free external scheduler — otherwise Vercel will reject
> or ignore the extra cron entries.

---

## 4. Custom domain + DNS

1. Vercel → Project → **Settings → Domains → Add** → `yourdomain.com` → also
   add `www.yourdomain.com` and let Vercel redirect `www` → apex (or the
   reverse — pick one canonical).
2. At your DNS registrar add:

   | Type  | Name | Value                       |
   | ----- | ---- | --------------------------- |
   | `A`   | `@`  | `76.76.21.21`               |
   | `CNAME` | `www` | `cname.vercel-dns.com`    |

3. Wait for the certificate to issue (usually < 15 min, shown ✓ in Vercel).
4. Set `NEXT_PUBLIC_SITE_URL=https://yourdomain.com` for Production and
   redeploy — this drives canonical URLs, sitemap, OAuth redirects and
   Open Graph images.
5. Verify: `https://yourdomain.com/robots.txt` and
   `https://yourdomain.com/sitemap.xml` must return 200.

---

## 5. Supabase: production project, URL config, migrations

1. Create the project at [supabase.com](https://supabase.com) → **New project**
   (region: **Mumbai / ap-south-1** — closest to Indian customers). Choose a
   strong database password and store it in your password manager.
2. Copy **Project URL** and **anon** / **service_role** keys into Vercel (§2),
   then redeploy.
3. **Run the migrations in order** — Supabase Dashboard → **SQL Editor →
   New query** → paste each file's contents → **Run**. Files live in
   `supabase/migrations/` and must run in filename order:

   ```
   20261206000001_initial_schema.sql
   20261206000002_rls_policies.sql
   20261206000003_commerce_schema.sql
   20261206000004_commerce_rls.sql
   20261206000005_imagekit_images.sql
   20261210000006_gateway_payments.sql
   20261212000007_shipping.sql
   20261212000008_security_ops.sql
   ```

4. **Verify RLS is on for every table** — in SQL Editor run:

   ```sql
   -- Must return ZERO rows.
   select c.relname from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
   ```

   The same check ships as `supabase/checks/rls_check.sql`.
5. **Auth URL configuration** — Supabase → Authentication → URL Configuration:
   - Site URL: `https://yourdomain.com`
   - Additional Redirect URLs: `https://yourdomain.com/auth/callback` and
     `http://localhost:3000/auth/callback`

---

## 6. Google sign-in

1. [console.cloud.google.com](https://console.cloud.google.com) → create a
   project → **APIs & Services → OAuth consent screen** → External → fill app
   name (`Craftly`), support email, `craftly.in` in authorized domains.
2. **Credentials → Create Credentials → OAuth client ID → Web application**:
   - Authorized JavaScript origins: `https://yourdomain.com`,
     `http://localhost:3000`
   - Authorized redirect URIs:
     `https://<PROJECT-REF>.supabase.co/auth/v1/callback`
     (find it in Supabase → Authentication → Providers → Google)
3. In Supabase → Authentication → Providers → **Google**: paste the Client ID
   and Client Secret, toggle **Enable**, save.
4. Test on the deployed site: **Sign in with Google** → redirected back to
   `/account` with your profile visible.

---

## 7. Payment and shipping webhooks

Webhooks are how gateways tell the server a payment succeeded — without them,
orders stay unpaid forever.

### Razorpay

1. Razorpay Dashboard → **Settings → Webhooks → Add New Webhook**:
   - URL: `https://yourdomain.com/api/hooks/razorpay`
   - Secret: a long random string → save it as `RAZORPAY_WEBHOOK_SECRET` in
     Vercel, then redeploy.
   - Active events: `payment.captured`, `payment.failed`, `refund.processed`.
2. Verify: after a test payment, Razorpay → Webhooks → the entry shows **200 OK**.

### Cashfree

1. Cashfree Dashboard → **Webhooks → Add Webhook**:
   - URL: `https://yourdomain.com/api/hooks/cashfree`
   - Secret: save as `CASHFREE_WEBHOOK_SECRET` in Vercel (if left empty the
     app falls back to `CASHFREE_CLIENT_SECRET`), redeploy.
   - Events: `PAYMENT_SUCCESS`, `PAYMENT_FAILED`, `REFUND_SUCCESS`.
2. Verify the delivery log shows HTTP 200.

### Shiprocket (after enabling shipping)

1. Shiprocket → **Settings → Webhooks**:
   - URL: `https://yourdomain.com/api/hooks/tracking`
   - Put the **same** long random string you chose for
     `SHIPROCKET_WEBHOOK_TOKEN` into the webhook header value field.
2. The polling fallback (`/api/shipping/sync`, every 5 min) still runs if a
   webhook is missed — both paths use the same status engine.

---

## 8. First admin, sellers, catalog

1. **Sign in once** with Google on the live site (creates your profile row).
2. Promote yourself to admin — SQL Editor:

   ```sql
   update public.profiles set role = 'admin'
   where email = 'your-google-email@gmail.com';
   ```

   Also add your email to the allow-list (belt and braces):

   ```sql
   insert into public.admin_emails (email) values ('your-google-email@gmail.com')
   on conflict do nothing;
   ```

   Sign out and back in. `https://yourdomain.com/admin` now opens; for everyone
   else it returns 404.
3. **Create sellers:** Admin → Sellers → Add seller (name, email, city,
   payout UPI). The seller signs in with Google using that email and their
   role becomes `seller` automatically.
4. **Upload the real catalog:** Admin → Categories → add categories with
   images; Admin → Products → add products (title, price, MRP, stock,
   category, images). Images upload to ImageKit — confirm they appear on the
   storefront, then check the sitemap picks them up
   (`/sitemap.xml` regenerates on the next deploy or revalidation).
5. **Store identity:** Admin → Settings → announcement text, support email,
   WhatsApp number, commission rate (default 10%).
   Business legal name / address / GSTIN live in
   **`src/content/business.ts`** — edit the file and deploy (used by the
   footer, cookie notice and all six policy pages).
6. **Switch gateways live:** fill the Razorpay/Cashfree **live** keys in
   Vercel (§2) and set `NEXT_PUBLIC_CASHFREE_ENV=production`, redeploy, then
   run a real ₹1 test order (§11).

---

## 9. Cron jobs and health checks

`vercel.json` registers three cron routes. Each rejects requests without the
`CRON_SECRET` header (401), and answers 503 if the secret is unset:

| Schedule (UTC)          | Route                     | What it does |
| ----------------------- | ------------------------- | ------------ |
| `0,10,20,30,40,50 * * * *` | `/api/cron/expire-orders` | Cancels `pending_payment` orders older than 30 min |
| `*/5 * * * *`           | `/api/shipping/sync`      | Polls carrier status for active shipments (webhook fallback) |
| `0 3 * * *`             | `/api/cron/cleanup`       | Deletes rate-limit rows >1 day, `rate_limit_events` >7 days, webhook payloads >90 days |

Check they are registered: Vercel → Project → **Cron Jobs** tab.

Manual test (from your terminal):

```bash
# should return 401 {"error":"unauthorized"} without the secret:
curl -X POST https://yourdomain.com/api/cron/expire-orders

# should return 200 with the secret:
curl -X POST https://yourdomain.com/api/cron/cleanup \
  -H "Authorization: Bearer YOUR_CRON_SECRET"
```

**Health endpoint:** `https://yourdomain.com/api/health` returns
`{"status":"ok","db":"ok",...}` with no secrets. Point your uptime monitor
(UptimeRobot, BetterStack, Vercel Monitoring) at it; it returns **503** when
the database is unreachable.

---

## 10. Soft launch plan (recommended)

1. Deploy with **only Manual UPI enabled** (payments config: Razorpay/Cashfree
   off, Manual UPI on) — zero gateway paperwork, zero chargeback risk.
2. Invite 10–20 friends. Watch §15 for a week.
3. Enable **Razorpay in test mode** on Preview; run the gateway tests in §11.
4. Switch Razorpay to **live keys** on Production, take one real ₹10 order and
   refund it (§11 step 3).
5. Only then enable Cashfree and Shiprocket, one at a time.

---

## 11. Pre-launch test script

Run against the **production URL** unless noted. Tick each row.

**A. Login and profile**
- [ ] Google sign-in works, lands on `/account`, name + avatar shown.
- [ ] `/admin` is **inaccessible** when signed in as a normal customer (404).
- [ ] Sign out works; `/account/orders` redirects to login afterwards.

**B. Full Manual UPI order flow**
- [ ] Add an address (Account → Addresses → Add: name, 10-digit phone, 6-digit
      pincode, city/state auto-filled).
- [ ] Add a product to cart → checkout → choose **Manual UPI** → QR + UPI ID
      shown.
- [ ] Pay (or pretend to) → enter a **12-digit UTR** → submit. A wrong-length
      UTR is rejected with a friendly message.
- [ ] Admin → Orders → **Verify payment** → order becomes *Confirmed*.
- [ ] Admin → ship (with Shiprocket: label + AWB generated; without: manual
      status update) → **Out for delivery** → **Delivered**.
- [ ] Customer sees each status on Account → My Orders and the tracking page.
- [ ] Write a **review** with rating + text → appears on the product page.
- [ ] Admin → Reviews → hide it → it disappears from the product page and the
      product's aggregate rating drops.

**C. Live gateway tests (minimal amount + refund)**
- [ ] Razorpay: place a real ₹10 order → pay with test/low-value method →
      order auto-confirms without admin action.
- [ ] Razorpay → **Refund** from the order page → money returns in 5–7 days;
      order shows *Refunded*.
- [ ] Cashfree: repeat the same ₹10 test + refund.
- [ ] Failed payment: cancel at the gateway → order stays unpaid, cart intact,
      `/payment-failed` shows a friendly message (no raw error text).

**D. Webhook delivery checks**
- [ ] Razorpay Dashboard → Webhooks → latest event shows **200**.
- [ ] Cashfree Dashboard → Webhook logs show **200**.
- [ ] Shiprocket → Webhook log shows **200** (if shipping enabled).
- [ ] Kill-switch test: temporarily remove `CRON_SECRET`, hit
      `/api/cron/expire-orders` → 503; restore it → 401 without header,
      200 with header.

**E. Device tests**
- [ ] **Android:** Chrome on a real phone — install prompt (PWA), add to home
      screen, browse, checkout, back-button behaviour, no horizontal scroll.
- [ ] **iPhone:** Safari on a real iPhone — same flow; verify Share → Add to
      Home Screen works and the offline page appears in airplane mode after
      visiting once.
- [ ] Desktop 1440px: top navigation replaces the bottom tab bar; footer with
      GSTIN visible; policy pages readable.

**F. SEO / performance**
- [ ] Lighthouse (mobile) on `/` and a product page — see §16 for how; scores
      must be ≥ 90 in all four categories.
- [ ] `view-source` on a product page: one `application/ld+json` block with
      price + availability + rating.
- [ ] `/sitemap.xml` lists home, categories and active products;
      `/robots.txt` disallows `/admin`, `/account`, `/checkout`, `/api`,
      `/auth`.
- [ ] Right-click → View Page Source on `/account` → contains
      `noindex`.

**G. Security smoke test**
- [ ] Browser DevTools → Network: response headers include
      `content-security-policy`, `x-frame-options: DENY`,
      `x-content-type-options: nosniff`, `strict-transport-security`.
- [ ] Console: no CSP violations on login, checkout, Razorpay sheet.
- [ ] DevTools → Console: `fetch('/api/cron/cleanup', {method:'POST'})` → 401.
- [ ] `npm run check:secrets` passes locally and in the CI check on your PR.

---

## 12. Go-live checklist

- [ ] All §2 production env vars set; no empty required values.
- [ ] All 8 migrations run on production Supabase; RLS check returns 0 rows.
- [ ] `NEXT_PUBLIC_SITE_URL` = final domain; canonical/sitemap/OG correct.
- [ ] Google OAuth redirect URIs include the production callback.
- [ ] Webhooks configured + returning 200 (§7).
- [ ] First admin email promoted (§8); `/admin` blocked for customers.
- [ ] Real catalog uploaded; images loading from ImageKit.
- [ ] `src/content/business.ts` has the real legal name, address, GSTIN.
- [ ] Six policy pages reviewed (footer → each link) — **draft text marked
      "review with a legal professional" must be legally reviewed**.
- [ ] `npm run build` green locally and on GitHub Actions (PR check).
- [ ] Health endpoint wired to an uptime monitor with alerting.
- [ ] Backups configured (§14).
- [ ] Soft-launch group invited (§10).

---

## 13. Rollback plan

**Roll back to the previous deployment (fastest, ~30 seconds):**

1. Vercel → Project → **Deployments**.
2. Find the last green deployment → **⋯ → Promote to Production**.

**Roll back code on Git (keeps history clean):**

```bash
git log --oneline -5            # find the last good commit
git revert <bad-commit>         # or: git reset --hard <good-commit> (if not pushed)
git push origin main            # triggers a fresh production deploy
```

**Disable a payment provider without redeploying code** (config flag in
`src/config/payments.ts` → `enabled: { razorpay: false, cashfree: false }`):

- Hot fix: set the provider's env vars to empty in Vercel → the app reports
  "payment method unavailable" automatically and checkout hides it.
- Preferred: flip the `enabled` flag, push, wait for the automatic deploy.

**Database rollback:** migrations are forward-only. Restore from a Supabase
backup (§14) if a migration corrupts data, then redeploy the previous build.

**Cron rollback:** edit `vercel.json` back to a single daily cron (Hobby
compatible) and push.

---

## 14. Backups

- **Supabase → Database → Backups:** the free tier keeps daily backups
  retained 7 days; **Pro adds point-in-time recovery** — take it (it is the
  difference between "restore to 3:00 AM" and "restore to yesterday").
- **Weekly logical export** (do this even with PITR — it is your
  portable copy):

  ```bash
  # Install the Supabase CLI once: npm i -g supabase
  supabase db dump --db-url "postgresql://postgres:<PASSWORD>@db.<PROJECT-REF>.supabase.co:5432/postgres" \
    > backup-$(date +%F).sql
  ```
  Store the file somewhere off Supabase (encrypted drive or S3).
- **What cannot be restored from SQL:** product images (ImageKit keeps its
  own version history; consider ImageKit's backup add-on or a monthly export).
- **Test a restore once** before launch: restore to a scratch project and
  confirm products/orders render.

---

## 15. First-week monitoring

Check daily for the first week (10 minutes each morning):

| What | Where | Red flag |
| --- | --- | --- |
| Errors | Vercel → Observability / Sentry (if `SENTRY_DSN` set) | Any spike vs. yesterday; repeated same error |
| Health | `GET /api/health` via uptime monitor | `db: "error"` or 503 |
| Failed webhooks | Razorpay/Cashfree/Shiprocket webhook logs | Any non-200 delivery |
| Stuck orders | Admin → Orders filtered `pending_payment` > 1 h, `payment_verification` > 24 h | Growing count — cron may be disabled (Hobby plan!) |
| Low stock | Admin → Products | Any product at 0 that still gets views |
| Wallet / payouts | Admin → Earnings | Payouts past hold days still `pending` |
| Cron runs | Vercel → Cron Jobs → run history | `failed` or `skipped` outcomes |
| Secrets | GitHub Actions green on every PR | Any `check:secrets` failure = stop and investigate |
| Search console | Google Search Console → Coverage | Sitemap errors; unexpected `noindex` on public pages |

---

## 16. Security & SEO features shipped in Phase 8F

For your own reference while operating the store:

- **CSP** (middleware) allows only: self, inline scripts (Next.js's own
  bootstrap — a nonce was tried first but cannot work on prerendered static
  pages, see `src/lib/security/csp.ts`), Supabase,
  ImageKit, Razorpay checkout (`checkout.razorpay.com`, `*.razorpay.com`),
  Cashfree SDK (`sdk.cashfree.com`, `*.cashfree.com`), Google avatar images
  (`lh3.googleusercontent.com`), the Google sign-in popup frame
  (`accounts.google.com`) and optional Sentry. Inline event handlers are
  still blocked (`script-src-attr 'none'`) and `eval` is banned in
  production. **Shiprocket is deliberately
  absent** — all carrier traffic is server-side. If you add a new third-party
  script, add its origin in `src/lib/security/csp.ts` or it will be blocked.
- **Rate limiting** on order, payment, review, login-adjacent and client-error
  endpoints. Store choice: a `rate_limits` table in Supabase (shared across
  all Vercel instances, survives cold starts) with an in-memory fallback when
  the service key is missing. Implementation:
  `src/lib/security/rateLimit.ts`.
- **`npm run check:secrets`** scans the build for server-only env names,
  secret values and key patterns; wired into `npm run build` and CI.
- **RLS audit:** `supabase/checks/rls_check.sql` — result must be empty.
- **Request IDs:** every response carries `x-request-id`; server logs and
  error reports reference it for correlation. Logs never contain secrets,
  addresses or payment data.
- **Error monitoring:** `src/lib/monitoring/` — Sentry-compatible adapter
  sending scrubbed payloads only; a no-op when `SENTRY_DSN` is empty.
- **Private pages** (`/admin`, `/account`, `/checkout`, …) send
  `x-robots-tag: noindex` from middleware in addition to robots.txt rules.

### Lighthouse scores (measured on this build)

Run locally with Chrome installed:

```bash
npm run build && npm run start
# in another terminal:
npx lighthouse http://localhost:3000 --only-categories=performance,accessibility,best-practices,seo \
  --form-factor=mobile --screenEmulation.mobile \
  --chrome-flags="--headless=new --disable-gpu" \
  --output=json --output-path=lh-home.json
```

Record the four scores for `/` and a product page here after each release:

| Page | Performance | Accessibility | Best Practices | SEO |
| --- | --- | --- | --- | --- |
| Home (mobile) | 94 | 100 | 100 | 100 |
| Product (mobile) | 93 | 100 | 100 | 100 |

Measured headless against a local `next start` build with
`--chrome-flags="--headless=new --disable-gpu"`. Mobile metrics behind those
scores — Home: FCP 1.4 s, LCP 3.1 s (simulated), TBT 0 ms, CLS 0.004,
SI 1.4 s; Product: FCP 1.4 s, LCP 3.2 s, TBT 0 ms, CLS 0.003, SI 1.4 s.
Real (unthrottled) LCP on this machine: Home 370 ms, Product 332 ms.

**Measurement caveats — read before comparing runs:**

- Running the same build on this machine **without** `--disable-gpu` reports
  ~53: the browser's GPU process saturates and Lighthouse's simulated
  main-thread time explodes (TBT 3,000 ms+). That is a quirk of the test
  machine, not the site. Always compare runs made with identical flags.
- The PWA checks were run separately (Lighthouse 12 dropped the PWA
  category): `installable-manifest` 100, `maskable-icon` 100, and the
  service worker registers ~1 s after page load (by design) and pre-caches
  the offline fallback — visible in server logs as `/sw.js` then `/offline`
  one second after `/`.

---

*End of runbook. When in doubt: redeploy the last green build, then debug.*
