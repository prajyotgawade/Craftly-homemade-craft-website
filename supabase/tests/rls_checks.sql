-- ===========================================================================
-- Craftly RLS proof checks — anonymous role
-- ===========================================================================
-- Run AFTER both migrations and seed.sql, in the Supabase SQL editor or with
-- psql as the database owner. Wraps everything in a transaction and rolls back,
-- so it is safe to re-run.
--
-- Authenticated customer/seller/admin checks live in
-- rls_authenticated_checks.sql.
-- ===========================================================================

begin;

-- A hidden review that anonymous shoppers must never see.
insert into public.reviews
  (id, product_id, user_id, author_name, rating, title, comment, is_hidden)
values
  ('99999999-9999-4999-8999-000000000001',
   '33333333-3333-4333-8333-000000000001',
   '99999999-9999-4999-8999-000000000002',
   'Hidden Tester', 1, 'Hidden', 'Should never be public', true);

set local role anon;

-- 1. Anonymous users can read the active catalog.
do $$
declare
  n integer;
begin
  select count(*) into n
    from public.products
   where status = 'active';
  if n = 0 then
    raise exception 'FAIL: anonymous read saw no active products (run seed.sql first)';
  end if;
end $$;

-- 2. Anonymous users cannot create categories.
do $$
declare
  blocked boolean := false;
begin
  begin
    insert into public.categories (name, slug) values ('Anon Hack', 'anon-hack');
  exception
    when insufficient_privilege then blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL: anonymous INSERT into categories was allowed';
  end if;
end $$;

-- 3. Anonymous users cannot update products.
do $$
declare
  blocked boolean := false;
begin
  begin
    update public.products set price_inr = 1 where slug = 'everlasting-crepe-paper-peony-bouquet';
  exception
    when insufficient_privilege then blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL: anonymous UPDATE on products was allowed';
  end if;
end $$;

-- 4. Anonymous users cannot read seller payout data directly.
do $$
declare
  blocked boolean := false;
begin
  begin
    perform payout_details from public.sellers limit 1;
  exception
    when insufficient_privilege then blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL: anonymous SELECT on sellers.payout_details was allowed';
  end if;
end $$;

-- 5. Anonymous users cannot read profiles directly.
do $$
declare
  blocked boolean := false;
begin
  begin
    perform 1 from public.profiles limit 1;
  exception
    when insufficient_privilege then blocked := true;
  end;
  if not blocked then
    raise exception 'FAIL: anonymous SELECT on profiles was allowed';
  end if;
end $$;

-- 6. Hidden reviews are invisible to anonymous shoppers.
do $$
declare
  n integer;
begin
  select count(*) into n
    from public.reviews
   where id = '99999999-9999-4999-8999-000000000001';
  if n <> 0 then
    raise exception 'FAIL: hidden review was visible to anon';
  end if;
end $$;

-- 7. Anonymous users can read store settings (announcement / fees).
do $$
declare
  n integer;
begin
  select count(*) into n from public.store_settings where id = 1;
  if n <> 1 then
    raise exception 'FAIL: anonymous read of store_settings failed';
  end if;
end $$;

reset role;
rollback;

-- If every statement above completes without a "FAIL" exception, the
-- anonymous half of the RLS proof passed.
select 'PASS: anonymous RLS checks completed' as result;
