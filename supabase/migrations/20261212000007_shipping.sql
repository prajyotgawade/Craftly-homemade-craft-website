-- ===========================================================================
-- Craftly — Migration 007: Shiprocket shipping (Phase 8E)
-- ===========================================================================
-- Principles (mirrors 003/004/006):
--   * The shipments row is the single record of a booking; its `status`
--     always holds the RAW Shiprocket wording and `mapped_status` the Craftly
--     view of it (src/lib/shipping/statusMap.ts is the only mapper).
--   * Order status only ever changes through `update_order_status` — the same
--     function the manual "Ship order" form uses — including webhook/polling
--     sync, which this migration lets the service role call.
--   * Clients never write shipments or shipping_events: customers and sellers
--     get SELECT through RLS, everything else goes through server actions
--     running with the service-role key.
--   * Every inbound webhook/event is stored once (unique event key) so
--     replays are ignored.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 0. Products: shipping profile (weight + box size per product)
-- ---------------------------------------------------------------------------
-- Rates depend on these, so they live on the product and are edited in the
-- admin product form's "Shipping" section. Defaults suit a small handicraft.
alter table public.products
  add column if not exists weight_grams integer not null default 300
    check (weight_grams > 0),
  add column if not exists length_cm integer not null default 15
    check (length_cm > 0),
  add column if not exists width_cm integer not null default 12
    check (width_cm > 0),
  add column if not exists height_cm integer not null default 8
    check (height_cm > 0);

comment on column public.products.weight_grams is
  'Shipping weight of one unit in grams (Shiprocket rates use this).';

-- product_catalog must expose the new columns (same trick as migration 005:
-- recreate the view verbatim, plus weight_grams and the box dimensions).
drop view if exists public.product_catalog;

create or replace view public.product_catalog
with (security_invoker = true) as
  select
    p.id,
    p.seller_id,
    s.display_name as seller_name,
    p.category_id,
    c.name as category_name,
    c.slug as category_slug,
    p.title,
    p.slug,
    p.description,
    p.highlights,
    p.specifications,
    p.materials,
    p.dimensions,
    p.shipping_note,
    p.return_note,
    p.weight_grams,
    p.length_cm,
    p.width_cm,
    p.height_cm,
    p.tags,
    p.price_inr,
    p.mrp_inr,
    p.stock,
    p.low_stock_threshold,
    p.images,
    p.status,
    p.is_new,
    p.is_bestseller,
    p.is_featured,
    p.created_at,
    p.updated_at,
    coalesce(r.average, 0)::numeric as rating_average,
    coalesce(r.total, 0)::int as review_count,
    p.search_vector
  from public.products p
  left join public.categories c on c.id = p.category_id
  left join public.seller_public_profiles s on s.id = p.seller_id
  left join public.product_rating_summary r on r.product_id = p.id;

grant select on public.product_catalog to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Pickup locations
-- ---------------------------------------------------------------------------
-- Per-seller nickname of an address saved in Shiprocket (e.g. "Primary").
-- Null means "use the store default from store_settings".
alter table public.sellers
  add column if not exists pickup_location_name text;

-- Store-wide pickup defaults: the nickname Shiprocket knows, and the pincode
-- used for serviceability checks (one pickup origin for the store).
alter table public.store_settings
  add column if not exists pickup_location_name text not null default 'Primary',
  add column if not exists pickup_pincode text not null default '110001'
    check (pickup_pincode ~ '^[1-9][0-9]{5}$');

