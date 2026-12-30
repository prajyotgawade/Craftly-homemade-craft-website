-- ===========================================================================
-- Craftly — Migration 008: security operations (Phase 8F)
-- ===========================================================================
-- 1. `rate_limits` — shared fixed-window counters for the server-side rate
--    limiter (src/lib/security/rateLimit.ts), keyed by scope + user/IP.
--    Service-role only: clients never read or write it.
-- 2. Demo gateway functions are locked down: the simulated "mark as paid"
--    bridge from Phase 8B must never be callable from a browser session on a
--    real deployment (server actions guard it too — defence in depth).
-- 3. `prepare_account_deletion()` — the Account > "Delete my account" flow:
--    blocks while orders are in progress, scrubs every personal detail from
--    order rows (kept for accounting), anonymises review authorship, and
--    removes the admin allow-list entry. The auth user is then deleted by the
--    server action, which cascades profile, addresses, cart, wishlist and
--    notifications.
-- 4. `orders.user_id` switches from RESTRICT to SET NULL so order rows can
--    outlive the account they were placed by.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Rate limiting store
-- ---------------------------------------------------------------------------
-- One row per (key, fixed window). `rate_limit_hit` increments atomically and
-- returns the running count, so concurrent serverless instances cannot race
-- past the limit.
create table if not exists public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 1 check (hits > 0),
  primary key (key, window_start)
);

create index if not exists rate_limits_window_start_idx
  on public.rate_limits (window_start);

alter table public.rate_limits enable row level security;

revoke all on public.rate_limits from anon, authenticated;
grant all on public.rate_limits to service_role;

create or replace function public.rate_limit_hit(
  p_key text,
  p_limit integer,
  p_window_sec integer
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_start timestamptz;
  v_hits integer;
begin
  if p_limit < 1 or p_window_sec < 1 then
    raise exception 'INVALID_RATE_LIMIT' using errcode = '22023';
  end if;

  -- Fixed window aligned to the window size (epoch-based, UTC).
  v_start := to_timestamp(
    floor(extract(epoch from now()) / p_window_sec) * p_window_sec
  );

  insert into public.rate_limits (key, window_start, hits)
  values (p_key, v_start, 1)
  on conflict (key, window_start)
  do update set hits = public.rate_limits.hits + 1
  returning hits into v_hits;

  return v_hits;
end;
$$;

revoke execute on function public.rate_limit_hit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer, integer)
  to service_role;

-- ---------------------------------------------------------------------------
-- 2. Demo gateway bridge: browser sessions can no longer call it
-- ---------------------------------------------------------------------------
-- These Phase 8B functions let an order owner mark their own pending order
-- as paid. The storefront never calls them in Supabase mode (real gateways
-- confirm through webhooks/server verification), so the execute grant is
-- removed from authenticated users; only server code using the service role
-- could reach them.
revoke execute on function public.confirm_simulated_gateway_payment(uuid, public.payment_method)
  from public, anon, authenticated;
grant execute on function public.confirm_simulated_gateway_payment(uuid, public.payment_method)
  to service_role;

revoke execute on function public.record_simulated_gateway_failure(uuid, public.payment_method, boolean)
  from public, anon, authenticated;
grant execute on function public.record_simulated_gateway_failure(uuid, public.payment_method, boolean)
  to service_role;

-- ---------------------------------------------------------------------------
-- 3. Account deletion
-- ---------------------------------------------------------------------------
-- Orders in progress (as buyer OR as seller) block deletion. Otherwise every
-- personal detail is scrubbed from the order rows while the financial record
-- (totals, payment reference, commission, payout status) is preserved for
-- accounting. Review content stays but loses its author identity.
create or replace function public.prepare_account_deletion()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_in_progress bigint;
  v_orders bigint;
  v_reviews bigint;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  select count(*)
    into v_in_progress
    from public.orders o
   where o.order_status in (
           'pending_payment', 'payment_verification', 'confirmed',
           'packed', 'shipped', 'out_for_delivery')
     and (
       o.user_id = v_uid
       or exists (
         select 1 from public.sellers s
          where s.profile_id = v_uid and s.id = o.seller_id
       )
     );

  if v_in_progress > 0 then
    raise exception 'ORDERS_IN_PROGRESS'
      using errcode = 'P0001',
            hint = 'Finish or cancel your in-progress orders before deleting the account.';
  end if;

  update public.orders
     set customer_name = 'Deleted Customer',
         customer_email = 'deleted-' || id::text || '@example.invalid',
         customer_phone = '',
         shipping_address = jsonb_build_object(
           'fullName', 'Deleted Customer',
           'phone', '',
           'addressLine1', '',
           'addressLine2', '',
           'landmark', '',
           'city', '',
           'state', '',
           'pincode', '',
           'type', 'home'
         ),
         updated_at = now()
   where user_id = v_uid;
  get diagnostics v_orders = row_count;

  update public.reviews
     set author_name = 'Craftly Customer',
         author_avatar_url = null
   where user_id = v_uid;
  get diagnostics v_reviews = row_count;

  delete from public.admin_emails ae
   where lower(ae.email) = lower(
     coalesce((select p.email from public.profiles p where p.id = v_uid), '')
   );

  return jsonb_build_object(
    'orders_scrubbed', v_orders,
    'reviews_anonymized', v_reviews
  );
end;
$$;

revoke execute on function public.prepare_account_deletion()
  from public, anon;
grant execute on function public.prepare_account_deletion()
  to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Orders may outlive the account that placed them
-- ---------------------------------------------------------------------------
-- `prepare_account_deletion()` nulls user_id first (accounting rows stay);
-- deleting the auth user then cascades the profile while orders survive as
-- anonymised records. Everything personal is already scrubbed at that point.
alter table public.orders
  drop constraint if exists orders_user_id_fkey;

alter table public.orders
  add constraint orders_user_id_fkey
  foreign key (user_id)
  references public.profiles (id)
  on delete set null;

-- ---------------------------------------------------------------------------
-- 5. Retention: the daily cleanup cron deletes stale rows (see
--    src/app/api/cron/cleanup/route.ts and vercel.json).
--      rate_limits      > 1 day    (counters outlive their window)
--      rate_limit_events> 7 days   (legacy DB guard from migration 003)
--      shipping_events  > 90 days  (raw webhook payloads)
--      payment_events   > 90 days  (raw gateway payloads)
-- ---------------------------------------------------------------------------
