-- ===========================================================================
-- Craftly demo seed data
-- ===========================================================================
-- Run after both migrations. Safe to re-run: fixed UUIDs and upserts.
-- Demo admins: admin@craftly.in and founder@craftly.in (replace in production).
-- Seeded seller emails are from src/config/admins.ts for mock parity.
-- All money columns are whole integer INR.
-- ===========================================================================

begin;

-- Demo platform admins. Remove or replace these in production.
insert into public.admin_emails (email) values
  ('admin@craftly.in'),
  ('founder@craftly.in')
on conflict (email) do nothing;

-- Sellers (profiles are linked automatically on first Google sign-in)
insert into public.sellers (id, display_name, email, phone, business_name, city, state, payout_details, is_active) values ('11111111-1111-4111-8111-000000000001', 'Meera Studio', 'meera@studio.in', '9876543211', 'Meera Studio', 'Pune', 'Maharashtra', '{"payoutUpiId":"meera.studio@okicici","payoutBankDetails":{"accountNumber":"50100234567891","ifscCode":"HDFC0000123","beneficiaryName":"Meera Kulkarni","bankName":"HDFC Bank"}}'::jsonb, true)
on conflict (id) do update set
  display_name = excluded.display_name,
  email = excluded.email,
  phone = excluded.phone,
  business_name = excluded.business_name,
  city = excluded.city,
  state = excluded.state,
  payout_details = excluded.payout_details;
insert into public.sellers (id, display_name, email, phone, business_name, city, state, payout_details, is_active) values ('11111111-1111-4111-8111-000000000002', 'Ananya Craftworks', 'ananya@craftworks.in', '9876543212', 'Ananya Craftworks', 'Kolkata', 'West Bengal', '{"payoutUpiId":"ananya.craftworks@okaxis","payoutBankDetails":{"accountNumber":"60200345678912","ifscCode":"ICIC0000456","beneficiaryName":"Ananya Sen","bankName":"ICICI Bank"}}'::jsonb, true)
on conflict (id) do update set
  display_name = excluded.display_name,
  email = excluded.email,
  phone = excluded.phone,
  business_name = excluded.business_name,
  city = excluded.city,
  state = excluded.state,
  payout_details = excluded.payout_details;
insert into public.sellers (id, display_name, email, phone, business_name, city, state, payout_details, is_active) values ('11111111-1111-4111-8111-000000000003', 'Mitti Kala Arts', 'priya@mittikala.in', '9876543213', 'Mitti Kala Arts', 'Jaipur', 'Rajasthan', '{"payoutUpiId":"mittikala@okhdfcbank","payoutBankDetails":{"accountNumber":"70300456789123","ifscCode":"SBIN0000789","beneficiaryName":"Priya Sharma","bankName":"State Bank of India"}}'::jsonb, true)
on conflict (id) do update set
  display_name = excluded.display_name,
  email = excluded.email,
  phone = excluded.phone,
  business_name = excluded.business_name,
  city = excluded.city,
  state = excluded.state,
  payout_details = excluded.payout_details;
insert into public.sellers (id, display_name, email, phone, business_name, city, state, payout_details, is_active) values ('11111111-1111-4111-8111-000000000004', 'Oudh & Clay Aromas', 'kabir@oudhclay.in', '9876543214', 'Oudh & Clay Aromas', 'Lucknow', 'Uttar Pradesh', '{"payoutUpiId":"oudhclay@okicici","payoutBankDetails":{"accountNumber":"80400567891234","ifscCode":"AXIS0000123","beneficiaryName":"Kabir Verma","bankName":"Axis Bank"}}'::jsonb, true)
on conflict (id) do update set
  display_name = excluded.display_name,
  email = excluded.email,
  phone = excluded.phone,
  business_name = excluded.business_name,
  city = excluded.city,
  state = excluded.state,
  payout_details = excluded.payout_details;
insert into public.sellers (id, display_name, email, phone, business_name, city, state, payout_details, is_active) values ('11111111-1111-4111-8111-000000000005', 'Thread & Grain Studio', 'tanvi@threadgrain.in', '9876543215', 'Thread & Grain Studio', 'Ahmedabad', 'Gujarat', '{"payoutUpiId":"threadgrain@okaxis","payoutBankDetails":{"accountNumber":"90500678912345","ifscCode":"KKBK0000456","beneficiaryName":"Tanvi Patel","bankName":"Kotak Mahindra Bank"}}'::jsonb, true)
on conflict (id) do update set
  display_name = excluded.display_name,
  email = excluded.email,
  phone = excluded.phone,
  business_name = excluded.business_name,
  city = excluded.city,
  state = excluded.state,
  payout_details = excluded.payout_details;
insert into public.sellers (id, display_name, email, phone, business_name, city, state, payout_details, is_active) values ('11111111-1111-4111-8111-000000000006', 'Loop & Knot Knits', 'roshni@loopknot.in', '9876543216', 'Loop & Knot Knits', 'Kochi', 'Kerala', '{"payoutUpiId":"loopknot@okhdfcbank","payoutBankDetails":{"accountNumber":"10600789123456","ifscCode":"FDRL0000789","beneficiaryName":"Roshni Menon","bankName":"Federal Bank"}}'::jsonb, true)
on conflict (id) do update set
  display_name = excluded.display_name,
  email = excluded.email,
  phone = excluded.phone,
  business_name = excluded.business_name,
  city = excluded.city,
  state = excluded.state,
  payout_details = excluded.payout_details;

-- Categories
insert into public.categories (id, name, slug, description, icon_name, color_theme, image_url, sort_order, is_active, is_popular) values ('22222222-2222-4222-8222-000000000001', 'Handmade Flowers', 'handmade-flowers', 'Everlasting paper, crepe, and fabric botanicals sculpted by hand.', 'Flower2', 'from-rose-100 to-amber-50', '/images/categories/handmade-flowers.svg', 1, true, true)
on conflict (id) do update set
  name = excluded.name,
  slug = excluded.slug,
  description = excluded.description,
  icon_name = excluded.icon_name,
  color_theme = excluded.color_theme,
  image_url = excluded.image_url,
  sort_order = excluded.sort_order,
  is_active = excluded.is_active,
  is_popular = excluded.is_popular;
insert into public.categories (id, name, slug, description, icon_name, color_theme, image_url, sort_order, is_active, is_popular) values ('22222222-2222-4222-8222-000000000002', 'Jewellery', 'jewellery', 'Terracotta, resin, beaded, and brass wearable miniature arts.', 'Gem', 'from-amber-100 to-orange-50', '/images/categories/jewellery.svg', 2, true, true)
on conflict (id) do update set
  name = excluded.name,
  slug = excluded.slug,
  description = excluded.description,
  icon_name = excluded.icon_name,
  color_theme = excluded.color_theme,
  image_url = excluded.image_url,
  sort_order = excluded.sort_order,
  is_active = excluded.is_active,
  is_popular = excluded.is_popular;
insert into public.categories (id, name, slug, description, icon_name, color_theme, image_url, sort_order, is_active, is_popular) values ('22222222-2222-4222-8222-000000000003', 'Candles', 'candles', 'Hand-poured soy wax candles infused with indigenous botanicals.', 'Flame', 'from-orange-100 to-stone-50', '/images/categories/candles.svg', 3, true, true)
on conflict (id) do update set
  name = excluded.name,
  slug = excluded.slug,
  description = excluded.description,
  icon_name = excluded.icon_name,
  color_theme = excluded.color_theme,
  image_url = excluded.image_url,
  sort_order = excluded.sort_order,
  is_active = excluded.is_active,
  is_popular = excluded.is_popular;
insert into public.categories (id, name, slug, description, icon_name, color_theme, image_url, sort_order, is_active, is_popular) values ('22222222-2222-4222-8222-000000000004', 'Wall Art', 'wall-art', 'Original botanical illustrations, macrame tapestries, and textured canvas.', 'Palette', 'from-stone-100 to-orange-50', '/images/categories/wall-art.svg', 4, true, false)
on conflict (id) do update set
  name = excluded.name,
  slug = excluded.slug,
  description = excluded.description,
  icon_name = excluded.icon_name,
  color_theme = excluded.color_theme,
  image_url = excluded.image_url,
  sort_order = excluded.sort_order,
  is_active = excluded.is_active,
  is_popular = excluded.is_popular;
insert into public.categories (id, name, slug, description, icon_name, color_theme, image_url, sort_order, is_active, is_popular) values ('22222222-2222-4222-8222-000000000005', 'Crochet & Knitting', 'crochet-knitting', 'Intricately woven yarn decor, cozy plushies, and sustainable tote bags.', 'Scissors', 'from-emerald-100 to-amber-50', '/images/categories/crochet-knitting.svg', 5, true, true)
on conflict (id) do update set
  name = excluded.name,
  slug = excluded.slug,
  description = excluded.description,
  icon_name = excluded.icon_name,
  color_theme = excluded.color_theme,
  image_url = excluded.image_url,
  sort_order = excluded.sort_order,
  is_active = excluded.is_active,
  is_popular = excluded.is_popular;
insert into public.categories (id, name, slug, description, icon_name, color_theme, image_url, sort_order, is_active, is_popular) values ('22222222-2222-4222-8222-000000000006', 'Gifts', 'gifts', 'Thoughtfully curated artisan gift hampers and personalized keepsakes.', 'Gift', 'from-red-100 to-amber-50', '/images/categories/gifts.svg', 6, true, false)
on conflict (id) do update set
  name = excluded.name,
  slug = excluded.slug,
  description = excluded.description,
  icon_name = excluded.icon_name,
  color_theme = excluded.color_theme,
  image_url = excluded.image_url,
  sort_order = excluded.sort_order,
  is_active = excluded.is_active,
  is_popular = excluded.is_popular;

