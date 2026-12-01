-- =====================================================================
-- Gimmy Cards V6 — private storage for inventory photos.
-- Requires the Supabase platform (storage schema). Photos are read through
-- short-lived signed URLs; only team members can read or write.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('inventory-images', 'inventory-images', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "inventory images team read" on storage.objects for select to authenticated
  using (bucket_id = 'inventory-images' and public.is_admin());
create policy "inventory images team insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'inventory-images' and public.is_admin());
create policy "inventory images team update" on storage.objects for update to authenticated
  using (bucket_id = 'inventory-images' and public.is_admin());
-- no delete policy: photos referenced by the history are kept

-- Realtime: open screens refresh when another admin registers an operation
alter publication supabase_realtime add table public.inv_units, public.inv_sales, public.fin_expenses, public.inv_trades, public.inv_acquisitions;
