-- ===========================================================================
-- Craftly — Migration 001: core schema, profiles, catalog, settings
-- ===========================================================================
-- MONEY CONVENTION: all prices, fees and thresholds are INTEGER WHOLE RUPEES
-- (INR). commission_rate is the only ratio (numeric 0.10 = 10%). No floats are
-- used for money anywhere in the database or application.
-- ===========================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
do $$
begin
  create type public.user_role as enum ('customer', 'seller', 'admin');
exception when duplicate_object then null;
end $$;

do $$
begin
  create type public.product_status as enum ('active', 'draft', 'archived');
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- Shared updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin allow-list. Source of truth for admin access.
-- ---------------------------------------------------------------------------
create table if not exists public.admin_emails (
  email text primary key,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Profiles (one per auth user)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  email text not null,
  avatar_url text,
  phone text,
  role public.user_role not null default 'customer',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is
  'Public-safe account record. Role is owned by the database only.';

-- ---------------------------------------------------------------------------
-- Sellers
-- ---------------------------------------------------------------------------
create table if not exists public.sellers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles (id) on delete set null,
  display_name text not null,
  email text not null,
  phone text,
  business_name text,
  city text,
  state text,
  -- Payout/bank details. Never exposed by the public view.
  payout_details jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists sellers_email_lower_key
  on public.sellers (lower(email));

-- ---------------------------------------------------------------------------
-- Catalog
-- ---------------------------------------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  icon_name text,
  color_theme text,
  image_url text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  is_popular boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.sellers (id) on delete restrict,
  category_id uuid not null references public.categories (id) on delete restrict,
  title text not null,
  slug text not null unique,
  description text not null default '',
  highlights text[] not null default '{}',
  specifications jsonb not null default '[]'::jsonb,
  materials text[] not null default '{}',
  dimensions text,
  shipping_note text,
  return_note text,
  tags text[] not null default '{}',
  price_inr integer not null check (price_inr >= 0),
  mrp_inr integer not null check (mrp_inr >= price_inr),
  stock integer not null default 0 check (stock >= 0),
  low_stock_threshold integer not null default 3 check (low_stock_threshold >= 0),
  images text[] not null default '{}',
  status public.product_status not null default 'draft',
  is_new boolean not null default false,
  is_bestseller boolean not null default false,
  is_featured boolean not null default false,
  search_vector tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'B')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on column public.products.price_inr is 'Selling price in whole INR (₹).';
comment on column public.products.mrp_inr is 'Maximum retail price in whole INR (₹).';

create table if not exists public.banners (
  id uuid primary key default gen_random_uuid(),
  image_url text,
  headline text not null,
  subtext text not null,
  button_label text not null,
  link text not null,
  badge text,
  bg_gradient text not null default 'from-[#C8553D] via-[#B84E37] to-[#8C3A27]',
  pattern_type text not null default 'floral'
    check (pattern_type in ('floral', 'dots', 'waves')),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Reviews
-- ---------------------------------------------------------------------------
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  -- Auth user UUID. Seeded demo reviews intentionally do not create auth users.
  user_id uuid not null,
  -- Denormalised display fields keep public review reads independent of profiles.
  author_name text not null default 'Craftly Customer',
  author_avatar_url text,
  order_id uuid,
  rating smallint not null check (rating between 1 and 5),
  title text not null default '',
  comment text not null default '',
  is_verified_purchase boolean not null default false,
  is_hidden boolean not null default false,
  hidden_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reviews_one_per_product_order
    unique nulls not distinct (user_id, product_id, order_id)
);

-- ---------------------------------------------------------------------------
-- Store settings (single row, id = 1)
-- ---------------------------------------------------------------------------
create table if not exists public.store_settings (
  id smallint primary key default 1 check (id = 1),
  announcement_text text not null,
  announcement_enabled boolean not null default true,
  announcement_link text,
  free_delivery_threshold integer not null default 999
    check (free_delivery_threshold >= 0),
  flat_delivery_fee integer not null default 60 check (flat_delivery_fee >= 0),
  platform_fee integer not null default 0 check (platform_fee >= 0),
  commission_rate numeric(5, 4) not null default 0.1000
    check (commission_rate >= 0 and commission_rate <= 0.5),
  payout_hold_days integer not null default 7
    check (payout_hold_days between 0 and 60),
  support_email text not null,
  support_whatsapp text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.store_settings is
  'Single-row storefront configuration. All fees are integer whole INR.';

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists sellers_set_updated_at on public.sellers;
create trigger sellers_set_updated_at
  before update on public.sellers
  for each row execute function public.set_updated_at();

drop trigger if exists categories_set_updated_at on public.categories;
create trigger categories_set_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

drop trigger if exists banners_set_updated_at on public.banners;
create trigger banners_set_updated_at
  before update on public.banners
  for each row execute function public.set_updated_at();

drop trigger if exists reviews_set_updated_at on public.reviews;
create trigger reviews_set_updated_at
  before update on public.reviews
  for each row execute function public.set_updated_at();

drop trigger if exists store_settings_set_updated_at on public.store_settings;
create trigger store_settings_set_updated_at
  before update on public.store_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Access helpers (SECURITY DEFINER avoids recursive RLS checks)
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'::public.user_role
  );