-- Products
insert into public.products (id, seller_id, category_id, title, slug, description, highlights, specifications, materials, dimensions, shipping_note, return_note, tags, price_inr, mrp_inr, stock, low_stock_threshold, images, status, is_new, is_bestseller, is_featured, created_at) values ('33333333-3333-4333-8333-000000000001', '11111111-1111-4111-8111-000000000001', '22222222-2222-4222-8222-000000000001', 'Everlasting Crepe Paper Peony Bouquet (Set of 3)', 'everlasting-crepe-paper-peony-bouquet', 'Handcrafted using archival Italian crepe paper. Each petal is individually shaped, colored, and sealed to create lifelike blooms that last for years without watering or fading.', array['100% handcrafted petal-by-petal using 180gsm premium Italian crepe', 'Everlasting botanicals — zero water, zero wilting, lasts for years', 'Bendable wired stems allow customized floral vase arrangements', 'Packed in a reinforced rigid gift tube with recycled tissue wrap']::text[], '[{"label":"Material","value":"Italian Crepe Paper & Coated Brass Floral Wire"},{"label":"Set Quantity","value":"3 Peony Stems (2 Open Blooms, 1 Bud)"},{"label":"Dimensions","value":"Approx. 35cm Height, 12cm Bloom Diameter"},{"label":"Care Instructions","value":"Dust gently with dry soft brush; keep away from water and direct harsh sunlight"},{"label":"Origin","value":"Handcrafted in Pune, Maharashtra"}]'::jsonb, array['Archival Italian Crepe Paper', 'Floral Wire', 'Pastel Pigments']::text[], '35cm height x 18cm width', 'Ships within 24-48 hours. Securely boxed in rigid botanical tube to prevent petal crushing.', '7-day replacement guarantee in the rare case of transit damage.', array['flowers', 'paper art', 'peony', 'home decor', 'everlasting']::text[], 1299, 1799, 12, 3, [{"url":"/images/products/peony-blush.svg"},{"url":"/images/products/wildflower-cloche.svg"},{"url":"/images/products/sunflower-linen.svg"}]::jsonb, 'active', true, true, true, '2026-03-01T10:00:00Z')
on conflict (id) do update set
  seller_id = excluded.seller_id,
  category_id = excluded.category_id,
  title = excluded.title,
  slug = excluded.slug,
  description = excluded.description,
  highlights = excluded.highlights,
  specifications = excluded.specifications,
  materials = excluded.materials,
  dimensions = excluded.dimensions,
  shipping_note = excluded.shipping_note,
  return_note = excluded.return_note,
  tags = excluded.tags,
  price_inr = excluded.price_inr,
  mrp_inr = excluded.mrp_inr,
  stock = excluded.stock,
  low_stock_threshold = excluded.low_stock_threshold,
  images = excluded.images,
  status = excluded.status,
  is_new = excluded.is_new,
  is_bestseller = excluded.is_bestseller,
  is_featured = excluded.is_featured;
insert into public.products (id, seller_id, category_id, title, slug, description, highlights, specifications, materials, dimensions, shipping_note, return_note, tags, price_inr, mrp_inr, stock, low_stock_threshold, images, status, is_new, is_bestseller, is_featured, created_at) values ('33333333-3333-4333-8333-000000000002', '11111111-1111-4111-8111-000000000001', '22222222-2222-4222-8222-000000000001', 'Miniature Wildflower Dome in Wooden Glass Cloche', 'miniature-wildflower-glass-cloche', 'Preserved delicate botanicals and sculpted tissue wildflowers mounted on a turned teakwood base with hand-blown dome. A serene desk centerpiece.', array['Hand-blown borosilicate glass dome with polished teak base', 'Naturally dried baby''s breath, statice, and sculpted paper florets', 'Sealed design keeps dust away permanently', 'Compact footprint, ideal for bedside tables and study desks']::text[], '[{"label":"Material","value":"Borosilicate Glass & Reclaimed Indian Teakwood"},{"label":"Dimensions","value":"15cm Height x 10cm Base Diameter"},{"label":"Weight","value":"320 grams"},{"label":"Origin","value":"Handcrafted in Pune, Maharashtra"}]'::jsonb, array['Preserved Botanicals', 'Teak Wood Base', 'Glass Cloche']::text[], '15cm height x 10cm diameter', 'Double bubble-wrapped and packed in a 5-ply corrugated safety box.', '7-day transit damage replacement guaranteed.', array['flowers', 'wildflower', 'desk decor', 'cloche']::text[], 849, 1199, 8, 3, [{"url":"/images/products/wildflower-cloche.svg"},{"url":"/images/products/peony-blush.svg"}]::jsonb, 'active', false, true, false, '2026-02-15T12:30:00Z')
on conflict (id) do update set
  seller_id = excluded.seller_id,
  category_id = excluded.category_id,
  title = excluded.title,
  slug = excluded.slug,
  description = excluded.description,
  highlights = excluded.highlights,
  specifications = excluded.specifications,
  materials = excluded.materials,
  dimensions = excluded.dimensions,
  shipping_note = excluded.shipping_note,
  return_note = excluded.return_note,
  tags = excluded.tags,
  price_inr = excluded.price_inr,
  mrp_inr = excluded.mrp_inr,
  stock = excluded.stock,
  low_stock_threshold = excluded.low_stock_threshold,
  images = excluded.images,
  status = excluded.status,
  is_new = excluded.is_new,
  is_bestseller = excluded.is_bestseller,
  is_featured = excluded.is_featured;
insert into public.products (id, seller_id, category_id, title, slug, description, highlights, specifications, materials, dimensions, shipping_note, return_note, tags, price_inr, mrp_inr, stock, low_stock_threshold, images, status, is_new, is_bestseller, is_featured, created_at) values ('33333333-3333-4333-8333-000000000003', '11111111-1111-4111-8111-000000000002', '22222222-2222-4222-8222-000000000001', 'Linen & Wire Rustic Sunflower Table Stem', 'linen-sunflower-table-stem', 'Warm golden sunflower handcrafted with hand-dyed linen petals and embroidered wool seed center. Radiates rustic countryside warmth.', array['Hand-dyed organic khadi linen petals with fray-resistant edging', 'French knot hand-embroidered seed center', 'Flexible stem adapts to tall bottles or wide ceramic jugs']::text[], '[{"label":"Material","value":"Hand-spun Khadi Linen & Pure Wool Thread"},{"label":"Length","value":"30cm Stem Length, 10cm Flower Diameter"},{"label":"Origin","value":"Handcrafted in Ahmedabad, Gujarat"}]'::jsonb, array['Pure Khadi Linen', 'Wool Embroidery', 'Coated Wire']::text[], '30cm length', 'Ships within 24 hours in flat protective envelope.', '7-day easy returns if unsatisfied.', array['sunflower', 'linen', 'dining decor']::text[], 599, 799, 15, 3, [{"url":"/images/products/sunflower-linen.svg"},{"url":"/images/products/peony-blush.svg"}]::jsonb, 'active', true, false, false, '2026-03-05T09:15:00Z')
on conflict (id) do update set
  seller_id = excluded.seller_id,
  category_id = excluded.category_id,
  title = excluded.title,
  slug = excluded.slug,
  description = excluded.description,
  highlights = excluded.highlights,
  specifications = excluded.specifications,
  materials = excluded.materials,
  dimensions = excluded.dimensions,
  shipping_note = excluded.shipping_note,
  return_note = excluded.return_note,
  tags = excluded.tags,
  price_inr = excluded.price_inr,
  mrp_inr = excluded.mrp_inr,
  stock = excluded.stock,
  low_stock_threshold = excluded.low_stock_threshold,
  images = excluded.images,
  status = excluded.status,
  is_new = excluded.is_new,
  is_bestseller = excluded.is_bestseller,
  is_featured = excluded.is_featured;
insert into public.products (id, seller_id, category_id, title, slug, description, highlights, specifications, materials, dimensions, shipping_note, return_note, tags, price_inr, mrp_inr, stock, low_stock_threshold, images, status, is_new, is_bestseller, is_featured, created_at) values ('33333333-3333-4333-8333-000000000004', '11111111-1111-4111-8111-000000000003', '22222222-2222-4222-8222-000000000002', 'Jaipur Terracotta Hand-Painted Tribal Jhumkas', 'jaipur-terracotta-tribal-jhumkas', 'Molded from refined river clay, kiln fired, and hand-painted with intricate Indian tribal Warli motifs in earthy terracotta and gold leaf.', array['Extremely lightweight on earlobes (less than 18 grams per pair)', 'Traditional kiln-baked riverbed terracotta for durable wear', 'Hand-painted with waterproof sealant coat to protect delicate motifs', 'Lead-free, nickel-free hypoallergenic ear hooks for sensitive ears']::text[], '[{"label":"Base Material","value":"Natural River Clay (Terracotta)"},{"label":"Hook Type","value":"Nickel-Free Gold-Tone Fish Hook"},{"label":"Weight","value":"18 grams (Pair)"},{"label":"Length","value":"6.2 cm"},{"label":"Origin","value":"Jaipur, Rajasthan"}]'::jsonb, array['Natural Baked Clay', 'Acrylic Paints', 'Nickel-Free Brass Hooks']::text[], '6cm length x 3cm width', 'Dispatched in velvet pouch inside a crush-proof artisan tin.', 'Replacement offered if transit damage occurs.', array['jewellery', 'terracotta', 'jhumka', 'handpainted', 'ethnic']::text[], 649, 999, 20, 3, [{"url":"/images/products/terracotta-jhumka.svg"},{"url":"/images/products/resin-pendant.svg"},{"url":"/images/products/brass-ring.svg"}]::jsonb, 'active', false, true, true, '2026-01-20T14:00:00Z')
on conflict (id) do update set
  seller_id = excluded.seller_id,
  category_id = excluded.category_id,
  title = excluded.title,
  slug = excluded.slug,
  description = excluded.description,
  highlights = excluded.highlights,
  specifications = excluded.specifications,
  materials = excluded.materials,
  dimensions = excluded.dimensions,
  shipping_note = excluded.shipping_note,
  return_note = excluded.return_note,
  tags = excluded.tags,
  price_inr = excluded.price_inr,
  mrp_inr = excluded.mrp_inr,
  stock = excluded.stock,
  low_stock_threshold = excluded.low_stock_threshold,
  images = excluded.images,
  status = excluded.status,
  is_new = excluded.is_new,
  is_bestseller = excluded.is_bestseller,
  is_featured = excluded.is_featured;
