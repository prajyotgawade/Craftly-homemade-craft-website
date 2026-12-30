# RLS proof scripts

Run these after applying all four migrations (`20261206000001` →
`20261206000004`) and `supabase/seed.sql`, in the Supabase SQL editor or
`psql` as the project owner.

| Script | Covers |
| --- | --- |
| `rls_checks.sql` | Anonymous reads/writes, payout/profile privacy, hidden reviews |
| `rls_authenticated_checks.sql` | Customer role changes, seller isolation, admin visibility |
| `commerce_rls_checks.sql` | Order/customer isolation, blocked order mutations, seller item/earning scoping, commission leakage, admin views |
| `order_engine_checks.sql` | Order engine behaviour: commission parity with TypeScript, `create_order` totals/snapshots/stock, idempotency, stale price + oversell rejection, per-role status transitions, UTR submission, payout eligibility/hold, refunds, verified-purchase reviews, cart sync clamping, rate limiting |

All scripts:

- run inside `begin; ... rollback;`, so they do not change data;
- simulate Supabase users with `request.jwt.claims` and `set local role`;
- raise a `FAIL: ...` exception if an assertion is violated;
- print `PASS: ... completed` when everything passes (`PASS: commerce RLS
  checks completed` / `PASS: order engine checks completed`).

Safe to re-run.

Manual spot checks (optional):

1. Use the **anon** key in a REST client and try `POST /rest/v1/categories`.
   Expect HTTP 401/403, never a created row.
2. Sign in as a customer in the app, open DevTools, and try to update
   `profiles.role`. Expect a permission error.
3. Sign in as a seller and query `sellers` for another seller ID. Expect no rows.
4. Sign in as a customer and query `reviews` where `is_hidden = true`. Expect no
   rows. Sign in as an admin and repeat; expect the hidden rows.
5. Sign in as a customer and try `PATCH /rest/v1/orders?id=eq.<own-order-id>`
   with the anon key. Expect HTTP 401/403, never an updated row.
6. Sign in as a customer and query
   `/rest/v1/customer_order_items?select=platform_commission`. Expect HTTP 400
   (`column does not exist`).
7. Sign in as a seller and query `seller_order_items`. Every returned row must
   have your own `seller_id`; the same must hold for `seller_earnings`.
