/* Files attached to a comms event (to attach when the email goes out in DSP).
   The files live in a private Supabase Storage bucket, "attachments" (supabase/attachments.sql);
   the event only keeps a small list of them. Only owners, admins and staff can upload or download. */
import { supabase } from './supabase';

export interface Att { path: string; name: string; size: number; type: string; at: string; thumb?: string }

const BUCKET = 'attachments';
export const MAX_MB = 25;

/** Offline preview only: files stay in this tab. */
const local = new Map<string, string>();

/* ---- thumbnails: a tiny JPEG (about 5–15 KB) made on this device, kept with the event ---- */
const THUMB = 200;
/** Thumbnails made this session for files saved before thumbnails existed (path → data URL). */
export const thumbCache = new Map<string, string>();
const isPic = (a: Pick<Att, 'name' | 'type'>): boolean =>
  /^image\/(png|jpe?g|gif|webp|bmp)$/.test(a.type) || /\.(png|jpe?g|gif|webp|bmp)$/i.test(a.name);
export async function makeThumb(src: Blob): Promise<string> {
  try {
    const bmp = await createImageBitmap(src);
    const k = Math.min(1, THUMB / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const x = c.getContext('2d');
    if (!x) return '';
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); // see-through PNGs get a white background
    x.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    return c.toDataURL('image/jpeg', 0.72);
  } catch { return ''; }
}
/** The thumbnail for a picture, making it once if it doesn't have one yet ('' for other files). */
export async function thumbOf(a: Att): Promise<string> {
  if (a.thumb) return a.thumb;
  if (!isPic(a)) return '';
  const got = thumbCache.get(a.path);
  if (got !== undefined) return got;
  thumbCache.set(a.path, ''); // only try once
  const url = await attLink(a, false);
  if (!url) return '';
  try {
    const t = await makeThumb(await (await fetch(url)).blob());
    thumbCache.set(a.path, t);
    return t;
  } catch { return ''; }
}

/* ---- view links: fetched together, kept for a few minutes ---- */
const links = new Map<string, { url: string; until: number }>();
/** Get view links for several files in one go (so opening them later is instant). */
export async function warmLinks(list: Att[]): Promise<void> {
  const sb = supabase();
  const need = list.map(a => a.path).filter(p => (links.get(p)?.until ?? 0) <= Date.now());
  if (!sb || !need.length) return;
  const { data } = await sb.storage.from(BUCKET).createSignedUrls(need, 1800);
  for (const d of data || []) if (d.path && d.signedUrl) links.set(d.path, { url: d.signedUrl, until: Date.now() + 25 * 60e3 });
}

/** Upload one file. Returns its entry, or an error message. */
export async function uploadAtt(file: File): Promise<Att | string> {
  if (file.size > MAX_MB * 1024 * 1024) return `${file.name} is over ${MAX_MB} MB`;
  const safe = file.name.replace(/[^\w.\- ()]+/g, '_').replace(/\s+/g, ' ').trim().slice(-120) || 'file';
  const path = `comms/${crypto.randomUUID()}/${safe}`;
  const att: Att = { path, name: file.name, size: file.size, type: file.type || '', at: new Date().toISOString() };
  if (isPic(att)) { const t = await makeThumb(file); if (t) att.thumb = t; }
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

/** A short-lived link to the file: to download it under its own name, or (download = false) to view it. */
export async function attLink(a: Att, download = true): Promise<string> {
  const sb = supabase();
  if (!sb) return local.get(a.path) || '';
  if (!download) { const c = links.get(a.path); if (c && c.until > Date.now()) return c.url; }
  const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(a.path, 1800, download ? { download: a.name } : undefined);
  if (!error && !download) links.set(a.path, { url: data.signedUrl, until: Date.now() + 25 * 60e3 });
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

/** How the viewer can show a file. */
export function viewKind(a: Pick<Att, 'name' | 'type'>): 'image' | 'pdf' | 'video' | 'audio' | 'text' | 'none' {
  const n = a.name.toLowerCase(), t = a.type;
  if ((t.startsWith('image/') && !/heic|tiff/.test(t)) || /\.(png|jpe?g|gif|webp|svg|bmp)$/.test(n)) return 'image';
  if (t === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
  if (t.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/.test(n)) return 'video';
  if (t.startsWith('audio/') || /\.(mp3|m4a|wav|ogg)$/.test(n)) return 'audio';
  if (t.startsWith('text/') || /\.(txt|csv)$/.test(n)) return 'text';
  return 'none';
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