insert into public.products (id, seller_id, category_id, title, slug, description, highlights, specifications, materials, dimensions, shipping_note, return_note, tags, price_inr, mrp_inr, stock, low_stock_threshold, images, status, is_new, is_bestseller, is_featured, created_at) values ('33333333-3333-4333-8333-000000000005', '11111111-1111-4111-8111-000000000002', '22222222-2222-4222-8222-000000000002', 'Pressed Forget-Me-Not Floral Resin Pendant', 'pressed-forget-me-not-resin-pendant', 'Real miniature blue forget-me-not blossoms suspended in crystal-clear eco resin with an 18k gold-plated hypoallergenic chain.', array['Features genuine wildflowers hand-pressed in the Himalayan foothills', 'Non-yellowing, crystal-clear archival jewelry resin', '18K gold-plated stainless steel chain with lobster clasp']::text[], '[{"label":"Chain Length","value":"45 cm + 5 cm Extender"},{"label":"Pendant Diameter","value":"2.2 cm"},{"label":"Plating","value":"18K Gold PVD Coating (Tarnish Resistant)"},{"label":"Origin","value":"Dehradun, Uttarakhand"}]'::jsonb, array['Eco UV Resin', 'Real Pressed Flowers', '18K Gold Plated Chain']::text[], 'Chain: 45cm, Pendant: 2.2cm', 'Packed in a luxury magnetic gift box with care instructions.', '7-day replacement guarantee.', array['resin', 'pendant', 'necklace', 'botanical jewellery']::text[], 799, 1099, 14, 3, [{"url":"/images/products/resin-pendant.svg"},{"url":"/images/products/terracotta-jhumka.svg"}]::jsonb, 'active', true, false, false, '2026-02-28T16:45:00Z')
on conflict (id) do update set
  seller_id = excluded.seller_id,
  category_id = excluded.category_id,
  title = excluded.title,
  slug = excluded.slug,
  description = excluded.description,
  highlights = excluded.highlights,
  specifications = excluded.specifications,
  materials = excluded.materials,
  dimensions = excluded.dimensions,
  shipping_note = excluded.shipping_note,
  return_note = excluded.return_note,
  tags = excluded.tags,
  price_inr = excluded.price_inr,
  mrp_inr = excluded.mrp_inr,
  stock = excluded.stock,
  low_stock_threshold = excluded.low_stock_threshold,
  images = excluded.images,
  status = excluded.status,
  is_new = excluded.is_new,
  is_bestseller = excluded.is_bestseller,
  is_featured = excluded.is_featured;
insert into public.products (id, seller_id, category_id, title, slug, description, highlights, specifications, materials, dimensions, shipping_note, return_note, tags, price_inr, mrp_inr, stock, low_stock_threshold, images, status, is_new, is_bestseller, is_featured, created_at) values ('33333333-3333-4333-8333-000000000006', '11111111-1111-4111-8111-000000000003', '22222222-2222-4222-8222-000000000002', 'Hand-Hammered Raw Brass Lotus Statement Ring', 'hammered-brass-lotus-statement-ring', 'Adjustable artisanal ring cut and hand-textured from raw jeweller''s brass sheet, celebrating the sacred lotus motif.', array['Open-back band fits all Indian ring sizes (adjustable 12 to 20)', 'Hammered texture captures soft candlelight and natural ambient glow', 'Sealed with organic microcrystalline wax to prevent tarnishing']::text[], '[{"label":"Material","value":"Solid Jeweler''s Grade Sheet Brass"},{"label":"Size","value":"Free Size / Adjustable"},{"label":"Origin","value":"Moradabad, Uttar Pradesh"}]'::jsonb, array['Solid Jewellers Brass', 'Microcrystalline Wax Finish']::text[], 'Adjustable (Fits US 6-9)', 'Dispatched within 24 hours in a cotton drawstring pouch.', '7-day replacement policy.', array['brass', 'ring', 'statement ring', 'lotus']::text[], 499, 699, 18, 3, [{"url":"/images/products/brass-ring.svg"},{"url":"/images/products/resin-pendant.svg"}]::jsonb, 'active', false, false, false, '2026-02-10T11:20:00Z')
on conflict (id) do update set
  seller_id = excluded.seller_id,
  category_id = excluded.category_id,
  title = excluded.title,
  slug = excluded.slug,
  description = excluded.description,
  highlights = excluded.highlights,
  specifications = excluded.specifications,
  materials = excluded.materials,
  dimensions = excluded.dimensions,
  shipping_note = excluded.shipping_note,
  return_note = excluded.return_note,
  tags = excluded.tags,
  price_inr = excluded.price_inr,
  mrp_inr = excluded.mrp_inr,
  stock = excluded.stock,
  low_stock_threshold = excluded.low_stock_threshold,
  images = excluded.images,
  status = excluded.status,
  is_new = excluded.is_new,
  is_bestseller = excluded.is_bestseller,
  is_featured = excluded.is_featured;
insert into public.products (id, seller_id, category_id, title, slug, description, highlights, specifications, materials, dimensions, shipping_note, return_note, tags, price_inr, mrp_inr, stock, low_stock_threshold, images, status, is_new, is_bestseller, is_featured, created_at) values ('33333333-3333-4333-8333-000000000007', '11111111-1111-4111-8111-000000000004', '22222222-2222-4222-8222-000000000003', 'Kashmiri Saffron & Sandalwood Hand-Poured Soy Candle', 'kashmiri-saffron-and-sandalwood-candle', 'Hand-poured in a textured handmade ceramic bowl. Clean burning 100% natural soy wax infused with pure saffron strands and Mysore sandalwood essential oils.', array['100% natural GMO-free soy wax with organic lead-free cotton wick', 'Over 55 hours of soot-free, non-toxic slow clean burn', 'Infused with real GI-tagged Kashmiri saffron threads and Mysore sandalwood', 'Handmade reusable glazed stoneware crock — repurpose as tea cup or planter']::text[], '[{"label":"Wax Weight","value":"280 grams (Total weight: 520g)"},{"label":"Burn Time","value":"50 - 55 Hours"},{"label":"Vessel","value":"Hand-thrown Glazed Ceramic Stoneware"},{"label":"Fragrance Notes","value":"Top: Kashmiri Saffron; Heart: Sandalwood; Base: Amber"},{"label":"Origin","value":"Khurja, Uttar Pradesh"}]'::jsonb, array['100% Soy Wax', 'Cotton Wick', 'Ceramic Crock', 'Therapeutic Essential Oils']::text[], '280g / 55 Hours Burn Time', 'Packed with biodegradable cornstarch peanuts in insulated shipping box.', '7-day replacement for transit breakage.', array['candle', 'soy candle', 'saffron', 'sandalwood', 'aromatherapy']::text[], 899, 1299, 25, 3, [{"url":"/images/products/saffron-candle.svg"},{"url":"/images/products/marigold-pillar.svg"},{"url":"/images/products/jasmine-diyas.svg"}]::jsonb, 'active', false, true, true, '2026-01-15T08:00:00Z')
on conflict (id) do update set
  seller_id = excluded.seller_id,
  category_id = excluded.category_id,
  title = excluded.title,
  slug = excluded.slug,
  description = excluded.description,
  highlights = excluded.highlights,
  specifications = excluded.specifications,
  materials = excluded.materials,
  dimensions = excluded.dimensions,
  shipping_note = excluded.shipping_note,
  return_note = excluded.return_note,
  tags = excluded.tags,
  price_inr = excluded.price_inr,
  mrp_inr = excluded.mrp_inr,
  stock = excluded.stock,
  low_stock_threshold = excluded.low_stock_threshold,
  images = excluded.images,
  status = excluded.status,
  is_new = excluded.is_new,
  is_bestseller = excluded.is_bestseller,
  is_featured = excluded.is_featured;
insert into public.products (id, seller_id, category_id, title, slug, description, highlights, specifications, materials, dimensions, shipping_note, return_note, tags, price_inr, mrp_inr, stock, low_stock_threshold, images, status, is_new, is_bestseller, is_featured, created_at) values ('33333333-3333-4333-8333-000000000008', '11111111-1111-4111-8111-000000000004', '22222222-2222-4222-8222-000000000003', 'Marigold & Cinnamon Hand-Rolled Festive Pillar Candle', 'marigold-cinnamon-festive-pillar-candle', 'Natural honeycomb beeswax rolled by hand around dried golden marigold petals and whole cinnamon bark.', array['Pure unbleached Indian forest beeswax emits natural negative ions', 'Hand-rolled honeycomb texture embedded with marigold petals', 'Delicate natural honey and Ceylon cinnamon scent with no synthetics']::text[], '[{"label":"Wax Type","value":"100% Raw Forest Honeycomb Beeswax"},{"label":"Height","value":"12 cm (Diameter: 5 cm)"},{"label":"Burn Time","value":"28 Hours"},{"label":"Origin","value":"Himachal Pradesh"}]'::jsonb, array['Pure Indian Beeswax', 'Organic Marigold Petals', 'Cinnamon']::text[], '12cm height x 5cm diameter', 'Protected in kraft honeycomb wrap.', '7-day replacement policy.', array['beeswax', 'marigold', 'cinnamon', 'festive']::text[], 499, 650, 30, 3, [{"url":"/images/products/marigold-pillar.svg"},{"url":"/images/products/saffron-candle.svg"}]::jsonb, 'active', true, false, false, '2026-03-02T13:10:00Z')
on conflict (id) do update set
  seller_id = excluded.seller_id,
  category_id = excluded.category_id,
  title = excluded.title,
  slug = excluded.slug,
  description = excluded.description,
  highlights = excluded.highlights,
  specifications = excluded.specifications,
  materials = excluded.materials,
  dimensions = excluded.dimensions,
  shipping_note = excluded.shipping_note,
  return_note = excluded.return_note,
  tags = excluded.tags,
  price_inr = excluded.price_inr,
  mrp_inr = excluded.mrp_inr,
  stock = excluded.stock,
  low_stock_threshold = excluded.low_stock_threshold,
  images = excluded.images,
  status = excluded.status,
  is_new = excluded.is_new,
  is_bestseller = excluded.is_bestseller,
  is_featured = excluded.is_featured;
