-- ===========================================================================
-- Craftly — order engine proof checks (Phase 8B)
-- ===========================================================================
-- Run AFTER:
--   20261206000001_initial_schema.sql
--   20261206000002_rls_policies.sql
--   20261206000003_commerce_schema.sql
--   20261206000004_commerce_rls.sql
--   seed.sql
--
-- Run in the Supabase SQL editor or `psql` as the project owner. Each actor
-- section sets simulated JWT claims and `set local role authenticated`, so the
-- engine runs exactly the way PostgREST runs it; then it switches back to the
-- owner for assertions against the private tables (orders, order_items and
-- order_status_history are not readable by clients — that isolation proof
-- lives in commerce_rls_checks.sql).
--
-- Companion to src/lib/__tests__/phase8b.test.mjs: the commission cases in
-- section 1 are the same hard-coded inputs, so a disagreement between the SQL
-- engine and the TypeScript money utility fails one of the two scripts.
--
-- Covers:
--    1. commission parity with src/lib/orderMath.ts
--    2. create_order: totals, snapshots, stock, history, notification
--    3. idempotency (one order per key, stock charged once)
--    4. stale price / out of stock / oversell rejection
--    5. status transitions and role rules (customer / seller / admin)
--    6. manual UPI reference submission (UTR validation + replay)
--    7. payout eligibility, hold period and item linking
--    8. refund flow (paid + cancelled -> refund_pending -> refunded)
--    9. verified-purchase review rules
--   10. cart sync clamping to live stock
--   11. per-user rate limiting on sensitive functions
--
-- Everything runs inside begin; ... rollback; so no data is changed.
-- Expected output: "PASS: order engine checks completed".
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- Fixtures (written as the owner, before any role switch)
-- ---------------------------------------------------------------------------
-- Two customers, two sellers and one admin. The auth trigger creates the
-- matching profiles and resolves the roles from admin_emails / sellers.email.
insert into auth.users
  (id, aud, role, email, email_confirmed_at,
   raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000021', 'authenticated', 'authenticated',
   'engine.customer.a@example.com', now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"Engine Customer A"}'::jsonb, now(), now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000022', 'authenticated', 'authenticated',
   'engine.customer.b@example.com', now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"Engine Customer B"}'::jsonb, now(), now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000023', 'authenticated', 'authenticated',
   'meera@studio.in', now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"Meera Engine"}'::jsonb, now(), now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000024', 'authenticated', 'authenticated',
   'priya@mittikala.in', now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"Priya Engine"}'::jsonb, now(), now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000025', 'authenticated', 'authenticated',
   'admin@craftly.in', now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"Engine Admin"}'::jsonb, now(), now());

update public.sellers
   set profile_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000023'
 where id = '11111111-1111-4111-8111-000000000001';

update public.sellers
   set profile_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000024'
 where id = '11111111-1111-4111-8111-000000000003';

