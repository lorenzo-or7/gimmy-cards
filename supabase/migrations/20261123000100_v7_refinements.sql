-- =====================================================================
-- Gimmy Cards V7 — refinements. Additive and non-destructive:
--  1. Simplified expense categories (envio, produtos, outros). Card
--     purchases are never expenses: they come from inv_acquisitions /
--     inv_trades as "compra de estoque". Legacy rows are re-mapped and keep
--     their original value in legacy_category.
--  2. Richer dashboard data (disbursements, monthly profit, stock flow,
--     top cards, recent expenses, per-admin activity).
--  3. Lockdown: the V1–V5 auction API and tables are no longer reachable
--     by anon/authenticated (data is kept; nothing is dropped).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Expense categories
-- ---------------------------------------------------------------------
alter table public.fin_expenses add column if not exists legacy_category text;
alter table public.fin_expenses drop constraint if exists fin_expenses_category_check;
update public.fin_expenses
   set legacy_category = category,
       category = case category when 'frete' then 'envio' when 'embalagem' then 'produtos' when 'material' then 'produtos' else 'outros' end
 where category in ('frete', 'embalagem', 'taxa_venda', 'material', 'operacional', 'outra');
alter table public.fin_expenses add constraint fin_expenses_category_check check (category in ('envio', 'produtos', 'outros'));