-- ---------------------------------------------------------------------------
-- 2. shipments: one row per booking made for an order
-- ---------------------------------------------------------------------------
-- An order can be re-booked after a cancellation, so several rows may exist;
-- readers always take the newest (order by created_at desc).
create table if not exists public.shipments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  -- Set when the order belongs to a single seller (multi-seller orders keep
  -- the platform-level shipment and leave this null).
  seller_id uuid references public.sellers (id) on delete set null,

  shiprocket_order_id text,
  shiprocket_shipment_id text,
  awb_code text,
  courier_name text,
  courier_id bigint,
  tracking_url text,
  label_url text,
  manifest_url text,

  -- Raw wording exactly as Shiprocket reported it (never parsed here).
  status text not null default 'created',
  -- Craftly's classification, written only by src/lib/shipping/statusMap.ts.
  mapped_status text not null default 'booked'
    check (mapped_status in ('booked', 'shipped', 'out_for_delivery',
                             'delivered', 'needs_attention', 'cancelled',
                             'unknown')),

  -- What Shiprocket deducts for this shipment (admin-only, profit tracking).
  courier_charge numeric(10, 2) check (courier_charge is null or courier_charge >= 0),
  -- Admin's note on a failed/returned delivery (RTO alert "note field").
  attention_note text,
  last_activity text,
  last_activity_at timestamptz,
  pickup_scheduled_at timestamptz,
  estimated_delivery timestamptz,

  -- Declared package profile, summed from the products in the order.
  weight_grams integer not null default 300 check (weight_grams > 0),
  length_cm integer not null default 15 check (length_cm > 0),
  width_cm integer not null default 12 check (width_cm > 0),
  height_cm integer not null default 8 check (height_cm > 0),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- AWBs are unique, which gives the webhook a primary lookup path.
create unique index if not exists shipments_awb_unique
  on public.shipments (awb_code)
  where awb_code is not null;

create index if not exists shipments_order_id_idx
  on public.shipments (order_id, created_at desc);

-- Polling scans the shipments that are still moving.
create index if not exists shipments_active_idx
  on public.shipments (mapped_status, updated_at);

drop trigger if exists shipments_set_updated_at on public.shipments;
create trigger shipments_set_updated_at
  before update on public.shipments
  for each row execute function public.set_updated_at();

comment on column public.shipments.status is
  'RAW Shiprocket status text (e.g. "IN TRANSIT"). Never re-mapped here.';
comment on column public.shipments.mapped_status is
  'Craftly classification from src/lib/shipping/statusMap.ts.';

-- ---------------------------------------------------------------------------
-- 3. shipping_events: inbound webhook / sync audit log + replay guard
-- ---------------------------------------------------------------------------
create table if not exists public.shipping_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'shiprocket',
  -- Deterministic key (awb + status + timestamp, else a body hash): the
  -- unique constraint is what makes a redelivered webhook a no-op.
  event_key text not null,
  shipment_id uuid references public.shipments (id) on delete cascade,
  order_id uuid references public.orders (id) on delete cascade,
  awb text,
  raw_status text,
  mapped_status text,
  payload jsonb not null default '{}'::jsonb,
  processed_at timestamptz not null default now(),
  unique (provider, event_key)
);

create index if not exists shipping_events_processed_at_idx
  on public.shipping_events (processed_at desc);

create index if not exists shipping_events_awb_idx
  on public.shipping_events (awb);

-- ---------------------------------------------------------------------------
-- 4. RLS: read-only for clients, write-free for everyone but the server
-- ---------------------------------------------------------------------------
alter table public.shipments enable row level security;
alter table public.shipping_events enable row level security;

revoke all on public.shipments from anon, authenticated;
revoke all on public.shipping_events from anon, authenticated;

-- Explicit service-role grants (webhooks, sync cron, shipping server actions).
grant select, insert, update on public.shipments to service_role;
grant select, insert on public.shipping_events to service_role;

grant select on public.shipments to authenticated;
grant select on public.shipping_events to authenticated;

-- Customers see the shipments of their own orders.
drop policy if exists "shipments_select_own" on public.shipments;
create policy "shipments_select_own"
  on public.shipments
  for select
  to authenticated
  using (public.is_order_owner(order_id));

-- Sellers see shipments of orders that contain their items.
drop policy if exists "shipments_select_seller" on public.shipments;
create policy "shipments_select_seller"
  on public.shipments
  for select
  to authenticated
  using (public.is_seller_of_order(order_id));

