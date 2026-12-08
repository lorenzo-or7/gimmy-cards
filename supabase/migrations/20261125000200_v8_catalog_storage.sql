-- =====================================================================
-- Gimmy Cards V8: public bucket for CATALOG images only (Supabase only).
-- Catalog images show the product model (the same picture a store shows) and
-- are what the public marketplace displays. Photos of the physical units
-- (front/back) stay in the private bucket `inventory-images`.
-- The app stores these paths as `pub:<folder>/<file>`.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catalog-public', 'catalog-public', true, 4194304, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

-- anyone may read (public bucket); only team members may upload or replace
create policy "catalog images team insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'catalog-public' and public.is_admin());
create policy "catalog images team update" on storage.objects for update to authenticated
  using (bucket_id = 'catalog-public' and public.is_admin());

-- realtime: the marketplace refreshes when listings change
alter publication supabase_realtime add table public.mkt_listings;