insert into public.products (id, seller_id, category_id, title, slug, description, highlights, specifications, materials, dimensions, shipping_note, return_note, tags, price_inr, mrp_inr, stock, low_stock_threshold, images, status, is_new, is_bestseller, is_featured, created_at) values ('33333333-3333-4333-8333-000000000009', '11111111-1111-4111-8111-000000000004', '22222222-2222-4222-8222-000000000003', 'Jasmine Mogra Soy Wax Terracotta Diyas (Set of 4)', 'jasmine-mogra-terracotta-diyas-set-of-4', 'Re-usable baked earthen pots filled with intoxicating Madurai Mogra scented soy wax and lead-free cotton wicks.', array['Potter-thrown earthenware diyas with festive gold-painted rim', 'Infused with Madurai Mogra floral essential oils', 'Each diya burns for 10+ hours; refillable with tea-lights later']::text[], '[{"label":"Quantity","value":"Set of 4 Diyas"},{"label":"Individual Burn Time","value":"10 - 12 Hours"},{"label":"Origin","value":"Madurai, Tamil Nadu"}]'::jsonb, array['Clay Diya', 'Soy Wax', 'Mogra Floral Extract']::text[], 'Set of 4, each 65g', 'Dispatched in festive gift packaging.', '7-day transit replacement guaranteed.', array['diya', 'mogra', 'jasmine', 'pooja', 'gift']::text[], 549, 750, 22, 3, [{"url":"/images/products/jasmine-diyas.svg"},{"url":"/images/products/saffron-candle.svg"}]::jsonb, 'active', false, true, false, '2026-02-05T15:30:00Z')
on conflict (id) do update set
  seller_id = excluded.seller_id,
  category_id = excluded.category_id,
  title = excluded.title,
  slug = excluded.slug,
  description = excluded.description,
  highlights = excluded.highlights,
  specifications = excluded.specifications,
  materials = excluded.materials,
  dimensions = excluded.dimensions,
  shipping_note = excluded.shipping_note,
  return_note = excluded.return_note,
  tags = excluded.tags,
  price_inr = excluded.price_inr,
  mrp_inr = excluded.mrp_inr,
  stock = excluded.stock,
  low_stock_threshold = excluded.low_stock_threshold,
  images = excluded.images,
  status = excluded.status,
  is_new = excluded.is_new,
  is_bestseller = excluded.is_bestseller,
  is_featured = excluded.is_featured;
insert into public.products (id, seller_id, category_id, title, slug, description, highlights, specifications, materials, dimensions, shipping_note, return_note, tags, price_inr, mrp_inr, stock, low_stock_threshold, images, status, is_new, is_bestseller, is_featured, created_at) values ('33333333-3333-4333-8333-000000000010', '11111111-1111-4111-8111-000000000005', '22222222-2222-4222-8222-000000000004', 'Boho Macrame ''Sunset over Thar'' Wall Tapestry', 'boho-macrame-sunset-wall-hanging', 'Hand-knotted with 100% combed natural cotton cord dyed with pomegranate rind and madder root. Suspended on a salvaged teak dowel.', array['Over 40 hours of artisanal hand-knotting by master fiber artisans', 'Naturally dyed with madder root and turmeric for earthy ombre gradient', 'Suspended on hand-sanded teak driftwood with mounted hanging cord', 'Adds acoustic dampening and tactile softness to living spaces']::text[], '[{"label":"Dimensions","value":"70cm Width x 85cm Length (including fringe)"},{"label":"Fiber","value":"4mm 3-ply 100% Organic Indian Cotton"},{"label":"Dowel","value":"Salvaged Teak Wood"},{"label":"Origin","value":"Pondicherry"}]'::jsonb, array['Natural Cotton Cord', 'Plant-based Dye', 'Reclaimed Teak']::text[], '70cm width x 85cm length', 'Carefully rolled on wooden dowel and wrapped in moisture-proof linen wrap.', '7-day satisfaction replacement policy.', array['macrame', 'wall art', 'tapestry', 'boho', 'fiber art']::text[], 1899, 2699, 6, 3, [{"url":"/images/products/macrame-sunset.svg"},{"url":"/images/products/terracotta-tile.svg"},{"url":"/images/products/pichwai-frame.svg"}]::jsonb, 'active', false, true, true, '2026-01-25T11:00:00Z')
on conflict (id) do update set
  seller_id = excluded.seller_id,
  category_id = excluded.category_id,
  title = excluded.title,
  slug = excluded.slug,
  description = excluded.description,
  highlights = excluded.highlights,
  specifications = excluded.specifications,
  materials = excluded.materials,
  dimensions = excluded.dimensions,
  shipping_note = excluded.shipping_note,
  return_note = excluded.return_note,
  tags = excluded.tags,
  price_inr = excluded.price_inr,
  mrp_inr = excluded.mrp_inr,
  stock = excluded.stock,
  low_stock_threshold = excluded.low_stock_threshold,
  images = excluded.images,
  status = excluded.status,
  is_new = excluded.is_new,
  is_bestseller = excluded.is_bestseller,
  is_featured = excluded.is_featured;
insert into public.products (id, seller_id, category_id, title, slug, description, highlights, specifications, materials, dimensions, shipping_note, return_note, tags, price_inr, mrp_inr, stock, low_stock_threshold, images, status, is_new, is_bestseller, is_featured, created_at) values ('33333333-3333-4333-8333-000000000011', '11111111-1111-4111-8111-000000000003', '22222222-2222-4222-8222-000000000004', 'Botanical Monstera Terracotta Relief Wall Tile', 'botanical-monstera-terracotta-relief-tile', 'Hand-pressed clay tile featuring botanical leaf imprint with chalk white patina glaze. Ready to hang with hemp rope hanger.', array['Created from real plant impressions pressed into wet river clay', 'Two-tone natural terracotta with matte whitewash chalk finish', 'Built-in brass keyhole slot for flush wall mounting']::text[], '[{"label":"Size","value":"20cm x 20cm (Thickness: 2cm)"},{"label":"Weight","value":"650 grams"},{"label":"Origin","value":"Kolkata, West Bengal"}]'::jsonb, array['Kolkata River Clay', 'Mineral Pigment Glaze']::text[], '20cm x 20cm x 2cm', 'Foam-cushioned in wooden-frame reinforced carton.', '7-day transit damage replacement guaranteed.', array['terracotta', 'wall tile', 'botanical', 'monstera']::text[], 949, 1350, 9, 3, [{"url":"/images/products/terracotta-tile.svg"},{"url":"/images/products/macrame-sunset.svg"}]::jsonb, 'active', true, false, false, '2026-03-03T17:15:00Z')
on conflict (id) do update set
  seller_id = excluded.seller_id,
  category_id = excluded.category_id,
  title = excluded.title,
  slug = excluded.slug,
  description = excluded.description,
  highlights = excluded.highlights,
  specifications = excluded.specifications,
  materials = excluded.materials,
  dimensions = excluded.dimensions,
  shipping_note = excluded.shipping_note,
  return_note = excluded.return_note,
  tags = excluded.tags,
  price_inr = excluded.price_inr,
  mrp_inr = excluded.mrp_inr,
  stock = excluded.stock,
  low_stock_threshold = excluded.low_stock_threshold,
  images = excluded.images,
  status = excluded.status,
  is_new = excluded.is_new,
  is_bestseller = excluded.is_bestseller,
  is_featured = excluded.is_featured;
insert into public.products (id, seller_id, category_id, title, slug, description, highlights, specifications, materials, dimensions, shipping_note, return_note, tags, price_inr, mrp_inr, stock, low_stock_threshold, images, status, is_new, is_bestseller, is_featured, created_at) values ('33333333-3333-4333-8333-000000000012', '11111111-1111-4111-8111-000000000005', '22222222-2222-4222-8222-000000000004', 'Pichwai Lotus & Cow Folk Art on Handmade Cotton Rag', 'pichwai-cows-handmade-paper-framed-art', 'Contemporary miniature Pichwai painting executed with natural stone colors on 300gsm deckle-edge handmade rag paper, framed in pine wood.', array['Painted with natural mineral pigments (Geru, Neel, and 24K gold foil accent)', 'Traditional Nathdwara school miniature technique', 'Museum-grade shatterproof acrylic glass and solid pine frame included']::text[], '[{"label":"Framed Size","value":"32cm x 42cm"},{"label":"Paper","value":"100% Recycled Cotton Rag Deckle Edge (300gsm)"},{"label":"Origin","value":"Udaipur, Rajasthan"}]'::jsonb, array['Handmade Rag Paper', 'Natural Stone Pigments', 'Pine Frame']::text[], '32cm x 42cm framed', 'Corner-guarded with wooden crate protection.', '7-day replacement guarantee.', array['pichwai', 'folk art', 'painting', 'traditional']::text[], 2499, 3200, 4, 3, [{"url":"/images/products/pichwai-frame.svg"},{"url":"/images/products/macrame-sunset.svg"}]::jsonb, 'active', false, true, false, '2026-02-12T10:00:00Z')
on conflict (id) do update set
  seller_id = excluded.seller_id,
  category_id = excluded.category_id,
  title = excluded.title,
  slug = excluded.slug,
  description = excluded.description,
  highlights = excluded.highlights,
  specifications = excluded.specifications,
  materials = excluded.materials,
  dimensions = excluded.dimensions,
  shipping_note = excluded.shipping_note,
  return_note = excluded.return_note,
  tags = excluded.tags,
  price_inr = excluded.price_inr,
  mrp_inr = excluded.mrp_inr,
  stock = excluded.stock,
  low_stock_threshold = excluded.low_stock_threshold,
  images = excluded.images,
  status = excluded.status,
  is_new = excluded.is_new,
  is_bestseller = excluded.is_bestseller,
  is_featured = excluded.is_featured;
insert into public.products (id, seller_id, category_id, title, slug, description, highlights, specifications, materials, dimensions, shipping_note, return_note, tags, price_inr, mrp_inr, stock, low_stock_threshold, images, status, is_new, is_bestseller, is_featured, created_at) values ('33333333-3333-4333-8333-000000000013', '11111111-1111-4111-8111-000000000006', '22222222-2222-4222-8222-000000000005', 'Pastel Vintage Granny Square Crochet Tote Bag', 'pastel-granny-square-crochet-tote', 'Sturdy yet soft shoulder tote crocheted with 100% mercerized milk cotton yarn. Features a reinforced cotton linen lining and inner zipper pocket.', array['Each bag features 13 individual heirloom granny squares joined by hand', 'Heavy-duty cotton duck lining ensures no sagging under weight', 'Internal zipper pocket for phone, keys, and cards', 'Machine washable on gentle cycle inside a laundry mesh bag']::text[], '[{"label":"Bag Dimensions","value":"36cm Width x 38cm Height"},{"label":"Shoulder Strap Drop","value":"28cm (Comfortable over thick jackets)"},{"label":"Weight Capacity","value":"Tested up to 5 kg"},{"label":"Origin","value":"Kochi, Kerala"}]'::jsonb, array['Mercerized Cotton Yarn', 'Cotton Duck Lining', 'Brass Zip']::text[], '36cm x 38cm with 28cm strap drop', 'Folded in eco-friendly cotton tote dustbag.', '7-day hassle-free replacement.', array['crochet', 'tote bag', 'granny square', 'boho bag']::text[], 1199, 1699, 11, 3, [{"url":"/images/products/crochet-tote.svg"},{"url":"/images/products/crochet-tulip.svg"}]::jsonb, 'active', true, true, true, '2026-02-24T14:40:00Z')
on conflict (id) do update set
  seller_id = excluded.seller_id,
  category_id = excluded.category_id,
  title = excluded.title,
  slug = excluded.slug,
  description = excluded.description,
  highlights = excluded.highlights,
  specifications = excluded.specifications,
  materials = excluded.materials,
  dimensions = excluded.dimensions,
  shipping_note = excluded.shipping_note,
  return_note = excluded.return_note,
  tags = excluded.tags,
  price_inr = excluded.price_inr,
  mrp_inr = excluded.mrp_inr,
  stock = excluded.stock,
  low_stock_threshold = excluded.low_stock_threshold,
  images = excluded.images,
  status = excluded.status,
  is_new = excluded.is_new,
  is_bestseller = excluded.is_bestseller,
  is_featured = excluded.is_featured;
