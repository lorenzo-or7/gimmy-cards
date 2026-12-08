-- =====================================================================
-- Gimmy Cards V9: physical photos on listings and editable store contacts.
-- Additive and non-destructive.
--
--  * A listing may show the physical photos (front/back) of ONE specific
--    unit, chosen explicitly by an admin. The photos are public copies
--    (catalog bucket) of that unit's private photos. They are only shown
--    while that exact unit is still available, so photos of a unit that was
--    sold are never shown for another one.
--  * Store contacts (WhatsApp, Instagram) move from code to a one-row
--    settings table that admins edit and visitors read.
--  * Static catalog images shipped with the site (/produtos/*.webp) are
--    accepted as catalog images.
-- =====================================================================

alter table public.mkt_listings
  add column photo_unit_id uuid references public.inv_units (id),
  add column photo_front text check (photo_front is null or photo_front ~ '^(pub:|data:image/)'),
  add column photo_back text check (photo_back is null or photo_back ~ '^(pub:|data:image/)');

-- ---------------------------------------------------------------------
-- Store settings (single row)
-- ---------------------------------------------------------------------
create table public.mkt_settings (
  id int primary key default 1 check (id = 1),
  whatsapp text not null check (whatsapp ~ '^[0-9]{10,15}$'),
  instagram text not null check (instagram ~ '^https://(www\.)?instagram\.com/[A-Za-z0-9._]{1,30}/?$'),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);
insert into public.mkt_settings (id, whatsapp, instagram) values (1, '5541991321991', 'https://www.instagram.com/gimmycards/');
alter table public.mkt_settings enable row level security;
create policy mkt_settings_team_read on public.mkt_settings for select to authenticated using (public.is_admin());
revoke insert, update, delete, truncate on public.mkt_settings from anon, authenticated;
revoke all on public.mkt_settings from anon;

create or replace function public.mkt_contact()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('whatsapp', whatsapp, 'instagram', instagram) from public.mkt_settings where id = 1
$$;

create or replace function public.mkt_update_contact(p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_admin uuid := public.require_team(); v_before public.mkt_settings; v_wa text; v_ig text;
begin
  select * into v_before from public.mkt_settings where id = 1 for update;
  v_wa := regexp_replace(coalesce(p ->> 'whatsapp', v_before.whatsapp), '\D', '', 'g');
  v_ig := btrim(coalesce(p ->> 'instagram', v_before.instagram));
  if v_wa !~ '^[0-9]{10,15}$' then raise exception 'INVALID_PHONE'; end if;
  if v_ig !~ '^https://(www\.)?instagram\.com/[A-Za-z0-9._]{1,30}/?$' then raise exception 'INVALID_URL'; end if;
  update public.mkt_settings set whatsapp = v_wa, instagram = v_ig, updated_by = v_admin, updated_at = now() where id = 1;
  perform public._audit('settings.contact', 'settings', '1', jsonb_build_object(
    'before', jsonb_build_object('whatsapp', v_before.whatsapp, 'instagram', v_before.instagram),
    'after', jsonb_build_object('whatsapp', v_wa, 'instagram', v_ig)));
end $$;

-- ---------------------------------------------------------------------
-- Listings with the photos of one unit
-- p = { id?, card_id, condition?, price, description?, published?, featured?,
--       photo_unit_id?, photo_front?, photo_back? }  (photo_unit_id '' clears)
-- ---------------------------------------------------------------------
create or replace function public.mkt_save_listing(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := public.require_team(); v_card public.inv_cards; v_before public.mkt_listings; v_id uuid;
  v_cond public.card_condition; v_price numeric := public._money(p, 'price'); v_pub boolean := coalesce((p ->> 'published')::boolean, true);
  v_photo_unit uuid; v_front text; v_back text; v_u public.inv_units;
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
  if v_pub and public._mkt_available(v_card.id, v_cond) = 0 then raise exception 'NOT_AVAILABLE'; end if;

  if v_before.id is null then
    select id into v_id from public.mkt_listings where card_id = v_card.id and coalesce(condition::text, '*') = coalesce(v_cond::text, '*');
    if v_id is not null then select * into v_before from public.mkt_listings where id = v_id for update; end if;
  end if;

  -- photos of one unit: only a unit of this item and condition, still in stock
  v_photo_unit := v_before.photo_unit_id; v_front := v_before.photo_front; v_back := v_before.photo_back;
  if p ? 'photo_unit_id' then
    v_photo_unit := nullif(p ->> 'photo_unit_id', '')::uuid;
    v_front := nullif(p ->> 'photo_front', '');
    v_back := nullif(p ->> 'photo_back', '');
    if v_photo_unit is null then
      v_front := null; v_back := null;
    else
      select * into v_u from public.inv_units where id = v_photo_unit;
      if not found or v_u.card_id <> v_card.id or v_u.status not in ('available', 'reserved')
         or (v_cond is not null and v_u.condition is distinct from v_cond) then
        raise exception 'INVALID_UNIT';
      end if;
      if (v_front is not null and v_front !~ '^(pub:|data:image/)') or (v_back is not null and v_back !~ '^(pub:|data:image/)') then
        raise exception 'INVALID_IMAGE';
      end if;
      if v_front is null and v_back is null then raise exception 'INVALID_IMAGE'; end if;
    end if;
  end if;

  if v_before.id is null then
    insert into public.mkt_listings (card_id, condition, price, description, published, featured, published_at, photo_unit_id, photo_front, photo_back, created_by, updated_by)
    values (v_card.id, v_cond, v_price, btrim(coalesce(p ->> 'description', '')), v_pub, coalesce((p ->> 'featured')::boolean, false),
            case when v_pub then now() end, v_photo_unit, v_front, v_back, v_admin, v_admin)
    returning id into v_id;
  else
    v_id := v_before.id;
    update public.mkt_listings set
      price = v_price,
      description = btrim(coalesce(p ->> 'description', description)),
      published = v_pub,
      featured = coalesce((p ->> 'featured')::boolean, featured),
      published_at = case when v_pub and not v_before.published then now() when v_pub then published_at end,
      photo_unit_id = v_photo_unit, photo_front = v_front, photo_back = v_back,
      updated_by = v_admin, updated_at = now()
    where id = v_id;
  end if;
  perform public._audit(case when v_before.id is null then 'listing.created' else 'listing.updated' end, 'listing', v_id::text,
    jsonb_build_object('card_id', v_card.id, 'name', v_card.name, 'condition', v_cond,
      'before', case when v_before.id is not null then jsonb_build_object('price', v_before.price, 'published', v_before.published, 'photo_unit_id', v_before.photo_unit_id) end,
      'after', jsonb_build_object('price', v_price, 'published', v_pub, 'photo_unit_id', v_photo_unit)));
  return v_id;
end $$;

create or replace function public._listing_admin_json(l public.mkt_listings)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', l.id, 'card_id', l.card_id, 'condition', l.condition, 'price', l.price, 'description', l.description,
    'published', l.published, 'featured', l.featured, 'published_at', l.published_at, 'updated_at', l.updated_at,
    'updated_by_name', public._name(l.updated_by), 'available', public._mkt_available(l.card_id, l.condition),
    'photo_unit_id', l.photo_unit_id, 'photo_front', l.photo_front, 'photo_back', l.photo_back,
    'photo_unit_ref', (select ref from public.inv_units where id = l.photo_unit_id),
    'photo_unit_live', exists (select 1 from public.inv_units u where u.id = l.photo_unit_id and u.status = 'available'),
    'card', public._card_row_json(c))
  from public.inv_cards c where c.id = l.card_id
$$;

-- Public JSON: same public fields as V8 + the photos of the chosen unit while it is available.
create or replace function public._mkt_public_json(l public.mkt_listings, c public.inv_cards)
returns jsonb language sql stable security definer set search_path = public as $$
  with n as (select public._mkt_available(l.card_id, l.condition) as n),
       img as (select case when c.front_path ~ '^(pub:|data:image/|/produtos/[a-z0-9-]+\.webp$)' then c.front_path end as own)
  select jsonb_build_object('id', l.id, 'kind', c.kind, 'name', c.name, 'pokemon', c.pokemon, 'collection', c.collection,
    'card_number', c.card_number, 'language', c.language, 'language_note', c.language_note, 'condition', l.condition,
    'category', c.sealed_category, 'price', l.price, 'description', l.description, 'featured', l.featured,
    'image', coalesce(img.own, c.api_image),
    'image_source', case when img.own is not null then 'own' when c.api_image is not null then 'tcgdex' end,
    'photos', case when l.photo_unit_id is not null and exists (select 1 from public.inv_units u where u.id = l.photo_unit_id and u.status = 'available')
                   then jsonb_build_object('front', l.photo_front, 'back', l.photo_back) end,
    'availability', case when n.n <= 0 then 'unavailable' when n.n = 1 then 'last' else 'available' end,
    'max_qty', least(greatest(n.n, 0), 10), 'published_at', l.published_at)
  from n, img
$$;

revoke execute on function public._listing_admin_json(public.mkt_listings), public._mkt_public_json(public.mkt_listings, public.inv_cards) from public, anon, authenticated;
revoke execute on function public.mkt_save_listing(jsonb), public.mkt_update_contact(jsonb) from public, anon;
grant execute on function public.mkt_save_listing(jsonb), public.mkt_update_contact(jsonb) to authenticated;
revoke execute on function public.mkt_contact() from public;
grant execute on function public.mkt_contact() to anon, authenticated;
