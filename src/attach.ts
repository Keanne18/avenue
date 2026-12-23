/* Files attached to a comms event (to attach when the email goes out in DSP).
   The files live in a private Supabase Storage bucket, "attachments" (supabase/attachments.sql);
   the event only keeps a small list of them. Only owners, admins and staff can upload or download. */
import { supabase } from './supabase';

export interface Att { path: string; name: string; size: number; type: string; at: string }

const BUCKET = 'attachments';
export const MAX_MB = 25;

/** Offline preview only: files stay in this tab. */
const local = new Map<string, string>();

/** Upload one file. Returns its entry, or an error message. */
export async function uploadAtt(file: File): Promise<Att | string> {
  if (file.size > MAX_MB * 1024 * 1024) return `${file.name} is over ${MAX_MB} MB`;
  const safe = file.name.replace(/[^\w.\- ()]+/g, '_').replace(/\s+/g, ' ').trim().slice(-120) || 'file';
  const path = `comms/${crypto.randomUUID()}/${safe}`;
  const att: Att = { path, name: file.name, size: file.size, type: file.type || '', at: new Date().toISOString() };
  const sb = supabase();
  if (!sb) { local.set(path, URL.createObjectURL(file)); return att; }
  const { error } = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (error) {
    return /bucket not found/i.test(error.message) ? 'Attachments aren’t switched on yet – run supabase/attachments.sql in Supabase'
      : /row-level security|unauthori[sz]ed|permission/i.test(error.message) ? 'You don’t have permission to attach files'
      : `Could not upload ${file.name}`;
  }
  return att;
}

/** A short-lived link that downloads the file under its own name. */
export async function attLink(a: Att): Promise<string> {
  const sb = supabase();
  if (!sb) return local.get(a.path) || '';
  const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(a.path, 600, { download: a.name });
  return error ? '' : data.signedUrl;
}

/** Remove files for good (quietly; a leftover file does no harm). */
export async function removeAtts(paths: string[]): Promise<void> {
  if (!paths.length) return;
  const sb = supabase();
  if (!sb) { for (const p of paths) { const u = local.get(p); if (u) URL.revokeObjectURL(u); local.delete(p); } return; }
  await sb.storage.from(BUCKET).remove(paths).catch(() => undefined);
}

export function fileSize(n: number): string {
  return n < 1024 ? n + ' B' : n < 1024 * 1024 ? Math.round(n / 1024) + ' KB' : (n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0) + ' MB';
}

/** A little emoji for the kind of file. */
export function fileIcon(a: Pick<Att, 'name' | 'type'>): string {
  const n = a.name.toLowerCase(), t = a.type;
  if (t.startsWith('image/') || /\.(png|jpe?g|gif|webp|heic|svg)$/.test(n)) return '🖼️';
  if (t === 'application/pdf' || n.endsWith('.pdf')) return '📕';
  if (/\.(docx?|pages|rtf|txt)$/.test(n)) return '📘';
  if (/\.(xlsx?|csv|numbers)$/.test(n)) return '📗';
  if (/\.(pptx?|key)$/.test(n)) return '📙';
  if (t.startsWith('video/') || /\.(mp4|mov|m4v)$/.test(n)) return '🎬';
  if (t.startsWith('audio/') || /\.(mp3|m4a|wav)$/.test(n)) return '🎵';
  if (/\.(zip|rar|7z)$/.test(n)) return '🗜️';
  return '📄';
}