insert into public.products (id, seller_id, category_id, title, slug, description, highlights, specifications, materials, dimensions, shipping_note, return_note, tags, price_inr, mrp_inr, stock, low_stock_threshold, images, status, is_new, is_bestseller, is_featured, created_at) values ('33333333-3333-4333-8333-000000000014', '11111111-1111-4111-8111-000000000006', '22222222-2222-4222-8222-000000000005', 'Crochet Blossom Tulip Pot Dashboard / Desk Companion', 'crochet-tulip-pot-car-dashboard-charm', 'Hand-knitted mini terracotta-look pot with pastel pink and yellow tulips with bobbing springs. Sweetest thoughtful desk accessory.', array['Internal steel spring makes the tulips gently bob with car motion or desk taps', 'Includes non-marking removable double-sided adhesive pad for dashboard mounting', 'Handcrafted with pill-resistant soft milk yarn']::text[], '[{"label":"Height","value":"12 cm"},{"label":"Base Diameter","value":"6 cm"},{"label":"Origin","value":"Kochi, Kerala"}]'::jsonb, array['Soft Acrylic & Cotton Blend', 'Steel Spring', 'Cotton Stuffing']::text[], '12cm height x 6cm diameter', 'Ships in rigid gift box.', '7-day replacement policy.', array['crochet', 'tulip', 'desk toy', 'car charm']::text[], 449, 599, 28, 3, [{"url":"/images/products/crochet-tulip.svg"},{"url":"/images/products/crochet-tote.svg"}]::jsonb, 'active', false, true, false, '2026-01-30T09:00:00Z')
on conflict (id) do update set
  seller_id = excluded.seller_id,
  category_id = excluded.category_id,
  title = excluded.title,
  slug = excluded.slug,
  description = excluded.description,
  highlights = excluded.highlights,
  specifications = excluded.specifications,
  materials = excluded.materials,
  dimensions = excluded.dimensions,
  shipping_note = excluded.shipping_note,
  return_note = excluded.return_note,
  tags = excluded.tags,
  price_inr = excluded.price_inr,
  mrp_inr = excluded.mrp_inr,
  stock = excluded.stock,
  low_stock_threshold = excluded.low_stock_threshold,
  images = excluded.images,
  status = excluded.status,
  is_new = excluded.is_new,
  is_bestseller = excluded.is_bestseller,
  is_featured = excluded.is_featured;
insert into public.products (id, seller_id, category_id, title, slug, description, highlights, specifications, materials, dimensions, shipping_note, return_note, tags, price_inr, mrp_inr, stock, low_stock_threshold, images, status, is_new, is_bestseller, is_featured, created_at) values ('33333333-3333-4333-8333-000000000015', '11111111-1111-4111-8111-000000000001', '22222222-2222-4222-8222-000000000006', 'Artisan Chai Ritual Handmade Gift Hamper', 'artisan-tea-light-and-ceramic-mug-gift-box', 'Includes 1 hand-thrown stoneware terracotta chai kulhar mug, 2 honey-infused beeswax candles, and a hand-carved sheesham wooden coaster.', array['Curated gift hamper celebrating the sacred Indian chai ritual', 'Hand-thrown 250ml stoneware kulhar (microwave and dishwasher safe)', '2 hand-poured beeswax scented tea-lights with 5 hours burn each', 'Carved sheesham coaster and handwritten artisan note card']::text[], '[{"label":"Box Contents","value":"1 Ceramic Kulhar, 1 Wooden Coaster, 2 Beeswax Candles"},{"label":"Mug Capacity","value":"250 ml"},{"label":"Gift Box","value":"Sturdy Gold-Embossed Rigid Kraft Box with Silk Ribbon"},{"label":"Origin","value":"Handcrafted across Rajasthan & UP"}]'::jsonb, array['Stoneware Clay', 'Beeswax', 'Sheesham Wood', 'Kraft Gift Box']::text[], 'Hamper Box: 25cm x 20cm x 12cm', 'Gift wrapped and ready for presenting directly to recipient.', 'Free replacement if damaged during courier transit.', array['gift box', 'hamper', 'ceramic mug', 'chai', 'artisan gift']::text[], 1599, 2199, 10, 3, [{"url":"/images/products/gift-chai-box.svg"},{"url":"/images/products/brass-bookmark.svg"},{"url":"/images/products/saffron-candle.svg"}]::jsonb, 'active', true, true, true, '2026-03-04T12:00:00Z')
on conflict (id) do update set
  seller_id = excluded.seller_id,
  category_id = excluded.category_id,
  title = excluded.title,
  slug = excluded.slug,
  description = excluded.description,
  highlights = excluded.highlights,
  specifications = excluded.specifications,
  materials = excluded.materials,
  dimensions = excluded.dimensions,
  shipping_note = excluded.shipping_note,
  return_note = excluded.return_note,
  tags = excluded.tags,
  price_inr = excluded.price_inr,
  mrp_inr = excluded.mrp_inr,
  stock = excluded.stock,
  low_stock_threshold = excluded.low_stock_threshold,
  images = excluded.images,
  status = excluded.status,
  is_new = excluded.is_new,
  is_bestseller = excluded.is_bestseller,
  is_featured = excluded.is_featured;
insert into public.products (id, seller_id, category_id, title, slug, description, highlights, specifications, materials, dimensions, shipping_note, return_note, tags, price_inr, mrp_inr, stock, low_stock_threshold, images, status, is_new, is_bestseller, is_featured, created_at) values ('33333333-3333-4333-8333-000000000016', '11111111-1111-4111-8111-000000000003', '22222222-2222-4222-8222-000000000006', 'Hand-Etched Solid Brass Lotus & Moon Bookmark', 'personalized-brass-calligraphy-bookmark', 'Solid brass sheet hand-cut with filigree cutouts and finished with an organic silk tassel. Comes wrapped in lokta handmade paper pouch.', array['Delicate laser-cut filigree lotus with hand-polished satin finish', 'Real mulberry silk tassel in auspicious deep saffron', 'Ultra-slim 0.5mm profile doesn''t crease or damage book spines']::text[], '[{"label":"Material","value":"Solid Jeweler''s Brass (0.5mm thickness)"},{"label":"Dimensions","value":"12cm x 3.2cm (Tassel length: 10cm)"},{"label":"Origin","value":"Moradabad, Uttar Pradesh"}]'::jsonb, array['Pure Raw Brass', 'Mulberry Silk Tassel', 'Lokta Envelope']::text[], '12cm x 3cm', 'Packed in handmade Himalayan lokta paper gift sleeve.', '7-day replacement guarantee.', array['bookmark', 'brass', 'reader gift', 'stationery']::text[], 399, 550, 35, 3, [{"url":"/images/products/brass-bookmark.svg"},{"url":"/images/products/gift-chai-box.svg"}]::jsonb, 'active', false, false, false, '2026-02-18T16:20:00Z')
on conflict (id) do update set
  seller_id = excluded.seller_id,
  category_id = excluded.category_id,
  title = excluded.title,
  slug = excluded.slug,
  description = excluded.description,
  highlights = excluded.highlights,
  specifications = excluded.specifications,
  materials = excluded.materials,
  dimensions = excluded.dimensions,
  shipping_note = excluded.shipping_note,
  return_note = excluded.return_note,
  tags = excluded.tags,
  price_inr = excluded.price_inr,
  mrp_inr = excluded.mrp_inr,
  stock = excluded.stock,
  low_stock_threshold = excluded.low_stock_threshold,
  images = excluded.images,
  status = excluded.status,
  is_new = excluded.is_new,
  is_bestseller = excluded.is_bestseller,
  is_featured = excluded.is_featured;

-- Banners
insert into public.banners (id, image_url, headline, subtext, button_label, link, badge, bg_gradient, pattern_type, sort_order, is_active) values ('55555555-5555-4555-8555-000000000001', '/images/banners/banner-1.svg', 'Handmade with Love, Rooted in Indian Craft', 'Discover slow-made artisanal decor, scented soy candles & botanical frames.', 'Explore Collection', '/categories', 'Festive Collection 2026', 'from-[#C8553D] via-[#B84E37] to-[#8C3A27]', 'floral', 1, true)
on conflict (id) do update set
  image_url = excluded.image_url,
  headline = excluded.headline,
  subtext = excluded.subtext,
  button_label = excluded.button_label,
  link = excluded.link,
  badge = excluded.badge,
  bg_gradient = excluded.bg_gradient,
  pattern_type = excluded.pattern_type,
  sort_order = excluded.sort_order,
  is_active = excluded.is_active;
insert into public.banners (id, image_url, headline, subtext, button_label, link, badge, bg_gradient, pattern_type, sort_order, is_active) values ('55555555-5555-4555-8555-000000000002', '/images/banners/banner-2.svg', 'Terracotta Jewellery & Hand-Woven Crochet', 'Handmade by independent artisans and women-led craft studios across India.', 'Shop Handcrafted', '/category/jewellery', 'Direct from Creators', 'from-[#994729] via-[#853D22] to-[#5C2A18]', 'dots', 2, true)
on conflict (id) do update set
  image_url = excluded.image_url,
  headline = excluded.headline,
  subtext = excluded.subtext,
  button_label = excluded.button_label,
  link = excluded.link,
  badge = excluded.badge,
  bg_gradient = excluded.bg_gradient,
  pattern_type = excluded.pattern_type,
  sort_order = excluded.sort_order,
  is_active = excluded.is_active;
