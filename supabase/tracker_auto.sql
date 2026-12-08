-- Lets the scheduled Gmail check add or update applications in the job tracker.
-- Paste into Supabase > SQL Editor and press Run, once (after inbox.sql).
-- It reuses the private inbox writer token, so no new secret is needed.

create or replace function public.track_application(token text, app jsonb)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  uid uuid;
  c text := btrim(coalesce(app->>'company', ''));
  r text := btrim(coalesce(app->>'role', ''));
  st text := coalesce(app->>'status', 'Applied');
  rec record;
  d jsonb;
  new_id text;
  rank_old int;
  rank_new int;
begin
  select user_id into uid from public.inbox_writer
    where token_hash = encode(extensions.digest(token, 'sha256'), 'hex');
  if uid is null then raise exception 'not allowed'; end if;
  if c = '' then raise exception 'company needed'; end if;
  if st not in ('To apply', 'Applied', 'Interview', 'Offer', 'Rejected') then raise exception 'bad status'; end if;

  select id, data into rec from public.applications
   where user_id = uid
     and lower(data->>'company') = lower(c)
     and (r = '' or lower(coalesce(data->>'role', '')) = lower(r)
          or lower(coalesce(data->>'role', '')) like '%' || lower(r) || '%'
          or lower(r) like '%' || lower(coalesce(data->>'role', '')) || '%')
   order by updated_at desc limit 1;

  if found then
    d := rec.data;
    -- Only move a status forward (or to Rejected); never back to To apply.
    rank_old := array_position(array['To apply', 'Applied', 'Interview', 'Offer'], d->>'status');
    rank_new := array_position(array['To apply', 'Applied', 'Interview', 'Offer'], st);
    if st = 'Rejected' or rank_old is null or (rank_new is not null and rank_new > rank_old) then
      d := jsonb_set(d, '{status}', to_jsonb(st));
    end if;
    if coalesce(app->>'applied', '') <> '' and coalesce(d->>'applied', '') = '' then d := d || jsonb_build_object('applied', app->>'applied'); end if;
    if coalesce(app->>'interview', '') <> '' then d := d || jsonb_build_object('interview', app->>'interview'); end if;
    if coalesce(app->>'note', '') <> '' then
      d := jsonb_set(d, '{notes}', to_jsonb(left(btrim(coalesce(d->>'notes', '') || E'\n' || (app->>'note')), 4000)));
    end if;
    d := d || jsonb_build_object('updated', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
    update public.applications set data = d, updated_at = now() where id = rec.id;
    return rec.id;
  end if;

  new_id := 'auto-' || left(md5(lower(c) || '|' || lower(r)), 12);
  d := jsonb_build_object(
    'id', new_id, 'company', left(c, 200), 'role', left(r, 300), 'status', st,
    'kind', coalesce(nullif(app->>'kind', ''), 'Job'),
    'url', left(coalesce(app->>'url', ''), 500),
    'applied', coalesce(app->>'applied', ''),
    'followUp', case when coalesce(app->>'applied', '') <> '' then to_char((app->>'applied')::date + 7, 'YYYY-MM-DD') else '' end,
    'interview', coalesce(app->>'interview', ''),
    'deadline', '', 'salary', '', 'contact', '',
    'notes', left(coalesce(app->>'note', ''), 4000),
    'updated', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
  insert into public.applications (id, user_id, data, updated_at) values (new_id, uid, d, now())
    on conflict (id) do update set data = excluded.data, updated_at = now() where public.applications.user_id = uid;
  return new_id;
end;
$$;

revoke all on function public.track_application(text, jsonb) from public;
grant execute on function public.track_application(text, jsonb) to anon, authenticated;
