-- Tawel Style — everything a Supabase project needs: tables, access rules,
-- photo storage and the shop's content (copied from the live site, December 2026).
-- Run it once in a new project (Dashboard → SQL Editor → New query). It is safe
-- to run again: it never overwrites content that is already there.
--
-- Public sign-ups MUST be off (Authentication → Sign In / Providers). The rules
-- below treat every signed-in user as the owner.

-- ============================================================
-- Tables
-- ============================================================

create table if not exists products (
  id text primary key,
  name text not null,
  category text not null,
  price numeric not null,
  sizes text[] not null default '{}',
  image text,
  description text,
  stock integer,
  created_at timestamptz not null default now()
);

-- stock is nullable and untracked by default (NULL = always available,
-- same as every product before this column existed) — only an explicit
-- 0 (or less) counts as sold out. Harmless no-op if the table was just
-- created above with the column already.
alter table products add column if not exists stock integer;

create table if not exists site_content (
  key text primary key,
  value text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists guest_list (
  id bigint generated always as identity primary key,
  email text not null unique,
  created_at timestamptz not null default now()
);

-- THE VAULT: an open-ended, admin-managed photo gallery — unlike the fixed
-- images.debut_1..4 slots, the admin can add or remove as many of these as
-- they like from the admin panel, each with its own name.
create table if not exists vault_images (
  id bigint generated always as identity primary key,
  name text not null default '',
  image text not null,
  created_at timestamptz not null default now()
);

-- Locked landing page photo(s). When site_content['lock.photos_alternate']
-- is 'true' and there are 2+ rows here, the locked page rotates through
-- all of them, 30 minutes apart. With alternating off (or 0 rows), the
-- page falls back to images.lock_photo, then to a hardcoded default.
create table if not exists lock_photos (
  id bigint generated always as identity primary key,
  image text not null,
  created_at timestamptz not null default now()
);

create table if not exists orders (
  id bigint generated always as identity primary key,
  reference text not null unique,
  customer_name text not null,
  customer_email text not null,
  shipping_address jsonb not null default '{}',
  items jsonb not null default '[]',
  amount numeric not null,
  currency text not null default 'NGN',
  paystack_mode text check (paystack_mode in ('test', 'live')),
  payment_status text not null default 'pending' check (payment_status in ('pending', 'paid', 'failed', 'cancelled')),
  created_at timestamptz not null default now()
);

-- Payment mode, test or live. Bachs orders use it too; the name is from Paystack.
alter table orders add column if not exists paystack_mode text check (paystack_mode in ('test', 'live'));

-- Widen the status check for tables created before "cancelled" existed —
-- harmless no-op if the table was just created above with it already.
alter table orders drop constraint if exists orders_payment_status_check;
alter table orders add constraint orders_payment_status_check
  check (payment_status in ('pending', 'paid', 'failed', 'cancelled'));

-- Pieces a paid order took beyond the stock left, as [{"name", "qty"}].
-- NULL means the order was covered. Shown to the owner in the admin.
alter table orders add column if not exists oversold jsonb;

-- ============================================================
-- Functions
-- ============================================================

-- Marks an order paid and lowers stock for its items, once per order. The
-- Worker calls this for both the customer return and the payment webhook. A
-- concurrent call waits on the order row, then finds it already paid.
create or replace function public.mark_order_paid(order_reference text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  paid_items jsonb;
  item record;
  product record;
  shortages jsonb := '[]';
begin
  update public.orders
    set payment_status = 'paid'
    where reference = order_reference and payment_status <> 'paid'
    returning items into paid_items;
  if not found then
    return;
  end if;

  -- One row per product, as an order can hold several sizes of it. The fixed
  -- order stops two orders that share products from deadlocking.
  for item in
    select entry ->> 'id' as id, sum((entry ->> 'qty')::integer)::integer as qty
    from jsonb_array_elements(paid_items) as entry
    group by 1
    order by 1
  loop
    select name, greatest(stock, 0) as available into product
      from public.products
      where id = item.id and stock is not null
      for update;
    -- Untracked, or deleted since checkout.
    continue when not found;

    update public.products
      set stock = greatest(product.available - item.qty, 0)
      where id = item.id;
    if item.qty > product.available then
      shortages := shortages
        || jsonb_build_object('name', product.name, 'qty', item.qty - product.available);
    end if;
  end loop;

  -- The customer has paid, so a shortage is recorded and never blocks the order.
  if shortages <> '[]' then
    update public.orders set oversold = shortages where reference = order_reference;
  end if;
end
$$;

-- Supabase grants new functions to the browser roles by default.
revoke execute on function public.mark_order_paid(text) from public, anon, authenticated;
grant execute on function public.mark_order_paid(text) to service_role;

-- When a paid order was sent. Set from the admin.
alter table public.orders add column if not exists shipped_at timestamptz;

-- Owners may mark a paid order shipped, and nothing else about it: the update
-- policy on orders keeps payment details out of reach.
create or replace function public.set_order_shipped(order_id bigint, shipped boolean)
returns timestamptz
language sql
security definer
set search_path = ''
as $$
  update public.orders
    set shipped_at = case when shipped then coalesce(shipped_at, now()) end
    where id = order_id and payment_status = 'paid'
    returning shipped_at;
$$;

revoke execute on function public.set_order_shipped(bigint, boolean) from public, anon;
grant execute on function public.set_order_shipped(bigint, boolean) to authenticated;

-- ============================================================
-- API access
-- ============================================================
-- New Supabase projects share nothing with the API until it is granted. The
-- policies in the next section then decide which rows each role reaches.

grant select on products, site_content, vault_images, lock_photos to anon, authenticated;
grant insert, update, delete on products, site_content, vault_images, lock_photos to authenticated;
grant insert on guest_list to anon, authenticated;
grant select on guest_list to authenticated;
grant select, update on orders to authenticated;
grant all on products, site_content, guest_list, vault_images, lock_photos, orders to service_role;

-- ============================================================
-- Row Level Security
-- ============================================================

alter table products enable row level security;
alter table site_content enable row level security;
alter table guest_list enable row level security;
alter table orders enable row level security;
alter table vault_images enable row level security;
alter table lock_photos enable row level security;

-- Public (storefront) can read everything.
drop policy if exists "products readable by anyone" on products;
create policy "products readable by anyone"
  on products for select
  to anon, authenticated
  using (true);

drop policy if exists "site_content readable by anyone" on site_content;
create policy "site_content readable by anyone"
  on site_content for select
  to anon, authenticated
  using (true);

-- Only the logged-in owner (the one manually-created auth user) can write.
drop policy if exists "products writable by authenticated" on products;
create policy "products writable by authenticated"
  on products for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "site_content writable by authenticated" on site_content;
create policy "site_content writable by authenticated"
  on site_content for all
  to authenticated
  using (true)
  with check (true);

-- Guest list: anyone can join (insert their own email), but only the
-- logged-in owner can read the list back — visitors can't see who else signed up.
drop policy if exists "guest_list insertable by anyone" on guest_list;
create policy "guest_list insertable by anyone"
  on guest_list for insert
  to anon, authenticated
  with check (true);

drop policy if exists "guest_list readable by authenticated" on guest_list;
create policy "guest_list readable by authenticated"
  on guest_list for select
  to authenticated
  using (true);

-- The Worker creates and reconciles paid orders. Owners can read orders
-- and correct orders created before the Worker-owned checkout.
drop policy if exists "orders insertable by anyone" on orders;

drop policy if exists "orders readable by authenticated" on orders;
create policy "orders readable by authenticated"
  on orders for select
  to authenticated
  using (true);

drop policy if exists "orders writable by authenticated" on orders;
create policy "orders writable by authenticated"
  on orders for update
  to authenticated
  using (paystack_mode is null)
  with check (paystack_mode is null);

-- Vault gallery: anyone can view it, only the owner can add/rename/remove photos.
drop policy if exists "vault_images readable by anyone" on vault_images;
create policy "vault_images readable by anyone"
  on vault_images for select
  to anon, authenticated
  using (true);

drop policy if exists "vault_images writable by authenticated" on vault_images;
create policy "vault_images writable by authenticated"
  on vault_images for all
  to authenticated
  using (true)
  with check (true);

-- Locked page photos: anyone can view them (they're shown to logged-out
-- visitors on the locked landing page itself), only the owner can manage them.
drop policy if exists "lock_photos readable by anyone" on lock_photos;
create policy "lock_photos readable by anyone"
  on lock_photos for select
  to anon, authenticated
  using (true);

drop policy if exists "lock_photos writable by authenticated" on lock_photos;
create policy "lock_photos writable by authenticated"
  on lock_photos for all
  to authenticated
  using (true)
  with check (true);

-- ============================================================
-- Discount codes
-- ============================================================

-- Discount codes, managed in the admin. Visitors cannot read them: checkout
-- asks the Worker about one code at a time.
create table if not exists public.discount_codes (
  code text primary key check (code ~ '^[A-Z0-9-]{3,30}$'),
  kind text not null check (kind in ('percent', 'free_delivery')),
  percent integer check (percent between 1 and 90),
  active boolean not null default true,
  max_uses integer check (max_uses > 0),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  check ((kind = 'percent') = (percent is not null))
);

alter table public.orders add column if not exists discount_code text;
alter table public.orders add column if not exists discount numeric;

alter table public.discount_codes enable row level security;
grant select, insert, update, delete on public.discount_codes to authenticated;
grant select on public.discount_codes to service_role;
revoke all on public.discount_codes from anon;

drop policy if exists "discount_codes managed by authenticated" on public.discount_codes;
create policy "discount_codes managed by authenticated"
  on public.discount_codes for all
  to authenticated
  using (true)
  with check (true);

-- ============================================================
-- Storage — product images
-- ============================================================

insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true), ('site-images', 'site-images', true)
on conflict (id) do nothing;

drop policy if exists "product-images readable by anyone" on storage.objects;
create policy "product-images readable by anyone"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'product-images');

