-- ===========================================================================
-- Craftly commerce RLS proof checks
-- ===========================================================================
-- Run AFTER:
--   20261206000001_initial_schema.sql
--   20261206000002_rls_policies.sql
--   20261206000003_commerce_schema.sql
--   20261206000004_commerce_rls.sql
--   seed.sql
--
-- Run in the Supabase SQL editor or `psql` as the database owner. The script
-- simulates Supabase Auth with request.jwt.claims and `set local role
-- authenticated`, so every read/write goes through the real RLS policies and
-- view security. It runs in one transaction and rolls back, so no real data is
-- changed.
--
-- Proves:
--   1. cross-customer isolation (orders, items, history, addresses, cart,
--      wishlist, notifications);
--   2. no direct client writes to orders, order items or status history;
--   3. no cross-seller item, order or earnings access;
--   4. no commission / seller-earning columns leak through customer queries;
--   5. admin-only views stay empty for customers and sellers.
--
-- Expected output: "PASS: commerce RLS checks completed".
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- Fixtures: two customers, two linked sellers and one admin.
-- The auth trigger creates the matching profiles and resolves seller/admin
-- roles. Seller rows are pinned explicitly so the checks survive re-seeding.
-- ---------------------------------------------------------------------------
insert into auth.users
  (id, aud, role, email, email_confirmed_at,
   raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000011', 'authenticated', 'authenticated',
   'rls.shop.a@example.com', now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"Shop Customer A"}'::jsonb, now(), now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000012', 'authenticated', 'authenticated',
   'rls.shop.b@example.com', now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"Shop Customer B"}'::jsonb, now(), now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000013', 'authenticated', 'authenticated',
   'meera@studio.in', now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"Meera Commerce"}'::jsonb, now(), now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000014', 'authenticated', 'authenticated',
   'priya@mittikala.in', now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"Priya Commerce"}'::jsonb, now(), now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000015', 'authenticated', 'authenticated',
   'admin@craftly.in', now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"Commerce Admin"}'::jsonb, now(), now());

update public.sellers
   set profile_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000013'
 where id = '11111111-1111-4111-8111-000000000001';

update public.sellers
   set profile_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000014'
 where id = '11111111-1111-4111-8111-000000000003';

do $$
begin
  if (select role from public.profiles
       where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000015') <> 'admin' then
    raise exception 'FAIL: seed admin email admin@craftly.in is missing from admin_emails';
  end if;
  if (select role from public.profiles
       where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000013') <> 'seller'
     or (select role from public.profiles
          where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000014') <> 'seller' then
    raise exception 'FAIL: seeded seller emails were not resolved to seller roles';
  end if;
end $$;

-- Addresses / cart / wishlist / notifications (customer A).
insert into public.addresses
  (id, user_id, full_name, phone, pincode, address_line1, city, state, type, is_default)
values
  ('eeeeeeee-eeee-4eee-8eee-000000000001',
   'aaaaaaaa-aaaa-4aaa-8aaa-000000000011',
   'Shop Customer A', '9876500011', '411001', '1 RLS Street', 'Pune',
   'Maharashtra', 'home', true),
  ('eeeeeeee-eeee-4eee-8eee-000000000002',
   'aaaaaaaa-aaaa-4aaa-8aaa-000000000012',
   'Shop Customer B', '9876500012', '411002', '2 RLS Street', 'Pune',
   'Maharashtra', 'home', true);

insert into public.cart_items (user_id, product_id, quantity) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000011',
   '33333333-3333-4333-8333-000000000001', 2),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000012',
   '33333333-3333-4333-8333-000000000003', 1);

insert into public.wishlist_items (user_id, product_id) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000011',
   '33333333-3333-4333-8333-000000000002'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000012',
   '33333333-3333-4333-8333-000000000004');

