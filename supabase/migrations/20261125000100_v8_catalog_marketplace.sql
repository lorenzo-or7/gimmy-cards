-- =====================================================================
-- Gimmy Cards V8: card catalog (TCGdex), sealed products, mixed trades and
-- the public marketplace.
--
-- Additive and non-destructive: no table, column or row is removed.
--  * inv_cards keeps its ids and now holds both card models and sealed
--    products (column `kind`). Physical units stay one row per item in
--    inv_units, so purchases, sales, trades, cancellations and the audit
--    trail work the same way for both.
--  * Cards may carry a snapshot of the TCGdex metadata used at registration
--    (source, api id, language, image URL), so a registered card never needs
--    the API again.
--  * Trades accept quantities per received item and record the negotiated
--    value of what Gimmy Cards hands over. The cost rule is unchanged:
--    basis = book cost given + cash paid − cash received (never negative),
--    split by the value assigned to each received unit.
--  * Marketplace listings (mkt_listings) hold the public price, separate
--    from the acquisition cost. Visitors read ONLY through mkt_* functions
--    that return public fields; no table is readable by anon.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Catalog items: cards and sealed products
-- ---------------------------------------------------------------------
alter table public.inv_cards
  add column kind text not null default 'card' check (kind in ('card', 'sealed')),
  add column sealed_category text check (sealed_category in ('etb', 'booster_box', 'mini_booster_box', 'collection_box', 'blister', 'booster')),
  add column source text not null default 'manual' check (source in ('manual', 'tcgdex')),
  add column api_id text check (char_length(api_id) <= 80),
  add column api_lang text check (api_lang in ('pt', 'en', 'ja')),
  -- only TCGdex asset URLs are accepted (no arbitrary external images)
  add column api_image text check (api_image is null or api_image ~ '^https://assets\.tcgdex\.net/[A-Za-z0-9._/-]+$'),
  add column api_snapshot jsonb,
  add column api_fetched_at timestamptz;

alter table public.inv_cards
  add constraint inv_cards_sealed_category check ((kind = 'sealed') = (sealed_category is not null)),
  add constraint inv_cards_api_source check (source = 'manual' or (api_id is not null and api_lang is not null));

create unique index inv_cards_api_unique on public.inv_cards (api_id, api_lang) where api_id is not null;
create index inv_cards_kind_idx on public.inv_cards (kind);

-- Sealed products have no card condition; cards always have one.
alter table public.inv_units alter column condition drop not null;

create or replace function public._unit_condition_guard()
returns trigger language plpgsql as $$
declare v_kind text;
begin
  select kind into v_kind from public.inv_cards where id = new.card_id;
  if v_kind = 'sealed' then
    new.condition := null;
  elsif new.condition is null then
    raise exception 'CONDITION_REQUIRED';
  end if;
  return new;
end $$;

create trigger inv_units_condition_guard before insert or update of condition, card_id on public.inv_units
  for each row execute function public._unit_condition_guard();

-- Negotiated value of what Gimmy Cards hands over in a trade (information only).
alter table public.inv_trades add column given_value numeric(12, 2) check (given_value >= 0);

-- ---------------------------------------------------------------------
-- 2. Card JSON and creation (new fields)
-- ---------------------------------------------------------------------
create or replace function public._card_row_json(c public.inv_cards)
returns jsonb language sql stable as $$
  select jsonb_build_object('id', c.id, 'name', c.name, 'pokemon', c.pokemon, 'collection', c.collection,
    'card_number', c.card_number, 'language', c.language, 'language_note', c.language_note,
    'front_path', c.front_path, 'back_path', c.back_path, 'description', c.description, 'notes', c.notes,
    'kind', c.kind, 'sealed_category', c.sealed_category, 'source', c.source, 'api_id', c.api_id,
    'api_lang', c.api_lang, 'api_image', c.api_image)
$$;

-- Returns the TCGdex snapshot fields of p (validated) as a jsonb, or null.
create or replace function public._api_fields(p jsonb)
returns jsonb language plpgsql immutable as $$
declare v_id text := btrim(coalesce(p ->> 'api_id', '')); v_lang text := coalesce(p ->> 'api_lang', ''); v_img text := nullif(btrim(coalesce(p ->> 'api_image', '')), '');
begin
  if v_id = '' then return null; end if;
  if char_length(v_id) > 80 or v_lang not in ('pt', 'en', 'ja') then raise exception 'INVALID_REQUEST'; end if;
  if v_img is not null and v_img !~ '^https://assets\.tcgdex\.net/[A-Za-z0-9._/-]+$' then raise exception 'INVALID_IMAGE'; end if;
  return jsonb_build_object('api_id', v_id, 'api_lang', v_lang, 'api_image', v_img,
    'api_snapshot', case when jsonb_typeof(p -> 'api_snapshot') = 'object' and pg_column_size(p -> 'api_snapshot') < 8192 then p -> 'api_snapshot' end);
