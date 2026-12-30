-- ---------------------------------------------------------------------------
-- Phase 8C: structured image storage for ImageKit
--
-- 1. products.images moves from text[] to jsonb: an ordered array of
--    {"url": ..., "fileId": ..., "alt": ...} objects (first entry = cover).
-- 2. categories/banners gain image_file_id next to their existing image_url so
--    deletes can be verified server-side against ImageKit.
-- 3. create_order is replaced because it reads products.images[1] as text.
-- 4. imagekit_auth_guard exposes the shared per-user rate limit for the
--    upload-credential route (enforce_rate_limit itself is not callable
--    directly by clients).
--
-- Safe to run on a database seeded by 001-004: existing text[] rows are
-- converted element-wise, so placeholder values ("art:...", local /images/...
-- paths) survive as plain urls with a null fileId.
-- ---------------------------------------------------------------------------

-- 1. Conversion helper: text[] -> jsonb asset array. -----------------------
create or replace function public.convert_images_to_assets(p_images text[])
returns jsonb
language plpgsql
immutable
as $$
declare
  v_result jsonb := '[]'::jsonb;
  v_item text;
begin
  if p_images is null then
    return '[]'::jsonb;
  end if;

  foreach v_item in array p_images
  loop
    if v_item is not null and length(btrim(v_item)) > 0 then
      v_result := v_result || jsonb_build_array(
        jsonb_build_object(
          'url', btrim(v_item),
          'fileId', null,
          'alt', null
        )
      );
    end if;
  end loop;

  return v_result;
end;
$$;

revoke execute on function public.convert_images_to_assets(text[]) from public, anon, authenticated;

-- 2. products.images: text[] -> jsonb. -------------------------------------
-- product_catalog reads products.images, and Postgres refuses to alter a
-- column a view depends on, so the view is dropped and recreated verbatim
-- from migration 001 (schema unchanged: images simply becomes jsonb).
drop view if exists public.product_catalog;

alter table public.products
  alter column images drop default;

alter table public.products
  alter column images type jsonb
  using public.convert_images_to_assets(images);

alter table public.products
  alter column images set default '[]'::jsonb;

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

-- 3. ImageKit file ids for single-image entities. --------------------------
alter table public.categories
  add column if not exists image_file_id text;

alter table public.banners
  add column if not exists image_file_id text;

comment on column public.products.images is
  'Ordered jsonb array of {url, fileId, alt}; first entry is the cover image.';
comment on column public.categories.image_file_id is
  'ImageKit file id for image_url; null for local placeholders.';
comment on column public.banners.image_file_id is
  'ImageKit file id for image_url; null for local placeholders.';

-- 4. create_order replacement (identical to migration 003 except the order
--    item image snapshot, which now reads the jsonb cover url). -------------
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
      -- jsonb cover image (Phase 8C); falls back for products with no images.
      coalesce(v_product.images -> 0 ->> 'url', 'default'),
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

-- 5. Per-user rate limit for upload credentials. ---------------------------
-- enforce_rate_limit is intentionally not callable by clients; this narrow
-- SECURITY DEFINER wrapper lets the signed-in-only auth route throttle
-- uploads without exposing the generic limiter over the REST API.
create or replace function public.imagekit_auth_guard()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  -- 60 credential requests per 10 minutes per user.
  perform public.enforce_rate_limit('imagekit_auth', 60, interval '10 minutes');
end;
$$;

revoke execute on function public.imagekit_auth_guard() from public, anon;
grant execute on function public.imagekit_auth_guard() to authenticated;