-- Orders are written by the order engine, so fixtures are inserted as the
-- database owner. Money is whole INR and follows the TS commission formula:
-- commission = round(item_total * rate); earning = item_total - commission.
--
-- Order A (customer A): two items, one from Meera and one from Priya.
-- Order B (customer B): one Meera item.
-- Order D (customer B): one Priya item, used to prove seller isolation.
insert into public.orders
  (id, order_number, user_id, customer_name, customer_email, customer_phone,
   shipping_address, items_total, discount, delivery_fee, platform_fee,
   total_payable, commission_rate, commission_amount, seller_earning,
   payment_method, payment_status, order_status, idempotency_key, created_at)
values
  ('cccccccc-cccc-4ccc-8ccc-000000000001', 'CR-2026-9001',
   'aaaaaaaa-aaaa-4aaa-8aaa-000000000011', 'Shop Customer A',
   'rls.shop.a@example.com', '9876500011',
   '{"id":"eeeeeeee-eeee-4eee-8eee-000000000001","fullName":"Shop Customer A","phone":"9876500011","pincode":"411001","addressLine1":"1 RLS Street","city":"Pune","state":"Maharashtra","type":"home","isDefault":true}'::jsonb,
   5000, 0, 0, 0, 5000, 0.1300, 650, 4350,
   'manual_upi', 'paid', 'delivered', 'rls-fixture-A', now() - interval '12 days'),
  ('cccccccc-cccc-4ccc-8ccc-000000000002', 'CR-2026-9002',
   'aaaaaaaa-aaaa-4aaa-8aaa-000000000012', 'Shop Customer B',
   'rls.shop.b@example.com', '9876500012',
   '{"id":"eeeeeeee-eeee-4eee-8eee-000000000002","fullName":"Shop Customer B","phone":"9876500012","pincode":"411002","addressLine1":"2 RLS Street","city":"Pune","state":"Maharashtra","type":"home","isDefault":true}'::jsonb,
   800, 0, 0, 0, 800, 0.1000, 80, 720,
   'manual_upi', 'paid', 'delivered', 'rls-fixture-B', now() - interval '11 days'),
  ('cccccccc-cccc-4ccc-8ccc-000000000003', 'CR-2026-9003',
   'aaaaaaaa-aaaa-4aaa-8aaa-000000000012', 'Shop Customer B',
   'rls.shop.b@example.com', '9876500012',
   '{"id":"eeeeeeee-eeee-4eee-8eee-000000000002","fullName":"Shop Customer B","phone":"9876500012","pincode":"411002","addressLine1":"2 RLS Street","city":"Pune","state":"Maharashtra","type":"home","isDefault":true}'::jsonb,
   1500, 0, 0, 0, 1500, 0.1200, 180, 1320,
   'manual_upi', 'paid', 'delivered', 'rls-fixture-D', now() - interval '10 days');

insert into public.order_items
  (id, order_id, product_id, seller_id, seller_name, title, image,
   unit_price, mrp, quantity, item_total, commission_rate,
   platform_commission, seller_earning)
values
  ('dddddddd-dddd-4ddd-8ddd-000000000001',
   'cccccccc-cccc-4ccc-8ccc-000000000001',
   '33333333-3333-4333-8333-000000000001',
   '11111111-1111-4111-8111-000000000001', 'Meera Studio',
   'Everlasting Crepe Paper Peony Bouquet', 'default',
   1000, 1200, 2, 2000, 0.1000, 200, 1800),
  ('dddddddd-dddd-4ddd-8ddd-000000000002',
   'cccccccc-cccc-4ccc-8ccc-000000000001',
   '33333333-3333-4333-8333-000000000004',
   '11111111-1111-4111-8111-000000000003', 'Mitti Kala Arts',
   'Terracotta Earrings', 'default',
   3000, 3500, 1, 3000, 0.1500, 450, 2550),
  ('dddddddd-dddd-4ddd-8ddd-000000000003',
   'cccccccc-cccc-4ccc-8ccc-000000000002',
   '33333333-3333-4333-8333-000000000002',
   '11111111-1111-4111-8111-000000000001', 'Meera Studio',
   'Handmade Gifting Set', 'default',
   800, 1000, 1, 800, 0.1000, 80, 720),
  ('dddddddd-dddd-4ddd-8ddd-000000000004',
   'cccccccc-cccc-4ccc-8ccc-000000000003',
   '33333333-3333-4333-8333-000000000006',
   '11111111-1111-4111-8111-000000000003', 'Mitti Kala Arts',
   'Hand-painted Wall Art', 'default',
   1500, 1800, 1, 1500, 0.1200, 180, 1320);

