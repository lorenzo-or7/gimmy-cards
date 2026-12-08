-- =====================================================================
-- Gimmy Cards V6 — private inventory & finance system.
-- Additive migration: the auction tables from V1–V5 are kept untouched
-- (history is never dropped). Every write goes through SECURITY DEFINER
-- functions that check the caller is a team member (role admin or
-- super_admin; both have the same permissions here), lock the rows they
-- touch and run in a single transaction.
--
-- Financial model (simplified, explicit):
--  * Buying stock is a CASH OUT. Its cost stays in stock ("investimento em
--    estoque") and only reaches the result as COGS when the unit is sold.
--  * Sale result = price − cost of the exact units sold − expenses linked
--    to the sale.
--  * Trades: book cost of the cards given + cash paid − cash received is the
--    cost basis of the cards received (never below zero), split by the
--    value assigned to each received card. Only cash received beyond the
--    book cost is realised gain; estimated value is never profit.
--  * Write-offs move the unit cost to the result (no cash).
--  * Confirmed operations are never deleted: they are cancelled, with
--    reversal entries dated like the original operation.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create or replace function public._today()
returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

create or replace function public._audit(p_action text, p_entity text, p_entity_id text, p_data jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.audit_log (actor_id, action, entity, entity_id, data)
  values (auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_data, '{}'::jsonb))
$$;

-- Splits p_total into n parts proportional to p_weights (equal parts when all
-- weights are zero). Cents are floored and the remainder goes to the last
-- part, so the parts always add up to the total exactly and never go negative.
create or replace function public._split(p_total numeric, p_weights numeric[])
returns numeric[] language plpgsql immutable as $$
declare n int := coalesce(array_length(p_weights, 1), 0); s numeric := 0; r numeric[] := '{}'; acc numeric := 0; i int; v numeric;
begin
  if n = 0 then return r; end if;
  for i in 1..n loop s := s + greatest(coalesce(p_weights[i], 0), 0); end loop;
  for i in 1..n loop
    if i = n then v := round(p_total - acc, 2);
    elsif s = 0 then v := floor(p_total * 100 / n) / 100;
    else v := floor(p_total * greatest(coalesce(p_weights[i], 0), 0) * 100 / s) / 100;
    end if;
    r := r || v;
    acc := acc + v;
  end loop;
  return r;
end $$;

create or replace function public._money(p jsonb, p_key text, p_default numeric default 0)
returns numeric language plpgsql immutable as $$
declare v numeric;
begin
  if p is null or not (p ? p_key) or jsonb_typeof(p -> p_key) = 'null' or (p ->> p_key) = '' then return p_default; end if;
  v := round((p ->> p_key)::numeric, 2);
  if v < 0 or v > 9999999 then raise exception 'INVALID_AMOUNT'; end if;
  return v;
exception when invalid_text_representation then raise exception 'INVALID_AMOUNT';
end $$;

create or replace function public._date(p jsonb, p_key text)
returns date language plpgsql stable as $$
declare d date;
begin
  if p is null or coalesce(p ->> p_key, '') = '' then return public._today(); end if;
  d := (p ->> p_key)::date;
  if d > public._today() + 1 or d < date '2000-01-01' then raise exception 'INVALID_DATE'; end if;
  return d;
exception when invalid_datetime_format or datetime_field_overflow then raise exception 'INVALID_DATE';
end $$;

-- Team membership: every admin has the same permissions in V6.
create or replace function public.require_team()
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.is_admin(v) then raise exception 'FORBIDDEN'; end if;
  return v;
end $$;

-- Equal permissions: any admin may grant or revoke access (never their own).
create or replace function public.guard_profile_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and auth.uid() is not null then
    if not public.is_admin(auth.uid()) or new.id = auth.uid() then raise exception 'FORBIDDEN'; end if;
  end if;
  if new.id is distinct from old.id then raise exception 'FORBIDDEN'; end if;
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------
create table public.inv_cards (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  pokemon text not null default '' check (char_length(pokemon) <= 80),
  collection text not null default '' check (char_length(collection) <= 160),
  card_number text not null default '' check (char_length(card_number) <= 24),
  language text not null check (language in ('BR', 'ING', 'JAP', 'CNH', 'OUTRO')),
  language_note text not null default '' check (char_length(language_note) <= 40),
  front_path text,
  back_path text,
  description text not null default '' check (char_length(description) <= 2000),
  notes text not null default '' check (char_length(notes) <= 2000),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);
create index inv_cards_name_idx on public.inv_cards (lower(name));

-- Stock entries: purchase (cash out), manual (stock that already existed, no
-- cash) and import (spreadsheet, no cash).
create table public.inv_acquisitions (
  id uuid primary key default gen_random_uuid(),
  ref bigint generated always as identity unique,
  kind text not null check (kind in ('purchase', 'manual', 'import')),
  occurred_on date not null,
  total_paid numeric(12, 2) not null default 0 check (total_paid >= 0),
  description text not null default '' check (char_length(description) <= 1000),
  status text not null default 'confirmed' check (status in ('confirmed', 'cancelled')),
  client_key text unique,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  cancelled_by uuid references public.profiles (id),
  cancelled_at timestamptz,
  cancel_reason text
);

create table public.inv_trades (
  id uuid primary key default gen_random_uuid(),
  ref bigint generated always as identity unique,
  occurred_on date not null,
  description text not null default '' check (char_length(description) <= 1000),
  given_cost numeric(12, 2) not null check (given_cost >= 0),
  received_value numeric(12, 2) not null default 0 check (received_value >= 0),
  cash_paid numeric(12, 2) not null default 0 check (cash_paid >= 0),
  cash_received numeric(12, 2) not null default 0 check (cash_received >= 0),
  cost_basis numeric(12, 2) not null check (cost_basis >= 0),
  realized_gain numeric(12, 2) not null default 0 check (realized_gain >= 0),
  status text not null default 'confirmed' check (status in ('confirmed')),
  client_key text unique,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.inv_units (
  id uuid primary key default gen_random_uuid(),
  ref bigint generated always as identity unique,
  card_id uuid not null references public.inv_cards (id) on delete restrict,
  condition public.card_condition not null,
  cost numeric(12, 2) not null check (cost >= 0),
  -- void = entry cancelled (never shown as stock)
  status text not null default 'available' check (status in ('available', 'reserved', 'sold', 'traded', 'written_off', 'void')),
  acquired_on date not null,
  acquisition_id uuid references public.inv_acquisitions (id),
  trade_id uuid references public.inv_trades (id),
  assigned_value numeric(12, 2) check (assigned_value >= 0),
  front_path text,
  back_path text,
  notes text not null default '' check (char_length(notes) <= 1000),
  status_changed_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((acquisition_id is null) <> (trade_id is null))
);
create index inv_units_card_idx on public.inv_units (card_id, status);
create index inv_units_status_idx on public.inv_units (status);

create table public.inv_trade_given (
  trade_id uuid not null references public.inv_trades (id),
  unit_id uuid not null unique references public.inv_units (id),
  book_cost numeric(12, 2) not null check (book_cost >= 0),
  primary key (trade_id, unit_id)
);

create table public.inv_sales (
  id uuid primary key default gen_random_uuid(),
  ref bigint generated always as identity unique,
  occurred_on date not null,
  description text not null default '' check (char_length(description) <= 1000),
  status text not null default 'confirmed' check (status in ('confirmed', 'cancelled')),
  client_key text unique,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  cancelled_by uuid references public.profiles (id),
  cancelled_at timestamptz,
  cancel_reason text
);
create index inv_sales_date_idx on public.inv_sales (occurred_on desc);

create table public.inv_sale_items (
  sale_id uuid not null references public.inv_sales (id),
  unit_id uuid not null references public.inv_units (id),
  price numeric(12, 2) not null check (price >= 0),
  cost numeric(12, 2) not null check (cost >= 0),
  active boolean not null default true,
  primary key (sale_id, unit_id)
);
-- a unit can belong to only one confirmed sale (double-click / concurrency guard)
create unique index inv_sale_items_one_active on public.inv_sale_items (unit_id) where active;

create table public.fin_expenses (
  id uuid primary key default gen_random_uuid(),
  ref bigint generated always as identity unique,
  occurred_on date not null,
  category text not null check (category in ('frete', 'embalagem', 'taxa_venda', 'material', 'operacional', 'outra')),
  amount numeric(12, 2) not null check (amount > 0),
  description text not null default '' check (char_length(description) <= 500),
  sale_id uuid references public.inv_sales (id),
  acquisition_id uuid references public.inv_acquisitions (id),
  trade_id uuid references public.inv_trades (id),
  status text not null default 'active' check (status in ('active', 'cancelled')),
  client_key text unique,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  cancelled_by uuid references public.profiles (id),
  cancelled_at timestamptz,
  cancel_reason text,
  check (num_nonnulls(sale_id, acquisition_id, trade_id) <= 1)
);
create index fin_expenses_date_idx on public.fin_expenses (occurred_on desc);

-- Cash ledger. Append-only; corrections are reversal rows.
create table public.fin_movements (
  id bigint generated always as identity primary key,
  occurred_on date not null,
  direction text not null check (direction in ('in', 'out')),
  amount numeric(12, 2) not null check (amount > 0),
  kind text not null check (kind in ('sale', 'purchase', 'trade', 'expense', 'reversal')),
  sale_id uuid references public.inv_sales (id),
  acquisition_id uuid references public.inv_acquisitions (id),
  trade_id uuid references public.inv_trades (id),
  expense_id uuid references public.fin_expenses (id),
  description text not null default '',
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index fin_movements_date_idx on public.fin_movements (occurred_on desc);

-- Stock ledger: one row per unit and event.
create table public.inv_movements (
  id bigint generated always as identity primary key,
  unit_id uuid not null references public.inv_units (id),
  kind text not null check (kind in ('entry', 'trade_in', 'trade_out', 'sale', 'sale_cancel', 'reserve', 'release',
                                     'write_off', 'write_off_undo', 'correction', 'void')),
  from_status text,
  to_status text,
  amount numeric(12, 2),
  occurred_on date not null,
  sale_id uuid references public.inv_sales (id),
  acquisition_id uuid references public.inv_acquisitions (id),
  trade_id uuid references public.inv_trades (id),
  note text not null default '',
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index inv_movements_unit_idx on public.inv_movements (unit_id, id desc);
create index inv_movements_date_idx on public.inv_movements (occurred_on desc);

-- ---------------------------------------------------------------------
-- RLS: team members may read; nobody writes directly (functions only).
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['inv_cards', 'inv_acquisitions', 'inv_trades', 'inv_units', 'inv_trade_given', 'inv_sales',
                           'inv_sale_items', 'fin_expenses', 'fin_movements', 'inv_movements'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_admin())', t || '_team_read', t);
    execute format('revoke insert, update, delete, truncate on public.%I from anon, authenticated', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Internal write helpers
-- ---------------------------------------------------------------------
create or replace function public._unit_move(p_unit uuid, p_kind text, p_from text, p_to text, p_amount numeric, p_on date,
  p_sale uuid default null, p_acq uuid default null, p_trade uuid default null, p_note text default '')
returns void language sql security definer set search_path = public as $$
  insert into public.inv_movements (unit_id, kind, from_status, to_status, amount, occurred_on, sale_id, acquisition_id, trade_id, note, created_by)
  values (p_unit, p_kind, p_from, p_to, p_amount, p_on, p_sale, p_acq, p_trade, coalesce(p_note, ''), auth.uid())
$$;

create or replace function public._cash(p_on date, p_dir text, p_amount numeric, p_kind text, p_desc text,
  p_sale uuid default null, p_acq uuid default null, p_trade uuid default null, p_expense uuid default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_amount, 0) <= 0 then return; end if;
  insert into public.fin_movements (occurred_on, direction, amount, kind, sale_id, acquisition_id, trade_id, expense_id, description, created_by)
  values (p_on, p_dir, p_amount, p_kind, p_sale, p_acq, p_trade, p_expense, coalesce(p_desc, ''), auth.uid());
end $$;

create or replace function public._card_row_json(c public.inv_cards)
returns jsonb language sql stable as $$
  select jsonb_build_object('id', c.id, 'name', c.name, 'pokemon', c.pokemon, 'collection', c.collection,
    'card_number', c.card_number, 'language', c.language, 'language_note', c.language_note,
    'front_path', c.front_path, 'back_path', c.back_path, 'description', c.description, 'notes', c.notes)
$$;

-- Creates a card from p (new) or validates p.card_id (existing). Returns the id.
create or replace function public._resolve_card(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_card jsonb := coalesce(p -> 'card', p); v_lang text;
begin
  if coalesce(p ->> 'card_id', '') <> '' then
    select id into v_id from public.inv_cards where id = (p ->> 'card_id')::uuid;
    if v_id is null then raise exception 'NOT_FOUND'; end if;
    return v_id;
  end if;
  if char_length(btrim(coalesce(v_card ->> 'name', ''))) = 0 then raise exception 'NAME_REQUIRED'; end if;
  v_lang := coalesce(nullif(v_card ->> 'language', ''), 'BR');
  if v_lang not in ('BR', 'ING', 'JAP', 'CNH', 'OUTRO') then raise exception 'INVALID_REQUEST'; end if;
  insert into public.inv_cards (name, pokemon, collection, card_number, language, language_note, front_path, back_path,
                                description, notes, created_by, updated_by)
  values (btrim(v_card ->> 'name'), btrim(coalesce(v_card ->> 'pokemon', '')), btrim(coalesce(v_card ->> 'collection', '')),
          btrim(coalesce(v_card ->> 'card_number', '')), v_lang, btrim(coalesce(v_card ->> 'language_note', '')),
          nullif(v_card ->> 'front_path', ''), nullif(v_card ->> 'back_path', ''),
          coalesce(v_card ->> 'description', ''), coalesce(v_card ->> 'notes', ''), auth.uid(), auth.uid())
  returning id into v_id;
  perform public._audit('card.created', 'card', v_id::text, jsonb_build_object('after', public._card_row_json(c)))
    from public.inv_cards c where c.id = v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Cards
-- ---------------------------------------------------------------------
create or replace function public.inv_update_card(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_admin uuid := public.require_team(); v_before public.inv_cards; v_after public.inv_cards;
begin
  select * into v_before from public.inv_cards where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if char_length(btrim(coalesce(p ->> 'name', v_before.name))) = 0 then raise exception 'NAME_REQUIRED'; end if;
  if coalesce(p ->> 'language', v_before.language) not in ('BR', 'ING', 'JAP', 'CNH', 'OUTRO') then raise exception 'INVALID_REQUEST'; end if;
  update public.inv_cards set
    name = btrim(coalesce(p ->> 'name', name)),
    pokemon = btrim(coalesce(p ->> 'pokemon', pokemon)),
    collection = btrim(coalesce(p ->> 'collection', collection)),
    card_number = btrim(coalesce(p ->> 'card_number', card_number)),
    language = coalesce(p ->> 'language', language),
    language_note = btrim(coalesce(p ->> 'language_note', language_note)),
    front_path = case when p ? 'front_path' then nullif(p ->> 'front_path', '') else front_path end,
    back_path = case when p ? 'back_path' then nullif(p ->> 'back_path', '') else back_path end,
    description = coalesce(p ->> 'description', description),
    notes = coalesce(p ->> 'notes', notes),
    updated_by = v_admin, updated_at = now()
  where id = p_id returning * into v_after;
  perform public._audit('card.updated', 'card', p_id::text,
    jsonb_build_object('before', public._card_row_json(v_before), 'after', public._card_row_json(v_after)));
end $$;

-- ---------------------------------------------------------------------
-- Acquisitions: purchase | manual | import
-- p = { kind, client_key, occurred_on, description,
--       items: [{ card_id | card:{...}, units: [{ condition, cost, notes? }] }],
--       expenses: [{ category, amount, description }] }
-- total_paid = sum of unit costs (cost allocation is explicit per unit).
-- ---------------------------------------------------------------------
create or replace function public.inv_register_acquisition(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := public.require_team();
  v_kind text := coalesce(p ->> 'kind', 'purchase');
  v_on date := public._date(p, 'occurred_on');
  v_id uuid; v_item jsonb; v_unit jsonb; v_card uuid; v_cost numeric; v_total numeric := 0; v_count int := 0;
  v_uid uuid; v_exp jsonb; v_cards jsonb := '[]'::jsonb;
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
    for v_unit in select * from jsonb_array_elements(v_item -> 'units') loop
      v_cost := public._money(v_unit, 'cost');
      insert into public.inv_units (card_id, condition, cost, acquired_on, acquisition_id, notes, front_path, back_path, created_by)
      values (v_card, coalesce(nullif(v_unit ->> 'condition', ''), 'NM')::public.card_condition, v_cost, v_on, v_id,
              coalesce(v_unit ->> 'notes', ''), nullif(v_unit ->> 'front_path', ''), nullif(v_unit ->> 'back_path', ''), v_admin)
      returning id into v_uid;
      perform public._unit_move(v_uid, 'entry', null, 'available', v_cost, v_on, null, v_id);
      v_total := v_total + v_cost;
      v_count := v_count + 1;
    end loop;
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
    jsonb_build_object('kind', v_kind, 'units', v_count, 'total', v_total, 'occurred_on', v_on, 'cards', v_cards));
  return v_id;
end $$;

create or replace function public.inv_cancel_acquisition(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_admin uuid := public.require_team(); v_a public.inv_acquisitions; v_u record;
begin
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'REASON_REQUIRED'; end if;
  select * into v_a from public.inv_acquisitions where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_a.status <> 'confirmed' then raise exception 'ALREADY_CANCELLED'; end if;
  perform 1 from public.inv_units where acquisition_id = p_id for update;
  if exists (select 1 from public.inv_units where acquisition_id = p_id and status not in ('available', 'reserved')) then
    raise exception 'UNITS_ALREADY_USED';
  end if;
  for v_u in select * from public.inv_units where acquisition_id = p_id loop
    update public.inv_units set status = 'void', status_changed_at = now(), updated_at = now() where id = v_u.id;
    perform public._unit_move(v_u.id, 'void', v_u.status, 'void', v_u.cost, v_a.occurred_on, null, p_id, null, p_reason);
  end loop;
  update public.inv_acquisitions set status = 'cancelled', cancelled_by = v_admin, cancelled_at = now(), cancel_reason = btrim(p_reason)
  where id = p_id;
  if v_a.kind = 'purchase' then
    perform public._cash(v_a.occurred_on, 'in', v_a.total_paid, 'reversal', 'Estorno de compra cancelada', null, p_id);
  end if;
  perform public.fin_cancel_expense(e.id, 'Aquisição cancelada', true) from public.fin_expenses e
   where e.acquisition_id = p_id and e.status = 'active';
  perform public._audit('acquisition.cancelled', 'acquisition', p_id::text,
    jsonb_build_object('reason', btrim(p_reason), 'before', jsonb_build_object('status', 'confirmed'), 'after', jsonb_build_object('status', 'cancelled')));
end $$;

-- ---------------------------------------------------------------------
-- Units: edit, reserve/release, write-off
-- ---------------------------------------------------------------------
create or replace function public.inv_update_unit(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_admin uuid := public.require_team(); v_u public.inv_units; v_after public.inv_units; v_cost numeric;
begin
  select * into v_u from public.inv_units where id = p_id for update;
  if not found or v_u.status = 'void' then raise exception 'NOT_FOUND'; end if;
  v_cost := public._money(p, 'cost', v_u.cost);
  if v_cost <> v_u.cost and v_u.status not in ('available', 'reserved') then raise exception 'UNIT_LOCKED'; end if;
  update public.inv_units set
    condition = coalesce(nullif(p ->> 'condition', ''), condition::text)::public.card_condition,
    cost = v_cost,
    notes = coalesce(p ->> 'notes', notes),
    front_path = case when p ? 'front_path' then nullif(p ->> 'front_path', '') else front_path end,
    back_path = case when p ? 'back_path' then nullif(p ->> 'back_path', '') else back_path end,
    updated_at = now()
  where id = p_id returning * into v_after;
  if v_cost <> v_u.cost then
    perform public._unit_move(p_id, 'correction', v_u.status, v_u.status, v_cost, public._today(), null, null, null,
      format('Custo corrigido de %s para %s', v_u.cost, v_cost));
  end if;
  perform public._audit('unit.updated', 'unit', p_id::text, jsonb_build_object(
    'before', jsonb_build_object('condition', v_u.condition, 'cost', v_u.cost, 'notes', v_u.notes),
    'after', jsonb_build_object('condition', v_after.condition, 'cost', v_after.cost, 'notes', v_after.notes)));
end $$;

-- p_status: reserved | available | written_off
create or replace function public.inv_set_unit_status(p_id uuid, p_status text, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare v_admin uuid := public.require_team(); v_u public.inv_units; v_kind text;
begin
  select * into v_u from public.inv_units where id = p_id for update;
  if not found or v_u.status = 'void' then raise exception 'NOT_FOUND'; end if;
  if p_status = v_u.status then return; end if;
  v_kind := case
    when v_u.status = 'available' and p_status = 'reserved' then 'reserve'
    when v_u.status = 'reserved' and p_status = 'available' then 'release'
    when v_u.status in ('available', 'reserved') and p_status = 'written_off' then 'write_off'
    when v_u.status = 'written_off' and p_status = 'available' then 'write_off_undo'
  end;
  if v_kind is null then raise exception 'INVALID_TRANSITION'; end if;
  if v_kind in ('write_off', 'write_off_undo') and char_length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'REASON_REQUIRED'; end if;
  update public.inv_units set status = p_status, status_changed_at = now(), updated_at = now() where id = p_id;
  perform public._unit_move(p_id, v_kind, v_u.status, p_status, v_u.cost, public._today(), null, null, null, btrim(coalesce(p_note, '')));
  perform public._audit('unit.status', 'unit', p_id::text, jsonb_build_object(
    'before', jsonb_build_object('status', v_u.status), 'after', jsonb_build_object('status', p_status), 'note', btrim(coalesce(p_note, ''))));
end $$;

-- ---------------------------------------------------------------------
-- Sales
-- p = { client_key, occurred_on, description, items: [{ unit_id, price }],
--       expenses: [{ category, amount, description }] }
-- ---------------------------------------------------------------------
create or replace function public.inv_register_sale(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := public.require_team();
  v_on date := public._date(p, 'occurred_on');
  v_id uuid; v_item jsonb; v_u public.inv_units; v_price numeric; v_gross numeric := 0; v_cost numeric := 0; v_exp jsonb; v_n int := 0;
begin
  if p ? 'client_key' then
    select id into v_id from public.inv_sales where client_key = p ->> 'client_key';
    if v_id is not null then return v_id; end if;
  end if;
  if jsonb_typeof(p -> 'items') <> 'array' or jsonb_array_length(p -> 'items') = 0 then raise exception 'NO_ITEMS'; end if;
  if (select count(distinct x ->> 'unit_id') from jsonb_array_elements(p -> 'items') x) <> jsonb_array_length(p -> 'items') then
    raise exception 'DUPLICATE_UNIT';
  end if;

  insert into public.inv_sales (occurred_on, description, client_key, created_by)
  values (v_on, coalesce(p ->> 'description', ''), p ->> 'client_key', v_admin) returning id into v_id;

  -- lock in a stable order so concurrent sales of the same units cannot deadlock
  for v_item in select x from jsonb_array_elements(p -> 'items') x order by x ->> 'unit_id' loop
    select * into v_u from public.inv_units where id = (v_item ->> 'unit_id')::uuid for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_u.status not in ('available', 'reserved') then raise exception 'UNIT_UNAVAILABLE'; end if;
    v_price := public._money(v_item, 'price');
    insert into public.inv_sale_items (sale_id, unit_id, price, cost) values (v_id, v_u.id, v_price, v_u.cost);
    update public.inv_units set status = 'sold', status_changed_at = now(), updated_at = now() where id = v_u.id;
    perform public._unit_move(v_u.id, 'sale', v_u.status, 'sold', v_price, v_on, v_id);
    v_gross := v_gross + v_price;
    v_cost := v_cost + v_u.cost;
    v_n := v_n + 1;
  end loop;

  perform public._cash(v_on, 'in', v_gross, 'sale', 'Venda', v_id);
  for v_exp in select * from jsonb_array_elements(coalesce(p -> 'expenses', '[]'::jsonb)) loop
    perform public.fin_record_expense(v_exp || jsonb_build_object('occurred_on', v_on, 'sale_id', v_id));
  end loop;

  perform public._audit('sale.created', 'sale', v_id::text, jsonb_build_object(
    'units', v_n, 'gross', v_gross, 'cost', v_cost, 'occurred_on', v_on,
    'expenses', (select coalesce(sum(amount), 0) from public.fin_expenses where sale_id = v_id)));
  return v_id;
end $$;

create or replace function public.inv_cancel_sale(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_admin uuid := public.require_team(); v_s public.inv_sales; v_i record; v_gross numeric := 0;
begin
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'REASON_REQUIRED'; end if;
  select * into v_s from public.inv_sales where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_s.status <> 'confirmed' then raise exception 'ALREADY_CANCELLED'; end if;
  for v_i in select i.*, u.status as unit_status from public.inv_sale_items i join public.inv_units u on u.id = i.unit_id
             where i.sale_id = p_id and i.active order by i.unit_id for update of u loop
    update public.inv_sale_items set active = false where sale_id = p_id and unit_id = v_i.unit_id;
    update public.inv_units set status = 'available', status_changed_at = now(), updated_at = now() where id = v_i.unit_id;
    perform public._unit_move(v_i.unit_id, 'sale_cancel', 'sold', 'available', v_i.price, v_s.occurred_on, p_id, null, null, btrim(p_reason));
    v_gross := v_gross + v_i.price;
  end loop;
  update public.inv_sales set status = 'cancelled', cancelled_by = v_admin, cancelled_at = now(), cancel_reason = btrim(p_reason) where id = p_id;
  perform public._cash(v_s.occurred_on, 'out', v_gross, 'reversal', 'Estorno de venda cancelada', p_id);
  perform public.fin_cancel_expense(e.id, 'Venda cancelada', true) from public.fin_expenses e where e.sale_id = p_id and e.status = 'active';
  perform public._audit('sale.cancelled', 'sale', p_id::text, jsonb_build_object('reason', btrim(p_reason), 'gross', v_gross,
    'before', jsonb_build_object('status', 'confirmed'), 'after', jsonb_build_object('status', 'cancelled')));
end $$;

-- ---------------------------------------------------------------------
-- Trades
-- p = { client_key, occurred_on, description, given_unit_ids: [uuid],
--       cash_paid, cash_received,
--       received: [{ card_id | card:{...}, condition, assigned_value, notes? }] }
-- ---------------------------------------------------------------------
create or replace function public._trade_calc(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_given numeric; v_paid numeric := public._money(p, 'cash_paid'); v_recv numeric := public._money(p, 'cash_received');
  v_weights numeric[]; v_basis numeric; v_gain numeric; v_n int; v_found int; v_value numeric;
begin
  if jsonb_typeof(p -> 'given_unit_ids') <> 'array' or jsonb_array_length(p -> 'given_unit_ids') = 0 then raise exception 'NO_GIVEN'; end if;
  if jsonb_typeof(p -> 'received') <> 'array' or jsonb_array_length(p -> 'received') = 0 then raise exception 'NO_RECEIVED'; end if;
  select count(*), coalesce(sum(u.cost), 0) into v_found, v_given from public.inv_units u
   where u.id in (select (x #>> '{}')::uuid from jsonb_array_elements(p -> 'given_unit_ids') x)
     and u.status in ('available', 'reserved');
  v_n := (select count(distinct x #>> '{}') from jsonb_array_elements(p -> 'given_unit_ids') x);
  if v_n <> jsonb_array_length(p -> 'given_unit_ids') then raise exception 'DUPLICATE_UNIT'; end if;
  if v_found <> v_n then raise exception 'UNIT_UNAVAILABLE'; end if;
  select array_agg(public._money(x, 'assigned_value') order by ord), coalesce(sum(public._money(x, 'assigned_value')), 0)
    into v_weights, v_value
    from jsonb_array_elements(p -> 'received') with ordinality as t(x, ord);
  v_basis := greatest(0, v_given + v_paid - v_recv);
  v_gain := greatest(0, v_recv - v_given - v_paid);
  return jsonb_build_object('given_cost', v_given, 'cash_paid', v_paid, 'cash_received', v_recv, 'received_value', v_value,
    'cost_basis', v_basis, 'realized_gain', v_gain, 'allocation', to_jsonb(public._split(v_basis, v_weights)),
    'estimated_difference', v_value - v_basis);
end $$;

create or replace function public.inv_trade_preview(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_team();
  return public._trade_calc(p);
end $$;

create or replace function public.inv_register_trade(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := public.require_team();
  v_on date := public._date(p, 'occurred_on');
  v_id uuid; v_calc jsonb; v_u public.inv_units; v_x jsonb; v_i int := 0; v_card uuid; v_cost numeric; v_uid uuid;
begin
  if p ? 'client_key' then
    select id into v_id from public.inv_trades where client_key = p ->> 'client_key';
    if v_id is not null then return v_id; end if;
  end if;
  -- lock the units being handed over before computing their book cost
  perform 1 from public.inv_units where id in (select (x #>> '{}')::uuid from jsonb_array_elements(p -> 'given_unit_ids') x)
    order by id for update;
  v_calc := public._trade_calc(p);

  insert into public.inv_trades (occurred_on, description, given_cost, received_value, cash_paid, cash_received, cost_basis,
                                 realized_gain, client_key, created_by)
  values (v_on, coalesce(p ->> 'description', ''), (v_calc ->> 'given_cost')::numeric, (v_calc ->> 'received_value')::numeric,
          (v_calc ->> 'cash_paid')::numeric, (v_calc ->> 'cash_received')::numeric, (v_calc ->> 'cost_basis')::numeric,
          (v_calc ->> 'realized_gain')::numeric, p ->> 'client_key', v_admin)
  returning id into v_id;

  for v_u in select * from public.inv_units where id in (select (x #>> '{}')::uuid from jsonb_array_elements(p -> 'given_unit_ids') x) order by id loop
    insert into public.inv_trade_given (trade_id, unit_id, book_cost) values (v_id, v_u.id, v_u.cost);
    update public.inv_units set status = 'traded', status_changed_at = now(), updated_at = now() where id = v_u.id;
    perform public._unit_move(v_u.id, 'trade_out', v_u.status, 'traded', v_u.cost, v_on, null, null, v_id);
  end loop;

  for v_x in select x from jsonb_array_elements(p -> 'received') x loop
    v_i := v_i + 1;
    v_card := public._resolve_card(v_x);
    v_cost := (v_calc -> 'allocation' ->> (v_i - 1))::numeric;
    insert into public.inv_units (card_id, condition, cost, acquired_on, trade_id, assigned_value, notes, created_by)
    values (v_card, coalesce(nullif(v_x ->> 'condition', ''), 'NM')::public.card_condition, v_cost, v_on, v_id,
            public._money(v_x, 'assigned_value'), coalesce(v_x ->> 'notes', ''), v_admin)
    returning id into v_uid;
    perform public._unit_move(v_uid, 'trade_in', null, 'available', v_cost, v_on, null, null, v_id);
  end loop;

  perform public._cash(v_on, 'out', (v_calc ->> 'cash_paid')::numeric, 'trade', 'Diferença paga em troca', null, null, v_id);
  perform public._cash(v_on, 'in', (v_calc ->> 'cash_received')::numeric, 'trade', 'Diferença recebida em troca', null, null, v_id);
  perform public._audit('trade.created', 'trade', v_id::text, v_calc || jsonb_build_object('occurred_on', v_on,
    'given', jsonb_array_length(p -> 'given_unit_ids'), 'received', jsonb_array_length(p -> 'received')));
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Expenses
-- ---------------------------------------------------------------------
create or replace function public.fin_record_expense(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_admin uuid := public.require_team(); v_id uuid; v_amount numeric := public._money(p, 'amount'); v_on date := public._date(p, 'occurred_on');
begin
  if p ? 'client_key' then
    select id into v_id from public.fin_expenses where client_key = p ->> 'client_key';
    if v_id is not null then return v_id; end if;
  end if;
  if v_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  if coalesce(p ->> 'category', '') not in ('frete', 'embalagem', 'taxa_venda', 'material', 'operacional', 'outra') then
    raise exception 'INVALID_CATEGORY';
  end if;
  insert into public.fin_expenses (occurred_on, category, amount, description, sale_id, acquisition_id, trade_id, client_key, created_by)
  values (v_on, p ->> 'category', v_amount, btrim(coalesce(p ->> 'description', '')),
          nullif(p ->> 'sale_id', '')::uuid, nullif(p ->> 'acquisition_id', '')::uuid, nullif(p ->> 'trade_id', '')::uuid,
          p ->> 'client_key', v_admin)
  returning id into v_id;
  perform public._cash(v_on, 'out', v_amount, 'expense', 'Despesa', null, null, null, v_id);
  perform public._audit('expense.created', 'expense', v_id::text, jsonb_build_object('category', p ->> 'category', 'amount', v_amount,
    'occurred_on', v_on, 'sale_id', p ->> 'sale_id', 'acquisition_id', p ->> 'acquisition_id'));
  return v_id;
end $$;

create or replace function public.fin_cancel_expense(p_id uuid, p_reason text, p_cascade boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare v_admin uuid := public.require_team(); v_e public.fin_expenses;
begin
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'REASON_REQUIRED'; end if;
  select * into v_e from public.fin_expenses where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_e.status <> 'active' then raise exception 'ALREADY_CANCELLED'; end if;
  update public.fin_expenses set status = 'cancelled', cancelled_by = v_admin, cancelled_at = now(), cancel_reason = btrim(p_reason) where id = p_id;
  perform public._cash(v_e.occurred_on, 'in', v_e.amount, 'reversal', 'Estorno de despesa cancelada', null, null, null, p_id);
  perform public._audit('expense.cancelled', 'expense', p_id::text, jsonb_build_object('reason', btrim(p_reason), 'amount', v_e.amount,
    'automatic', p_cascade, 'before', jsonb_build_object('status', 'active'), 'after', jsonb_build_object('status', 'cancelled')));
end $$;

-- ---------------------------------------------------------------------
-- Read API
-- ---------------------------------------------------------------------
create or replace function public._name(p_uid uuid)
returns text language sql stable security definer set search_path = public as $$
  select full_name from public.profiles where id = p_uid
$$;

create or replace function public.inv_list_cards(p jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_status text := coalesce(nullif(p ->> 'status', ''), 'in_stock');
  v_q text := '%' || lower(btrim(coalesce(p ->> 'search', ''))) || '%';
  v_limit int := least(greatest(coalesce((p ->> 'limit')::int, 24), 1), 200);
  v_offset int := greatest(coalesce((p ->> 'offset')::int, 0), 0);
  v_sort text := coalesce(p ->> 'sort', 'recent');
  r jsonb;
begin
  perform public.require_team();
  with u as (
    select * from public.inv_units u
    where u.status <> 'void'
      and (v_status = 'all' or (v_status = 'in_stock' and u.status in ('available', 'reserved')) or u.status = v_status)
      and (coalesce(p ->> 'condition', '') = '' or u.condition::text = p ->> 'condition')
      and (coalesce(p ->> 'cost_min', '') = '' or u.cost >= (p ->> 'cost_min')::numeric)
      and (coalesce(p ->> 'cost_max', '') = '' or u.cost <= (p ->> 'cost_max')::numeric)
      and (coalesce(p ->> 'acquired_from', '') = '' or u.acquired_on >= (p ->> 'acquired_from')::date)
      and (coalesce(p ->> 'acquired_to', '') = '' or u.acquired_on <= (p ->> 'acquired_to')::date)
  ), agg as (
    select card_id, count(*) as qty,
      count(*) filter (where status = 'available') as available,
      count(*) filter (where status = 'reserved') as reserved,
      sum(cost) as cost_total, min(cost) as cost_min, max(cost) as cost_max,
      array_agg(distinct condition::text) as conditions, max(acquired_on) as last_acquired_on, max(created_at) as last_created
    from u group by card_id
  ), c as (
    select c.*, a.qty, a.available, a.reserved, a.cost_total, a.cost_min, a.cost_max, a.conditions, a.last_acquired_on, a.last_created
    from public.inv_cards c join agg a on a.card_id = c.id
    where (coalesce(p ->> 'language', '') = '' or c.language = p ->> 'language')
      and (v_q = '%%' or lower(c.name) like v_q or lower(c.pokemon) like v_q or lower(c.collection) like v_q or lower(c.card_number) like v_q)
      and (coalesce(p ->> 'pokemon', '') = '' or lower(c.pokemon) = lower(p ->> 'pokemon'))
      and (coalesce(p ->> 'collection', '') = '' or lower(c.collection) = lower(p ->> 'collection'))
  )
  select jsonb_build_object(
    'total', (select count(*) from c),
    'units', (select coalesce(sum(qty), 0) from c),
    'cost_total', (select coalesce(sum(cost_total), 0) from c),
    'items', coalesce((
      select jsonb_agg(to_jsonb(x) - 'created_by' - 'updated_by' - 'created_at' - 'updated_at' - 'last_created')
      from (
        select * from c order by
          case when v_sort = 'name' then lower(c.name) end asc,
          case when v_sort = 'cost_desc' then c.cost_total end desc,
          case when v_sort = 'cost_asc' then c.cost_total end asc,
          case when v_sort = 'qty_desc' then c.qty end desc,
          c.last_created desc, c.name
        limit v_limit offset v_offset
      ) x
    ), '[]'::jsonb)
  ) into r;
  return r;
end $$;

create or replace function public._unit_json(u public.inv_units)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', u.id, 'ref', u.ref, 'card_id', u.card_id, 'condition', u.condition, 'cost', u.cost,
    'status', u.status, 'acquired_on', u.acquired_on, 'acquisition_id', u.acquisition_id, 'trade_id', u.trade_id,
    'assigned_value', u.assigned_value, 'front_path', u.front_path, 'back_path', u.back_path, 'notes', u.notes,
    'status_changed_at', u.status_changed_at, 'created_at', u.created_at, 'created_by_name', public._name(u.created_by),
    'source', case when u.trade_id is not null then 'trade' else (select kind from public.inv_acquisitions where id = u.acquisition_id) end,
    'source_ref', coalesce((select ref from public.inv_acquisitions where id = u.acquisition_id), (select ref from public.inv_trades where id = u.trade_id)),
    'sale', (select jsonb_build_object('id', s.id, 'ref', s.ref, 'price', i.price, 'occurred_on', s.occurred_on)
             from public.inv_sale_items i join public.inv_sales s on s.id = i.sale_id where i.unit_id = u.id and i.active),
    'traded_in', (select jsonb_build_object('id', t.id, 'ref', t.ref, 'occurred_on', t.occurred_on)
             from public.inv_trade_given g join public.inv_trades t on t.id = g.trade_id where g.unit_id = u.id))
$$;

create or replace function public.inv_get_card(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c public.inv_cards; r jsonb;
begin
  perform public.require_team();
  select * into c from public.inv_cards where id = p_id;
  if not found then return null; end if;
  select public._card_row_json(c) || jsonb_build_object(
    'created_at', c.created_at, 'created_by_name', public._name(c.created_by),
    'updated_at', c.updated_at, 'updated_by_name', public._name(c.updated_by),
    'units', coalesce((select jsonb_agg(public._unit_json(u) order by
        case u.status when 'available' then 0 when 'reserved' then 1 else 2 end, u.ref) from public.inv_units u where u.card_id = c.id and u.status <> 'void'), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(h order by h->>'at' desc) from (
        select jsonb_build_object('at', m.created_at, 'occurred_on', m.occurred_on, 'kind', m.kind, 'unit_ref', u.ref,
          'from', m.from_status, 'to', m.to_status, 'amount', m.amount, 'note', m.note, 'actor', public._name(m.created_by),
          'sale_ref', (select ref from public.inv_sales where id = m.sale_id), 'sale_id', m.sale_id,
          'trade_ref', (select ref from public.inv_trades where id = m.trade_id), 'trade_id', m.trade_id,
          'acquisition_ref', (select ref from public.inv_acquisitions where id = m.acquisition_id)) as h
        from public.inv_movements m join public.inv_units u on u.id = m.unit_id where u.card_id = c.id
        union all
        select jsonb_build_object('at', a.created_at, 'kind', a.action, 'actor', public._name(a.actor_id), 'data', a.data)
        from public.audit_log a where a.entity = 'card' and a.entity_id = c.id::text
      ) z), '[]'::jsonb)
  ) into r;
  return r;
end $$;

-- Units that can leave the stock (sale / trade pickers).
create or replace function public.inv_unit_picker(p_search text default '', p_card uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_q text := '%' || lower(btrim(coalesce(p_search, ''))) || '%';
begin
  perform public.require_team();
  return coalesce((
    select jsonb_agg(public._unit_json(u) || jsonb_build_object('card', public._card_row_json(c)) order by lower(c.name), u.cost, u.ref)
    from public.inv_units u join public.inv_cards c on c.id = u.card_id
    where u.status in ('available', 'reserved')
      and (p_card is null or u.card_id = p_card)
      and (v_q = '%%' or lower(c.name) like v_q or lower(c.pokemon) like v_q or lower(c.collection) like v_q or u.ref::text = btrim(p_search))
  ), '[]'::jsonb);
end $$;

-- Distinct values for filters/autocomplete.
create or replace function public.inv_facets()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_team();
  return jsonb_build_object(
    'pokemon', coalesce((select jsonb_agg(distinct pokemon order by pokemon) from public.inv_cards where pokemon <> ''), '[]'::jsonb),
    'collections', coalesce((select jsonb_agg(distinct collection order by collection) from public.inv_cards where collection <> ''), '[]'::jsonb),
    'cards', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'collection', collection, 'card_number', card_number,
                         'language', language, 'pokemon', pokemon, 'front_path', front_path) order by lower(name)) from public.inv_cards), '[]'::jsonb));
end $$;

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
    'thumb', (select c.front_path from i join public.inv_units u on u.id = i.unit_id join public.inv_cards c on c.id = u.card_id where c.front_path is not null limit 1))
  || case when p_full then jsonb_build_object(
    'items', (select coalesce(jsonb_agg(jsonb_build_object('unit_id', u.id, 'unit_ref', u.ref, 'card_id', c.id, 'name', c.name,
                 'collection', c.collection, 'language', c.language, 'condition', u.condition, 'price', i.price, 'cost', i.cost,
                 'front_path', coalesce(u.front_path, c.front_path)) order by c.name, u.ref), '[]'::jsonb)
              from i join public.inv_units u on u.id = i.unit_id join public.inv_cards c on c.id = u.card_id),
    'expense_items', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'ref', x.ref, 'category', x.category, 'amount', x.amount,
                 'description', x.description, 'status', x.status) order by x.ref), '[]'::jsonb) from public.fin_expenses x where x.sale_id = s.id))
  else '{}'::jsonb end
$$;

create or replace function public.inv_list_sales(p jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_q text := '%' || lower(btrim(coalesce(p ->> 'search', ''))) || '%';
begin
  perform public.require_team();
  return coalesce((
    select jsonb_agg(public._sale_json(s) order by s.occurred_on desc, s.ref desc)
    from public.inv_sales s
    where (coalesce(p ->> 'from', '') = '' or s.occurred_on >= (p ->> 'from')::date)
      and (coalesce(p ->> 'to', '') = '' or s.occurred_on <= (p ->> 'to')::date)
      and (coalesce(p ->> 'status', '') = '' or s.status = p ->> 'status')
      and (v_q = '%%' or lower(s.description) like v_q or exists (
        select 1 from public.inv_sale_items i join public.inv_units u on u.id = i.unit_id join public.inv_cards c on c.id = u.card_id
        where i.sale_id = s.id and (lower(c.name) like v_q or lower(c.pokemon) like v_q)))
  ), '[]'::jsonb);
end $$;

create or replace function public.inv_get_sale(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_team();
  return (select public._sale_json(s, true) from public.inv_sales s where s.id = p_id);
end $$;

create or replace function public.inv_list_acquisitions(p jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_team();
  return coalesce((select jsonb_agg(x order by x ->> 'occurred_on' desc, x ->> 'created_at' desc) from (
    select jsonb_build_object('type', a.kind, 'id', a.id, 'ref', a.ref, 'occurred_on', a.occurred_on, 'description', a.description,
      'status', a.status, 'created_at', a.created_at, 'created_by_name', public._name(a.created_by),
      'total_paid', a.total_paid, 'cash_in', 0, 'cash_out', a.total_paid,
      'units_in', (select count(*) from public.inv_units where acquisition_id = a.id),
      'units_out', 0,
      'cost_in', (select coalesce(sum(cost), 0) from public.inv_units where acquisition_id = a.id),
      'expenses', (select coalesce(sum(amount), 0) from public.fin_expenses where acquisition_id = a.id and status = 'active'),
      'cards', (select coalesce(jsonb_agg(distinct c.name), '[]'::jsonb) from public.inv_units u join public.inv_cards c on c.id = u.card_id where u.acquisition_id = a.id)) as x
    from public.inv_acquisitions a
    where (coalesce(p ->> 'from', '') = '' or a.occurred_on >= (p ->> 'from')::date)
      and (coalesce(p ->> 'to', '') = '' or a.occurred_on <= (p ->> 'to')::date)
      and (coalesce(p ->> 'type', '') in ('', a.kind))
    union all
    select jsonb_build_object('type', 'trade', 'id', t.id, 'ref', t.ref, 'occurred_on', t.occurred_on, 'description', t.description,
      'status', t.status, 'created_at', t.created_at, 'created_by_name', public._name(t.created_by),
      'total_paid', t.cash_paid, 'cash_in', t.cash_received, 'cash_out', t.cash_paid,
      'units_in', (select count(*) from public.inv_units where trade_id = t.id),
      'units_out', (select count(*) from public.inv_trade_given where trade_id = t.id),
      'cost_in', t.cost_basis, 'given_cost', t.given_cost, 'received_value', t.received_value, 'realized_gain', t.realized_gain,
      'expenses', (select coalesce(sum(amount), 0) from public.fin_expenses where trade_id = t.id and status = 'active'),
      'cards', (select coalesce(jsonb_agg(distinct c.name), '[]'::jsonb) from public.inv_units u join public.inv_cards c on c.id = u.card_id where u.trade_id = t.id))
    from public.inv_trades t
    where (coalesce(p ->> 'from', '') = '' or t.occurred_on >= (p ->> 'from')::date)
      and (coalesce(p ->> 'to', '') = '' or t.occurred_on <= (p ->> 'to')::date)
      and (coalesce(p ->> 'type', '') in ('', 'trade'))
  ) z), '[]'::jsonb);
end $$;

create or replace function public.inv_get_acquisition(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare a public.inv_acquisitions; t public.inv_trades;
begin
  perform public.require_team();
  select * into a from public.inv_acquisitions where id = p_id;
  if found then
    return jsonb_build_object('type', a.kind, 'id', a.id, 'ref', a.ref, 'occurred_on', a.occurred_on, 'description', a.description,
      'status', a.status, 'total_paid', a.total_paid, 'created_at', a.created_at, 'created_by_name', public._name(a.created_by),
      'cancel_reason', a.cancel_reason, 'cancelled_by_name', public._name(a.cancelled_by),
      'received', (select coalesce(jsonb_agg(public._unit_json(u) || jsonb_build_object('card', public._card_row_json(c)) order by u.ref), '[]'::jsonb)
                   from public.inv_units u join public.inv_cards c on c.id = u.card_id where u.acquisition_id = a.id),
      'given', '[]'::jsonb,
      'expense_items', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'ref', x.ref, 'category', x.category, 'amount', x.amount,
                 'description', x.description, 'status', x.status)), '[]'::jsonb) from public.fin_expenses x where x.acquisition_id = a.id));
  end if;
  select * into t from public.inv_trades where id = p_id;
  if not found then return null; end if;
  return jsonb_build_object('type', 'trade', 'id', t.id, 'ref', t.ref, 'occurred_on', t.occurred_on, 'description', t.description,
    'status', t.status, 'given_cost', t.given_cost, 'received_value', t.received_value, 'cash_paid', t.cash_paid,
    'cash_received', t.cash_received, 'cost_basis', t.cost_basis, 'realized_gain', t.realized_gain,
    'created_at', t.created_at, 'created_by_name', public._name(t.created_by),
    'received', (select coalesce(jsonb_agg(public._unit_json(u) || jsonb_build_object('card', public._card_row_json(c)) order by u.ref), '[]'::jsonb)
                 from public.inv_units u join public.inv_cards c on c.id = u.card_id where u.trade_id = t.id),
    'given', (select coalesce(jsonb_agg(public._unit_json(u) || jsonb_build_object('card', public._card_row_json(c), 'book_cost', g.book_cost) order by u.ref), '[]'::jsonb)
              from public.inv_trade_given g join public.inv_units u on u.id = g.unit_id join public.inv_cards c on c.id = u.card_id where g.trade_id = t.id),
    'expense_items', '[]'::jsonb);
end $$;

create or replace function public.fin_list_expenses(p jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_team();
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'ref', e.ref, 'occurred_on', e.occurred_on, 'category', e.category,
        'amount', e.amount, 'description', e.description, 'status', e.status, 'created_at', e.created_at,
        'created_by_name', public._name(e.created_by), 'cancel_reason', e.cancel_reason,
        'sale_id', e.sale_id, 'sale_ref', (select ref from public.inv_sales where id = e.sale_id),
        'acquisition_id', e.acquisition_id, 'acquisition_ref', (select ref from public.inv_acquisitions where id = e.acquisition_id),
        'trade_id', e.trade_id) order by e.occurred_on desc, e.ref desc)
      from public.fin_expenses e
      where (coalesce(p ->> 'from', '') = '' or e.occurred_on >= (p ->> 'from')::date)
        and (coalesce(p ->> 'to', '') = '' or e.occurred_on <= (p ->> 'to')::date)
        and (coalesce(p ->> 'category', '') in ('', e.category))
        and (coalesce(p ->> 'status', '') in ('', e.status))), '[]'::jsonb),
    'by_category', coalesce((select jsonb_object_agg(category, total) from (
        select category, sum(amount) as total from public.fin_expenses e where status = 'active'
          and (coalesce(p ->> 'from', '') = '' or e.occurred_on >= (p ->> 'from')::date)
          and (coalesce(p ->> 'to', '') = '' or e.occurred_on <= (p ->> 'to')::date)
        group by category) z), '{}'::jsonb));
end $$;

-- ---------------------------------------------------------------------
-- Dashboard
-- ---------------------------------------------------------------------
create or replace function public._fin_summary(p_from date, p_to date)
returns jsonb language sql stable security definer set search_path = public as $$
  with s as (
    select coalesce(sum(i.price), 0) as revenue, coalesce(sum(i.cost), 0) as cogs, count(*) as units_sold, count(distinct sa.id) as sales
    from public.inv_sales sa join public.inv_sale_items i on i.sale_id = sa.id and i.active
    where sa.status = 'confirmed' and sa.occurred_on between p_from and p_to
  ), e as (
    select coalesce(sum(amount) filter (where sale_id is not null), 0) as sale_exp,
           coalesce(sum(amount) filter (where sale_id is null), 0) as other_exp
    from public.fin_expenses where status = 'active' and occurred_on between p_from and p_to
  ), w as (
    select coalesce(sum(amount) filter (where kind = 'write_off'), 0) - coalesce(sum(amount) filter (where kind = 'write_off_undo'), 0) as writeoffs
    from public.inv_movements where kind in ('write_off', 'write_off_undo') and occurred_on between p_from and p_to
  ), t as (
    select coalesce(sum(realized_gain), 0) as trade_gain, count(*) as trades from public.inv_trades where occurred_on between p_from and p_to
  ), a as (
    select coalesce(sum(total_paid), 0) as purchases, count(*) as purchase_count from public.inv_acquisitions
    where kind = 'purchase' and status = 'confirmed' and occurred_on between p_from and p_to
  ), c as (
    select coalesce(sum(amount) filter (where direction = 'in'), 0) as cash_in, coalesce(sum(amount) filter (where direction = 'out'), 0) as cash_out
    from public.fin_movements where occurred_on between p_from and p_to
  )
  select jsonb_build_object(
    'revenue', s.revenue, 'sale_expenses', e.sale_exp, 'net_revenue', s.revenue - e.sale_exp, 'cogs', s.cogs,
    'other_expenses', e.other_exp, 'expenses', e.sale_exp + e.other_exp, 'writeoffs', w.writeoffs, 'trade_gain', t.trade_gain,
    'profit', s.revenue - e.sale_exp - s.cogs - e.other_exp - w.writeoffs + t.trade_gain,
    'units_sold', s.units_sold, 'sales', s.sales, 'trades', t.trades, 'purchases', a.purchases, 'purchase_count', a.purchase_count,
    'cash_in', c.cash_in, 'cash_out', c.cash_out, 'cash_net', c.cash_in - c.cash_out)
  from s, e, w, t, a, c
$$;

create or replace function public.fin_dashboard(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_len int; v_prev_from date; v_prev_to date; v_chart_from date; v_monthly boolean; r jsonb;
begin
  perform public.require_team();
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 3660 then raise exception 'INVALID_DATE'; end if;
  v_len := p_to - p_from + 1;
  v_prev_to := p_from - 1;
  v_prev_from := p_from - v_len;
  -- short ranges still show two weeks of context in the chart
  v_chart_from := least(p_from, p_to - 13);
  v_monthly := p_to - v_chart_from > 92;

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
  ), wo as (
    select occurred_on as day, sum(case when kind = 'write_off' then amount else -amount end) as writeoffs
    from public.inv_movements where kind in ('write_off', 'write_off_undo') and occurred_on between v_chart_from and p_to group by 1
  ), tg as (
    select occurred_on as day, sum(realized_gain) as gain from public.inv_trades where occurred_on between v_chart_from and p_to group by 1
  ), cash as (
    select occurred_on as day, sum(case when direction = 'in' then amount else -amount end) as net
    from public.fin_movements where occurred_on between v_chart_from and p_to group by 1
  ), series as (
    select b.bucket,
      coalesce(sum(rev.revenue), 0) as revenue,
      coalesce(sum(rev.cogs), 0) + coalesce(sum(ex.expenses), 0) + coalesce(sum(wo.writeoffs), 0) as costs,
      coalesce(sum(rev.revenue), 0) - coalesce(sum(rev.cogs), 0) - coalesce(sum(ex.expenses), 0) - coalesce(sum(wo.writeoffs), 0) + coalesce(sum(tg.gain), 0) as profit,
      coalesce(sum(cash.net), 0) as cash_net,
      bool_or(b.day between p_from and p_to) as in_range
    from b left join rev on rev.day = b.day left join ex on ex.day = b.day left join wo on wo.day = b.day
           left join tg on tg.day = b.day left join cash on cash.day = b.day
    group by b.bucket
  ), stock as (
    select c.collection, u.status, u.cost, u.condition, u.acquired_on, u.status_changed_at
    from public.inv_units u join public.inv_cards c on c.id = u.card_id where u.status <> 'void'
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to, 'prev_from', v_prev_from, 'prev_to', v_prev_to, 'bucket', case when v_monthly then 'month' else 'day' end,
    'current', public._fin_summary(p_from, p_to),
    'previous', public._fin_summary(v_prev_from, v_prev_to),
    'stock', (select jsonb_build_object(
        'available', count(*) filter (where status = 'available'),
        'reserved', count(*) filter (where status = 'reserved'),
        'sold', count(*) filter (where status = 'sold'),
        'traded', count(*) filter (where status = 'traded'),
        'written_off', count(*) filter (where status = 'written_off'),
        'investment', coalesce(sum(cost) filter (where status in ('available', 'reserved')), 0),
        'cards', (select count(distinct u.card_id) from public.inv_units u where u.status in ('available', 'reserved')))
      from stock),
    'series', coalesce((select jsonb_agg(jsonb_build_object('date', bucket, 'revenue', revenue, 'costs', costs, 'profit', profit,
        'cash_net', cash_net, 'in_range', in_range) order by bucket) from series), '[]'::jsonb),
    'by_collection', coalesce((select jsonb_agg(jsonb_build_object('label', label, 'units', units, 'cost', cost) order by ord, cost desc) from (
        select case when rn <= 5 then label else 'Outras coleções' end as label, sum(units) as units, sum(cost) as cost, min(case when rn <= 5 then 0 else 1 end) as ord
        from (select coalesce(nullif(collection, ''), 'Sem coleção') as label, count(*) as units, sum(cost) as cost,
                     row_number() over (order by sum(cost) desc) as rn
              from stock where status in ('available', 'reserved') group by 1) z
        group by 1) y), '[]'::jsonb),
    'by_condition', coalesce((select jsonb_object_agg(condition, n) from (
        select condition::text, count(*) as n from stock where status in ('available', 'reserved') group by 1) z), '{}'::jsonb),
    'recent_sales', coalesce((select jsonb_agg(public._sale_json(s) order by s.occurred_on desc, s.ref desc) from (
        select * from public.inv_sales where status = 'confirmed' order by occurred_on desc, ref desc limit 6) s), '[]'::jsonb),
    'activity', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'action', a.action, 'entity', a.entity, 'entity_id', a.entity_id,
        'data', a.data, 'actor', public._name(a.actor_id), 'created_at', a.created_at) order by a.id desc) from (
        select * from public.audit_log where entity in ('card', 'unit', 'acquisition', 'trade', 'sale', 'expense', 'team', 'import')
        order by id desc limit 8) a), '[]'::jsonb),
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

-- ---------------------------------------------------------------------
-- History (audit)
-- ---------------------------------------------------------------------
create or replace function public.audit_list(p jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_limit int := least(greatest(coalesce((p ->> 'limit')::int, 50), 1), 200);
  v_offset int := greatest(coalesce((p ->> 'offset')::int, 0), 0);
begin
  perform public.require_team();
  return (
    with a as (
      select * from public.audit_log a
      where a.entity in ('card', 'unit', 'acquisition', 'trade', 'sale', 'expense', 'team', 'import')
        and (coalesce(p ->> 'entity', '') in ('', a.entity))
        and (coalesce(p ->> 'actor', '') = '' or a.actor_id = (p ->> 'actor')::uuid)
        and (coalesce(p ->> 'from', '') = '' or (a.created_at at time zone 'America/Sao_Paulo')::date >= (p ->> 'from')::date)
        and (coalesce(p ->> 'to', '') = '' or (a.created_at at time zone 'America/Sao_Paulo')::date <= (p ->> 'to')::date)
    )
    select jsonb_build_object('total', (select count(*) from a),
      'items', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'action', x.action, 'entity', x.entity, 'entity_id', x.entity_id,
          'data', x.data, 'actor', public._name(x.actor_id), 'actor_id', x.actor_id, 'created_at', x.created_at,
          'label', case x.entity
            when 'card' then (select name from public.inv_cards where id::text = x.entity_id)
            when 'unit' then (select c.name || ' · #' || u.ref from public.inv_units u join public.inv_cards c on c.id = u.card_id where u.id::text = x.entity_id)
            when 'sale' then (select 'Venda V-' || lpad(ref::text, 4, '0') from public.inv_sales where id::text = x.entity_id)
            when 'acquisition' then (select case kind when 'purchase' then 'Compra C-' else 'Entrada E-' end || lpad(ref::text, 4, '0') from public.inv_acquisitions where id::text = x.entity_id)
            when 'trade' then (select 'Troca T-' || lpad(ref::text, 4, '0') from public.inv_trades where id::text = x.entity_id)
            when 'expense' then (select 'Despesa D-' || lpad(ref::text, 4, '0') from public.fin_expenses where id::text = x.entity_id)
            when 'team' then (select full_name from public.profiles where id::text = x.entity_id)
          end) order by x.id desc)
        from (select * from a order by id desc limit v_limit offset v_offset) x), '[]'::jsonb))
  );
end $$;

-- ---------------------------------------------------------------------
-- Reports: flat rows ready for tables and CSV export.
-- kind: stock | sales | acquisitions | expenses | result | movements | cash
-- ---------------------------------------------------------------------
create or replace function public.report_rows(p_kind text, p_from date default null, p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_from date := coalesce(p_from, date '2000-01-01'); v_to date := coalesce(p_to, public._today());
begin
  perform public.require_team();
  if p_kind = 'stock' then
    return coalesce((select jsonb_agg(jsonb_build_object('ref', u.ref, 'name', c.name, 'pokemon', c.pokemon, 'collection', c.collection,
        'card_number', c.card_number, 'language', c.language, 'condition', u.condition, 'status', u.status, 'cost', u.cost,
        'acquired_on', u.acquired_on, 'source', case when u.trade_id is not null then 'trade' else (select kind from public.inv_acquisitions where id = u.acquisition_id) end)
        order by lower(c.name), u.ref)
      from public.inv_units u join public.inv_cards c on c.id = u.card_id where u.status in ('available', 'reserved')), '[]'::jsonb);
  elsif p_kind = 'sales' then
    return coalesce((select jsonb_agg(jsonb_build_object('sale_ref', z.sale_ref, 'occurred_on', z.occurred_on, 'unit_ref', z.unit_ref, 'name', z.name,
        'collection', z.collection, 'condition', z.condition, 'price', z.price, 'cost', z.cost,
        'expenses', round(z.sale_exp * case when z.sale_gross > 0 then z.price / z.sale_gross else 1.0 / z.sale_n end, 2),
        'actor', z.actor) order by z.occurred_on, z.sale_ref, z.unit_ref)
      from (
        select s.ref as sale_ref, s.occurred_on, u.ref as unit_ref, c.name, c.collection, u.condition, i.price, i.cost,
          public._name(s.created_by) as actor,
          coalesce((select sum(amount) from public.fin_expenses e where e.sale_id = s.id and e.status = 'active'), 0) as sale_exp,
          sum(i.price) over (partition by s.id) as sale_gross, count(*) over (partition by s.id) as sale_n
        from public.inv_sales s join public.inv_sale_items i on i.sale_id = s.id and i.active
        join public.inv_units u on u.id = i.unit_id join public.inv_cards c on c.id = u.card_id
        where s.status = 'confirmed' and s.occurred_on between v_from and v_to
      ) z), '[]'::jsonb);
  elsif p_kind = 'acquisitions' then
    return public.inv_list_acquisitions(jsonb_build_object('from', v_from, 'to', v_to));
  elsif p_kind = 'expenses' then
    return coalesce((select jsonb_agg(jsonb_build_object('ref', e.ref, 'occurred_on', e.occurred_on, 'category', e.category, 'amount', e.amount,
        'description', e.description, 'linked', case when e.sale_id is not null then 'Venda V-' || lpad((select ref from public.inv_sales where id = e.sale_id)::text, 4, '0')
                                                     when e.acquisition_id is not null then 'Compra C-' || lpad((select ref from public.inv_acquisitions where id = e.acquisition_id)::text, 4, '0')
                                                     else '' end,
        'actor', public._name(e.created_by)) order by e.occurred_on, e.ref)
      from public.fin_expenses e where e.status = 'active' and e.occurred_on between v_from and v_to), '[]'::jsonb);
  elsif p_kind = 'result' then
    return coalesce((select jsonb_agg(public._fin_summary(greatest(m, v_from), least((m + interval '1 month - 1 day')::date, v_to)) || jsonb_build_object('month', m) order by m)
      from (select date_trunc('month', d)::date as m from generate_series(date_trunc('month', greatest(v_from, (select coalesce(min(occurred_on), v_to) from public.fin_movements)))::date, v_to, interval '1 month') d) z), '[]'::jsonb);
  elsif p_kind = 'movements' then
    return coalesce((select jsonb_agg(jsonb_build_object('occurred_on', m.occurred_on, 'kind', m.kind, 'unit_ref', u.ref, 'name', c.name,
        'from', m.from_status, 'to', m.to_status, 'amount', m.amount, 'note', m.note, 'actor', public._name(m.created_by)) order by m.occurred_on, m.id)
      from public.inv_movements m join public.inv_units u on u.id = m.unit_id join public.inv_cards c on c.id = u.card_id
      where m.occurred_on between v_from and v_to), '[]'::jsonb);
  elsif p_kind = 'cash' then
    return coalesce((select jsonb_agg(jsonb_build_object('occurred_on', f.occurred_on, 'direction', f.direction, 'amount', f.amount,
        'kind', f.kind, 'description', f.description, 'actor', public._name(f.created_by)) order by f.occurred_on, f.id)
      from public.fin_movements f where f.occurred_on between v_from and v_to), '[]'::jsonb);
  end if;
  raise exception 'INVALID_REQUEST';
end $$;

-- ---------------------------------------------------------------------
-- Import (spreadsheet): rows already mapped and validated on screen;
-- validated again here, all-or-nothing.
-- p = { client_key, occurred_on, rows: [{ name, pokemon, collection, card_number, language, condition, cost, quantity }] }
-- ---------------------------------------------------------------------
create or replace function public.inv_import(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_admin uuid := public.require_team(); v_items jsonb := '[]'::jsonb; v_row jsonb; v_qty int; v_card uuid; v_id uuid; v_n int := 0;
begin
  if jsonb_typeof(p -> 'rows') <> 'array' or jsonb_array_length(p -> 'rows') = 0 then raise exception 'NO_ITEMS'; end if;
  if jsonb_array_length(p -> 'rows') > 2000 then raise exception 'TOO_MANY_UNITS'; end if;
  for v_row in select * from jsonb_array_elements(p -> 'rows') loop
    v_qty := coalesce(nullif(v_row ->> 'quantity', '')::int, 1);
    if v_qty < 1 or v_qty > 500 then raise exception 'INVALID_QUANTITY'; end if;
    -- reuse an existing card with the same identity
    select id into v_card from public.inv_cards c
     where lower(c.name) = lower(btrim(v_row ->> 'name')) and lower(c.collection) = lower(btrim(coalesce(v_row ->> 'collection', '')))
       and c.card_number = btrim(coalesce(v_row ->> 'card_number', '')) and c.language = coalesce(nullif(v_row ->> 'language', ''), 'BR')
     limit 1;
    v_items := v_items || jsonb_build_object(
      'card_id', v_card,
      'card', jsonb_build_object('name', v_row ->> 'name', 'pokemon', v_row ->> 'pokemon', 'collection', v_row ->> 'collection',
                                 'card_number', v_row ->> 'card_number', 'language', coalesce(nullif(v_row ->> 'language', ''), 'BR')),
      'units', (select jsonb_agg(jsonb_build_object('condition', coalesce(nullif(v_row ->> 'condition', ''), 'NM'), 'cost', coalesce(nullif(v_row ->> 'cost', ''), '0')))
                from generate_series(1, v_qty)));
    v_n := v_n + v_qty;
  end loop;
  v_id := public.inv_register_acquisition(jsonb_build_object('kind', 'import', 'client_key', p ->> 'client_key',
    'occurred_on', p ->> 'occurred_on', 'description', coalesce(nullif(p ->> 'description', ''), 'Importação de planilha'), 'items', v_items));
  perform public._audit('import.done', 'import', v_id::text, jsonb_build_object('rows', jsonb_array_length(p -> 'rows'), 'units', v_n));
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Team (equal permissions; controlled account creation)
-- ---------------------------------------------------------------------
create or replace function public.team_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_team();
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'email', u.email, 'created_at', p.created_at,
      'is_me', p.id = auth.uid(),
      'operations', (select count(*) from public.audit_log a where a.actor_id = p.id)) order by p.full_name)
    from public.profiles p join auth.users u on u.id = p.id where p.role in ('admin', 'super_admin')), '[]'::jsonb);
end $$;

-- The person signs up / is invited first (Supabase Auth); access is granted here.
create or replace function public.team_grant(p_email text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_admin uuid := public.require_team(); v_id uuid;
begin
  select u.id into v_id from auth.users u where lower(u.email) = lower(btrim(p_email));
  if v_id is null then raise exception 'USER_NOT_FOUND'; end if;
  if public.is_admin(v_id) then return v_id; end if;
  update public.profiles set role = 'admin' where id = v_id;
  perform public._audit('team.granted', 'team', v_id::text, jsonb_build_object('email', lower(btrim(p_email))));
  return v_id;
end $$;

create or replace function public.team_revoke(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_admin uuid := public.require_team();
begin
  if p_user = v_admin then raise exception 'CANNOT_REVOKE_SELF'; end if;
  if not public.is_admin(p_user) then return; end if;
  update public.profiles set role = 'participant' where id = p_user;
  perform public._audit('team.revoked', 'team', p_user::text, '{}'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- Grants: internal helpers stay locked (revoked by default below).
-- ---------------------------------------------------------------------
revoke execute on function public._today(), public._audit(text, text, text, jsonb), public._split(numeric, numeric[]),
  public._money(jsonb, text, numeric), public._date(jsonb, text), public.require_team(), public._unit_move(uuid, text, text, text, numeric, date, uuid, uuid, uuid, text),
  public._cash(date, text, numeric, text, text, uuid, uuid, uuid, uuid), public._card_row_json(public.inv_cards),
  public._resolve_card(jsonb), public._trade_calc(jsonb), public._name(uuid), public._unit_json(public.inv_units),
  public._sale_json(public.inv_sales, boolean), public._fin_summary(date, date)
from public, anon, authenticated;

revoke execute on function
  public.inv_update_card(uuid, jsonb), public.inv_register_acquisition(jsonb), public.inv_cancel_acquisition(uuid, text),
  public.inv_update_unit(uuid, jsonb), public.inv_set_unit_status(uuid, text, text), public.inv_register_sale(jsonb),
  public.inv_cancel_sale(uuid, text), public.inv_trade_preview(jsonb), public.inv_register_trade(jsonb),
  public.fin_record_expense(jsonb), public.fin_cancel_expense(uuid, text, boolean), public.inv_list_cards(jsonb),
  public.inv_get_card(uuid), public.inv_unit_picker(text, uuid), public.inv_facets(), public.inv_list_sales(jsonb),
  public.inv_get_sale(uuid), public.inv_list_acquisitions(jsonb), public.inv_get_acquisition(uuid), public.fin_list_expenses(jsonb),
  public.fin_dashboard(date, date), public.audit_list(jsonb), public.report_rows(text, date, date), public.inv_import(jsonb),
  public.team_list(), public.team_grant(text), public.team_revoke(uuid)
from public, anon;

grant execute on function
  public.inv_update_card(uuid, jsonb), public.inv_register_acquisition(jsonb), public.inv_cancel_acquisition(uuid, text),
  public.inv_update_unit(uuid, jsonb), public.inv_set_unit_status(uuid, text, text), public.inv_register_sale(jsonb),
  public.inv_cancel_sale(uuid, text), public.inv_trade_preview(jsonb), public.inv_register_trade(jsonb),
  public.fin_record_expense(jsonb), public.fin_cancel_expense(uuid, text, boolean), public.inv_list_cards(jsonb),
  public.inv_get_card(uuid), public.inv_unit_picker(text, uuid), public.inv_facets(), public.inv_list_sales(jsonb),
  public.inv_get_sale(uuid), public.inv_list_acquisitions(jsonb), public.inv_get_acquisition(uuid), public.fin_list_expenses(jsonb),
  public.fin_dashboard(date, date), public.audit_list(jsonb), public.report_rows(text, date, date), public.inv_import(jsonb),
  public.team_list(), public.team_grant(text), public.team_revoke(uuid)
to authenticated;
-- every function above re-checks team membership with require_team()
