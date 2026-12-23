/* Notifications and the people who can be @mentioned.
   Lives in its own Supabase table (supabase/notifications.sql): each person only ever sees their own.
   If that table isn't set up yet, everything here quietly does nothing, so the rest of the hub still works. */
import { supabase } from './supabase';

export type NKind = 'mention' | 'lesson_new' | 'lesson_changed' | 'lesson_cancelled' | 'deleted';
export interface Notif {
  id: string; to_email: string; from_email: string; from_name: string; kind: NKind;
  title: string; body: string; ref: string; day: string; read: boolean; created_at: string;
}
export type NewNotif = Pick<Notif, 'to_email' | 'from_email' | 'from_name' | 'kind' | 'title' | 'body' | 'ref' | 'day'>;
export interface Person { email: string; name: string; role: string; teacher_id?: string | null }

/** Offline preview only (no database): pretend lists, so the bell and @mentions can be tried out. */
type W = { __hqPeople?: Person[]; __hqNotifs?: Notif[] };
const w = window as unknown as W;
const offline = (): Notif[] => (w.__hqNotifs ??= []);
const watchers: ((type: string, n: Partial<Notif>) => void)[] = [];

const TABLE = 'notifications';

export async function listPeople(): Promise<Person[]> {
  const sb = supabase();
  if (!sb) return w.__hqPeople ?? [];
  const { data, error } = await sb.rpc('hq_people');
  if (!error && data) return data as Person[];
  // not set up yet: owners/admins can still read the members list directly
  const { data: m } = await sb.from('members').select('email,name,role,teacher_id').eq('active', true);
  return ((m || []) as Person[]).map(p => ({ ...p, email: p.email.toLowerCase() }));
}

/** Your latest notifications (newest first); null when notifications aren't set up on the database. */
export async function listNotifs(email: string): Promise<Notif[] | null> {
  const sb = supabase();
  if (!sb) return offline().filter(n => n.to_email === email).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  const { data, error } = await sb.from(TABLE).select('*').eq('to_email', email).order('created_at', { ascending: false }).limit(60);
  return error ? null : (data as Notif[]);
}

export async function sendNotifs(rows: NewNotif[]): Promise<void> {
  if (!rows.length) return;
  const sb = supabase();
  if (!sb) {
    for (const r of rows) {
      const n: Notif = { ...r, id: crypto.randomUUID(), read: false, created_at: new Date().toISOString() };
      offline().push(n);
      watchers.forEach(f => f('INSERT', n));
    }
    return;
  }
  const { error } = await sb.from(TABLE).insert(rows);
  if (error) console.warn('Notifications not sent:', error.message);
}

export async function markRead(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const sb = supabase();
  if (!sb) { for (const n of offline()) if (ids.includes(n.id)) n.read = true; return; }
  await sb.from(TABLE).update({ read: true }).in('id', ids);
}

export async function clearNotifs(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const sb = supabase();
  if (!sb) { w.__hqNotifs = offline().filter(n => !ids.includes(n.id)); return; }
  await sb.from(TABLE).delete().in('id', ids);
}

/** Tidy up: notifications older than 30 days go. */
export async function pruneNotifs(email: string): Promise<void> {
  const sb = supabase();
  if (!sb) return;
  await sb.from(TABLE).delete().eq('to_email', email).lt('created_at', new Date(Date.now() - 30 * 864e5).toISOString());
}

/** Calls fn when one of your notifications arrives, changes or goes (from any device). */
export function watchNotifs(email: string, fn: (type: string, n: Partial<Notif>) => void): void {
  watchers.push(fn);
  const sb = supabase();
  if (!sb) return;
  sb.channel('notifs-' + email)
    .on('postgres_changes', { event: '*', schema: 'public', table: TABLE, filter: `to_email=eq.${email}` },
      p => fn(p.eventType, (p.eventType === 'DELETE' ? p.old : p.new) as Partial<Notif>))
    .subscribe();
}