do $$
begin
  if (select role from public.profiles
       where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000025') <> 'admin' then
    raise exception 'FAIL: admin@craftly.in was not resolved to the admin role '
                   '(is it still in admin_emails?)';
  end if;
  if (select role from public.profiles
       where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000023') <> 'seller'
     or (select role from public.profiles
         where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000024') <> 'seller' then
    raise exception 'FAIL: seeded seller emails were not resolved to seller roles';
  end if;
  if (select role from public.profiles
       where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000021') <> 'customer' then
    raise exception 'FAIL: a plain sign-in should create a customer profile';
  end if;
end $$;

insert into public.addresses
  (id, user_id, full_name, phone, pincode, address_line1, address_line2,
   city, state, type, is_default)
values
  ('eeeeeeee-eeee-4eee-8eee-000000000031',
   'aaaaaaaa-aaaa-4aaa-8aaa-000000000021',
   'Engine Customer A', '9876500021', '411001', '1 Engine Street',
   'Phase 2', 'Pune', 'Maharashtra', 'home', true),
  ('eeeeeeee-eeee-4eee-8eee-000000000032',
   'aaaaaaaa-aaaa-4aaa-8aaa-000000000022',
   'Engine Customer B', '9876500022', '560001', '2 Engine Street',
   'Indiranagar', 'Bengaluru', 'Karnataka', 'home', true);

-- Controlled stock so the assertions below are exact.
-- Product 1  (Meera Studio,  seller 001) ₹1299 / MRP ₹1799
-- Product 11 (Mitti Kala,    seller 003) ₹949
-- Product 16 (Mitti Kala,    seller 003) ₹399  -> oversell candidate
update public.products set stock = 12
 where id = '33333333-3333-4333-8333-000000000001';
update public.products set stock = 1
 where id = '33333333-3333-4333-8333-000000000016';

-- Fixture orders (owner-written, exactly like the seeded demo orders).
--   O_OLD  delivered 10 days ago -> payout eligible (hold is 7 days)
--   O_REC  delivered  2 days ago -> still inside the hold period
--   O_SHP  shipped               -> not delivered yet; owned by seller 003 only
--   O_REF  paid + confirmed      -> used for the refund flow
--   O_STR  pending, owned by customer B -> target for a stranger's cancel attempt
insert into public.orders
  (id, order_number, user_id, customer_name, customer_email, customer_phone,
   shipping_address, items_total, discount, delivery_fee, platform_fee,
   total_payable, commission_rate, commission_amount, seller_earning,
   payment_method, payment_status, order_status, idempotency_key, created_at)
values
  ('cccccccc-cccc-4ccc-8ccc-000000000031', 'CR-2026-9801',
   'aaaaaaaa-aaaa-4aaa-8aaa-000000000021', 'Engine Customer A',
   'engine.customer.a@example.com', '9876500021',
   '{"fullName":"Engine Customer A","phone":"9876500021","pincode":"411001","addressLine1":"1 Engine Street","city":"Pune","state":"Maharashtra","type":"home"}'::jsonb,
   949, 0, 0, 0, 949, 0.1000, 95, 854,
   'manual_upi', 'paid', 'delivered', 'engine-fixture-old', now() - interval '14 days'),
  ('cccccccc-cccc-4ccc-8ccc-000000000032', 'CR-2026-9802',
   'aaaaaaaa-aaaa-4aaa-8aaa-000000000021', 'Engine Customer A',
   'engine.customer.a@example.com', '9876500021',
   '{"fullName":"Engine Customer A","phone":"9876500021","pincode":"411001","addressLine1":"1 Engine Street","city":"Pune","state":"Maharashtra","type":"home"}'::jsonb,
   949, 0, 0, 0, 949, 0.1000, 95, 854,
   'manual_upi', 'paid', 'delivered', 'engine-fixture-recent', now() - interval '5 days'),
  ('cccccccc-cccc-4ccc-8ccc-000000000033', 'CR-2026-9803',
   'aaaaaaaa-aaaa-4aaa-8aaa-000000000021', 'Engine Customer A',
   'engine.customer.a@example.com', '9876500021',
   '{"fullName":"Engine Customer A","phone":"9876500021","pincode":"411001","addressLine1":"1 Engine Street","city":"Pune","state":"Maharashtra","type":"home"}'::jsonb,
   949, 0, 0, 0, 949, 0.1000, 95, 854,
   'manual_upi', 'paid', 'shipped', 'engine-fixture-shipped', now() - interval '5 days'),
  ('cccccccc-cccc-4ccc-8ccc-000000000034', 'CR-2026-9804',
   'aaaaaaaa-aaaa-4aaa-8aaa-000000000021', 'Engine Customer A',
   'engine.customer.a@example.com', '9876500021',
   '{"fullName":"Engine Customer A","phone":"9876500021","pincode":"411001","addressLine1":"1 Engine Street","city":"Pune","state":"Maharashtra","type":"home"}'::jsonb,
   1299, 0, 0, 0, 1299, 0.1000, 130, 1169,
   'manual_upi', 'paid', 'confirmed', 'engine-fixture-refund', now() - interval '6 days'),
  ('cccccccc-cccc-4ccc-8ccc-000000000035', 'CR-2026-9805',
   'aaaaaaaa-aaaa-4aaa-8aaa-000000000022', 'Engine Customer B',
   'engine.customer.b@example.com', '9876500022',
   '{"fullName":"Engine Customer B","phone":"9876500022","pincode":"560001","addressLine1":"2 Engine Street","city":"Bengaluru","state":"Karnataka","type":"home"}'::jsonb,
   800, 0, 60, 0, 860, 0.1000, 80, 720,
   'manual_upi', 'pending', 'pending_payment', 'engine-fixture-stranger', now());

insert into public.order_items
  (order_id, product_id, seller_id, seller_name, title, image,
   unit_price, mrp, quantity, item_total, commission_rate,
   platform_commission, seller_earning)
values
  ('cccccccc-cccc-4ccc-8ccc-000000000031',
   '33333333-3333-4333-8333-000000000011',
   '11111111-1111-4111-8111-000000000003', 'Mitti Kala Arts',
   'Botanical Monstera Terracotta Relief Wall Tile', 'default',
   949, 1350, 1, 949, 0.1000, 95, 854),
  ('cccccccc-cccc-4ccc-8ccc-000000000032',
   '33333333-3333-4333-8333-000000000011',
   '11111111-1111-4111-8111-000000000003', 'Mitti Kala Arts',
   'Botanical Monstera Terracotta Relief Wall Tile', 'default',
   949, 1350, 1, 949, 0.1000, 95, 854),
  ('cccccccc-cccc-4ccc-8ccc-000000000033',
   '33333333-3333-4333-8333-000000000011',
   '11111111-1111-4111-8111-000000000003', 'Mitti Kala Arts',
   'Botanical Monstera Terracotta Relief Wall Tile', 'default',
   949, 1350, 1, 949, 0.1000, 95, 854),
  ('cccccccc-cccc-4ccc-8ccc-000000000034',
   '33333333-3333-4333-8333-000000000001',
   '11111111-1111-4111-8111-000000000001', 'Meera Studio',
   'Everlasting Crepe Paper Peony Bouquet (Set of 3)', 'default',
   1299, 1799, 1, 1299, 0.1000, 130, 1169);

-- The refund fixture holds one unit of stock, exactly like create_order does.
update public.products set stock = stock - 1
 where id = '33333333-3333-4333-8333-000000000001';

insert into public.order_status_history (order_id, status, note, created_at) values
  ('cccccccc-cccc-4ccc-8ccc-000000000031', 'pending_payment', 'fixture', now() - interval '14 days'),
  ('cccccccc-cccc-4ccc-8ccc-000000000031', 'confirmed', 'fixture', now() - interval '13 days'),
  ('cccccccc-cccc-4ccc-8ccc-000000000031', 'delivered', 'fixture', now() - interval '10 days'),
  ('cccccccc-cccc-4ccc-8ccc-000000000032', 'pending_payment', 'fixture', now() - interval '5 days'),
  ('cccccccc-cccc-4ccc-8ccc-000000000032', 'confirmed', 'fixture', now() - interval '4 days'),
  ('cccccccc-cccc-4ccc-8ccc-000000000032', 'delivered', 'fixture', now() - interval '2 days'),
  ('cccccccc-cccc-4ccc-8ccc-000000000033', 'pending_payment', 'fixture', now() - interval '5 days'),
  ('cccccccc-cccc-4ccc-8ccc-000000000033', 'confirmed', 'fixture', now() - interval '4 days'),
  ('cccccccc-cccc-4ccc-8ccc-000000000033', 'packed', 'fixture', now() - interval '3 days'),
  ('cccccccc-cccc-4ccc-8ccc-000000000033', 'shipped', 'fixture', now() - interval '1 day'),
  ('cccccccc-cccc-4ccc-8ccc-000000000034', 'pending_payment', 'fixture', now() - interval '6 days'),
  ('cccccccc-cccc-4ccc-8ccc-000000000034', 'confirmed', 'fixture', now() - interval '5 days');

-- ---------------------------------------------------------------------------
-- 1. Commission parity with the TypeScript utility
--    Same cases as src/lib/__tests__/phase8b.test.mjs — keep both in sync.
-- ---------------------------------------------------------------------------
do $$
declare
  v record;
  v_actual integer;
begin
  for v in
    select * from (values
      (499,    0.1000::numeric, 50),
      (999,    0.1000::numeric, 100),
      (1499,   0.1000::numeric, 150),
      (1000,   0.1000::numeric, 100),
      (1,      0.1000::numeric, 0),
      (100,    0.0500::numeric, 5),
      (1510,   0.1500::numeric, 227),  -- exact 226.5 rounds up
      (1525,   0.1800::numeric, 275),  -- exact 274.5 rounds up
      (12345,  0.1300::numeric, 1605),
      (5000,   0.0003::numeric, 2),
      (9999,   0.5000::numeric, 5000)
    ) as t(amount, rate, expected)
  loop
    v_actual := round(v.amount * v.rate)::int;
    if v_actual <> v.expected then
      raise exception 'FAIL: commission for % @ % = % (expected %)',
        v.amount, v.rate, v_actual, v.expected;
    end if;
    if v.amount - v_actual < 0 then
      raise exception 'FAIL: negative seller earning for %', v.amount;
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 2-3. create_order: totals, snapshots, stock, history, notification,
--      then the idempotent replay of the same key.
-- ---------------------------------------------------------------------------
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000021","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000021',
  true
);
set local role authenticated;

do $$
declare
  v_order public.orders%rowtype;
  v_replay public.orders%rowtype;
  v_settings public.store_settings%rowtype;
  v_items integer;
  v_expected_delivery integer;
  v_expected_commission integer;
  v_n integer;
begin
  select * into v_settings from public.store_settings where id = 1;

  -- Seed values: threshold 999, flat fee 60, platform fee 0, commission 10%.
  v_items := 2 * 1299; -- price is re-read from products inside create_order
  v_expected_delivery := case
    when v_items >= v_settings.free_delivery_threshold then 0
    else v_settings.flat_delivery_fee
  end;
  v_expected_commission := round(v_items * v_settings.commission_rate)::int;

  v_order := public.create_order(
    '[{"product_id":"33333333-3333-4333-8333-000000000001","quantity":2,"expected_unit_price":1299}]'::jsonb,
    'eeeeeeee-eeee-4eee-8eee-000000000031'::uuid,
    'manual_upi'::public.payment_method,
    'engine-check-main-01'
  );

  if v_order.order_number !~ '^CR-[0-9]{4}-[0-9]{4}$' then
    raise exception 'FAIL: order number "%" is not CR-YYYY-NNNN', v_order.order_number;
  end if;
  if v_order.items_total <> v_items
     or v_order.discount <> 1000
     or v_order.delivery_fee <> v_expected_delivery
     or v_order.platform_fee <> v_settings.platform_fee
     or v_order.total_payable <> v_items + v_expected_delivery + v_settings.platform_fee
     or v_order.commission_amount <> v_expected_commission
     or v_order.seller_earning <> v_items - v_expected_commission then
    raise exception 'FAIL: unexpected totals (items %, discount %, delivery %, total %, commission %, earning %)',
      v_order.items_total, v_order.discount, v_order.delivery_fee,
      v_order.total_payable, v_order.commission_amount, v_order.seller_earning;
  end if;
  if v_order.order_status <> 'pending_payment'::public.order_status
     or v_order.payment_status <> 'pending'::public.payment_status
     or v_order.payment_method <> 'manual_upi'::public.payment_method then
    raise exception 'FAIL: a new order must start pending_payment / pending';
  end if;
  if v_order.shipping_address ->> 'fullName' <> 'Engine Customer A'
     or v_order.shipping_address ->> 'pincode' <> '411001'
     or v_order.shipping_address ->> 'addressLine1' <> '1 Engine Street' then
    raise exception 'FAIL: shipping address snapshot was not copied from the address';
  end if;

  -- Stock was decremented exactly once (12 initial - 1 refund fixture - 2).
  select stock into v_n from public.products
   where id = '33333333-3333-4333-8333-000000000001';
  if v_n <> 9 then
    raise exception 'FAIL: stock after checkout is % (expected 9)', v_n;
  end if;

  -- First status row plus the customer notification (views the customer can
  -- actually read; order_items is owner-only and checked below).
  select count(*) into v_n from public.customer_order_history
   where order_id = v_order.id and status = 'pending_payment';
  if v_n <> 1 then
    raise exception 'FAIL: create_order wrote % pending_payment history rows', v_n;
  end if;
  select count(*) into v_n from public.notifications
   where order_id = v_order.id and user_id = auth.uid()
     and type = 'order_placed';
  if v_n <> 1 then
    raise exception 'FAIL: create_order wrote % order_placed notifications', v_n;
  end if;

  -- Idempotent replay: the same key returns the same order and charges nothing
  -- twice. The cart itself is never touched here (the client clears it through
  -- sync_cart when the order reaches confirmed / payment_verification).
  v_replay := public.create_order(
    '[{"product_id":"33333333-3333-4333-8333-000000000001","quantity":2,"expected_unit_price":1299}]'::jsonb,
    'eeeeeeee-eeee-4eee-8eee-000000000031'::uuid,
    'manual_upi'::public.payment_method,
    'engine-check-main-01'
  );
  if v_replay.id <> v_order.id or v_replay.order_number <> v_order.order_number then
    raise exception 'FAIL: the idempotency key created a second order';
  end if;

  select stock into v_n from public.products
   where id = '33333333-3333-4333-8333-000000000001';
  if v_n <> 9 then
    raise exception 'FAIL: a replayed checkout decremented stock again (%)', v_n;
  end if;

  select count(*) into v_n from public.customer_order_history
   where order_id = v_order.id;
  if v_n <> 1 then
    raise exception 'FAIL: a replayed checkout added history rows (%)', v_n;
  end if;
end $$;

-- 4a. A stale expected price is rejected and nothing is written.
do $$
declare
  blocked boolean := false;
  v_n integer;
begin
  begin
    perform public.create_order(
      '[{"product_id":"33333333-3333-4333-8333-000000000001","quantity":1,"expected_unit_price":999}]'::jsonb,
      'eeeeeeee-eeee-4eee-8eee-000000000031'::uuid,
      'manual_upi'::public.payment_method,
      'engine-check-price-01'
    );
  exception when others then
    blocked := true;
    if sqlerrm not like '%PRICE_CHANGED%' then
      raise exception 'FAIL: expected PRICE_CHANGED, got %', sqlerrm;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: a stale cart price was accepted';
  end if;

  select stock into v_n from public.products
   where id = '33333333-3333-4333-8333-000000000001';
  if v_n <> 9 then
    raise exception 'FAIL: a rejected checkout changed stock (%)', v_n;
  end if;
end $$;

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);

-- Owner-only assertion: the immutable item snapshot freezes price, commission
-- and earning on the row (order_items is not readable by clients).
do $$
declare
  v_id uuid;
  v_n integer;
  v_gross integer;
  v_comm integer;
  v_earn integer;
begin
  select id into v_id from public.orders
   where idempotency_key = 'engine-check-main-01';

  select count(*), coalesce(sum(item_total), 0),
         coalesce(sum(platform_commission), 0), coalesce(sum(seller_earning), 0)
    into v_n, v_gross, v_comm, v_earn
    from public.order_items
   where order_id = v_id;

  if v_n <> 1 or v_gross <> 2598 or v_comm <> 260 or v_earn <> 2338 then
    raise exception 'FAIL: item snapshot expected 1 row / 2598 / 260 / 2338, got % / % / % / %',
      v_n, v_gross, v_comm, v_earn;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4b. Oversell: the last unit can only be sold once.
-- ---------------------------------------------------------------------------
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000022","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000022',
  true
);
set local role authenticated;

do $$
declare
  v_order public.orders%rowtype;
  blocked boolean := false;
  v_n integer;
begin
  v_order := public.create_order(
    '[{"product_id":"33333333-3333-4333-8333-000000000016","quantity":1,"expected_unit_price":399}]'::jsonb,
    'eeeeeeee-eeee-4eee-8eee-000000000032'::uuid,
    'manual_upi'::public.payment_method,
    'engine-check-oversell-01'
  );
  -- 399 below the 999 threshold -> flat 60 delivery, platform fee 0.
  if v_order.total_payable <> 459
     or v_order.commission_amount <> 40
     or v_order.seller_earning <> 359 then
    raise exception 'FAIL: oversell order money wrong (total %, commission %, earning %)',
      v_order.total_payable, v_order.commission_amount, v_order.seller_earning;
  end if;

  begin
    perform public.create_order(
      '[{"product_id":"33333333-3333-4333-8333-000000000016","quantity":1,"expected_unit_price":399}]'::jsonb,
      'eeeeeeee-eeee-4eee-8eee-000000000032'::uuid,
      'manual_upi'::public.payment_method,
      'engine-check-oversell-02'
    );
  exception when others then
    blocked := true;
    if sqlerrm not like '%OUT_OF_STOCK%' then
      raise exception 'FAIL: expected OUT_OF_STOCK, got %', sqlerrm;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: two checkouts sold the last unit twice';
  end if;

  select stock into v_n from public.products
   where id = '33333333-3333-4333-8333-000000000016';
  if v_n <> 0 then
    raise exception 'FAIL: stock after the oversell attempt is % (expected 0)', v_n;
  end if;

  select count(*) into v_n from public.customer_orders
   where id = v_order.id
     and order_status = 'pending_payment'::public.order_status;
  if v_n <> 1 then
    raise exception 'FAIL: the failed checkout created an order too';
  end if;
end $$;

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);

