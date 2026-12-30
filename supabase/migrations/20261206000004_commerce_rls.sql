-- ===========================================================================
-- Craftly — Migration 004: commerce RLS, safe read views, admin reports
-- ===========================================================================
-- Principles:
--   * Customers can read only their own orders, and only through views that
--     omit platform commission and seller earnings.
--   * Sellers can read only orders that contain their items. Their order view
--     exposes only their own item totals/commission/net earnings, never another
--     seller's money.
--   * Admins can read everything through admin-only views.
--   * No client role can INSERT/UPDATE/DELETE orders, order items, status
--     history or payouts. Every write goes through the SECURITY DEFINER order
--     engine in migration 003.
--   * Admin reporting is computed in SQL, never by looping over all orders in
--     the browser.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.is_seller_of_order(target_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.order_items oi
      join public.sellers s on s.id = oi.seller_id
     where oi.order_id = target_order_id
       and s.profile_id = auth.uid()
       and s.is_active = true
  );
$$;

grant execute on function public.is_seller_of_order(uuid) to authenticated;

-- Review eligibility is checked against the real delivered order item. This
-- runs as the definer so the INSERT policy does not need a SELECT grant on the
-- private orders tables.
create or replace function public.can_review_order_item(
  p_product_id uuid,
  p_order_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.orders o
      join public.order_items oi on oi.order_id = o.id
     where o.id = p_order_id
       and o.user_id = auth.uid()
       and o.order_status = 'delivered'::public.order_status
       and oi.product_id = p_product_id
  );
$$;

grant execute on function public.can_review_order_item(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Enable RLS and base grants
-- ---------------------------------------------------------------------------
alter table public.addresses enable row level security;
alter table public.cart_items enable row level security;
alter table public.wishlist_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.payouts enable row level security;
alter table public.notifications enable row level security;
alter table public.rate_limit_events enable row level security;
alter table public.order_number_counters enable row level security;

grant select, insert, update, delete on public.addresses to authenticated;
grant select, insert, update, delete on public.cart_items to authenticated;
grant select, insert, delete on public.wishlist_items to authenticated;

-- Private commerce tables are NOT directly readable by clients. Customers,
-- sellers and admins read the safe views created below.
revoke all on public.orders from anon, authenticated;
revoke all on public.order_items from anon, authenticated;
revoke all on public.order_status_history from anon, authenticated;
revoke all on public.payouts from anon, authenticated;

grant select on public.notifications to authenticated;
grant update (is_read) on public.notifications to authenticated;

revoke all on public.rate_limit_events from anon, authenticated;
revoke all on public.order_number_counters from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Addresses
-- ---------------------------------------------------------------------------
drop policy if exists "addresses_select_own" on public.addresses;
create policy "addresses_select_own"
  on public.addresses for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "addresses_insert_own" on public.addresses;
create policy "addresses_insert_own"
  on public.addresses for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "addresses_update_own" on public.addresses;
create policy "addresses_update_own"
  on public.addresses for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "addresses_delete_own" on public.addresses;
create policy "addresses_delete_own"
  on public.addresses for delete
  to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Cart / wishlist
-- ---------------------------------------------------------------------------
drop policy if exists "cart_items_select_own" on public.cart_items;
create policy "cart_items_select_own"
  on public.cart_items for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "cart_items_insert_own" on public.cart_items;
create policy "cart_items_insert_own"
  on public.cart_items for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "cart_items_update_own" on public.cart_items;
create policy "cart_items_update_own"
  on public.cart_items for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "cart_items_delete_own" on public.cart_items;
create policy "cart_items_delete_own"
  on public.cart_items for delete
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "wishlist_items_select_own" on public.wishlist_items;
create policy "wishlist_items_select_own"
  on public.wishlist_items for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "wishlist_items_insert_own" on public.wishlist_items;
create policy "wishlist_items_insert_own"
  on public.wishlist_items for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "wishlist_items_delete_own" on public.wishlist_items;
create policy "wishlist_items_delete_own"
  on public.wishlist_items for delete
  to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------
drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own"
  on public.notifications for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "notifications_update_own" on public.notifications;
create policy "notifications_update_own"
  on public.notifications for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- No client insert policy: notifications are created by the order engine.

-- ---------------------------------------------------------------------------
-- Reviews: only a delivered order item may create a verified review.
-- ---------------------------------------------------------------------------
drop policy if exists "reviews_authenticated_insert" on public.reviews;
create policy "reviews_authenticated_insert"
  on public.reviews for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and is_verified_purchase = true
    and order_id is not null
    and is_hidden = false
    and public.can_review_order_item(product_id, order_id)
    and exists (
      select 1
        from public.products p
       where p.id = reviews.product_id
         and p.status = 'active'::public.product_status
    )
  );