$$;

create or replace function public.is_seller_of(target_seller_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.sellers
    where id = target_seller_id
      and profile_id = auth.uid()
      and is_active = true
  );
$$;

-- ---------------------------------------------------------------------------
-- Auth lifecycle: profile creation, seller linking, admin role sync
-- ---------------------------------------------------------------------------
create or replace function public.sync_profile_access(
  p_user_id uuid,
  p_email text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(coalesce(p_email, ''));
  v_role public.user_role := 'customer';
begin
  if exists (
    select 1 from public.admin_emails where lower(email) = v_email
  ) then
    v_role := 'admin';
  elsif exists (
    select 1 from public.sellers where lower(email) = v_email
  ) then
    v_role := 'seller';
  end if;

  -- The profile-role guard permits this narrowly scoped sync.
  perform set_config('craftly.allow_role_sync', 'on', true);
  update public.profiles
     set role = v_role,
         updated_at = now()
   where id = p_user_id;
  perform set_config('craftly.allow_role_sync', 'off', true);

  if v_role = 'seller' then
    update public.sellers
       set profile_id = p_user_id,
           updated_at = now()
     where lower(email) = v_email
       and (profile_id is null or profile_id = p_user_id);
  end if;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(coalesce(new.email, ''));
  v_name text;
  v_role public.user_role := 'customer';
  v_avatar text;
begin
  v_name := coalesce(
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(new.raw_user_meta_data ->> 'name', ''),
    split_part(v_email, '@', 1)
  );
  v_avatar := coalesce(
    nullif(new.raw_user_meta_data ->> 'avatar_url', ''),
    nullif(new.raw_user_meta_data ->> 'picture', '')
  );

  if exists (select 1 from public.admin_emails where lower(email) = v_email) then
    v_role := 'admin';
  elsif exists (select 1 from public.sellers where lower(email) = v_email) then
    v_role := 'seller';
  end if;

  insert into public.profiles (id, name, email, avatar_url, role)
  values (new.id, v_name, v_email, v_avatar, v_role)
  on conflict (id) do update
    set email = excluded.email,
        name = case
          when public.profiles.name = '' then excluded.name
          else public.profiles.name
        end,
        avatar_url = coalesce(public.profiles.avatar_url, excluded.avatar_url);

  if v_role = 'seller' then
    update public.sellers
       set profile_id = new.id,
           updated_at = now()
     where lower(email) = v_email
       and (profile_id is null or profile_id = new.id);
  end if;

  return new;
end;
$$;

create or replace function public.handle_auth_user_updated()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Creates a missing profile for users that existed before this migration,
  -- then refreshes DB-owned roles and seller links on every sign-in.
  insert into public.profiles (id, name, email, avatar_url)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(new.raw_user_meta_data ->> 'name', ''),
      split_part(lower(coalesce(new.email, '')), '@', 1)
    ),
    lower(coalesce(new.email, '')),
    coalesce(
      nullif(new.raw_user_meta_data ->> 'avatar_url', ''),
      nullif(new.raw_user_meta_data ->> 'picture', '')
    )
  )
  on conflict (id) do nothing;

  perform public.sync_profile_access(new.id, new.email);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

drop trigger if exists on_auth_user_updated on auth.users;
create trigger on_auth_user_updated
  after update of last_sign_in_at, email, raw_user_meta_data on auth.users
  for each row execute function public.handle_auth_user_updated();

-- ---------------------------------------------------------------------------
-- Integrity guards
-- ---------------------------------------------------------------------------
create or replace function public.guard_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.role is distinct from old.role
     and auth.uid() is not null
     and not public.is_admin()
     and coalesce(current_setting('craftly.allow_role_sync', true), 'off') <> 'on'
  then
    raise exception 'You cannot change your own role.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_role on public.profiles;
