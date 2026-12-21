/* Supabase storage behind the same small interface the rest of the app uses (Db).
   Every record lives in one table, studio_docs: (collection, id) → data (jsonb).
   Changes stream back live, so everyone with the page open sees them. */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { CollectionRef, Db, DocRef, QuerySnapshot } from './types';

const TABLE = 'studio_docs';
interface Row { collection: string; id: string; data: Record<string, unknown> }
interface Watch { docs: Map<string, Record<string, unknown>>; ready: boolean; fns: Set<(s: QuerySnapshot) => void> }

let client: SupabaseClient | null | undefined;
/** The one Supabase connection (keeps you signed in on this device), or null when not set up. */
export function supabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  client = url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } }) : null;
  return client;
}

/** The studio data, once signed in (everything is private: the database only answers signed-in members). */
export function supabaseDb(): Db | null {
  const sb = supabase();
  if (!sb) return null;
  const watches = new Map<string, Watch>();

  const emit = (w: Watch): void => {
    if (!w.ready) return;
    const snap: QuerySnapshot = { docs: [...w.docs].map(([id, d]) => ({ id, data: () => d })) };
    w.fns.forEach(f => f(snap));
  };

  // One live channel for the whole table; each change is routed to its collection.
  sb.channel('studio_docs_live')
    .on('postgres_changes', { event: '*', schema: 'public', table: TABLE }, p => {
      const row = (p.eventType === 'DELETE' ? p.old : p.new) as Partial<Row>;
      const w = row.collection ? watches.get(row.collection) : undefined;
      if (!w || !row.id) return;
      if (p.eventType === 'DELETE') w.docs.delete(row.id);
      else w.docs.set(row.id, (row.data as Record<string, unknown>) || {});
      emit(w);
    })
    .subscribe();

  const doc = (path: string): DocRef => {
    const [collection, ...rest] = path.split('/');
    const id = rest.join('/');
    return {
      async set(data: unknown) {
        const { error } = await sb.from(TABLE).upsert({ collection, id, data, updated_at: new Date().toISOString() });
        if (error) throw error;
        // Show our own change at once, without waiting for the live update.
        const w = watches.get(collection);
        if (w) { w.docs.set(id, data as Record<string, unknown>); emit(w); }
      },
      async delete() {
        const { error } = await sb.from(TABLE).delete().match({ collection, id });
        if (error) throw error;
        const w = watches.get(collection);
        if (w) { w.docs.delete(id); emit(w); }
      },
    };
  };

  const collection = (name: string): CollectionRef => ({
    onSnapshot(next, onError) {
      let w = watches.get(name);
      if (!w) {
        const nw: Watch = { docs: new Map(), ready: false, fns: new Set() };
        watches.set(name, nw);
        w = nw;
        void sb.from(TABLE).select('id,data').eq('collection', name).then(({ data, error }) => {
          if (error) { onError?.(error); return; }
          for (const r of (data || []) as Pick<Row, 'id' | 'data'>[]) if (!nw.docs.has(r.id)) nw.docs.set(r.id, r.data || {});
          nw.ready = true;
          emit(nw);
        });
      }
      w.fns.add(next);
      emit(w);
      const ww = w;
      return () => { ww.fns.delete(next); };
    },
  });

  return { doc, collection };
}