-- A review's verification fields are written once by the customer and can
-- only be changed by an admin. This stops an author from self-verifying an
-- older unverified review or moving it to another order/product.
create or replace function public.guard_review_integrity()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.is_admin() then
    return new;
  end if;

  if new.product_id is distinct from old.product_id
     or new.user_id is distinct from old.user_id
     or new.order_id is distinct from old.order_id
     or new.is_verified_purchase is distinct from old.is_verified_purchase
     or new.is_hidden is distinct from old.is_hidden
     or new.hidden_at is distinct from old.hidden_at then
    raise exception 'FORBIDDEN'
      using errcode = '42501',
            hint = 'Review verification fields cannot be changed.';
  end if;

  return new;
end;
$$;

drop trigger if exists reviews_guard_integrity on public.reviews;
create trigger reviews_guard_integrity
  before update on public.reviews
  for each row execute function public.guard_review_integrity();

revoke execute on function public.guard_review_integrity() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Customer read views (no commission, earning or payout internals)
-- ---------------------------------------------------------------------------
create or replace view public.customer_orders
with (security_invoker = false) as
  select
    o.id,
    o.order_number,
    o.user_id,
    o.customer_name,
    o.customer_email,
    o.customer_phone,
    o.shipping_address,
    o.items_total,
    o.discount,
    o.delivery_fee,
    o.platform_fee,
    o.total_payable,
    o.payout_status,
    o.payment_method,
    o.payment_status,
    o.payment_reference,
    o.order_status,
    o.tracking,
    o.cancellation_reason,
    o.idempotency_key,
    o.created_at,
    o.updated_at
  from public.orders o
  where o.user_id = auth.uid();

create or replace view public.customer_order_items
with (security_invoker = false) as
  select
    oi.id,
    oi.order_id,
    oi.product_id,
    oi.seller_id,
    oi.seller_name,
    oi.title,
    oi.image,
    oi.unit_price,
    oi.mrp,
    oi.quantity,
    oi.item_total,
    oi.created_at
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where o.user_id = auth.uid();

create or replace view public.customer_order_history
with (security_invoker = false) as
  select
    h.id,
    h.order_id,
    h.status,
    h.note,
    h.created_at
  from public.order_status_history h
  join public.orders o on o.id = h.order_id
  where o.user_id = auth.uid();

-- ---------------------------------------------------------------------------
-- Seller read views (only their own items and money)
-- ---------------------------------------------------------------------------
create or replace view public.seller_orders
with (security_invoker = false) as
  select
    o.id,
    o.order_number,
    o.user_id,
    o.customer_name,
    o.customer_email,
    o.customer_phone,
    o.shipping_address,
    (
      select coalesce(sum(oi.item_total), 0)::int
        from public.order_items oi
       where oi.order_id = o.id
         and public.is_seller_of(oi.seller_id)
    ) as items_total,
    (
      select coalesce(sum(greatest(oi.mrp - oi.unit_price, 0) * oi.quantity), 0)::int
        from public.order_items oi
       where oi.order_id = o.id
         and public.is_seller_of(oi.seller_id)
    ) as discount,
    o.delivery_fee,
    o.platform_fee,
    o.total_payable,
    (
      select coalesce(sum(oi.platform_commission), 0)::int
        from public.order_items oi
       where oi.order_id = o.id
         and public.is_seller_of(oi.seller_id)
    ) as commission_amount,
    (
      select coalesce(sum(oi.seller_earning), 0)::int
        from public.order_items oi
       where oi.order_id = o.id
         and public.is_seller_of(oi.seller_id)
    ) as seller_earning,
    (
      select case
        when bool_and(oi.payout_status = 'paid'::public.payout_status)
          then 'paid'::public.payout_status
        else 'pending'::public.payout_status
      end
        from public.order_items oi
       where oi.order_id = o.id
         and public.is_seller_of(oi.seller_id)
    ) as payout_status,
    o.payment_method,
    o.payment_status,
    o.payment_reference,
    o.order_status,
    o.tracking,
    o.cancellation_reason,
    o.created_at,
    o.updated_at
  from public.orders o
  where public.is_seller_of_order(o.id);