create trigger profiles_guard_role
  before update on public.profiles
  for each row execute function public.guard_profile_role();

create or replace function public.guard_product_write()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null
     and not public.is_admin()
     and public.is_seller_of(old.seller_id)
  then
    if new.seller_id is distinct from old.seller_id then
      raise exception 'Sellers cannot move a product to another seller.'
        using errcode = '42501';
    end if;
    if new.is_bestseller is distinct from old.is_bestseller then
      raise exception 'Sellers cannot change bestseller status.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists products_guard_seller_write on public.products;
create trigger products_guard_seller_write
  before update on public.products
  for each row execute function public.guard_product_write();

create or replace function public.guard_review_write()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null
     and auth.uid() = old.user_id
     and not public.is_admin()
  then
    if new.user_id is distinct from old.user_id
       or new.product_id is distinct from old.product_id
       or new.is_hidden is distinct from old.is_hidden
       or new.is_verified_purchase is distinct from old.is_verified_purchase
    then
      raise exception 'Only the review text and rating can be edited.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists reviews_guard_write on public.reviews;
create trigger reviews_guard_write
  before update on public.reviews
  for each row execute function public.guard_review_write();

-- Fill public author name/avatar from the trusted profile on user inserts and
-- edits. Seeded/anonymous demo rows keep their supplied display name.
create or replace function public.set_review_author()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text;
  v_avatar text;
begin
  if auth.uid() is not null and auth.uid() = new.user_id then
    select name, avatar_url into v_name, v_avatar
      from public.profiles where id = auth.uid();
    if v_name is not null and v_name <> '' then
      new.author_name := v_name;
    end if;
    if v_avatar is not null then
      new.author_avatar_url := v_avatar;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists reviews_set_author on public.reviews;
create trigger reviews_set_author
  before insert or update on public.reviews
  for each row execute function public.set_review_author();

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index if not exists products_category_idx on public.products (category_id);
create index if not exists products_status_idx on public.products (status);
create index if not exists products_seller_idx on public.products (seller_id);
create index if not exists products_created_at_idx on public.products (created_at desc);
create index if not exists products_slug_idx on public.products (slug);
create index if not exists products_search_vector_idx on public.products using gin (search_vector);

create index if not exists categories_active_sort_idx on public.categories (is_active, sort_order);
create index if not exists banners_active_sort_idx on public.banners (is_active, sort_order);

create index if not exists reviews_product_idx on public.reviews (product_id, created_at desc);
create index if not exists reviews_user_idx on public.reviews (user_id);
create index if not exists reviews_visible_idx on public.reviews (is_hidden, product_id);
create index if not exists reviews_rating_idx on public.reviews (product_id, rating);
create index if not exists sellers_profile_idx on public.sellers (profile_id) where profile_id is not null;

-- ---------------------------------------------------------------------------
-- Public views
-- ---------------------------------------------------------------------------
-- Only public-safe seller columns. Payout details stay on the base table.
create or replace view public.seller_public_profiles as
  select id, display_name
  from public.sellers
  where is_active = true;

create or replace view public.product_rating_summary
with (security_invoker = true) as
  select
    product_id,
    round(avg(rating)::numeric, 2) as average,
    count(*)::int as total,
    jsonb_build_object(
      '1', count(*) filter (where rating = 1),
      '2', count(*) filter (where rating = 2),
      '3', count(*) filter (where rating = 3),
      '4', count(*) filter (where rating = 4),
      '5', count(*) filter (where rating = 5)
    ) as distribution
  from public.reviews
  where is_hidden = false
  group by product_id;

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

-- Views are not covered by table RLS, so grant read access explicitly. Their
-- definitions only expose public-safe columns and respect base-table RLS where
-- security_invoker is enabled.
grant select on public.seller_public_profiles to anon, authenticated;
grant select on public.product_rating_summary to anon, authenticated;
grant select on public.product_catalog to anon, authenticated;

-- Internal trigger helpers must not be callable through the REST API.
revoke execute on function public.sync_profile_access(uuid, text) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.handle_auth_user_updated() from public, anon, authenticated;
revoke execute on function public.guard_profile_role() from public, anon, authenticated;
revoke execute on function public.guard_product_write() from public, anon, authenticated;
revoke execute on function public.guard_review_write() from public, anon, authenticated;
revoke execute on function public.set_review_author() from public, anon, authenticated;

grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.is_seller_of(uuid) to anon, authenticated;
