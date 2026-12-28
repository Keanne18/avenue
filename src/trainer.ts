/* Class Trainer: the studio's study app (avenue-trainer.html), shown inside Studio HQ.

   Where the file lives: NOT in the website's code (the code is public on GitHub, and the site is plain files
   with no server of its own). It is kept in the private "attachments" storage on Supabase, which only hands it
   to a signed-in owner, admin or staff member (supabase/attachments.sql). Signed out, there is nothing to get.

   How it shows: in a same-origin frame filling the page, with its own styles, bottom menu and # links untouched.
   Only its colours are swapped for the HQ's, and it follows the HQ's Light / Dark / Auto setting.

   Progress: the trainer saves to localStorage "ave27" on this device. The HQ also keeps a copy per person in the
   database (studio_docs, collection "trainer", id = your email), so progress follows you between devices. */
import { supabase } from './supabase';

const BUCKET = 'attachments', PATH = 'pages/avenue-trainer.html';
const KEY = 'ave27', KEY_AT = 'ave27-at', KEY_WHO = 'ave27-who';

export interface Progress { data: unknown; at: number }
export interface TrainerDeps {
  host: HTMLElement;                                   // the page section the trainer fills
  canManage: () => boolean;                            // owners and admins can add or replace the file
  me: () => string;                                    // signed-in email, lowercase
  toast: (t: string) => void;
  saveRemote: (p: Progress) => Promise<boolean>;       // keep my progress in the database
}

/** Offline preview only (no database). */
type W = { __trainerHtml?: string };
const w = window as unknown as W;

let deps: TrainerDeps;
let html: string | undefined;                          // the trainer page, once fetched
let frame: HTMLIFrameElement | null = null;
let remote: Progress | null = null, remoteIn = false;
const waiting: (() => void)[] = [];
let timer = 0;

/* ---------- the HQ's colours (pink is a step deeper in light mode so white writing on it stays easy to read), laid over the trainer's own (its layout and content stay as they are) ---------- */
const LOOK = `
:root{--sky:light-dark(#F6F6F4,#0E0E10);--pink:light-dark(#C93A8C,#F06BBE);--card:light-dark(#FFFFFF,#18181B);--ink:light-dark(#141414,#F2F2EF);
 --on:light-dark(#fff,#141414);--soft:light-dark(#63666C,#A2A5AC);--line:light-dark(#E6E6E2,#2A2A30);--hot:light-dark(#B8257E,#F38FCB);--ok:light-dark(#1E7F4F,#6FE0A0)}
h1,.lead,#cinfo,#faq h2{color:var(--ink)!important}
.box,.week button,.flip:not(.back){border:1px solid var(--line);box-shadow:light-dark(0 1px 2px rgba(20,20,20,.05),0 1px 2px rgba(0,0,0,.4))}
nav{box-shadow:0 -8px 20px -14px rgba(0,0,0,.3)}`;
function themed(src: string): string {
  const head = '<meta name="robots" content="noindex, nofollow">';
  const tail = `<style id="hq-look">${LOOK}</style>`;
  let out = /<\/head>/i.test(src) ? src.replace(/<\/head>/i, head + '</head>') : head + src;
  out = /<\/body>/i.test(out) ? out.replace(/<\/body>(?![\s\S]*<\/body>)/i, tail + '</body>') : out + tail;
  return out;
}
/** Light / Dark / Auto, the same as the HQ. */
function applyTheme(): void {
  const root = frame?.contentDocument?.documentElement;
  if (!root) return;
  const t = document.documentElement.dataset.theme;
  if (t) root.dataset.theme = t; else delete root.dataset.theme;
}

/* ---------- the file ---------- */
async function fetchHtml(): Promise<string | null> {
  const sb = supabase();
  if (!sb) return w.__trainerHtml ?? null;
  const { data, error } = await sb.storage.from(BUCKET).download(PATH);
  if (error || !data) return null;
  return data.text();
}
/** Add or replace the trainer file (owners and admins). Returns '' when done, or what went wrong. */
export async function uploadTrainer(file: File): Promise<string> {
  if (!/\.html?$/i.test(file.name) && file.type !== 'text/html') return 'Pick the trainer’s .html file';
  if (file.size > 2 * 1024 * 1024) return 'That file is over 2 MB – is it the right one?';
  const text = await file.text();
  if (!/<html[\s>]/i.test(text)) return 'That doesn’t look like a web page (.html) file';
  const sb = supabase();
  if (!sb) w.__trainerHtml = text;
  else {
    // stored as plain text: it is only ever read back by the HQ, never opened straight from storage
    const { error } = await sb.storage.from(BUCKET).upload(PATH, new Blob([text], { type: 'text/plain;charset=utf-8' }), { upsert: true, contentType: 'text/plain;charset=utf-8' });
    if (error) {
      return /bucket not found/i.test(error.message) ? 'File storage isn’t switched on – run supabase/attachments.sql in Supabase'
        : /row-level|permission|unauthori[sz]ed/i.test(error.message) ? 'You don’t have permission to change the trainer'
        : 'Could not upload the file – try again';
    }
  }
  html = text;
  if (frame) { frame.remove(); frame = null; }
  return '';
}
const picker = (): HTMLInputElement => {
  const i = document.createElement('input');
  i.type = 'file'; i.accept = '.html,.htm,text/html';
  i.onchange = async () => {
    const f = i.files?.[0];
    if (!f) return;
    deps.toast('Uploading the trainer…');
    const err = await uploadTrainer(f);
    deps.toast(err || 'Class Trainer updated ✨');
    if (!err && !deps.host.classList.contains('hide')) void showTrainer();
  };
  return i;
};
/** Open the file picker to add or replace the trainer (owners and admins). */
export function pickTrainerFile(): void { if (deps.canManage()) picker().click(); }

