-- Run in Supabase SQL editor (step 4)
alter table scenes add column if not exists keyframe_path text;
alter table scenes add column if not exists new_keyframe_path text;
drop policy if exists "scenes update" on scenes;
create policy "scenes update" on scenes for update using (true) with check (true);

-- Public bucket: keyframe images are shown with plain URLs (names are random ids)
insert into storage.buckets (id, name, public) values ('keyframes', 'keyframes', true) on conflict do nothing;
drop policy if exists "keyframes insert" on storage.objects;
drop policy if exists "keyframes read" on storage.objects;
drop policy if exists "keyframes update" on storage.objects;
drop policy if exists "keyframes delete" on storage.objects;
create policy "keyframes insert" on storage.objects for insert with check (bucket_id = 'keyframes');
create policy "keyframes read" on storage.objects for select using (bucket_id = 'keyframes');
create policy "keyframes update" on storage.objects for update using (bucket_id = 'keyframes');
create policy "keyframes delete" on storage.objects for delete using (bucket_id = 'keyframes');