end $$;

-- Creates a catalog item from p (new) or validates p.card_id (existing).
-- A card that came from TCGdex is reused when the same api id + language
-- already exists, so the same model is never registered twice.
create or replace function public._resolve_card(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_card jsonb := coalesce(p -> 'card', p); v_lang text; v_kind text; v_cat text; v_api jsonb;
begin
  if coalesce(p ->> 'card_id', '') <> '' then
    select id into v_id from public.inv_cards where id = (p ->> 'card_id')::uuid;
    if v_id is null then raise exception 'NOT_FOUND'; end if;
    return v_id;
  end if;
  v_kind := coalesce(nullif(v_card ->> 'kind', ''), 'card');
  if v_kind not in ('card', 'sealed') then raise exception 'INVALID_REQUEST'; end if;
  v_cat := nullif(v_card ->> 'sealed_category', '');
  if v_kind = 'sealed' and (v_cat is null or v_cat not in ('etb', 'booster_box', 'mini_booster_box', 'collection_box', 'blister', 'booster')) then
    raise exception 'CATEGORY_REQUIRED';
  end if;
  if v_kind = 'card' then v_cat := null; end if;
  v_api := case when v_kind = 'card' then public._api_fields(v_card) end;
  if v_api is not null then
    select id into v_id from public.inv_cards where api_id = v_api ->> 'api_id' and api_lang = v_api ->> 'api_lang';
    if v_id is not null then return v_id; end if;
  end if;
  if char_length(btrim(coalesce(v_card ->> 'name', ''))) = 0 then raise exception 'NAME_REQUIRED'; end if;
  v_lang := coalesce(nullif(v_card ->> 'language', ''), 'BR');
  if v_lang not in ('BR', 'ING', 'JAP', 'CNH', 'OUTRO') then raise exception 'INVALID_REQUEST'; end if;
  insert into public.inv_cards (name, pokemon, collection, card_number, language, language_note, front_path, back_path,
                                description, notes, kind, sealed_category, source, api_id, api_lang, api_image, api_snapshot,
                                api_fetched_at, created_by, updated_by)
  values (btrim(v_card ->> 'name'), btrim(coalesce(v_card ->> 'pokemon', '')), btrim(coalesce(v_card ->> 'collection', '')),
          btrim(coalesce(v_card ->> 'card_number', '')), v_lang, btrim(coalesce(v_card ->> 'language_note', '')),
          nullif(v_card ->> 'front_path', ''), nullif(v_card ->> 'back_path', ''),
          coalesce(v_card ->> 'description', ''), coalesce(v_card ->> 'notes', ''), v_kind, v_cat,
          case when v_api is null then 'manual' else 'tcgdex' end, v_api ->> 'api_id', v_api ->> 'api_lang', v_api ->> 'api_image',
          v_api -> 'api_snapshot', case when v_api is not null then now() end, auth.uid(), auth.uid())
  returning id into v_id;
  perform public._audit(case when v_kind = 'sealed' then 'product.created' else 'card.created' end, 'card', v_id::text,
    jsonb_build_object('after', public._card_row_json(c))) from public.inv_cards c where c.id = v_id;
  return v_id;
end $$;

create or replace function public.inv_update_card(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_admin uuid := public.require_team(); v_before public.inv_cards; v_after public.inv_cards; v_cat text;
begin
  select * into v_before from public.inv_cards where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if char_length(btrim(coalesce(p ->> 'name', v_before.name))) = 0 then raise exception 'NAME_REQUIRED'; end if;
  if coalesce(p ->> 'language', v_before.language) not in ('BR', 'ING', 'JAP', 'CNH', 'OUTRO') then raise exception 'INVALID_REQUEST'; end if;
  v_cat := case when v_before.kind = 'sealed' then coalesce(nullif(p ->> 'sealed_category', ''), v_before.sealed_category) end;
  if v_before.kind = 'sealed' and v_cat not in ('etb', 'booster_box', 'mini_booster_box', 'collection_box', 'blister', 'booster') then
    raise exception 'CATEGORY_REQUIRED';
  end if;
  update public.inv_cards set
    name = btrim(coalesce(p ->> 'name', name)),
    pokemon = btrim(coalesce(p ->> 'pokemon', pokemon)),
    collection = btrim(coalesce(p ->> 'collection', collection)),
    card_number = btrim(coalesce(p ->> 'card_number', card_number)),
    language = coalesce(p ->> 'language', language),
    language_note = btrim(coalesce(p ->> 'language_note', language_note)),
    front_path = case when p ? 'front_path' then nullif(p ->> 'front_path', '') else front_path end,
    back_path = case when p ? 'back_path' then nullif(p ->> 'back_path', '') else back_path end,
    -- the TCGdex image can be hidden (set to null), never replaced by another URL
    api_image = case when p ? 'api_image' and nullif(p ->> 'api_image', '') is null then null else api_image end,
    description = coalesce(p ->> 'description', description),
    notes = coalesce(p ->> 'notes', notes),
    sealed_category = v_cat,
    updated_by = v_admin, updated_at = now()
  where id = p_id returning * into v_after;
  perform public._audit('card.updated', 'card', p_id::text,
    jsonb_build_object('before', public._card_row_json(v_before), 'after', public._card_row_json(v_after)));
end $$;

-- ---------------------------------------------------------------------
-- 3. Stock list with the new filters (kind, category, origin, listing)
-- ---------------------------------------------------------------------
create or replace function public.inv_list_cards(p jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_status text := coalesce(nullif(p ->> 'status', ''), 'in_stock');
  v_q text := '%' || lower(btrim(coalesce(p ->> 'search', ''))) || '%';
  v_limit int := least(greatest(coalesce((p ->> 'limit')::int, 24), 1), 200);
  v_offset int := greatest(coalesce((p ->> 'offset')::int, 0), 0);
  v_sort text := coalesce(p ->> 'sort', 'recent');
  v_origin text := coalesce(p ->> 'origin', '');
  r jsonb;
begin
  perform public.require_team();
  with u as (
    select u.* from public.inv_units u
    where u.status <> 'void'
      and (v_status = 'all' or (v_status = 'in_stock' and u.status in ('available', 'reserved')) or u.status = v_status)
      and (coalesce(p ->> 'condition', '') = '' or u.condition::text = p ->> 'condition')
      and (coalesce(p ->> 'cost_min', '') = '' or u.cost >= (p ->> 'cost_min')::numeric)
      and (coalesce(p ->> 'cost_max', '') = '' or u.cost <= (p ->> 'cost_max')::numeric)
      and (coalesce(p ->> 'acquired_from', '') = '' or u.acquired_on >= (p ->> 'acquired_from')::date)
      and (coalesce(p ->> 'acquired_to', '') = '' or u.acquired_on <= (p ->> 'acquired_to')::date)
      and (v_origin = ''
        or (v_origin = 'trade' and u.trade_id is not null)
        or (v_origin in ('purchase', 'manual', 'import') and exists (select 1 from public.inv_acquisitions a where a.id = u.acquisition_id and a.kind = v_origin)))
  ), agg as (
    select card_id, count(*) as qty,
      count(*) filter (where status = 'available') as available,
      count(*) filter (where status = 'reserved') as reserved,
      sum(cost) as cost_total, min(cost) as cost_min, max(cost) as cost_max,
      coalesce(array_agg(distinct condition::text) filter (where condition is not null), '{}') as conditions,
      max(acquired_on) as last_acquired_on, max(created_at) as last_created
    from u group by card_id
  ), c as (
    select c.*, a.qty, a.available, a.reserved, a.cost_total, a.cost_min, a.cost_max, a.conditions, a.last_acquired_on, a.last_created,
      (select count(*) from public.mkt_listings l where l.card_id = c.id and l.published) as listed
    from public.inv_cards c join agg a on a.card_id = c.id
    where (coalesce(p ->> 'language', '') = '' or c.language = p ->> 'language')
      and (coalesce(p ->> 'kind', '') = '' or c.kind = p ->> 'kind')
      and (coalesce(p ->> 'category', '') = '' or c.sealed_category = p ->> 'category')
      and (v_q = '%%' or lower(c.name) like v_q or lower(c.pokemon) like v_q or lower(c.collection) like v_q or lower(c.card_number) like v_q
           or lower(coalesce(c.api_id, '')) like v_q)
      and (coalesce(p ->> 'pokemon', '') = '' or lower(c.pokemon) = lower(p ->> 'pokemon'))
      and (coalesce(p ->> 'collection', '') = '' or lower(c.collection) = lower(p ->> 'collection'))
  ), f as (
    select * from c where coalesce(p ->> 'listed', '') = '' or (p ->> 'listed' = 'yes' and listed > 0) or (p ->> 'listed' = 'no' and listed = 0)
  )
  select jsonb_build_object(
    'total', (select count(*) from f),
    'units', (select coalesce(sum(qty), 0) from f),
    'cost_total', (select coalesce(sum(cost_total), 0) from f),
    'items', coalesce((
      select jsonb_agg(to_jsonb(x) - 'created_by' - 'updated_by' - 'created_at' - 'updated_at' - 'last_created' - 'api_snapshot' - 'api_fetched_at')
      from (
        select * from f order by
          case when v_sort = 'name' then lower(f.name) end asc,
          case when v_sort = 'cost_desc' then f.cost_total end desc,
          case when v_sort = 'cost_asc' then f.cost_total end asc,
          case when v_sort = 'qty_desc' then f.qty end desc,
          f.last_created desc, f.name
        limit v_limit offset v_offset
      ) x
    ), '[]'::jsonb)
  ) into r;
  return r;
end $$;

create or replace function public.inv_facets()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_team();
  return jsonb_build_object(
    'pokemon', coalesce((select jsonb_agg(distinct pokemon order by pokemon) from public.inv_cards where pokemon <> ''), '[]'::jsonb),
    'collections', coalesce((select jsonb_agg(distinct collection order by collection) from public.inv_cards where collection <> ''), '[]'::jsonb),
    'cards', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'collection', collection, 'card_number', card_number,
                         'language', language, 'pokemon', pokemon, 'front_path', front_path, 'api_image', api_image, 'kind', kind,
                         'sealed_category', sealed_category, 'api_id', api_id, 'api_lang', api_lang) order by lower(name)) from public.inv_cards), '[]'::jsonb));
