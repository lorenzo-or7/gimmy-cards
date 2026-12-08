-- =====================================================================
-- Gimmy Cards V7 — storage lockdown of the retired auction buckets.
-- Requires the Supabase platform (storage schema). Files are kept.
-- =====================================================================
-- auction photos were public; nothing in the private system needs that
update storage.buckets set public = false where id = 'card-images';
-- participants could upload payment proofs; there are no participants anymore
drop policy if exists "proofs owner upload" on storage.objects;
