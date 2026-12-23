-- The Avenue Studio HQ: @mentions and notifications.
-- Run once in Supabase → SQL Editor → New query → Run, AFTER users-and-roles.sql.
-- Each person can only see, tick off and clear their OWN notifications.

-- ---------- who can be @mentioned (names only, for everyone who can sign in) ----------
create or replace function public.hq_people()
returns table (email text, name text, role text, teacher_id text)
language sql stable security definer set search_path = public as $$
  select lower(m.email), m.name, m.role, m.teacher_id from public.members m
  where m.active and public.hq_role() <> ''
$$;
grant execute on function public.hq_people() to authenticated;

-- Is this email someone who can sign in? (used by the rules below)
create or replace function public.hq_is_member(e text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where lower(email) = lower(e) and active)
$$;
grant execute on function public.hq_is_member(text) to authenticated;

-- ---------- the notifications ----------
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  to_email   text not null,
  from_email text not null default lower(coalesce(auth.jwt() ->> 'email', '')),
  from_name  text not null default '',
  kind       text not null check (kind in ('mention', 'lesson_new', 'lesson_changed', 'lesson_cancelled', 'deleted')),
  title      text not null default '',
  body       text not null default '',
  ref        text not null default '',   -- what to open, e.g. 'b|B123' (booking), 'e|E1' (event), 'm|COM-90|ev', 'note|band'
  day        text not null default '',   -- the calendar day to open
  read       boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_to on public.notifications (to_email, created_at desc);
alter table public.notifications enable row level security;

drop policy if exists "notifications mine" on public.notifications;
drop policy if exists "notifications tick" on public.notifications;
drop policy if exists "notifications clear" on public.notifications;
drop policy if exists "notifications send" on public.notifications;
create policy "notifications mine" on public.notifications for select to authenticated
  using (lower(to_email) = lower(auth.jwt() ->> 'email'));
create policy "notifications tick" on public.notifications for update to authenticated
  using (lower(to_email) = lower(auth.jwt() ->> 'email')) with check (lower(to_email) = lower(auth.jwt() ->> 'email'));
create policy "notifications clear" on public.notifications for delete to authenticated
  using (lower(to_email) = lower(auth.jwt() ->> 'email'));
-- anyone who can sign in can notify someone else who can sign in, as themselves
create policy "notifications send" on public.notifications for insert to authenticated
  with check (public.hq_role() <> '' and lower(from_email) = lower(auth.jwt() ->> 'email') and public.hq_is_member(to_email));

revoke all on public.notifications from anon;
grant select, insert, update, delete on public.notifications to authenticated;
grant all on public.notifications to service_role;

-- new notifications arrive instantly (live updates)
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
