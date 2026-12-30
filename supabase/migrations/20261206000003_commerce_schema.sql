-- ===========================================================================
-- Craftly — Migration 003: commerce schema + trusted order engine
-- ===========================================================================
-- Adds addresses, cart, wishlist, orders, order items, status history,
-- notifications, payouts, rate-limit events, and the SECURITY DEFINER functions
-- that own every write to an order.
--
-- MONEY CONVENTION: all money columns are INTEGER WHOLE RUPEES (INR).
-- commission_rate is the only ratio (numeric 0.10 = 10%).
--
-- Rules enforced here:
--   * Clients never write orders, order items, order history, payouts or
--     notifications directly.
--   * Product prices, stock, commission and totals are re-read from the DB.
--   * Order creation is idempotent per (user_id, idempotency_key).
--   * Stock is decremented atomically under row locks.
--   * Every order status change writes history + a customer notification.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
do $$
begin
  create type public.address_type as enum ('home', 'work', 'other');
exception when duplicate_object then null;
end $$;

do $$
begin
  create type public.payment_status as enum
    ('pending', 'verification', 'paid', 'failed', 'refund_pending', 'refunded');
exception when duplicate_object then null;
end $$;

do $$
begin
  create type public.payment_method as enum
    ('razorpay', 'cashfree', 'manual_upi', 'cod');
exception when duplicate_object then null;
end $$;

do $$
begin
  create type public.order_status as enum
    ('pending_payment', 'payment_verification', 'confirmed', 'packed',
     'shipped', 'out_for_delivery', 'delivered', 'cancelled');
exception when duplicate_object then null;
end $$;

do $$
begin
  create type public.payout_status as enum ('pending', 'paid');
exception when duplicate_object then null;
end $$;

do $$
begin
  create type public.notification_type as enum
    ('order_placed', 'payment_confirmed', 'payment_verification',
     'order_packed', 'order_shipped', 'out_for_delivery', 'order_delivered',
     'order_cancelled', 'refund_initiated');
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- Addresses (max 5 per user, exactly one default)
-- ---------------------------------------------------------------------------
create table if not exists public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  full_name text not null,
  phone text not null,
  alternative_phone text,
  pincode text not null check (pincode ~ '^[1-9][0-9]{5}$'),
  address_line1 text not null,
  address_line2 text,
  landmark text,
  city text not null,
  state text not null,
  type public.address_type not null default 'home',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (phone ~ '^[6-9][0-9]{9}$'),
  check (alternative_phone is null or alternative_phone ~ '^[6-9][0-9]{9}$')
);

create index if not exists addresses_user_idx
  on public.addresses (user_id, is_default desc, created_at asc);

-- At most one default per user.
create unique index if not exists addresses_one_default_per_user
  on public.addresses (user_id)
  where is_default = true;

drop trigger if exists addresses_set_updated_at on public.addresses;
create trigger addresses_set_updated_at
  before update on public.addresses
  for each row execute function public.set_updated_at();

create or replace function public.guard_address_write()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_other_count int;
begin
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'An address cannot be moved to another account.'
      using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    -- Serialise address writes per user so the 5-address limit and the
    -- one-default rule hold under concurrent tabs.
    perform 1 from public.profiles where id = new.user_id for update;

    select count(*) into v_other_count
      from public.addresses
     where user_id = new.user_id;

    if v_other_count >= 5 then
      raise exception 'MAX_ADDRESSES'
        using errcode = '23514',
              hint = 'You can save up to 5 addresses.';
    end if;

    -- The first address is always the default.
    if v_other_count = 0 then
      new.is_default := true;
    end if;

    if new.is_default then
      update public.addresses
         set is_default = false
       where user_id = new.user_id
         and is_default = true;
    end if;

    return new;
  end if;

  -- UPDATE
  perform 1 from public.profiles where id = new.user_id for update;

  select count(*) into v_other_count
    from public.addresses
   where user_id = new.user_id
     and id <> new.id;

  -- A user with exactly one address must keep it as the default.
  if v_other_count = 0 and not new.is_default then
    new.is_default := true;
  end if;

  -- Promoting a new default clears the old one. Unsetting the current default
  -- is allowed mid-transaction (the repository promotes another address) and
  -- the deferred trigger below guarantees exactly one default at commit.
  if new.is_default then
    update public.addresses
       set is_default = false
     where user_id = new.user_id
       and id <> new.id
       and is_default = true;
  end if;

  return new;
end;
$$;

drop trigger if exists addresses_guard_write on public.addresses;
create trigger addresses_guard_write
  before insert or update on public.addresses
  for each row execute function public.guard_address_write();

create or replace function public.promote_default_address()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.is_default then
    update public.addresses
       set is_default = true
     where id = (
       select id
         from public.addresses
        where user_id = old.user_id
        order by created_at asc
        limit 1
     );
  end if;
  return old;