-- ---------------------------------------------------------------------------
-- 6. Manual UPI reference: 12-digit UTR, idempotent on a repeat.
-- ---------------------------------------------------------------------------
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000022","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000022',
  true
);
set local role authenticated;

do $$
declare
  v_id uuid;
  v_order public.orders%rowtype;
  v_replay public.orders%rowtype;
  blocked boolean := false;
  v_n integer;
begin
  select id into v_id from public.customer_orders
   where idempotency_key = 'engine-check-oversell-01';
  if v_id is null then
    raise exception 'FAIL: the oversell order is missing from the customer view';
  end if;

  begin
    perform public.submit_payment_reference(
      p_order_id => v_id, p_utr => '12345'
    );
  exception when others then
    blocked := true;
    if sqlerrm not like '%INVALID_UTR%' then
      raise exception 'FAIL: expected INVALID_UTR, got %', sqlerrm;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: a 5-digit UTR was accepted';
  end if;

  v_order := public.submit_payment_reference(
    p_order_id => v_id, p_utr => '987654321012'
  );
  if v_order.payment_status <> 'verification'::public.payment_status
     or v_order.order_status <> 'payment_verification'::public.order_status
     or v_order.payment_reference <> '987654321012' then
    raise exception 'FAIL: UTR submission did not move the order to verification';
  end if;

  select count(*) into v_n from public.customer_order_history
   where order_id = v_id and status = 'payment_verification';
  if v_n <> 1 then
    raise exception 'FAIL: UTR submission wrote % verification history rows', v_n;
  end if;

  -- Replaying the same UTR must not duplicate history or notifications.
  v_replay := public.submit_payment_reference(
    p_order_id => v_id, p_utr => '987654321012'
  );
  if v_replay.id <> v_order.id then
    raise exception 'FAIL: replaying a UTR created a different order';
  end if;
  select count(*) into v_n from public.customer_order_history
   where order_id = v_id and status = 'payment_verification';
  if v_n <> 1 then
    raise exception 'FAIL: a replayed UTR duplicated history rows (%)', v_n;
  end if;