drop policy if exists "product-images writable by authenticated" on storage.objects;
create policy "product-images writable by authenticated"
  on storage.objects for all
  to authenticated
  using (bucket_id = 'product-images')
  with check (bucket_id = 'product-images');

-- ============================================================
-- Storage — site images (logo, marks, homepage photography)
-- ============================================================

drop policy if exists "site-images readable by anyone" on storage.objects;
create policy "site-images readable by anyone"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'site-images');

drop policy if exists "site-images writable by authenticated" on storage.objects;
create policy "site-images writable by authenticated"
  on storage.objects for all
  to authenticated
  using (bucket_id = 'site-images')
  with check (bucket_id = 'site-images');

-- ============================================================
-- Seed data — current catalog and site copy
-- ============================================================

insert into products (id, name, category, price, sizes, image, description, stock, created_at) values
  ('well-beloved-polo-charcoal', 'Well Beloved Rugby Polo — Charcoal', 'Polos', 148, '{S,M,L,XL}', 'assets/img/products/rugby-polo-charcoal.png', 'Block-striped rugby polo in charcoal marl and black, with the TS monogram and Well Beloved crest embroidered at the chest.', null, '2026-07-31T08:45:04.999424+00:00'),
  ('well-beloved-polo-tan', 'Well Beloved Rugby Polo — Tan', 'Polos', 148, '{S,M,L,XL}', 'assets/img/products/rugby-polo-tan.png', 'Block-striped rugby polo in tan and white, with the TS monogram and Well Beloved crest embroidered at the chest.', null, '2026-07-31T08:45:04.999424+00:00'),
  ('wordmark-tank-white', 'Wordmark Tank — White', 'Tops', 68, '{S,M,L,XL}', 'assets/img/products/wordmark-tank-white.png', 'Heavyweight ribbed cotton tank with the house wordmark embroidered in Bordeaux across the chest. White.', 5, '2026-07-31T08:45:04.999424+00:00'),
  ('well-beloved-polo-burgundy', 'Well Beloved Rugby Polo — Burgundy', 'Polos', 148, '{S,M,L,XL}', 'assets/img/products/rugby-polo-burgundy.png', 'Block-striped rugby polo in Bordeaux and white, with the TS monogram and Well Beloved crest embroidered at the chest.', null, '2026-07-31T08:45:04.999424+00:00'),
  ('wordmark-tank-black', 'Wordmark Tank — Black', 'Tops', 68, '{S,M,L,XL}', 'assets/img/products/wordmark-tank-black.png', 'Heavyweight ribbed cotton tank with the house wordmark embroidered in Bordeaux across the chest. Black.', 5, '2026-07-31T08:45:04.999424+00:00'),
  ('well-beloved-polo-green', 'Well Beloved Rugby Polo — Green', 'Polos', 148, '{S,M,L,XL}', 'assets/img/products/rugby-polo-green.png', 'Block-striped rugby polo in green and white, with the TS monogram and Well Beloved crest embroidered at the chest.', null, '2026-07-31T08:45:04.999424+00:00')