create or replace function public.fin_record_expense(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_admin uuid := public.require_team(); v_id uuid; v_amount numeric := public._money(p, 'amount'); v_on date := public._date(p, 'occurred_on');
  v_acq uuid := nullif(p ->> 'acquisition_id', '')::uuid; v_trade uuid := nullif(p ->> 'trade_id', '')::uuid; v_sale uuid := nullif(p ->> 'sale_id', '')::uuid;
begin
  if p ? 'client_key' then
    select id into v_id from public.fin_expenses where client_key = p ->> 'client_key';
    if v_id is not null then return v_id; end if;
  end if;
  -- buying cards is registered as an acquisition (stock + cash), never as an expense
  if p ->> 'category' = 'cartas' then raise exception 'USE_ACQUISITION'; end if;
  if coalesce(p ->> 'category', '') not in ('envio', 'produtos', 'outros') then raise exception 'INVALID_CATEGORY'; end if;
  if v_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  if num_nonnulls(v_acq, v_trade, v_sale) > 1 then raise exception 'INVALID_REQUEST'; end if;
  if v_acq is not null and not exists (select 1 from public.inv_acquisitions where id = v_acq and status = 'confirmed') then raise exception 'NOT_FOUND'; end if;
  if v_trade is not null and not exists (select 1 from public.inv_trades where id = v_trade) then raise exception 'NOT_FOUND'; end if;
  if v_sale is not null and not exists (select 1 from public.inv_sales where id = v_sale and status = 'confirmed') then raise exception 'NOT_FOUND'; end if;
  insert into public.fin_expenses (occurred_on, category, amount, description, sale_id, acquisition_id, trade_id, client_key, created_by)
  values (v_on, p ->> 'category', v_amount, left(btrim(coalesce(p ->> 'description', '')), 500), v_sale, v_acq, v_trade, p ->> 'client_key', v_admin)
  returning id into v_id;
  perform public._cash(v_on, 'out', v_amount, 'expense', 'Despesa', null, null, null, v_id);
  perform public._audit('expense.created', 'expense', v_id::text, jsonb_build_object('category', p ->> 'category', 'amount', v_amount,
    'occurred_on', v_on, 'sale_id', v_sale, 'acquisition_id', v_acq, 'trade_id', v_trade));
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 2. Period summary: disbursements and their split
--    disbursements = card purchases (acquisitions + cash paid in trades)
--                  + every active expense (shipping, products, other)
--    profit is unchanged: card purchases reach it only as COGS when sold.
-- ---------------------------------------------------------------------
create or replace function public._fin_summary(p_from date, p_to date)
returns jsonb language sql stable security definer set search_path = public as $$
  with s as (
    select coalesce(sum(i.price), 0) as revenue, coalesce(sum(i.cost), 0) as cogs, count(*) as units_sold, count(distinct sa.id) as sales
    from public.inv_sales sa join public.inv_sale_items i on i.sale_id = sa.id and i.active
    where sa.status = 'confirmed' and sa.occurred_on between p_from and p_to
  ), e as (
    select coalesce(sum(amount) filter (where sale_id is not null), 0) as sale_exp,
           coalesce(sum(amount) filter (where sale_id is null), 0) as other_exp,
           coalesce(sum(amount) filter (where category = 'envio'), 0) as envio,
           coalesce(sum(amount) filter (where category = 'produtos'), 0) as produtos,
           coalesce(sum(amount) filter (where category = 'outros'), 0) as outros
    from public.fin_expenses where status = 'active' and occurred_on between p_from and p_to
  ), w as (
    select coalesce(sum(amount) filter (where kind = 'write_off'), 0) - coalesce(sum(amount) filter (where kind = 'write_off_undo'), 0) as writeoffs
    from public.inv_movements where kind in ('write_off', 'write_off_undo') and occurred_on between p_from and p_to
  ), t as (
    select coalesce(sum(realized_gain), 0) as trade_gain, count(*) as trades, coalesce(sum(cash_paid), 0) as trade_paid
    from public.inv_trades where occurred_on between p_from and p_to
  ), a as (
    select coalesce(sum(total_paid), 0) as purchases, count(*) as purchase_count from public.inv_acquisitions
    where kind = 'purchase' and status = 'confirmed' and occurred_on between p_from and p_to
  ), u as (
    select count(*) as units_acquired from public.inv_units
    where status <> 'void' and acquired_on between p_from and p_to
  ), c as (
    select coalesce(sum(amount) filter (where direction = 'in'), 0) as cash_in, coalesce(sum(amount) filter (where direction = 'out'), 0) as cash_out
    from public.fin_movements where occurred_on between p_from and p_to
  )
  select jsonb_build_object(
    'revenue', s.revenue, 'sale_expenses', e.sale_exp, 'net_revenue', s.revenue - e.sale_exp, 'cogs', s.cogs,
    'other_expenses', e.other_exp, 'expenses', e.sale_exp + e.other_exp, 'writeoffs', w.writeoffs, 'trade_gain', t.trade_gain,
    'profit', s.revenue - e.sale_exp - s.cogs - e.other_exp - w.writeoffs + t.trade_gain,
    'units_sold', s.units_sold, 'sales', s.sales, 'trades', t.trades, 'purchases', a.purchases, 'purchase_count', a.purchase_count,
    'card_purchases', a.purchases + t.trade_paid, 'exp_envio', e.envio, 'exp_produtos', e.produtos, 'exp_outros', e.outros,
    'disbursements', a.purchases + t.trade_paid + e.sale_exp + e.other_exp,
    'units_acquired', u.units_acquired,
    'cash_in', c.cash_in, 'cash_out', c.cash_out, 'cash_net', c.cash_in - c.cash_out)
  from s, e, w, t, a, u, c
$$;

-- ---------------------------------------------------------------------
-- 3. Dashboard
-- ---------------------------------------------------------------------
create or replace function public.fin_dashboard(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_len int; v_prev_from date; v_prev_to date; v_chart_from date; v_monthly boolean; v_m_from date; r jsonb;
begin
  perform public.require_team();
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 3660 then raise exception 'INVALID_DATE'; end if;
  v_len := p_to - p_from + 1;
  v_prev_to := p_from - 1;
  v_prev_from := p_from - v_len;
  v_chart_from := least(p_from, p_to - 13);           -- short ranges keep two weeks of context
  v_monthly := p_to - v_chart_from > 92;
  v_m_from := least(date_trunc('month', p_from)::date, (date_trunc('month', p_to) - interval '11 months')::date);

  with days as (
    select d::date as day from generate_series(v_chart_from, p_to, interval '1 day') d
  ), b as (
    select case when v_monthly then date_trunc('month', day)::date else day end as bucket, day from days
  ), rev as (
    select sa.occurred_on as day, sum(i.price) as revenue, sum(i.cost) as cogs
    from public.inv_sales sa join public.inv_sale_items i on i.sale_id = sa.id and i.active
    where sa.status = 'confirmed' and sa.occurred_on between v_chart_from and p_to group by 1
  ), ex as (
    select occurred_on as day, sum(amount) as expenses from public.fin_expenses
    where status = 'active' and occurred_on between v_chart_from and p_to group by 1
  ), buy as (
    select day, sum(v) as v from (
      select occurred_on as day, total_paid as v from public.inv_acquisitions where kind = 'purchase' and status = 'confirmed' and occurred_on between v_chart_from and p_to
      union all
      select occurred_on, cash_paid from public.inv_trades where occurred_on between v_chart_from and p_to
    ) z group by day
  ), wo as (
    select occurred_on as day, sum(case when kind = 'write_off' then amount else -amount end) as writeoffs
    from public.inv_movements where kind in ('write_off', 'write_off_undo') and occurred_on between v_chart_from and p_to group by 1
  ), tg as (
    select occurred_on as day, sum(realized_gain) as gain from public.inv_trades where occurred_on between v_chart_from and p_to group by 1
  ), series as (
    select b.bucket,
      coalesce(sum(rev.revenue), 0) as revenue,
      coalesce(sum(ex.expenses), 0) + coalesce(sum(buy.v), 0) as disbursements,
      coalesce(sum(rev.revenue), 0) - coalesce(sum(rev.cogs), 0) - coalesce(sum(ex.expenses), 0) - coalesce(sum(wo.writeoffs), 0) + coalesce(sum(tg.gain), 0) as profit,
      bool_or(b.day between p_from and p_to) as in_range
    from b left join rev on rev.day = b.day left join ex on ex.day = b.day left join buy on buy.day = b.day
           left join wo on wo.day = b.day left join tg on tg.day = b.day
    group by b.bucket
  ), stock as (
    select c.collection, u.status, u.cost, u.condition, u.acquired_on, u.status_changed_at
    from public.inv_units u join public.inv_cards c on c.id = u.card_id where u.status <> 'void'
  ), sold as (
    select i.unit_id, i.price, i.cost,
      coalesce((select sum(amount) from public.fin_expenses e where e.sale_id = s.id and e.status = 'active'), 0)
        * case when sum(i.price) over (partition by s.id) > 0 then i.price / sum(i.price) over (partition by s.id)
               else 1.0 / count(*) over (partition by s.id) end as exp_share
    from public.inv_sales s join public.inv_sale_items i on i.sale_id = s.id and i.active
    where s.status = 'confirmed' and s.occurred_on between p_from and p_to
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to, 'prev_from', v_prev_from, 'prev_to', v_prev_to, 'bucket', case when v_monthly then 'month' else 'day' end,
    'generated_at', now(),
    'current', public._fin_summary(p_from, p_to),
    'previous', public._fin_summary(v_prev_from, v_prev_to),
    'stock', (select jsonb_build_object(
        'available', count(*) filter (where status = 'available'),
        'reserved', count(*) filter (where status = 'reserved'),
        'sold', count(*) filter (where status = 'sold'),
        'investment', coalesce(sum(cost) filter (where status in ('available', 'reserved')), 0),
        'cards', (select count(distinct u.card_id) from public.inv_units u where u.status in ('available', 'reserved')))
      from stock),
    'series', coalesce((select jsonb_agg(jsonb_build_object('date', bucket, 'revenue', revenue, 'disbursements', disbursements,
        'profit', profit, 'in_range', in_range) order by bucket) from series), '[]'::jsonb),
    'monthly', coalesce((select jsonb_agg(jsonb_build_object('month', m, 'profit', (s ->> 'profit')::numeric, 'revenue', (s ->> 'revenue')::numeric,
        'in_range', m <= p_to and (m + interval '1 month - 1 day')::date >= p_from) order by m)
      from (select m::date as m, public._fin_summary(m::date, least((m + interval '1 month - 1 day')::date, p_to)) as s
            from generate_series(v_m_from, date_trunc('month', p_to)::date, interval '1 month') m) z), '[]'::jsonb),
    'stock_flow', (select jsonb_build_object(
        'in_purchase', count(*) filter (where m.kind = 'entry' and a.kind = 'purchase'),
        'in_other', count(*) filter (where m.kind = 'entry' and a.kind in ('manual', 'import')),
        'in_trade', count(*) filter (where m.kind = 'trade_in'),
        'out_sale', count(*) filter (where m.kind = 'sale') - count(*) filter (where m.kind = 'sale_cancel'),
        'out_trade', count(*) filter (where m.kind = 'trade_out'),
        'out_writeoff', count(*) filter (where m.kind = 'write_off') - count(*) filter (where m.kind = 'write_off_undo'))
      from public.inv_movements m left join public.inv_acquisitions a on a.id = m.acquisition_id
      where m.occurred_on between p_from and p_to),
    'by_collection', coalesce((select jsonb_agg(jsonb_build_object('label', label, 'units', units, 'cost', cost) order by ord, cost desc) from (
        select case when rn <= 5 then label else 'Outras coleções' end as label, sum(units) as units, sum(cost) as cost, min(case when rn <= 5 then 0 else 1 end) as ord
        from (select coalesce(nullif(collection, ''), 'Sem coleção') as label, count(*) as units, sum(cost) as cost,
                     row_number() over (order by sum(cost) desc) as rn
              from stock where status in ('available', 'reserved') group by 1) z
        group by 1) y), '[]'::jsonb),
    'top_cards', coalesce((select jsonb_agg(t order by (t ->> 'profit')::numeric desc) from (
        select jsonb_build_object('id', c.id, 'name', c.name, 'collection', c.collection, 'front_path', c.front_path,
          'units', count(*), 'revenue', sum(x.price), 'profit', round(sum(x.price - x.cost - x.exp_share), 2)) as t
        from sold x join public.inv_units u on u.id = x.unit_id join public.inv_cards c on c.id = u.card_id
        group by c.id order by sum(x.price - x.cost - x.exp_share) desc limit 5) z), '[]'::jsonb),
    'recent_sales', coalesce((select jsonb_agg(public._sale_json(s) order by s.occurred_on desc, s.ref desc) from (
        select * from public.inv_sales where status = 'confirmed' order by occurred_on desc, ref desc limit 5) s), '[]'::jsonb),
    'recent_expenses', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'ref', e.ref, 'occurred_on', e.occurred_on, 'category', e.category,
        'amount', e.amount, 'description', e.description, 'actor', public._name(e.created_by), 'sale_id', e.sale_id) order by e.occurred_on desc, e.ref desc) from (
        select * from public.fin_expenses where status = 'active' order by occurred_on desc, ref desc limit 5) e), '[]'::jsonb),
    'recent_moves', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'occurred_on', m.occurred_on, 'unit_ref', u.ref,
        'card_id', c.id, 'name', c.name, 'amount', m.amount, 'actor', public._name(m.created_by), 'at', m.created_at) order by m.id desc) from (
        select * from public.inv_movements where kind not in ('correction') order by id desc limit 24) m
        join public.inv_units u on u.id = m.unit_id join public.inv_cards c on c.id = u.card_id), '[]'::jsonb),
    'activity', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'action', a.action, 'entity', a.entity, 'entity_id', a.entity_id,
        'data', a.data, 'actor', public._name(a.actor_id), 'created_at', a.created_at) order by a.id desc) from (
        select * from public.audit_log where entity in ('card', 'unit', 'acquisition', 'trade', 'sale', 'expense', 'team', 'import')
        order by id desc limit 6) a), '[]'::jsonb),
    'admins', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name,
        'ops', (select count(*) from public.audit_log a where a.actor_id = p.id
                  and (a.created_at at time zone 'America/Sao_Paulo')::date between p_from and p_to),
        'sales', (select count(*) from public.inv_sales s where s.created_by = p.id and s.status = 'confirmed' and s.occurred_on between p_from and p_to),
        'last_at', (select max(a.created_at) from public.audit_log a where a.actor_id = p.id)) order by p.full_name)
      from public.profiles p where p.role in ('admin', 'super_admin')), '[]'::jsonb),
    'alerts', jsonb_build_object(
      'reserved_stale', (select count(*) from stock where status = 'reserved' and status_changed_at < now() - interval '7 days'),
      'no_photo', (select count(distinct c.id) from public.inv_cards c join public.inv_units u on u.card_id = c.id
                   where u.status in ('available', 'reserved') and c.front_path is null),
      'stale_stock', (select count(*) from stock where status = 'available' and acquired_on < public._today() - 120),
      'loss_sales', (select count(*) from public.inv_sales s where s.status = 'confirmed' and s.occurred_on between p_from and p_to
                     and ((public._sale_json(s)) ->> 'profit')::numeric < 0))
  ) into r;
  return r;