end $$;

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);

-- ---------------------------------------------------------------------------
-- 5. Status transitions and role rules.
--    The transition table inside update_order_status mirrors
--    src/lib/orderStatus.ts exactly.
-- ---------------------------------------------------------------------------

-- Customer A must not touch customer B's order, even with the order id in hand.
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000021","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000021',
  true
);
set local role authenticated;

do $$
declare
  blocked boolean := false;
begin
  begin
    perform public.update_order_status(
      p_order_id => 'cccccccc-cccc-4ccc-8ccc-000000000035'::uuid,
      p_new_status => 'cancelled'::public.order_status
    );
  exception when others then
    blocked := true;
    if sqlerrm not like '%ORDER_NOT_FOUND%' then
      raise exception 'FAIL: expected ORDER_NOT_FOUND for a stranger, got %', sqlerrm;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: a customer changed someone else''s order';
  end if;

  -- The owner may only cancel, never confirm their own order.
  blocked := false;
  begin
    perform public.update_order_status(
      p_order_id => (select id from public.customer_orders
                      where idempotency_key = 'engine-check-main-01'),
      p_new_status => 'confirmed'::public.order_status
    );
  exception when others then
    blocked := true;
    if sqlerrm not like '%FORBIDDEN%' then
      raise exception 'FAIL: expected FORBIDDEN, got %', sqlerrm;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: a customer confirmed their own order';
  end if;