create or replace view public.seller_order_items
with (security_invoker = false) as
  select
    oi.id,
    oi.order_id,
    oi.product_id,
    oi.seller_id,
    oi.seller_name,
    oi.title,
    oi.image,
    oi.unit_price,
    oi.mrp,
    oi.quantity,
    oi.item_total,
    oi.commission_rate,
    oi.platform_commission,
    oi.seller_earning,
    oi.payout_status,
    oi.payout_id,
    oi.created_at
  from public.order_items oi
  where public.is_seller_of(oi.seller_id);

create or replace view public.seller_order_history
with (security_invoker = false) as
  select
    h.id,
    h.order_id,
    h.status,
    h.note,
    h.created_at
  from public.order_status_history h
  where public.is_seller_of_order(h.order_id);

create or replace view public.seller_payouts
with (security_invoker = false) as
  select
    p.id,
    p.seller_id,
    p.amount,
    p.order_ids,
    p.reference,
    p.paid_at,
    p.created_at
  from public.payouts p
  where public.is_seller_of(p.seller_id);

-- ---------------------------------------------------------------------------
-- Admin read views (full rows, admin only)
-- ---------------------------------------------------------------------------
create or replace view public.admin_orders
with (security_invoker = false) as
  select o.*
  from public.orders o
  where public.is_admin();

create or replace view public.admin_order_items
with (security_invoker = false) as
  select oi.*
  from public.order_items oi
  where public.is_admin();

create or replace view public.admin_order_history
with (security_invoker = false) as
  select h.*
  from public.order_status_history h
  where public.is_admin();

create or replace view public.admin_payouts
with (security_invoker = false) as
  select p.*
  from public.payouts p
  where public.is_admin();

grant select on public.customer_orders to authenticated;
grant select on public.customer_order_items to authenticated;
grant select on public.customer_order_history to authenticated;
grant select on public.seller_orders to authenticated;
grant select on public.seller_order_items to authenticated;
grant select on public.seller_order_history to authenticated;
grant select on public.seller_payouts to authenticated;
grant select on public.admin_orders to authenticated;
grant select on public.admin_order_items to authenticated;
grant select on public.admin_order_history to authenticated;
grant select on public.admin_payouts to authenticated;

-- Keep RLS policies on the private tables as defence in depth. They are only
-- reachable by table owner / SECURITY DEFINER functions now.
drop policy if exists "orders_admin_all" on public.orders;
create policy "orders_admin_all"
  on public.orders for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "order_items_admin_all" on public.order_items;
create policy "order_items_admin_all"
  on public.order_items for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "order_history_admin_all" on public.order_status_history;
create policy "order_history_admin_all"
  on public.order_status_history for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "payouts_admin_all" on public.payouts;
create policy "payouts_admin_all"
  on public.payouts for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- Seller earnings view
