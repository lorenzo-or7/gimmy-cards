-- =====================================================================
-- Gimmy Cards V9.2: register and list in the same operation.
-- Additive and non-destructive: only functions are created or replaced.
--
--  * Purchases/entries (inv_register_acquisition) and trades
--    (inv_register_trade) accept an optional `listing` per item:
--      listing = { publish: true, price: 25.00 }
--    After the units are created, the marketplace listing of that item and
--    condition is created or updated (one listing per item + condition, as
--    before) and published. The price is never taken from the cost.
--  * Everything runs inside the same database call, so either the stock
--    entry AND the listing are saved, or nothing is (e.g. a missing price
--    cancels the whole registration).
--  * A repeated call with the same client_key returns the first operation
--    and touches nothing (no duplicated units, cash or listings).
--  * Stock stays the source of truth: the public availability is still
--    computed from the units in stock (sold/traded units never count).
-- =====================================================================

-- Creates or updates (and publishes) the listing of p_card for each condition.
-- p_listing null or publish <> true: nothing happens.
create or replace function public._mkt_list_on_register(p_card uuid, p_conditions public.card_condition[], p_listing jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_kind text; v_price numeric; v_cond public.card_condition;
begin
  if p_listing is null or jsonb_typeof(p_listing) <> 'object' or coalesce((p_listing ->> 'publish')::boolean, false) = false then
    return;
  end if;
  v_price := public._money(p_listing, 'price');
  if v_price <= 0 then raise exception 'LISTING_PRICE_REQUIRED'; end if;
  select kind into v_kind from public.inv_cards where id = p_card;
  if v_kind = 'sealed' then
    perform public.mkt_save_listing(jsonb_build_object('card_id', p_card, 'price', v_price, 'published', true));
    return;
  end if;
  for v_cond in select distinct x from unnest(p_conditions) x where x is not null loop
    perform public.mkt_save_listing(jsonb_build_object('card_id', p_card, 'condition', v_cond, 'price', v_price, 'published', true));
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Acquisitions (same rules as V6) + optional listing per item
-- p = { kind, client_key, occurred_on, description,
--       items: [{ card_id | card:{...}, units: [{ condition, cost, notes? }], listing? }],
--       expenses: [...] }
-- ---------------------------------------------------------------------
create or replace function public.inv_register_acquisition(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := public.require_team();
  v_kind text := coalesce(p ->> 'kind', 'purchase');
  v_on date := public._date(p, 'occurred_on');
  v_id uuid; v_item jsonb; v_unit jsonb; v_card uuid; v_cost numeric; v_total numeric := 0; v_count int := 0;
  v_uid uuid; v_exp jsonb; v_cards jsonb := '[]'::jsonb; v_conds public.card_condition[]; v_cond public.card_condition; v_listed int := 0;
begin
  if v_kind not in ('purchase', 'manual', 'import') then raise exception 'INVALID_REQUEST'; end if;
  if p ? 'client_key' then
    select id into v_id from public.inv_acquisitions where client_key = p ->> 'client_key';
    if v_id is not null then return v_id; end if;
  end if;
  if jsonb_typeof(p -> 'items') <> 'array' or jsonb_array_length(p -> 'items') = 0 then raise exception 'NO_ITEMS'; end if;

  insert into public.inv_acquisitions (kind, occurred_on, description, client_key, created_by)
  values (v_kind, v_on, coalesce(p ->> 'description', ''), p ->> 'client_key', v_admin) returning id into v_id;

  for v_item in select * from jsonb_array_elements(p -> 'items') loop
    v_card := public._resolve_card(v_item);
    if jsonb_typeof(v_item -> 'units') <> 'array' or jsonb_array_length(v_item -> 'units') = 0 then raise exception 'NO_ITEMS'; end if;
    if jsonb_array_length(v_item -> 'units') > 500 then raise exception 'TOO_MANY_UNITS'; end if;
    v_conds := '{}';
    for v_unit in select * from jsonb_array_elements(v_item -> 'units') loop
      v_cost := public._money(v_unit, 'cost');
      insert into public.inv_units (card_id, condition, cost, acquired_on, acquisition_id, notes, front_path, back_path, created_by)
      values (v_card, coalesce(nullif(v_unit ->> 'condition', ''), 'NM')::public.card_condition, v_cost, v_on, v_id,
              coalesce(v_unit ->> 'notes', ''), nullif(v_unit ->> 'front_path', ''), nullif(v_unit ->> 'back_path', ''), v_admin)
      returning id, condition into v_uid, v_cond;
      perform public._unit_move(v_uid, 'entry', null, 'available', v_cost, v_on, null, v_id);
      v_conds := v_conds || v_cond;
      v_total := v_total + v_cost;
      v_count := v_count + 1;
    end loop;
    perform public._mkt_list_on_register(v_card, v_conds, v_item -> 'listing');
    if coalesce((v_item -> 'listing' ->> 'publish')::boolean, false) then v_listed := v_listed + 1; end if;
    v_cards := v_cards || jsonb_build_object('card_id', v_card, 'units', jsonb_array_length(v_item -> 'units'));
  end loop;

  update public.inv_acquisitions set total_paid = case when v_kind = 'purchase' then v_total else 0 end where id = v_id;
  if v_kind = 'purchase' then
    perform public._cash(v_on, 'out', v_total, 'purchase', 'Compra de estoque', null, v_id);
  end if;

  for v_exp in select * from jsonb_array_elements(coalesce(p -> 'expenses', '[]'::jsonb)) loop
    perform public.fin_record_expense(v_exp || jsonb_build_object('occurred_on', v_on, 'acquisition_id', v_id));
  end loop;

  perform public._audit('acquisition.created', 'acquisition', v_id::text,
    jsonb_build_object('kind', v_kind, 'units', v_count, 'total', v_total, 'occurred_on', v_on, 'cards', v_cards, 'listed', v_listed));
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Trades (same cost rule as V8) + optional listing per received line
-- received: [{ card_id | card:{...}, condition?, qty?, assigned_value, listing? }]
-- card_id only reuses the catalog data of an item: every received unit is a
-- NEW unit with its own cost; nothing already in stock is touched.
-- ---------------------------------------------------------------------
create or replace function public.inv_register_trade(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := public.require_team();
  v_on date := public._date(p, 'occurred_on');
  v_id uuid; v_calc jsonb; v_u public.inv_units; v_x jsonb; v_i int := 0; v_card uuid; v_cost numeric; v_uid uuid; v_qty int; k int;
  v_cond public.card_condition; v_listed int := 0;
begin
  if p ? 'client_key' then
    select id into v_id from public.inv_trades where client_key = p ->> 'client_key';
    if v_id is not null then return v_id; end if;
  end if;
  -- lock the units being handed over before computing their book cost
  perform 1 from public.inv_units where id in (select (x #>> '{}')::uuid from jsonb_array_elements(p -> 'given_unit_ids') x)
    order by id for update;
  v_calc := public._trade_calc(p);

  insert into public.inv_trades (occurred_on, description, given_cost, given_value, received_value, cash_paid, cash_received, cost_basis,
                                 realized_gain, client_key, created_by)
  values (v_on, coalesce(p ->> 'description', ''), (v_calc ->> 'given_cost')::numeric, nullif((v_calc ->> 'given_value')::numeric, 0),
          (v_calc ->> 'received_value')::numeric, (v_calc ->> 'cash_paid')::numeric, (v_calc ->> 'cash_received')::numeric,
          (v_calc ->> 'cost_basis')::numeric, (v_calc ->> 'realized_gain')::numeric, p ->> 'client_key', v_admin)
  returning id into v_id;

  -- what leaves: each given unit exactly once (they were locked and validated above)
  for v_u in select * from public.inv_units where id in (select (x #>> '{}')::uuid from jsonb_array_elements(p -> 'given_unit_ids') x) order by id loop
    insert into public.inv_trade_given (trade_id, unit_id, book_cost) values (v_id, v_u.id, v_u.cost);
    update public.inv_units set status = 'traded', status_changed_at = now(), updated_at = now() where id = v_u.id;
    perform public._unit_move(v_u.id, 'trade_out', v_u.status, 'traded', v_u.cost, v_on, null, null, v_id);
  end loop;

  -- what comes in: new units only
  for v_x in select x from jsonb_array_elements(p -> 'received') x loop
    v_card := public._resolve_card(v_x);
    v_qty := coalesce(nullif(v_x ->> 'qty', '')::int, 1);
    v_cond := null;
    for k in 1..v_qty loop
      v_i := v_i + 1;
      v_cost := (v_calc -> 'allocation' ->> (v_i - 1))::numeric;
      insert into public.inv_units (card_id, condition, cost, acquired_on, trade_id, assigned_value, notes, created_by)
      values (v_card, coalesce(nullif(v_x ->> 'condition', ''), 'NM')::public.card_condition, v_cost, v_on, v_id,
              public._money(v_x, 'assigned_value'), coalesce(v_x ->> 'notes', ''), v_admin)
      returning id, condition into v_uid, v_cond;
      perform public._unit_move(v_uid, 'trade_in', null, 'available', v_cost, v_on, null, null, v_id);
    end loop;
    perform public._mkt_list_on_register(v_card, array[v_cond], v_x -> 'listing');
    if coalesce((v_x -> 'listing' ->> 'publish')::boolean, false) then v_listed := v_listed + 1; end if;
  end loop;

  perform public._cash(v_on, 'out', (v_calc ->> 'cash_paid')::numeric, 'trade', 'Diferença paga em troca', null, null, v_id);
  perform public._cash(v_on, 'in', (v_calc ->> 'cash_received')::numeric, 'trade', 'Diferença recebida em troca', null, null, v_id);
  perform public._audit('trade.created', 'trade', v_id::text, (v_calc - 'allocation') || jsonb_build_object('occurred_on', v_on,
    'given', jsonb_array_length(p -> 'given_unit_ids'), 'received', v_calc -> 'received_units', 'listed', v_listed));
  return v_id;
end $$;

revoke execute on function public._mkt_list_on_register(uuid, public.card_condition[], jsonb) from public, anon, authenticated;
