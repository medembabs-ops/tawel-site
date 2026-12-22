begin;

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

commit;