-- ---------------------------------------------------------------------------
-- Seller-safe delivered earnings. No customer name, address, phone or email.
-- Admin sees all sellers; a seller sees only their own rows.
create or replace view public.seller_earnings
with (security_invoker = false)
as
with base as (
  select
    oi.seller_id,
    s.display_name as seller_name,
    oi.order_id,
    o.order_number,
    o.order_status,
    o.created_at as order_created_at,
    oi.id as item_id,
    oi.title,
    oi.item_total,
    oi.platform_commission,
    oi.seller_earning,
    oi.payout_status,
    oi.payout_id,
    coalesce(
      (
        select max(h.created_at)
          from public.order_status_history h
         where h.order_id = o.id
           and h.status = 'delivered'::public.order_status
      ),
      o.updated_at
    ) as delivered_at,
    (select payout_hold_days from public.store_settings where id = 1) as hold_days
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  join public.sellers s on s.id = oi.seller_id
  where o.order_status = 'delivered'::public.order_status
    and (public.is_admin() or public.is_seller_of(oi.seller_id))
)
select
  seller_id,
  seller_name,
  order_id,
  order_number,
  order_status,
  order_created_at,
  delivered_at,
  (delivered_at + make_interval(days => coalesce(hold_days, 7))) as eligible_on,
  (now() >= delivered_at + make_interval(days => coalesce(hold_days, 7))) as eligible,
  case
    when count(*) = 1 then min(title)
    else min(title) || ' + ' || (count(*) - 1)::text || ' more'
  end as product_title,
  array_agg(item_id order by item_id) as item_ids,
  sum(item_total)::int as gross_sales,
  sum(platform_commission)::int as commission,
  sum(seller_earning)::int as net_earnings,
  case
    when bool_and(payout_status = 'paid'::public.payout_status)
      then 'paid'::public.payout_status
    else 'pending'::public.payout_status
  end as payout_status,
  (array_agg(payout_id) filter (where payout_id is not null))[1] as payout_id
from base
group by
  seller_id, seller_name, order_id, order_number, order_status,
  order_created_at, delivered_at, hold_days;

comment on view public.seller_earnings is
  'Seller-safe delivered earnings. Admin sees all sellers; a seller sees only their own rows.';

revoke all on public.seller_earnings from anon;
grant select on public.seller_earnings to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime notifications
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
      from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Admin dashboard: every metric is a SQL aggregate
