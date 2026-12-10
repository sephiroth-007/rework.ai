-- Run in Supabase SQL editor (step 2)
alter table jobs add column if not exists summary text;
alter table jobs add column if not exists characters jsonb;
drop policy if exists "jobs update" on jobs;
drop policy if exists "scenes insert" on scenes;
create policy "jobs update" on jobs for update using (true) with check (true);
create policy "scenes insert" on scenes for insert with check (true);
