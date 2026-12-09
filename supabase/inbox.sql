-- Inbox: job emails summarised by the daily scheduled task, shown on the Inbox page.
-- Paste this whole file into Supabase > SQL Editor and press Run, once.
-- Then run the one-line "inbox_writer" insert you were given privately (it holds the
-- writer token, which must never go in this public repo).

create table if not exists public.inbox_items (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  received_at timestamptz,
  sender text,
  company text,
  subject text,
  kind text,
  summary text,
  action text,
  due date,
  link text,
  message_id text,
  done boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.inbox_items add column if not exists message_id text;

alter table public.inbox_items enable row level security;

drop policy if exists "read own inbox" on public.inbox_items;
create policy "read own inbox" on public.inbox_items
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "update own inbox" on public.inbox_items;
create policy "update own inbox" on public.inbox_items
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "delete own inbox" on public.inbox_items;
create policy "delete own inbox" on public.inbox_items
  for delete to authenticated using (auth.uid() = user_id);

-- Who may add items: a hashed token tied to one user. No policies, so the API can't read it.
create table if not exists public.inbox_writer (
  token_hash text primary key,
  user_id uuid not null references auth.users (id) on delete cascade
);
alter table public.inbox_writer enable row level security;

-- The scheduled task calls this with its token. It can only add or update inbox items.
create or replace function public.add_inbox_items(token text, items jsonb)
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  uid uuid;
  it jsonb;
  n integer := 0;
begin
  select user_id into uid from public.inbox_writer
    where token_hash = encode(extensions.digest(token, 'sha256'), 'hex');
  if uid is null then raise exception 'not allowed'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 100 then raise exception 'bad items'; end if;
  for it in select * from jsonb_array_elements(items) loop
    insert into public.inbox_items (id, user_id, received_at, sender, company, subject, kind, summary, action, due, link, message_id)
    values (
      left(it->>'id', 200), uid, (it->>'received_at')::timestamptz,
      left(it->>'sender', 300), left(it->>'company', 200), left(it->>'subject', 500),
      left(it->>'kind', 40), left(it->>'summary', 2000), left(it->>'action', 1000),
      nullif(it->>'due', '')::date, left(it->>'link', 500), nullif(left(it->>'message_id', 500), '')
    )
    on conflict (id) do update set
      company = excluded.company, kind = excluded.kind, summary = excluded.summary,
      action = excluded.action, due = excluded.due,
      message_id = coalesce(excluded.message_id, public.inbox_items.message_id)
    where public.inbox_items.user_id = uid;
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke all on function public.add_inbox_items(text, jsonb) from public;
grant execute on function public.add_inbox_items(text, jsonb) to anon, authenticated;