end $$;

-- Expenses list: new groups + card purchases of the period for the same view
create or replace function public.fin_list_expenses(p jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_from date := coalesce(nullif(p ->> 'from', '')::date, date '2000-01-01'); v_to date := coalesce(nullif(p ->> 'to', '')::date, public._today());
begin
  perform public.require_team();
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'ref', e.ref, 'occurred_on', e.occurred_on, 'category', e.category,
        'legacy_category', e.legacy_category, 'amount', e.amount, 'description', e.description, 'status', e.status, 'created_at', e.created_at,
        'created_by_name', public._name(e.created_by), 'cancel_reason', e.cancel_reason,
        'sale_id', e.sale_id, 'sale_ref', (select ref from public.inv_sales where id = e.sale_id),
        'acquisition_id', e.acquisition_id, 'acquisition_ref', (select ref from public.inv_acquisitions where id = e.acquisition_id),
        'trade_id', e.trade_id, 'trade_ref', (select ref from public.inv_trades where id = e.trade_id)) order by e.occurred_on desc, e.ref desc)
      from public.fin_expenses e
      where e.occurred_on between v_from and v_to
        and (coalesce(p ->> 'category', '') in ('', e.category))
        and (coalesce(p ->> 'status', '') in ('', e.status))), '[]'::jsonb),
    'by_category', coalesce((select jsonb_object_agg(category, total) from (
        select category, sum(amount) as total from public.fin_expenses e where status = 'active' and e.occurred_on between v_from and v_to
        group by category) z), '{}'::jsonb),
    'card_purchases', (select (public._fin_summary(v_from, v_to) ->> 'card_purchases')::numeric));
