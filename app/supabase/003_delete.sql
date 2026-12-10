-- Run in Supabase SQL editor (step 3): lets the app delete jobs and their videos
drop policy if exists "jobs delete" on jobs;
drop policy if exists "videos delete" on storage.objects;
create policy "jobs delete" on jobs for delete using (true);
create policy "videos delete" on storage.objects for delete using (bucket_id = 'videos');