end $$;

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);

-- The paying customer cannot skip straight to delivered either.
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000022","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000022',
  true
);
set local role authenticated;

do $$
declare
  blocked boolean := false;
begin
  begin
    perform public.update_order_status(
      p_order_id => (select id from public.customer_orders
                      where idempotency_key = 'engine-check-oversell-01'),
      p_new_status => 'delivered'::public.order_status
    );
  exception when others then
    blocked := true;
    if sqlerrm not like '%FORBIDDEN%' then
      raise exception 'FAIL: expected FORBIDDEN, got %', sqlerrm;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: a customer moved their order to delivered';
  end if;

  -- Nor confirm it: customers never confirm payments.
  blocked := false;
  begin
    perform public.update_order_status(
      p_order_id => (select id from public.customer_orders
                      where idempotency_key = 'engine-check-oversell-01'),
      p_new_status => 'confirmed'::public.order_status
    );
  exception when others then
    blocked := true;
    if sqlerrm not like '%FORBIDDEN%' then
      raise exception 'FAIL: expected FORBIDDEN, got %', sqlerrm;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: a customer confirmed their own payment';
  end if;
end $$;

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);

-- The seller of the item may fulfil but never confirm a payment.
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000024","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000024',
  true
);
set local role authenticated;

do $$
declare
  blocked boolean := false;
begin
  begin
    perform public.update_order_status(
      p_order_id => (select id from public.seller_orders
                      where customer_email = 'engine.customer.b@example.com'),
      p_new_status => 'confirmed'::public.order_status
    );
  exception when others then
    blocked := true;
    if sqlerrm not like '%FORBIDDEN%' then
      raise exception 'FAIL: expected FORBIDDEN, got %', sqlerrm;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: a seller confirmed a payment';
  end if;
end $$;

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);

-- A seller with no item in the order cannot touch it at all (order id known).
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000023","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000023',
  true
);
set local role authenticated;

do $$
declare
  blocked boolean := false;
begin
  begin
    perform public.update_order_status(
      p_order_id => 'cccccccc-cccc-4ccc-8ccc-000000000033'::uuid,
      p_new_status => 'packed'::public.order_status
    );
  exception when others then
    blocked := true;
    if sqlerrm not like '%ORDER_NOT_FOUND%' then
      raise exception 'FAIL: expected ORDER_NOT_FOUND, got %', sqlerrm;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: a seller updated an order that has none of their items';
  end if;
end $$;

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);

-- Admin: invalid transitions and the payment-reference rule.
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000025","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000025',
  true
);
set local role authenticated;

do $$
declare
  v_id uuid;
  v_order public.orders%rowtype;
  blocked boolean := false;
begin
  select id into v_id from public.admin_orders
   where idempotency_key = 'engine-check-oversell-01';

  -- payment_verification -> delivered is not on the transition table.
  begin
    perform public.update_order_status(
      p_order_id => v_id,
      p_new_status => 'delivered'::public.order_status
    );
  exception when others then
    blocked := true;
    if sqlerrm not like '%INVALID_TRANSITION%' then
      raise exception 'FAIL: expected INVALID_TRANSITION, got %', sqlerrm;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: an invalid transition was accepted';
  end if;

  -- Confirming a manual UPI payment requires the reference.
  blocked := false;
  begin
    perform public.update_order_status(
      p_order_id => v_id,
      p_new_status => 'confirmed'::public.order_status
    );
  exception when others then
    blocked := true;
    if sqlerrm not like '%PAYMENT_REFERENCE_REQUIRED%' then
      raise exception 'FAIL: expected PAYMENT_REFERENCE_REQUIRED, got %', sqlerrm;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: a manual payment was confirmed without a reference';
  end if;

  v_order := public.update_order_status(
    p_order_id => v_id,
    p_new_status => 'confirmed'::public.order_status,
    p_payment_reference => 'ENG-UTR-0001'
  );
  if v_order.payment_status <> 'paid'::public.payment_status
     or v_order.payment_reference <> 'ENG-UTR-0001' then
    raise exception 'FAIL: confirming the payment did not mark it paid';
  end if;

  -- confirmed -> shipped skips packed: still an invalid transition.
  blocked := false;
  begin
    perform public.update_order_status(
      p_order_id => v_id,
      p_new_status => 'shipped'::public.order_status,
      p_courier => 'BlueDart',
      p_tracking_id => 'BD000000000'
    );
  exception when others then
    blocked := true;
    if sqlerrm not like '%INVALID_TRANSITION%' then
      raise exception 'FAIL: expected INVALID_TRANSITION, got %', sqlerrm;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: a confirmed order shipped without being packed';
  end if;
