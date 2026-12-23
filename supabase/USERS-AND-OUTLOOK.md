# Setting up sign-in, roles and the Outlook calendar

Do part A first. Part B (Outlook) can be done any time after.

---

## Part A: make the hub private, with users and roles (about 15 minutes)

Do A1 to A5 in one go. Once A2 is done, the live site keeps saying "Could not load"
until the new version is published (A5).

**A1. Make your own sign-in**
1. Open your project at supabase.com and go to **Authentication → Users → Add user → Create new user**.
2. Enter your email and a password, and tick **Auto Confirm User**.
3. Click **Create user**.

**A2. Turn on the privacy rules**
1. Go to **SQL Editor → New query**.
2. Paste everything from `supabase/users-and-roles.sql` and click **Run**.

**A3. Make yourself the owner**
1. Open a new query and paste the line below, with your email and name in it:
   ```sql
   insert into public.members (email, name, role) values ('you@example.com', 'Your name', 'owner')
     on conflict (email) do update set role = 'owner', active = true;
   ```
2. Click **Run**.

**A4. Stop strangers making accounts, and add the "admin-users" helper**
1. Go to **Authentication → Sign In / Providers** and turn **off** "Allow new users to sign up".
2. Go to **Edge Functions → Deploy a new function → Via editor**.
3. Name it exactly `admin-users`.
4. Delete the sample code, paste everything from `supabase/functions/admin-users/index.ts`, and click **Deploy**.
5. Open the function's **Settings** tab, turn **off** "Verify JWT with legacy secret" (the helper checks who is signed in itself), and click **Save changes**.

**A5. Publish the new website**
Tell Claude to commit and push. Then open the site and sign in with the email and password from A1.

**Adding people:** open the **Users** page (top menu) and click **Add person**. Then send them their email and password.
- **Teachers:** pick "Which teacher is this?" so they can book their own lessons.
- **Changing a password:** anyone can change their own from the round button at the top right.
- **Forgotten password:** an owner clicks **New password** next to the person's name.

---

## Part B: copy the calendar into Outlook (info@theavenue.net.au) (about 20 minutes)

You need to sign in as a **Microsoft 365 admin** for the studio.

**B1. Register the hub with Microsoft**
1. Go to **entra.microsoft.com → Applications → App registrations → New registration**.
2. Name it `Avenue Studio HQ calendar sync`. Choose **Accounts in this organizational directory only** and leave Redirect URI empty.
3. Click **Register**.
4. On the page that opens, copy these two IDs somewhere safe:
   - **Application (client) ID**
   - **Directory (tenant) ID**
5. Go to **Certificates & secrets → New client secret** and choose 24 months. Click **Add**.
6. Copy the **Value** straight away. It's only shown once.
7. Go to **API permissions → Add a permission → Microsoft Graph → Application permissions**.
8. Tick **Calendars.ReadWrite** and click **Add permissions**.
9. Click **Grant admin consent for …** and then **Yes**.

> *Optional, tighter:* this permission could reach every mailbox in the studio's Microsoft 365. An
> IT person can limit it to info@theavenue.net.au with an Exchange "application access policy".

**B2. Add the "outlook-sync" helper on Supabase**
1. Go to **Edge Functions → Deploy a new function → Via editor**.
2. Name it exactly `outlook-sync`.
3. Paste everything from `supabase/functions/outlook-sync/index.ts` and click **Deploy**.
4. Open the function's **Settings** tab, turn **off** "Verify JWT with legacy secret" and click **Save changes**. It checks its own secret instead.
5. Go to **Edge Functions → Secrets** and add these five:

   | Name | Value |
   |---|---|
   | `MS_TENANT_ID` | Directory (tenant) ID from B1 |
   | `MS_CLIENT_ID` | Application (client) ID from B1 |
   | `MS_CLIENT_SECRET` | the secret **Value** from B1 |
   | `OUTLOOK_MAILBOX` | `info@theavenue.net.au` |
   | `OUTLOOK_SYNC_SECRET` | any long random text, e.g. mash the keyboard for 40+ characters |

**B3. Let the database send changes to Outlook**
1. Go to **SQL Editor → New query**.
2. Paste the two `vault.create_secret` lines from `supabase/outlook-sync.sql`. Remove the `--` at the start of each, then fill in:
   - **your project's function link:** `https://YOUR-PROJECT-REF.supabase.co/functions/v1/outlook-sync`. YOUR-PROJECT-REF is the code in your Supabase URL.
   - **the same text** you used for `OUTLOOK_SYNC_SECRET`
3. Click **Run**. Then clear those lines from the editor, since they contain the secret.
4. Open a new query, paste the whole of `supabase/outlook-sync.sql` (the secret lines stay commented out), and click **Run**.

**B4. Check it works**
1. In the hub, open **Users → Outlook calendar** and click **Check connection**. It should say ✅ Connected.
2. Click **Sync everything now**. This copies everything that already exists into Outlook.
3. In Outlook, look for a calendar called **The Avenue Studio HQ** (under "My calendars").
4. From now on, anything added, changed or deleted in the hub shows up there within seconds.

What gets copied:
- **Studio bookings:** as "Teacher · Student (Studio 1)". Cancelled bookings are removed.
- **Calendar events.**
- **Comms event dates:** as ★ all-day events.

Draft, send and BAND task dates stay in the hub only, so Outlook doesn't get cluttered.

---

## Part C: @mentions and notifications (2 minutes)

1. Go to **SQL Editor → New query**.
2. Paste everything from `supabase/notifications.sql` and click **Run**. It should say "Success".
3. Refresh the hub. The bell at the top right now works for everyone:
   - **@mentions:** type `@` in any Notes box (bookings, events, comms, dashboard notes) and pick a name. That person gets a notification.
   - **Lessons:** a teacher is told when one of their lessons is booked, moved or cancelled. When a teacher changes their own lesson, owners and admins are told.
   - **Reminders:** teachers see "You have 2 private lessons today" in the bell, plus a little pop-up once a day.

Each person only ever sees their own notifications. Old ones tidy themselves away after 30 days.

## Part D: "Recently deleted" and restore (2 minutes)

Do this after Part C.

1. Go to **SQL Editor → New query**.
2. Paste everything from `supabase/deleted-history.sql` and click **Run**. It should say "Success".
3. Refresh the hub. From now on:
   - Whenever anyone deletes something from the calendar (a comms event, private lesson, studio hire or event), a copy is kept for 30 days.
   - Owners and admins get a notification in the bell saying who deleted what.
   - Owners and admins can open the bell and tap **🗑 Recently deleted** to see everything deleted in the last 30 days. Tap **Restore** and it goes straight back on the calendar.
   - After 30 days, deleted items are gone for good.

Teachers and staff can't see the history. A teacher deleting their own lesson still works, and owners and admins are told about it.

## Part E: file attachments on comms events (1 minute)

1. Go to **SQL Editor → New query**.
2. Paste everything from `supabase/attachments.sql` and click **Run**. It should say "Success".
3. Refresh the hub. Open any comms event: under the email body there's **📎 Attachments**. Tap **Attach files** (or drop files on it), then **Save**.
   - Files are private: only owners, admins and staff can open them. Teachers can't.
   - Up to 25 MB per file. The whole Supabase free plan holds 1 GB of files.
   - Tap a file (or ⬇) to download it, then attach it to the email in DSP.