-- ---------------------------------------------------------------------------
create or replace function public.admin_dashboard(
  p_range text default '30d',
  p_seller_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_scope uuid;
  v_start timestamptz;
  v_days int;
  v_stats jsonb;
  v_attention jsonb;
  v_series jsonb;
  v_top jsonb;
  v_recent jsonb;
begin
  if public.is_admin() then
    v_scope := p_seller_id;
  elsif p_seller_id is not null and public.is_seller_of(p_seller_id) then
    v_scope := p_seller_id;
  else
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  v_days := case p_range
    when 'today' then 1
    when '7d' then 7
    when '30d' then 30
    else 12
  end;

  v_start := case p_range
    when 'today' then (date_trunc('day', now() at time zone 'Asia/Kolkata')) at time zone 'Asia/Kolkata'
    when '7d' then (date_trunc('day', now() at time zone 'Asia/Kolkata') - interval '6 days') at time zone 'Asia/Kolkata'
    when '30d' then (date_trunc('day', now() at time zone 'Asia/Kolkata') - interval '29 days') at time zone 'Asia/Kolkata'
    else (date_trunc('day', now() at time zone 'Asia/Kolkata') - interval '11 days') at time zone 'Asia/Kolkata'
  end;

  with scoped as (
    select o.*
      from public.orders o
     where o.created_at >= v_start
       and (
         v_scope is null
         or exists (
           select 1 from public.order_items oi
            where oi.order_id = o.id and oi.seller_id = v_scope
         )
       )
  ),
  revenue_orders as (
    select * from scoped
     where payment_status = 'paid'::public.payment_status
       and order_status <> 'cancelled'::public.order_status
  ),
  revenue as (
    select
      coalesce(sum(
        case when v_scope is null then o.items_total
             else (
               select coalesce(sum(oi.item_total), 0)::int
                 from public.order_items oi
                where oi.order_id = o.id and oi.seller_id = v_scope
             )
        end
      ), 0)::int as gross,
      coalesce(sum(
        case when v_scope is null then o.commission_amount
             else (
               select coalesce(sum(oi.platform_commission), 0)::int
                 from public.order_items oi
                where oi.order_id = o.id and oi.seller_id = v_scope
             )
        end
      ), 0)::int as commission
    from revenue_orders o
  ),
  pending as (
    select coalesce(sum(oi.seller_earning), 0)::int as pending_amount
      from public.order_items oi
      join public.orders o on o.id = oi.order_id
     where o.order_status = 'delivered'::public.order_status
       and oi.payout_status = 'pending'::public.payout_status
       and (v_scope is null or oi.seller_id = v_scope)
  ),
  low_stock as (
    select count(*)::int as count
      from public.products p
     where p.status <> 'archived'::public.product_status
       and p.stock <= p.low_stock_threshold
       and (v_scope is null or p.seller_id = v_scope)
  )
  select jsonb_build_object(
    'orders', (select count(*) from scoped),
    'revenue', (select gross from revenue),
    'needsAction', (
      select count(*) from scoped
       where order_status in (
         'payment_verification'::public.order_status,
         'confirmed'::public.order_status,
         'packed'::public.order_status
       )
    ),
    'lowStock', (select count from low_stock),
    'commissionEarned', (select commission from revenue),
    'pendingPayout', (select pending_amount from pending)
  ) into v_stats;

  with scoped as (
    select o.*
      from public.orders o
     where o.created_at >= v_start
       and (
         v_scope is null
         or exists (
           select 1 from public.order_items oi
            where oi.order_id = o.id and oi.seller_id = v_scope
         )
       )
  ),
  counts as (
    select
      count(*) filter (where order_status = 'payment_verification')::int as verify_count,
      count(*) filter (where order_status = 'confirmed')::int as pack_count,
      count(*) filter (where order_status = 'packed')::int as ship_count
    from scoped
  )
  select jsonb_build_array(
    jsonb_build_object(
      'type', 'payment_verification', 'count', verify_count,
      'label', 'Payments to verify',
      'description', 'Manual UPI payments waiting for confirmation',
      'href', '/admin/orders?status=payment_verification'
    ),
    jsonb_build_object(
      'type', 'to_pack', 'count', pack_count,
      'label', 'Orders to pack', 'description', 'Paid orders ready for packing',
      'href', '/admin/orders?status=confirmed'
    ),
    jsonb_build_object(
      'type', 'to_ship', 'count', ship_count,
      'label', 'Orders to ship', 'description', 'Packed orders awaiting a courier',
      'href', '/admin/orders?status=packed'
    ),
    jsonb_build_object(
      'type', 'low_stock', 'count', (select count from low_stock),
      'label', 'Low stock products',
      'description', 'At or below the low-stock threshold',
      'href', '/admin/products?status=active'
    )
  ) into v_attention;

  with scoped as (
    select o.*
      from public.orders o
     where o.created_at >= v_start
       and (
         v_scope is null
         or exists (
           select 1 from public.order_items oi
            where oi.order_id = o.id and oi.seller_id = v_scope
         )
       )
       and o.payment_status = 'paid'::public.payment_status
       and o.order_status <> 'cancelled'::public.order_status
  ),
  daily as (
    select
      (date_trunc('day', o.created_at at time zone 'Asia/Kolkata'))::date as day,
      count(*)::int as orders,
      coalesce(sum(
        case when v_scope is null then o.items_total
             else (
               select coalesce(sum(oi.item_total), 0)::int
                 from public.order_items oi
                where oi.order_id = o.id and oi.seller_id = v_scope
             )
        end
      ), 0)::int as revenue
    from scoped o
    group by 1
  ),
  series as (
    select generate_series(
      (date_trunc('day', now() at time zone 'Asia/Kolkata') - make_interval(days => v_days - 1))::date,
      (date_trunc('day', now() at time zone 'Asia/Kolkata'))::date,
      interval '1 day'
    )::date as day
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'date', to_char(s.day, 'YYYY-MM-DD'),
        'label', to_char(s.day, 'DD Mon'),
        'orders', coalesce(d.orders, 0),
        'revenue', coalesce(d.revenue, 0)
      ) order by s.day
    ),
    '[]'::jsonb
  ) into v_series
  from series s
  left join daily d on d.day = s.day;

  with scoped as (
    select o.*
      from public.orders o
     where o.created_at >= v_start
       and (
         v_scope is null
         or exists (
           select 1 from public.order_items oi
            where oi.order_id = o.id and oi.seller_id = v_scope
         )
       )
       and o.payment_status = 'paid'::public.payment_status
       and o.order_status <> 'cancelled'::public.order_status
  )
  select coalesce(
    jsonb_agg(row_data order by revenue desc),
    '[]'::jsonb
  ) into v_top
  from (
    select jsonb_build_object(
      'productId', oi.product_id,
      'title', min(oi.title),
      'sellerId', oi.seller_id,
      'sellerName', min(oi.seller_name),
      'quantitySold', sum(oi.quantity)::int,
      'revenue', sum(oi.item_total)::int
    ) as row_data,
    sum(oi.item_total)::int as revenue
    from public.order_items oi
    join scoped o on o.id = oi.order_id
    where v_scope is null or oi.seller_id = v_scope
    group by oi.product_id, oi.seller_id
    order by revenue desc
    limit 5
  ) t;

  select coalesce(jsonb_agg(id), '[]'::jsonb) into v_recent
    from (
      select o.id
        from public.orders o
       where o.created_at >= v_start
         and (
           v_scope is null
           or exists (
             select 1 from public.order_items oi
              where oi.order_id = o.id and oi.seller_id = v_scope
           )
         )
       order by o.created_at desc
       limit 5
    ) r;

  return jsonb_build_object(
    'stats', v_stats,
    'attention', coalesce(v_attention, '[]'::jsonb),
    'salesSeries', v_series,
    'topProducts', v_top,
    'recentOrderIds', v_recent
  );
