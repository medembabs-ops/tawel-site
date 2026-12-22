begin;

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

commit;