on conflict (id) do nothing;

insert into site_content (key, value) values
  ('about.hero_headline', 'This house was founded on a signature long before it was known for a collection.'),
  ('about.origin_paragraph', 'In a world where individuality and creativity are often lost to noise, trends and fast fashion. There are people that embody an understated energy that is seen in their style and confidence. TAWEL STYLE was created for these people. Bridging the gap between quiet luxury and modern street wear, we have a clear vision to craft chic pieces that still carry an air of urban confidence because we believe true style speaks for itself and makes you truly unforgettable.'),
  ('about.pull_quote', 'Three Colours. One Signature. No Second Script.'),
  ('contact.email', 'tawelstyle@gmail.com'),
  ('contact.intro_paragraph', 'For orders, fit questions, or press enquiries, write to us directly. We reply within two working days.'),
  ('contact.shipping_note', 'Complimentary returns within 14 days of delivery. T&Cs Apply.'),
  ('debut.subtitle_1', 'Quiet Power'),
  ('debut.subtitle_2', 'Grace of Leisure'),
  ('debut.subtitle_3', 'Distinct Regal Soul'),
  ('debut.subtitle_4', 'Old-World Elegance'),
  ('home.atelier_heading', 'Curated for the life you love'),
  ('home.atelier_paragraph', 'A restrained palette. Maroon, Gold, and Emerald are not trends; they are the language of Tawelstyle. Every piece earns its place before it is made.'),
  ('home.hero_tagline', 'To All We Ever Love'),
  ('home.manifesto', 'We do not bend to the moment, We create for every chapter love will write'),
  ('images.about_photo', 'assets/img/house/about-w2400.webp'),
  ('images.debut_1', 'assets/img/house/debut-1-w1129.webp'),
  ('images.debut_2', 'assets/img/house/debut-2-w1098.webp'),
  ('images.debut_3', 'assets/img/products/rugby-polo-burgundy.png'),
  ('images.debut_4', 'assets/img/products/rugby-polo-green.png'),
  ('images.gold_star', 'brand_assets/gold-star.png'),
  ('images.lifestyle_back', 'assets/img/house/lifestyle-back-w2400.webp'),
  ('images.lifestyle_seated', 'assets/img/house/hero-w1537.webp'),
  ('images.lock_logo', 'assets/img/lock/wordmark-maroon.png'),
  ('images.lock_photo', 'assets/img/house/lock-photo-w1122.webp'),
  ('images.lock_tagline', 'assets/img/lock/tagline-maroon.png'),
  ('images.wordmark', 'brand_assets/wordmark-bordeaux.png'),
  ('lock.cta', 'Join the Guestlist'),
  ('lock.eyebrow', 'Somethings are worth discovering before they are announced'),
  ('lock.photos_alternate', 'true'),
  ('lock.subheading', 'Preparing for the First Chapter'),
  ('site.locked', 'true'),
  ('vault.heading', 'For the beautiful life'),
  ('vault.subheading', 'Explore the Tawel Lifestyle')