insert into public.banners (id, image_url, headline, subtext, button_label, link, badge, bg_gradient, pattern_type, sort_order, is_active) values ('55555555-5555-4555-8555-000000000003', '/images/banners/banner-3.svg', 'Everlasting Floral Paper Sculptures', 'Custom botanical arrangements crafted petal-by-petal that never wither.', 'Browse Flowers', '/category/handmade-flowers', 'Limited Artisan Drops', 'from-[#7A4B3A] via-[#63392A] to-[#45261C]', 'waves', 3, true)
on conflict (id) do update set
  image_url = excluded.image_url,
  headline = excluded.headline,
  subtext = excluded.subtext,
  button_label = excluded.button_label,
  link = excluded.link,
  badge = excluded.badge,
  bg_gradient = excluded.bg_gradient,
  pattern_type = excluded.pattern_type,
  sort_order = excluded.sort_order,
  is_active = excluded.is_active;

-- Reviews (seeded demo authors intentionally have no auth account)
insert into public.reviews (id, product_id, user_id, author_name, rating, title, comment, is_verified_purchase, is_hidden, created_at) values ('44444444-4444-4444-8444-000000000001', '33333333-3333-4333-8333-000000000001', '66666666-6666-4666-8666-000000000001', 'Ananya Deshmukh', 5, 'Mesmerizing craftsmanship! Looks real.', 'I ordered this for my living room credenza. The level of detail on the crepe paper petals is unbelievable — everyone who visits touches them thinking they are fresh garden peonies. Safe eco-friendly packaging too!', true, false, '2026-03-05T14:30:00Z')
on conflict (id) do update set
  product_id = excluded.product_id,
  author_name = excluded.author_name,
  rating = excluded.rating,
  title = excluded.title,
  comment = excluded.comment,
  is_verified_purchase = excluded.is_verified_purchase,
  is_hidden = excluded.is_hidden;
insert into public.reviews (id, product_id, user_id, author_name, rating, title, comment, is_verified_purchase, is_hidden, created_at) values ('44444444-4444-4444-8444-000000000002', '33333333-3333-4333-8333-000000000001', '66666666-6666-4666-8666-000000000002', 'Rohit Malhotra', 5, 'Perfect anniversary gift for my wife', 'Arrived in pristine condition. Since real flowers wilt in 2 days, these everlasting peonies are worth every rupee. Support local Indian artists!', true, false, '2026-03-02T11:20:00Z')
on conflict (id) do update set
  product_id = excluded.product_id,
  author_name = excluded.author_name,
  rating = excluded.rating,
  title = excluded.title,
  comment = excluded.comment,
  is_verified_purchase = excluded.is_verified_purchase,
  is_hidden = excluded.is_hidden;
insert into public.reviews (id, product_id, user_id, author_name, rating, title, comment, is_verified_purchase, is_hidden, created_at) values ('44444444-4444-4444-8444-000000000003', '33333333-3333-4333-8333-000000000001', '66666666-6666-4666-8666-000000000003', 'Kavita S.', 4, 'Delicate and gorgeous, slightly smaller stem', 'The color gradients on the blush petals are stunning. The stems are slightly more pliable than expected, but easy to arrange in a ceramic vase.', true, false, '2026-02-28T09:15:00Z')
on conflict (id) do update set
  product_id = excluded.product_id,
  author_name = excluded.author_name,
  rating = excluded.rating,
  title = excluded.title,
  comment = excluded.comment,
  is_verified_purchase = excluded.is_verified_purchase,
  is_hidden = excluded.is_hidden;
insert into public.reviews (id, product_id, user_id, author_name, rating, title, comment, is_verified_purchase, is_hidden, created_at) values ('44444444-4444-4444-8444-000000000004', '33333333-3333-4333-8333-000000000004', '66666666-6666-4666-8666-000000000004', 'Shreya Nair', 5, 'Lightweight and stunning terracotta work', 'I was worried terracotta jhumkas would be heavy on my earlobes, but these are so featherlight! The hand-painted Warli tribal art is neat and vibrant. Received endless compliments at a family sangeet.', true, false, '2026-03-06T16:00:00Z')
on conflict (id) do update set
  product_id = excluded.product_id,
  author_name = excluded.author_name,
  rating = excluded.rating,
  title = excluded.title,
  comment = excluded.comment,
  is_verified_purchase = excluded.is_verified_purchase,
  is_hidden = excluded.is_hidden;
insert into public.reviews (id, product_id, user_id, author_name, rating, title, comment, is_verified_purchase, is_hidden, created_at) values ('44444444-4444-4444-8444-000000000005', '33333333-3333-4333-8333-000000000004', '66666666-6666-4666-8666-000000000005', 'Deepa Ramanathan', 5, 'Pure handcrafted excellence from Jaipur', 'You can feel the artisan touch. The baked clay feels earthy and authentic. Comes with extra secure silicone backings. 10/10 recommendation.', true, false, '2026-02-25T18:45:00Z')
on conflict (id) do update set
  product_id = excluded.product_id,
  author_name = excluded.author_name,
  rating = excluded.rating,
  title = excluded.title,
  comment = excluded.comment,
  is_verified_purchase = excluded.is_verified_purchase,
  is_hidden = excluded.is_hidden;
insert into public.reviews (id, product_id, user_id, author_name, rating, title, comment, is_verified_purchase, is_hidden, created_at) values ('44444444-4444-4444-8444-000000000006', '33333333-3333-4333-8333-000000000004', '66666666-6666-4666-8666-000000000006', 'Pooja Varma', 4, 'Beautiful ethnic piece, quick delivery', 'Terracotta color matches my cotton sarees perfectly. Fast delivery to Bengaluru in 3 days.', true, false, '2026-02-18T10:10:00Z')
on conflict (id) do update set
  product_id = excluded.product_id,
  author_name = excluded.author_name,
  rating = excluded.rating,
  title = excluded.title,
  comment = excluded.comment,
  is_verified_purchase = excluded.is_verified_purchase,
  is_hidden = excluded.is_hidden;
insert into public.reviews (id, product_id, user_id, author_name, rating, title, comment, is_verified_purchase, is_hidden, created_at) values ('44444444-4444-4444-8444-000000000007', '33333333-3333-4333-8333-000000000007', '66666666-6666-4666-8666-000000000007', 'Vikram Sethi', 5, 'The scent of authentic Mysore sandalwood!', 'Unlike synthetic store candles, this burns clean without any headache or black soot. The ceramic container is so pretty that I plan to reuse it as a tea cup once the wax is done.', true, false, '2026-03-04T20:10:00Z')
on conflict (id) do update set
  product_id = excluded.product_id,
  author_name = excluded.author_name,
  rating = excluded.rating,
  title = excluded.title,
  comment = excluded.comment,
  is_verified_purchase = excluded.is_verified_purchase,
  is_hidden = excluded.is_hidden;
insert into public.reviews (id, product_id, user_id, author_name, rating, title, comment, is_verified_purchase, is_hidden, created_at) values ('44444444-4444-4444-8444-000000000008', '33333333-3333-4333-8333-000000000007', '66666666-6666-4666-8666-000000000008', 'Neha Iyer', 5, 'Brought calm to my evening reading nook', 'Natural saffron strands visible on the wax surface. Gentle throw that fills the whole bedroom with temple-like serenity.', true, false, '2026-02-27T12:00:00Z')
on conflict (id) do update set
  product_id = excluded.product_id,
  author_name = excluded.author_name,
  rating = excluded.rating,
  title = excluded.title,
  comment = excluded.comment,
  is_verified_purchase = excluded.is_verified_purchase,
  is_hidden = excluded.is_hidden;
insert into public.reviews (id, product_id, user_id, author_name, rating, title, comment, is_verified_purchase, is_hidden, created_at) values ('44444444-4444-4444-8444-000000000009', '33333333-3333-4333-8333-000000000010', '66666666-6666-4666-8666-000000000009', 'Arjun Mathur', 5, 'Transformed our bare bedroom wall', 'High quality heavy cotton cords and the teak branch has natural rustic character. The natural plant dye gives a warm sunset ombre tone that looks very organic.', true, false, '2026-03-01T15:20:00Z')
on conflict (id) do update set
  product_id = excluded.product_id,
  author_name = excluded.author_name,
  rating = excluded.rating,
  title = excluded.title,
  comment = excluded.comment,
  is_verified_purchase = excluded.is_verified_purchase,
  is_hidden = excluded.is_hidden;
insert into public.reviews (id, product_id, user_id, author_name, rating, title, comment, is_verified_purchase, is_hidden, created_at) values ('44444444-4444-4444-8444-000000000010', '33333333-3333-4333-8333-000000000010', '66666666-6666-4666-8666-000000000010', 'Manisha G.', 4, 'Impressive craftsmanship and texture', 'Takes a couple minutes of gentle finger-combing to straighten the fringe after unboxing, but once hung it looks breathtaking.', true, false, '2026-02-20T17:35:00Z')
on conflict (id) do update set
  product_id = excluded.product_id,
  author_name = excluded.author_name,
  rating = excluded.rating,
  title = excluded.title,
  comment = excluded.comment,
  is_verified_purchase = excluded.is_verified_purchase,
  is_hidden = excluded.is_hidden;
insert into public.reviews (id, product_id, user_id, author_name, rating, title, comment, is_verified_purchase, is_hidden, created_at) values ('44444444-4444-4444-8444-000000000011', '33333333-3333-4333-8333-000000000013', '66666666-6666-4666-8666-000000000011', 'Tarini Joshi', 5, 'Sturdy lining and dreamy pastel colors', 'A lot of crochet bags sag when you put a water bottle and book in them, but this one has a high-quality cotton canvas lining with a phone pocket! Beautiful crochet tension.', true, false, '2026-03-07T11:00:00Z')
on conflict (id) do update set
  product_id = excluded.product_id,
  author_name = excluded.author_name,
  rating = excluded.rating,
  title = excluded.title,
  comment = excluded.comment,
  is_verified_purchase = excluded.is_verified_purchase,
  is_hidden = excluded.is_hidden;
insert into public.reviews (id, product_id, user_id, author_name, rating, title, comment, is_verified_purchase, is_hidden, created_at) values ('44444444-4444-4444-8444-000000000012', '33333333-3333-4333-8333-000000000013', '66666666-6666-4666-8666-000000000012', 'Riya Sen', 5, 'My favorite everyday bag now', 'Lightweight, spacious, and super soft cotton yarn. Everyone at college asked where I bought this from!', true, false, '2026-02-26T14:15:00Z')
on conflict (id) do update set
  product_id = excluded.product_id,
  author_name = excluded.author_name,
  rating = excluded.rating,
  title = excluded.title,
  comment = excluded.comment,
  is_verified_purchase = excluded.is_verified_purchase,
  is_hidden = excluded.is_hidden;