end $$;

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);

-- Seller fulfilment with tracking: packed -> shipped -> out_for_delivery ->
-- delivered, then the seller earnings view with the payout hold clock.
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000024","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000024',
  true
);
set local role authenticated;

do $$
declare
  v_id uuid;
  v_order public.orders%rowtype;
  blocked boolean := false;
  v_n integer;
begin
  -- The seller view has no idempotency_key column; customer B has exactly one
  -- order that contains seller 003's item.
  select id into v_id from public.seller_orders
   where customer_email = 'engine.customer.b@example.com';

  v_order := public.update_order_status(
    p_order_id => v_id,
    p_new_status => 'packed'::public.order_status
  );
  if v_order.order_status <> 'packed'::public.order_status then
    raise exception 'FAIL: the seller could not pack the order';
  end if;

  -- Shipping without a courier and tracking ID is refused.
  begin
    perform public.update_order_status(
      p_order_id => v_id,
      p_new_status => 'shipped'::public.order_status
    );
  exception when others then
    blocked := true;
    if sqlerrm not like '%TRACKING_REQUIRED%' then
      raise exception 'FAIL: expected TRACKING_REQUIRED, got %', sqlerrm;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: an order shipped without tracking details';
  end if;

  v_order := public.update_order_status(
    p_order_id => v_id,
    p_new_status => 'shipped'::public.order_status,
    p_courier => 'BlueDart',
    p_tracking_id => 'BD123456789',
    p_tracking_url => 'https://track.example.com/BD123456789'
  );
  if v_order.tracking ->> 'courier' <> 'BlueDart'
     or v_order.tracking ->> 'trackingId' <> 'BD123456789' then
    raise exception 'FAIL: tracking details were not stored';
  end if;

  perform public.update_order_status(
    p_order_id => v_id,
    p_new_status => 'out_for_delivery'::public.order_status
  );
  v_order := public.update_order_status(
    p_order_id => v_id,
    p_new_status => 'delivered'::public.order_status
  );
  if v_order.order_status <> 'delivered'::public.order_status then
    raise exception 'FAIL: the seller could not mark the order delivered';
  end if;

  -- The earnings view exposes their own delivered row with the hold clock.
  select count(*) into v_n from public.seller_earnings
   where order_id = v_id and seller_id <> '11111111-1111-4111-8111-000000000003';
  if v_n <> 0 then
    raise exception 'FAIL: a seller saw another seller''s earnings row';
  end if;

  select count(*) into v_n from public.seller_earnings
   where order_id = v_id and delivered_at is null;
  if v_n <> 0 then
    raise exception 'FAIL: delivered_at is missing from the seller earnings view';
  end if;

  select count(*) into v_n from public.seller_earnings
   where order_id = v_id and eligible = true;
  if v_n <> 0 then
    raise exception 'FAIL: a just-delivered order is already payout eligible';
  end if;
end $$;

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);

-- ---------------------------------------------------------------------------
-- Customer cancel: stock returns and the payment rule is respected.
-- ---------------------------------------------------------------------------
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000021","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000021',
  true
);
set local role authenticated;

do $$
declare
  v_order public.orders%rowtype;
begin
  v_order := public.update_order_status(
    p_order_id => (select id from public.customer_orders
                    where idempotency_key = 'engine-check-main-01'),
    p_new_status => 'cancelled'::public.order_status,
    p_reason => 'Changed my mind'
  );
  if v_order.order_status <> 'cancelled'::public.order_status then
    raise exception 'FAIL: a customer could not cancel their own order';
  end if;
  if v_order.payment_status <> 'pending'::public.payment_status then
    raise exception 'FAIL: an unpaid cancellation must not request a refund';
  end if;
  if v_order.cancellation_reason <> 'Changed my mind' then
    raise exception 'FAIL: the cancellation reason was not stored';
  end if;
end $$;

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);

do $$
declare
  v_n integer;
begin
  -- 12 initial - 1 refund fixture - 2 ordered = 9, then +2 restored on cancel.
  select stock into v_n from public.products
   where id = '33333333-3333-4333-8333-000000000001';
  if v_n <> 11 then
    raise exception 'FAIL: cancelled stock was not restored (%)', v_n;
  end if;

  select count(*) into v_n from public.notifications
   where type = 'order_cancelled'
     and order_id = (select id from public.orders
                      where idempotency_key = 'engine-check-main-01');
  if v_n <> 1 then
    raise exception 'FAIL: cancelling did not notify the customer (%)', v_n;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Admin refunds: paid + cancelled -> refund_pending -> refunded.
-- ---------------------------------------------------------------------------
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000025","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000025',
  true
);
set local role authenticated;

do $$
declare
  v_order public.orders%rowtype;
  blocked boolean := false;
begin
  v_order := public.update_order_status(
    p_order_id => 'cccccccc-cccc-4ccc-8ccc-000000000034'::uuid,
    p_new_status => 'cancelled'::public.order_status,
    p_reason => 'Customer requested a cancellation'
  );
  if v_order.payment_status <> 'refund_pending'::public.payment_status then
    raise exception 'FAIL: cancelling a paid order must request a refund (got %)',
      v_order.payment_status;
  end if;

  -- A refund without a reason is refused.
  begin
    perform public.refund_order(
      p_order_id => 'cccccccc-cccc-4ccc-8ccc-000000000034'::uuid,
      p_reason => '   '
    );
  exception when others then
    blocked := true;
    if sqlerrm not like '%REASON_REQUIRED%' then
      raise exception 'FAIL: expected REASON_REQUIRED, got %', sqlerrm;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: a refund was recorded without a reason';
  end if;

  v_order := public.refund_order(
    p_order_id => 'cccccccc-cccc-4ccc-8ccc-000000000034'::uuid,
    p_reason => 'UPI reversal completed'
  );
  if v_order.payment_status <> 'refunded'::public.payment_status then
    raise exception 'FAIL: the refund did not mark the order refunded';
  end if;

  -- Refunding twice is refused.
  blocked := false;
  begin
    perform public.refund_order(
      p_order_id => 'cccccccc-cccc-4ccc-8ccc-000000000034'::uuid,
      p_reason => 'again'
    );
  exception when others then
    blocked := true;
    if sqlerrm not like '%REFUND_NOT_ALLOWED%' then
      raise exception 'FAIL: expected REFUND_NOT_ALLOWED, got %', sqlerrm;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: an order was refunded twice';
  end if;