insert into public.order_status_history (order_id, status, note, created_at) values
  ('cccccccc-cccc-4ccc-8ccc-000000000001', 'delivered', 'RLS fixture', now() - interval '10 days'),
  ('cccccccc-cccc-4ccc-8ccc-000000000002', 'delivered', 'RLS fixture', now() - interval '9 days'),
  ('cccccccc-cccc-4ccc-8ccc-000000000003', 'delivered', 'RLS fixture', now() - interval '8 days');

insert into public.notifications
  (id, user_id, type, title, message, order_id)
values
  ('ffffffff-ffff-4fff-8fff-000000000001',
   'aaaaaaaa-aaaa-4aaa-8aaa-000000000011',
   'order_placed', 'Order placed', 'Customer A notification',
   'cccccccc-cccc-4ccc-8ccc-000000000001'),
  ('ffffffff-ffff-4fff-8fff-000000000002',
   'aaaaaaaa-aaaa-4aaa-8aaa-000000000012',
   'order_placed', 'Order placed', 'Customer B notification',
   'cccccccc-cccc-4ccc-8ccc-000000000002');

-- A payout for Meera only, used to prove seller payout isolation.
insert into public.payouts
  (id, seller_id, amount, order_ids, reference, paid_at)
values
  ('abababab-abab-4bab-8bab-000000000001',
   '11111111-1111-4111-8111-000000000001', 2520,
   array['cccccccc-cccc-4ccc-8ccc-000000000001',
         'cccccccc-cccc-4ccc-8ccc-000000000002']::uuid[],
   'RLS-PAYOUT-1', now());

-- ---------------------------------------------------------------------------
-- CUSTOMER A: own commerce rows only; no direct order mutations.
-- ---------------------------------------------------------------------------
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000011","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000011',
  true
);
set local role authenticated;

do $$
declare
  n integer;
begin
  select count(*) into n from public.addresses;
  if n <> 1 then
    raise exception 'FAIL: customer A saw % addresses (expected 1)', n;
  end if;

  select count(*) into n
    from public.addresses
   where user_id <> auth.uid();
  if n <> 0 then
    raise exception 'FAIL: customer A saw another customer''s address';
  end if;

  select count(*) into n from public.cart_items;
  if n <> 1 then
    raise exception 'FAIL: customer A saw % cart rows (expected 1)', n;
  end if;

  select count(*) into n from public.wishlist_items;
  if n <> 1 then
    raise exception 'FAIL: customer A saw % wishlist rows (expected 1)', n;
  end if;

  select count(*) into n from public.notifications;
  if n <> 1 then
    raise exception 'FAIL: customer A saw % notifications (expected 1)', n;
  end if;

  select count(*) into n
    from public.notifications
   where id = 'ffffffff-ffff-4fff-8fff-000000000002';
  if n <> 0 then
    raise exception 'FAIL: customer A saw customer B''s notification';
  end if;

  select count(*) into n from public.customer_orders;
  if n <> 1 then
    raise exception 'FAIL: customer A saw % orders (expected 1)', n;
  end if;

  select count(*) into n
    from public.customer_orders
   where id = 'cccccccc-cccc-4ccc-8ccc-000000000002'
      or id = 'cccccccc-cccc-4ccc-8ccc-000000000003';
  if n <> 0 then
    raise exception 'FAIL: customer A saw customer B''s order';
  end if;

  select count(*) into n from public.customer_order_items;
  if n <> 2 then
    raise exception 'FAIL: customer A saw % order items (expected 2)', n;
  end if;

  select count(*) into n from public.customer_order_history;
  if n <> 1 then
    raise exception 'FAIL: customer A saw % history rows (expected 1)', n;
  end if;

  select count(*) into n from public.seller_earnings;
  if n <> 0 then
    raise exception 'FAIL: customer A saw seller earnings';
  end if;

  select count(*) into n from public.admin_orders;
  if n <> 0 then
    raise exception 'FAIL: customer A saw admin orders';
  end if;

  select count(*) into n from public.admin_order_items;
  if n <> 0 then
    raise exception 'FAIL: customer A saw admin order items';
  end if;

  select count(*) into n from public.admin_payouts;
  if n <> 0 then
    raise exception 'FAIL: customer A saw admin payouts';
  end if;