end;
$$;

drop trigger if exists addresses_promote_default on public.addresses;
create trigger addresses_promote_default
  after delete on public.addresses
  for each row execute function public.promote_default_address();

-- Exactly one default per user, checked at transaction end so that promoting
-- a new default (clear old + set new) works in a single save.
create or replace function public.assert_one_default_address()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := coalesce(new.user_id, old.user_id);
  v_total int;
  v_defaults int;
begin
  select count(*), count(*) filter (where is_default)
    into v_total, v_defaults
    from public.addresses
   where user_id = v_user_id;

  if v_total > 0 and v_defaults <> 1 then
    raise exception 'DEFAULT_ADDRESS_REQUIRED'
      using errcode = '23514',
            hint = 'Exactly one address must be the default.';
  end if;

  return null;
end;
$$;

drop trigger if exists addresses_require_one_default on public.addresses;
create constraint trigger addresses_require_one_default
  after insert or update or delete on public.addresses
  deferrable initially deferred
  for each row execute function public.assert_one_default_address();

revoke execute on function public.assert_one_default_address() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Cart and wishlist
-- ---------------------------------------------------------------------------
create table if not exists public.cart_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  quantity integer not null default 1 check (quantity between 1 and 10),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, product_id)
);

create index if not exists cart_items_user_idx on public.cart_items (user_id);

drop trigger if exists cart_items_set_updated_at on public.cart_items;
create trigger cart_items_set_updated_at
  before update on public.cart_items
  for each row execute function public.set_updated_at();

create table if not exists public.wishlist_items (
  user_id uuid not null references public.profiles (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create index if not exists wishlist_items_user_idx on public.wishlist_items (user_id);

-- ---------------------------------------------------------------------------
-- Order number generator: CR-<year>-<4 digits>, per-year counter
-- ---------------------------------------------------------------------------
create table if not exists public.order_number_counters (
  year integer primary key,
  last_value integer not null default 1000 check (last_value >= 1000),
  updated_at timestamptz not null default now()
);

create or replace function public.next_order_number()
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_year int := extract(year from timezone('Asia/Kolkata', now()))::int;
  v_value int;
begin
  insert into public.order_number_counters (year, last_value)
  values (v_year, 1001)
  on conflict (year) do update
    set last_value = public.order_number_counters.last_value + 1,
        updated_at = now()
  returning last_value into v_value;

  return 'CR-' || v_year::text || '-' || lpad(v_value::text, 4, '0');
end;
$$;

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  user_id uuid not null references public.profiles (id) on delete restrict,
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null,
  -- Immutable snapshot of the address at checkout (Address shape as JSON).
  shipping_address jsonb not null,
  items_total integer not null check (items_total >= 0),
  discount integer not null default 0 check (discount >= 0),
  delivery_fee integer not null default 0 check (delivery_fee >= 0),
  platform_fee integer not null default 0 check (platform_fee >= 0),
  total_payable integer not null check (total_payable >= 0),
  commission_rate numeric(5, 4) not null check (commission_rate between 0 and 0.5),
  commission_amount integer not null check (commission_amount >= 0),
  seller_earning integer not null check (seller_earning >= 0),
  payout_status public.payout_status not null default 'pending',
  payment_method public.payment_method not null,
  payment_status public.payment_status not null default 'pending',
  payment_reference text,
  order_status public.order_status not null default 'pending_payment',
  tracking jsonb not null default '{}'::jsonb,
  cancellation_reason text,
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, idempotency_key),
  check (total_payable = items_total + delivery_fee + platform_fee)
);

create index if not exists orders_user_created_idx
  on public.orders (user_id, created_at desc);
create index if not exists orders_status_created_idx
  on public.orders (order_status, created_at desc);
create index if not exists orders_created_idx
  on public.orders (created_at desc);

