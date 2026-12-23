/* Recently deleted: a copy of every calendar item someone deletes, kept for 30 days so an owner or admin can put it back.
   Lives in its own Supabase table (supabase/deleted-history.sql). Anyone signed in can add to it (when they delete),
   only owners and admins can read it or restore from it. If the table isn't set up yet, deleting still works as before. */
import { supabase } from './supabase';

export interface Deleted {
  id: string; collection: string; doc_id: string; data: Record<string, unknown>;
  title: string; day: string; deleted_by: string; deleted_by_name: string; deleted_at: string;
}
export type NewDeleted = Pick<Deleted, 'collection' | 'doc_id' | 'data' | 'title' | 'day' | 'deleted_by' | 'deleted_by_name'>;

const TABLE = 'deleted_items';
export const KEEP_DAYS = 30;
const cutoff = (): string => new Date(Date.now() - KEEP_DAYS * 864e5).toISOString();

/** Offline preview only (no database). */
type W = { __hqDeleted?: Deleted[] };
const w = window as unknown as W;
const offline = (): Deleted[] => (w.__hqDeleted ??= []);

/** Keep a copy before deleting. Returns the history row's id, or '' if it couldn't be kept. */
export async function keepDeleted(row: NewDeleted): Promise<string> {
  const sb = supabase();
  if (!sb) {
    const d: Deleted = { ...row, id: crypto.randomUUID(), deleted_at: new Date().toISOString() };
    offline().push(d);
    return d.id;
  }
  const { data, error } = await sb.from(TABLE).insert(row).select('id').single();
  if (error) { console.warn('Deleted item not kept in the history:', error.message); return ''; }
  return (data as { id: string }).id;
}

/** Everything deleted in the last 30 days, newest first. null = not set up (or you can't see it). */
export async function listDeleted(): Promise<Deleted[] | null> {
  const sb = supabase();
  if (!sb) return offline().filter(d => d.deleted_at >= cutoff()).sort((a, b) => (a.deleted_at < b.deleted_at ? 1 : -1));
  const { data, error } = await sb.from(TABLE).select('*').gte('deleted_at', cutoff()).order('deleted_at', { ascending: false }).limit(200);
  return error ? null : (data as Deleted[]);
}

/** Take an item out of the history (after it's restored). */
export async function dropDeleted(id: string): Promise<boolean> {
  const sb = supabase();
  if (!sb) { w.__hqDeleted = offline().filter(d => d.id !== id); return true; }
  const { error } = await sb.from(TABLE).delete().eq('id', id);
  return !error;
}

/** Tidy up: anything older than 30 days goes for good. */
export async function pruneDeleted(): Promise<void> {
  const sb = supabase();
  if (!sb) return;
  await sb.from(TABLE).delete().lt('deleted_at', cutoff());
}
