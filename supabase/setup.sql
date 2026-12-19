-- The Avenue Studio HQ: run this once in Supabase → SQL Editor → New query → Run.
-- Creates one table that holds everything the app saves (tasks, calendar, notes, links…),
-- opens it to anyone who has the site link, and turns on live updates.

create table if not exists public.studio_docs (
  collection text not null,              -- e.g. 'tasks', 'comms', 'events', 'notes'
  id         text not null,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (collection, id)
);

alter table public.studio_docs enable row level security;

-- No login: anyone with the link can read and change data.
drop policy if exists "studio_docs read"   on public.studio_docs;
drop policy if exists "studio_docs insert" on public.studio_docs;
drop policy if exists "studio_docs update" on public.studio_docs;
drop policy if exists "studio_docs delete" on public.studio_docs;
create policy "studio_docs read"   on public.studio_docs for select to anon, authenticated using (true);
create policy "studio_docs insert" on public.studio_docs for insert to anon, authenticated with check (true);
create policy "studio_docs update" on public.studio_docs for update to anon, authenticated using (true) with check (true);
create policy "studio_docs delete" on public.studio_docs for delete to anon, authenticated using (true);
grant select, insert, update, delete on public.studio_docs to anon, authenticated;

-- Live updates, so a task your client adds shows up on your screen straight away.
do $$
begin
  alter publication supabase_realtime add table public.studio_docs;
exception when duplicate_object then null;
end $$;
