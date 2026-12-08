-- Job tracker: applications table.
-- Paste this whole file into Supabase > SQL Editor and press Run, once.

create table if not exists public.applications (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.applications enable row level security;

-- Each signed-in person can only see and change their own applications.
drop policy if exists "read own applications" on public.applications;
create policy "read own applications" on public.applications
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "insert own applications" on public.applications;
create policy "insert own applications" on public.applications
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "update own applications" on public.applications;
create policy "update own applications" on public.applications
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "delete own applications" on public.applications;
create policy "delete own applications" on public.applications
  for delete to authenticated using (auth.uid() = user_id);
