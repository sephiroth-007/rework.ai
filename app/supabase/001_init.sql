-- Run in Supabase SQL editor
create table if not exists jobs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  file_path text not null,
  file_name text,
  status text not null default 'uploaded',
  error text
);
create table if not exists scenes (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs(id) on delete cascade,
  idx int not null,
  start_s numeric,
  end_s numeric,
  data jsonb,
  prompt text,
  created_at timestamptz not null default now()
);
alter table jobs enable row level security;
alter table scenes enable row level security;
-- Demo-level access: anonymous visitors can create and read jobs/scenes.
create policy "jobs read" on jobs for select using (true);
create policy "jobs insert" on jobs for insert with check (true);
create policy "scenes read" on scenes for select using (true);

insert into storage.buckets (id, name, public) values ('videos', 'videos', false) on conflict do nothing;
create policy "videos upload" on storage.objects for insert with check (bucket_id = 'videos');
create policy "videos read" on storage.objects for select using (bucket_id = 'videos');

alter publication supabase_realtime add table jobs, scenes;
