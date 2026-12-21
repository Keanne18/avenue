-- The Avenue Studio HQ → Outlook calendar (instant mirror).
-- Run once in Supabase → SQL Editor, AFTER users-and-roles.sql and AFTER the outlook-sync
-- Edge Function is deployed. Follow supabase/USERS-AND-OUTLOOK.md step by step.

-- Which hub item is which Outlook event (only the Edge Function reads/writes this).
create table if not exists public.outlook_map (
  key        text primary key,          -- e.g. 'bookings/B123', or '__calendar'
  outlook_id text not null,
  updated_at timestamptz not null default now()
);
alter table public.outlook_map enable row level security;   -- no policies: hidden from the website
revoke all on public.outlook_map from anon, authenticated;
grant all on public.outlook_map to service_role;   -- only the outlook-sync helper

-- Lets the database call the Edge Function.
create extension if not exists pg_net with schema extensions;

-- Two private settings, kept in Supabase Vault (encrypted). Replace the two values, run these
-- two lines once, then delete the values from the editor. (To change one later:
-- select vault.update_secret((select id from vault.secrets where name = 'outlook_sync_url'), 'new value');)
-- select vault.create_secret('https://YOUR-PROJECT-REF.supabase.co/functions/v1/outlook-sync', 'outlook_sync_url');
-- select vault.create_secret('THE SAME LONG RANDOM TEXT AS OUTLOOK_SYNC_SECRET', 'outlook_sync_secret');

create or replace function public.outlook_sync_notify() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  fn_url text := (select decrypted_secret from vault.decrypted_secrets where name = 'outlook_sync_url' limit 1);
  secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'outlook_sync_secret' limit 1);
  rec    jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  old_r  jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  col    text := coalesce(new.collection, old.collection);
begin
  if col not in ('bookings', 'events', 'comms') or fn_url is null or secret is null then
    return coalesce(new, old);
  end if;
  -- skip saves that didn't change anything Outlook shows (e.g. ticking a task step)
  if tg_op = 'UPDATE' and new.data = old.data then return new; end if;
  perform net.http_post(
    url := fn_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hq-secret', secret),
    body := jsonb_build_object('type', tg_op, 'record', rec, 'old_record', old_r),
    timeout_milliseconds := 10000
  );
  return coalesce(new, old);
end $$;

drop trigger if exists outlook_sync on public.studio_docs;
create trigger outlook_sync after insert or update or delete on public.studio_docs
  for each row execute function public.outlook_sync_notify();
