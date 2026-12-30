-- ===========================================================================
-- Craftly — Clear all demo / seed data & apply real store configuration
-- ===========================================================================
-- Run this once in the Supabase SQL Editor to remove all rows inserted by
-- supabase/seed.sql and configure your real support & admin settings.
-- ===========================================================================

begin;

-- Clear optional tables (Migrations 006 / 007 / 008) safely if present
do $$
begin
  if to_regclass('public.shipments') is not null then
    delete from public.shipments;
  end if;
  if to_regclass('public.payments') is not null then
    delete from public.payments;
  end if;
  if to_regclass('public.rate_limits') is not null then
    delete from public.rate_limits;
  end if;
end $$;

-- Clear transactional & commerce demo rows in foreign-key-safe order
delete from public.notifications;
delete from public.order_status_history;
delete from public.order_items;
delete from public.payouts;
delete from public.orders;
delete from public.cart_items;
delete from public.wishlist_items;

-- Clear catalog & demo accounts
delete from public.reviews;
delete from public.products;
delete from public.categories;
delete from public.banners;
delete from public.sellers;

-- Remove demo admin emails and ensure your admin email is registered
delete from public.admin_emails
 where email in ('admin@craftly.in', 'founder@craftly.in');

insert into public.admin_emails (email)
values ('gawadeprajot64@gmail.com')
on conflict (email) do nothing;

-- Update single-row store settings with your real support details & launch rates
update public.store_settings
   set support_email = 'gawadeprajot64@gmail.com',
       support_whatsapp = '919167059438',
       free_delivery_threshold = 999,
       flat_delivery_fee = 60,
       platform_fee = 0,
       commission_rate = 0.1000,
       payout_hold_days = 7,
       announcement_text = 'Free delivery on orders above ₹999 | Handcrafted in India',
       announcement_enabled = true,
       announcement_link = '/categories',
       updated_at = now()
 where id = 1;

commit;