end $$;

-- Every direct write to the private order tables must be rejected by grants.
do $$
declare
  blocked boolean;
begin
  blocked := false;
  begin
    update public.orders set total_payable = 1
     where id = 'cccccccc-cccc-4ccc-8ccc-000000000001';
  exception when insufficient_privilege then blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL: customer updated an order directly';
  end if;

  blocked := false;
  begin
    insert into public.order_items
      (order_id, product_id, seller_id, seller_name, title, unit_price, mrp,
       quantity, item_total, commission_rate, platform_commission, seller_earning)
    values
      ('cccccccc-cccc-4ccc-8ccc-000000000001',
       '33333333-3333-4333-8333-000000000001',
       '11111111-1111-4111-8111-000000000001', 'Meera Studio', 'Hack',
       1, 1, 1, 1, 0.1, 0, 1);
  exception when insufficient_privilege then blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL: customer inserted an order item directly';
  end if;

  blocked := false;
  begin
    insert into public.order_status_history
      (order_id, status, note)
    values
      ('cccccccc-cccc-4ccc-8ccc-000000000001', 'cancelled', 'Hack');
  exception when insufficient_privilege then blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL: customer inserted order history directly';
  end if;

  blocked := false;
  begin
    update public.order_status_history set status = 'cancelled'
     where order_id = 'cccccccc-cccc-4ccc-8ccc-000000000001';
  exception when insufficient_privilege then blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL: customer updated order history directly';
  end if;

  blocked := false;
  begin
    select count(*) from public.orders;
  exception when insufficient_privilege then blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL: customer read the private orders table';
  end if;

  blocked := false;
  begin
    update public.customer_orders set total_payable = 1
     where id = 'cccccccc-cccc-4ccc-8ccc-000000000001';
  exception when insufficient_privilege then blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL: customer updated through the customer_orders view';
  end if;
end $$;

-- Customer B's notification must stay unread after customer A tries to mark it.
do $$
declare
  affected integer;
begin
  update public.notifications set is_read = true
   where id = 'ffffffff-ffff-4fff-8fff-000000000002';
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'FAIL: customer A updated customer B''s notification';
  end if;
end $$;

-- No commission/earning/payout internals in customer views.
do $$
declare
  n integer;
  col text;
begin
  select count(*) into n
    from information_schema.columns
   where table_schema = 'public'
     and table_name in ('customer_orders', 'customer_order_items')
     and column_name in (
       'commission_rate', 'commission_amount', 'platform_commission',
       'seller_earning', 'payout_id'
     );
  if n <> 0 then
    raise exception 'FAIL: customer views expose % commission/earning columns', n;
  end if;

  foreach col in array array['commission_rate', 'commission_amount', 'seller_earning']
  loop
    begin
      execute format('select %I from public.customer_orders limit 1', col);
      raise exception 'FAIL: customer_orders exposes column %', col;
    exception when undefined_column then null;
    end;
  end loop;

  foreach col in array array['commission_rate', 'platform_commission', 'seller_earning', 'payout_id']
  loop
    begin
      execute format('select %I from public.customer_order_items limit 1', col);
      raise exception 'FAIL: customer_order_items exposes column %', col;
    exception when undefined_column then null;
    end;
  end loop;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- CUSTOMER B: sees only B and D, never A.