/* ---------- progress: this device + my copy in the database ---------- */
function readLocal(): Progress {
  try {
    if ((localStorage.getItem(KEY_WHO) || '') !== deps.me()) return { data: null, at: 0 }; // someone else's, on a shared device
    return { data: JSON.parse(localStorage.getItem(KEY) || 'null'), at: +(localStorage.getItem(KEY_AT) || 0) };
  } catch { return { data: null, at: 0 }; }
}
type P = { done?: Record<string, number> } & Record<string, unknown>;
/** The newer copy wins, but a day that's been ticked off stays ticked off (best score kept). */
function merge(a: Progress, b: Progress | null): Progress {
  if (!b?.data) return a;
  if (!a.data) return b;
  const [n, o] = (b.at > a.at ? [b, a] : [a, b]) as [Progress, Progress];
  const nd = n.data as P, od = o.data as P, done: Record<string, number> = { ...(od.done || {}) };
  for (const [k, v] of Object.entries(nd.done || {})) done[k] = Math.max(+v || 0, +done[k] || 0);
  return { data: { ...nd, done }, at: n.at };
}
function syncIn(): void {
  const local = readLocal(), m = merge(local, remote);
  try {
    if (m.data) localStorage.setItem(KEY, JSON.stringify(m.data)); else localStorage.removeItem(KEY);
    localStorage.setItem(KEY_AT, String(m.at || 0));
    localStorage.setItem(KEY_WHO, deps.me());
  } catch { /* storage blocked: the trainer still works for this visit */ }
}
async function pushOut(): Promise<void> {
  clearTimeout(timer); timer = 0;
  const p = readLocal();
  if (!p.data || (remote && remote.at >= p.at)) return;
  if (await deps.saveRemote(p)) remote = p;
}
/** My copy from the database (called whenever it loads or changes). */
export function setRemote(p: Progress | null): void {
  remote = p && p.data ? p : null;
  remoteIn = true;
  waiting.splice(0).forEach(f => f());
}
const waitRemote = (ms: number): Promise<void> => new Promise(res => { if (remoteIn) res(); else { waiting.push(res); setTimeout(res, ms); } });

/* ---------- the page ---------- */
function missingHTML(): string {
  return deps.canManage()
    ? `<div class="trn-empty"><span aria-hidden="true">🎓</span><h2>Add the Class Trainer</h2>
       <p>Pick the <b>avenue-trainer.html</b> file from your computer. It’s kept in the HQ’s private storage, so only signed-in owners, admins and staff can open it.</p>
       <button type="button" class="pri" data-trn-up>Choose the file</button></div>`
    : `<div class="trn-empty"><span aria-hidden="true">🎓</span><h2>The Class Trainer isn’t set up yet</h2><p>Ask the owner or an admin to add it.</p></div>`;
}
/** Show the trainer (it keeps its place if you go to another page and come back). */
let busy: Promise<void> | null = null;
export function showTrainer(): Promise<void> {
  if (frame) { applyTheme(); return Promise.resolve(); }
  return (busy ??= open().finally(() => { busy = null; }));
}
async function open(): Promise<void> {
  deps.host.innerHTML = '<div class="trn-empty"><span aria-hidden="true">🎓</span><p>Opening the Class Trainer…</p></div>';
  if (html === undefined) html = (await fetchHtml()) ?? undefined; // not there (or not allowed): try again next time
  if (!html) { deps.host.innerHTML = missingHTML(); return; }
  await waitRemote(3000);
  syncIn();
  const f = document.createElement('iframe');
  f.title = 'Class Trainer';
  f.className = 'trn-frame';
  f.src = URL.createObjectURL(new Blob([themed(html)], { type: 'text/html' }));
  f.addEventListener('load', applyTheme);
  frame = f;
  deps.host.replaceChildren(f);
}

export function initTrainer(d: TrainerDeps): void {
  deps = d;
  d.host.addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-trn-up]')) pickTrainerFile(); });
  // follow the HQ's Light / Dark / Auto button
  new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  // the trainer (in its frame) saved: note when, and copy it to the database a moment later
  addEventListener('storage', e => {
    if (e.key !== KEY || e.storageArea !== localStorage) return;
    try { localStorage.setItem(KEY_AT, String(Date.now())); localStorage.setItem(KEY_WHO, deps.me()); } catch { /* blocked */ }
    clearTimeout(timer); timer = window.setTimeout(() => void pushOut(), 2500);
  });
  const flush = (): void => { if (timer) void pushOut(); };
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
}
