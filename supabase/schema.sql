-- Content Dashboard: progress table.
-- Paste this whole file into Supabase > SQL Editor and press Run, once.

create table if not exists public.progress (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  stage smallint not null default 0 check (stage between 0 and 4),
  notes text not null default '',
  learned jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.progress enable row level security;

-- Each signed-in person can only see and change their own rows.
drop policy if exists "read own progress" on public.progress;
create policy "read own progress" on public.progress
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "insert own progress" on public.progress;
create policy "insert own progress" on public.progress
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "update own progress" on public.progress;
create policy "update own progress" on public.progress
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "delete own progress" on public.progress;
create policy "delete own progress" on public.progress
  for delete to authenticated using (auth.uid() = user_id);
