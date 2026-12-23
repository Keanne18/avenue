-- The Avenue Studio HQ: file attachments on comms events (to attach when the email goes out in DSP).
-- Run once in Supabase → SQL Editor → New query → Run, AFTER users-and-roles.sql.
-- Files go in a PRIVATE storage bucket called "attachments". Only owners, admins and staff
-- can upload, download or remove them. Teachers and anyone not signed in can't.

insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 26214400)   -- 25 MB per file
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists "attachments read"   on storage.objects;
drop policy if exists "attachments upload" on storage.objects;
drop policy if exists "attachments change" on storage.objects;
drop policy if exists "attachments remove" on storage.objects;

create policy "attachments read" on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and public.hq_role() in ('owner', 'admin', 'staff'));
create policy "attachments upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and public.hq_role() in ('owner', 'admin', 'staff'));
create policy "attachments change" on storage.objects for update to authenticated
  using (bucket_id = 'attachments' and public.hq_role() in ('owner', 'admin', 'staff'))
  with check (bucket_id = 'attachments' and public.hq_role() in ('owner', 'admin', 'staff'));
create policy "attachments remove" on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and public.hq_role() in ('owner', 'admin', 'staff'));