-- ---------------------------------------------------------------------------
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000012","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000012',
  true
);
set local role authenticated;

do $$
declare
  n integer;
begin
  select count(*) into n from public.customer_orders;
  if n <> 2 then
    raise exception 'FAIL: customer B saw % orders (expected 2)', n;
  end if;

  select count(*) into n
    from public.customer_orders
   where id = 'cccccccc-cccc-4ccc-8ccc-000000000001';
  if n <> 0 then
    raise exception 'FAIL: customer B saw customer A''s order';
  end if;

  select count(*) into n from public.addresses;
  if n <> 1 then
    raise exception 'FAIL: customer B saw % addresses (expected 1)', n;
  end if;

  select count(*) into n from public.notifications;
  if n <> 1 then
    raise exception 'FAIL: customer B saw % notifications (expected 1)', n;
  end if;
end $$;

reset role;

-- Confirm customer A's attempted update did not change customer B's row.
do $$
begin
  if (select is_read from public.notifications
       where id = 'ffffffff-ffff-4fff-8fff-000000000002') then
    raise exception 'FAIL: customer B''s notification was modified';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- SELLER MEERA: only her items, orders and earnings; no direct writes.
-- ---------------------------------------------------------------------------
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000013","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000013',
  true
);
set local role authenticated;

do $$
declare
  n integer;
  v_items_total integer;
  v_net integer;
begin
  select count(*) into n
    from public.seller_order_items
   where seller_id <> '11111111-1111-4111-8111-000000000001';
  if n <> 0 then
    raise exception 'FAIL: Meera saw % other-seller order items', n;
  end if;

  select count(*) into n
    from public.seller_order_items
   where order_id = 'cccccccc-cccc-4ccc-8ccc-000000000001';
  if n <> 1 then
    raise exception 'FAIL: Meera saw % items on the shared order (expected 1)', n;
  end if;

  select count(*) into n from public.seller_orders;
  if n <> 2 then
    raise exception 'FAIL: Meera saw % orders (expected 2)', n;
  end if;

  select count(*) into n
    from public.seller_orders
   where id = 'cccccccc-cccc-4ccc-8ccc-000000000003';
  if n <> 0 then
    raise exception 'FAIL: Meera saw Priya-only order D';
  end if;

  select items_total into v_items_total
    from public.seller_orders
   where id = 'cccccccc-cccc-4ccc-8ccc-000000000001';
  if v_items_total <> 2000 then
    raise exception 'FAIL: Meera saw % of the shared order total (expected 2000)', v_items_total;
  end if;

  select count(*) into n from public.seller_earnings;
  if n <> 2 then
    raise exception 'FAIL: Meera saw % earnings rows (expected 2)', n;
  end if;

  select count(*) into n
    from public.seller_earnings
   where seller_id <> '11111111-1111-4111-8111-000000000001'
      or order_id = 'cccccccc-cccc-4ccc-8ccc-000000000003';
  if n <> 0 then
    raise exception 'FAIL: Meera saw another seller''s earnings';
  end if;

  select coalesce(sum(net_earnings), 0) into v_net
    from public.seller_earnings;
  if v_net <> 2520 then
    raise exception 'FAIL: Meera net earnings = % (expected 2520)', v_net;
  end if;

  select count(*) into n from public.seller_payouts;
  if n <> 1 then
    raise exception 'FAIL: Meera saw % payouts (expected 1)', n;
  end if;

  select count(*) into n
    from public.seller_payouts
   where seller_id <> '11111111-1111-4111-8111-000000000001';
  if n <> 0 then
    raise exception 'FAIL: Meera saw another seller''s payout';
  end if;

  select count(*) into n from public.admin_orders;
  if n <> 0 then
    raise exception 'FAIL: Meera saw admin orders';
  end if;
end $$;

do $$
declare
  blocked boolean;
