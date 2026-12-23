-- The Avenue Studio HQ: "Recently deleted" history for the calendar.
-- Run once in Supabase → SQL Editor → New query → Run, AFTER users-and-roles.sql and notifications.sql.
-- Whenever anyone deletes a calendar item, a copy is kept here for 30 days.
-- Only owners and admins can see the history and restore from it.

create table if not exists public.deleted_items (
  id              uuid primary key default gen_random_uuid(),
  collection      text not null check (collection in ('comms', 'bookings', 'events')),
  doc_id          text not null,
  data            jsonb not null,
  title           text not null default '',
  day             text not null default '',
  deleted_by      text not null default lower(coalesce(auth.jwt() ->> 'email', '')),
  deleted_by_name text not null default '',
  deleted_at      timestamptz not null default now()
);
create index if not exists deleted_items_when on public.deleted_items (deleted_at desc);
alter table public.deleted_items enable row level security;

drop policy if exists "deleted keep"    on public.deleted_items;
drop policy if exists "deleted see"     on public.deleted_items;
drop policy if exists "deleted restore" on public.deleted_items;
-- anyone who can sign in keeps a copy of what they delete (as themselves)
create policy "deleted keep" on public.deleted_items for insert to authenticated
  with check (public.hq_role() <> '' and lower(deleted_by) = lower(auth.jwt() ->> 'email'));
-- only owners and admins can see the history and take items out of it (restore / tidy up)
create policy "deleted see" on public.deleted_items for select to authenticated
  using (public.hq_role() in ('owner', 'admin'));
create policy "deleted restore" on public.deleted_items for delete to authenticated
  using (public.hq_role() in ('owner', 'admin'));

revoke all on public.deleted_items from anon;
grant select, insert, delete on public.deleted_items to authenticated;
grant all on public.deleted_items to service_role;

-- the bell can now say "… deleted …"
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('mention', 'lesson_new', 'lesson_changed', 'lesson_cancelled', 'deleted'));