-- Admins see everything.
drop policy if exists "shipments_select_admin" on public.shipments;
create policy "shipments_select_admin"
  on public.shipments
  for select
  to authenticated
  using (public.is_admin());

-- Event log: admins may read it, nobody else (service role bypasses RLS).
drop policy if exists "shipping_events_admin_select" on public.shipping_events;
create policy "shipping_events_admin_select"
  on public.shipping_events
  for select
  to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- 5. (existing helper reused) public.is_seller_of_order(uuid)
-- ---------------------------------------------------------------------------
-- Migration 004 already defines this SECURITY DEFINER helper with exactly
-- the semantics the shipment policies above need (order contains an active
-- item of the caller's seller). It is reused rather than redefined so the
-- seller check has one implementation across orders, payouts and shipments.

-- ---------------------------------------------------------------------------
-- 6. update_order_status — now callable by the service role
-- ---------------------------------------------------------------------------
-- Identical to migration 003, plus one allowance: the webhook and the sync
-- cron carry a service-role JWT (no browser user), and tracking must still
-- flow back through THIS function so history, notifications and the
-- delivered_at derived from them stay exactly as manual shipping writes them.
create or replace function public.update_order_status(
  p_order_id uuid,
  p_new_status public.order_status,
  p_reason text default null,
  p_note text default null,
  p_courier text default null,
  p_tracking_id text default null,
  p_tracking_url text default null,
  p_payment_reference text default null
)
returns public.orders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := public.is_admin();
  v_is_service boolean := public.is_service_role();
  v_is_seller boolean := false;
  v_is_customer boolean := false;
  v_order public.orders%rowtype;
  v_old_status public.order_status;
  v_allowed boolean := false;
  v_now timestamptz := now();
  v_tracking jsonb;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_ref text := nullif(btrim(coalesce(p_payment_reference, '')), '');
begin
  -- Only a signed-in user, an admin/seller session or the service role
  -- (webhook, sync cron) may call this.
  if v_uid is null and not v_is_service then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  v_old_status := v_order.order_status;
  v_is_customer := coalesce(v_order.user_id = v_uid, false);
  v_is_seller := exists (
    select 1
      from public.order_items oi
      join public.sellers s on s.id = oi.seller_id
     where oi.order_id = v_order.id
       and s.profile_id = v_uid
       and s.is_active = true
  );

  if not (v_is_admin or v_is_seller or v_is_customer or v_is_service) then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  -- Customers may only cancel their own cancellable order.
  if not v_is_admin and not v_is_seller and not v_is_service then
    if p_new_status <> 'cancelled'
       or v_old_status not in ('pending_payment', 'payment_verification', 'confirmed') then
      raise exception 'FORBIDDEN'
        using errcode = '42501',
              hint = 'You cannot change this order status.';
    end if;
  end if;

  -- Sellers may fulfil their own orders but never verify payments.
  if v_is_seller and not v_is_admin then
    if p_new_status not in ('packed', 'shipped', 'out_for_delivery', 'delivered', 'cancelled') then
      raise exception 'FORBIDDEN'
        using errcode = '42501',
              hint = 'Only an administrator can verify or confirm payments.';
    end if;
  end if;

  -- Mirror src/lib/orderStatus.ts exactly.
  select exists (
    select 1
      from (values
        ('pending_payment', 'payment_verification'),
        ('pending_payment', 'confirmed'),
        ('pending_payment', 'cancelled'),
        ('payment_verification', 'confirmed'),
        ('payment_verification', 'cancelled'),
        ('confirmed', 'packed'),
        ('confirmed', 'cancelled'),
        ('packed', 'shipped'),
        ('packed', 'cancelled'),
        ('shipped', 'out_for_delivery'),
        ('shipped', 'delivered'),
        ('out_for_delivery', 'delivered')
      ) as t(from_status, to_status)
     where t.from_status = v_old_status::text
       and t.to_status = p_new_status::text
  ) into v_allowed;

  if not v_allowed then
    raise exception 'INVALID_TRANSITION'
      using errcode = 'P0001',
            hint = format('Cannot transition order from "%s" to "%s".',
                          v_old_status, p_new_status);
  end if;

  if p_new_status = 'confirmed'
     and not v_is_admin and not v_is_seller and not v_is_service then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if p_new_status = 'shipped' then
    if nullif(btrim(coalesce(p_courier, '')), '') is null
       or nullif(btrim(coalesce(p_tracking_id, '')), '') is null then
      raise exception 'TRACKING_REQUIRED'
        using errcode = '22023',
              hint = 'Select a courier and enter a tracking ID.';
    end if;
  end if;

  if p_new_status = 'confirmed'
     and v_old_status = 'payment_verification'
     and v_is_admin
     and v_ref is null then
    raise exception 'PAYMENT_REFERENCE_REQUIRED'
      using errcode = '22023',
            hint = 'Enter the payment reference before confirming.';
  end if;

  v_tracking := coalesce(v_order.tracking, '{}'::jsonb);

  if p_new_status = 'shipped' then
    v_tracking := v_tracking || jsonb_build_object(
      'courier', btrim(p_courier),
      'trackingId', btrim(p_tracking_id),
      'trackingUrl', nullif(btrim(coalesce(p_tracking_url, '')), ''),
      'estimatedDelivery', (v_now + interval '4 days')
    );
  end if;

  update public.orders
     set order_status = p_new_status,
         payment_status = case
           when p_new_status = 'payment_verification' then 'verification'::public.payment_status
           when p_new_status = 'confirmed' then 'paid'::public.payment_status
           when p_new_status = 'cancelled' then
             case
               when payment_status = 'paid'::public.payment_status
                 then 'refund_pending'::public.payment_status
               else payment_status
             end
           else payment_status
         end,
         payment_reference = coalesce(v_ref, payment_reference),
         tracking = v_tracking,
         cancellation_reason = case
           when p_new_status = 'cancelled' then coalesce(v_reason, cancellation_reason)
           else cancellation_reason
         end,
         updated_at = v_now
   where id = v_order.id
   returning * into v_order;

  -- Cancelling releases reserved stock exactly once.
  if p_new_status = 'cancelled' then
    update public.products p
       set stock = p.stock + oi.quantity
      from public.order_items oi
     where oi.order_id = v_order.id
       and p.id = oi.product_id;
  end if;

  insert into public.order_status_history (order_id, status, note, actor_id, created_at)
  values (v_order.id, p_new_status, coalesce(v_reason, v_note), v_uid, v_now);

  perform public.insert_order_notification(v_order, p_new_status, v_reason);

  return v_order;
end;
$$;

-- Grants from migration 003 are preserved by CREATE OR REPLACE (same
-- signature); repeat them so a fresh database is correct either way.
revoke execute on function public.update_order_status(uuid, public.order_status, text, text, text, text, text, text)
  from public, anon;
grant execute on function public.update_order_status(uuid, public.order_status, text, text, text, text, text, text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. admin_earnings — "Shipping cost" column (admin ledger, informational)
-- ---------------------------------------------------------------------------
-- Same function signature and same commission/payout maths as migration 004;
-- the ledger rows simply gain `shippingCost`: the courier charge recorded on
-- the order's NEWEST shipment (0 when nothing was booked through Shiprocket).
-- No money calculation changes — the column exists so admin can see margin.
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
    select
      f.*,
      -- Informational only: courier charge of the newest shipment for the
      -- order (never folded into commission or payout maths).
      (
        select sh.courier_charge
          from public.shipments sh
         where sh.order_id = f.order_id
         order by sh.created_at desc
         limit 1
      ) as shipping_cost
    from filtered f
    order by f.delivered_at desc, f.order_number desc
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
          'shippingCost', coalesce(shipping_cost, 0),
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