begin
  blocked := false;
  begin
    update public.orders set total_payable = 1
     where id = 'cccccccc-cccc-4ccc-8ccc-000000000001';
  exception when insufficient_privilege then blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL: seller updated an order directly';
  end if;

  blocked := false;
  begin
    update public.order_items set seller_earning = 999999
     where seller_id = '11111111-1111-4111-8111-000000000001';
  exception when insufficient_privilege then blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL: seller updated order items directly';
  end if;

  blocked := false;
  begin
    insert into public.payouts (seller_id, amount, reference, paid_at)
    values ('11111111-1111-4111-8111-000000000001', 999999, 'HACK', now());
  exception when insufficient_privilege then blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL: seller created a payout directly';
  end if;

  blocked := false;
  begin
    select count(*) from public.orders;
  exception when insufficient_privilege then blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL: seller read the private orders table';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- SELLER PRIYA: mirrored checks; only order A (own item) and order D.
-- ---------------------------------------------------------------------------
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000014","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000014',
  true
);
set local role authenticated;

do $$
declare
  n integer;
  v_net integer;
begin
  select count(*) into n
    from public.seller_order_items
   where seller_id <> '11111111-1111-4111-8111-000000000003';
  if n <> 0 then
    raise exception 'FAIL: Priya saw % other-seller order items', n;
  end if;

  select count(*) into n from public.seller_orders;
  if n <> 2 then
    raise exception 'FAIL: Priya saw % orders (expected 2)', n;
  end if;

  select count(*) into n
    from public.seller_orders
   where id = 'cccccccc-cccc-4ccc-8ccc-000000000002';
  if n <> 0 then
    raise exception 'FAIL: Priya saw Meera-only order B';
  end if;

  select coalesce(sum(net_earnings), 0) into v_net
    from public.seller_earnings;
  if v_net <> 3870 then
    raise exception 'FAIL: Priya net earnings = % (expected 3870)', v_net;
  end if;

  select count(*) into n
    from public.seller_earnings
   where seller_id <> '11111111-1111-4111-8111-000000000003';
  if n <> 0 then
    raise exception 'FAIL: Priya saw another seller''s earnings';
  end if;

  select count(*) into n from public.seller_payouts;
  if n <> 0 then
    raise exception 'FAIL: Priya saw Meera''s payout';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- ADMIN: sees every order, item and payout.
-- ---------------------------------------------------------------------------
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000015","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000015',
  true
);
set local role authenticated;

do $$
declare
  n integer;
begin
  select count(*) into n from public.admin_orders;
  if n <> 3 then
    raise exception 'FAIL: admin saw % orders (expected 3)', n;
  end if;

  select count(*) into n from public.admin_order_items;
  if n <> 4 then
    raise exception 'FAIL: admin saw % order items (expected 4)', n;
  end if;

  select count(*) into n from public.admin_order_history;
  if n <> 3 then
    raise exception 'FAIL: admin saw % history rows (expected 3)', n;
  end if;

  select count(*) into n from public.admin_payouts;
  if n <> 1 then
    raise exception 'FAIL: admin saw % payouts (expected 1)', n;
  end if;

  select count(*) into n from public.seller_earnings;
  if n <> 3 then
    raise exception 'FAIL: admin saw % earnings rows (expected 3)', n;
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- ANONYMOUS: no access to customer/seller/admin views or order tables.
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);
set local role anon;

do $$
declare
  blocked boolean;
begin
  blocked := false;
  begin
    select count(*) from public.customer_orders;
  exception when insufficient_privilege then blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL: anonymous read customer_orders';
  end if;

  blocked := false;
  begin
    select count(*) from public.seller_order_items;
  exception when insufficient_privilege then blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL: anonymous read seller_order_items';
  end if;

  blocked := false;
  begin
    select count(*) from public.admin_orders;
  exception when insufficient_privilege then blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL: anonymous read admin_orders';
  end if;

  blocked := false;
  begin
    select count(*) from public.notifications;
  exception when insufficient_privilege then blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL: anonymous read notifications';
  end if;
end $$;

reset role;

do $$
begin
  raise notice 'PASS: commerce RLS checks completed';
end $$;

rollback;
