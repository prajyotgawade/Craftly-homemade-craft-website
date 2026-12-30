-- ===========================================================================
-- Craftly RLS proof checks — authenticated customers, sellers and admins
-- ===========================================================================
-- Run AFTER 20261206000001_initial_schema.sql, 20261206000002_rls_policies.sql
-- and seed.sql, in the Supabase SQL editor as the database owner.
--
-- The script simulates Supabase Auth by setting request.jwt.claims, then uses
-- `set local role authenticated` so every query goes through real RLS. It runs
-- in one transaction and rolls back, so demo data is never modified.
--
-- Expected output: "PASS: authenticated RLS checks completed".
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- Fixtures: one customer, two linked sellers and one admin.
-- Inserting into auth.users fires handle_new_user(), which creates the matching
-- profile, resolves the DB role and links the seeded seller row by email.
-- ---------------------------------------------------------------------------
insert into auth.users
  (id, aud, role, email, email_confirmed_at,
   raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'authenticated', 'authenticated',
   'rls.customer@example.com', now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"RLS Customer"}'::jsonb, now(), now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000002', 'authenticated', 'authenticated',
   'meera@studio.in', now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"Meera Test"}'::jsonb, now(), now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000003', 'authenticated', 'authenticated',
   'priya@mittikala.in', now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"Priya Test"}'::jsonb, now(), now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000004', 'authenticated', 'authenticated',
   'admin@craftly.in', now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"RLS Admin"}'::jsonb, now(), now());

-- The auth trigger links seller rows by email. Pin the two demo sellers to the
-- test profiles explicitly so the checks still work if the seed was re-run.
update public.sellers
   set profile_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002'
 where id = '11111111-1111-4111-8111-000000000001';

update public.sellers
   set profile_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000003'
 where id = '11111111-1111-4111-8111-000000000003';

do $$
begin
  if (select role from public.profiles
       where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000004') <> 'admin' then
    raise exception 'FAIL: seed admin email admin@craftly.in is missing from admin_emails';
  end if;
  if (select role from public.profiles
       where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002') <> 'seller'
     or (select role from public.profiles
          where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000003') <> 'seller' then
    raise exception 'FAIL: seeded seller emails were not resolved to seller roles';
  end if;
end $$;

-- A hidden review (must stay invisible to the customer and to sellers).
insert into public.reviews
  (id, product_id, user_id, author_name, rating, title, comment, is_hidden)
values
  ('99999999-9999-4999-8999-000000000011',
   '33333333-3333-4333-8333-000000000001',
   'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
   'RLS Customer', 1, 'Hidden', 'Hidden from public and sellers', true);

-- A draft product owned by the other seller (Priya) that Meera must not touch.
insert into public.products
  (id, seller_id, category_id, title, slug, description, price_inr, mrp_inr, stock, status)
values
  ('bbbbbbbb-bbbb-4bbb-8bbb-000000000001',
   '11111111-1111-4111-8111-000000000003',
   '22222222-2222-4222-8222-000000000002',
   'Priya Draft Product', 'priya-rls-draft',
   'Draft product used by the RLS proof script.', 100, 120, 1, 'draft');

-- ---------------------------------------------------------------------------
-- CUSTOMER: cannot change their own role or write the catalog.
-- ---------------------------------------------------------------------------
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000001","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
  true
);
set local role authenticated;

do $$
declare
  blocked boolean := false;
begin
  begin
    update public.profiles
       set role = 'admin'
     where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
  exception
    when insufficient_privilege then blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL: customer could change their own role';
  end if;
end $$;

do $$
begin
  begin
    insert into public.categories (name, slug) values ('Customer Hack', 'customer-hack');
    raise exception 'FAIL: customer inserted a category';
  exception
    when insufficient_privilege then null;
  end;
end $$;

do $$
declare
  n integer;
begin
  select count(*) into n
    from public.reviews
   where id = '99999999-9999-4999-8999-000000000011';
  if n <> 0 then
    raise exception 'FAIL: customer could read a hidden review';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- SELLER (Meera): own rows only; no other seller's draft products.
-- ---------------------------------------------------------------------------
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000002","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000002',
  true
);
set local role authenticated;

do $$
declare
  n integer;
begin
  select count(*) into n
    from public.products
   where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
  if n <> 0 then
    raise exception 'FAIL: seller Meera could read Priya''s draft product';
  end if;
end $$;

do $$
declare
  affected integer;
begin
  update public.products
     set price_inr = 1
   where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'FAIL: seller Meera could update Priya''s draft product';
  end if;
end $$;

do $$
begin
  begin
    insert into public.products
      (seller_id, category_id, title, slug, description, price_inr, mrp_inr, stock, status)
    values
      ('11111111-1111-4111-8111-000000000003',
       '22222222-2222-4222-8222-000000000002',
       'Meera For Priya', 'meera-for-priya',
       'Attempt to create a product for another seller.', 100, 120, 1, 'draft');
    raise exception 'FAIL: seller Meera created a product for Priya';
  exception
    when insufficient_privilege then null;
  end;
end $$;

do $$
begin
  begin
    update public.products
       set is_bestseller = true
     where seller_id = '11111111-1111-4111-8111-000000000001'
       and slug = 'everlasting-crepe-paper-peony-bouquet';
    raise exception 'FAIL: seller Meera granted herself bestseller status';
  exception
    when insufficient_privilege then null;
  end;
end $$;

do $$
declare
  n integer;
begin
  select count(*) into n
    from public.sellers
   where id = '11111111-1111-4111-8111-000000000003';
  if n <> 0 then
    raise exception 'FAIL: seller Meera could read Priya''s seller payout row';
  end if;
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- ADMIN: can see hidden reviews, draft products and update settings.
-- ---------------------------------------------------------------------------
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000004","role":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000004',
  true
);
set local role authenticated;

do $$
declare
  n integer;
begin
  select count(*) into n
    from public.reviews
   where id = '99999999-9999-4999-8999-000000000011';
  if n <> 1 then
    raise exception 'FAIL: admin could not read a hidden review';
  end if;
end $$;

do $$
declare
  n integer;
begin
  select count(*) into n
    from public.products
   where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
  if n <> 1 then
    raise exception 'FAIL: admin could not read a draft product';
  end if;
end $$;

do $$
declare
  affected integer;
begin
  update public.store_settings
     set announcement_text = announcement_text
   where id = 1;
  get diagnostics affected = row_count;
  if affected <> 1 then
    raise exception 'FAIL: admin could not update store settings';
  end if;
end $$;

reset role;

-- Remove the simulated JWT so the rest of the session stays anonymous.
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '', true);

rollback;

-- If every assertion above passed, the authenticated half of the proof passed.
select 'PASS: authenticated RLS checks completed' as result;