end;
$$;

revoke execute on function public.admin_dashboard(text, uuid) from public, anon;
grant execute on function public.admin_dashboard(text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Admin earnings: summary + seller rows + ledger + payout history in SQL
-- ---------------------------------------------------------------------------
create or replace function public.admin_earnings(
  p_seller_id uuid default null,
  p_status text default 'all',
  p_range text default 'all',
  p_page integer default 1,
  p_limit integer default 10
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_scope uuid;
  v_start timestamptz;
  v_offset int;
  v_ledger jsonb;
  v_total int;
  v_summary jsonb;
  v_sellers jsonb;
  v_payouts jsonb;
begin
  if public.is_admin() then
    v_scope := p_seller_id;
  elsif p_seller_id is not null and public.is_seller_of(p_seller_id) then
    v_scope := p_seller_id;
  else
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if p_status not in ('all', 'pending', 'eligible', 'paid') then
    p_status := 'all';
  end if;

  p_page := greatest(1, coalesce(p_page, 1));
  p_limit := greatest(1, least(100, coalesce(p_limit, 10)));
  v_offset := (p_page - 1) * p_limit;

  v_start := case p_range
    when 'today' then (date_trunc('day', now() at time zone 'Asia/Kolkata')) at time zone 'Asia/Kolkata'
    when '7d' then (date_trunc('day', now() at time zone 'Asia/Kolkata') - interval '6 days') at time zone 'Asia/Kolkata'
    when '30d' then (date_trunc('day', now() at time zone 'Asia/Kolkata') - interval '29 days') at time zone 'Asia/Kolkata'
    else null
  end;

  with base as (
    select *
      from public.seller_earnings se
     where (v_scope is null or se.seller_id = v_scope)
       and (v_start is null or se.delivered_at >= v_start)
  ),
  summary_rows as (
    select
      coalesce(sum(gross_sales), 0)::int as gross_sales,
      coalesce(sum(commission), 0)::int as commission,
      coalesce(sum(net_earnings), 0)::int as net_earnings,
      coalesce(sum(net_earnings) filter (
        where payout_status = 'pending' and eligible
      ), 0)::int as eligible_payout,
      coalesce(sum(net_earnings) filter (
        where payout_status = 'pending' and not eligible
      ), 0)::int as pending_payout,
      coalesce(sum(net_earnings) filter (
        where payout_status = 'paid'
      ), 0)::int as paid_out
    from base
  )
  select jsonb_build_object(
    'sellerId', v_scope,
    'sellerName', coalesce(
      (select display_name from public.sellers where id = v_scope),
      case when v_scope is null then 'All sellers' else 'Seller' end
    ),
    'grossSales', gross_sales,
    'commissionDeducted', commission,
    'netEarnings', net_earnings,
    'eligiblePayout', eligible_payout,
    'pendingPayout', pending_payout,
    'paidOut', paid_out
  ) into v_summary
  from summary_rows;

  select coalesce(jsonb_agg(row_data order by paid_at desc), '[]'::jsonb)
    into v_payouts
    from (
      select jsonb_build_object(
        'id', p.id,
        'sellerId', p.seller_id,
        'sellerName', s.display_name,
        'amount', p.amount,
        'orderIds', to_jsonb(p.order_ids),
        'reference', p.reference,
        'paidAt', p.paid_at,
        'createdAt', p.created_at
      ) as row_data,
      p.paid_at
      from public.payouts p
      join public.sellers s on s.id = p.seller_id
     where v_scope is null or p.seller_id = v_scope
     order by p.paid_at desc
    ) t;

  v_summary := v_summary || jsonb_build_object('payoutHistory', v_payouts);

  if public.is_admin() then
    select coalesce(jsonb_agg(row_data order by display_name), '[]'::jsonb)
      into v_sellers
      from (
        select
          jsonb_build_object(
            'sellerId', s.id,
            'displayName', s.display_name,
            'email', s.email,
            'productCount', (
              select count(*)::int from public.products p
               where p.seller_id = s.id and p.status <> 'archived'
            ),
            'grossSales', coalesce(e.gross_sales, 0),
            'commission', coalesce(e.commission, 0),
            'netEarnings', coalesce(e.net_earnings, 0),
            'pendingPayout', coalesce(e.eligible, 0) + coalesce(e.pending, 0),
            'paidOut', coalesce(e.paid, 0),
            'isActive', s.is_active
          ) as row_data,
          s.display_name
        from public.sellers s
        left join (
          select seller_id,
                 sum(gross_sales)::int as gross_sales,
                 sum(commission)::int as commission,
                 sum(net_earnings)::int as net_earnings,
                 coalesce(sum(net_earnings) filter (
                   where payout_status = 'pending' and eligible
                 ), 0)::int as eligible,
                 coalesce(sum(net_earnings) filter (
                   where payout_status = 'pending' and not eligible
                 ), 0)::int as pending,
                 coalesce(sum(net_earnings) filter (
                   where payout_status = 'paid'
                 ), 0)::int as paid
            from public.seller_earnings
           group by seller_id
        ) e on e.seller_id = s.id
        order by s.display_name
      ) t;
  else
    v_sellers := '[]'::jsonb;
  end if;

  with base as (
    select *
      from public.seller_earnings se
     where (v_scope is null or se.seller_id = v_scope)
       and (v_start is null or se.delivered_at >= v_start)
  ),
  filtered as (
    select *
      from base
     where case
       when p_status = 'paid' then payout_status = 'paid'
       when p_status = 'pending' then payout_status = 'pending'
       when p_status = 'eligible' then payout_status = 'pending' and eligible
       else true
     end
  ),
  page_rows as (
    select *
      from filtered
     order by delivered_at desc, order_number desc
     limit p_limit offset v_offset
  )
  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'orderId', order_id,
          'orderNumber', order_number,
          'orderStatus', order_status,
          'deliveredAt', delivered_at,
          'productTitle', product_title,
          'itemIds', to_jsonb(item_ids),
          'grossSales', gross_sales,
          'commission', commission,
          'netEarnings', net_earnings,
          'payoutStatus', payout_status,
          'payoutId', payout_id,
          'eligible', eligible,
          'eligibleOn', eligible_on
        ) order by delivered_at desc, order_number desc
      ),
      '[]'::jsonb
    ),
    (select count(*)::int from filtered)
  into v_ledger, v_total
  from page_rows;

  return jsonb_build_object(
    'summary', v_summary,
    'sellers', coalesce(v_sellers, '[]'::jsonb),
    'ledger', v_ledger,
    'totalLedger', v_total,
    'page', p_page,
    'limit', p_limit,
    'hasMore', v_offset + p_limit < v_total
  );
end;
$$;

revoke execute on function public.admin_earnings(uuid, text, text, integer, integer) from public, anon;
grant execute on function public.admin_earnings(uuid, text, text, integer, integer) to authenticated;