insert into public.reviews (id, product_id, user_id, author_name, rating, title, comment, is_verified_purchase, is_hidden, created_at) values ('44444444-4444-4444-8444-000000000013', '33333333-3333-4333-8333-000000000015', '66666666-6666-4666-8666-000000000013', 'Harsh Vardhan', 5, 'Unboxing experience was pure joy', 'Sent this as a housewarming gift to my sister. The hand-thrown kulhar cup is rustic and holds heat well, and the wooden coaster smells of natural sheesham wood. Thoughtful artisan curation.', true, false, '2026-03-08T18:00:00Z')
on conflict (id) do update set
  product_id = excluded.product_id,
  author_name = excluded.author_name,
  rating = excluded.rating,
  title = excluded.title,
  comment = excluded.comment,
  is_verified_purchase = excluded.is_verified_purchase,
  is_hidden = excluded.is_hidden;

-- Store settings
insert into public.store_settings (id, announcement_text, announcement_enabled, announcement_link, free_delivery_threshold, flat_delivery_fee, platform_fee, commission_rate, payout_hold_days, support_email, support_whatsapp) values (1, 'Free delivery on orders above ₹999 | Handcrafted in India', true, '/categories', 999, 60, 0, 0.1, 7, 'care@craftly.in', '919876543210')
on conflict (id) do update set
  announcement_text = excluded.announcement_text,
  announcement_enabled = excluded.announcement_enabled,
  announcement_link = excluded.announcement_link,
  free_delivery_threshold = excluded.free_delivery_threshold,
  flat_delivery_fee = excluded.flat_delivery_fee,
  platform_fee = excluded.platform_fee,
  commission_rate = excluded.commission_rate,
  payout_hold_days = excluded.payout_hold_days,
  support_email = excluded.support_email,
  support_whatsapp = excluded.support_whatsapp;