drop trigger if exists orders_set_updated_at on public.orders;
create trigger orders_set_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Payouts (created only by mark_payout)
-- ---------------------------------------------------------------------------
create table if not exists public.payouts (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.sellers (id) on delete restrict,
  amount integer not null check (amount > 0),
  order_ids uuid[] not null default '{}'::uuid[],
  reference text not null,
  paid_at timestamptz not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists payouts_seller_paid_idx
  on public.payouts (seller_id, paid_at desc);

-- ---------------------------------------------------------------------------
-- Order items
-- ---------------------------------------------------------------------------
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete restrict,
  seller_id uuid not null references public.sellers (id) on delete restrict,
  seller_name text not null,
  title text not null,
  image text not null default 'default',
  unit_price integer not null check (unit_price >= 0),
  mrp integer not null check (mrp >= unit_price),
  quantity integer not null check (quantity between 1 and 10),
  item_total integer not null check (item_total >= 0),
  commission_rate numeric(5, 4) not null check (commission_rate between 0 and 0.5),
  platform_commission integer not null check (platform_commission >= 0),
  seller_earning integer not null check (seller_earning >= 0),
  payout_status public.payout_status not null default 'pending',
  payout_id uuid references public.payouts (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists order_items_order_idx on public.order_items (order_id);
create index if not exists order_items_seller_idx
  on public.order_items (seller_id, payout_status);
create index if not exists order_items_product_idx on public.order_items (product_id);

-- ---------------------------------------------------------------------------
-- Order status history
-- ---------------------------------------------------------------------------
create table if not exists public.order_status_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  status public.order_status not null,
  note text,
  actor_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists order_status_history_order_idx
  on public.order_status_history (order_id, created_at asc);

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type public.notification_type not null,
  title text not null,
  message text not null,
  order_id uuid references public.orders (id) on delete set null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);
create index if not exists notifications_user_unread_idx
  on public.notifications (user_id)
  where is_read = false;

-- ---------------------------------------------------------------------------
-- Rate limiting for sensitive DB actions
-- ---------------------------------------------------------------------------
create table if not exists public.rate_limit_events (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  action text not null,
  created_at timestamptz not null default now()
);

create index if not exists rate_limit_events_lookup_idx
  on public.rate_limit_events (user_id, action, created_at desc);

create or replace function public.enforce_rate_limit(
  p_action text,
  p_max integer,
  p_window interval
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_count int;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  select count(*) into v_count
    from public.rate_limit_events
   where user_id = v_uid
     and action = p_action
     and created_at > now() - p_window;

  if v_count >= p_max then
    raise exception 'RATE_LIMITED'
      using errcode = 'P0001',
            hint = 'Too many attempts. Please wait a few minutes and try again.';
  end if;

  insert into public.rate_limit_events (user_id, action)
  values (v_uid, p_action);

  -- Keep the table small without needing a scheduled job.
  delete from public.rate_limit_events
   where user_id = v_uid
     and action = p_action
     and created_at < now() - interval '30 days';
end;
$$;

-- ---------------------------------------------------------------------------
-- Reviews now reference a real order for verified purchases.
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'reviews_order_id_fkey'
  ) then
    alter table public.reviews
      add constraint reviews_order_id_fkey
      foreign key (order_id) references public.orders (id) on delete set null;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Notification templates (mirrors src/lib/notifications.ts)
-- ---------------------------------------------------------------------------
create or replace function public.format_inr_indian(p_amount bigint)
returns text
language plpgsql
immutable
as $$
declare
  v_digits text := greatest(p_amount, 0)::text;
  v_result text;
begin
  if length(v_digits) <= 3 then
    return v_digits;
  end if;

  v_result := right(v_digits, 3);
  v_digits := left(v_digits, length(v_digits) - 3);

  while length(v_digits) > 0 loop
    v_result := right(v_digits, 2) || ',' || v_result;
    v_digits := left(v_digits, greatest(0, length(v_digits) - 2));
  end loop;

  return v_result;
end;
$$;

create or replace function public.notification_for_status(
  p_status public.order_status,
  p_order_number text,
  p_amount integer default null,
  p_reason text default null
)
returns table (type public.notification_type, title text, message text)
language plpgsql
immutable
as $$
begin
  case p_status
    when 'pending_payment' then
      return query select
        'order_placed'::public.notification_type,
        'Order placed'::text,
        (case
          when p_amount is not null then
            'Order #' || p_order_number || ' for ₹' ||
            public.format_inr_indian(p_amount) || ' has been placed.'
          else
            'Order #' || p_order_number || ' has been placed.'
        end)::text;
    when 'payment_verification' then
      return query select
        'payment_verification'::public.notification_type,
        'Payment under verification'::text,
        ('We received your UPI reference for order #' || p_order_number ||
         ' and are verifying your payment.')::text;
    when 'confirmed' then
      return query select
        'payment_confirmed'::public.notification_type,
        'Order confirmed'::text,
        ('Payment confirmed for order #' || p_order_number ||
         '. Your order is now confirmed.')::text;
    when 'packed' then
      return query select
        'order_packed'::public.notification_type,
        'Order packed'::text,
        ('Good news! Order #' || p_order_number ||
         ' has been handcrafted, packed, and is ready for dispatch.')::text;
    when 'shipped' then
      return query select
        'order_shipped'::public.notification_type,
        'Order shipped'::text,
        ('Order #' || p_order_number ||
         ' has been shipped and is on its way to you.')::text;
    when 'out_for_delivery' then
      return query select
        'out_for_delivery'::public.notification_type,
        'Out for delivery'::text,
        ('Order #' || p_order_number ||
         ' is out for delivery today. Please keep your phone handy.')::text;
    when 'delivered' then
      return query select
        'order_delivered'::public.notification_type,
        'Order delivered'::text,
        ('Order #' || p_order_number ||
         ' has been delivered. We hope you love your handcrafted piece!')::text;
    when 'cancelled' then
      return query select
        'order_cancelled'::public.notification_type,
        'Order cancelled'::text,
        (case
          when p_reason is not null and btrim(p_reason) <> '' then
            'Order #' || p_order_number || ' was cancelled (' || p_reason || ').'
          else
            'Order #' || p_order_number || ' has been cancelled.'
        end)::text;
  end case;
end;
$$;

create or replace function public.insert_order_notification(
  p_order public.orders,
  p_status public.order_status,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row record;
begin
  for v_row in
    select * from public.notification_for_status(
      p_status, p_order.order_number, p_order.total_payable, p_reason
    )
  loop
    insert into public.notifications (user_id, type, title, message, order_id)
    values (p_order.user_id, v_row.type, v_row.title, v_row.message, p_order.id);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- create_order
-- ---------------------------------------------------------------------------
create or replace function public.create_order(
  p_items jsonb,
  p_address_id uuid,
  p_payment_method public.payment_method,
  p_idempotency_key text
)
returns public.orders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.orders%rowtype;
  v_order public.orders%rowtype;
  v_address public.addresses%rowtype;
  v_profile public.profiles%rowtype;
  v_settings public.store_settings%rowtype;
  v_item jsonb;
  v_product public.products%rowtype;
  v_product_id uuid;
  v_seller_name text;
  v_order_id uuid := gen_random_uuid();
  v_qty int;
  v_expected int;
  v_items_total int := 0;
  v_total_mrp int := 0;
  v_discount int := 0;
  v_delivery_fee int;
  v_platform_fee int;
  v_total_payable int;
  v_commission_rate numeric(5, 4);
  v_commission_amount int;
  v_seller_earning int;
  v_item_total int;
  v_item_commission int;
  v_item_qty int;
  v_now timestamptz := now();
  v_count int;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  p_idempotency_key := btrim(coalesce(p_idempotency_key, ''));
  if length(p_idempotency_key) < 8 or length(p_idempotency_key) > 128 then
    raise exception 'INVALID_IDEMPOTENCY_KEY'
      using errcode = '22023',
            hint = 'A valid checkout session is required.';
  end if;

  -- Serialise the same checkout attempt across tabs/devices.
  perform pg_advisory_xact_lock(
    hashtextextended(v_uid::text || ':' || p_idempotency_key, 0)
  );

  select * into v_existing
    from public.orders
   where user_id = v_uid
     and idempotency_key = p_idempotency_key;
  if found then
    return v_existing;
  end if;

  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_CART'
      using errcode = '22023',
            hint = 'Your cart is empty.';
  end if;

  if jsonb_array_length(p_items) > 20 then
    raise exception 'TOO_MANY_ITEMS'
      using errcode = '22023',
            hint = 'Please split this order into smaller carts.';
  end if;

  select count(distinct value ->> 'product_id')
    into v_count
    from jsonb_array_elements(p_items);
  if v_count <> jsonb_array_length(p_items) then
    raise exception 'DUPLICATE_PRODUCT'
      using errcode = '22023',
            hint = 'Each product may appear only once per order.';
  end if;

  perform public.enforce_rate_limit('create_order', 10, interval '10 minutes');

  select * into v_profile from public.profiles where id = v_uid;
  if not found then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  select * into v_address
    from public.addresses
   where id = p_address_id
     and user_id = v_uid;
  if not found then
    raise exception 'ADDRESS_NOT_FOUND'
      using errcode = 'P0001',
            hint = 'Select a saved delivery address.';
  end if;

  if p_payment_method is null then
    raise exception 'INVALID_PAYMENT_METHOD'
      using errcode = '22023',
            hint = 'Select a payment method.';
  end if;

  select * into v_settings from public.store_settings where id = 1;
  if not found then
    raise exception 'STORE_NOT_CONFIGURED' using errcode = 'P0001';
  end if;
  v_commission_rate := v_settings.commission_rate;

  -- Lock every product row in a stable order before validating/decrementing.
  perform 1
    from public.products
   where id in (
     select (value ->> 'product_id')::uuid
       from jsonb_array_elements(p_items)
   )
   order by id
   for update;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    begin
      v_product_id := (v_item ->> 'product_id')::uuid;
      v_qty := coalesce((v_item ->> 'quantity')::int, 0);
      v_expected := nullif(v_item ->> 'expected_unit_price', '')::int;
    exception when others then
      raise exception 'INVALID_ITEM'
        using errcode = '22023',
              hint = 'One of the cart items is invalid.';
    end;

    if v_qty < 1 or v_qty > 10 then
      raise exception 'INVALID_QUANTITY'
        using errcode = '22023',
              hint = 'Quantities must be between 1 and 10.';
    end if;

    select * into v_product
      from public.products
     where id = v_product_id;

    if not found or v_product.status <> 'active'::public.product_status then
      raise exception 'PRODUCT_NOT_FOUND'
        using errcode = 'P0001',
              hint = 'One of the items in your bag is no longer available.';
    end if;

    if v_product.stock < v_qty then
      raise exception 'OUT_OF_STOCK'
        using errcode = 'P0001',
              hint = format('Only %s unit(s) left for %s.', v_product.stock, v_product.title);
    end if;

    if v_expected is not null and v_expected <> v_product.price_inr then
      raise exception 'PRICE_CHANGED'
        using errcode = 'P0001',
              hint = format('%s price changed from ₹%s to ₹%s.',
                            v_product.title, v_expected, v_product.price_inr);
    end if;

    v_item_total := v_product.price_inr * v_qty;
    v_items_total := v_items_total + v_item_total;
    v_total_mrp := v_total_mrp + (v_product.mrp_inr * v_qty);

    update public.products
       set stock = stock - v_qty
     where id = v_product.id;
  end loop;

  v_discount := greatest(0, v_total_mrp - v_items_total);
  if v_items_total = 0 then
    v_delivery_fee := 0;
    v_platform_fee := 0;
  else
    v_delivery_fee := case
      when v_items_total >= v_settings.free_delivery_threshold then 0
      else v_settings.flat_delivery_fee
    end;
    v_platform_fee := v_settings.platform_fee;
  end if;
  v_total_payable := v_items_total + v_delivery_fee + v_platform_fee;
  v_commission_amount := round(v_items_total * v_commission_rate)::int;
  v_seller_earning := greatest(0, v_items_total - v_commission_amount);

  insert into public.orders (
    id, order_number, user_id, customer_name, customer_email, customer_phone,
    shipping_address, items_total, discount, delivery_fee, platform_fee,
    total_payable, commission_rate, commission_amount, seller_earning,
    payment_method, payment_status, order_status, tracking, idempotency_key,
    created_at, updated_at
  )
  values (
    v_order_id,
    public.next_order_number(),
    v_uid,
    coalesce(nullif(v_profile.name, ''), v_address.full_name),
    v_profile.email,
    coalesce(nullif(v_profile.phone, ''), v_address.phone),
    jsonb_build_object(
      'id', v_address.id,
      'userId', v_address.user_id,
      'fullName', v_address.full_name,
      'phone', v_address.phone,
      'alternativePhone', v_address.alternative_phone,
      'pincode', v_address.pincode,
      'addressLine1', v_address.address_line1,
      'addressLine2', v_address.address_line2,
      'landmark', v_address.landmark,
      'city', v_address.city,
      'state', v_address.state,
      'type', v_address.type,
      'isDefault', v_address.is_default
    ),
    v_items_total,
    v_discount,
    v_delivery_fee,
    v_platform_fee,
    v_total_payable,
    v_commission_rate,
    v_commission_amount,
    v_seller_earning,
    p_payment_method,
    'pending'::public.payment_status,
    'pending_payment'::public.order_status,
    '{}'::jsonb,
    p_idempotency_key,
    v_now,
    v_now
  )
  returning * into v_order;

  -- Insert immutable item snapshots and recompute per-item commission.
  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_item_qty := (v_item ->> 'quantity')::int;
    select * into v_product
      from public.products
     where id = (v_item ->> 'product_id')::uuid;

    select display_name into v_seller_name
      from public.sellers
     where id = v_product.seller_id;

    v_item_total := v_product.price_inr * v_item_qty;
    v_item_commission := round(v_item_total * v_commission_rate)::int;

    insert into public.order_items (
      order_id, product_id, seller_id, seller_name, title, image,
      unit_price, mrp, quantity, item_total, commission_rate,
      platform_commission, seller_earning
    )
    values (
      v_order.id,
      v_product.id,
      v_product.seller_id,
      coalesce(v_seller_name, 'Craftly Seller'),
      v_product.title,
      coalesce(v_product.images[1], 'default'),
      v_product.price_inr,
      v_product.mrp_inr,
      v_item_qty,
      v_item_total,
      v_commission_rate,
      v_item_commission,
      greatest(0, v_item_total - v_item_commission)
    );
  end loop;

  insert into public.order_status_history (order_id, status, actor_id, created_at)
  values (v_order.id, 'pending_payment', v_uid, v_now);

  perform public.insert_order_notification(v_order, 'pending_payment');

  return v_order;
end;
$$;

-- ---------------------------------------------------------------------------
-- submit_payment_reference (manual UPI)
-- ---------------------------------------------------------------------------
create or replace function public.submit_payment_reference(
  p_order_id uuid,
  p_utr text
)
returns public.orders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_order public.orders%rowtype;
  v_utr text := regexp_replace(coalesce(p_utr, ''), '\s+', '', 'g');
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  if v_utr !~ '^[0-9]{12}$' then
    raise exception 'INVALID_UTR'
      using errcode = '22023',
            hint = 'UTR / reference number must be exactly 12 digits.';
  end if;

  perform public.enforce_rate_limit('submit_payment_reference', 5, interval '10 minutes');

  select * into v_order
    from public.orders
   where id = p_order_id
     and user_id = v_uid
   for update;

  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_order.payment_status in ('paid', 'refunded') then
    raise exception 'ALREADY_PROCESSED'
      using errcode = 'P0001',
            hint = 'This order has already been paid.';
  end if;

  if v_order.order_status not in ('pending_payment', 'payment_verification') then
    raise exception 'INVALID_TRANSITION'
      using errcode = 'P0001',
            hint = 'Payment reference can no longer be submitted for this order.';
  end if;

  if v_order.order_status = 'payment_verification'
     and v_order.payment_reference = v_utr then
    return v_order;
  end if;

  update public.orders
     set payment_method = 'manual_upi',
         payment_status = 'verification',
         payment_reference = v_utr,
         order_status = 'payment_verification'
   where id = v_order.id
   returning * into v_order;

  insert into public.order_status_history (order_id, status, note, actor_id)
  values (v_order.id, 'payment_verification',
          'UPI reference submitted by customer', v_uid);

  perform public.insert_order_notification(v_order, 'payment_verification');

  return v_order;
end;
$$;

-- ---------------------------------------------------------------------------
-- update_order_status
-- ---------------------------------------------------------------------------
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
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  v_old_status := v_order.order_status;
  v_is_customer := v_order.user_id = v_uid;
  v_is_seller := exists (
    select 1
      from public.order_items oi
      join public.sellers s on s.id = oi.seller_id
     where oi.order_id = v_order.id
       and s.profile_id = v_uid
       and s.is_active = true
  );

  if not (v_is_admin or v_is_seller or v_is_customer) then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  -- Customers may only cancel their own cancellable order.
  if not v_is_admin and not v_is_seller then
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

  if p_new_status = 'confirmed' and not v_is_admin and not v_is_seller then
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

-- ---------------------------------------------------------------------------
-- DEMO gateway outcomes
-- ---------------------------------------------------------------------------
-- Phase 8B has no real Razorpay/Cashfree gateway yet (that is Phase 8D).
-- The storefront uses the existing simulated checkout sheet, so these two
-- functions bridge the demo by allowing only the order owner, only for their
-- own pending order, and they never trust an amount or a total. Phase 8D must
-- replace them with server-verified webhook processing.
create or replace function public.confirm_simulated_gateway_payment(
  p_order_id uuid,
  p_provider public.payment_method
)
returns public.orders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_order public.orders%rowtype;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  if p_provider not in ('razorpay'::public.payment_method, 'cashfree'::public.payment_method) then
    raise exception 'INVALID_PAYMENT_METHOD' using errcode = '22023';
  end if;

  select * into v_order
    from public.orders
   where id = p_order_id
     and user_id = v_uid
   for update;

  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_order.order_status <> 'pending_payment'
     or v_order.payment_status not in ('pending'::public.payment_status, 'failed'::public.payment_status) then
    raise exception 'INVALID_TRANSITION'
      using errcode = 'P0001',
            hint = 'This order is not awaiting a gateway payment.';
  end if;

  update public.orders
     set payment_method = p_provider,
         payment_status = 'paid'::public.payment_status,
         payment_reference = 'demo_' || p_provider::text || '_' || extract(epoch from clock_timestamp())::bigint::text,
         order_status = 'confirmed'::public.order_status,
         updated_at = now()
   where id = v_order.id
   returning * into v_order;

  insert into public.order_status_history (order_id, status, note, actor_id)
  values (v_order.id, 'confirmed', 'Demo gateway payment completed', v_uid);

  perform public.insert_order_notification(v_order, 'confirmed');

  return v_order;
end;
$$;

create or replace function public.record_simulated_gateway_failure(
  p_order_id uuid,
  p_provider public.payment_method,
  p_cancelled boolean
)
returns public.orders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_order public.orders%rowtype;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  if p_provider not in ('razorpay'::public.payment_method, 'cashfree'::public.payment_method) then
    raise exception 'INVALID_PAYMENT_METHOD' using errcode = '22023';
  end if;

  select * into v_order
    from public.orders
   where id = p_order_id
     and user_id = v_uid
   for update;

  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_order.order_status <> 'pending_payment' then
    raise exception 'INVALID_TRANSITION' using errcode = 'P0001';
  end if;

  update public.orders
     set payment_method = p_provider,
         payment_status = case
           when p_cancelled then 'pending'::public.payment_status
           else 'failed'::public.payment_status
         end,
         updated_at = now()
   where id = v_order.id
   returning * into v_order;

  return v_order;
end;
$$;

-- ---------------------------------------------------------------------------
-- refund_order (admin completes a refund)
-- ---------------------------------------------------------------------------
create or replace function public.refund_order(
  p_order_id uuid,
  p_reason text
)
returns public.orders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if v_reason is null then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_order.payment_status not in ('paid', 'refund_pending') then
    raise exception 'REFUND_NOT_ALLOWED'
      using errcode = 'P0001',
            hint = 'This order is not eligible for a refund.';
  end if;

  if v_order.order_status not in ('cancelled', 'delivered') then
    raise exception 'REFUND_NOT_ALLOWED'
      using errcode = 'P0001',
            hint = 'Refunds are only available for cancelled or delivered orders.';
  end if;

  update public.orders
     set payment_status = 'refunded', updated_at = now()
   where id = v_order.id
   returning * into v_order;

  insert into public.order_status_history (order_id, status, note, actor_id)
  values (v_order.id, v_order.order_status, 'Refund processed: ' || v_reason, auth.uid());

  insert into public.notifications (user_id, type, title, message, order_id)
  values (
    v_order.user_id,
    'refund_initiated',
    'Refund initiated',
    'Refund initiated for order #' || v_order.order_number ||
      '. It will be processed within 5–7 business days.',
    v_order.id
  );

  return v_order;
end;
$$;

-- ---------------------------------------------------------------------------
-- mark_payout (admin marks delivered, hold-cleared items as paid)
-- ---------------------------------------------------------------------------
create or replace function public.mark_payout(
  p_seller_id uuid,
  p_order_ids uuid[],
  p_reference text,
  p_paid_at timestamptz
)
returns public.payouts
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hold_days int;
  v_payout public.payouts%rowtype;
  v_amount int := 0;
  v_item_count int := 0;
  v_order_ids uuid[];
  v_reference text := nullif(btrim(coalesce(p_reference, '')), '');
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if p_seller_id is null or not exists (select 1 from public.sellers where id = p_seller_id) then
    raise exception 'SELLER_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_reference is null then
    raise exception 'REFERENCE_REQUIRED' using errcode = '22023';
  end if;

  if p_paid_at is null then
    raise exception 'PAID_AT_REQUIRED' using errcode = '22023';
  end if;

  if p_order_ids is null or cardinality(p_order_ids) = 0 then
    raise exception 'NO_ORDERS_SELECTED' using errcode = '22023';
  end if;

  select payout_hold_days into v_hold_days from public.store_settings where id = 1;
  v_hold_days := coalesce(v_hold_days, 7);

  -- Every selected order must be delivered and past its hold period.
  if exists (
    select 1
      from public.orders o
     where o.id = any(p_order_ids)
       and (
         o.order_status <> 'delivered'
         or coalesce(
              (select h.created_at
                 from public.order_status_history h
                where h.order_id = o.id and h.status = 'delivered'
                order by h.created_at desc
                limit 1),
              o.updated_at
            ) + make_interval(days => v_hold_days) > now()
       )
  ) then
    raise exception 'PAYOUT_NOT_ELIGIBLE'
      using errcode = 'P0001',
            hint = 'One or more selected orders are still in their payout hold period.';
  end if;

  -- Lock only this seller's unpaid items.
  perform 1
    from public.order_items oi
   where oi.seller_id = p_seller_id
     and oi.order_id = any(p_order_ids)
     and oi.payout_status = 'pending'
   order by oi.id
   for update;

  select coalesce(sum(oi.seller_earning), 0)::int,
         count(*)::int,
         array_agg(distinct oi.order_id)
    into v_amount, v_item_count, v_order_ids
    from public.order_items oi
   where oi.seller_id = p_seller_id
     and oi.order_id = any(p_order_ids)
     and oi.payout_status = 'pending';

  if v_item_count = 0 or v_amount <= 0 then
    raise exception 'NO_PAYOUT_AMOUNT'
      using errcode = 'P0001',
            hint = 'There is no unpaid eligible amount for this seller.';
  end if;

  insert into public.payouts (
    seller_id, amount, order_ids, reference, paid_at, created_by
  )
  values (
    p_seller_id, v_amount, v_order_ids, v_reference, p_paid_at, auth.uid()
  )
  returning * into v_payout;

  update public.order_items
     set payout_status = 'paid', payout_id = v_payout.id
   where seller_id = p_seller_id
     and order_id = any(p_order_ids)
     and payout_status = 'pending';

  update public.orders o
     set payout_status = 'paid',
         updated_at = now()
   where o.id = any(v_order_ids)
     and not exists (
       select 1 from public.order_items oi
        where oi.order_id = o.id
          and oi.payout_status = 'pending'
     );

  return v_payout;
end;
$$;

-- ---------------------------------------------------------------------------
-- sync_cart / set_pending_order_payment_method
-- ---------------------------------------------------------------------------
create or replace function public.sync_cart(p_items jsonb)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_product_id uuid;
  v_qty int;
  v_stock int;
  v_kept uuid[] := '{}';
  v_count int := 0;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_CART' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    begin
      v_product_id := (v_item ->> 'product_id')::uuid;
      v_qty := greatest(1, least(10, coalesce((v_item ->> 'quantity')::int, 1)));
    exception when others then
      continue;
    end;

    select stock into v_stock
      from public.products
     where id = v_product_id
       and status = 'active'::public.product_status;

    if found and v_stock > 0 then
      -- Never persist a quantity above live stock or the 10-unit cart cap.
      v_qty := least(v_qty, v_stock, 10);
      insert into public.cart_items (user_id, product_id, quantity)
      values (v_uid, v_product_id, v_qty)
      on conflict (user_id, product_id) do update
        set quantity = excluded.quantity,
            updated_at = now();
      v_kept := array_append(v_kept, v_product_id);
      v_count := v_count + 1;
    end if;
  end loop;

  delete from public.cart_items
   where user_id = v_uid
     and not (product_id = any(v_kept));

  return v_count;
end;
$$;

create or replace function public.set_pending_order_payment_method(
  p_order_id uuid,
  p_payment_method public.payment_method
)
returns public.orders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_order public.orders%rowtype;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  select * into v_order
    from public.orders
   where id = p_order_id
     and user_id = v_uid
   for update;

  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_order.order_status <> 'pending_payment' then
    raise exception 'INVALID_TRANSITION'
      using errcode = 'P0001',
            hint = 'The payment method can only change before payment starts.';
  end if;

  update public.orders
     set payment_method = p_payment_method, updated_at = now()
   where id = v_order.id
   returning * into v_order;

  return v_order;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges: only the thin server actions need these RPCs.
-- ---------------------------------------------------------------------------
revoke execute on function public.format_inr_indian(bigint) from public, anon, authenticated;
revoke execute on function public.notification_for_status(public.order_status, text, integer, text) from public, anon, authenticated;
revoke execute on function public.insert_order_notification(public.orders, public.order_status, text) from public, anon, authenticated;
revoke execute on function public.guard_address_write() from public, anon, authenticated;
revoke execute on function public.promote_default_address() from public, anon, authenticated;
revoke execute on function public.next_order_number() from public, anon, authenticated;

revoke execute on function public.create_order(jsonb, uuid, public.payment_method, text) from public, anon;
revoke execute on function public.submit_payment_reference(uuid, text) from public, anon;
revoke execute on function public.update_order_status(uuid, public.order_status, text, text, text, text, text, text) from public, anon;
revoke execute on function public.refund_order(uuid, text) from public, anon;
revoke execute on function public.mark_payout(uuid, uuid[], text, timestamptz) from public, anon;
revoke execute on function public.confirm_simulated_gateway_payment(uuid, public.payment_method) from public, anon;
revoke execute on function public.record_simulated_gateway_failure(uuid, public.payment_method, boolean) from public, anon;
revoke execute on function public.sync_cart(jsonb) from public, anon;
revoke execute on function public.set_pending_order_payment_method(uuid, public.payment_method) from public, anon;
revoke execute on function public.enforce_rate_limit(text, integer, interval) from public, anon, authenticated;

grant execute on function public.create_order(jsonb, uuid, public.payment_method, text) to authenticated;
grant execute on function public.submit_payment_reference(uuid, text) to authenticated;
grant execute on function public.update_order_status(uuid, public.order_status, text, text, text, text, text, text) to authenticated;
grant execute on function public.refund_order(uuid, text) to authenticated;
grant execute on function public.mark_payout(uuid, uuid[], text, timestamptz) to authenticated;
grant execute on function public.confirm_simulated_gateway_payment(uuid, public.payment_method) to authenticated;
grant execute on function public.record_simulated_gateway_failure(uuid, public.payment_method, boolean) to authenticated;
grant execute on function public.sync_cart(jsonb) to authenticated;
grant execute on function public.set_pending_order_payment_method(uuid, public.payment_method) to authenticated;