on conflict (key) do nothing;

-- These two have no natural key, so they are only filled while empty.
insert into vault_images (name, image, created_at)
select name, image, created_at::timestamptz from (values
  ('Brand New Day', 'assets/img/house/vault-1-w2400.webp', '2026-08-23T16:08:40.13748+00:00'),
  ('All for love', 'assets/img/house/vault-2-w2400.webp', '2026-08-23T18:48:37.531409+00:00'),
  ('Eyes on the goal', 'assets/img/house/vault-3-w2400.webp', '2026-08-23T18:49:07.602837+00:00'),
  ('Pure', 'assets/img/house/vault-4-w2400.webp', '2026-08-23T18:49:08.447285+00:00'),
  ('attention on the details', 'assets/img/house/vault-5-w2400.webp', '2026-08-23T18:53:24.969576+00:00')
) as photo (name, image, created_at)
where not exists (select from vault_images);

insert into lock_photos (image, created_at)
select image, created_at::timestamptz from (values
  ('assets/img/house/lock-photo-1-w1122.webp', '2026-08-23T18:44:12.208362+00:00'),
  ('assets/img/house/lock-photo-2-w1122.webp', '2026-08-23T19:35:28.455497+00:00')
) as photo (image, created_at)
where not exists (select from lock_photos);