-- ---------------------------------------------------------------------------
-- Commerce demo data (Phase 8B)
-- ---------------------------------------------------------------------------
-- Two demo customer auth users own the sample orders. They are not intended
-- for sign-in; they exist so admin/seller dashboards have real order rows.
-- Everything below is skipped when the demo orders already exist, which keeps
-- the seed safe to re-run without tripping the address default trigger.
insert into auth.users
  (id, aud, role, email, email_confirmed_at,
   raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('bbbbbbbb-bbbb-4bbb-8bbb-000000000001', 'authenticated', 'authenticated',
   'demo.customer@craftly.in', now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"Demo Customer"}'::jsonb, now(), now()),
  ('bbbbbbbb-bbbb-4bbb-8bbb-000000000002', 'authenticated', 'authenticated',
   'demo.customer2@craftly.in', now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"Demo Customer Two"}'::jsonb, now(), now())
on conflict do nothing;

do $$
begin
  if not exists (
    select 1 from public.orders
     where id = 'cccccccc-cccc-4ccc-8ccc-000000001001'
  ) then
    insert into public.addresses
      (id, user_id, full_name, phone, pincode, address_line1, address_line2,
       city, state, type, is_default)
    values
      ('eeeeeeee-eeee-4eee-8eee-000000001001',
       'bbbbbbbb-bbbb-4bbb-8bbb-000000000001', 'Demo Customer', '9876500001',
       '560001', '12 Artisan Lane', 'Indiranagar', 'Bengaluru', 'Karnataka',
       'home', true),
      ('eeeeeeee-eeee-4eee-8eee-000000001002',
       'bbbbbbbb-bbbb-4bbb-8bbb-000000000002', 'Demo Customer Two', '9876500002',
       '400001', '48 Studio Road', 'Fort', 'Mumbai', 'Maharashtra',
       'work', true);

    insert into public.cart_items (user_id, product_id, quantity) values
      ('bbbbbbbb-bbbb-4bbb-8bbb-000000000001',
       '33333333-3333-4333-8333-000000000002', 1),
      ('bbbbbbbb-bbbb-4bbb-8bbb-000000000001',
       '33333333-3333-4333-8333-000000000014', 2),
      ('bbbbbbbb-bbbb-4bbb-8bbb-000000000002',
       '33333333-3333-4333-8333-000000000016', 1);

    insert into public.wishlist_items (user_id, product_id) values
      ('bbbbbbbb-bbbb-4bbb-8bbb-000000000001',
       '33333333-3333-4333-8333-000000000005'),
      ('bbbbbbbb-bbbb-4bbb-8bbb-000000000001',
       '33333333-3333-4333-8333-000000000012'),
      ('bbbbbbbb-bbbb-4bbb-8bbb-000000000002',
       '33333333-3333-4333-8333-000000000007');

    -- Order 1: delivered, two sellers, awaiting payout.
    insert into public.orders
      (id, order_number, user_id, customer_name, customer_email, customer_phone,
       shipping_address, items_total, discount, delivery_fee, platform_fee,
       total_payable, commission_rate, commission_amount, seller_earning,
       payment_method, payment_status, order_status, idempotency_key, created_at)
    values
      ('cccccccc-cccc-4ccc-8ccc-000000001001', 'CR-2026-7001',
       'bbbbbbbb-bbbb-4bbb-8bbb-000000000001', 'Demo Customer',
       'demo.customer@craftly.in', '9876500001',
       '{"id":"eeeeeeee-eeee-4eee-8eee-000000001001","fullName":"Demo Customer","phone":"9876500001","pincode":"560001","addressLine1":"12 Artisan Lane","addressLine2":"Indiranagar","city":"Bengaluru","state":"Karnataka","type":"home","isDefault":true}'::jsonb,
       3247, 0, 0, 0, 3247, 0.1000, 325, 2922,
       'manual_upi', 'paid', 'delivered', 'seed-demo-7001', now() - interval '10 days');

    insert into public.order_items
      (id, order_id, product_id, seller_id, seller_name, title, image,
       unit_price, mrp, quantity, item_total, commission_rate,
       platform_commission, seller_earning)
    values
      ('dddddddd-dddd-4ddd-8ddd-000000001001',
       'cccccccc-cccc-4ccc-8ccc-000000001001',
       '33333333-3333-4333-8333-000000000001',
       '11111111-1111-4111-8111-000000000001', 'Meera Studio',
       'Everlasting Crepe Paper Peony Bouquet (Set of 3)',
       '/images/products/peony-blush.svg', 1299, 1799, 2, 2598, 0.1000,
       260, 2338),
      ('dddddddd-dddd-4ddd-8ddd-000000001002',
       'cccccccc-cccc-4ccc-8ccc-000000001001',
       '33333333-3333-4333-8333-000000000004',
       '11111111-1111-4111-8111-000000000003', 'Mitti Kala Arts',
       'Jaipur Terracotta Hand-Painted Tribal Jhumkas',
       '/images/products/terracotta-jhumka.svg', 649, 999, 1, 649, 0.1000,
       65, 584);

    insert into public.order_status_history (order_id, status, note, created_at) values
      ('cccccccc-cccc-4ccc-8ccc-000000001001', 'pending_payment', 'Order placed', now() - interval '10 days'),
      ('cccccccc-cccc-4ccc-8ccc-000000001001', 'payment_verification', 'UPI reference submitted', now() - interval '10 days' + interval '20 minutes'),
      ('cccccccc-cccc-4ccc-8ccc-000000001001', 'confirmed', 'Payment verified', now() - interval '9 days'),
      ('cccccccc-cccc-4ccc-8ccc-000000001001', 'packed', 'Packed by seller', now() - interval '8 days'),
      ('cccccccc-cccc-4ccc-8ccc-000000001001', 'shipped', 'Handed to courier', now() - interval '7 days'),
      ('cccccccc-cccc-4ccc-8ccc-000000001001', 'delivered', 'Delivered to customer', now() - interval '6 days');

    -- Order 2: delivered, eligible for payout; Ananya's item is paid out below.
    insert into public.orders
      (id, order_number, user_id, customer_name, customer_email, customer_phone,
       shipping_address, items_total, discount, delivery_fee, platform_fee,
       total_payable, commission_rate, commission_amount, seller_earning,
       payment_method, payment_status, order_status, idempotency_key, created_at)
    values
      ('cccccccc-cccc-4ccc-8ccc-000000001002', 'CR-2026-7002',
       'bbbbbbbb-bbbb-4bbb-8bbb-000000000002', 'Demo Customer Two',
       'demo.customer2@craftly.in', '9876500002',
       '{"id":"eeeeeeee-eeee-4eee-8eee-000000001002","fullName":"Demo Customer Two","phone":"9876500002","pincode":"400001","addressLine1":"48 Studio Road","addressLine2":"Fort","city":"Mumbai","state":"Maharashtra","type":"work","isDefault":true}'::jsonb,
       2397, 0, 0, 0, 2397, 0.1000, 240, 2157,
       'razorpay', 'paid', 'delivered', 'seed-demo-7002', now() - interval '14 days');

    insert into public.order_items
      (id, order_id, product_id, seller_id, seller_name, title, image,
       unit_price, mrp, quantity, item_total, commission_rate,
       platform_commission, seller_earning)
    values
      ('dddddddd-dddd-4ddd-8ddd-000000001003',
       'cccccccc-cccc-4ccc-8ccc-000000001002',
       '33333333-3333-4333-8333-000000000003',
       '11111111-1111-4111-8111-000000000002', 'Ananya Craftworks',
       'Linen & Wire Rustic Sunflower Table Stem',
       '/images/products/sunflower-linen.svg', 599, 799, 1, 599, 0.1000,
       60, 539),
      ('dddddddd-dddd-4ddd-8ddd-000000001004',
       'cccccccc-cccc-4ccc-8ccc-000000001002',
       '33333333-3333-4333-8333-000000000007',
       '11111111-1111-4111-8111-000000000004', 'Oudh & Clay Aromas',
       'Kashmiri Saffron & Sandalwood Hand-Poured Soy Candle',
       '/images/products/saffron-candle.svg', 899, 1299, 2, 1798, 0.1000,
       180, 1618);

    insert into public.order_status_history (order_id, status, note, created_at) values
      ('cccccccc-cccc-4ccc-8ccc-000000001002', 'pending_payment', 'Order placed', now() - interval '14 days'),
      ('cccccccc-cccc-4ccc-8ccc-000000001002', 'payment_verification', 'Gateway verification', now() - interval '14 days' + interval '10 minutes'),
      ('cccccccc-cccc-4ccc-8ccc-000000001002', 'confirmed', 'Payment captured', now() - interval '13 days'),
      ('cccccccc-cccc-4ccc-8ccc-000000001002', 'packed', 'Packed by seller', now() - interval '13 days' + interval '4 hours'),
      ('cccccccc-cccc-4ccc-8ccc-000000001002', 'shipped', 'Handed to courier', now() - interval '12 days' + interval '6 hours'),
      ('cccccccc-cccc-4ccc-8ccc-000000001002', 'delivered', 'Delivered to customer', now() - interval '12 days');

    -- Order 3: awaiting payment (admin needs-action queue).
    insert into public.orders
      (id, order_number, user_id, customer_name, customer_email, customer_phone,
       shipping_address, items_total, discount, delivery_fee, platform_fee,
       total_payable, commission_rate, commission_amount, seller_earning,
       payment_method, payment_status, order_status, idempotency_key, created_at)
    values
      ('cccccccc-cccc-4ccc-8ccc-000000001003', 'CR-2026-7003',
       'bbbbbbbb-bbbb-4bbb-8bbb-000000000001', 'Demo Customer',
       'demo.customer@craftly.in', '9876500001',
       '{"id":"eeeeeeee-eeee-4eee-8eee-000000001001","fullName":"Demo Customer","phone":"9876500001","pincode":"560001","addressLine1":"12 Artisan Lane","addressLine2":"Indiranagar","city":"Bengaluru","state":"Karnataka","type":"home","isDefault":true}'::jsonb,
       1899, 0, 0, 0, 1899, 0.1000, 190, 1709,
       'manual_upi', 'pending', 'pending_payment', 'seed-demo-7003', now() - interval '2 hours');

    insert into public.order_items
      (id, order_id, product_id, seller_id, seller_name, title, image,
       unit_price, mrp, quantity, item_total, commission_rate,
       platform_commission, seller_earning)
    values
      ('dddddddd-dddd-4ddd-8ddd-000000001005',
       'cccccccc-cccc-4ccc-8ccc-000000001003',
       '33333333-3333-4333-8333-000000000010',
       '11111111-1111-4111-8111-000000000005', 'Thread & Grain Studio',
       'Boho Macrame ''Sunset over Thar'' Wall Tapestry',
       '/images/products/macrame-sunset.svg', 1899, 2699, 1, 1899, 0.1000,
       190, 1709);

    insert into public.order_status_history (order_id, status, note, created_at) values
      ('cccccccc-cccc-4ccc-8ccc-000000001003', 'pending_payment', 'Order placed', now() - interval '2 hours');

    -- Order 4: manual UPI reference awaiting admin verification.
    insert into public.orders
      (id, order_number, user_id, customer_name, customer_email, customer_phone,
       shipping_address, items_total, discount, delivery_fee, platform_fee,
       total_payable, commission_rate, commission_amount, seller_earning,
       payment_method, payment_status, payment_reference, order_status,
       idempotency_key, created_at)
    values
      ('cccccccc-cccc-4ccc-8ccc-000000001004', 'CR-2026-7004',
       'bbbbbbbb-bbbb-4bbb-8bbb-000000000002', 'Demo Customer Two',
       'demo.customer2@craftly.in', '9876500002',
       '{"id":"eeeeeeee-eeee-4eee-8eee-000000001002","fullName":"Demo Customer Two","phone":"9876500002","pincode":"400001","addressLine1":"48 Studio Road","addressLine2":"Fort","city":"Mumbai","state":"Maharashtra","type":"work","isDefault":true}'::jsonb,
       1199, 0, 0, 0, 1199, 0.1000, 120, 1079,
       'manual_upi', 'verification', 'UTR1234567890', 'payment_verification',
       'seed-demo-7004', now() - interval '1 day');

    insert into public.order_items
      (id, order_id, product_id, seller_id, seller_name, title, image,
       unit_price, mrp, quantity, item_total, commission_rate,
       platform_commission, seller_earning)
    values
      ('dddddddd-dddd-4ddd-8ddd-000000001006',
       'cccccccc-cccc-4ccc-8ccc-000000001004',
       '33333333-3333-4333-8333-000000000013',
       '11111111-1111-4111-8111-000000000006', 'Loop & Knot Knits',
       'Pastel Vintage Granny Square Crochet Tote Bag',
       '/images/products/crochet-tote.svg', 1199, 1699, 1, 1199, 0.1000,
       120, 1079);

    insert into public.order_status_history (order_id, status, note, created_at) values
      ('cccccccc-cccc-4ccc-8ccc-000000001004', 'pending_payment', 'Order placed', now() - interval '1 day'),
      ('cccccccc-cccc-4ccc-8ccc-000000001004', 'payment_verification', 'UPI reference submitted', now() - interval '20 hours');

    -- Order 5: shipped, so the seller dashboard has an active order.
    insert into public.orders
      (id, order_number, user_id, customer_name, customer_email, customer_phone,
       shipping_address, items_total, discount, delivery_fee, platform_fee,
       total_payable, commission_rate, commission_amount, seller_earning,
       payment_method, payment_status, order_status, tracking,
       idempotency_key, created_at)
    values
      ('cccccccc-cccc-4ccc-8ccc-000000001005', 'CR-2026-7005',
       'bbbbbbbb-bbbb-4bbb-8bbb-000000000001', 'Demo Customer',
       'demo.customer@craftly.in', '9876500001',
       '{"id":"eeeeeeee-eeee-4eee-8eee-000000001001","fullName":"Demo Customer","phone":"9876500001","pincode":"560001","addressLine1":"12 Artisan Lane","addressLine2":"Indiranagar","city":"Bengaluru","state":"Karnataka","type":"home","isDefault":true}'::jsonb,
       1599, 0, 0, 0, 1599, 0.1000, 160, 1439,
       'cod', 'pending', 'shipped',
       '{"courier":"Delhivery","trackingId":"DEMO12345678","trackingUrl":"https://www.delhivery.com/track/package/DEMO12345678"}'::jsonb,
       'seed-demo-7005', now() - interval '3 days');

    insert into public.order_items
      (id, order_id, product_id, seller_id, seller_name, title, image,
       unit_price, mrp, quantity, item_total, commission_rate,
       platform_commission, seller_earning)
    values
      ('dddddddd-dddd-4ddd-8ddd-000000001007',
       'cccccccc-cccc-4ccc-8ccc-000000001005',
       '33333333-3333-4333-8333-000000000015',
       '11111111-1111-4111-8111-000000000001', 'Meera Studio',
       'Artisan Chai Ritual Handmade Gift Hamper',
       '/images/products/gift-chai-box.svg', 1599, 2199, 1, 1599, 0.1000,
       160, 1439);

    insert into public.order_status_history (order_id, status, note, created_at) values
      ('cccccccc-cccc-4ccc-8ccc-000000001005', 'pending_payment', 'Order placed (COD)', now() - interval '3 days'),
      ('cccccccc-cccc-4ccc-8ccc-000000001005', 'confirmed', 'COD confirmed', now() - interval '3 days' + interval '30 minutes'),
      ('cccccccc-cccc-4ccc-8ccc-000000001005', 'packed', 'Packed by seller', now() - interval '2 days'),
      ('cccccccc-cccc-4ccc-8ccc-000000001005', 'shipped', 'Handed to courier', now() - interval '1 day');

    insert into public.notifications
      (id, user_id, type, title, message, order_id, is_read, created_at)
    values
      ('ffffffff-ffff-4fff-8fff-000000001001',
       'bbbbbbbb-bbbb-4bbb-8bbb-000000000001', 'order_placed',
       'Order placed', 'Order #CR-2026-7001 for ₹3,247 has been placed.',
       'cccccccc-cccc-4ccc-8ccc-000000001001', true, now() - interval '10 days'),
      ('ffffffff-ffff-4fff-8fff-000000001002',
       'bbbbbbbb-bbbb-4bbb-8bbb-000000000001', 'order_delivered',
       'Order delivered', 'Order #CR-2026-7001 was delivered. We hope you love it!',
       'cccccccc-cccc-4ccc-8ccc-000000001001', false, now() - interval '6 days'),
      ('ffffffff-ffff-4fff-8fff-000000001003',
       'bbbbbbbb-bbbb-4bbb-8bbb-000000000001', 'order_placed',
       'Order placed', 'Order #CR-2026-7003 for ₹1,899 is awaiting payment.',
       'cccccccc-cccc-4ccc-8ccc-000000001003', false, now() - interval '2 hours'),
      ('ffffffff-ffff-4fff-8fff-000000001004',
       'bbbbbbbb-bbbb-4bbb-8bbb-000000000002', 'order_delivered',
       'Order delivered', 'Order #CR-2026-7002 was delivered. We hope you love it!',
       'cccccccc-cccc-4ccc-8ccc-000000001002', false, now() - interval '12 days'),
      ('ffffffff-ffff-4fff-8fff-000000001005',
       'bbbbbbbb-bbbb-4bbb-8bbb-000000000002', 'payment_verification',
       'Payment under verification', 'We are verifying the UPI reference for order #CR-2026-7004.',
       'cccccccc-cccc-4ccc-8ccc-000000001004', false, now() - interval '20 hours');

    -- One completed payout so the admin earnings screen shows both states.
    insert into public.payouts
      (id, seller_id, amount, order_ids, reference, paid_at, created_by)
    values
      ('abababab-abab-4bab-8bab-000000001001',
       '11111111-1111-4111-8111-000000000002', 539,
       array['cccccccc-cccc-4ccc-8ccc-000000001002']::uuid[],
       'DEMO-PAYOUT-1', now() - interval '1 day', null);

    update public.order_items
       set payout_status = 'paid',
           payout_id = 'abababab-abab-4bab-8bab-000000001001'
     where id = 'dddddddd-dddd-4ddd-8ddd-000000001003';
  end if;
end $$;

commit;

-- Reference UUIDs
-- sellers:         11111111-1111-4111-8111-000000000001 … 000006
-- categories:      22222222-2222-4222-8222-000000000001 … 000006
-- products:        33333333-3333-4333-8333-000000000001 … 000016
-- banners:         55555555-5555-4555-8555-000000000001 … 000003
-- reviews:         44444444-4444-4444-8444-000000000001 … 000009
-- demo customers:  bbbbbbbb-bbbb-4bbb-8bbb-000000000001 … 000002
-- demo orders:     cccccccc-cccc-4ccc-8ccc-000000001001 … 1005
-- demo addresses:  eeeeeeee-eeee-4eee-8eee-000000001001 … 1002
-- demo payouts:    abababab-abab-4bab-8bab-000000001001