end $$;

-- Looks up registered cards by TCGdex id (quick entry: "already in stock?").
create or replace function public.inv_find_api_cards(p_ids jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_team();
  if jsonb_typeof(p_ids) <> 'array' or jsonb_array_length(p_ids) > 200 then raise exception 'INVALID_REQUEST'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'api_id', c.api_id, 'api_lang', c.api_lang,
      'available', (select count(*) from public.inv_units u where u.card_id = c.id and u.status = 'available')))
    from public.inv_cards c where c.api_id in (select x #>> '{}' from jsonb_array_elements(p_ids) x)
  ), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- 4. Mixed trades: quantities, sealed products, negotiated value
-- p = { given_unit_ids: [...], given_value?, cash_paid, cash_received,
--       received: [{ card_id | card:{...}, condition?, qty?, assigned_value (per unit) }] }
-- ---------------------------------------------------------------------
create or replace function public._trade_calc(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_given numeric; v_paid numeric := public._money(p, 'cash_paid'); v_recv numeric := public._money(p, 'cash_received');
  v_weights numeric[] := '{}'; v_basis numeric; v_gain numeric; v_n int; v_found int; v_value numeric := 0; v_units int := 0;
  v_x jsonb; v_qty int; v_av numeric; i int;
begin
  if v_paid > 0 and v_recv > 0 then raise exception 'CASH_BOTH_WAYS'; end if;
  if jsonb_typeof(p -> 'given_unit_ids') <> 'array' or jsonb_array_length(p -> 'given_unit_ids') = 0 then raise exception 'NO_GIVEN'; end if;
  if jsonb_typeof(p -> 'received') <> 'array' or jsonb_array_length(p -> 'received') = 0 then raise exception 'NO_RECEIVED'; end if;
  select count(*), coalesce(sum(u.cost), 0) into v_found, v_given from public.inv_units u
   where u.id in (select (x #>> '{}')::uuid from jsonb_array_elements(p -> 'given_unit_ids') x)
     and u.status in ('available', 'reserved');
  v_n := (select count(distinct x #>> '{}') from jsonb_array_elements(p -> 'given_unit_ids') x);
  if v_n <> jsonb_array_length(p -> 'given_unit_ids') then raise exception 'DUPLICATE_UNIT'; end if;
  if v_found <> v_n then raise exception 'UNIT_UNAVAILABLE'; end if;
  for v_x in select x from jsonb_array_elements(p -> 'received') x loop
    if coalesce(v_x ->> 'qty', '') !~ '^\d{0,3}$' then raise exception 'INVALID_QUANTITY'; end if;
    v_qty := coalesce(nullif(v_x ->> 'qty', '')::int, 1);
    if v_qty < 1 or v_qty > 100 then raise exception 'INVALID_QUANTITY'; end if;
    v_av := public._money(v_x, 'assigned_value');
    for i in 1..v_qty loop v_weights := v_weights || v_av; end loop;
    v_value := v_value + v_av * v_qty;
    v_units := v_units + v_qty;
  end loop;
  if v_units > 500 then raise exception 'TOO_MANY_UNITS'; end if;
  v_basis := greatest(0, v_given + v_paid - v_recv);
  v_gain := greatest(0, v_recv - v_given - v_paid);
  return jsonb_build_object('given_cost', v_given, 'given_value', public._money(p, 'given_value'), 'cash_paid', v_paid,
    'cash_received', v_recv, 'received_value', v_value, 'received_units', v_units,
    'cost_basis', v_basis, 'realized_gain', v_gain, 'allocation', to_jsonb(public._split(v_basis, v_weights)),
    'estimated_difference', v_value - v_basis);
end $$;

create or replace function public.inv_register_trade(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := public.require_team();
  v_on date := public._date(p, 'occurred_on');
  v_id uuid; v_calc jsonb; v_u public.inv_units; v_x jsonb; v_i int := 0; v_card uuid; v_cost numeric; v_uid uuid; v_qty int; k int;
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

  for v_u in select * from public.inv_units where id in (select (x #>> '{}')::uuid from jsonb_array_elements(p -> 'given_unit_ids') x) order by id loop
    insert into public.inv_trade_given (trade_id, unit_id, book_cost) values (v_id, v_u.id, v_u.cost);
    update public.inv_units set status = 'traded', status_changed_at = now(), updated_at = now() where id = v_u.id;
    perform public._unit_move(v_u.id, 'trade_out', v_u.status, 'traded', v_u.cost, v_on, null, null, v_id);
  end loop;

  for v_x in select x from jsonb_array_elements(p -> 'received') x loop
    v_card := public._resolve_card(v_x);
    v_qty := coalesce(nullif(v_x ->> 'qty', '')::int, 1);
    for k in 1..v_qty loop
      v_i := v_i + 1;
      v_cost := (v_calc -> 'allocation' ->> (v_i - 1))::numeric;
      insert into public.inv_units (card_id, condition, cost, acquired_on, trade_id, assigned_value, notes, created_by)
      values (v_card, coalesce(nullif(v_x ->> 'condition', ''), 'NM')::public.card_condition, v_cost, v_on, v_id,
              public._money(v_x, 'assigned_value'), coalesce(v_x ->> 'notes', ''), v_admin)
      returning id into v_uid;
      perform public._unit_move(v_uid, 'trade_in', null, 'available', v_cost, v_on, null, null, v_id);
    end loop;
  end loop;

  perform public._cash(v_on, 'out', (v_calc ->> 'cash_paid')::numeric, 'trade', 'Diferença paga em troca', null, null, v_id);
  perform public._cash(v_on, 'in', (v_calc ->> 'cash_received')::numeric, 'trade', 'Diferença recebida em troca', null, null, v_id);
  perform public._audit('trade.created', 'trade', v_id::text, (v_calc - 'allocation') || jsonb_build_object('occurred_on', v_on,
    'given', jsonb_array_length(p -> 'given_unit_ids'), 'received', v_calc -> 'received_units'));
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 5. Marketplace listings (admin side)
-- One listing per catalog item and condition (sealed: condition null).
-- The public price never touches the acquisition cost.
-- ---------------------------------------------------------------------
create table public.mkt_listings (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.inv_cards (id) on delete restrict,
  condition public.card_condition,
  price numeric(12, 2) not null check (price > 0 and price <= 9999999),
  description text not null default '' check (char_length(description) <= 1000),
  published boolean not null default true,
  featured boolean not null default false,
  published_at timestamptz,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);
create unique index mkt_listings_one_per_condition on public.mkt_listings (card_id, condition) where condition is not null;
create unique index mkt_listings_one_sealed on public.mkt_listings (card_id) where condition is null;
create index mkt_listings_published_idx on public.mkt_listings (published, featured, published_at desc);

alter table public.mkt_listings enable row level security;
create policy mkt_listings_team_read on public.mkt_listings for select to authenticated using (public.is_admin());
revoke insert, update, delete, truncate on public.mkt_listings from anon, authenticated;
revoke all on public.mkt_listings from anon;

-- Units that may be offered publicly: available (reserved ones are not).
create or replace function public._mkt_available(p_card uuid, p_condition public.card_condition)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.inv_units u
  where u.card_id = p_card and u.status = 'available' and (p_condition is null or u.condition = p_condition)
$$;

create or replace function public._listing_admin_json(l public.mkt_listings)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', l.id, 'card_id', l.card_id, 'condition', l.condition, 'price', l.price, 'description', l.description,
    'published', l.published, 'featured', l.featured, 'published_at', l.published_at, 'updated_at', l.updated_at,
    'updated_by_name', public._name(l.updated_by), 'available', public._mkt_available(l.card_id, l.condition),
    'card', public._card_row_json(c))
  from public.inv_cards c where c.id = l.card_id
$$;

-- p = { id?, card_id, condition?, price, description?, published?, featured? }
create or replace function public.mkt_save_listing(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := public.require_team(); v_card public.inv_cards; v_before public.mkt_listings; v_id uuid;
  v_cond public.card_condition; v_price numeric := public._money(p, 'price'); v_pub boolean := coalesce((p ->> 'published')::boolean, true);
begin
  if coalesce(p ->> 'id', '') <> '' then
    select * into v_before from public.mkt_listings where id = (p ->> 'id')::uuid for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    select * into v_card from public.inv_cards where id = v_before.card_id;
    v_cond := v_before.condition;
  else
    select * into v_card from public.inv_cards where id = nullif(p ->> 'card_id', '')::uuid;
    if not found then raise exception 'NOT_FOUND'; end if;
    v_cond := case when v_card.kind = 'card' then nullif(p ->> 'condition', '')::public.card_condition end;
    if v_card.kind = 'card' and v_cond is null then raise exception 'CONDITION_REQUIRED'; end if;
  end if;
  if v_price <= 0 then raise exception 'PRICE_REQUIRED'; end if;
  if char_length(btrim(v_card.name)) = 0 then raise exception 'NAME_REQUIRED'; end if;
  if char_length(coalesce(p ->> 'description', '')) > 1000 then raise exception 'INVALID_REQUEST'; end if;
  -- publishing requires at least one available unit right now
  if v_pub and public._mkt_available(v_card.id, v_cond) = 0 then raise exception 'NOT_AVAILABLE'; end if;

  if v_before.id is null then
    select id into v_id from public.mkt_listings where card_id = v_card.id and coalesce(condition::text, '*') = coalesce(v_cond::text, '*');
    if v_id is not null then
      select * into v_before from public.mkt_listings where id = v_id for update;
    end if;
  end if;

  if v_before.id is null then
    insert into public.mkt_listings (card_id, condition, price, description, published, featured, published_at, created_by, updated_by)
    values (v_card.id, v_cond, v_price, btrim(coalesce(p ->> 'description', '')), v_pub, coalesce((p ->> 'featured')::boolean, false),
            case when v_pub then now() end, v_admin, v_admin)
    returning id into v_id;
  else
    v_id := v_before.id;
    update public.mkt_listings set
      price = v_price,
      description = btrim(coalesce(p ->> 'description', description)),
      published = v_pub,
      featured = coalesce((p ->> 'featured')::boolean, featured),
      published_at = case when v_pub and not v_before.published then now() when v_pub then published_at end,
      updated_by = v_admin, updated_at = now()
    where id = v_id;
  end if;
  perform public._audit(case when v_before.id is null then 'listing.created' else 'listing.updated' end, 'listing', v_id::text,
    jsonb_build_object('card_id', v_card.id, 'name', v_card.name, 'condition', v_cond,
      'before', case when v_before.id is not null then jsonb_build_object('price', v_before.price, 'published', v_before.published) end,
      'after', jsonb_build_object('price', v_price, 'published', v_pub)));
  return v_id;
end $$;

create or replace function public.mkt_set_published(p_id uuid, p_published boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_admin uuid := public.require_team(); v_l public.mkt_listings;
begin
  select * into v_l from public.mkt_listings where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_l.published = p_published then return; end if;
  if p_published and public._mkt_available(v_l.card_id, v_l.condition) = 0 then raise exception 'NOT_AVAILABLE'; end if;
  update public.mkt_listings set published = p_published, published_at = case when p_published then now() else published_at end,
    updated_by = v_admin, updated_at = now() where id = p_id;
  perform public._audit(case when p_published then 'listing.published' else 'listing.unpublished' end, 'listing', p_id::text,
    jsonb_build_object('card_id', v_l.card_id, 'price', v_l.price,
      'before', jsonb_build_object('published', v_l.published), 'after', jsonb_build_object('published', p_published)));
end $$;

create or replace function public.mkt_admin_listings(p jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_team();
  return coalesce((
    select jsonb_agg(public._listing_admin_json(l) order by l.published desc, l.updated_at desc)
    from public.mkt_listings l
    where (coalesce(p ->> 'card_id', '') = '' or l.card_id = (p ->> 'card_id')::uuid)
      and (coalesce(p ->> 'published', '') = '' or l.published = (p ->> 'published')::boolean)
  ), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- 6. Public marketplace API (anon). Only public fields leave the database:
-- no cost, profit, unit ids, notes, photos of physical units, or authors.
-- Quantities are capped (max_qty ≤ 10) and summarised as a label.
-- ---------------------------------------------------------------------
create or replace function public._mkt_public_json(l public.mkt_listings, c public.inv_cards)
returns jsonb language sql stable security definer set search_path = public as $$
  with n as (select public._mkt_available(l.card_id, l.condition) as n)
  select jsonb_build_object('id', l.id, 'kind', c.kind, 'name', c.name, 'pokemon', c.pokemon, 'collection', c.collection,
    'card_number', c.card_number, 'language', c.language, 'language_note', c.language_note, 'condition', l.condition,
    'category', c.sealed_category, 'price', l.price, 'description', l.description, 'featured', l.featured,
    -- catalog image only: an uploaded catalog picture (public bucket / demo) or the TCGdex image
    'image', case when c.front_path ~ '^(pub:|data:image/)' then c.front_path else c.api_image end,
    'image_source', case when c.front_path ~ '^(pub:|data:image/)' then 'own' when c.api_image is not null then 'tcgdex' end,
    'availability', case when n.n <= 0 then 'unavailable' when n.n = 1 then 'last' else 'available' end,
    'max_qty', least(greatest(n.n, 0), 10), 'published_at', l.published_at)
  from n
$$;

create or replace function public.mkt_catalog(p jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_q text := '%' || lower(btrim(coalesce(p ->> 'search', ''))) || '%';
  v_limit int := least(greatest(coalesce((p ->> 'limit')::int, 24), 1), 60);
  v_offset int := greatest(coalesce((p ->> 'offset')::int, 0), 0);
  v_sort text := coalesce(p ->> 'sort', 'featured');
  v_min numeric; v_max numeric; r jsonb;
begin
  if char_length(coalesce(p ->> 'search', '')) > 80 then raise exception 'INVALID_REQUEST'; end if;
  v_min := nullif(p ->> 'price_min', '')::numeric;
  v_max := nullif(p ->> 'price_max', '')::numeric;
  with base as (
    select l, c, public._mkt_available(l.card_id, l.condition) as n
    from public.mkt_listings l join public.inv_cards c on c.id = l.card_id
    where l.published
      and (coalesce(p ->> 'kind', '') = '' or c.kind = p ->> 'kind')
      and (coalesce(p ->> 'category', '') = '' or c.sealed_category = p ->> 'category')
      and (coalesce(p ->> 'language', '') = '' or c.language = p ->> 'language')
      and (coalesce(p ->> 'condition', '') = '' or l.condition::text = p ->> 'condition')
      and (coalesce(p ->> 'pokemon', '') = '' or lower(c.pokemon) = lower(p ->> 'pokemon'))
      and (coalesce(p ->> 'collection', '') = '' or lower(c.collection) = lower(p ->> 'collection'))
      and (v_min is null or l.price >= v_min) and (v_max is null or l.price <= v_max)
      and (coalesce((p ->> 'featured')::boolean, false) = false or l.featured)
      and (v_q = '%%' or lower(c.name) like v_q or lower(c.pokemon) like v_q or lower(c.collection) like v_q or lower(c.card_number) like v_q)
  ), visible as (select * from base where n > 0)
  select jsonb_build_object(
    'total', (select count(*) from visible),
    'items', coalesce((
      select jsonb_agg(public._mkt_public_json(v.l, v.c) order by ord)
      from (
        select v.*, row_number() over (order by
          case when v_sort = 'price_asc' then (v.l).price end asc,
          case when v_sort = 'price_desc' then (v.l).price end desc,
          case when v_sort = 'name' then lower((v.c).name) end asc,
          case when v_sort = 'featured' then (v.l).featured end desc,
          (v.l).published_at desc nulls last, (v.c).name) as ord
        from visible v
        order by ord
        limit v_limit offset v_offset
      ) v
    ), '[]'::jsonb)
  ) into r;
  return r;
end $$;

create or replace function public.mkt_item(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select public._mkt_public_json(l, c) from public.mkt_listings l join public.inv_cards c on c.id = l.card_id
  where l.id = p_id and l.published
$$;

-- Cart validation: current price and availability of each listing (unpublished ones come back as missing).
create or replace function public.mkt_check(p_ids jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if jsonb_typeof(p_ids) <> 'array' or jsonb_array_length(p_ids) > 50 then raise exception 'INVALID_REQUEST'; end if;
  return coalesce((
    select jsonb_agg(public._mkt_public_json(l, c))
    from public.mkt_listings l join public.inv_cards c on c.id = l.card_id
    where l.published and l.id::text in (select x #>> '{}' from jsonb_array_elements(p_ids) x)
  ), '[]'::jsonb);
end $$;

create or replace function public.mkt_facets()
returns jsonb language sql stable security definer set search_path = public as $$
  with v as (
    select c.* from public.mkt_listings l join public.inv_cards c on c.id = l.card_id
    where l.published and public._mkt_available(l.card_id, l.condition) > 0
  )
  select jsonb_build_object(
    'pokemon', coalesce((select jsonb_agg(distinct pokemon order by pokemon) from v where pokemon <> ''), '[]'::jsonb),
    'collections', coalesce((select jsonb_agg(distinct collection order by collection) from v where collection <> '' and kind = 'card'), '[]'::jsonb),
    'languages', coalesce((select jsonb_agg(distinct language order by language) from v), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(distinct sealed_category order by sealed_category) from v where kind = 'sealed'), '[]'::jsonb),
    'counts', jsonb_build_object('card', (select count(*) from v where kind = 'card'), 'sealed', (select count(*) from v where kind = 'sealed')))
$$;

-- ---------------------------------------------------------------------
-- 6b. Catalog image in sales and dashboard: the TCGdex image is used when
-- no own picture was uploaded (same bodies as V6/V7, only the image changes).
-- ---------------------------------------------------------------------
create or replace function public._sale_json(s public.inv_sales, p_full boolean default false)
returns jsonb language sql stable security definer set search_path = public as $$
  with i as (select * from public.inv_sale_items where sale_id = s.id and (active or s.status = 'cancelled')),
       e as (select coalesce(sum(amount), 0) as total from public.fin_expenses where sale_id = s.id and status = 'active')
  select jsonb_build_object('id', s.id, 'ref', s.ref, 'occurred_on', s.occurred_on, 'description', s.description, 'status', s.status,
    'created_at', s.created_at, 'created_by_name', public._name(s.created_by), 'cancel_reason', s.cancel_reason,
    'cancelled_at', s.cancelled_at, 'cancelled_by_name', public._name(s.cancelled_by),
    'units', (select count(*) from i), 'gross', (select coalesce(sum(price), 0) from i), 'cost', (select coalesce(sum(cost), 0) from i),
    'expenses', (select total from e),
    'profit', (select coalesce(sum(price - cost), 0) from i) - (select total from e),
    'cards', (select coalesce(jsonb_agg(distinct c.name), '[]'::jsonb) from i join public.inv_units u on u.id = i.unit_id join public.inv_cards c on c.id = u.card_id),
    'thumb', (select coalesce(c.front_path, c.api_image) from i join public.inv_units u on u.id = i.unit_id join public.inv_cards c on c.id = u.card_id where coalesce(c.front_path, c.api_image) is not null limit 1))
  || case when p_full then jsonb_build_object(
    'items', (select coalesce(jsonb_agg(jsonb_build_object('unit_id', u.id, 'unit_ref', u.ref, 'card_id', c.id, 'name', c.name,
                 'collection', c.collection, 'language', c.language, 'condition', u.condition, 'price', i.price, 'cost', i.cost,
                 'front_path', coalesce(c.front_path, c.api_image, u.front_path), 'kind', c.kind) order by c.name, u.ref), '[]'::jsonb)
              from i join public.inv_units u on u.id = i.unit_id join public.inv_cards c on c.id = u.card_id),
    'expense_items', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'ref', x.ref, 'category', x.category, 'amount', x.amount,
                 'description', x.description, 'status', x.status) order by x.ref), '[]'::jsonb) from public.fin_expenses x where x.sale_id = s.id))
  else '{}'::jsonb end
$$;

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
        select jsonb_build_object('id', c.id, 'name', c.name, 'collection', c.collection, 'front_path', coalesce(c.front_path, c.api_image),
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
                   where u.status in ('available', 'reserved') and c.front_path is null and c.api_image is null),
      'stale_stock', (select count(*) from stock where status = 'available' and acquired_on < public._today() - 120),
      'loss_sales', (select count(*) from public.inv_sales s where s.status = 'confirmed' and s.occurred_on between p_from and p_to
                     and ((public._sale_json(s)) ->> 'profit')::numeric < 0))
  ) into r;
  return r;
end $$;

-- ---------------------------------------------------------------------
-- 7. Grants
-- ---------------------------------------------------------------------
revoke execute on function public._unit_condition_guard(), public._api_fields(jsonb), public._mkt_available(uuid, public.card_condition),
  public._listing_admin_json(public.mkt_listings), public._mkt_public_json(public.mkt_listings, public.inv_cards),
  public._card_row_json(public.inv_cards), public._resolve_card(jsonb), public._trade_calc(jsonb)
from public, anon, authenticated;

revoke execute on function public.inv_update_card(uuid, jsonb), public.inv_list_cards(jsonb), public.inv_facets(),
  public.inv_find_api_cards(jsonb), public.inv_register_trade(jsonb), public.inv_trade_preview(jsonb),
  public.mkt_save_listing(jsonb), public.mkt_set_published(uuid, boolean), public.mkt_admin_listings(jsonb)
from public, anon;
grant execute on function public.inv_update_card(uuid, jsonb), public.inv_list_cards(jsonb), public.inv_facets(),
  public.inv_find_api_cards(jsonb), public.inv_register_trade(jsonb), public.inv_trade_preview(jsonb),
  public.mkt_save_listing(jsonb), public.mkt_set_published(uuid, boolean), public.mkt_admin_listings(jsonb)
to authenticated;

-- the only functions visitors can call
revoke execute on function public.mkt_catalog(jsonb), public.mkt_item(uuid), public.mkt_check(jsonb), public.mkt_facets() from public;
grant execute on function public.mkt_catalog(jsonb), public.mkt_item(uuid), public.mkt_check(jsonb), public.mkt_facets() to anon, authenticated;
