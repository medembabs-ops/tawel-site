begin;

-- Pieces a paid order took beyond the stock left, as [{"name", "qty"}].
-- NULL means the order was covered. Shown to the owner in the admin.
alter table public.orders add column if not exists oversold jsonb;

-- Marks an order paid and lowers stock for its items, once per order. The
-- Worker calls this for both the customer return and the Paystack webhook. A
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

commit;
