begin;

alter table public.orders
  add column if not exists paystack_mode text check (paystack_mode in ('test', 'live'));

-- Only the Worker service role can create new orders.
drop policy if exists "orders insertable by anyone" on public.orders;

-- Keep manual corrections available for legacy orders.
drop policy if exists "orders writable by authenticated" on public.orders;
create policy "orders writable by authenticated"
  on public.orders for update
  to authenticated
  using (paystack_mode is null)
  with check (paystack_mode is null);

commit;