end $$;

-- ---------------------------------------------------------------------
-- 4. Lockdown of the retired auction surface (V1–V5). Data is kept.
-- ---------------------------------------------------------------------
revoke execute on function public.inv_import(jsonb) from authenticated;  -- spreadsheet import removed from the product

do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'admin\_%' or p.proname in (
      'get_settings', 'list_auctions', 'get_auction', 'get_lot', 'list_catalog', 'list_history', 'list_featured_cards', 'lot_bid_board',
      'lot_winner_alias', 'close_due_lots', 'place_bid', 'buy_now', 'submit_payment_proof', 'respond_transfer', 'request_shipment',
      'mark_notifications_read', 'my_bids', 'my_wins', 'my_orders', 'get_order', 'my_stored', 'my_notifications', 'search_pokemon',
      'my_favorites', 'add_favorite_pokemon', 'remove_favorite_pokemon', 'card_pokemon_list', 'payment_due_for', 'public_alias', 'brl'))
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
  end loop;
  for r in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relname in (
      'cards', 'auctions', 'lots', 'lot_cards', 'bids', 'lot_rankings', 'orders', 'order_items', 'payment_proofs', 'default_transfers',
      'shipments', 'stored_items', 'notifications', 'app_settings', 'pokemon', 'card_pokemon', 'favorite_pokemon')
  loop
    execute format('revoke all on public.%I from anon, authenticated', r.relname);
  end loop;
end $$;

-- profiles: nobody reads or edits profile rows directly; the app uses get_my_profile / update_my_profile
revoke insert, update, delete on public.profiles from anon, authenticated;
revoke all on public.profiles from anon;
revoke all on public.audit_log from anon;
revoke insert, update, delete, truncate on public.audit_log from authenticated;

grant execute on function public.fin_record_expense(jsonb), public.fin_dashboard(date, date), public.fin_list_expenses(jsonb) to authenticated;
revoke execute on function public._fin_summary(date, date) from public, anon, authenticated;