end $$;

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);

do $$
declare
  v_n integer;
begin
  select count(*) into v_n from public.notifications
   where type = 'refund_initiated'
     and order_id = 'cccccccc-cccc-4ccc-8ccc-000000000034';
  if v_n <> 1 then
    raise exception 'FAIL: the refund did not notify the customer (%)', v_n;
  end if;

  -- Cancelling released the reserved unit (11 + 1).
  select stock into v_n from public.products
   where id = '33333333-3333-4333-8333-000000000001';
  if v_n <> 12 then
    raise exception 'FAIL: the cancelled fixture did not restore stock (%)', v_n;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 7. Payouts: admin only, delivered orders only, past the hold period.
-- ---------------------------------------------------------------------------
-- A customer must not be able to mark a payout.
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000021","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000021',
  true
);
set local role authenticated;

do $$
declare
  blocked boolean := false;
begin
  begin
    perform public.mark_payout(
      p_seller_id => '11111111-1111-4111-8111-000000000003'::uuid,
      p_order_ids => array['cccccccc-cccc-4ccc-8ccc-000000000031']::uuid[],
      p_reference => 'HACK-1',
      p_paid_at => now()
    );
  exception when others then
    blocked := true;
    if sqlerrm not like '%FORBIDDEN%' then
      raise exception 'FAIL: expected FORBIDDEN, got %', sqlerrm;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: a customer created a payout';
  end if;
end $$;

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);

select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000025","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000025',
  true
);
set local role authenticated;

do $$
declare
  v_payout public.payouts%rowtype;
  blocked boolean := false;
  v_n integer;
begin
  -- Delivered 10 days ago with a 7 day hold -> eligible.
  v_payout := public.mark_payout(
    p_seller_id => '11111111-1111-4111-8111-000000000003'::uuid,
    p_order_ids => array['cccccccc-cccc-4ccc-8ccc-000000000031']::uuid[],
    p_reference => 'ENG-PAYOUT-001',
    p_paid_at => now()
  );
  if v_payout.amount <> 854 then
    raise exception 'FAIL: payout amount % (expected 854)', v_payout.amount;
  end if;

  select count(*) into v_n from public.admin_payouts where id = v_payout.id;
  if v_n <> 1 then
    raise exception 'FAIL: the payout is not visible to the admin';
  end if;

  -- Paying the same items twice is refused.
  begin
    perform public.mark_payout(
      p_seller_id => '11111111-1111-4111-8111-000000000003'::uuid,
      p_order_ids => array['cccccccc-cccc-4ccc-8ccc-000000000031']::uuid[],
      p_reference => 'ENG-PAYOUT-002',
      p_paid_at => now()
    );
  exception when others then
    blocked := true;
    if sqlerrm not like '%NO_PAYOUT_AMOUNT%' then
      raise exception 'FAIL: expected NO_PAYOUT_AMOUNT, got %', sqlerrm;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: already-paid items were paid out again';
  end if;

  -- Delivered 2 days ago -> still inside the hold period.
  blocked := false;
  begin
    perform public.mark_payout(
      p_seller_id => '11111111-1111-4111-8111-000000000003'::uuid,
      p_order_ids => array['cccccccc-cccc-4ccc-8ccc-000000000032']::uuid[],
      p_reference => 'ENG-PAYOUT-003',
      p_paid_at => now()
    );
  exception when others then
    blocked := true;
    if sqlerrm not like '%PAYOUT_NOT_ELIGIBLE%' then
      raise exception 'FAIL: expected PAYOUT_NOT_ELIGIBLE, got %', sqlerrm;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: an order inside the hold period was paid out';
  end if;

  -- Shipped but not delivered -> never eligible.
  blocked := false;
  begin
    perform public.mark_payout(
      p_seller_id => '11111111-1111-4111-8111-000000000003'::uuid,
      p_order_ids => array['cccccccc-cccc-4ccc-8ccc-000000000033']::uuid[],
      p_reference => 'ENG-PAYOUT-004',
      p_paid_at => now()
    );
  exception when others then
    blocked := true;
    if sqlerrm not like '%PAYOUT_NOT_ELIGIBLE%' then
      raise exception 'FAIL: expected PAYOUT_NOT_ELIGIBLE, got %', sqlerrm;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: an undelivered order was paid out';
  end if;
end $$;

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);

-- Owner-only assertion: the payout linked the seller's item rows exactly once.
do $$
declare
  v_id uuid;
  v_n integer;
  v_comm integer;
begin
  select id into v_id from public.payouts where reference = 'ENG-PAYOUT-001';
  if v_id is null then
    raise exception 'FAIL: ENG-PAYOUT-001 was not created';
  end if;

  select count(*), coalesce(sum(platform_commission), 0)
    into v_n, v_comm
    from public.order_items
   where payout_id = v_id and payout_status = 'paid';
  if v_n <> 1 or v_comm <> 95 then
    raise exception 'FAIL: payout did not link the item rows (% / %)', v_n, v_comm;
  end if;
end $$;

-- The seller sees only their own payout history.
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000024","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000024',
  true
);
set local role authenticated;

do $$
declare
  v_n integer;
begin
  select count(*) into v_n from public.seller_payouts
   where reference = 'ENG-PAYOUT-001';
  if v_n <> 1 then
    raise exception 'FAIL: the seller cannot see their own payout (%)', v_n;
  end if;
end $$;

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);

select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000023","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000023',
  true
);
set local role authenticated;

