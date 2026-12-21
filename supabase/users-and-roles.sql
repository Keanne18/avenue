-- The Avenue Studio HQ: private access with users and roles.
-- Run once in Supabase → SQL Editor → New query → Run, AFTER setup.sql.
-- After this, nobody can see or change anything without signing in, and what each person
-- can see depends on their role:
--   owner   – everything, plus adding/removing users and changing roles
--   admin   – everything except managing users
--   staff   – everything except teacher rates (and managing users)
--   teacher – the calendar: sees bookings/events, can add/change/cancel only their own lessons
-- Then add yourself as the first owner (see the bottom of this file).

-- ---------- who can sign in, and as what ----------
create table if not exists public.members (
  email      text primary key,
  name       text not null default '',
  role       text not null default 'teacher' check (role in ('owner', 'admin', 'staff', 'teacher')),
  teacher_id text,                 -- for teachers: their record in the Teachers list
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.members enable row level security;

-- The signed-in person's role ('' when not signed in or not on the list).
create or replace function public.hq_role() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select role from public.members
                   where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')) and active limit 1), '')
$$;
-- The signed-in teacher's Teachers-list id ('' for everyone else).
create or replace function public.hq_teacher() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select teacher_id from public.members
                   where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')) and active limit 1), '')
$$;
grant execute on function public.hq_role(), public.hq_teacher() to authenticated;

drop policy if exists "members read" on public.members;
drop policy if exists "members owner write" on public.members;
create policy "members read" on public.members for select to authenticated
  using (public.hq_role() in ('owner', 'admin') or lower(email) = lower(auth.jwt() ->> 'email'));
create policy "members owner write" on public.members for all to authenticated
  using (public.hq_role() = 'owner') with check (public.hq_role() = 'owner');
revoke all on public.members from anon;
grant select, insert, update, delete on public.members to authenticated;
grant all on public.members to service_role;   -- the admin-users helper

-- Never leave the hub without an owner.
create or replace function public.members_keep_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (tg_op = 'DELETE' or new.role <> 'owner' or not new.active) and old.role = 'owner' and old.active
     and (select count(*) from public.members where role = 'owner' and active and email <> old.email) = 0 then
    raise exception 'There must always be at least one active owner.';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists members_keep_owner on public.members;
create trigger members_keep_owner before update or delete on public.members
  for each row execute function public.members_keep_owner();

-- ---------- the studio data: private, by role ----------
drop policy if exists "studio_docs read"   on public.studio_docs;
drop policy if exists "studio_docs insert" on public.studio_docs;
drop policy if exists "studio_docs update" on public.studio_docs;
drop policy if exists "studio_docs delete" on public.studio_docs;
revoke all on public.studio_docs from anon;

create policy "studio_docs read" on public.studio_docs for select to authenticated using (
  public.hq_role() in ('owner', 'admin')
  or (public.hq_role() = 'staff' and collection <> 'rates')
  or (public.hq_role() = 'teacher' and (
        collection in ('bookings', 'events', 'calendars', 'teachers', 'labels', 'settings')
        or (collection = 'rates' and id = public.hq_teacher())))
);
create policy "studio_docs insert" on public.studio_docs for insert to authenticated with check (
  public.hq_role() in ('owner', 'admin')
  or (public.hq_role() = 'staff' and collection <> 'rates')
  or (public.hq_role() = 'teacher' and collection = 'bookings' and public.hq_teacher() <> '' and data ->> 'teacher' = public.hq_teacher())
);
create policy "studio_docs update" on public.studio_docs for update to authenticated using (
  public.hq_role() in ('owner', 'admin')
  or (public.hq_role() = 'staff' and collection <> 'rates')
  or (public.hq_role() = 'teacher' and collection = 'bookings' and public.hq_teacher() <> '' and data ->> 'teacher' = public.hq_teacher())
) with check (
  public.hq_role() in ('owner', 'admin')
  or (public.hq_role() = 'staff' and collection <> 'rates')
  or (public.hq_role() = 'teacher' and collection = 'bookings' and public.hq_teacher() <> '' and data ->> 'teacher' = public.hq_teacher())
);
create policy "studio_docs delete" on public.studio_docs for delete to authenticated using (
  public.hq_role() in ('owner', 'admin')
  or (public.hq_role() = 'staff' and collection <> 'rates')
  or (public.hq_role() = 'teacher' and collection = 'bookings' and public.hq_teacher() <> '' and data ->> 'teacher' = public.hq_teacher())
);
grant select, insert, update, delete on public.studio_docs to authenticated;
grant all on public.studio_docs to service_role;   -- the outlook-sync helper

-- ---------- teacher prices live on their own, so only owners/admins (and each teacher) see them ----------
insert into public.studio_docs (collection, id, data)
select 'rates', id, jsonb_strip_nulls(jsonb_build_object('id', id, 'rates', data -> 'rates', 'rate', data -> 'rate', 'per', data -> 'per'))
from public.studio_docs where collection = 'teachers'
on conflict (collection, id) do nothing;
update public.studio_docs set data = data - 'rates' - 'rate' - 'per' where collection = 'teachers';
-- bookings no longer carry a price (it's worked out from the teacher's current prices)
update public.studio_docs set data = data - 'rate' where collection = 'bookings' and data ? 'rate';

-- ---------- first owner ----------
-- Replace the email below with yours, then run just these lines:
-- insert into public.members (email, name, role) values ('you@example.com', 'Your name', 'owner')
--   on conflict (email) do update set role = 'owner', active = true;
