// Supabase Edge Function: admin-users
// Lets an OWNER add people, set a new password for them, or remove them.
// The secret service-role key stays here on Supabase's servers – it is never in the website.
// Body: { action: 'create', email, password, name, role, teacher_id? }
//     | { action: 'password', email, password }
//     | { action: 'delete', email }
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const ROLES = ['owner', 'admin', 'staff', 'teacher'];
const reply = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/** The server-only key: the older service-role key, or the newer "sb_secret_…" key. */
function secretKey(): string {
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (raw) {
    try { const k = JSON.parse(raw); const v = typeof k === 'string' ? k : k.default ?? Object.values(k)[0]; if (v) return String(v); }
    catch { return raw; }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
}
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, secretKey(), { auth: { persistSession: false } });

  // Who is asking? Must be a signed-in, active owner.
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: who } = await admin.auth.getUser(jwt);
  const myEmail = who.user?.email?.toLowerCase();
  if (!myEmail) return reply({ error: 'Please sign in again.' }, 401);
  const { data: me, error: meErr } = await admin.from('members').select('role, active').ilike('email', myEmail).maybeSingle();
  if (meErr) return reply({ error: 'Couldn’t check your role: ' + meErr.message }, 500);
  if (!me || !me.active || me.role !== 'owner') return reply({ error: 'Only an owner can manage users.' }, 403);

  let body: Record<string, string>;
  try { body = await req.json(); } catch { return reply({ error: 'Bad request' }, 400); }
  const email = String(body.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply({ error: 'That email doesn’t look right.' }, 400);

  const findUser = async (): Promise<{ id: string } | null> => {
    for (let page = 1; page < 50; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw error;
      const u = data.users.find(x => x.email?.toLowerCase() === email);
      if (u) return u;
      if (data.users.length < 200) return null;
    }
    return null;
  };

  try {
    if (body.action === 'create') {
      if (email === myEmail) return reply({ error: 'That’s your own email – add the new person’s email instead.' }, 400);
      const role = ROLES.includes(body.role) ? body.role : 'teacher';
      if (String(body.password || '').length < 8) return reply({ error: 'The password needs at least 8 characters.' }, 400);
      const existing = await findUser();
      if (existing) {
        const { error } = await admin.auth.admin.updateUserById(existing.id, { password: body.password, email_confirm: true });
        if (error) throw error;
      } else {
        const { error } = await admin.auth.admin.createUser({ email, password: body.password, email_confirm: true });
        if (error) throw error;
      }
      const { error } = await admin.from('members').upsert({
        email, name: String(body.name || '').trim(), role, teacher_id: role === 'teacher' ? body.teacher_id || null : null, active: true,
      });
      if (error) throw error;
      return reply({ ok: true });
    }
    if (body.action === 'password') {
      if (String(body.password || '').length < 8) return reply({ error: 'The password needs at least 8 characters.' }, 400);
      const u = await findUser();
      if (!u) return reply({ error: 'No sign-in found for that email.' }, 404);
      const { error } = await admin.auth.admin.updateUserById(u.id, { password: body.password });
      if (error) throw error;
      return reply({ ok: true });
    }
    if (body.action === 'delete') {
      if (email === myEmail) return reply({ error: 'You can’t remove yourself.' }, 400);
      const { error: mErr } = await admin.from('members').delete().eq('email', email);
      if (mErr) return reply({ error: mErr.message }, 400); // e.g. the last owner
      const u = await findUser();
      if (u) { const { error } = await admin.auth.admin.deleteUser(u.id); if (error) throw error; }
      return reply({ ok: true });
    }
    return reply({ error: 'Unknown action' }, 400);
  } catch (e) {
    return reply({ error: (e as Error).message || 'Something went wrong' }, 500);
  }
});