do $$
declare
  v_n integer;
begin
  select count(*) into v_n from public.seller_payouts
   where reference = 'ENG-PAYOUT-001';
  if v_n <> 0 then
    raise exception 'FAIL: a seller saw another seller''s payout';
  end if;
end $$;

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);

-- ---------------------------------------------------------------------------
-- 9. Verified-purchase reviews (INSERT policy + uniqueness).
-- ---------------------------------------------------------------------------
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000022","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000022',
  true
);
set local role authenticated;

do $$
declare
  v_order_id uuid;
  v_review_id uuid;
  blocked boolean := false;
begin
  select id into v_order_id from public.customer_orders
   where idempotency_key = 'engine-check-oversell-01';

  if not public.can_review_order_item(
    '33333333-3333-4333-8333-000000000016', v_order_id
  ) then
    raise exception 'FAIL: a delivered order item is not reviewable';
  end if;
  if public.can_review_order_item(
    '33333333-3333-4333-8333-000000000001', v_order_id
  ) then
    raise exception 'FAIL: a product that was not in the order is reviewable';
  end if;

  -- An unverified review is refused by the INSERT policy.
  begin
    insert into public.reviews
      (product_id, user_id, order_id, rating, title, comment, is_verified_purchase)
    values
      ('33333333-3333-4333-8333-000000000016',
       'aaaaaaaa-aaaa-4aaa-8aaa-000000000022', v_order_id, 5, 'Nope', 'x', false);
  exception when others then
    blocked := true;
    if sqlstate <> '42501' then
      raise exception 'FAIL: expected an RLS rejection, got % (%%)', sqlerrm, sqlstate;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: an unverified review was accepted';
  end if;

  insert into public.reviews
    (product_id, user_id, order_id, rating, title, comment, is_verified_purchase)
  values
    ('33333333-3333-4333-8333-000000000016',
     'aaaaaaaa-aaaa-4aaa-8aaa-000000000022', v_order_id, 5,
     'Lovely little tile', 'Exactly as pictured.', true)
  returning id into v_review_id;

  if not exists (
    select 1 from public.reviews
     where id = v_review_id
       and is_verified_purchase = true
       and author_name = 'Engine Customer B'
  ) then
    raise exception 'FAIL: the verified review was not stored with its author';
  end if;

  -- One review per (user, product, order).
  blocked := false;
  begin
    insert into public.reviews
      (product_id, user_id, order_id, rating, title, comment, is_verified_purchase)
    values
      ('33333333-3333-4333-8333-000000000016',
       'aaaaaaaa-aaaa-4aaa-8aaa-000000000022', v_order_id, 4, 'Again', 'x', true);
  exception when others then
    blocked := true;
    if sqlstate <> '23505' then
      raise exception 'FAIL: expected a duplicate-review error, got % (%%)', sqlerrm, sqlstate;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: the same order item was reviewed twice';
  end if;
end $$;

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);

-- Another customer cannot review an order that does not contain the product.
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000021","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000021',
  true
);
set local role authenticated;

do $$
declare
  blocked boolean := false;
begin
  begin
    insert into public.reviews
      (product_id, user_id, order_id, rating, title, comment, is_verified_purchase)
    values
      ('33333333-3333-4333-8333-000000000016',
       'aaaaaaaa-aaaa-4aaa-8aaa-000000000021',
       'cccccccc-cccc-4ccc-8ccc-000000000031', 5, 'Not mine', 'x', true);
  exception when others then
    blocked := true;
    if sqlstate <> '42501' then
      raise exception 'FAIL: expected an RLS rejection, got % (%%)', sqlerrm, sqlstate;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: a review was accepted for a product outside the order';
  end if;
end $$;

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);

-- ---------------------------------------------------------------------------
-- 10. Cart sync clamps to live stock and the 10-unit cap.
-- ---------------------------------------------------------------------------
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000021","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000021',
  true
);
set local role authenticated;

do $$
declare
  v_n integer;
begin
  select public.sync_cart(
    '[{"product_id":"33333333-3333-4333-8333-000000000001","quantity":99},
      {"product_id":"33333333-3333-4333-8333-000000000016","quantity":5},
      {"product_id":"not-a-uuid","quantity":2}]'::jsonb
  ) into v_n;
  if v_n <> 1 then
    raise exception 'FAIL: sync_cart kept % rows (expected only the in-stock product)', v_n;
  end if;

  select quantity into v_n from public.cart_items
   where user_id = auth.uid()
     and product_id = '33333333-3333-4333-8333-000000000001';
  if v_n <> 10 then
    raise exception 'FAIL: cart quantity was not clamped to 10 (got %)', v_n;
  end if;

  select count(*) into v_n from public.cart_items
   where user_id = auth.uid()
     and product_id = '33333333-3333-4333-8333-000000000016';
  if v_n <> 0 then
    raise exception 'FAIL: an out-of-stock product was kept in the cart';
  end if;
end $$;

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);

-- ---------------------------------------------------------------------------
-- 11. Rate limiting on sensitive functions (per user, per action).
-- ---------------------------------------------------------------------------
-- enforce_rate_limit is revoked from client roles; the owner keeps EXECUTE, so
-- this probe runs as the owner with customer A's simulated JWT claims.
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000021","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000021',
  true
);

do $$
declare
  i integer;
  blocked boolean := false;
begin
  for i in 1..3 loop
    perform public.enforce_rate_limit('engine_probe', 3, interval '10 minutes');
  end loop;

  begin
    perform public.enforce_rate_limit('engine_probe', 3, interval '10 minutes');
  exception when others then
    blocked := true;
    if sqlerrm not like '%RATE_LIMITED%' then
      raise exception 'FAIL: expected RATE_LIMITED, got %', sqlerrm;
    end if;
  end;
  if not blocked then
    raise exception 'FAIL: the rate limit did not trigger on the 4th attempt';
  end if;
end $$;

select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);

do $$
begin
  raise notice 'PASS: order engine checks completed';
end $$;

rollback;
