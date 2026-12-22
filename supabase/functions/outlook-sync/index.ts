// Supabase Edge Function: outlook-sync
// Mirrors the hub's calendar into Outlook (a calendar called "The Avenue Studio HQ" inside the
// studio's Microsoft 365 mailbox): studio bookings, calendar events and comms event dates.
// Added / changed / deleted in the hub → added / changed / deleted in Outlook within seconds.
//
// Called two ways:
//  1. by the database (a trigger, see supabase/outlook-sync.sql) on every change, with the header
//     x-hq-secret = the OUTLOOK_SYNC_SECRET below, body { type, record, old_record };
//  2. by an owner from the Users page ("Sync everything now"), body { action: 'resync' }.
//
// Secrets to set in Supabase → Edge Functions → Secrets:
//   MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET   – from the Microsoft app registration
//   OUTLOOK_MAILBOX        – e.g. info@theavenue.net.au
//   OUTLOOK_SYNC_SECRET    – any long random text (the same text goes in the database, see the SQL)
//   OUTLOOK_CALENDAR_NAME  – optional, default "The Avenue Studio HQ"
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-hq-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const env = (k: string, d = ''): string => Deno.env.get(k) || d;
/** The server-only key: the older service-role key, or the newer "sb_secret_…" key. */
function secretKey(): string {
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (raw) {
    try { const k = JSON.parse(raw); const v = typeof k === 'string' ? k : k.default ?? Object.values(k)[0]; if (v) return String(v); }
    catch { return raw; }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
}
const TZ = 'AUS Eastern Standard Time'; // Sydney, daylight saving handled by Outlook
const SYNCED = ['bookings', 'events', 'comms'];
const GRAPH = 'https://graph.microsoft.com/v1.0';

interface Row { collection: string; id: string; data: Record<string, unknown> }
type Doc = Record<string, unknown>;

/* ---------- Microsoft Graph ---------- */
let token: { v: string; until: number } | null = null;
async function graphToken(): Promise<string> {
  if (token && token.until > Date.now() + 60_000) return token.v;
  const r = await fetch(`https://login.microsoftonline.com/${env('MS_TENANT_ID')}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env('MS_CLIENT_ID'), client_secret: env('MS_CLIENT_SECRET'), scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error('Microsoft sign-in failed: ' + (j.error_description || j.error || r.status));
  token = { v: j.access_token, until: Date.now() + (j.expires_in || 3000) * 1000 };
  return token.v;
}
async function graph(method: string, path: string, body?: unknown): Promise<{ status: number; json: Doc }> {
  const r = await fetch(GRAPH + path, {
    method,
    headers: { Authorization: 'Bearer ' + await graphToken(), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json: Doc = {};
  try { json = text ? JSON.parse(text) : {}; } catch { /* empty */ }
  if (!r.ok && r.status !== 404) throw new Error(`Outlook ${method} ${r.status}: ${(json.error as Doc)?.message || text.slice(0, 200)}`);
  return { status: r.status, json };
}
const mbox = (): string => '/users/' + encodeURIComponent(env('OUTLOOK_MAILBOX'));

/* ---------- where we keep which hub item is which Outlook event ---------- */
async function getMap(sb: SupabaseClient, key: string): Promise<string | null> {
  const { data } = await sb.from('outlook_map').select('outlook_id').eq('key', key).maybeSingle();
  return (data?.outlook_id as string) || null;
}
const setMap = (sb: SupabaseClient, key: string, id: string) => sb.from('outlook_map').upsert({ key, outlook_id: id, updated_at: new Date().toISOString() });
const dropMap = (sb: SupabaseClient, key: string) => sb.from('outlook_map').delete().eq('key', key);

async function calendarId(sb: SupabaseClient): Promise<string> {
  const known = await getMap(sb, '__calendar');
  if (known) {
    const r = await graph('GET', `${mbox()}/calendars/${known}`);
    if (r.status !== 404) return known;
  }
  const name = env('OUTLOOK_CALENDAR_NAME', 'The Avenue Studio HQ');
  const list = await graph('GET', `${mbox()}/calendars?$top=100`);
  const found = ((list.json.value as Doc[]) || []).find(c => c.name === name);
  const id = (found?.id as string) || ((await graph('POST', `${mbox()}/calendars`, { name })).json.id as string);
  await setMap(sb, '__calendar', id);
  return id;
}

/* ---------- hub item → Outlook event ---------- */
const s = (v: unknown): string => (typeof v === 'string' ? v : '');
const addDay = (d: string): string => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
const at = (d: string, t: string) => ({ dateTime: `${d}T${t || '00:00'}:00`, timeZone: TZ });
const allDay = (d: string, end?: string) => ({ isAllDay: true, start: at(d, '00:00'), end: at(addDay(end && end > d ? end : d), '00:00') });
const text = (lines: (string | false | undefined)[]) => ({ contentType: 'text', content: lines.filter(Boolean).join('\n') });

async function toEvent(sb: SupabaseClient, row: Row): Promise<Doc | null> {
  const d = row.data || {};
  if (row.collection === 'bookings') {
    if (!s(d.date) || !s(d.start) || !s(d.end) || s(d.status) === 'Cancelled') return null;
    if (s(d.kind) === 'hire') return {
      subject: `Studio hire · ${s(d.hirer) || 'Someone'}${s(d.studio) ? ' (' + s(d.studio) + ')' : ''}`,
      start: at(s(d.date), s(d.start)), end: at(s(d.date), s(d.end)), isAllDay: false,
      location: { displayName: s(d.studio) },
      showAs: s(d.status) === 'Tentative' ? 'tentative' : 'busy',
      body: text(['Studio hire – The Avenue Studio HQ', s(d.reason) && 'Reason: ' + s(d.reason), s(d.status) && 'Status: ' + s(d.status), s(d.notes)]),
      categories: ['Studio hire'],
    };
    let teacher = s(d.teacherName);
    if (!teacher && s(d.teacher)) {
      const { data: t } = await sb.from('studio_docs').select('data').eq('collection', 'teachers').eq('id', s(d.teacher)).maybeSingle();
      teacher = s((t?.data as Doc)?.name);
    }
    return {
      subject: `${teacher || 'Teacher'} · ${s(d.student) || 'Private lesson'}${s(d.studio) ? ' (' + s(d.studio) + ')' : ''}`,
      start: at(s(d.date), s(d.start)), end: at(s(d.date), s(d.end)), isAllDay: false,
      location: { displayName: s(d.studio) },
      showAs: s(d.status) === 'Tentative' ? 'tentative' : 'busy',
      body: text(['Studio booking – The Avenue Studio HQ', s(d.status) && 'Status: ' + s(d.status), s(d.notes)]),
      categories: ['Studio booking'],
    };
  }
  if (row.collection === 'events') {
    if (!s(d.title) || !s(d.date)) return null;
    const timed = !d.allDay && s(d.start);
    return {
      subject: s(d.title),
      ...(timed ? { isAllDay: false, start: at(s(d.date), s(d.start)), end: at(s(d.endDate) || s(d.date), s(d.end) || s(d.start)) } : allDay(s(d.date), s(d.endDate))),
      showAs: timed ? 'busy' : 'free',
      body: text(['Event – The Avenue Studio HQ', s(d.notes)]),
    };
  }
  if (row.collection === 'comms') {
    if (!s(d.title) || !s(d.eventDate)) return null;
    return {
      subject: '★ ' + s(d.title), ...allDay(s(d.eventDate), s(d.eventEnd)), showAs: 'free',
      body: text(['Comms event – The Avenue Studio HQ', s(d.audience) && 'Audience: ' + s(d.audience), s(d.status) && 'Status: ' + s(d.status), s(d.notes)]),
    };
  }
  return null;
}

/** Make Outlook match one hub item (create, update or remove). */
async function syncRow(sb: SupabaseClient, cal: string, row: Row, gone: boolean): Promise<string> {
  const key = row.collection + '/' + row.id;
  const existing = await getMap(sb, key);
  const ev = gone ? null : await toEvent(sb, row);
  if (!ev) {
    if (existing) { await graph('DELETE', `${mbox()}/events/${existing}`); await dropMap(sb, key); return 'removed'; }
    return 'skipped';
  }
  if (existing) {
    const r = await graph('PATCH', `${mbox()}/events/${existing}`, ev);
    if (r.status !== 404) return 'updated';
  }
  const r = await graph('POST', `${mbox()}/calendars/${cal}/events`, ev);
  await setMap(sb, key, r.json.id as string);
  return 'added';
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);
  const sb = createClient(env('SUPABASE_URL'), secretKey(), { auth: { persistSession: false } });
  let body: Doc;
  try { body = await req.json(); } catch { return reply({ error: 'Bad request' }, 400); }

  // Who's calling: the database (shared secret) or a signed-in owner.
  const fromDb = !!env('OUTLOOK_SYNC_SECRET') && req.headers.get('x-hq-secret') === env('OUTLOOK_SYNC_SECRET');
  if (!fromDb) {
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: who } = await sb.auth.getUser(jwt);
    const email = who.user?.email?.toLowerCase();
    const { data: me } = email ? await sb.from('members').select('role, active').ilike('email', email).maybeSingle() : { data: null };
    if (!me || !me.active || !['owner', 'admin'].includes(me.role)) return reply({ error: 'Not allowed' }, 403);
  }
  if (!env('MS_TENANT_ID') || !env('MS_CLIENT_ID') || !env('MS_CLIENT_SECRET') || !env('OUTLOOK_MAILBOX')) {
    return reply({ error: 'Outlook isn’t connected yet – the Microsoft secrets are missing.' }, 400);
  }

  try {
    const cal = await calendarId(sb);
    if (body.action === 'test') return reply({ ok: true, calendar: env('OUTLOOK_CALENDAR_NAME', 'The Avenue Studio HQ') });
    if (body.action === 'resync') {
      const { data, error } = await sb.from('studio_docs').select('collection, id, data').in('collection', SYNCED);
      if (error) throw error;
      const rows = (data || []) as Row[];
      const live = new Set(rows.map(r => r.collection + '/' + r.id));
      const count: Record<string, number> = {};
      for (const r of rows) { const k = await syncRow(sb, cal, r, false); count[k] = (count[k] || 0) + 1; }
      // anything in Outlook whose hub item no longer exists
      const { data: maps } = await sb.from('outlook_map').select('key, outlook_id');
      for (const m of maps || []) {
        if (m.key === '__calendar' || live.has(m.key)) continue;
        await graph('DELETE', `${mbox()}/events/${m.outlook_id}`); await dropMap(sb, m.key);
        count.removed = (count.removed || 0) + 1;
      }
      return reply({ ok: true, ...count });
    }
    // one change from the database trigger
    const type = s(body.type);
    const row = (type === 'DELETE' ? body.old_record : body.record) as Row | undefined;
    if (!row || !SYNCED.includes(row.collection)) return reply({ ok: true, skipped: true });
    return reply({ ok: true, result: await syncRow(sb, cal, row, type === 'DELETE') });
  } catch (e) {
    console.error(e);
    return reply({ error: (e as Error).message }, 500);
  }
});
