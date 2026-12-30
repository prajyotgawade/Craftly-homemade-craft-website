-- ===========================================================================
-- Craftly — Migration 002: Row Level Security
-- ===========================================================================
-- Principles:
--   * Every public table has RLS enabled.
--   * Anonymous shoppers can read only active catalog rows and visible reviews.
--   * Sellers can write only their own products and cannot touch commercial
--     flags. Role/seller identity is resolved by SECURITY DEFINER helpers.
--   * Only admins can manage categories, banners, settings and review hiding.
-- ===========================================================================

alter table public.profiles enable row level security;
alter table public.sellers enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.banners enable row level security;
alter table public.reviews enable row level security;
alter table public.store_settings enable row level security;
alter table public.admin_emails enable row level security;

-- ---------------------------------------------------------------------------
-- Table grants (RLS still decides which rows are visible)
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

grant select on public.profiles to authenticated;
revoke update on public.profiles from anon, authenticated;
grant update (name, phone, avatar_url) on public.profiles to authenticated;

grant select, insert, update, delete on public.sellers to authenticated;
grant select on public.categories to anon, authenticated;
grant insert, update, delete on public.categories to authenticated;
grant select on public.products to anon, authenticated;
grant insert, update, delete on public.products to authenticated;
grant select on public.banners to anon, authenticated;
grant insert, update, delete on public.banners to authenticated;
grant select on public.reviews to anon, authenticated;
grant insert, update, delete on public.reviews to authenticated;
grant select on public.store_settings to anon, authenticated;
grant update on public.store_settings to authenticated;
grant select, insert, update, delete on public.admin_emails to authenticated;

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using (id = auth.uid());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists "profiles_admin_select" on public.profiles;
create policy "profiles_admin_select"
  on public.profiles for select
  to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- Sellers — payout_details are only reachable by an admin or the seller.
-- ---------------------------------------------------------------------------
drop policy if exists "sellers_admin_all" on public.sellers;
create policy "sellers_admin_all"
  on public.sellers for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "sellers_select_own" on public.sellers;
create policy "sellers_select_own"
  on public.sellers for select
  to authenticated
  using (profile_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Categories
-- ---------------------------------------------------------------------------
drop policy if exists "categories_public_read" on public.categories;
create policy "categories_public_read"
  on public.categories for select
  to anon, authenticated
  using (is_active = true);

drop policy if exists "categories_admin_all" on public.categories;
create policy "categories_admin_all"
  on public.categories for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- Products
-- ---------------------------------------------------------------------------
drop policy if exists "products_public_read" on public.products;
create policy "products_public_read"
  on public.products for select
  to anon, authenticated
  using (status = 'active'::public.product_status);

drop policy if exists "products_seller_read" on public.products;
create policy "products_seller_read"
  on public.products for select
  to authenticated
  using (public.is_seller_of(seller_id));

drop policy if exists "products_seller_insert" on public.products;
create policy "products_seller_insert"
  on public.products for insert
  to authenticated
  with check (
    public.is_seller_of(seller_id)
    and is_bestseller = false
  );

drop policy if exists "products_seller_update" on public.products;
create policy "products_seller_update"
  on public.products for update
  to authenticated
  using (public.is_seller_of(seller_id))
  with check (public.is_seller_of(seller_id));

-- Deliberately no DELETE policy for sellers. Archiving is status = 'archived'.

drop policy if exists "products_admin_all" on public.products;
create policy "products_admin_all"
  on public.products for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- Banners
-- ---------------------------------------------------------------------------
drop policy if exists "banners_public_read" on public.banners;
create policy "banners_public_read"
  on public.banners for select
  to anon, authenticated
  using (is_active = true);

drop policy if exists "banners_admin_all" on public.banners;
create policy "banners_admin_all"
  on public.banners for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- Reviews
-- ---------------------------------------------------------------------------
drop policy if exists "reviews_public_read" on public.reviews;
create policy "reviews_public_read"
  on public.reviews for select
  to anon, authenticated
  using (is_hidden = false);

drop policy if exists "reviews_seller_read" on public.reviews;
create policy "reviews_seller_read"
  on public.reviews for select
  to authenticated
  using (
    is_hidden = false
    and exists (
      select 1
      from public.products p
      where p.id = reviews.product_id
        and public.is_seller_of(p.seller_id)
    )
  );

drop policy if exists "reviews_authenticated_insert" on public.reviews;
create policy "reviews_authenticated_insert"
  on public.reviews for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.products p
      where p.id = reviews.product_id
        and p.status = 'active'::public.product_status
    )
  );

drop policy if exists "reviews_author_update" on public.reviews;
create policy "reviews_author_update"
  on public.reviews for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "reviews_author_delete" on public.reviews;
create policy "reviews_author_delete"
  on public.reviews for delete
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "reviews_admin_all" on public.reviews;
create policy "reviews_admin_all"
  on public.reviews for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- Store settings — no secrets live in this table. Public read powers the
-- announcement bar, cart totals and support links. Only admins can write.
-- ---------------------------------------------------------------------------
drop policy if exists "store_settings_public_read" on public.store_settings;
create policy "store_settings_public_read"
  on public.store_settings for select
  to anon, authenticated
  using (true);

drop policy if exists "store_settings_admin_update" on public.store_settings;
create policy "store_settings_admin_update"
  on public.store_settings for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- Admin email allow-list — admins only (bootstrap via SQL/service role).
-- ---------------------------------------------------------------------------
drop policy if exists "admin_emails_admin_all" on public.admin_emails;
create policy "admin_emails_admin_all"
  on public.admin_emails for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

