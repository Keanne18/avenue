import './style.css';
import type {
  Booking, CalEvent, CalItem, Calendar, Comm, CommTextField, Db, DoneKind, DragState, ExportDetail,
  FormState, HotState, Kind, Label, LinkItem, Marker, Teacher, Template, View,
} from './types';
import {
  $, $$, addD, closest, diffD, esc, fld, fmtT, fromMin, nice, pad, parse, short, toMin, uid, ymd,
} from './utils';
import {
  BASE, DEFAULT_LABELS, DONE_KINDS, H0, H1, HOL, STUDIO_CLOSE, KC, KF, KINDS, KL, LESSON_LENGTHS, PAL, PX, STATIC_LINKS, SWATCHES, TODAY, holMap,
} from './constants';
import { TOOLS, icon, toolOf } from './tools';
import { readSheet, toDate } from './sheet';
import { supabaseDb } from './supabase';
import { listPeople, listNotifs, sendNotifs, markRead, clearNotifs, pruneNotifs, watchNotifs, type Notif, type NewNotif, type NKind, type Person } from './notify';
import { enableMentions, mentionedIn, mentionHTML, snippet } from './mention';
import { signIn, signOut, changePassword, listMembers, updateMember, callFn, ROLE_INFO, type Member, type Role } from './auth';
import { initSophie } from './sophie';
import { holScene, celebOf, celebIcon } from './holidays';
import { uploadAtt, attLink, removeAtts, fileSize, fileIcon, viewKind, thumbOf, thumbCache, warmLinks, MAX_MB, type Att } from './attach';
import { keepDeleted, listDeleted, dropDeleted, pruneDeleted, KEEP_DAYS, type Deleted } from './trash';
import { initPickers } from './pickers';
import { initVault, showVault, leaveVault, VAULT_QUIPS } from './vault';
import { initTrainer, showTrainer, setRemote, pickTrainerFile, type Progress } from './trainer';
import { type Task, type LogRange, urgency, heat, initTaskCard, openTaskCard, refreshTaskCard, doneLogHTML } from './taskx';

/* ---------- state ---------- */
let comms: Comm[] = [], tpls: Template[] = [], links: LinkItem[] = [], cals: Calendar[] = [];
let events: CalEvent[] = [], bookings: Booking[] = [], teachers: Teacher[] = [], labels: Label[] = [];
let db: Db | null = null, loaded = false;
let cur = TODAY, view: View = 'month', miniYm = TODAY.slice(0, 7), route = 'home';
let notes: Record<string, string> = {}, rGroup = '';
interface TGroup { id: string; name: string; color: string; order: number }
let tasks: Task[] = [], groups: TGroup[] = [], pending: Task[] = [], logRange: LogRange = 'week';
let editing: Comm | null = null, form: FormState | null = null, drag: DragState | null = null;
type SortKey = 'id' | 'title' | 'eventDate' | 'sendDate' | 'audience' | 'status';
let sortK: SortKey = 'eventDate';
let weekScrolled = false;

let vis: Record<string, boolean> = {};
try { vis = JSON.parse(localStorage.getItem('hq-vis') || '{}'); } catch { /* keep defaults */ }
const shown = (k: string): boolean => vis[k] !== false;
/** Colours picked from a calendar's ⋮ menu for the built-in calendars (yours keep theirs on the calendar itself). */
let calColors: Record<string, string> = {};
try { calColors = JSON.parse(localStorage.getItem('hq-calcolors') || '{}'); } catch { /* keep defaults */ }
const BASE_C: Record<string, string> = { ...Object.fromEntries(BASE.map(([k, , c]) => [k, c])), hol: '#E9A8C5' };
/** The colour a sidebar calendar (or task type "k:send") shows in. */
const calCol = (k: string): string => calColors[k] || (k.startsWith('k:') ? KC[k.slice(2) as Kind] : BASE_C[k]) || calOf(k)?.color || '#1A9FDB';
/** Colour for a comms marker kind: the event uses the "Event Comms" colour, each task type its own. */
const kc = (k: Kind): string => (k === 'ev' ? calCol('comms') : calCol('k:' + k));
const setVis = (k: string, v: boolean): void => {
  vis[k] = v;
  try { localStorage.setItem('hq-vis', JSON.stringify(vis)); } catch { /* storage blocked */ }
};

let toastTimer: number | undefined;
const toast = (t: string): void => {
  const e = $('#toast');
  e.textContent = t;
  e.classList.remove('hide');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => e.classList.add('hide'), 2600);
};
const copy = (t: string): void => {
  navigator.clipboard?.writeText(t).then(() => toast('Copied!'), () => toast('Copy blocked – select the text and copy it'));
};
/** A–Z, ignoring capitals and accents, with numbers in number order ("Studio 2" before "Studio 10"). */
const az = (a: string, b: string): number => a.localeCompare(b, 'en-AU', { sensitivity: 'base', numeric: true });
const teacherOf = (id?: string): Teacher | undefined => teachers.find(t => t.id === id);
/** Studio hire: someone from outside renting a studio (booked by staff; no teacher or student). */
const HIRE_C = '#E39B3B';
const isHire = (b?: { kind?: string }): boolean => b?.kind === 'hire';
/** [main, detail] for a booking: ["Sarah T", "Mia"] or ["Studio hire", "Jane Smith"]. */
const bookingParts = (b: Booking): [string, string] => isHire(b)
  ? ['Studio hire', b.hirer || 'Someone']
  : [teacherOf(b.teacher)?.name || b.teacherName || 'Teacher', b.student || 'Private lesson'];
const bookingTitle = (b: Booking): string => bookingParts(b).join(' · ');
const bookingCol = (b: Booking): string => (isHire(b) ? HIRE_C : teacherOf(b.teacher)?.color || '#5FA8A0');

/* ---------- who's signed in, and what their role lets them do ----------
   (the database enforces the same rules; this just hides what they can't use) */
let me: Member = { email: '', name: '', role: 'owner', teacher_id: null, active: true };
const isAdmin = (): boolean => me.role === 'owner' || me.role === 'admin';
const isStaff = (): boolean => me.role !== 'teacher';
const ownLesson = (b?: { teacher?: string }): boolean => !!b && !!me.teacher_id && b.teacher === me.teacher_id;
/** May this person change this calendar item? Teachers: only their own lessons. */
const canEditItem = (src: string, id?: string): boolean =>
  src !== 'h' && (isStaff() || (src === 'b' && ownLesson(bookings.find(b => b.id === id))));
// Notifications & @mentions (declared early: the calendar draws before they load)
let people: Person[] = [], notifs: Notif[] = [], notifOn = false;
const REM_SEEN = 'hq-remind-seen', REM_TOAST = 'hq-remind-toast';
// Users page lists (declared early: the page can open straight onto #users)
let members: Member[] = [], uArm = '', uEdit = '', uOpen = '';
const ROLES: Role[] = ['owner', 'admin', 'staff', 'teacher'];
const roleOpts = (sel: Role): string => ROLES.map(r => `<option value="${r}"${r === sel ? ' selected' : ''}>${ROLE_INFO[r][0]}</option>`).join('');
const teacherOpts = (sel?: string | null): string => '<option value="">Which teacher is this?</option>'
  + teachers.map(t => `<option value="${esc(t.id)}"${t.id === sel ? ' selected' : ''}>${esc(t.name)}</option>`).join('');
/** Pages each role can open. */
const canSee = (view: string): boolean =>
  view === 'users' ? me.role === 'owner' : view === 'vault' ? isAdmin() : view === 'home' || view === 'calendar' ? true : isStaff();
const calOf = (id?: string): Calendar | undefined => cals.find(c => c.id === id);
/** The calendar a sub-calendar sits under, if that calendar still exists. */
const parentOf = (c?: Calendar): string => {
  const p = c?.parent;
  return p && (BASE.some(b => b[0] === p) || cals.some(x => x.id === p && !x.parent)) ? p : '';
};
/** Calendars that can have sub-calendars: the built-in ones and your own main calendars, A–Z. */
const parentChoices = (): [string, string][] =>
  [...BASE.map(([k, n]): [string, string] => [k, n]), ...cals.filter(c => !parentOf(c)).map((c): [string, string] => [c.id, c.name])].sort((a, b) => az(a[1], b[1]));
/** A calendar plus the ones directly above or below it (they show and hide together). */
const calFamily = (k: string): string[] => {
  const kids = [...(k === 'tasks' ? KINDS.slice(1).map(x => 'k:' + x[0]) : []), ...cals.filter(c => parentOf(c) === k).map(c => c.id)];
  const up = k.startsWith('k:') ? 'tasks' : parentOf(calOf(k));
  return [k, ...kids, ...(up ? [up] : [])];
};
const labelOf = (id?: string): Label | undefined => (id ? labels.find(l => l.id === id) : undefined);
/** Studio bookings have their own labels ("b"); calendar events and comms share the others ("e"). */
type LabelScope = 'e' | 'b';
const scopeOf = (l: Label): LabelScope => (l.scope === 'b' ? 'b' : 'e');
const labelsFor = (sc: LabelScope): Label[] => labels.filter(l => scopeOf(l) === sc);
/** A label only counts on an item of its own kind (an event never shows a booking label, and back). */
const labelIn = (sc: LabelScope, id?: string): Label | undefined => { const l = labelOf(id); return l && scopeOf(l) === sc ? l : undefined; };
/** False when the item's colour label is switched off in the sidebar. */
const hideOv = (sel: string): void => $(sel).classList.add('hide');
const showOv = (sel: string): void => $(sel).classList.remove('hide');

/* ---------- items ---------- */
function markers(): Marker[] {
  const out: Marker[] = [];
  for (const c of comms) {
    if (c.eventDate) {
      let d = c.eventDate;
      const end = c.eventEnd && c.eventEnd > d ? c.eventEnd : d;
      for (let i = 0; d <= end && i < 40; i++) { out.push({ d, k: 'ev', c }); d = addD(d, 1); }
    }
    for (const [k, , f] of KINDS.slice(1)) {
      const d = c[f];
      if (d) out.push({ d, k, c });
    }
  }
  return out;
}
const isDone = (m: Marker): boolean => !!m.c.done?.[m.k];

function items(): CalItem[] {
  const out: CalItem[] = [];
  if (shown('hol')) for (const [d, n] of HOL) out.push({ src: 'h', d, allDay: true, title: n, color: calCol('hol') });
  for (const m of markers()) {
    const cal = m.k === 'ev' ? 'comms' : 'tasks';
    if (!shown(cal) || (cal === 'tasks' && !shown('k:' + m.k))) continue;
    const lab = labelIn('e', m.c.label);
    // The event itself takes its label colour; its email/BAND tasks keep their own colour and show a label dot.
    out.push({ src: 'm', id: m.c.id, k: m.k, d: m.d, allDay: true, title: (m.k === 'ev' ? '★ ' : KL[m.k] + ' – ') + m.c.title,
      color: m.k === 'ev' && lab ? lab.color : kc(m.k), dot: m.k !== 'ev' ? lab?.color : undefined, done: isDone(m) });
  }
  if (shown('bookings')) for (const b of bookings) {
    const t = teacherOf(b.teacher);
    out.push({
      src: 'b', id: b.id, d: b.date, allDay: false, start: b.start, end: b.end,
      title: bookingTitle(b),
      sub: b.studio, color: labelIn('b', b.label)?.color || (isHire(b) ? HIRE_C : calColors.bookings || t?.color || BASE_C.bookings), done: b.status === 'Cancelled', tent: b.status === 'Tentative',
    });
  }
  for (const e of events) {
    const c = calOf(e.cal), up = parentOf(c);
    if (!shown(e.cal) || (up && !shown(up))) continue;
    let d = e.date;
    const end = e.endDate && e.endDate > d ? e.endDate : d;
    for (let i = 0; d <= end && i < 60; i++) {
      out.push({ src: 'e', id: e.id, d, allDay: !!e.allDay || !e.start, start: e.start, end: e.end, title: e.title, color: labelIn('e', e.label)?.color || c?.color || '#1A9FDB' });
      d = addD(d, 1);
    }
  }
  return out;
}
const dragAttr = (x: CalItem): string =>
  !canEditItem(x.src, x.id) ? '' : ` draggable="true" data-drag="${esc(JSON.stringify({ s: x.src, id: x.id, k: x.k || '', d: x.d }))}"`;
const openAttr = (x: CalItem): string => (x.src === 'h' ? '' : ` data-o="${x.src}|${esc(x.id)}"`);
function chip(x: CalItem): string {
  return `<button class="ev" style="--c:${esc(x.color)}"${openAttr(x)}${dragAttr(x)} title="${esc(x.title + (x.start ? ' ' + fmtT(x.start) + '–' + fmtT(x.end) : ''))}"${x.done ? ' data-done' : ''}>${x.dot ? `<i class="ldot" style="background:${esc(x.dot)}"></i>` : ''}<span${x.done ? ' style="text-decoration:line-through;opacity:.6"' : ''}>${x.start && !x.allDay ? esc(fmtT(x.start)) + ' ' : ''}${esc(x.title)}</span></button>`;
}

/* ---------- sidebar ---------- */
function renderSide(): void {
  const [y, m] = miniYm.split('-').map(Number);
  const f = new Date(y, m - 1, 1);
  $('#miniL').textContent = f.toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });
  const st = new Date(f);
  st.setDate(1 - ((f.getDay() + 6) % 7));
  let h = 'MTWTFSS'.split('').map(d => `<span>${d}</span>`).join('');
  for (let i = 0; i < 42; i++) {
    const d = new Date(st);
    d.setDate(st.getDate() + i);
    const s = ymd(d);
    h += `<button data-mini="${s}" class="${d.getMonth() !== m - 1 ? 'o' : ''} ${s === TODAY ? 't' : ''} ${s === cur ? 's' : ''}">${d.getDate()}</button>`;
  }
  $('#mini').innerHTML = h;
  const row = (k: string, name: string, color: string, extra = '', cls = ''): string =>
    `<label class="${cls}${calMenuFor === k ? ' menu-on' : ''}" style="--c:${esc(color)}"><input type="checkbox" data-vis="${esc(k)}" ${shown(k) ? 'checked' : ''}><span>${esc(name)}</span>${extra}<button type="button" class="cdots" data-calmenu="${esc(k)}" aria-label="Options for ${esc(name)}" title="Options for ${esc(name)}">⋮</button></label>`;
  // A–Z: the built-in calendars and your own ones together (sub-rows stay under their calendar)
  const kids = (k: string): string => cals.filter(c => parentOf(c) === k).map(c => row(c.id, c.name, c.color, '', 'sub')).join('');
  const mine: [string, string][] = [
    ...BASE.filter(([k]) => isStaff() || k === 'bookings').map(([k, n]): [string, string] => [n, row(k, n, calCol(k))
      + (k === 'tasks' ? KINDS.slice(1).map(([kk, l]) => row('k:' + kk, l, calCol('k:' + kk), '', 'sub')).join('') : '')
      + kids(k)
      + (k === 'bookings' && isAdmin() ? `<button class="lnk" id="openTeachers">Manage teachers & rates (${teachers.length})</button>` : '')]),
    ...cals.filter(c => !parentOf(c)).map((c): [string, string] => [c.name, row(c.id, c.name, c.color) + kids(c.id)]),
  ];
  $('#myCals').innerHTML = mine.sort((a, b) => az(a[0], b[0])).map(x => x[1]).join('');
  $('#otherCals').innerHTML = row('hol', 'NSW Public Holidays', calCol('hol'));
  if (calMenuFor) renderCalMenu();
}

/* ---------- calendar ⋮ menu: display this only, colour, rename, delete ---------- */
let calMenuFor = '', calMenuArm = false;
const allCalKeys = (): string[] => [...BASE.map(b => b[0]), ...KINDS.slice(1).map(k => 'k:' + k[0]), ...cals.map(c => c.id), 'hol'];
const calName = (k: string): string =>
  BASE.find(b => b[0] === k)?.[1] || (k.startsWith('k:') ? KL[k.slice(2) as Kind] : '') || calOf(k)?.name || (k === 'hol' ? 'NSW Public Holidays' : k);
function renderCalMenu(): void {
  const m = $('#calMenu'), k = calMenuFor;
  const own = calOf(k), col = calCol(k).toLowerCase();
  const custom = !SWATCHES.some(c => c.toLowerCase() === col);
  const fam = calFamily(k), others = allCalKeys().filter(x => !fam.includes(x));
  const onlyThis = others.every(x => !shown(x));
  const canParent = !k.startsWith('k:') && k !== 'hol' && !parentOf(own);
  const hasKids = cals.some(c => parentOf(c) === k);
  m.innerHTML = `<div class="cm-h"><i style="background:${esc(calCol(k))}"></i><b>${esc(calName(k))}</b><button type="button" class="cm-x" data-cmx aria-label="Close">✕</button></div>
   <button type="button" class="cm-it" data-cmonly>${onlyThis ? 'Show all calendars' : 'Display this only'}</button>
   ${canParent ? '<button type="button" class="cm-it" data-cmsub>Add a sub-calendar</button>' : ''}
   ${own ? `<label class="cm-ren"><span>Name</span><input data-cmname value="${esc(own.name)}" maxlength="60" aria-label="Calendar name"></label>` : ''}
   ${own && !hasKids ? `<label class="cm-ren"><span>Under</span><select data-cmparent aria-label="Put this calendar under">${parentOpts(own.id, parentOf(own))}</select></label>` : ''}
   ${own ? `<button type="button" class="cm-it cm-del" data-cmdel>${calMenuArm ? 'Tap again to delete “' + esc(own.name) + '”' : 'Delete calendar'}</button>` : ''}
   <div class="cm-sep"></div>
   ${k === 'tasks' ? '<p class="cm-note">Colours all email &amp; BAND task types</p>' : ''}
   <div class="cm-sw">${SWATCHES.map(c => `<button type="button" class="${c.toLowerCase() === col ? 'on' : ''}" style="--c:${c}" data-cmc="${c}" aria-label="Colour ${c}" title="${c}"></button>`).join('')}
    ${custom ? `<label class="cm-own on" style="--c:${esc(col)}" title="Your colour ${esc(col)} – tap to adjust"><input type="color" data-cmcustom value="${esc(/^#[0-9a-f]{6}$/.test(col) ? col : '#d77ba9')}" aria-label="Adjust your colour"></label>` : ''}
    <label class="cm-plus" title="Pick any colour"><input type="color" data-cmcustom value="${esc(/^#[0-9a-f]{6}$/.test(col) ? col : '#d77ba9')}" aria-label="Pick any colour">+</label></div>
   ${calColors[k] || (k === 'tasks' && KINDS.slice(1).some(x => calColors['k:' + x[0]])) ? '<button type="button" class="cm-reset" data-cmreset>Reset to the original colour</button>' : ''}`;
}
function openCalMenu(k: string, anchor: HTMLElement): void {
  calMenuFor = k; calMenuArm = false;
  const r = anchor.getBoundingClientRect(); // measure before the sidebar redraws
  const m = $('#calMenu');
  m.classList.remove('hide');
  renderSide(); // also draws the menu
  if (innerWidth > 600) {
    const w = m.offsetWidth, h = m.offsetHeight;
    m.style.left = Math.min(innerWidth - w - 10, r.right + 6) + 'px';
    m.style.top = Math.max(10, Math.min(innerHeight - h - 10, r.top - 8)) + 'px';
  } else { m.style.left = ''; m.style.top = ''; }
}
function closeCalMenu(): void {
  if (!calMenuFor) return;
  calMenuFor = '';
  $('#calMenu').classList.add('hide');
  renderSide();
}
async function setCalColor(k: string, c: string | null): Promise<void> {
  const own = calOf(k);
  if (own) { if (c) await save('calendars/' + own.id, { ...own, color: c }, true); return; }
  const next = { ...calColors };
  const keys = k === 'tasks' ? ['tasks', ...KINDS.slice(1).map(x => 'k:' + x[0])] : [k];
  for (const x of keys) { if (c) next[x] = c; else delete next[x]; }
  calColors = next;
  try { localStorage.setItem('hq-calcolors', JSON.stringify(next)); } catch { /* storage blocked */ }
  renderAll();
  if (db) await save('settings/calColors', { id: 'calColors', colors: next }, true);
}
document.addEventListener('click', e => {
  const dots = closest(e, '[data-calmenu]');
  if (dots?.dataset.calmenu) {
    e.preventDefault(); // don't tick the checkbox the dots sit in
    if (calMenuFor === dots.dataset.calmenu) closeCalMenu(); else openCalMenu(dots.dataset.calmenu, dots);
    return;
  }
  // composedPath: the menu may have redrawn under the click (e.g. after picking a colour)
  if (calMenuFor && !e.composedPath().includes($('#calMenu'))) closeCalMenu();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && calMenuFor) closeCalMenu(); });
$('#calMenu').addEventListener('click', e => {
  const k = calMenuFor;
  if (!k) return;
  if (closest(e, '[data-cmx]')) { closeCalMenu(); return; }
  if (closest(e, '[data-cmsub]')) { closeCalMenu(); openAddCal(k); return; }
  if (closest(e, '[data-cmonly]')) {
    const fam = calFamily(k), others = allCalKeys().filter(x => !fam.includes(x));
    const showAll = others.every(x => !shown(x));
    for (const x of allCalKeys()) setVis(x, showAll || !others.includes(x));
    renderCal(); renderCalMenu();
    toast(showAll ? 'Showing all calendars' : 'Only showing ' + calName(k));
    return;
  }
  const sw = closest(e, '[data-cmc]')?.dataset.cmc;
  if (sw) { void setCalColor(k, sw).then(renderCalMenu); return; }
  if (closest(e, '[data-cmreset]')) { void setCalColor(k, null).then(renderCalMenu); return; }
  if (closest(e, '[data-cmdel]')) {
    if (!calMenuArm) { calMenuArm = true; renderCalMenu(); setTimeout(() => { if (calMenuArm && calMenuFor === k) { calMenuArm = false; renderCalMenu(); } }, 3500); return; }
    closeCalMenu();
    if (db) db.doc('calendars/' + k).delete().then(() => toast('Calendar removed – its events are hidden'), () => toast('Could not remove'));
  }
});
$('#calMenu').addEventListener('change', e => {
  const t = e.target as HTMLInputElement, k = calMenuFor, own = calOf(k);
  if (t.matches('[data-cmcustom]')) { void setCalColor(k, t.value).then(renderCalMenu); return; }
  if (t.matches('[data-cmparent]') && own) {
    const { parent: _old, ...rest } = own, p = t.value;
    void save('calendars/' + own.id, p ? { ...rest, parent: p } : rest, true).then(() => toast(p ? 'Moved under ' + calName(p) : 'Now a main calendar'));
    return;
  }
  if (t.matches('[data-cmname]') && own && t.value.trim() && t.value.trim() !== own.name) void save('calendars/' + own.id, { ...own, name: t.value.trim() }, true);
});
$('#calMenu').addEventListener('input', e => {
  const t = e.target as HTMLInputElement;
  // live preview while the colour picker is open; saved when it closes ("change")
  if (t.matches('[data-cmcustom]')) { const l = t.parentElement!; l.style.setProperty('--c', t.value); l.classList.add('on', 'preview'); }
});
$('#calMenu').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target as HTMLElement).matches('[data-cmname]')) (e.target as HTMLInputElement).blur(); });

/* ---------- calendar views ---------- */
function weekStart(s: string): string {
  const d = parse(s);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return ymd(d);
}
/** Phone-sized screens get the touch-friendly calendar (agenda under the month, 3-day week, swipe, hold-to-move). */
const phone = (): boolean => innerWidth <= 700;
const threeDay = (): boolean => innerWidth <= 600;
function renderCal(): void {
  fld('#view').value = view;
  $('#view option[value=week]').textContent = threeDay() ? '3 days' : 'Week';
  const by: Record<string, CalItem[]> = {};
  for (const x of items()) (by[x.d] ??= []).push(x);
  if (view === 'month') renderMonth(by); else renderWeek(by, view === 'week' ? (threeDay() ? 3 : 7) : 1);
  renderSide();
}
function renderMonth(by: Record<string, CalItem[]>): void {
  const [y, m] = cur.slice(0, 7).split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  $('#mlabel').textContent = first.toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });
  const start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7));
  let h = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<div class="dow">${d}</div>`).join('');
  for (let i = 0; i < 42; i++) {
    const dt = new Date(start);
    dt.setDate(start.getDate() + i);
    const s = ymd(dt);
    if (i === 35 && dt.getMonth() !== m - 1) break;
    const list = (by[s] || []).filter(x => x.src !== 'h')
      .sort((a, b) => (a.allDay ? 0 : 1) - (b.allDay ? 0 : 1) || toMin(a.start) - toMin(b.start));
    const hol = shown('hol') && holMap[s], cel = hol ? '' : celebOf(s);
    h += `<div class="day ${dt.getMonth() !== m - 1 ? 'out' : ''} ${s === TODAY ? 'today' : ''} ${hol ? 'hol' : ''}${cel ? 'celeb' : ''} ${s === cur && phone() ? 'sel' : ''}" data-d="${s}" data-drop><div class="n"><b>${dt.getDate()}</b></div>${hol || cel ? `<div class="hl${cel ? ' cl' : ''}">${esc(hol || cel)}</div>` : ''}${list.slice(0, 4).map(chip).join('')}${list.length > 4 ? `<span class="more">+${list.length - 4} more</span>` : ''}${hol || cel ? holScene(hol || cel) : ''}</div>`;
  }
  $('#calv').innerHTML = `<div class="grid">${h}</div>${phone() ? agendaHTML(by) : ''}`;
}
/** Phones: the chosen day's events listed under the month, like the Google Calendar app. */
function agendaHTML(by: Record<string, CalItem[]>): string {
  const list = (by[cur] || []).filter(x => x.src !== 'h')
    .sort((a, b) => (a.allDay ? 0 : 1) - (b.allDay ? 0 : 1) || toMin(a.start) - toMin(b.start));
  const hol = shown('hol') && holMap[cur];
  const wd = parse(cur).toLocaleDateString('en-AU', { weekday: 'long' });
  const dm = parse(cur).toLocaleDateString('en-AU', { day: 'numeric', month: 'long' });
  return `<div class="agenda"><div class="ag-h"><div><b>${cur === TODAY ? 'Today' : esc(wd)}</b><span>${cur === TODAY ? esc(wd) + ' ' : ''}${esc(dm)}</span></div><button class="ag-add" data-agadd="${cur}">+ Add</button></div>${hol ? `<p class="ag-hol">🎉 ${esc(hol)} – public holiday</p>` : ''}${list.length ? list.map(x => `<button class="ag-it${x.done ? ' done' : ''}" style="--c:${esc(x.color)}"${openAttr(x)}${dragAttr(x)}><span class="ag-tm">${x.allDay || !x.start ? 'All day' : esc(fmtT(x.start))}${x.end && !x.allDay ? `<small>${esc(fmtT(x.end))}</small>` : ''}</span><i></i><span class="ag-n">${esc(x.title)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span></button>`).join('') : `<p class="ag-none">Nothing on – a free day ✨</p>`}</div>`;
}
/** Lays overlapping timed items side by side: sets lane and lanes on each. */
function lanes(list: CalItem[]): CalItem[] {
  const endOf = (x: CalItem) => toMin(x.end) || toMin(x.start) + 30;
  list.sort((a, b) => toMin(a.start) - toMin(b.start) || toMin(b.end) - toMin(a.end));
  let cluster: CalItem[] = [], cEnd = -1;
  const done: CalItem[] = [];
  const flush = (): void => {
    const lane: number[] = [];
    for (const x of cluster) {
      let i = 0;
      while (lane[i] !== undefined && lane[i] > toMin(x.start)) i++;
      lane[i] = endOf(x);
      x.lane = i;
    }
    for (const x of cluster) x.lanes = lane.length;
    done.push(...cluster);
    cluster = [];
  };
  for (const x of list) {
    if (toMin(x.start) >= cEnd) flush();
    cluster.push(x);
    cEnd = Math.max(cEnd, endOf(x));
  }
  flush();
  return done;
}
function renderWeek(by: Record<string, CalItem[]>, n: number): void {
  const s0 = n === 7 ? weekStart(cur) : cur;
  const last = addD(s0, n - 1);
  const days = [...Array(n)].map((_, i) => addD(s0, i));
  $('#mlabel').textContent = n === 1 ? nice(cur)
    : (parse(days[0]).getMonth() === parse(last).getMonth() ? parse(days[0]).getDate() : short(days[0])) + ' – '
      + parse(last).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
  const head = days.map(d => `<div class="${d === TODAY ? 't' : ''}">${parse(d).toLocaleDateString('en-AU', { weekday: 'short' }).toUpperCase()}<b>${parse(d).getDate()}</b></div>`).join('');
  const alld = days.map(d => {
    const l = (by[d] || []).filter(x => x.allDay);
    return `<div class="${shown('hol') && holMap[d] ? 'hol' : ''}" data-d="${d}" data-drop data-allday>${l.map(chip).join('')}</div>`;
  }).join('');
  const hrs = [...Array(H1 - H0)].map((_, i) => `<div>${i ? fmtT(fromMin((H0 + i) * 60)) : ''}</div>`).join('');
  const now = new Date(), nm = now.getHours() * 60 + now.getMinutes();
  const colsH = days.map(d => {
    const l = lanes((by[d] || []).filter(x => !x.allDay && x.start));
    const blocks = l.map(x => {
      const top = (toMin(x.start) - H0 * 60) / 60 * PX;
      const ht = Math.max(18, ((toMin(x.end) || toMin(x.start) + 30) - toMin(x.start)) / 60 * PX - 2);
      const w = 100 / (x.lanes || 1);
      return `<div class="blk ${x.done ? 'done' : ''}" style="--c:${esc(x.color)};top:${top}px;height:${ht}px;left:calc(${(x.lane || 0) * w}% + 2px);width:calc(${w}% - 4px)${x.tent ? ';border-left-style:dashed' : ''}"${openAttr(x)}${dragAttr(x)}><b>${esc(x.title)}</b>${esc(fmtT(x.start))}–${esc(fmtT(x.end))}${x.sub ? ' · ' + esc(x.sub) : ''}</div>`;
    }).join('');
    const nowLine = d === TODAY && nm > H0 * 60 && nm < H1 * 60 ? `<div class="now" style="top:${(nm - H0 * 60) / 60 * PX}px" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 1.8l2.9 6.6 7.2.7-5.4 4.8 1.6 7.1L12 17.3 5.7 21l1.6-7.1L1.9 9.1l7.2-.7z"/></svg></div>` : '';
    return `<div class="col ${d === TODAY ? 't' : ''}" data-d="${d}" data-drop data-time style="height:${(H1 - H0) * PX}px">${blocks}${nowLine}</div>`;
  }).join('');
  $('#calv').innerHTML = `<div class="wk" style="--n:${n}"><div class="wr wh"><div></div>${head}</div><div class="wr wa"><div>all day</div>${alld}</div><div class="wb" id="wb"><div class="wr"><div class="hrs">${hrs}</div>${colsH}</div></div></div>`;
  const wb = document.querySelector<HTMLElement>('#wb');
  if (wb && !weekScrolled) {
    // open around 7am, or an hour before now later in the day
    wb.scrollTop = (Math.max(7, Math.min(nm / 60, 15)) - H0 - 1) * PX;
    weekScrolled = true;
  }
}

/* ---------- day panel & chooser ---------- */
function openDay(s: string, anchor?: HTMLElement): void {
  const list = items().filter(x => x.d === s && x.src !== 'h').sort((a, b) => toMin(a.start) - toMin(b.start));
  $('#dTitle').textContent = nice(s);
  $('#dAdd').dataset.d = s;
  $('#dList').innerHTML = (holMap[s] ? `<p class="hl" style="font-size:14px">${esc(holMap[s])} – NSW public holiday</p>` : celebOf(s) ? `<p class="hl cl" style="font-size:14px">${celebIcon(celebOf(s))} ${esc(celebOf(s))}</p>` : '')
    + (list.length ? list.map(x => x.src === 'm' && x.k
      ? rowHTML({ d: x.d, k: x.k, c: comms.find(c => c.id === x.id) })
      : `<div class="row"><span class="pill" style="--c:${esc(x.color)}">${x.start ? esc(fmtT(x.start)) : 'All day'}</span><div class="t"${openAttr(x)}>${esc(x.title)}<small>${x.start ? esc(fmtT(x.start) + ' – ' + fmtT(x.end)) : ''}${x.sub ? ' · ' + esc(x.sub) : ''}</small></div></div>`).join('')
      : '<p class="note">Nothing on this day yet.</p>');
  showOv('#dov');
  floatNear($('#dov .sheet'), anchor);
}
function chooser(date: string, time: string): void {
  if (!isStaff()) { hideOv('#dov'); openBooking(null, date, time); return; }
  $('#cTitle').textContent = 'Add on ' + nice(date) + (time ? ' at ' + fmtT(time) : '');
  const opts: [string, string, string, string][] = [
    ['b', 'Studio booking', 'Private lesson – teacher, student, time and rate', '#5FA8A0'],
    ['hire', 'Studio hire', 'Someone from outside renting a studio', HIRE_C],
    ['m', 'Comms event', 'Event with email, BAND post and send dates', '#A98BC5'],
    ...cals.map((c): [string, string, string, string] => ['e:' + c.id, c.name, 'Event in this calendar', c.color]),
  ];
  const pick = $('#cPick');
  pick.innerHTML = opts.map(([k, n, s, c]) => `<button data-pick="${esc(k)}" style="--c:${esc(c)}"><i></i><span>${esc(n)}<small>${esc(s)}</small></span></button>`).join('')
    + `<button data-pick="newcal" style="--c:var(--line)"><i></i><span>+ New calendar<small>Make another calendar (e.g. staff meetings)</small></span></button>`;
  pick.dataset.d = date;
  pick.dataset.t = time || '';
  hideOv('#dov');
  showOv('#cov');
}
$('#cPick').addEventListener('click', e => {
  const k = closest(e, '[data-pick]')?.dataset.pick;
  if (!k) return;
  const pick = $('#cPick'), d = pick.dataset.d || TODAY, t = pick.dataset.t || '';
  hideOv('#cov');
  if (k === 'b') openBooking(null, d, t);
  else if (k === 'hire') openBooking(null, d, t, 'hire');
  else if (k === 'm') openEdit(null, d);
  else if (k === 'newcal') openAddCal();
  else openEvent(null, d, t, k.slice(2));
});
function rowHTML(x: { d: string; k: Kind; c?: Comm }): string {
  const c = x.c;
  if (!c) return '';
  return `<div class="row"><input type="checkbox" data-tick="${esc(c.id)}|${x.k}" ${isDone({ d: x.d, k: x.k, c }) ? 'checked' : ''} aria-label="Mark done"><span class="pill k-${x.k}">${esc(KL[x.k])}</span><div class="t" data-id="${esc(c.id)}" data-mk="${x.k}|${x.d}">${esc(c.title)}<small>${x.k !== 'ev' && c.eventDate ? 'Event ' + esc(short(c.eventDate)) + ' · ' : ''}${esc(c.audience || '')}${c.subject ? ' · “' + esc(c.subject) + '”' : ''}</small></div></div>`;
}

/* ---------- bookings ---------- */
type Slot = { start?: string; end?: string };
const overlap = (a: Slot, b: Slot): boolean => toMin(a.start) < toMin(b.end) && toMin(b.start) < toMin(a.end);
const sameStudio = (a: Booking, b: Booking): boolean =>
  (a.studio || '').trim().toLowerCase() === (b.studio || '').trim().toLowerCase();
/** The first booking that b would double-book, by room or by teacher. */
function clash(b: Booking): Booking | undefined {
  if (b.status === 'Cancelled' || !b.date || !b.start || !b.end) return undefined;
  return bookings.find(o => o.id !== b.id && o.date === b.date && o.status !== 'Cancelled' && overlap(o, b)
    && (sameStudio(o, b) || (!!o.teacher && o.teacher === b.teacher)));
}
/** The studios a private lesson can be booked in. */
const STUDIOS = ['Studio 1', 'Studio 2'];
/** Earliest start (same day, same length) from `from` on where b fits with no clash; '' if none before closing. */
function nextFree(b: Booking, from: number): string {
  const dur = toMin(b.end) - toMin(b.start);
  for (let m = from; m + dur <= STUDIO_CLOSE * 60; m += 15) {
    const t: Booking = { ...b, start: fromMin(m), end: fromMin(m + dur) };
    if (!clash(t)) return t.start || '';
  }
  return '';
}
const firstName = (o: Booking): string => isHire(o) ? (o.hirer || 'Someone') + ' (studio hire)' : (teacherOf(o.teacher)?.name || o.teacherName || 'Another teacher');
/**
 * The cute "that spot's taken" pop-up. Says who has the studio (or the teacher) and offers one-tap fixes.
 * `fix` gets the corrected booking when a suggestion is picked; without it only "OK" is shown.
 */
function showClash(b: Booking, c: Booking, fix?: (nb: Booking) => void): void {
  const who = esc(firstName(c)), when = `${esc(fmtT(c.start))} – ${esc(fmtT(c.end))}`;
  const sameT = !!c.teacher && c.teacher === b.teacher && !sameStudio(c, b);
  $('#clTitle').textContent = sameT ? `${firstName(c)} is already teaching then` : `Oops, ${c.studio || 'that studio'} is taken`;
  $('#clMsg').innerHTML = sameT
    ? `They have ${c.student ? esc(c.student) : 'a lesson'} in ${esc(c.studio || 'the studio')} from <b>${when}</b>.`
    : `<b>${who}</b> has <b>${esc(c.studio || 'the studio')}</b>${c.student ? ' with ' + esc(c.student) : ''} from <b>${when}</b>.`;
  const acts: string[] = [];
  const opts: Booking[] = [];
  if (fix) {
    if (!sameT) {
      const other = STUDIOS.find(st => st !== b.studio && !clash({ ...b, studio: st }));
      if (other) { opts.push({ ...b, studio: other }); acts.push(`<button class="pri" data-clfix="${opts.length - 1}">Use ${esc(other)}</button>`); }
    }
    const nf = nextFree(b, toMin(c.end));
    if (nf) {
      const dur = toMin(b.end) - toMin(b.start);
      opts.push({ ...b, start: nf, end: fromMin(toMin(nf) + dur) });
      acts.push(`<button class="${acts.length ? '' : 'pri'}" data-clfix="${opts.length - 1}">${esc(fmtT(nf))} instead</button>`);
    }
  }
  acts.push(`<button class="ghost" data-clok>${acts.length ? 'Close' : 'OK'}</button>`);
  $('#clActs').innerHTML = acts.join('');
  clFix = fix ? (i: number) => fix(opts[i]) : null;
  showOv('#clov');
  $<HTMLButtonElement>('#clActs button').focus();
}
let clFix: ((i: number) => void) | null = null;
$('#clov').addEventListener('click', e => {
  const t = e.target as HTMLElement;
  const fx = closest(e, '[data-clfix]')?.dataset.clfix;
  if (fx != null && clFix) { hideOv('#clov'); clFix(+fx); return; }
  if (closest(e, '[data-clok]') || t.id === 'clov') hideOv('#clov');
});
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#clov').classList.contains('hide')) { e.stopPropagation(); hideOv('#clov'); } }, true);
function fillTeachers(sel: HTMLSelectElement, val?: string): void {
  sel.innerHTML = '<option value=""></option>' + teachers.map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
  sel.value = val || '';
}
const B_FIELDS = ['student', 'studio', 'date', 'start', 'end', 'rate', 'status', 'notes', 'label', 'hirer', 'reason'] as const;
/** Private lesson <-> studio hire: swaps the teacher/student boxes for "hired by"/"reason". */
function setBKind(kind: string): void {
  const hire = kind === 'hire';
  fld('#b_kind').value = hire ? 'hire' : '';
  $('#bov').classList.toggle('hire', hire);
  for (const b of $$<HTMLElement>('#bov [data-bkind]')) { const on = (b.dataset.bkind === 'hire') === hire; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
  $('#b_lenLbl').textContent = hire ? 'How long' : 'Lesson length';
  if (form) $('#bTitle').textContent = form.id ? (hire ? 'Edit studio hire' : 'Edit booking') : (hire ? 'New studio hire' : 'New studio booking');
  $('#bDel').textContent = hire ? 'Delete this studio hire' : 'Delete this booking';
  if (hire) fld('#b_rate').value = '';
  syncHours();
}
$('#bov').addEventListener('click', e => {
  const k = closest(e, '[data-bkind]')?.dataset.bkind;
  if (k == null || !isStaff()) return;
  setBKind(k);
  if (k !== 'hire') autoRate();
  bLive();
  fld(k === 'hire' ? '#b_hirer' : '#b_teacher').focus();
});
function fillBooking(b: Booking): void {
  form = { type: 'b', id: b.id };
  fillTeachers($<HTMLSelectElement>('#b_teacher'), b.teacher);
  // older bookings may name another room (e.g. "Loftus"): keep it as a choice so nothing is lost
  const st = b.studio || STUDIOS[0];
  $('#b_studio').innerHTML = [...STUDIOS, ...(STUDIOS.includes(st) ? [] : [st])].map(x => `<option>${esc(x)}</option>`).join('');
  for (const f of B_FIELDS) fld('#b_' + f).value = String(b[f] ?? '');
  fld('#b_studio').value = st;
  setBKind(b.kind || '');
  paintPickers();
}
function openBooking(id: string | null, date = TODAY, time = '', kind = ''): void {
  const start = time || '16:00';
  const teach = me.role === 'teacher';
  if (teach && !me.teacher_id) { toast('Your account isn’t linked to your teacher name yet – ask the owner'); return; }
  if (teach && id && !ownLesson(bookings.find(x => x.id === id))) { toast('You can only change your own lessons'); return; }
  const b: Booking | undefined = id ? bookings.find(x => x.id === id)
    : { id: '', teacher: teach ? me.teacher_id || '' : '', student: '', studio: STUDIOS[0], date, start, end: fromMin(toMin(start) + 60), rate: '', status: 'Booked', notes: '', ...(kind === 'hire' && !teach ? { kind: 'hire' as const, hirer: '', reason: '' } : {}) };
  if (!b) return;
  fillBooking(b);
  $<HTMLSelectElement>('#b_teacher').disabled = teach; // teachers book for themselves
  if (!id && !isHire(b)) autoRate();
  setBKind(b.kind || ''); // sets the title too, now that the form knows if it's new
  $('#bDel').classList.toggle('hide', !id);
  if (!teachers.length && !isHire(b)) toast('Add your teachers first – tap “Manage teachers & rates”');
  bLive();
  draftStart('b', b.id);
  showOv('#bov');
}
function readB(): Booking {
  const v = (f: string) => fld('#b_' + f).value.trim();
  const rate = fld('#b_rate').value;
  const common = { id: form?.id || '', studio: v('studio'), date: v('date'), start: v('start'), end: v('end'), status: v('status'), notes: v('notes'), label: v('label') };
  if (v('kind') === 'hire') return { ...common, kind: 'hire', hirer: v('hirer'), reason: v('reason'), teacher: '', student: '', rate: '' };
  const teacher = v('teacher');
  return { ...common, teacher, student: v('student'), rate: rate === '' ? '' : +rate, teacherName: teacherOf(teacher)?.name || '' };
}
/** Work out the booking's hourly rate from the teacher's price for this lesson length. */
function autoRate(): void {
  if (fld('#b_kind').value === 'hire') return;
  const t = teacherOf(fld('#b_teacher').value);
  const mins = toMin(fld('#b_end').value) - toMin(fld('#b_start').value);
  if (!t || mins <= 0) return;
  const h = hourlyFor(t, mins);
  if (h !== '') fld('#b_rate').value = String(h);
}
/** Lesson lengths offered in the booking form, in minutes. */
const B_LENGTHS = [30, 45, 60];
/** Studio hire lengths, in minutes. */
const H_LENGTHS = [60, 90, 120, 180, 240, 300, 360, 480];
/** "45 mins", "1 hour", "1 hr 30 mins", "2 hours". */
function durText(m: number): string {
  const h = Math.floor(m / 60), r = m % 60;
  if (!h) return `${m} mins`;
  if (!r) return h === 1 ? '1 hour' : `${h} hours`;
  return `${h} hr${h > 1 ? 's' : ''} ${r} mins`;
}
/** Lesson length dropdown <- start/end times (with the teacher's price beside each length they have one for). */
function syncHours(): void {
  const mins = toMin(fld('#b_end').value) - toMin(fld('#b_start').value);
  const hire = fld('#b_kind').value === 'hire', lens = hire ? H_LENGTHS : B_LENGTHS;
  const r = hire ? {} : ratesOf(teacherOf(fld('#b_teacher').value));
  const opts = lens.includes(mins) || mins <= 0 ? lens : [...lens, mins].sort((a, b) => a - b);
  $('#b_len').innerHTML = (mins <= 0 ? '<option value="">— pick length —</option>' : '') + opts.map(m =>
    `<option value="${m}">${durText(m)}${r[String(m)] != null ? ' – ' + money(r[String(m)]) : ''}${lens.includes(m) ? '' : ' (custom)'}</option>`).join('');
  fld('#b_len').value = mins > 0 ? String(mins) : '';
}
/** End time <- start time + lesson length. */
function endFromHours(): void {
  const m = +fld('#b_len').value, s = fld('#b_start').value;
  if (!s || !(m > 0)) return;
  fld('#b_end').value = fromMin(Math.min(toMin(s) + m, 23 * 60 + 59));
}
function bLive(): void {
  const b = readB();
  const mins = toMin(b.end) - toMin(b.start), hrs = mins / 60;
  const t = teacherOf(b.teacher), price = ratesOf(t)[String(mins)];
  const len = durText(mins);
  const total = b.rate !== '' ? hrs * b.rate : null;
  $('#bSum').textContent = mins <= 0 ? 'End time must be after start time'
    : isHire(b) ? `${len} studio hire${b.hirer ? ' for ' + b.hirer : ''}`
    : t && price != null && total != null && Math.abs(total - price) < 0.01 ? `${len} lesson = ${money(price)} (${t.name}’s ${lenLabel(mins)} price)`
    : `${len}${total != null ? ` × $${b.rate}/hr = ${money(total)}` : ''}`;
  const c = clash(b);
  $('#bWarn').classList.toggle('hide', !c);
  if (c) $('#bWarn').textContent = `Heads up: ${firstName(c)} has ${c.studio || 'the studio'} ${fmtT(c.start)} – ${fmtT(c.end)}${c.teacher === b.teacher && !sameStudio(c, b) ? ' (same teacher)' : ''}. Tap Save to see free spots.`;
}
$('#bov').addEventListener('input', e => {
  const id = (e.target as HTMLElement).id;
  if (id === 'b_len' || id === 'b_start') endFromHours(); // start moves: keep the same length
  if (id === 'b_end') syncHours();
  if (id === 'b_len' || id === 'b_start' || id === 'b_end') autoRate();
  bLive();
});
$('#b_teacher').addEventListener('change', () => {
  syncHours();
  autoRate();
  bLive();
});
$('#bSave').onclick = async () => {
  const b = readB();
  if (isHire(b) ? !b.hirer : !b.teacher) return toast(isHire(b) ? 'Type who is hiring the studio' : 'Pick a teacher');
  if (!b.date || !b.start || !b.end || toMin(b.end) <= toMin(b.start)) return toast('Check the date and times');
  const c = clash(b);
  if (c) {
    // put the suggestion into the form so it can be checked, then saved with one more tap
    return showClash(b, c, nb => { for (const f of ['studio', 'start', 'end'] as const) fld('#b_' + f).value = nb[f] || ''; syncHours(); bLive(); toast('Updated – tap Save to book it ✨'); });
  }
  if (!b.id) b.id = uid('B');
  // the price isn't stored on the booking (teachers can see bookings but not prices); it comes from the teacher's rates
  const { rate: _price, ...keep } = b;
  if (await save('bookings/' + b.id, keep)) { draftDone(); hideOv('#bov'); form = null; }
};
$('#bDel').onclick = e => { if (form) void armDel(e.currentTarget as HTMLElement, 'bookings/' + form.id, '#bov'); };

/* ---------- teachers ---------- */
const perOf = (t?: Teacher): number => t?.per || 60;
const lenLabel = (m: number): string => LESSON_LENGTHS.find(x => x[0] === m)?.[1] || m + ' mins';
const money = (n: number): string => '$' + (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, '');
/** A teacher's prices by lesson length (minutes -> price). Older teachers with one rate are read the same way. */
function ratesOf(t?: Teacher): Record<string, number> {
  const r: Record<string, number> = {};
  for (const [k, v] of Object.entries(t?.rates || {})) if (v != null && !isNaN(+v)) r[k] = +v;
  if (!Object.keys(r).length && t && t.rate !== '' && t.rate != null) r[String(perOf(t))] = +t.rate;
  return r;
}
const rateList = (t?: Teacher): [number, number][] =>
  Object.entries(ratesOf(t)).map(([k, v]) => [+k, v] as [number, number]).sort((a, b) => a[0] - b[0]);
/** Price per hour for a lesson of `mins` minutes: that length's price if set, else the 1-hour price, else the first one. */
function hourlyFor(t: Teacher | undefined, mins: number): number | '' {
  const r = ratesOf(t), list = rateList(t);
  if (r[String(mins)] != null) return Math.round(r[String(mins)] * 60 / mins * 100) / 100;
  if (r['60'] != null) return r['60'];
  return list.length ? Math.round(list[0][1] * 60 / list[0][0] * 100) / 100 : '';
}
let tEditing = '', tSkills: string[] = [];
const SKILL_PICKS = ['Lyrical', 'Contemporary', 'Jazz', 'Technique', 'Ballet', 'Hip Hop', 'Tap', 'Acro', 'Musical Theatre', 'Commercial', 'Singing', 'Stretch & Flex'];
const SKILL_COLS = ['#D77BA9', '#A98BC5', '#1A9FDB', '#5FA8A0', '#E0B14C', '#C8506B', '#5B7FA6', '#E07A4F'];
/** Each style always gets the same colour, wherever it shows. */
const skillColor = (s: string): string => SKILL_COLS[[...s.toLowerCase()].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % SKILL_COLS.length];
const skillChip = (s: string, x = false): string => `<em class="skc" style="--k:${skillColor(s)}">${esc(s)}${x ? `<button type="button" data-skx="${esc(s)}" aria-label="Remove ${esc(s)}">✕</button>` : ''}</em>`;
function paintSkills(): void {
  $('#tSkChips').innerHTML = tSkills.map(s => skillChip(s, true)).join('');
  const have = new Set(tSkills.map(s => s.toLowerCase()));
  $('#tSkSug').innerHTML = SKILL_PICKS.filter(s => !have.has(s.toLowerCase())).map(s => `<button type="button" data-skadd="${esc(s)}">+ ${esc(s)}</button>`).join('');
}
function addSkill(raw: string): void {
  for (const part of raw.split(/[,;/]+/)) {
    const s = part.trim().replace(/\s+/g, ' ').replace(/^\w/, c => c.toUpperCase()).slice(0, 40);
    if (s && !tSkills.some(x => x.toLowerCase() === s.toLowerCase())) tSkills.push(s);
  }
  paintSkills();
}
$('#t_skill').addEventListener('keydown', e => {
  const i = e.target as HTMLInputElement;
  if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addSkill(i.value); i.value = ''; }
  else if (e.key === 'Backspace' && !i.value && tSkills.length) { tSkills.pop(); paintSkills(); }
});
$('#tSkBox').addEventListener('click', e => {
  const x = closest(e, '[data-skx]')?.dataset.skx;
  if (x) { tSkills = tSkills.filter(s => s !== x); paintSkills(); return; }
  fld('#t_skill').focus();
});
$('#tSkSug').addEventListener('click', e => { const a = closest(e, '[data-skadd]')?.dataset.skadd; if (a) addSkill(a); });
paintSkills();
function renderTeachers(): void {
  $('#tList').innerHTML = teachers.length
    ? teachers.map(t => `<div class="trow${tEditing === t.id ? ' editing' : ''}"><i style="background:${esc(t.color)}"></i><span><b>${esc(t.name)}</b><span class="tprices">${rateList(t).map(([m, p]) => `<em>${esc(lenLabel(m))} <b>${esc(money(p))}</b></em>`).join('') || '<em>No prices yet</em>'}</span>${t.skills?.length ? `<span class="tskills">${t.skills.map(s => skillChip(s)).join('')}</span>` : ''}</span><button class="small" data-edtch="${esc(t.id)}">Edit</button><button class="small ghost" data-deltch="${esc(t.id)}">Remove</button></div>`).join('')
    : '<p class="note">No teachers yet. Add each teacher and their private lesson rate.</p>';
}
function resetTeacherForm(): void {
  tEditing = '';
  $<HTMLFormElement>('#tForm').reset();
  tSkills = []; paintSkills();
  fld('#t_color').value = SWATCHES.find(c => !teachers.some(t => t.color === c)) || SWATCHES[0];
  $('#tFormTitle').textContent = 'Add a teacher';
  $('#tSubmit').textContent = 'Add teacher';
  $('#tCancel').classList.add('hide');
  paintPickers();
  renderTeachers();
}
$('#tRates').innerHTML = LESSON_LENGTHS.map(([m, l]) => `<label class="rcell"><span>${l}</span><div><b>$</b><input type="number" min="0" step="0.5" inputmode="decimal" data-rate="${m}" aria-label="Price for ${l}"></div></label>`).join('');
$<HTMLFormElement>('#tForm').addEventListener('submit', async e => {
  e.preventDefault();
  const name = fld('#t_name').value.trim();
  if (!name) return;
  const rates: Record<string, number> = {};
  $$<HTMLInputElement>('#tRates [data-rate]').forEach(i => { if (i.value !== '') rates[i.dataset.rate!] = +i.value; });
  const old = teachers.find(t => t.id === tEditing);
  // rate/per mirror the 1-hour (or first) price for anything that still reads a single rate.
  const main = rates['60'] != null ? 60 : +(Object.keys(rates).sort((a, b) => +a - +b)[0] || 60);
  if (fld('#t_skill').value.trim()) { addSkill(fld('#t_skill').value); fld('#t_skill').value = ''; }
  const t: Teacher = { ...(old || {}), id: old?.id || uid('T'), name, rates, rate: rates[String(main)] ?? '', per: main, skills: [...tSkills], color: fld('#t_color').value || SWATCHES[0] };
  // name/colour/skills are visible to everyone signed in; prices live in "rates" (owners & admins, plus each teacher's own)
  const { rates: rr, rate: r1, per: pp, ...pub } = t;
  if (await save('teachers/' + t.id, pub, true) && await save('rates/' + t.id, { id: t.id, rates: rr, rate: r1, per: pp }, true)) {
    toast(old ? 'Teacher updated' : 'Teacher added'); resetTeacherForm();
  }
});
$('#tCancel').onclick = resetTeacherForm;
$('#tList').addEventListener('click', e => {
  const ed = closest(e, '[data-edtch]')?.dataset.edtch;
  const t = ed ? teacherOf(ed) : undefined;
  if (t) {
    tEditing = t.id;
    fld('#t_name').value = t.name;
    const r = ratesOf(t);
    $$<HTMLInputElement>('#tRates [data-rate]').forEach(i => { i.value = r[i.dataset.rate!] != null ? String(r[i.dataset.rate!]) : ''; });
    fld('#t_color').value = t.color;
    tSkills = [...(t.skills || [])]; paintSkills();
    $('#tFormTitle').textContent = 'Edit ' + t.name;
    $('#tSubmit').textContent = 'Save changes';
    $('#tCancel').classList.remove('hide');
    paintPickers(); renderTeachers();
    fld('#t_name').focus();
    return;
  }
  const del = closest(e, '[data-deltch]');
  const id = del?.dataset.deltch;
  if (!del || !id) return;
  if (del.dataset.arm !== '1') {
    del.dataset.arm = '1'; del.textContent = 'Remove?';
    setTimeout(() => { if (del.isConnected) { del.dataset.arm = ''; del.textContent = 'Remove'; } }, 3500);
    return;
  }
  if (tEditing === id) resetTeacherForm();
  if (db) { void db.doc('rates/' + id).delete().catch(() => undefined); db.doc('teachers/' + id).delete().then(() => toast('Teacher removed'), () => toast('Could not remove')); }
});

/* ---------- colour labels ---------- */
/** Colour swatches + "custom colour" for a hidden input: <div class="swatches" data-for="inputId">. */
function swatchHTML(selected: string, attr: string): string {
  const sel = (selected || '').toLowerCase();
  const custom = sel && !SWATCHES.some(c => c.toLowerCase() === sel);
  const val = esc(selected && /^#[0-9a-f]{6}$/i.test(selected) ? selected : '#d77ba9');
  return SWATCHES.map(c => `<button type="button" class="sw${c.toLowerCase() === sel ? ' on' : ''}" style="--c:${c}" ${attr}="${c}" aria-label="Colour ${c}" title="${c}"></button>`).join('')
    + (custom ? `<label class="sw sw-own on" title="Your colour – tap to adjust" style="--c:${esc(selected)}"><input type="color" value="${val}" ${attr}-custom aria-label="Adjust your colour"></label>` : '')
    + `<label class="sw sw-custom" title="Pick any colour" style="--c:transparent"><input type="color" value="${val}" ${attr}-custom aria-label="Pick any colour">+</label>`;
}
/** Redraw every label picker and colour-swatch picker from its hidden input. */
function paintPickers(): void {
  $$('.lpick[data-for]').forEach(p => {
    const v = fld('#' + p.dataset.for).value, sc: LabelScope = p.dataset.scope === 'b' ? 'b' : 'e', has = !!labelIn(sc, v);
    p.innerHTML = `<button type="button" class="lp${!has ? ' on' : ''}" data-lp="">${!has ? '✓ ' : ''}Default</button>`
      + labelsFor(sc).map(l => `<button type="button" class="lp${l.id === v ? ' on' : ''}" style="--c:${esc(l.color)}" data-lp="${esc(l.id)}"><i></i>${l.id === v ? '✓ ' : ''}${esc(l.name)}</button>`).join('')
      + (isStaff() ? `<button type="button" class="lp lp-edit" data-lpedit="${sc}" title="Add or edit labels">✎ Edit labels</button>` : '');
  });
  $$('.swatches[data-for]').forEach(p => { p.innerHTML = swatchHTML(fld('#' + p.dataset.for).value, 'data-sw'); });
}
document.addEventListener('click', e => {
  const lp = closest(e, '[data-lp]');
  const pick = lp?.closest<HTMLElement>('.lpick');
  if (lp && pick?.dataset.for) {
    const inp = fld('#' + pick.dataset.for);
    inp.value = lp.dataset.lp || '';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    paintPickers(); return;
  }
  const lpe = closest(e, '[data-lpedit]');
  if (lpe) { openLabels(lpe.dataset.lpedit === 'b' ? 'b' : 'e'); return; }
  const sw = closest(e, '[data-sw]');
  const box = sw?.closest<HTMLElement>('.swatches[data-for]');
  if (sw && box?.dataset.for) { fld('#' + box.dataset.for).value = sw.dataset.sw || ''; paintPickers(); }
});
document.addEventListener('input', e => {
  const c = e.target as HTMLInputElement;
  const box = c.matches?.('[data-sw-custom]') ? c.closest<HTMLElement>('.swatches[data-for]') : null;
  if (box?.dataset.for) { fld('#' + box.dataset.for).value = c.value; const l = c.parentElement!; l.style.setProperty('--c', c.value); l.classList.add('on'); }
});
document.addEventListener('change', e => {
  if ((e.target as HTMLElement).matches?.('.swatches[data-for] [data-sw-custom]')) paintPickers();
});

let lbOpen = '', lbDirty = false, lbFocus = '', lbScope: LabelScope = 'e';
const sortLabels = (a: Label[]): Label[] => a.sort((x, y) => x.order - y.order || x.name.localeCompare(y.name));
function renderLabelMgr(): void {
  if ($('#lbov').classList.contains('hide')) return;
  if ((document.activeElement as HTMLElement | null)?.matches?.('#lbList [data-lbname]')) { lbDirty = true; return; }
  lbDirty = false;
  $('#lbTitle').textContent = lbScope === 'b' ? 'Booking labels' : 'Event labels';
  $('#lbNote').textContent = lbScope === 'b'
    ? 'These are only for studio bookings and private lessons – calendar events have their own. Changes save straight away.'
    : 'These are for calendar events and comms – studio bookings have their own. Changes save straight away.';
  $('#lbList').innerHTML = labelsFor(lbScope).map(l => `
   <div class="lbrow" style="--c:${esc(l.color)}">
    <button type="button" class="lbdot${lbOpen === l.id ? ' open' : ''}" data-lbpal="${esc(l.id)}" aria-label="Change colour of ${esc(l.name)}" title="Change colour"><i></i></button>
    <input class="lbname" data-lbname="${esc(l.id)}" value="${esc(l.name)}" maxlength="40" aria-label="Label name">
    <button type="button" class="small ghost" data-lbdel="${esc(l.id)}">Remove</button>
   </div>
   ${lbOpen === l.id ? `<div class="swatches lbpal">${swatchHTML(l.color, 'data-lbsw="' + esc(l.id) + '" data-c')}</div>` : ''}`).join('')
    || '<p class="note">No labels yet.</p>';
  const nf = lbFocus ? document.querySelector<HTMLInputElement>(`[data-lbname="${CSS.escape(lbFocus)}"]`) : null;
  if (nf) { lbFocus = ''; nf.focus(); nf.select(); }
}
function openLabels(sc: LabelScope = 'e'): void {
  const typing = document.activeElement as HTMLInputElement | null;
  if (typing?.matches('#lbList [data-lbname]')) typing.blur(); // saves the name being typed
  lbScope = sc; lbOpen = ''; lbDirty = false;
  showOv('#lbov'); renderLabelMgr();
}
const saveLabel = (l: Label): Promise<boolean> => save('labels/' + l.id, l, true);
$('#lbAdd').onclick = async () => {
  const mine = labelsFor(lbScope);
  const l: Label = { id: uid('L'), name: 'New label', color: SWATCHES.find(c => !mine.some(x => x.color === c)) || SWATCHES[0], order: Math.max(0, ...mine.map(x => x.order)) + 1 };
  if (lbScope === 'b') l.scope = 'b';
  lbOpen = l.id; lbFocus = l.id;
  if (await saveLabel(l)) renderLabelMgr();
};
$('#lbList').addEventListener('click', e => {
  const pal = closest(e, '[data-lbpal]')?.dataset.lbpal;
  if (pal) {
    // Finish any name being typed first (saves it), so the list can redraw with the palette open.
    const typing = document.activeElement as HTMLInputElement | null;
    if (typing?.matches('#lbList [data-lbname]')) typing.blur();
    lbDirty = false;
    lbOpen = lbOpen === pal ? '' : pal; renderLabelMgr(); return;
  }
  const sw = closest(e, '[data-c]');
  const lid = sw?.getAttribute('data-lbsw');
  const l = lid ? labelOf(lid) : undefined;
  if (l && sw?.dataset.c) { void saveLabel({ ...l, color: sw.dataset.c }); return; }
  const del = closest(e, '[data-lbdel]');
  const did = del?.dataset.lbdel;
  if (!del || !did) return;
  if (del.dataset.arm !== '1') {
    const n = labelIn('b', did) ? bookings.filter(x => x.label === did).length : comms.filter(c => c.label === did).length + events.filter(x => x.label === did).length;
    del.dataset.arm = '1'; del.textContent = n ? `Remove? (${n} use it)` : 'Remove?';
    setTimeout(() => { if (del.isConnected) { del.dataset.arm = ''; del.textContent = 'Remove'; } }, 3500);
    return;
  }
  if (db) db.doc('labels/' + did).delete().then(() => toast('Label removed – its events go back to their normal colour'), () => toast('Could not remove'));
});
$('#lbList').addEventListener('change', e => {
  const t = e.target as HTMLInputElement;
  const id = t.dataset.lbname;
  const l = id ? labelOf(id) : undefined;
  if (l && t.value.trim() && t.value.trim() !== l.name) { void saveLabel({ ...l, name: t.value.trim() }); return; }
  const lid = t.getAttribute('data-lbsw');
  const cl = lid ? labelOf(lid) : undefined;
  if (cl && t.matches('[data-c-custom]')) void saveLabel({ ...cl, color: t.value });
});
$('#lbList').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target as HTMLElement).matches('[data-lbname]')) (e.target as HTMLInputElement).blur(); });
$('#lbList').addEventListener('focusout', () => { setTimeout(() => { if (lbDirty) renderLabelMgr(); }, 0); });
/** Add the starter labels once, the first time the studio has none. */
let labelsLoaded = false, settingsLoaded = false, labelsSeeded = false, bookingsLoaded = false, labelsSplit = false;
function maybeSeedLabels(): void {
  maybeSplitLabels();
  if (!labelsLoaded || !settingsLoaded || labelsSeeded || labels.length || !db) return;
  labelsSeeded = true;
  labelsSplit = true; // a new studio gets both lists straight away
  void Promise.all(DEFAULT_LABELS.flatMap(([id, name, color], i) => [
    save('labels/' + id, { id, name, color, order: i }, true),
    save('labels/B' + id, { id: 'B' + id, name, color, order: i, scope: 'b' }, true),
  ]))
    .then(() => save('settings/labels', { id: 'labels', seeded: true, split: true }, true));
}
/**
 * Once: give studio bookings their own copy of the labels, so changing one list never changes the other.
 * Bookings that already had a label move to the matching booking copy, so their colours stay the same.
 */
function maybeSplitLabels(): void {
  if (!labelsLoaded || !settingsLoaded || !bookingsLoaded || labelsSplit || !db) return;
  labelsSplit = true;
  if (labelsFor('b').length) { void save('settings/labels', { id: 'labels', seeded: true, split: true }, true); return; }
  const src = labelsFor('e');
  const copies = new Map(src.map(l => [l.id, { ...l, id: 'B' + l.id, scope: 'b' as const }]));
  void Promise.all([
    ...[...copies.values()].map(l => save('labels/' + l.id, l, true)),
    ...bookings.filter(b => b.label && copies.has(b.label)).map(b => save('bookings/' + b.id, { ...b, label: copies.get(b.label!)!.id }, true)),
  ]).then(() => save('settings/labels', { id: 'labels', seeded: true, split: true }, true));
}

/* ---------- custom calendars & events ---------- */
/** Options for "Put it under": none, or any main calendar (not the calendar itself). */
function parentOpts(self: string, sel: string): string {
  return '<option value="">Nothing – a main calendar</option>'
    + parentChoices().filter(([k]) => k !== self).map(([k, n]) => `<option value="${esc(k)}"${k === sel ? ' selected' : ''}>${esc(n)}</option>`).join('');
}
function openAddCal(parent = ''): void {
  $('#a_parent').innerHTML = parentOpts('', parent);
  showOv('#aov');
  fld('#a_name').focus();
}
$<HTMLFormElement>('#aForm').addEventListener('submit', async e => {
  e.preventDefault();
  const c: Calendar = { id: uid('C'), name: fld('#a_name').value.trim(), color: fld('#a_color').value };
  const p = fld('#a_parent').value;
  if (p) c.parent = p;
  if (await save('calendars/' + c.id, c)) { $<HTMLFormElement>('#aForm').reset(); hideOv('#aov'); }
});
const E_FIELDS = ['title', 'cal', 'date', 'endDate', 'start', 'end', 'notes', 'label'] as const;
function fillEvent(ev: CalEvent): void {
  form = { type: 'e', id: ev.id };
  const path = (c: Calendar): string => (parentOf(c) ? calName(parentOf(c)) + ' › ' : '') + c.name;
  $('#e_cal').innerHTML = [...cals].sort((a, b) => az(path(a), path(b))).map(c => `<option value="${esc(c.id)}">${esc(path(c))}</option>`).join('');
  for (const f of E_FIELDS) fld('#e_' + f).value = ev[f] ?? '';
  $<HTMLInputElement>('#e_allDay').checked = !!ev.allDay;
  paintPickers();
}
function openEvent(id: string | null, date = TODAY, time = '', cal?: string): void {
  if (!cals.length && !id) { toast('Make a calendar first'); openAddCal(); return; }
  const ev: CalEvent | undefined = id ? events.find(x => x.id === id)
    : { id: '', title: '', cal: cal || cals[0]?.id || '', date, allDay: !time, start: time, end: time ? fromMin(toMin(time) + 60) : '' };
  if (!ev) return;
  fillEvent(ev);
  $('#eTitle').textContent = id ? 'Edit event' : 'New event';
  $('#eDel').classList.toggle('hide', !id);
  $('#eDel').textContent = 'Delete this event';
  draftStart('e', ev.id);
  showOv('#eov');
  fld('#e_title').focus();
}
function readE(): CalEvent {
  const v = (f: string) => fld('#e_' + f).value.trim();
  const start = v('start');
  return {
    id: form?.id || '', title: v('title'), cal: v('cal'), date: v('date'), endDate: v('endDate'), start, end: v('end'),
    notes: v('notes'), label: v('label'), allDay: $<HTMLInputElement>('#e_allDay').checked || !start,
  };
}
$('#eSave').onclick = async () => {
  const ev = readE();
  if (!ev.title || !ev.date) return toast('Add a title and date');
  if (!ev.id) ev.id = uid('E');
  if (await save('events/' + ev.id, ev)) { draftDone(); hideOv('#eov'); form = null; }
};
$('#eDel').onclick = e => { if (form) void armDel(e.currentTarget as HTMLElement, 'events/' + form.id, '#eov'); };
/** Two-click delete: the first click arms the button for 4 seconds. */
async function armDel(b: HTMLElement, path: string, ov: string): Promise<void> {
  if (b.dataset.arm !== '1') {
    b.dataset.arm = '1';
    const t = b.textContent;
    b.textContent = 'Click again to delete permanently';
    setTimeout(() => { b.dataset.arm = ''; b.textContent = t; }, 4000);
    return;
  }
  b.dataset.arm = '';
  if (!db) return;
  const before = docNow(path);
  try {
    const kept = await keepBeforeDelete(path, before);
    await db.doc(path).delete();
    void notifyAfter(path, before, null);
    void notifyDeleted(path, before, kept);
    toast(isAdmin() ? 'Deleted – you can restore it from the bell for 30 days' : 'Deleted');
    draftDone();
    hideOv(ov);
    form = null;
    editing = null;
  } catch {
    toast('Could not delete');
  }
}

/* ---------- drag & drop ---------- */
document.addEventListener('dragstart', e => {
  const el = closest(e, '[data-drag]');
  if (!el?.dataset.drag) return;
  const r = el.getBoundingClientRect();
  drag = { ...(JSON.parse(el.dataset.drag) as Omit<DragState, 'dy'>), dy: e.clientY - r.top };
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', drag.id); } catch { /* some browsers refuse */ }
  }
});
document.addEventListener('dragover', e => {
  const t = closest(e, '[data-drop]');
  if (!t || !drag) return;
  e.preventDefault();
  $$('.over').forEach(x => x !== t && x.classList.remove('over'));
  t.classList.add('over');
});
document.addEventListener('dragleave', e => {
  const t = closest(e, '[data-drop]');
  if (t && !t.contains(e.relatedTarget as Node | null)) t.classList.remove('over');
});
document.addEventListener('dragend', () => {
  $$('.over').forEach(x => x.classList.remove('over'));
  drag = null;
});
document.addEventListener('drop', e => {
  const t = closest(e, '[data-drop]');
  if (!t || !drag || !t.dataset.d) return;
  e.preventDefault();
  t.classList.remove('over');
  let min: number | null = null;
  if (t.hasAttribute('data-time')) {
    const r = t.getBoundingClientRect();
    min = Math.round(((e.clientY - r.top - drag.dy) / PX * 60 + H0 * 60) / 15) * 15;
    min = Math.max(H0 * 60, Math.min(H1 * 60 - 15, min));
  }
  move(drag, t.dataset.d, min, t.hasAttribute('data-allday'));
  drag = null;
});
function local<T extends { id: string }>(arr: T[], o: T): void {
  const i = arr.findIndex(x => x.id === o.id);
  if (i >= 0) arr[i] = o; else arr.push(o);
}
function move(d: DragState, date: string, min: number | null, toAllDay: boolean): void {
  if (d.s === 'm') {
    const c = comms.find(x => x.id === d.id);
    if (!c || !d.k) return;
    const kind = d.k;
    const o: Comm = { ...c };
    const delta = diffD(date, d.d);
    if (!delta) return;
    if (kind === 'ev') {
      if (c.eventDate) o.eventDate = addD(c.eventDate, delta);
      if (c.eventEnd) o.eventEnd = addD(c.eventEnd, delta);
    } else {
      const f = KF[kind], old = c[f];
      if (old) o[f] = addD(old, delta);
    }
    local(comms, o);
    renderAll();
    void save('comms/' + o.id, o, true, c).then(ok => ok && toast(`Moved ${KL[kind]} to ${short(date)}`));
  } else if (d.s === 'b') {
    const b = bookings.find(x => x.id === d.id);
    if (!b) return;
    if (toAllDay) return toast('Bookings need a time – drop it on a time slot');
    const o: Booking = { ...b, date };
    if (min != null) {
      const dur = toMin(b.end) - toMin(b.start);
      o.start = fromMin(min);
      o.end = fromMin(min + dur);
    }
    const c = clash(o);
    if (c) return showClash(o, c);
    local(bookings, o);
    renderAll();
    void save('bookings/' + o.id, o, true, b).then(ok => ok && toast('Booking moved to ' + short(date) + ' ' + fmtT(o.start)));
  } else {
    const ev = events.find(x => x.id === d.id);
    if (!ev) return;
    const delta = diffD(date, d.d);
    const o: CalEvent = { ...ev, date: addD(ev.date, delta) };
    if (ev.endDate) o.endDate = addD(ev.endDate, delta);
    if (min != null) {
      const dur = ev.start && ev.end ? toMin(ev.end) - toMin(ev.start) : 60;
      o.start = fromMin(min);
      o.end = fromMin(min + dur);
      o.allDay = false;
    }
    if (toAllDay) o.allDay = true;
    local(events, o);
    renderAll();
    void save('events/' + o.id, o, true, ev).then(ok => ok && toast('Moved to ' + short(o.date)));
  }
}

/* ---------- to-do ---------- */
function renderTodo(): void {
  renderHeroNotes();
  const ms = markers();
  const byDate = (a: Marker, b: Marker) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  const od = ms.filter(x => x.k !== 'ev' && x.d < TODAY && !isDone(x)).sort(byDate);
  const end = addD(TODAY, 14);
  const sn = ms.filter(x => x.d >= TODAY && x.d <= end).sort(byDate);
  const grp = (a: Marker[]): string => {
    let h = '', last = '';
    for (const x of a) {
      if (x.d !== last) {
        h += `<div class="dh">${x.d === TODAY ? 'Today · ' : ''}${esc(nice(x.d))}${holMap[x.d] ? ' · ' + esc(holMap[x.d]) : celebOf(x.d) ? ' · ' + celebIcon(celebOf(x.d)) + ' ' + esc(celebOf(x.d)) : ''}</div>`;
        last = x.d;
      }
      h += rowHTML(x);
    }
    return h;
  };
  $('#overdue').innerHTML = od.length ? grp(od) : '<p class="note">All caught up.</p>';
  $('#soon').innerHTML = sn.length ? grp(sn) : '<p class="note">Nothing scheduled in the next two weeks.</p>';
  const tb = comms.filter(c => !c.sendDate || !c.eventDate).sort((a, b) => (a.id < b.id ? -1 : 1));
  $('#tbc').innerHTML = tb.map(c => `<div class="row"><span class="pill" style="--c:#e0b14c">TBC</span><div class="t" data-id="${esc(c.id)}">${esc(c.title)}<small>${esc(c.id)} · ${esc(c.eventNote || nice(c.eventDate))}</small></div></div>`).join('')
    || '<p class="note">Everything has dates.</p>';
}

/* ---------- register ---------- */
function renderReg(): void {
  const q = fld('#q').value.toLowerCase();
  const list = comms
    .filter(c => !q || [c.id, c.title, c.audience, c.status, c.notes, c.subject].join(' ').toLowerCase().includes(q))
    .sort((a, b) => {
      const x = a[sortK] || '9999' + a.id, y = b[sortK] || '9999' + b.id;
      return x < y ? -1 : x > y ? 1 : 0;
    });
  $('#reg').innerHTML = list.map(c => `<tr data-id="${esc(c.id)}"><td>${esc(c.id)}</td><td><b>${esc(c.title)}</b>${c.subject ? `<br><small class="note">${esc(c.subject)}</small>` : ''}</td><td>${esc(c.eventDate ? short(c.eventDate) + (c.eventEnd ? ' – ' + short(c.eventEnd) : '') : c.eventNote)}</td><td>${esc(short(c.sendDate) || 'TBC')}${c.done?.send ? ' ✓' : ''}</td><td>${esc(c.audience)}</td><td>${esc(labelOf(c.label)?.name || c.status)}</td></tr>`).join('')
    || '<tr><td colspan="6" class="note">No communications yet.</td></tr>';
}
const SORT_KEYS: SortKey[] = ['id', 'title', 'eventDate', 'sendDate', 'audience', 'status'];
$$('#v-register th').forEach((th, i) => th.addEventListener('click', () => { sortK = SORT_KEYS[i]; renderReg(); }));
addEventListener('claude:export', e => {
  (e as CustomEvent<ExportDetail>).detail.setRows('#reg', comms.map(c => ({
    ID: c.id, Event: c.title, 'Event date': c.eventDate || c.eventNote, Prep: c.prepDate, Send: c.sendDate, BAND: c.bandDate,
    'Follow-up': c.followDate, Due: c.dueDate || c.deadline, Audience: c.audience, Status: c.status, Subject: c.subject,
  })));
});

/* ---------- templates ---------- */
/** "TPL-07" -> 7. The code is only used inside the app; people see the name. */
const tplNo = (id: string): number => Number(/(\d+)$/.exec(id)?.[1] || 0);
/** The first "Audience: …" line of the checklist, and the rest. */
function tplParts(t: Template): { aud: string; incl: string } {
  const lines = (t.checklist || '').split('\n');
  const i = lines.findIndex(l => /^\s*audience\s*:/i.test(l));
  const aud = i >= 0 ? lines[i].replace(/^\s*audience\s*:\s*/i, '').trim() : '';
  return { aud, incl: lines.filter((_, j) => j !== i).join('\n').trim() };
}
const tplReady = (t: Template): boolean => !!(t.body || '').trim();
/** Short type name for the filter chips, from the template's name. */
function tplGroup(t: Template): string {
  const n = t.name.toLowerCase();
  if (/payment|levy|fee|tuition|invoice/.test(n)) return 'Payments';
  if (/competition|performance|rehearsal|concert|audition|team/.test(n)) return 'Performances';
  if (/holiday|closure|welcome|term|start/.test(n)) return 'Term & closures';
  return 'Events & other';
}
let tplQ = '', tplF = '', tplEdit: Template | null = null, tplArm = false;
function renderTpls(): void {
  const groups = [...new Set(tpls.map(tplGroup))].sort();
  $('#tfil').innerHTML = tpls.length ? [['', 'All'], ...groups.map(g => [g, g])].map(([k, n]) =>
    `<button type="button" data-tf="${esc(k)}" class="${tplF === k ? 'on' : ''}">${esc(n)} <small>${k ? tpls.filter(t => tplGroup(t) === k).length : tpls.length}</small></button>`).join('')
    + `<button type="button" data-tf="!ready" class="${tplF === '!ready' ? 'on' : ''}">Needs wording <small>${tpls.filter(t => !tplReady(t)).length}</small></button>` : '';
  const q = tplQ.trim().toLowerCase();
  const list = tpls.filter(t => (!tplF || (tplF === '!ready' ? !tplReady(t) : tplGroup(t) === tplF))
    && (!q || [t.name, t.subject, t.body, t.checklist, t.channel].join(' ').toLowerCase().includes(q)));
  $('#tpls').innerHTML = !tpls.length ? '<p class="note">Templates will appear here once saved data loads.</p>'
    : !list.length ? '<p class="note">No templates match. Try another word, or tap <b>+ New template</b>.</p>'
    : list.map(t => {
      const { aud } = tplParts(t);
      return `<button type="button" class="card tcard" data-t="${esc(t.id)}">
   <span class="tno" aria-hidden="true">${tplNo(t.id) || '•'}</span>
   <b class="tname">${esc(t.name)}</b>
   ${t.lead ? `<span class="tline">🗓️ ${esc(t.lead)}</span>` : ''}
   ${aud ? `<span class="tline">👪 ${esc(aud)}</span>` : ''}
   ${t.channel ? `<span class="tline">✉️ ${esc(t.channel)}</span>` : ''}
   <span class="tprev"><span>${tplReady(t) ? esc((t.subject ? t.subject + ' · ' : '') + t.body.replace(/\s+/g, ' ').slice(0, 110)) + '…' : '<i>No wording yet – tap to write it</i>'}</span></span>
   <span class="tfoot"><span class="tst ${tplReady(t) ? 'ok' : ''}">${tplReady(t) ? '✓ Ready to use' : 'Needs wording'}</span></span>
  </button>`;
    }).join('');
}
function openTpl(t: Template | null): void {
  const nu = !t;
  const n = Math.max(0, ...tpls.map(x => tplNo(x.id))) + 1;
  tplEdit = t ? { ...t } : { id: 'TPL-' + String(n).padStart(2, '0'), name: '', channel: 'DSP Email + BAND', lead: '', checklist: '', subject: '', body: '', bandPost: '' };
  const { aud, incl } = tplParts(tplEdit);
  $('#tplTitle').textContent = nu ? 'New email template' : 'Email template';
  fld('#tp_name').value = tplEdit.name; fld('#tp_aud').value = aud; fld('#tp_ch').value = tplEdit.channel; fld('#tp_lead').value = tplEdit.lead;
  fld('#tp_chk').value = incl; fld('#tp_subj').value = tplEdit.subject; fld('#tp_body').value = tplEdit.body; fld('#tp_band').value = tplEdit.bandPost || '';
  tplArm = false; $('#tplDel').textContent = 'Delete this template';
  $('#tplDel').classList.toggle('hide', nu);
  showOv('#tplov');
  (nu ? fld('#tp_name') : fld(tplReady(tplEdit) ? '#tp_subj' : '#tp_body')).focus();
}
$('#tpls').addEventListener('click', e => {
  const c = closest(e, '[data-t]');
  const t = c && tpls.find(x => x.id === c.dataset.t);
  if (t) openTpl(t);
});
$('#tfil').addEventListener('click', e => { const b = closest(e, '[data-tf]'); if (b) { tplF = b.dataset.tf || ''; renderTpls(); } });
$('#tq').addEventListener('input', e => { tplQ = (e.target as HTMLInputElement).value; renderTpls(); });
$('#tNew').onclick = () => openTpl(null);
$('#tplSave').onclick = async () => {
  if (!tplEdit) return;
  const name = fld('#tp_name').value.trim();
  if (!name) { toast('Give the template a name'); fld('#tp_name').focus(); return; }
  const aud = fld('#tp_aud').value.trim(), incl = fld('#tp_chk').value.trim();
  const t: Template = { ...tplEdit, name, channel: fld('#tp_ch').value.trim(), lead: fld('#tp_lead').value.trim(),
    checklist: [aud ? 'Audience: ' + aud : '', incl].filter(Boolean).join('\n'),
    subject: fld('#tp_subj').value.trim(), body: fld('#tp_body').value.replace(/\s+$/, ''), bandPost: fld('#tp_band').value.replace(/\s+$/, '') };
  if (await save('templates/' + t.id, t)) {
    hideOv('#tplov'); tplEdit = null;
  }
};
$('#tplDel').onclick = async () => {
  if (!tplEdit || !db) return;
  if (!tplArm) { tplArm = true; $('#tplDel').textContent = 'Tap again to delete'; setTimeout(() => { tplArm = false; $('#tplDel').textContent = 'Delete this template'; }, 3500); return; }
  try { await db.doc('templates/' + tplEdit.id).delete(); hideOv('#tplov'); tplEdit = null; toast('Template deleted'); } catch { toast('Could not delete'); }
};
$('#tpCS').onclick = () => copy(fld('#tp_subj').value);
$('#tpCB').onclick = () => copy(fld('#tp_body').value);
$('#tpCP').onclick = () => copy(fld('#tp_band').value);
// Esc closes only the template window when it sits on top of an event form
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#tplov').classList.contains('hide')) { e.stopPropagation(); hideOv('#tplov'); tplEdit = null; } }, true);

/* ---------- links ---------- */
interface LinkView { group: string; title: string; sub: string; url: string; id?: string; mine?: boolean }
const GROUP_ICON: Record<string, string> = { 'Studio tools': 'grid', 'Studio documents': 'doc', 'Studio website': 'globe' };
const host = (u: string): string => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
function renderLinks(): void {
  const all: LinkView[] = [
    ...STATIC_LINKS.map(([group, title, sub, url]) => ({ group, title, sub, url })),
    ...links.map(l => ({ ...l, group: l.group === 'My tools' ? 'Studio tools' : l.group, sub: host(l.url) || 'Added by you', mine: true })),
  ].filter(l => /^https:\/\//.test(l.url));
  const groups = [...new Set(['Studio tools', 'Studio documents', 'Studio website', ...all.map(l => l.group)])]
    .filter(g => all.some(l => l.group === g));
  if (rGroup && !groups.includes(rGroup)) rGroup = '';
  $('#rchips').innerHTML = ['', ...groups].map(g =>
    `<button class="rchip${g === rGroup ? ' on' : ''}" data-rg="${esc(g)}" aria-pressed="${g === rGroup}">${esc(g || 'All')} <span>${g ? all.filter(l => l.group === g).length : all.length}</span></button>`).join('');
  const q = fld('#rq').value.trim().toLowerCase();
  const hit = (l: LinkView) => !q || (l.title + ' ' + l.sub + ' ' + l.group + ' ' + l.url).toLowerCase().includes(q);
  const html = groups.filter(g => !rGroup || g === rGroup).map(g => {
    const ls = all.filter(l => l.group === g && hit(l));
    if (!ls.length) return '';
    return `<section class="rgrp"><h3>${icon(GROUP_ICON[g] || 'folder')}${esc(g)} <span class="cnt">${ls.length}</span></h3><div class="rlist">${ls.map(l =>
      `<div class="rlink"><a href="${esc(l.url)}" target="_blank" rel="noopener"><i>${esc((l.title.replace(/^[^A-Za-z]+/, '') || l.title).charAt(0))}</i><span><b>${esc(l.title)}</b><small>${esc(l.sub)}</small></span>${icon('ext', 'ic go')}</a>${l.mine ? `<button class="small x" data-dl="${esc(l.id)}" aria-label="Remove ${esc(l.title)}">✕</button>` : ''}</div>`).join('')}</div></section>`;
  }).join('');
  $('#linkcols').innerHTML = html || `<p class="note">No links match “${esc(q)}”.</p>`;
}
$('#rIcon').innerHTML = icon('search');
$('#rq').addEventListener('input', renderLinks);
$('#rchips').addEventListener('click', e => {
  const b = closest(e, '[data-rg]');
  if (b) { rGroup = b.dataset.rg || ''; renderLinks(); }
});

/* ---------- task list (grouped, like a board) ----------
   Saved to the shared database (Supabase) when connected; otherwise kept in this browser. */
type TkCol = 'tasks' | 'taskGroups';
const LS_KEY: Record<TkCol, string> = { tasks: 'studiohq.tasks', taskGroups: 'studiohq.taskGroups' };
const DEF_GROUP = 'general';
const G_COLORS = ['#D77BA9', '#A98BC5', '#1A9FDB', '#5FA8A0', '#E0B14C', '#C8506B', '#8FB6D6'];
const tkLocal = (): boolean => !db;
const tkGet = (c: TkCol): { id: string }[] => (c === 'tasks' ? tasks : groups);
const tkSet = (c: TkCol, a: { id: string }[]): void => { if (c === 'tasks') tasks = a as Task[]; else groups = a as TGroup[]; };
function tkLoadLocal(): void {
  for (const c of ['tasks', 'taskGroups'] as TkCol[]) {
    try { tkSet(c, JSON.parse(localStorage.getItem(LS_KEY[c]) || '[]')); } catch { tkSet(c, []); }
  }
}
async function tkPut(c: TkCol, list: { id: string }[]): Promise<boolean> {
  if (tkLocal()) {
    const arr = [...tkGet(c)];
    for (const t of list) { const i = arr.findIndex(x => x.id === t.id); if (i >= 0) arr[i] = t; else arr.push(t); }
    tkSet(c, arr);
    try { localStorage.setItem(LS_KEY[c], JSON.stringify(arr)); } catch { toast('Could not save on this device'); }
    renderTasks(); return true;
  }
  const conn = db!;
  try { await Promise.all(list.map(t => conn.doc(c + '/' + t.id).set(t))); return true; }
  catch { toast('Could not save – try again'); return false; }
}
async function tkDrop(c: TkCol, ids: string[]): Promise<void> {
  if (!ids.length) return;
  if (tkLocal()) {
    const arr = tkGet(c).filter(t => !ids.includes(t.id));
    tkSet(c, arr);
    try { localStorage.setItem(LS_KEY[c], JSON.stringify(arr)); } catch { /* ignore */ }
    renderTasks(); return;
  }
  const conn = db!;
  try { await Promise.all(ids.map(id => conn.doc(c + '/' + id).delete())); } catch { toast('Could not remove – try again'); }
}
const putTasks = (l: Task[]) => tkPut('tasks', l);

/** Stored groups in order, plus the built-in "Tasks" group when it is needed. */
function allGroups(): TGroup[] {
  const gs = [...groups].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  const known = new Set(gs.map(g => g.id));
  if (!known.has(DEF_GROUP) && (!gs.length || tasks.some(t => !t.group || !known.has(t.group))))
    gs.unshift({ id: DEF_GROUP, name: 'Tasks', color: G_COLORS[0], order: -1 });
  return gs;
}
const groupOfTask = (t: Task): string => (t.group && groups.some(g => g.id === t.group) ? t.group : DEF_GROUP);
const groupById = (id: string): TGroup => allGroups().find(g => g.id === id) || { id, name: 'Tasks', color: G_COLORS[0], order: -1 };
let folded: string[] = [];
try { folded = JSON.parse(localStorage.getItem('studiohq.folded') || '[]'); } catch { folded = []; }

function dueTag(d?: string): string {
  if (!d) return '';
  const n = diffD(d, TODAY);
  const cls = n < 0 ? 'late' : n === 0 ? 'today' : n <= 7 ? 'soon' : '';
  const txt = n < 0 ? 'Overdue · ' + short(d) : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : short(d);
  return `<span class="due ${cls}">${esc(txt)}</span>`;
}
const OPEN_IC = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/></svg>';
function taskRow(t: Task, score = -1): string {
  const subs = t.subs || [], nd = subs.filter(x => x.done).length, notes = !!(t.notes || '').trim();
  const meta = (t.star ? '<em class="tk-star" title="Important">★</em>' : '')
    + (subs.length ? `<em class="tk-subn${nd === subs.length ? ' all' : ''}" title="Subitems done">↳ ${nd}/${subs.length}</em>` : '')
    + (notes ? '<em class="tk-noten" title="Has notes">✎ notes</em>' : '');
  return `<div class="tk-row${t.done ? ' done' : ''}" data-row="${esc(t.id)}"${score >= 0 ? ` style="--heat:${heat(score).toFixed(2)}"` : ''}>
    <input type="checkbox" class="tk-cb" data-tkdone="${esc(t.id)}" ${t.done ? 'checked' : ''} aria-label="Mark “${esc(t.title)}” done">
    <div class="tk-t" data-tkopen="${esc(t.id)}" role="button" tabindex="0"><span class="tk-title">${esc(t.title)}</span>${meta ? `<span class="tk-meta">${meta}</span>` : ''}</div>
    ${dueTag(t.done ? undefined : t.due)}
    <button class="tk-open" data-tkopen="${esc(t.id)}" title="Open task – subitems &amp; notes">${OPEN_IC}Open</button>
    <button class="x" data-tkdel="${esc(t.id)}" aria-label="Delete “${esc(t.title)}”">✕</button></div>`;
}
function groupHTML(g: TGroup): string {
  const mine = tasks.filter(t => groupOfTask(t) === g.id && !t.archived);
  // Quietly most-urgent first (overdue, due soon, starred, "urgent"-sounding, waiting a while…)
  const sc = new Map(mine.map(t => [t.id, urgency(t, TODAY)]));
  const open = mine.filter(t => !t.done).sort((a, b) => sc.get(b.id)! - sc.get(a.id)! || (a.due || '9999').localeCompare(b.due || '9999') || a.created - b.created);
  const done = mine.filter(t => t.done).sort((a, b) => (b.doneAt || b.created) - (a.doneAt || a.created));
  const pct = mine.length ? Math.round(done.length / mine.length * 100) : 0;
  const isFolded = folded.includes(g.id);
  const name = tgRename === g.id
    ? `<form class="tg-ren" data-tgren="${esc(g.id)}"><input name="name" value="${esc(g.name)}" aria-label="Group name" maxlength="60" data-k="r:${esc(g.id)}" required></form>`
    : `<h4 data-tgname="${esc(g.id)}" title="Tap to rename">${esc(g.name)}</h4>`;
  return `<section class="tg${isFolded ? ' folded' : ''}" style="--g:${esc(g.color)}">
   <div class="tg-h">
    <button class="tg-fold" data-tgfold="${esc(g.id)}" aria-expanded="${!isFolded}" aria-label="${isFolded ? 'Show' : 'Hide'} ${esc(g.name)}">${icon('next', 'ic chev')}</button>
    ${name}
    <span class="tg-n">${open.length} open${done.length ? ` · ${done.length} done` : ''}</span>
    ${mine.length ? `<span class="tg-prog" title="${pct}% done"><i style="width:${pct}%"></i></span>` : ''}
    <span class="tg-sp"></span>
    <button class="tg-btn tg-dot" data-tgcolor="${esc(g.id)}" title="Change colour" aria-label="Change colour of ${esc(g.name)}"><i></i></button>
    <button class="tg-btn" data-tgdel="${esc(g.id)}" data-n="${mine.length}" title="Delete group" aria-label="Delete group ${esc(g.name)}">✕</button>
   </div>
   ${isFolded ? '' : `<div class="tg-b">
    ${open.map(t => taskRow(t, sc.get(t.id))).join('')}
    <form class="tg-add" data-tgadd="${esc(g.id)}" autocomplete="off">
     <input name="title" placeholder="+ Add task" aria-label="New task in ${esc(g.name)}" data-k="a:${esc(g.id)}:title">
     <input name="due" type="date" aria-label="Due date (optional)" title="Due date (optional)" data-k="a:${esc(g.id)}:due">
     <button class="pri small">Add</button>
    </form>
    ${done.length ? `<details class="tk-done" ${openDone.includes(g.id) ? 'open' : ''} data-tgdone="${esc(g.id)}"><summary>Completed <span>${done.length}</span></summary>${done.map(t => taskRow(t)).join('')}<button class="small ghost" data-tgclear="${esc(g.id)}" type="button" title="Tidy them away – they stay in Done &amp; dusted">Tidy away completed</button></details>` : ''}
   </div>`}
  </section>`;
}
let tgRename = '', openDone: string[] = [], focusEditor = false;
function renderTasks(): void {
  renderHeroNotes();
  // Keep whatever is being typed (and the cursor) when live updates redraw the list.
  const keep = new Map<string, string>();
  $$<HTMLInputElement>('#tkList [data-k]').forEach(i => { if (i.value) keep.set(i.dataset.k!, i.value); });
  const act = document.activeElement as HTMLInputElement | null;
  const focusK = act?.dataset?.k && act.closest('#tkList') ? act.dataset.k : '';
  const caret = focusK && typeof act!.selectionStart === 'number' ? act!.selectionStart : null;
  openDone = $$<HTMLDetailsElement>('#tkList details[data-tgdone]').filter(d => d.open).map(d => d.dataset.tgdone!).concat(openDone.filter(id => !document.querySelector(`[data-tgdone="${CSS.escape(id)}"]`)));
  const openN = tasks.filter(t => !t.done).length;
  $('#tkCount').textContent = openN ? String(openN) : '';
  $('#tkList').innerHTML = allGroups().map(groupHTML).join('');
  $$<HTMLInputElement>('#tkList [data-k]').forEach(i => {
    const v = keep.get(i.dataset.k!);
    if (v != null && !i.dataset.k!.startsWith('e:') && !i.dataset.k!.startsWith('r:')) i.value = v;
    else if (v != null && (i.dataset.k!.startsWith('e:') || i.dataset.k!.startsWith('r:')) && focusK) i.value = v;
  });
  const ed = document.querySelector<HTMLInputElement>('#tkList [data-tke] input[name=title], #tkList [data-tgren] input');
  const f = focusK ? document.querySelector<HTMLInputElement>(`#tkList [data-k="${CSS.escape(focusK)}"]`) : null;
  if (ed && (focusEditor || !f)) { focusEditor = false; ed.focus(); ed.select(); }
  else if (f) { f.focus(); if (caret != null) try { f.setSelectionRange(caret, caret); } catch { /* date inputs */ } }
  $('#tkWhere').textContent = tkLocal() ? 'The database is not connected, so tasks are saved in this browser only.' : '';
  renderDoneLog();
  refreshTaskCard();
}
function renderDoneLog(): void {
  $('#tkLog').innerHTML = doneLogHTML(tasks, allGroups(), groupOfTask, TODAY, logRange);
}
$('#tkLog').addEventListener('click', e => {
  const r = closest(e, '[data-lr]')?.dataset.lr as LogRange | undefined;
  if (r) { logRange = r; renderDoneLog(); }
});
/** A tiny burst of sparkles from the tick box (CSS only, removed on the next redraw). */
function sparkle(row: HTMLElement): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = row.querySelector('.tk-cb');
  if (!box) return;
  const r = box.getBoundingClientRect(), rr = row.getBoundingClientRect();
  const cols = ['#14B6F8', '#F860C8', '#8f8ff5', '#F5B301'];
  for (let i = 0; i < 8; i++) {
    const s = document.createElement('i');
    const a = (i / 8) * Math.PI * 2;
    s.className = 'tk-spark';
    s.style.cssText = `left:${r.left - rr.left + r.width / 2}px;top:${r.top - rr.top + r.height / 2}px;--dx:${Math.cos(a) * 22}px;--dy:${Math.sin(a) * 22}px;background:${cols[i % 4]}`;
    row.appendChild(s);
  }
}
function newGroupColor(): string {
  const used = groups.map(g => g.color);
  return G_COLORS.find(c => !used.includes(c)) || G_COLORS[groups.length % G_COLORS.length];
}
$('#tgNew').onclick = async () => {
  const order = Math.max(0, ...allGroups().map(g => g.order)) + 1;
  const g: TGroup = { id: uid('G'), name: 'New group', color: newGroupColor(), order };
  tgRename = g.id; focusEditor = true;
  if (folded.includes(g.id)) folded = folded.filter(x => x !== g.id);
  await tkPut('taskGroups', [g]);
  renderTasks();
};
const saveGroup = (id: string, patch: Partial<TGroup>): Promise<boolean> => tkPut('taskGroups', [{ ...groupById(id), ...patch }]);
$('#v-todo').addEventListener('change', e => {
  const box = e.target as HTMLInputElement, id = box.dataset?.tkdone;
  const t = id && tasks.find(x => x.id === id);
  if (!t) return;
  if (box.checked) {
    const row = box.closest<HTMLElement>('.tk-row');
    if (row) { row.classList.add('completing'); sparkle(row); }
    setTimeout(() => void putTasks([{ ...t, done: true, doneAt: Date.now() }]), 450);
  } else void putTasks([{ ...t, done: false, doneAt: undefined, archived: false }]);
});
$('#v-todo').addEventListener('toggle', e => {
  const d = e.target as HTMLDetailsElement;
  const id = d.dataset?.tgdone;
  if (id) openDone = d.open ? [...new Set([...openDone, id])] : openDone.filter(x => x !== id);
}, true);
$('#v-todo').addEventListener('click', e => {
  const del = closest(e, '[data-tkdel]')?.dataset.tkdel;
  if (del) { void tkDrop('tasks', [del]); return; }
  const op = closest(e, '[data-tkopen]');
  if (op?.dataset.tkopen) { openTaskCard(op.dataset.tkopen, op.closest<HTMLElement>('.tk-row, .lg-it') || op); return; }
  const fold = closest(e, '[data-tgfold]')?.dataset.tgfold;
  if (fold) {
    folded = folded.includes(fold) ? folded.filter(x => x !== fold) : [...folded, fold];
    try { localStorage.setItem('studiohq.folded', JSON.stringify(folded)); } catch { /* ignore */ }
    renderTasks(); return;
  }
  const ren = closest(e, '[data-tgname]')?.dataset.tgname;
  if (ren) { tgRename = ren; focusEditor = true; renderTasks(); return; }
  const col = closest(e, '[data-tgcolor]')?.dataset.tgcolor;
  if (col) { const g = groupById(col); void saveGroup(col, { color: G_COLORS[(G_COLORS.indexOf(g.color) + 1) % G_COLORS.length] }); return; }
  const clr = closest(e, '[data-tgclear]')?.dataset.tgclear;
  if (clr) { void putTasks(tasks.filter(t => t.done && !t.archived && groupOfTask(t) === clr).map(t => ({ ...t, archived: true }))); toast('Tidied away – still in Done & dusted'); return; }
  const gd = closest(e, '[data-tgdel]');
  if (gd?.dataset.tgdel) {
    const id = gd.dataset.tgdel, n = Number(gd.dataset.n || 0);
    if (gd.dataset.arm !== '1') {
      gd.dataset.arm = '1';
      gd.textContent = n ? `Delete group + ${n} task${n === 1 ? '' : 's'}?` : 'Delete group?';
      gd.classList.add('arm');
      setTimeout(() => { if (gd.isConnected) { gd.dataset.arm = ''; gd.textContent = '✕'; gd.classList.remove('arm'); } }, 3500);
      return;
    }
    const ids = tasks.filter(t => groupOfTask(t) === id).map(t => t.id);
    void tkDrop('tasks', ids).then(() => (groups.some(g => g.id === id) ? tkDrop('taskGroups', [id]) : renderTasks()));
    toast('Group deleted');
  }
});
$('#v-todo').addEventListener('submit', e => {
  const form = e.target as HTMLFormElement;
  const val = (n: string) => ((form.elements.namedItem(n) as HTMLInputElement | null)?.value || '').trim();
  if (form.dataset.tgadd) {
    e.preventDefault();
    const title = val('title');
    if (!title) return;
    const gid = form.dataset.tgadd;
    const t: Task = { id: uid('T'), title, due: val('due'), done: false, created: Date.now(), group: gid };
    void putTasks([t]).then(ok => {
      if (!ok) return;
      const box = document.querySelector<HTMLFormElement>(`[data-tgadd="${CSS.escape(gid)}"]`);
      if (box) { box.reset(); box.querySelector<HTMLInputElement>('input[name=title]')?.focus(); }
    });
    return;
  }
  if (form.dataset.tgren) {
    e.preventDefault();
    const id = form.dataset.tgren, name = val('name');
    tgRename = '';
    if (name) void saveGroup(id, { name }); else renderTasks();
    return;
  }
});
// Leaving the rename box saves it, like a spreadsheet cell.
$('#v-todo').addEventListener('focusout', e => {
  const input = e.target as HTMLInputElement;
  const form = input.closest<HTMLFormElement>('[data-tgren]');
  if (!form || form.contains(e.relatedTarget as Node | null)) return;
  setTimeout(() => { if (tgRename === form.dataset.tgren && form.isConnected) form.requestSubmit(); }, 0);
});
$('#v-todo').addEventListener('keydown', e => {
  if (e.key === 'Escape' && tgRename) { tgRename = ''; renderTasks(); }
  const op = (e.target as HTMLElement).closest<HTMLElement>('.tk-t[data-tkopen]');
  if (op && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openTaskCard(op.dataset.tkopen!, op.closest<HTMLElement>('.tk-row') || op); }
});
initTaskCard($('#tkPop'), {
  get: id => tasks.find(t => t.id === id),
  groups: allGroups,
  groupOf: groupOfTask,
  save: t => { const before = tasks.find(x => x.id === t.id); return putTasks([t]).then(ok => { if (ok) void notifyTask(before, t); return ok; }); },
  remove: id => { void tkDrop('tasks', [id]); toast('Task deleted'); },
  people: () => { if (!people.length) void refreshPeople(); return people.filter(p => p.email !== meL()).map(p => p.name).filter(Boolean); },
  toast,
});

/* Excel / CSV import: Task, Due date, Notes and Group columns (by header name), or A–D in that order. */
$('#tkImport').onclick = () => fld('#tkFile').click();
$('#tkTemplate').onclick = () => {
  const due = addD(TODAY, 7).split('-').reverse().join('/');
  const csv = 'Task,Due date,Notes,Group\r\n' +
    `Email costume order reminder,${due},Performance Team families,Shylah to ask Sophie\r\n` +
    'Mel Lincon - tuition hold,,Start date 1 Feb,Tuition hold for 2027\r\n' +
    'Post holiday workshop on BAND,,,\r\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv' }));
  a.download = 'task-list-template.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
let pendingGroups: string[] = [];
$('#tkFile').addEventListener('change', async e => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  let rows: string[][];
  try { rows = await readSheet(file); }
  catch { toast('Could not read that file – save it as .xlsx or .csv and try again'); return; }
  const head = (rows[0] || []).map(h => h.toLowerCase());
  const find = (...names: string[]) => head.findIndex(h => names.some(n => h.includes(n)));
  let gi = find('group', 'category', 'section', 'list');
  let ti = head.findIndex((h, i) => i !== gi && ['task', 'title', 'to do', 'todo', 'item', 'name'].some(n => h.includes(n)));
  let di = find('due', 'date', 'deadline', 'when'), ni = find('note', 'detail', 'comment', 'description');
  const hasHead = ti >= 0 || di >= 0 || ni >= 0 || gi >= 0;
  if (!hasHead) { ti = 0; di = 1; ni = 2; gi = 3; } else if (ti < 0) ti = [0, 1, 2, 3].find(i => ![di, ni, gi].includes(i)) ?? 0;
  const now = Date.now();
  const raw = rows.slice(hasHead ? 1 : 0).map(r => ({
    title: (r[ti] || '').trim(), due: di >= 0 ? toDate(r[di] || '') : '', notes: ni >= 0 ? (r[ni] || '').trim() : '', gname: gi >= 0 ? (r[gi] || '').trim() : '',
  })).filter(t => t.title).slice(0, 500);
  if (!raw.length) { toast('No tasks found in that file'); return; }
  pendingGroups = [...new Set(raw.map(r => r.gname).filter(Boolean))];
  pending = raw.map((r, i) => ({ id: uid('T') + i, title: r.title, due: r.due, notes: r.notes, done: false, created: now + i, group: r.gname ? 'name:' + r.gname : '' }));
  const existing = new Set(allGroups().map(g => g.name.toLowerCase()));
  const fresh = pendingGroups.filter(n => !existing.has(n.toLowerCase()));
  const anyBlank = raw.some(r => !r.gname);
  $('#iInfo').textContent = `Found ${pending.length} task${pending.length === 1 ? '' : 's'} in “${file.name}”.` +
    (fresh.length ? ` New group${fresh.length === 1 ? '' : 's'} will be created: ${fresh.join(', ')}.` : '') + ' Check them, then tap Add.';
  $('#iGroupBox').classList.toggle('hide', !anyBlank);
  fld('#iGroup').innerHTML = allGroups().map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('');
  $('#iPrev').innerHTML = `<table><thead><tr><th>Task</th><th>Due</th><th>Notes</th><th>Group</th></tr></thead><tbody>${raw.slice(0, 50).map(t =>
    `<tr><td>${esc(t.title)}</td><td>${esc(t.due ? short(t.due) : '–')}</td><td>${esc(t.notes)}</td><td>${esc(t.gname || '—')}</td></tr>`).join('')}</tbody></table>${raw.length > 50 ? `<p class="note">…and ${raw.length - 50} more.</p>` : ''}`;
  $('#iGo').textContent = `Add ${pending.length} task${pending.length === 1 ? '' : 's'}`;
  showOv('#iov');
});
$('#iGo').onclick = async () => {
  if (!pending.length) return;
  // Match group names to existing groups (ignoring case); create the rest.
  const byName = new Map(allGroups().map(g => [g.name.toLowerCase(), g.id]));
  const made: TGroup[] = [];
  let order = Math.max(0, ...allGroups().map(g => g.order));
  for (const n of pendingGroups) {
    if (byName.has(n.toLowerCase())) continue;
    const used = [...groups, ...made].map(g => g.color);
    const g: TGroup = { id: uid('G'), name: n, color: G_COLORS.find(c => !used.includes(c)) || G_COLORS[(groups.length + made.length) % G_COLORS.length], order: ++order };
    made.push(g); byName.set(n.toLowerCase(), g.id);
  }
  const fallback = fld('#iGroup').value || DEF_GROUP;
  const list = pending.map(t => ({ ...t, group: t.group?.startsWith('name:') ? byName.get(t.group.slice(5).toLowerCase()) || fallback : fallback }));
  if (made.length && !(await tkPut('taskGroups', made))) return;
  if (await putTasks(list)) { pending = []; pendingGroups = []; hideOv('#iov'); toast(`Added ${list.length} task${list.length === 1 ? '' : 's'}`); }
};

/* ---------- home + tool dashboards ---------- */
const extOrHash = (u: string): string => (u.startsWith('#') ? `href="${esc(u)}"` : `href="${esc(u)}" target="_blank" rel="noopener"`);
/** Small reminder tags under the title on the landing page. */
function renderHeroNotes(): void {
  const el = document.getElementById('heroNotes');
  if (!el) return;
  const open = tasks.filter(t => !t.done && t.due);
  const tLate = open.filter(t => t.due! < TODAY).length, tToday = open.filter(t => t.due === TODAY).length;
  const ms = markers();
  const cLate = ms.filter(x => x.k !== 'ev' && x.d < TODAY && !isDone(x)).length;
  const cToday = ms.filter(x => x.k !== 'ev' && x.d === TODAY && !isDone(x)).length;
  const next = ms.filter(x => x.k === 'ev' && x.d >= TODAY).sort((a, b) => (a.d < b.d ? -1 : 1))[0];
  const n = (c: number, one: string, many: string): string => `${c} ${c === 1 ? one : many}`;
  const tags: string[] = [];
  const tag = (href: string, cls: string, text: string) => tags.push(`<a class="hn ${cls}" href="${href}"><i></i>${esc(text)}</a>`);
  if (tLate + cLate) tag('#todo', 'late', n(tLate + cLate, 'thing overdue', 'things overdue'));
  if (tToday) tag('#todo', 'today', n(tToday, 'task due today', 'tasks due today'));
  if (cToday) tag('#todo', 'today', n(cToday, 'email / BAND step today', 'email / BAND steps today'));
  if (next) {
    const days = diffD(next.d, TODAY);
    tag('#calendar', 'next', `Next event: ${next.c.title} · ${days === 0 ? 'today' : days === 1 ? 'tomorrow' : 'in ' + days + ' days'}`);
  }
  if (!(tLate + cLate + tToday + cToday)) tags.unshift('<span class="hn clear"><i></i>All clear for today</span>');
  el.innerHTML = tags.join('');
}
function renderHome(): void {
  const h = new Date().getHours();
  const long = new Date().toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('#greet').innerHTML = `<span>${h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'}</span><b>${esc(long)}</b>`;
  renderHeroNotes();
  renderFeatCal();
  // Dashboards A–Z (the Events Calendar has its own big card above).
  // Teachers only get the Staff Hub, which opens the site straight away.
  const staff = isStaff();
  const tiles: [string, string][] = [
    ...TOOLS.filter(t => t.id !== 'calendar' && (staff || t.id === 'staffhub')).map((t): [string, string] => [t.name, `
   <div class="tile" style="--c:${t.color}">
    <a class="tmain" ${!staff && !t.url.startsWith('#') ? extOrHash(t.url) : `href="${t.url.startsWith('#') ? esc(t.url) : '#tool/' + t.id}"`}><i>${icon(t.icon)}</i><b>${esc(t.name)}</b><small>${esc(t.id === 'vault' ? VAULT_QUIPS[Math.floor(Math.random() * VAULT_QUIPS.length)] : t.sub)}</small></a>
    ${t.url.startsWith('#') || !staff ? '' : `<a class="tgo" ${extOrHash(t.url)} aria-label="Open ${esc(t.name)} in a new tab" title="Open ${esc(t.name)}">${icon('ext')}</a>`}
   </div>`]),
    ...(!staff ? [] : [['Resources', `<div class="tile" style="--c:#1A9FDB"><a class="tmain" href="#links"><i>${icon('folder')}</i><b>Resources</b><small>All studio links</small></a></div>`],
    ['Studio info', `<div class="tile" style="--c:#5B7FA6"><a class="tmain" href="#info"><i>${icon('info')}</i><b>Studio info</b><small>Addresses, rules & dates</small></a></div>`]] as [string, string][]),
  ];
  $('#tiles').innerHTML = tiles.sort((a, b) => az(a[0], b[0])).map(x => x[1]).join('');
}
/** Home page: this month's Events Calendar at a glance; a click opens the real calendar on that day. */
let fcYm = TODAY.slice(0, 7);
function renderFeatCal(): void {
  const [y, m1] = fcYm.split('-').map(Number), m = m1 - 1;
  const first = new Date(y, m, 1);
  $('#fcMonth').textContent = first.toLocaleDateString('en-AU', { month: 'short', year: 'numeric' });
  $('#fcIcon').innerHTML = icon('calendar');
  const by: Record<string, CalItem[]> = {};
  for (const x of items()) if (x.src !== 'h') (by[x.d] ??= []).push(x);
  const start = new Date(first);
  const tip = (x: CalItem): string => (x.start && !x.allDay ? fmtT(x.start) + ' ' : '') + x.title;
  start.setDate(1 - ((first.getDay() + 6) % 7));
  let h = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => `<span class="fc-dow">${d}</span>`).join('');
  for (let i = 0; i < 42; i++) {
    const dt = new Date(start);
    dt.setDate(start.getDate() + i);
    if (i === 35 && dt.getMonth() !== m) break;
    const s = ymd(dt), hol = shown('hol') && holMap[s], cel = hol ? '' : celebOf(s);
    const list = (by[s] || []).sort((a, b) => (a.allDay ? 0 : 1) - (b.allDay ? 0 : 1) || toMin(a.start) - toMin(b.start));
    h += `<span class="fc-d${dt.getMonth() !== m ? ' out' : ''}${s === TODAY ? ' today' : ''}${hol ? ' hol' : ''}${cel ? ' celeb' : ''}" data-fcday="${s}"${hol || cel ? ` title="${esc(hol || cel)}"` : ''}><b>${dt.getDate()}</b>${list.map(x => `<i style="--c:${esc(x.color)}" title="${esc(tip(x))}">${esc(x.title)}</i>`).join('')}${hol || cel ? holScene(hol || cel) : ''}</span>`;
  }
  $('#fcGrid').innerHTML = h;
  const next = bookings.filter(b => b.date >= TODAY && b.status !== 'Cancelled')
    .sort((a, b) => (a.date + (a.start || '') < b.date + (b.start || '') ? -1 : 1)).slice(0, 3);
  $('#fbNext').innerHTML = next.length
    ? `<h4>Coming up</h4>${next.map(b => `<a href="#calendar" data-fcday="${esc(b.date)}" style="--c:${esc(bookingCol(b))}"><i></i><span><b>${esc(bookingParts(b)[0])}</b> · ${esc(bookingParts(b)[1])}<small>${esc(b.date === TODAY ? 'Today' : short(b.date))} ${esc(fmtT(b.start))}${b.studio ? ' · ' + esc(b.studio) : ''}</small></span></a>`).join('')}`
    : '';
}
document.addEventListener('click', e => {
  const d = closest(e, '[data-fcday]')?.dataset.fcday;
  if (!d || !closest(e, '#feat')) return;
  cur = d; miniYm = d.slice(0, 7);
  if (!phone()) view = 'month';
  if (location.hash !== '#calendar') location.hash = '#calendar';
});
const fcShift = (n: number): void => {
  const d = parse(fcYm + '-01');
  d.setMonth(d.getMonth() + n);
  fcYm = ymd(d).slice(0, 7);
  renderFeatCal();
};
$('#fcPrev').onclick = () => fcShift(-1);
$('#fcNext').onclick = () => fcShift(1);
$('#fbBook').onclick = () => { location.hash = '#calendar'; openBooking(null, TODAY, ''); };
function feedHTML(kinds?: Kind[], bookingsOnly?: boolean, empty = ''): string {
  const end = addD(TODAY, 21);
  if (bookingsOnly) {
    const bs = bookings.filter(b => b.date >= TODAY && b.date <= end && b.status !== 'Cancelled')
      .sort((a, b) => (a.date + a.start < b.date + b.start ? -1 : 1));
    return bs.map(b => `<div class="row" data-o="b|${esc(b.id)}" style="cursor:pointer"><span class="pill" style="--c:#5FA8A0">${esc(short(b.date))}</span><div class="t">${esc(bookingParts(b).join(' – '))}<small>${esc(fmtT(b.start))}–${esc(fmtT(b.end))} · ${esc(b.studio || '')}</small></div></div>`).join('')
      || `<p class="note">${esc(empty)}</p>`;
  }
  const ms = markers().filter(x => kinds?.includes(x.k) && ((x.d >= TODAY && x.d <= end) || (x.k !== 'ev' && x.d < TODAY && !isDone(x))))
    .sort((a, b) => (a.d < b.d ? -1 : 1));
  return ms.map(x => `<div class="frow${x.d < TODAY ? ' late' : ''}"><span class="fd">${x.d < TODAY ? 'Overdue' : x.d === TODAY ? 'Today' : esc(short(x.d))}</span>${rowHTML(x)}</div>`).join('')
    || `<p class="note">${esc(empty)}</p>`;
}
function renderTool(): void {
  if (!route.startsWith('tool/')) return;
  const t = toolOf(route.slice(5));
  const el = $('#v-tool');
  if (!t) { el.innerHTML = '<p class="note">That dashboard does not exist. <a href="#home">Back to home</a></p>'; return; }
  const ta = document.activeElement?.id === 'noteTxt' ? fld('#noteTxt').value : null;
  el.innerHTML = `
  <a class="crumb" href="#home">${icon('back')}All dashboards</a>
  <div class="thero" style="--c:${t.color}">
   <i>${icon(t.icon)}</i>
   <div class="tt"><h2>${esc(t.name)}</h2><p>${esc(t.about)}</p></div>
   <div class="tact">
    <a class="btn pri big" ${extOrHash(t.url)}>Open ${esc(t.name)} ${icon('ext')}</a>
    <button class="btn" data-copy="${esc(t.url)}">${icon('copy')}Copy link</button>
   </div>
  </div>
  <div class="dgrid">
   ${t.feed ? `<div class="card span2"><h3>${icon('bell')}${esc(t.feed.title)}</h3><p class="note" style="margin:-4px 0 8px">Next 3 weeks, plus anything overdue. Tick to mark done, or tap to open.</p>${feedHTML(t.feed.kinds, t.feed.bookings, t.feed.empty)}</div>` : ''}
   ${t.links?.length ? `<div class="card"><h3>${icon('folder')}Useful links</h3><div class="qlinks">${t.links.map(([n, u]) => `<a ${extOrHash(u)}>${esc(n)}${icon(u.startsWith('#') ? 'next' : 'ext')}</a>`).join('')}</div></div>` : ''}
   ${t.tips?.length ? `<div class="card"><h3>${icon('info')}Good to know</h3><ul class="tips">${t.tips.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
   <div class="card"><h3>${icon('doc')}My notes</h3>
    <textarea id="noteTxt" rows="5" placeholder="${db ? 'Reminders for next time… (type @ to mention someone)' : 'Notes can’t be saved – the database is not connected'}" ${db ? '' : 'disabled'}>${esc(ta ?? notes[t.id] ?? '')}</textarea>
    <div class="acts"><button class="pri small" id="noteSave" data-tool="${esc(t.id)}" ${db ? '' : 'disabled'}>Save notes</button>${t.id === 'bitwarden' ? '<span class="note">No passwords here, please.</span>' : ''}</div>
   </div>
  </div>`;
  if (ta !== null) fld('#noteTxt').focus();
}
$('#v-tool').addEventListener('click', e => {
  const c = closest(e, '[data-copy]');
  if (c?.dataset.copy) { copy(c.dataset.copy); return; }
  const s = closest(e, '#noteSave');
  if (s?.dataset.tool) {
    const id = s.dataset.tool, text = fld('#noteTxt').value;
    void save('notes/' + id, { id, text }).then(ok => { if (ok) notes[id] = text; });
  }
});

/* ---------- light / dark toggle: Auto follows the device ---------- */
type Theme = 'auto' | 'light' | 'dark';
const THEME_NEXT: Record<Theme, Theme> = { auto: 'light', light: 'dark', dark: 'auto' };
const THEME_LABEL: Record<Theme, string> = { auto: 'Auto', light: 'Light', dark: 'Dark' };
const THEME_ICON: Record<Theme, string> = { auto: 'auto', light: 'sun', dark: 'moon' };
function getTheme(): Theme {
  const t = document.documentElement.dataset.theme;
  return t === 'light' || t === 'dark' ? t : 'auto';
}
function setTheme(t: Theme): void {
  if (t === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  try { if (t === 'auto') localStorage.removeItem('theme'); else localStorage.setItem('theme', t); } catch { /* private mode */ }
  const b = $('#themeBtn');
  b.innerHTML = icon(THEME_ICON[t]) + `<span>${THEME_LABEL[t]}</span>`;
  const note = t === 'auto' ? 'following your device' : t + ' mode';
  b.title = `Theme: ${note}. Tap to switch to ${THEME_LABEL[THEME_NEXT[t]]}.`;
  b.setAttribute('aria-label', `Theme: ${note}. Switch to ${THEME_LABEL[THEME_NEXT[t]]}`);
}
$('#themeBtn').onclick = () => { setTheme(THEME_NEXT[getTheme()]); toast('Theme: ' + THEME_LABEL[getTheme()]); };
setTheme(getTheme());
$('#linkcols').addEventListener('click', e => {
  const id = closest(e, '[data-dl]')?.dataset.dl;
  if (id && db) db.doc('links/' + id).delete().then(() => toast('Link removed'), () => toast('Could not remove'));
});
$<HTMLFormElement>('#lform').addEventListener('submit', e => {
  e.preventDefault();
  let url = fld('#l_url').value.trim();
  if (!/^https?:\/\//.test(url)) url = 'https://' + url;
  url = url.replace(/^http:/, 'https:');
  const id = 'L' + Date.now().toString(36);
  const link: LinkItem = { id, title: fld('#l_title').value.trim(), url, group: fld('#l_group').value };
  void save('links/' + id, link).then(ok => { if (ok) { $<HTMLFormElement>('#lform').reset(); rGroup = ''; } });
});

/* ---------- comms editor ---------- */
const F: CommTextField[] = ['title', 'eventDate', 'eventEnd', 'eventNote', 'audience', 'channel', 'band', 'status', 'prepDate', 'sendDate', 'bandDate', 'followDate', 'dueDate', 'deadline', 'template', 'subject', 'body', 'bandPost', 'notes', 'label'];
/** Text areas keep their whitespace; everything else is trimmed. */
const UNTRIMMED: CommTextField[] = ['body', 'bandPost', 'notes'];
const checkbox = (k: DoneKind) => $<HTMLInputElement>('#d_' + k);
function openEdit(id: string | null, date?: string): void {
  const c: Comm | undefined = id ? comms.find(x => x.id === id)
    : { id: '', title: '', eventDate: date || '', channel: 'DSP Email + BAND', band: 'All Studio Groups', audience: 'All Enrolled Families', status: 'Draft', done: {} };
  if (!c) return;
  editing = { ...c, done: { ...(c.done || {}) } };
  fillForm(editing);
  draftStart('m', c.id);
  hideOv('#dov');
  showOv('#ov');
  fld('#f_title').focus();
}
function fillForm(c: Comm): void {
  $('#mTitle').textContent = c.id ? c.id : 'New comms event';
  for (const f of F) fld('#f_' + f).value = c[f] ?? '';
  paintPickers();
  attCur = (c.attachments || []).map(a => ({ ...a })); attNew = []; renderAtt();
  void fillThumbs();
  for (const k of DONE_KINDS) checkbox(k).checked = !!c.done?.[k];
  $('#mDel').classList.toggle('hide', !c.id);
  $('#mDel').textContent = 'Delete this event';
}
function readForm(): Comm {
  const o: Comm = { ...(editing ?? { id: '', title: '' }) };
  for (const f of F) {
    const raw = fld('#f_' + f).value;
    o[f] = UNTRIMMED.includes(f) ? raw : raw.trim();
  }
  o.done = {};
  for (const k of DONE_KINDS) if (checkbox(k).checked) o.done[k] = true;
  if (attCur.length) o.attachments = attCur.map(a => ({ ...a })); else delete o.attachments;
  return o;
}
/* ---------- attachments on a comms event ---------- */
let attCur: Att[] = [], attNew: string[] = [], attBusy = 0;
const attUp: { id: string; name: string }[] = [];
function renderAtt(): void {
  $('#attList').innerHTML = attCur.map(a => `<div class="att-i">
   <button type="button" class="att-th${a.thumb || thumbCache.get(a.path) ? ' pic' : ''}" data-aview="${esc(a.path)}" aria-label="View ${esc(a.name)}" tabindex="-1">${a.thumb || thumbCache.get(a.path) ? `<img src="${esc(a.thumb || thumbCache.get(a.path) || '')}" alt="">` : `<span aria-hidden="true">${fileIcon(a)}</span>`}</button>
   <button type="button" class="att-n" data-aview="${esc(a.path)}" title="View ${esc(a.name)}"><b>${esc(a.name)}</b><small>${esc(fileSize(a.size))}</small></button>
   <button type="button" class="att-b" data-adl="${esc(a.path)}" aria-label="Download ${esc(a.name)}" title="Download">⬇</button>
   <button type="button" class="att-b att-x" data-arem="${esc(a.path)}" aria-label="Remove ${esc(a.name)}" title="Remove">${ICON.x}</button></div>`).join('')
    + attUp.map(u => `<div class="att-i up"><span class="att-th" aria-hidden="true"><span>⏳</span></span><span class="att-n"><b>${esc(u.name)}</b><small>Uploading…</small></span></div>`).join('');
}
async function downloadAtt(a: Att): Promise<void> {
  const url = await attLink(a);
  if (!url) { toast('Could not open that file'); return; }
  const l = document.createElement('a');
  l.href = url; l.download = a.name; l.rel = 'noopener';
  document.body.appendChild(l); l.click(); l.remove();
}
async function addFiles(files: FileList | File[]): Promise<void> {
  for (const f of [...files]) {
    if (f.size > MAX_MB * 1024 * 1024) { toast(`${f.name} is over ${MAX_MB} MB – too big to attach`); continue; }
    const u = { id: crypto.randomUUID(), name: f.name };
    attUp.push(u); attBusy++; renderAtt();
    const r = await uploadAtt(f);
    attUp.splice(attUp.indexOf(u), 1); attBusy--;
    if (typeof r === 'string') toast(r);
    else if ($('#ov').classList.contains('hide')) void removeAtts([r.path]); // form closed while uploading
    else { attCur.push(r); attNew.push(r.path); }
    renderAtt();
  }
}
$('#attIn').addEventListener('change', e => {
  const i = e.target as HTMLInputElement;
  if (i.files?.length) void addFiles(i.files);
  i.value = '';
});
const attDrop = $('#attDrop');
attDrop.addEventListener('dragover', e => { e.preventDefault(); attDrop.classList.add('over'); });
attDrop.addEventListener('dragleave', () => attDrop.classList.remove('over'));
attDrop.addEventListener('drop', e => { e.preventDefault(); attDrop.classList.remove('over'); if (e.dataTransfer?.files.length) void addFiles(e.dataTransfer.files); });
$('#attList').addEventListener('click', e => {
  const vw = closest(e, '[data-aview]');
  if (vw) { viewAtt(attCur, attCur.findIndex(x => x.path === vw.dataset.aview)); return; }
  const dl = closest(e, '[data-adl]');
  const a = dl && attCur.find(x => x.path === dl.dataset.adl);
  if (a) { void downloadAtt(a); return; }
  const rm = closest(e, '[data-arem]');
  if (rm) {
    const p = rm.dataset.arem || '';
    attCur = attCur.filter(x => x.path !== p);
    // a file added just now (never saved) can go straight away
    if (attNew.includes(p)) { attNew = attNew.filter(x => x !== p); void removeAtts([p]); }
    renderAtt();
  }
});
/** Pictures attached before thumbnails existed: make them once (kept with the event on the next Save). */
async function fillThumbs(): Promise<void> {
  const list = attCur;
  void warmLinks(list);
  for (const a of list) {
    if (a.thumb) continue;
    const t = await thumbOf(a);
    if (list !== attCur) return; // another event was opened meanwhile
    if (t) { a.thumb = t; renderAtt(); }
  }
}
/* ---------- file viewer: look at an attachment first, download only if you want ---------- */
let vList: Att[] = [], vAt = 0, vSeq = 0;
function viewAtt(list: Att[], i: number): void {
  if (i < 0 || !list[i]) return;
  vList = list.map(a => ({ ...a })); vAt = i;
  void warmLinks(vList);
  showOv('#vov');
  void paintViewer();
}
async function paintViewer(): Promise<void> {
  const a = vList[vAt], seq = ++vSeq;
  $('#vIc').textContent = fileIcon(a);
  $('#vName').textContent = a.name;
  $('#vMeta').textContent = fileSize(a.size) + (vList.length > 1 ? ` · ${vAt + 1} of ${vList.length}` : '');
  $$('.vnav').forEach(b => b.classList.toggle('hide', vList.length < 2));
  const body = $('#vBody'), open = $<HTMLAnchorElement>('#vOpen');
  body.innerHTML = '<p class="vload">Opening…</p>';
  open.classList.add('hide');
  const quick = a.thumb || thumbCache.get(a.path) || '';
  if (quick && viewKind(a) === 'image') { body.dataset.k = 'image'; body.innerHTML = `<img class="vthumb" src="${esc(quick)}" alt="">`; }
  const url = await attLink(a, false);
  if (seq !== vSeq) return; // moved on to another file meanwhile
  if (!url) { body.innerHTML = '<p class="vload">Could not open this file. Try Download instead.</p>'; return; }
  const k = viewKind(a);
  open.href = url; open.classList.toggle('hide', k === 'none');
  body.dataset.k = k;
  if (k === 'image') {
    const img = new Image();
    img.alt = a.name; img.decoding = 'async'; img.src = url;
    const show = (): void => { if (seq === vSeq) { body.innerHTML = ''; body.appendChild(img); } };
    if (img.complete) show(); else { img.onload = show; img.onerror = () => { if (seq === vSeq) body.innerHTML = '<p class="vload">Could not show this picture. Try Download instead.</p>'; }; }
    preloadNext();
    return;
  }
  preloadNext();
  body.innerHTML = k === 'pdf' ? `<iframe src="${esc(url)}#view=FitH" title="${esc(a.name)}"></iframe>`
    : k === 'video' ? `<video src="${esc(url)}" controls playsinline></video>`
    : k === 'audio' ? `<div class="vnone"><span aria-hidden="true">🎵</span><audio src="${esc(url)}" controls></audio></div>`
    : k === 'text' ? `<iframe src="${esc(url)}" title="${esc(a.name)}"></iframe>`
    : `<div class="vnone"><span aria-hidden="true">${fileIcon(a)}</span><b>No preview for this kind of file</b><small>Word, Excel and similar files open after you download them.</small><button type="button" class="pri" data-vdl>⬇ Download ${esc(a.name)}</button></div>`;
}
/** Quietly load the next and previous pictures so flipping through is instant. */
function preloadNext(): void {
  for (const d of [1, -1]) {
    const n = vList[(vAt + d + vList.length) % vList.length];
    if (n && vList.length > 1 && viewKind(n) === 'image') void attLink(n, false).then(u => { if (u) { const i = new Image(); i.decoding = 'async'; i.src = u; } });
  }
}
function closeViewer(): void { hideOv('#vov'); vSeq++; $('#vBody').innerHTML = ''; }
function vStep(d: number): void { if (vList.length > 1) { vAt = (vAt + d + vList.length) % vList.length; void paintViewer(); } }
$('#vClose').onclick = closeViewer;
$('#vPrev').onclick = () => vStep(-1);
$('#vNext').onclick = () => vStep(1);
$('#vDl').onclick = () => { if (vList[vAt]) void downloadAtt(vList[vAt]); };
$('#vBody').addEventListener('click', e => { if (closest(e, '[data-vdl]') && vList[vAt]) void downloadAtt(vList[vAt]); });
$('#vov').addEventListener('click', e => { if (e.target === e.currentTarget) closeViewer(); });
// Esc / arrow keys work on the viewer only (the event form behind stays open)
addEventListener('keydown', e => {
  if ($('#vov').classList.contains('hide')) return;
  if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); closeViewer(); }
  else if (e.key === 'ArrowLeft') { e.stopPropagation(); vStep(-1); }
  else if (e.key === 'ArrowRight') { e.stopPropagation(); vStep(1); }
}, true);
const closeEdit = (): void => { hideOv('#ov'); editing = null; };
$('#mClose').onclick = closeEdit;
$('#dClose').onclick = () => hideOv('#dov');
$$('[data-close]').forEach(b => { b.onclick = () => { const o = b.closest('.ov'); o?.classList.add('hide'); if (o?.id !== 'lbov') form = null; if (o?.id === 'tov') resetTeacherForm(); }; });
$$('.ov').forEach(o => o.addEventListener('click', e => {
  if (e.target !== o) return;
  o.classList.add('hide');
  if (o.id === 'ov') editing = null; else if (o.id !== 'lbov') form = null;
}));
addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  // Esc on an open dropdown list just closes the list, not the whole form
  try { if (document.querySelector('select:open') || (e.target as Element).closest?.('select')?.matches(':open')) return; } catch { /* older browsers: no :open */ }
  if (popAt) { closePop(); return; }
  $$('.ov').forEach(o => o.classList.add('hide'));
  editing = null;
  form = null;
});
$('#mSave').onclick = async () => {
  const o = readForm();
  if (!o.title) { toast('Add a title first'); return; }
  if (!o.id) {
    const nums = comms.map(c => { const m = /^COM-(\d+)$/.exec(c.id); return m ? Number(m[1]) : 0; });
    o.id = 'COM-' + pad(Math.max(86, ...nums) + 1);
  }
  if (attBusy) { toast('Wait for the files to finish uploading'); return; }
  const was = (editing?.attachments || []).map(a => a.path);
  if (await save('comms/' + o.id, o)) {
    draftDone();
    // files taken off this event are deleted for good once it's saved
    void removeAtts(was.filter(p => !attCur.some(a => a.path === p)));
    closeEdit();
  }
};
$('#mDel').onclick = e => { if (editing) void armDel(e.currentTarget as HTMLElement, 'comms/' + editing.id, '#ov'); };
const setD = (f: CommTextField, v: string): void => { fld('#f_' + f).value = v; };
$('#r2').onclick = () => {
  const ev = fld('#f_eventDate').value;
  if (!ev) return toast('Set the event date first');
  setD('prepDate', addD(ev, -16)); setD('sendDate', addD(ev, -14)); setD('bandDate', addD(ev, -14)); setD('followDate', addD(ev, -4));
};
$('#r4').onclick = () => {
  const du = fld('#f_dueDate').value;
  if (!du) return toast('Set the payment due date first');
  setD('prepDate', addD(du, -30)); setD('sendDate', addD(du, -28)); setD('bandDate', addD(du, -28)); setD('followDate', addD(du, -4));
};
$('#rc').onclick = () => {
  const ev = fld('#f_eventDate').value, n = +fld('#rn').value || 0;
  if (!ev) return toast('Set the event date first');
  setD('sendDate', addD(ev, -n)); setD('bandDate', addD(ev, -n)); setD('prepDate', addD(ev, -n - 3));
};
$('#cpS').onclick = () => copy(fld('#f_subject').value);
$('#cpB').onclick = () => copy(fld('#f_body').value);
$('#cpP').onclick = () => copy(fld('#f_bandPost').value);

/* ---------- event pop-up card (like Google Calendar) ---------- */
type PopAt = { s: string; id: string; k?: Kind; d?: string };
let popAt: PopAt | null = null;
const ICON = {
  edit: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  del: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>',
  mail: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  x: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
};
const popPath = (p: PopAt): string => ({ m: 'comms/', b: 'bookings/', e: 'events/' } as Record<string, string>)[p.s] + p.id;
const popObj = (p: PopAt): Comm | Booking | CalEvent | undefined =>
  p.s === 'm' ? comms.find(c => c.id === p.id) : p.s === 'b' ? bookings.find(b => b.id === p.id) : events.find(x => x.id === p.id);
const pRow = (icon: string, html: string): string => (html ? `<div class="prow"><span class="pic">${icon}</span><div>${html}</div></div>` : '');
const dateRange = (a?: string, b?: string): string => esc(nice(a)) + (b && b > (a || '') ? ' – ' + esc(nice(b)) : '');
/* ---------- birthdays: a little party in the pop-up ---------- */
let bdayConfetti = ''; // confetti plays once each time a birthday is opened (not on every redraw)
const isBday = (title = '', cal = ''): boolean => /birthday|b-?day/i.test(cal) || /birthday|\bb-?day\b|bday/i.test(title);
/** "Shy's B-day" -> "Shy"; "Birthday – Mia" -> "Mia". */
function bdayName(title: string): string {
  let n = title.replace(/['’]s\s+(b-?day|birthday|bday).*$/i, '');
  if (n === title) n = title.replace(/\b(happy\s+)?(b-?day|birthday|bday)\b/gi, '').replace(/^[\s\-–—:·]+|[\s\-–—:·!]+$/g, '');
  return n.trim().slice(0, 30);
}
const BDAY_WISH = ['Wishing you the happiest day!', 'Hope your day is full of cake and dancing 💃', 'Time to party! 🥳', 'Have the most fabulous day ✨', 'Sending big birthday hugs 💖'];
function bdayHTML(title: string, id: string): string {
  const n = bdayName(title);
  const wish = BDAY_WISH[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % BDAY_WISH.length];
  return `<div class="pbday"><svg class="pcake" viewBox="0 0 60 60" aria-hidden="true">
   <ellipse cx="30" cy="53" rx="25" ry="4" fill="#E9D8E4"/>
   <rect x="10" y="34" width="40" height="18" rx="5" fill="#F7B6D2"/><path d="M10 40 q5 4 10 0 q5 4 10 0 q5 4 10 0 q5 4 10 0" stroke="#fff" stroke-width="2.4" fill="none"/>
   <rect x="15" y="22" width="30" height="13" rx="4" fill="#FFF1D6"/><path d="M15 27 q3.75 3 7.5 0 q3.75 3 7.5 0 q3.75 3 7.5 0 q3.75 3 7.5 0" stroke="#E0479E" stroke-width="2" fill="none"/>
   <circle cx="18" cy="46" r="1.1" fill="#1A9FDB"/><circle cx="27" cy="48" r="1.1" fill="#F6C443"/><circle cx="38" cy="46" r="1.1" fill="#5FC9BB"/><circle cx="44" cy="48" r="1.1" fill="#fff"/>
   ${[22, 30, 38].map((x, i) => `<rect x="${x - 1.3}" y="12" width="2.6" height="10" rx="1" fill="${['#1A9FDB', '#E0479E', '#5FC9BB'][i]}"/><path class="pflame" style="animation-delay:${i * 0.18}s" d="M${x} 4 q3 4 0 7 q-3 -3 0 -7z" fill="#FFB238"/>`).join('')}
  </svg><div><b>Happy birthday${n ? ', ' + esc(n) : ''}! 🎉</b><small>${esc(wish)}</small></div></div>`;
}
function confettiHTML(): string {
  const cols = ['#E0479E', '#F6C443', '#1A9FDB', '#5FC9BB', '#A98BC5', '#F860C8'];
  return `<div class="pconf" aria-hidden="true">${Array.from({ length: 22 }, (_, i) =>
    `<i style="left:${(i * 4.6 + (i % 3) * 3) % 100}%;background:${cols[i % cols.length]};animation-delay:${(i % 7) * 0.09}s;--r:${(i % 2 ? 1 : -1) * (180 + i * 25)}deg;--x:${(i % 5 - 2) * 9}px"${i % 3 === 0 ? ' class="o"' : ''}></i>`).join('')}</div>`;
}
function renderPop(): void {
  const p = popAt;
  const o = p && popObj(p);
  if (!p || !o) { closePop(); return; }
  const sc: LabelScope = p.s === 'b' ? 'b' : 'e', lab = labelIn(sc, o.label);
  let title = '', when = '', body = '', color = lab?.color || '#1A9FDB', mail = false, confetti = '';
  if (p.s === 'm') {
    const c = o as Comm;
    title = c.title;
    color = lab?.color || kc('ev');
    when = p.k && p.k !== 'ev' ? `<b>${esc(KL[p.k])}</b> · ${esc(nice(p.d))}` : c.eventDate ? dateRange(c.eventDate, c.eventEnd) : esc(c.eventNote || 'Date TBC');
    if (p.k && p.k !== 'ev' && c.eventDate) when += `<small>Event: ${dateRange(c.eventDate, c.eventEnd)}</small>`;
    body += pRow('👥', [c.audience, c.channel, c.band].filter(Boolean).map(esc).join(' · '));
    const steps = KINDS.slice(1).filter(([k, , f]) => c[f] || k === 'due' && c.deadline).map(([k, l, f]) =>
      `<label class="pstep${p.k === k ? ' cur' : ''}" style="--c:${kc(k as Kind)}"><input type="checkbox" data-tick="${esc(c.id)}|${k}" ${c.done?.[k as DoneKind] ? 'checked' : ''}><span>${esc(l)}</span><em>${esc(c[f] ? short(c[f]) : c.deadline || '')}</em></label>`).join('');
    body += pRow('🗓', steps ? `<div class="psteps">${steps}</div>` : '');
    body += pRow('✉', c.subject ? `<b>${esc(c.subject)}</b>` : '');
    body += pRow('📎', (c.attachments || []).map(a => `<button type="button" class="patt" data-patt="${esc(a.path)}" title="View ${esc(a.name)}">${a.thumb || thumbCache.get(a.path) ? `<img src="${esc(a.thumb || thumbCache.get(a.path) || '')}" alt="">` : fileIcon(a)} ${esc(a.name)}</button>`).join(''));
    mail = !!(c.subject || c.body);
    body += pRow('📝', notesHTML(c.notes));
  } else if (p.s === 'b') {
    const b = o as Booking, t = teacherOf(b.teacher);
    const mins = toMin(b.end) - toMin(b.start);
    title = bookingTitle(b);
    color = lab?.color || bookingCol(b);
    const price = isHire(b) ? null : ratesOf(t)[String(mins)] ?? (b.rate !== '' && b.rate != null ? mins / 60 * +b.rate : null);
    when = `${esc(nice(b.date))} · ${esc(fmtT(b.start))} – ${esc(fmtT(b.end))}<small>${esc(durText(mins))}${price != null ? ' · ' + esc(money(price)) : ''}</small>`;
    if (isHire(b)) body += pRow('💬', b.reason ? esc(b.reason) : '');
    body += pRow('📍', esc(b.studio || ''));
    body += pRow('✔', `${esc(b.status)}`);
    body += pRow('📝', notesHTML(b.notes));
  } else {
    const ev = o as CalEvent, cal = calOf(ev.cal);
    title = ev.title;
    color = lab?.color || cal?.color || '#1A9FDB';
    when = dateRange(ev.date, ev.endDate) + (ev.start && !ev.allDay ? ` · ${esc(fmtT(ev.start))}${ev.end ? ' – ' + esc(fmtT(ev.end)) : ''}` : '');
    body += pRow('📅', esc(cal?.name || ''));
    body += pRow('📝', notesHTML(ev.notes));
    if (isBday(ev.title, cal?.name)) {
      body = bdayHTML(ev.title, ev.id) + body;
      if (bdayConfetti !== ev.id) { bdayConfetti = ev.id; confetti = confettiHTML(); }
    }
  }
  const can = canEditItem(p.s, p.id);
  const labs = !can ? '' : `<div class="plabs"><span class="plabt">Status</span><button data-plab="" class="${!lab ? 'on' : ''}" style="--c:var(--mut)">Default</button>${labelsFor(sc).map(l =>
    `<button data-plab="${esc(l.id)}" class="${lab?.id === l.id ? 'on' : ''}" style="--c:${esc(l.color)}"><i></i>${esc(l.name)}</button>`).join('')}${isStaff() ? `<button data-lpedit="${sc}" class="pedit">✎ Edit labels</button>` : ''}</div>`;
  $('#pop').innerHTML = `<div class="ptools">${can ? `<button data-pe aria-label="Edit" title="Edit">${ICON.edit}</button><button data-pd aria-label="Delete" title="Delete">${ICON.del}</button>` : ''}${mail ? `<button data-pm aria-label="Copy email" title="Copy email (subject + body)">${ICON.mail}</button>` : ''}<button data-px aria-label="Close" title="Close">${ICON.x}</button></div>
  <div class="ptitle"><i style="background:${esc(color)}"></i><div><h3>${esc(title)}</h3><p>${when}</p></div></div>${body}${labs}${confetti}`;
}
function openPop(p: PopAt, anchor: HTMLElement): void {
  popAt = p;
  const pop = $('#pop');
  renderPop();
  pop.classList.remove('hide');
  if (innerWidth <= 600) { pop.style.left = pop.style.top = ''; return; } // phones: CSS shows it as a bottom sheet
  const r = anchor.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
  let left = r.right + 10;
  if (left + w > innerWidth - 10) left = r.left - w - 10;
  if (left < 10) left = Math.max(10, Math.min(innerWidth - w - 10, r.left));
  pop.style.left = left + 'px';
  pop.style.top = Math.max(10, Math.min(innerHeight - h - 10, r.top - 20)) + 'px';
}
/** Place a floating card beside an element (phones: CSS shows it as a bottom sheet instead). */
function floatNear(card: HTMLElement, anchor?: HTMLElement): void {
  card.style.left = card.style.top = '';
  if (!anchor || innerWidth <= 600) return;
  const r = anchor.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
  let left = r.right + 10;
  if (left + w > innerWidth - 10) left = r.left - w - 10;
  if (left < 10) left = Math.max(10, Math.min(innerWidth - w - 10, r.left));
  card.style.left = left + 'px';
  card.style.top = Math.max(10, Math.min(innerHeight - h - 10, r.top)) + 'px';
}
function closePop(): void { popAt = null; bdayConfetti = ''; $('#pop').classList.add('hide'); }
$('#pop').addEventListener('click', async e => {
  const p = popAt;
  if (!p) return;
  if (closest(e, '[data-px]')) { closePop(); return; }
  if (closest(e, '[data-pe]')) {
    closePop(); hideOv('#dov');
    if (p.s === 'm') openEdit(p.id); else if (p.s === 'b') openBooking(p.id); else openEvent(p.id);
    return;
  }
  const pa = closest(e, '[data-patt]');
  if (pa) {
    const list = comms.find(c => (c.attachments || []).some(x => x.path === pa.dataset.patt))?.attachments || [];
    viewAtt(list, list.findIndex(x => x.path === pa.dataset.patt));
    return;
  }
  if (closest(e, '[data-pm]')) {
    const c = comms.find(x => x.id === p.id);
    if (c) copy((c.subject ? c.subject + '\n\n' : '') + (c.body || ''));
    return;
  }
  const del = closest(e, '[data-pd]');
  if (del) {
    if (del.dataset.arm !== '1') {
      del.dataset.arm = '1'; del.classList.add('arm'); del.title = 'Click again to delete';
      toast('Click the bin again to delete');
      setTimeout(() => { del.dataset.arm = ''; del.classList.remove('arm'); }, 4000);
      return;
    }
    if (!db) return;
    const before = docNow(popPath(p));
    try {
      const kept = await keepBeforeDelete(popPath(p), before);
      await db.doc(popPath(p)).delete(); void notifyAfter(popPath(p), before, null); void notifyDeleted(popPath(p), before, kept);
      toast(isAdmin() ? 'Deleted – you can restore it from the bell for 30 days' : 'Deleted'); closePop();
    } catch { toast('Could not delete'); }
    return;
  }
  const pl = closest(e, '[data-plab]');
  if (pl) {
    const o = popObj(p);
    if (!o) return;
    const lab = pl.dataset.plab || '';
    if (lab === (o.label || '')) return;
    await save(popPath(p), { ...o, label: lab }, true);
    renderPop();
  }
});
addEventListener('resize', () => { if (popAt && innerWidth > 600) closePop(); });

/* ---------- clicks ---------- */
document.addEventListener('click', e => {
  const target = e.target as HTMLElement;
  // Check the click's path, not e.target: the card may have been redrawn (target detached) by a save during this click.
  const inPop = e.composedPath().includes($('#pop'));
  if (popAt && !inPop && !closest(e, '[data-o]') && !closest(e, '[data-id]') && !closest(e, '#lbov')) closePop();
  if (inPop) return;
  if (closest(e, '.ov .sheet') && !closest(e, '#dList')) return;
  const agAdd = closest(e, '[data-agadd]')?.dataset.agadd;
  if (agAdd) { chooser(agAdd, ''); return; }
  const pday = phone() && view === 'month' ? closest(e, '#calv .day') : null;
  if (pday?.dataset.d) {
    // phones: event bars are too small to aim at, so a tap picks the day and its list shows underneath
    cur = pday.dataset.d; miniYm = cur.slice(0, 7);
    renderCal();
    document.querySelector('.agenda')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return;
  }
  const o = closest(e, '[data-o]');
  if (o?.dataset.o) {
    const [s, id] = o.dataset.o.split('|');
    e.stopPropagation();
    const k = o.closest<HTMLElement>('[data-drag]')?.dataset.drag;
    const info = k ? JSON.parse(k) as { k?: Kind; d?: string } : {};
    openPop({ s, id, k: info.k || undefined, d: info.d }, o);
    return;
  }
  const r = closest(e, '[data-id]');
  if (r?.dataset.id && !target.matches('input')) {
    const [k, d] = (r.dataset.mk || '').split('|');
    openPop({ s: 'm', id: r.dataset.id, k: (k || undefined) as Kind | undefined, d: d || undefined }, r);
    return;
  }
  const mini = closest(e, '[data-mini]');
  if (mini?.dataset.mini) { cur = mini.dataset.mini; miniYm = cur.slice(0, 7); renderCal(); return; }
  const col = closest(e, '.col');
  if (col?.dataset.d && target === col) {
    const y = e.clientY - col.getBoundingClientRect().top;
    chooser(col.dataset.d, fromMin(Math.floor((y / PX * 60 + H0 * 60) / 30) * 30));
    return;
  }
  const ad = closest(e, '[data-allday]');
  if (ad?.dataset.d && target === ad) { chooser(ad.dataset.d, ''); return; }
  const day = closest(e, '.day');
  if (day?.dataset.d) {
    // "+N more" (and phones, where events are tiny dots) show the day's list; otherwise go straight to "Add on …".
    if (closest(e, '.more') || innerWidth <= 700) openDay(day.dataset.d, day); else chooser(day.dataset.d, '');
    return;
  }
  if (closest(e, '[data-add]')) openEdit(null, TODAY);
  if (target.id === 'openTeachers') { resetTeacherForm(); showOv('#tov'); }
  const dc = target.dataset?.delcal;
  if (dc) {
    e.preventDefault();
    if (target.dataset.arm !== '1') {
      target.dataset.arm = '1';
      target.textContent = 'Delete?';
      setTimeout(() => { target.dataset.arm = ''; target.textContent = '✕'; }, 3000);
      return;
    }
    if (db) db.doc('calendars/' + dc).delete().then(() => toast('Calendar removed – its events are hidden'), () => toast('Could not remove'));
  }
});
document.addEventListener('change', e => {
  const el = e.target as HTMLInputElement;
  const v = el.dataset?.vis;
  if (v != null) { setVis(v, el.checked); renderCal(); return; }
  const t = el.dataset?.tick;
  if (!t) return;
  const [id, k] = t.split('|') as [string, Kind];
  const c = comms.find(x => x.id === id);
  if (!c) return;
  void save('comms/' + id, { ...c, done: { ...(c.done || {}), [k]: el.checked } }, true);
});
$('#addBtn').onclick = () => chooser(cur, '');
$('#calFab').onclick = () => chooser(cur, '');

/* ---------- phones: swipe to change dates, press & hold an event to move it ---------- */
let swipe: { x: number; y: number; t: number } | null = null;
let suppressClick = 0;
type TouchDrag = { el: HTMLElement; info: DragState; x: number; y: number; ox: number; timer: number; on: boolean; ghost?: HTMLElement; over?: HTMLElement | null };
let tdrag: TouchDrag | null = null;
$('#calv').addEventListener('touchstart', e => {
  swipe = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() } : null;
}, { passive: true });
$('#calv').addEventListener('touchend', e => {
  const sw = swipe;
  swipe = null;
  if (!sw || tdrag?.on || Date.now() - suppressClick < 500) return;
  const t = e.changedTouches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y;
  if (Date.now() - sw.t > 700 || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
  shift(dx < 0 ? 1 : -1);
  const v = $('#calv');
  v.classList.remove('sw-l', 'sw-r');
  void v.offsetWidth;
  v.classList.add(dx < 0 ? 'sw-l' : 'sw-r');
}, { passive: true });
const endTouchDrag = (): void => {
  if (!tdrag) return;
  clearTimeout(tdrag.timer);
  tdrag.ghost?.remove();
  tdrag.el.classList.remove('lifted');
  $$('.over').forEach(x => x.classList.remove('over'));
  document.body.classList.remove('tdragging');
  tdrag = null;
};
document.addEventListener('touchstart', e => {
  if (e.touches.length !== 1) { endTouchDrag(); return; }
  const el = (e.target as HTMLElement).closest<HTMLElement>('#calv [data-drag]');
  if (!el?.dataset.drag) return;
  const t = e.touches[0], r = el.getBoundingClientRect();
  const info: DragState = { ...(JSON.parse(el.dataset.drag) as Omit<DragState, 'dy'>), dy: t.clientY - r.top };
  const td: TouchDrag = { el, info, x: t.clientX, y: t.clientY, ox: t.clientX - r.left, on: false, timer: 0 };
  tdrag = td;
  td.timer = window.setTimeout(() => {
    if (tdrag !== td) return;
    td.on = true;
    navigator.vibrate?.(12);
    const g = el.cloneNode(true) as HTMLElement;
    g.classList.add('tghost');
    g.removeAttribute('data-o');
    g.removeAttribute('data-drag');
    Object.assign(g.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: '0' });
    document.body.appendChild(g);
    td.ghost = g;
    el.classList.add('lifted');
    document.body.classList.add('tdragging');
  }, 420);
}, { passive: true });
document.addEventListener('touchmove', e => {
  const td = tdrag;
  if (!td) return;
  const t = e.touches[0];
  if (!td.on) { if (Math.hypot(t.clientX - td.x, t.clientY - td.y) > 8) endTouchDrag(); return; }
  e.preventDefault(); // holding an event: the finger moves it instead of scrolling the page
  if (td.ghost) { td.ghost.style.left = (t.clientX - td.ox) + 'px'; td.ghost.style.top = (t.clientY - td.info.dy) + 'px'; }
  const under = document.elementFromPoint(t.clientX, t.clientY)?.closest<HTMLElement>('[data-drop]') || null;
  if (under !== td.over) { td.over?.classList.remove('over'); under?.classList.add('over'); td.over = under; }
  const wb = document.getElementById('wb'); // near the top or bottom of the time grid: scroll it
  if (wb) { const r = wb.getBoundingClientRect(); if (t.clientY < r.top + 40) wb.scrollTop -= 10; else if (t.clientY > r.bottom - 40) wb.scrollTop += 10; }
}, { passive: false });
document.addEventListener('touchend', e => {
  const td = tdrag;
  if (!td) return;
  if (td.on) {
    suppressClick = Date.now();
    const t = e.changedTouches[0], tgt = td.over;
    if (tgt?.dataset.d) {
      let min: number | null = null;
      if (tgt.hasAttribute('data-time')) {
        const r = tgt.getBoundingClientRect();
        min = Math.round(((t.clientY - r.top - td.info.dy) / PX * 60 + H0 * 60) / 15) * 15;
        min = Math.max(H0 * 60, Math.min(H1 * 60 - 15, min));
      }
      const d = tgt.dataset.d, allDay = tgt.hasAttribute('data-allday');
      endTouchDrag();
      move(td.info, d, min, allDay);
      return;
    }
  }
  endTouchDrag();
});
document.addEventListener('touchcancel', endTouchDrag);
// the tap that ends a hold-and-move must not also open the event
document.addEventListener('click', e => { if (Date.now() - suppressClick < 450) { e.stopPropagation(); e.preventDefault(); } }, true);
document.addEventListener('contextmenu', e => { if ((e.target as HTMLElement).closest('#calv [data-drag]') && matchMedia('(pointer: coarse)').matches) e.preventDefault(); });
let wasPhone = phone(), was3 = threeDay();
addEventListener('resize', () => {
  if (phone() === wasPhone && threeDay() === was3) return;
  wasPhone = phone(); was3 = threeDay();
  if (location.hash.startsWith('#calendar')) renderCal();
});

$('#dAdd').onclick = e => chooser((e.currentTarget as HTMLElement).dataset.d || TODAY, '');
$('#addCal').onclick = () => openAddCal();
$('#sideT').onclick = () => $('#side').classList.toggle('open');
$('#view').onchange = e => { view = (e.target as HTMLSelectElement).value as View; weekScrolled = false; renderCal(); };
const shift = (n: number): void => {
  if (view === 'month') {
    const d = parse(cur.slice(0, 7) + '-01');
    d.setMonth(d.getMonth() + n);
    cur = ymd(d).slice(0, 7) === TODAY.slice(0, 7) ? TODAY : ymd(d);
  } else cur = addD(cur, n * (view === 'week' ? (threeDay() ? 3 : 7) : 1));
  miniYm = cur.slice(0, 7);
  renderCal();
};
const shiftMini = (n: number): void => {
  const d = parse(miniYm + '-01');
  d.setMonth(d.getMonth() + n);
  miniYm = ymd(d).slice(0, 7);
  renderSide();
};
$('#prev').onclick = () => shift(-1);
$('#next').onclick = () => shift(1);
$('#tdy').onclick = () => { cur = TODAY; miniYm = cur.slice(0, 7); renderCal(); };
$('#miniP').onclick = () => shiftMini(-1);
$('#miniN').onclick = () => shiftMini(1);
$('#q').addEventListener('input', renderReg);
for (const s of ['#a_color']) $(s).innerHTML = PAL.map(([c, n]) => `<option value="${c}">${n}</option>`).join('');

/* ---------- routing ---------- */
const ROUTES = ['home', 'tool', 'vault', 'calendar', 'todo', 'register', 'templates', 'links', 'info', 'users', 'trainer'];
function go(): void {
  const h = location.hash.slice(1);
  route = h.startsWith('tool/') ? h : ROUTES.includes(h) ? h : 'home';
  if (!canSee(route.split('/')[0])) route = 'home';
  const view = route.split('/')[0];
  if (view === 'users') void renderUsers();
  for (const r of ROUTES) $('#v-' + r).classList.toggle('hide', r !== view);
  $$('#nav a').forEach(a => {
    const on = a.dataset.r === view;
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    if (on && a.parentElement) { const n = a.parentElement; if (a.offsetLeft + a.offsetWidth > n.scrollLeft + n.clientWidth || a.offsetLeft < n.scrollLeft) n.scrollLeft = a.offsetLeft - 8; } // phones: keep the open page's tab in view
  });
  if (view === 'calendar') { weekScrolled = false; renderCal(); }
  if (view === 'home') renderHome();
  if (view === 'vault') showVault(); else leaveVault(); // leaving the Vault locks it
  document.body.classList.toggle('on-home', route === 'home'); // Sophie only lives on the home page
  document.body.classList.toggle('on-trainer', view === 'trainer'); // the trainer fills the screen below the header
  if (view === 'trainer') { fitTrainer(); if (me.email) void showTrainer(); } // only once signed in
  renderTool();
  scrollTo(0, 0);
}
/** The Class Trainer sits right under the header, whatever height the header wraps to. */
function fitTrainer(): void { document.documentElement.style.setProperty('--hdr-h', Math.ceil($('header').getBoundingClientRect().height) + 'px'); }
addEventListener('resize', () => { if (document.body.classList.contains('on-trainer')) fitTrainer(); });

initPickers();
initVault($('#v-vault'), { toast, copy });
initTrainer({
  host: $('#v-trainer'), canManage: () => isAdmin(), me: () => meL(), toast,
  // my Class Trainer progress, so it follows me between devices (quiet: no 'Saved' toast)
  saveRemote: (p: Progress) => save('trainer/' + meL(), { id: meL(), data: p.data, at: p.at }, true),
});
$('#acctTrn').onclick = () => { $('#acctMenu').classList.add('hide'); pickTrainerFile(); };
addEventListener('hashchange', go);

function renderAll(): void {
  renderCal(); renderTodo(); renderReg(); renderTpls(); renderLinks(); renderHome(); renderTool(); renderTasks(); renderInfo(); renderDraftBar();
  if (!$('#tov').classList.contains('hide')) renderTeachers();
  if (popAt) renderPop();
  if (route === 'users') refreshTeacherPicks();
  renderNotifs(); maybeRemind();
  (window as unknown as { sophieDress?: () => void }).sophieDress?.();
}
/* ---------- Studio info: cards owners can edit (kept in settings/info) ---------- */
interface InfoCard { id: string; title: string; kind: 'kv' | 'list' | 'hol'; rows: [string, string][] }
const INFO_DEFAULT: InfoCard[] = [
  { id: 'studio', title: 'The Avenue Performance Studio', kind: 'kv', rows: [
    ['Loftus', '131 Loftus Ave, Loftus NSW 2232'], ['Yarrawarrah', 'Cnr Old Bush Road & Laurina Avenue, Yarrawarrah NSW 2233'], ['Phone', '0485 013 723'],
    ['Classes', 'Ballet, Jazz, Tap, Hip Hop, Acro, Theatre. Preschool: Ready Set Dance, Ballet, Move, Acro, Grownup and Me. Performance & extension teams, adults, privates, holiday workshops.'],
    ['Client', 'Sophie Stewart']] },
  { id: 'rules', title: 'Sophie’s comms rules', kind: 'list', rows: [
    ['Events: at least 2 weeks’ notice, plus a reminder 3–5 days before.', ''], ['Payments: at least 4 weeks’ notice before any tuition, levy or costume deadline.', ''],
    ['Target it: send only to the groups it’s for (Preschool, Recreational, Performance Teams, School Pick-Up).', ''], ['Check dates: double-check every day/date pairing before sending in DSP.', '']] },
  { id: 'dates', title: '2027 key dates', kind: 'kv', rows: [
    ['11 Jan', 'Preschool / Ready Set classes resume'], ['18 Jan', 'Regular classes commence'], ['4 Feb', 'Performance Team Zoom, 7:00 PM'], ['16–21 Feb', 'Bring a Friend Week'],
    ['21 Feb', 'Kid Crew auditions'], ['7 Mar', 'Green & Gold Disco'], ['29–30 May', 'EBSDN West HQ'], ['24 Jul', 'EBSDN Engadine'], ['11 Sep', 'Live Dream Dance'],
    ['16–17 Oct', 'EBSDN Berkley'], ['12 Dec', 'End-of-Year Concert "Land Down Under", Inaburra PAC, Bangor']] },
  { id: 'pickup', title: 'School Pick-Up terms ($9)', kind: 'kv', rows: [['Term 1', '1 Feb – 9 Apr'], ['Term 2', '27 Apr – 2 Jul'], ['Term 3', '20 Jul – 24 Sep'], ['Term 4', '12 Oct – 17 Dec']] },
  { id: 'hols', title: 'NSW public holidays 2027', kind: 'hol', rows: HOL.filter(h => h[0] >= '2027').map(([d, n]): [string, string] => [d, n]) },
];
/** Holidays before 2027 stay on the calendar (not shown on the 2027 card). */
const HOL_BEFORE = HOL.filter(h => h[0] < '2027');
let info: InfoCard[] = JSON.parse(JSON.stringify(INFO_DEFAULT)) as InfoCard[];
let infoEdit = '', infoArm = '';
const canEditInfo = (): boolean => me.role === 'owner';
/** The holidays card drives the calendar's holiday list. */
function applyHolidays(): void {
  const hc = info.find(c => c.kind === 'hol');
  if (!hc) return;
  const list = hc.rows.filter(r => /^\d{4}-\d{2}-\d{2}$/.test(r[0]) && r[1].trim()).map((r): [string, string] => [r[0], r[1].trim()]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  for (const h of HOL_BEFORE) if (!list.some(x => x[0] === h[0])) list.unshift(h);
  HOL.splice(0, HOL.length, ...list);
  for (const k of Object.keys(holMap)) delete holMap[k];
  Object.assign(holMap, Object.fromEntries(list));
}
/** "Events: at least…" -> bold "Events:" then the rest. */
const boldLead = (t: string): string => { const m = /^([^:]{1,30}:)(.*)$/s.exec(t); return m ? `<b>${esc(m[1])}</b>${esc(m[2])}` : esc(t); };
function infoRowEdit(c: InfoCard, r: [string, string]): string {
  const del = `<button type="button" class="idel" data-idel aria-label="Remove this line" title="Remove">${ICON.x}</button>`;
  if (c.kind === 'list') return `<div class="irow one"><textarea data-a rows="2" placeholder="e.g. Events: at least 2 weeks’ notice">${esc(r[0])}</textarea>${del}</div>`;
  if (c.kind === 'hol') return `<div class="irow ihol"><input type="date" data-a value="${esc(r[0])}" aria-label="Date"><input data-b value="${esc(r[1])}" placeholder="Holiday name" aria-label="Holiday name">${del}</div>`;
  return `<div class="irow"><input data-a value="${esc(r[0])}" placeholder="Label" aria-label="Label"><input data-b value="${esc(r[1])}" placeholder="Details" aria-label="Details">${del}</div>`;
}
function infoCardHTML(c: InfoCard): string {
  if (infoEdit === c.id) return `<div class="card iedit" data-icard="${esc(c.id)}">
   <input class="ititle" data-ititle value="${esc(c.title)}" aria-label="Card title" placeholder="Card title">
   ${c.kind === 'hol' ? '<p class="note">These are also the holidays shown in the calendar.</p>' : `<label class="ikind">Show as <select data-ikind><option value="kv"${c.kind === 'kv' ? ' selected' : ''}>Label + details</option><option value="list"${c.kind === 'list' ? ' selected' : ''}>Numbered list</option></select></label>`}
   <div class="irows">${c.rows.map(r => infoRowEdit(c, r)).join('')}</div>
   <button type="button" class="iadd" data-iadd>+ Add ${c.kind === 'hol' ? 'a holiday' : 'a line'}</button>
   <div class="iacts"><button type="button" class="pri" data-isave>Save</button><button type="button" data-icancel>Cancel</button>
    ${c.kind === 'hol' ? '' : `<button type="button" class="idelcard" data-idelcard>${infoArm === c.id ? 'Tap again to delete' : 'Delete card'}</button>`}</div></div>`;
  const rows = [...c.rows].filter(r => r[0] || r[1]);
  const body = c.kind === 'list' ? `<ol class="rules">${rows.map(r => `<li>${boldLead(r[0])}</li>`).join('')}</ol>`
    : `<div class="kv">${(c.kind === 'hol' ? rows.sort((a, b) => (a[0] < b[0] ? -1 : 1)) : rows).map(([a, b]) => `<b>${esc(c.kind === 'hol' && /^\d{4}-/.test(a) ? short(a) : a)}</b><span>${esc(b)}</span>`).join('')}</div>`;
  return `<div class="card icard"><div class="ihead"><h3>${esc(c.title)}</h3>${canEditInfo() ? `<button type="button" class="ied" data-ied="${esc(c.id)}" aria-label="Edit ${esc(c.title)}" title="Edit">${icon('pen')}</button>` : ''}</div>${body || '<p class="note">Nothing here yet.</p>'}</div>`;
}
function renderInfo(force = false): void {
  if (infoEdit && !force) return; // don't wipe what's being typed
  $('#infoCols').innerHTML = info.map(infoCardHTML).join('')
    + (canEditInfo() && !infoEdit ? '<button type="button" class="card iaddcard" data-iaddcard>+ Add a card</button>' : '');
}
/** Read the card being edited back from its boxes. */
function readInfoCard(el: HTMLElement, c: InfoCard): InfoCard {
  const kind = (el.querySelector<HTMLSelectElement>('[data-ikind]')?.value as InfoCard['kind']) || c.kind;
  return {
    ...c, kind, title: el.querySelector<HTMLInputElement>('[data-ititle]')!.value.trim() || c.title,
    rows: [...el.querySelectorAll<HTMLElement>('.irow')].map((r): [string, string] => [
      r.querySelector<HTMLInputElement | HTMLTextAreaElement>('[data-a]')!.value.trim(), r.querySelector<HTMLInputElement>('[data-b]')?.value.trim() || '']),
  };
}
$('#infoCols').addEventListener('click', async e => {
  if (!canEditInfo()) return;
  const ed = closest(e, '[data-ied]');
  if (ed) { infoEdit = ed.dataset.ied || ''; infoArm = ''; renderInfo(true); $<HTMLInputElement>('#infoCols [data-ititle]').focus(); return; }
  if (closest(e, '[data-iaddcard]')) {
    const c: InfoCard = { id: uid('I'), title: 'New card', kind: 'kv', rows: [['', '']] };
    info = [...info, c]; infoEdit = c.id; renderInfo(true);
    const t = $<HTMLInputElement>('#infoCols [data-ititle]'); t.focus(); t.select(); return;
  }
  const el = closest(e, '[data-icard]');
  const c = el && info.find(x => x.id === el.dataset.icard);
  if (!el || !c) return;
  const swap = (n: InfoCard): void => { info = info.map(x => (x.id === n.id ? n : x)); };
  if (closest(e, '[data-iadd]')) {
    const n = readInfoCard(el, c); n.rows.push(['', '']); swap(n); renderInfo(true);
    const rs = $$<HTMLInputElement>('#infoCols .irow [data-a]'); rs[rs.length - 1]?.focus(); return;
  }
  const del = closest(e, '[data-idel]');
  if (del) {
    const i = [...el.querySelectorAll('.irow')].indexOf(del.closest('.irow')!);
    const n = readInfoCard(el, c); n.rows.splice(i, 1); swap(n); renderInfo(true); return;
  }
  if (closest(e, '[data-icancel]')) {
    infoEdit = ''; infoArm = '';
    // drop a brand-new card that was never saved, and put back the saved version of the rest
    const saved = savedInfo();
    info = saved; renderInfo(true); return;
  }
  if (closest(e, '[data-idelcard]')) {
    if (infoArm !== c.id) { infoArm = c.id; renderInfo(true); setTimeout(() => { if (infoArm === c.id) { infoArm = ''; if (infoEdit === c.id) renderInfo(true); } }, 3500); return; }
    const next = savedInfo().filter(x => x.id !== c.id);
    if (await save('settings/info', { id: 'info', cards: next })) { info = next; infoEdit = ''; infoArm = ''; renderInfo(true); toast('Card deleted'); }
    return;
  }
  if (closest(e, '[data-isave]')) {
    const n = readInfoCard(el, c);
    n.rows = n.rows.filter(r => r[0] || r[1]);
    if (n.kind === 'hol' && n.rows.some(r => !/^\d{4}-\d{2}-\d{2}$/.test(r[0]) || !r[1])) return toast('Give every holiday a date and a name');
    const next = [...savedInfo().filter(x => x.id !== n.id), n];
    const order = info.map(x => x.id);
    next.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    if (await save('settings/info', { id: 'info', cards: next }, true)) {
      info = next; infoEdit = ''; applyHolidays(); renderInfo(true); renderAll(); toast('Saved ✨');
    }
  }
});
$('#infoCols').addEventListener('keydown', e => {
  if (e.key === 'Escape' && infoEdit) { e.stopPropagation(); infoEdit = ''; info = savedInfo(); renderInfo(true); }
});
let infoSaved: InfoCard[] | null = null; // what the database has (null = never changed, use the built-in cards)
const savedInfo = (): InfoCard[] => JSON.parse(JSON.stringify(infoSaved || INFO_DEFAULT)) as InfoCard[];
renderInfo();

/* ---------- data ---------- */
async function save(path: string, data: unknown, quiet = false, prev?: unknown): Promise<boolean> {
  if (!db) { toast('Not saved – the database is not connected'); return false; }
  const before = prev !== undefined ? prev : docNow(path);
  try {
    await db.doc(path).set(data);
    if (!quiet) toast('Saved');
    void notifyAfter(path, before, data);
    return true;
  } catch {
    toast('Could not save – try again');
    return false;
  }
}
go();
renderAll();
initSophie(() => {
  const ms = markers();
  return {
    today: TODAY,
    events: ms.filter(m => m.k === 'ev').map(m => ({ d: m.d, title: m.c.title })).concat(events.map(e => ({ d: e.date, title: e.title })), HOL.map(([d, n]) => ({ d, title: n }))),
    overdue: ms.filter(m => m.k !== 'ev' && m.d < TODAY && !isDone(m)).length + tasks.filter(t => !t.done && t.due && t.due < TODAY).length,
  };
});
const loadTimer = setTimeout(() => { if (!loaded) $('#sync').textContent = 'Saved data is taking a while…'; }, 10000);
void (async () => {
  me = await signIn();
  applyRole();
  void initNotifs();
  db = supabaseDb() ?? (await window.claude?.use?.('db')) ?? null;
  if (!db) {
    clearTimeout(loadTimer); $('#sync').textContent = 'Not connected – changes stay on this device';
    tkLoadLocal();
    renderTasks();
    return;
  }
  const conn = db;
  const sub = <T>(col: string, fn: (a: T[]) => void): void => {
    conn.collection(col).onSnapshot(s => {
      fn(s.docs.map(d => { const data = d.data(); return { ...data, id: (data.id as string) || d.id } as T; }));
      loaded = true;
      clearTimeout(loadTimer);
      $('#sync').textContent = 'All changes saved';
      renderAll();
    }, () => { $('#sync').textContent = 'Could not load saved data'; });
  };
  const byName = <T extends { name?: string }>(a: T[]): T[] => a.sort((x, y) => az(x.name || '', y.name || ''));
  if (isStaff()) {
    sub<Progress & { id: string }>('trainer', a => { const mine = a.find(x => x.id === meL()); setRemote(mine ? { data: mine.data, at: +mine.at || 0 } : null); });
    sub<Comm>('comms', a => { comms = a; });
    sub<Template>('templates', a => { tpls = a.sort((x, y) => (x.id < y.id ? -1 : 1)); });
    sub<LinkItem>('links', a => { links = a; });
    sub<Task>('tasks', a => { tasks = a; });
    sub<TGroup>('taskGroups', a => { groups = a; });
  }
  sub<Label>('labels', a => { labels = sortLabels(a); labelsLoaded = true; maybeSeedLabels(); paintPickers(); renderLabelMgr(); });
  sub<{ id: string; seeded?: boolean; split?: boolean; colors?: Record<string, string> }>('settings', a => {
    settingsLoaded = true;
    const inf = (a as { id: string; cards?: InfoCard[] }[]).find(x => x.id === 'info');
    if (inf?.cards?.length) { infoSaved = inf.cards; if (!infoEdit) info = savedInfo(); applyHolidays(); }
    const cc = a.find(x => x.id === 'calColors');
    if (cc?.colors) { calColors = cc.colors; try { localStorage.setItem('hq-calcolors', JSON.stringify(cc.colors)); } catch { /* storage blocked */ } }
    const ls = a.find(x => x.id === 'labels');
    if (ls?.seeded) labelsSeeded = true;
    if (ls?.split) labelsSplit = true;
    maybeSeedLabels();
  });
  if (isStaff()) sub<{ id: string; text?: string }>('notes', a => { notes = Object.fromEntries(a.map(n => [n.id, n.text || ''])); });
  sub<Calendar>('calendars', a => { cals = byName(a); });
  sub<CalEvent>('events', a => { events = a; });
  sub<Booking>('bookings', a => { bookings = a; bookingsLoaded = true; maybeSeedLabels(); });
  // teachers' names/colours + their prices (kept apart so only owners/admins – and each teacher – see prices)
  let rawTeachers: Teacher[] = [], rateMap: Record<string, Partial<Teacher>> = {};
  const mergeTeachers = (): void => { teachers = byName(rawTeachers.map(t => ({ ...t, ...(rateMap[t.id] || {}) }))); };
  sub<Teacher>('teachers', a => { rawTeachers = a; mergeTeachers(); });
  sub<{ id: string; rates?: Record<string, number>; rate?: number | ''; per?: number }>('rates', a => {
    rateMap = Object.fromEntries(a.map(r => [r.id, { rates: r.rates, rate: r.rate ?? '', per: r.per }])); mergeTeachers();
  });
})();

/* ---------- role on screen, account menu ---------- */
function applyRole(): void {
  document.body.dataset.role = me.role;
  renderInfo();
  $('#acctBtn').textContent = (me.name || me.email || '?').trim().charAt(0).toUpperCase();
  $('#acctName').textContent = me.name || me.email;
  $('#acctMail').textContent = me.email;
  $('#acctRole').textContent = ROLE_INFO[me.role][0];
  $('#acctTrn').classList.toggle('hide', !isAdmin());
  go();
  renderAll();
}
$('#acctBtn').onclick = e => { e.stopPropagation(); $('#acctMenu').classList.toggle('hide'); };
document.addEventListener('click', e => { if (!(e.target as HTMLElement).closest('#acctMenu')) $('#acctMenu').classList.add('hide'); });
$('#acctOut').onclick = () => void signOut();
$<HTMLFormElement>('#acctPwForm').addEventListener('submit', async e => {
  e.preventDefault();
  const a = fld('#acctPw1').value, b = fld('#acctPw2').value;
  if (a.length < 8) return toast('Use at least 8 characters');
  if (a !== b) return toast('The two passwords don’t match');
  const err = await changePassword(a);
  if (err) return toast(err);
  fld('#acctPw1').value = fld('#acctPw2').value = '';
  $('#acctMenu').classList.add('hide');
  toast('Password changed ✨');
});

/* ---------- Users page (owners only) ---------- */
/** The teachers list can arrive after the Users page is drawn: fill its "Which teacher" lists again. */
function refreshTeacherPicks(): void {
  if (me.role !== 'owner') return;
  for (const t of $$<HTMLElement>('#uList .uteach')) t.textContent = teacherOf(t.dataset.tid || '')?.name || 'No teacher picked';
  for (const s of $$<HTMLSelectElement>('#u_teacher, #uList [data-uteach]')) {
    const v = s.matches('#u_teacher') ? s.value : members.find(m => m.email === s.closest<HTMLElement>('[data-u]')?.dataset.u)?.teacher_id;
    s.innerHTML = teacherOpts(v);
  }
}
async function renderUsers(fresh = true): Promise<void> {
  if (me.role !== 'owner') return;
  if (fresh) { members = await listMembers(); void listPeople().then(p => { people = p; }); }
  $('#uRoles').innerHTML = ROLES.map(r => `<li><b>${ROLE_INFO[r][0]}</b><span>${esc(ROLE_INFO[r][1])}</span></li>`).join('');
  fld('#u_teacher').innerHTML = teacherOpts(fld('#u_teacher').value);
  $('#uCount').textContent = members.length ? `(${members.length})` : '';
  const rank = (r: Role): number => ROLES.indexOf(r);
  const list = [...members].sort((a, b) => rank(a.role) - rank(b.role) || az(a.name || a.email, b.name || b.email));
  $('#uList').innerHTML = list.length ? list.map(m => {
    const self = m.email === me.email, open = uOpen === m.email;
    return `<div class="urow r-${m.role}${m.active ? '' : ' off'}${open ? ' open' : ''}" data-u="${esc(m.email)}">
     <div class="uwho"><i>${esc((m.name || m.email).charAt(0).toUpperCase())}</i>${uEdit === m.email
      ? `<form class="uname" data-uname><input name="n" value="${esc(m.name)}" maxlength="60" placeholder="First and last name" aria-label="Name for ${esc(m.email)}" autocomplete="off"><button type="submit" class="pri">Save</button><button type="button" data-uact="nocancel">Cancel</button></form>`
      : `<div><b>${esc(m.name || m.email)}${self ? ' <em>you</em>' : ''}<button type="button" class="upen" data-uact="name" aria-label="Change name for ${esc(m.email)}" title="Change name">${icon('pen')}</button></b><span>${esc(m.email)}</span></div>`}</div>
     <div class="utags">${m.active ? '' : '<span class="uoff">Paused</span>'}${m.role === 'teacher' ? `<span class="uteach" data-tid="${esc(m.teacher_id || '')}">${esc(teacherOf(m.teacher_id || '')?.name || 'No teacher picked')}</span>` : ''}<span class="urole">${ROLE_INFO[m.role][0]}</span></div>
     <button type="button" class="umore" data-uact="open" aria-expanded="${open}">Manage${icon('next')}</button>
     ${open ? `<div class="uset">
      <label>Role<select data-urole>${roleOpts(m.role)}</select></label>
      ${m.role === 'teacher' ? `<label>Which teacher<select data-uteach>${teacherOpts(m.teacher_id)}</select></label>` : ''}
      <div class="uacts">
       ${self ? '' : `<button type="button" data-uact="${m.active ? 'off' : 'on'}">${m.active ? 'Pause' : 'Let back in'}</button>`}
       <button type="button" data-uact="pw">New password</button>
       ${self ? '' : `<button type="button" class="udel" data-uact="del">${uArm === m.email ? 'Tap again to remove' : 'Remove'}</button>`}
      </div></div>` : ''}
    </div>`;
  }).join('') : '<p class="note">Nobody yet – add the first person on the left.</p>';
}
const genPw = (): string => {
  const w = ['Plie', 'Pointe', 'Tutu', 'Jazz', 'Twirl', 'Leap', 'Barre', 'Spin', 'Shimmy', 'Groove'];
  const r = crypto.getRandomValues(new Uint32Array(3));
  return w[r[0] % w.length] + w[r[1] % w.length] + (1000 + (r[2] % 9000));
};
$('#u_role').addEventListener('change', () => $('#uTeachWrap').classList.toggle('hide', fld('#u_role').value !== 'teacher'));
$('#uGen').onclick = () => { fld('#u_pw').value = genPw(); };
$<HTMLFormElement>('#uForm').addEventListener('submit', async e => {
  e.preventDefault();
  const body = { action: 'create', name: fld('#u_name').value.trim(), email: fld('#u_email').value.trim().toLowerCase(), role: fld('#u_role').value, teacher_id: fld('#u_teacher').value || null, password: fld('#u_pw').value };
  if (body.email === me.email.toLowerCase()) return toast('That’s your own email – add the new person’s email instead');
  if (members.some(m => m.email.toLowerCase() === body.email)) return toast('They’re already on the list – change their role there, or tap “New password”');
  if (body.role === 'teacher' && !body.teacher_id) return toast('Pick which teacher this is, so they can book their own lessons');
  if (body.password.length < 8) return toast('Make the password at least 8 characters (tap “Make one”)');
  const btn = $<HTMLButtonElement>('#uAdd'); btn.disabled = true;
  const r = await callFn('admin-users', body);
  btn.disabled = false;
  if (r.error) return toast(String(r.error));
  $('#uDone').innerHTML = `✅ <b>${esc(body.name || body.email)}</b> can sign in now. Send them: <code>${esc(body.email)}</code> · password <code>${esc(body.password)}</code> <button type="button" class="lnk" id="uCopy">Copy</button>`;
  $('#uDone').classList.remove('hide');
  $('#uCopy').onclick = () => copy(`Hi${body.name ? ' ' + body.name.split(' ')[0] : ''}! Here's your sign-in for The Avenue Studio HQ: ${location.origin}\nEmail: ${body.email}\nPassword: ${body.password}\n(You can change your password from the menu at the top right.)`);
  $<HTMLFormElement>('#uForm').reset(); $('#uTeachWrap').classList.add('hide');
  void renderUsers();
});
$('#uList').addEventListener('change', async e => {
  const t = e.target as HTMLSelectElement, email = t.closest<HTMLElement>('[data-u]')?.dataset.u;
  if (!email || !t.matches('[data-urole], [data-uteach]')) return;
  const patch: Partial<Member> = t.matches('[data-urole]') ? { role: t.value as Role, ...(t.value !== 'teacher' ? { teacher_id: null } : {}) } : { teacher_id: t.value || null };
  const err = await updateMember(email, patch);
  toast(err || 'Saved');
  void renderUsers();
});
$('#uList').addEventListener('click', async e => {
  const b = closest(e, '[data-uact]'), email = b?.closest<HTMLElement>('[data-u]')?.dataset.u;
  if (!b || !email) return;
  const act = b.dataset.uact;
  if (act === 'open') { uOpen = uOpen === email ? '' : email; uArm = ''; void renderUsers(false); return; }
  if (act === 'name' || act === 'nocancel') {
    uEdit = act === 'name' ? email : ''; await renderUsers(false);
    if (uEdit) { const i = $<HTMLInputElement>('#uList [data-uname] input'); i.focus(); i.select(); }
    return;
  }
  if (act === 'on' || act === 'off') { toast((await updateMember(email, { active: act === 'on' })) || (act === 'on' ? 'They can sign in again' : 'Paused – they can’t get in until you let them back')); void renderUsers(); return; }
  if (act === 'pw') {
    const pw = genPw();
    const r = await callFn('admin-users', { action: 'password', email, password: pw });
    if (r.error) return toast(String(r.error));
    $('#uDone').innerHTML = `🔑 New password for <b>${esc(email)}</b>: <code>${esc(pw)}</code> <button type="button" class="lnk" id="uCopy">Copy</button>`;
    $('#uDone').classList.remove('hide');
    $('#uCopy').onclick = () => copy(pw);
    return;
  }
  if (act === 'del') {
    if (uArm !== email) { uArm = email; void renderUsers(false); setTimeout(() => { if (uArm === email) { uArm = ''; void renderUsers(false); } }, 3500); return; }
    uArm = '';
    const r = await callFn('admin-users', { action: 'delete', email });
    toast(r.error ? String(r.error) : 'Removed – they can’t sign in any more');
    void renderUsers();
  }
});
$('#uList').addEventListener('submit', async e => {
  const f = e.target as HTMLFormElement, email = f.closest<HTMLElement>('[data-u]')?.dataset.u;
  if (!f.matches('[data-uname]') || !email) return;
  e.preventDefault();
  const name = (f.elements.namedItem('n') as HTMLInputElement).value.trim().replace(/\s+/g, ' ');
  if (!name) return toast('Type a name first');
  const err = await updateMember(email, { name });
  if (err) return toast(err);
  if (email === me.email) { me.name = name; applyRole(); }
  uEdit = ''; toast('Name saved');
  void renderUsers();
});
$('#uList').addEventListener('keydown', e => {
  if (e.key === 'Escape' && uEdit && (e.target as HTMLElement).closest('[data-uname]')) { e.preventDefault(); e.stopPropagation(); uEdit = ''; void renderUsers(false); }
});
/* ---------- @mentions & notifications ---------- */
function meL(): string { return (me.email || '').toLowerCase(); }
let peopleAsk = 0;
/** Load the names again (e.g. they weren't ready yet); at most every 5 seconds. */
async function refreshPeople(): Promise<void> {
  if (Date.now() - peopleAsk < 5000) return;
  peopleAsk = Date.now();
  people = await listPeople();
}
// Anyone can @mention anyone who can sign in (except themselves).
enableMentions('#e_notes, #b_notes, #f_notes, #noteTxt', () => (!people.length && void refreshPeople(), people).filter(p => p.email !== meL()));
const notesHTML = (t?: string): string => (t ? mentionHTML(t, people, meL()) : '');

/** The saved copy of a record, before it changes (to see what's new). */
function docNow(path: string): unknown {
  const i = path.indexOf('/'), col = path.slice(0, i), id = path.slice(i + 1);
  if (col === 'bookings') return bookings.find(x => x.id === id);
  if (col === 'events') return events.find(x => x.id === id);
  if (col === 'comms') return comms.find(x => x.id === id);
  if (col === 'notes') return id in notes ? { id, text: notes[id] } : undefined;
  return undefined;
}
const COMM_KS: [Kind, string][] = [['ev', 'eventDate'], ['due', 'dueDate'], ['send', 'sendDate'], ['prep', 'prepDate'], ['band', 'bandDate'], ['fol', 'followDate']];
type Doc = Record<string, string | undefined>;
/** What a notification opens: [ref, calendar day, title]. */
function refOf(col: string, id: string, o: Doc): Pick<NewNotif, 'ref' | 'day' | 'title'> {
  if (col === 'bookings') return { ref: 'b|' + id, day: o.date || '', title: bookingTitle(o as unknown as Booking) };
  if (col === 'events') return { ref: 'e|' + id, day: o.date || '', title: o.title || 'an event' };
  if (col === 'comms') {
    const k = COMM_KS.find(([, f]) => o[f]);
    return { ref: `m|${id}|${k?.[0] || ''}`, day: k ? o[k[1]] || '' : '', title: o.title || 'a comms event' };
  }
  return { ref: 'note|' + id, day: '', title: (toolOf(id)?.name || 'Dashboard') + ' notes' };
}
/** To-do notes: tell people newly @mentioned in a task. */
async function notifyTask(before: Task | undefined, t: Task): Promise<void> {
  if (!people.length || !meL()) return;
  const was = new Set(mentionedIn(before?.notes || '', people).map(p => p.email));
  const rows: NewNotif[] = mentionedIn(t.notes || '', people)
    .filter(p => !was.has(p.email) && p.email !== meL())
    .map(p => ({ to_email: p.email, from_email: meL(), from_name: me.name || me.email, kind: 'mention', title: t.title || 'a task', body: snippet(t.notes || '', p.name), ref: 'task|' + t.id, day: '' }));
  if (rows.length) await sendNotifs(rows);
}
const lessonWhen = (b: Booking): string => `${short(b.date)} · ${fmtT(b.start)} – ${fmtT(b.end)}${b.studio ? ' · ' + b.studio : ''}`;
/** "Sat, 7 Mar 2027 · 6:00 pm" for a new calendar item. */
function newWhen(col: string, o: Doc): string {
  if (col === 'bookings') return lessonWhen(o as unknown as Booking);
  if (col === 'events') return o.date ? short(o.date) + (o.allDay || !o.start ? '' : ' · ' + fmtT(o.start)) : '';
  const d = o.eventDate || o.sendDate || o.prepDate || '';
  return d ? 'Event date ' + short(d) : o.eventNote || '';
}
/** After a save or delete: tell people who were newly @mentioned, and teachers whose lessons were booked/changed/cancelled. */
async function notifyAfter(path: string, before: unknown, after: unknown): Promise<void> {
  if (!people.length || !meL()) return;
  const i = path.indexOf('/'), col = path.slice(0, i), id = path.slice(i + 1);
  if (!['bookings', 'events', 'comms', 'notes'].includes(col)) return;
  const b4 = before as Doc | undefined, af = after as Doc | null;
  const out: NewNotif[] = [];
  const add = (to: Person[], n: Pick<NewNotif, 'kind' | 'ref' | 'day' | 'title' | 'body'>): void => {
    for (const p of to) if (p.email !== meL() && !out.some(x => x.to_email === p.email && x.kind === n.kind && x.ref === n.ref))
      out.push({ ...n, to_email: p.email, from_email: meL(), from_name: me.name || me.email });
  };
  const txt = (o?: Doc | null): string => (o ? (col === 'notes' ? o.text : o.notes) || '' : '');
  if (af) {
    const was = new Set(mentionedIn(txt(b4), people).map(p => p.email));
    const r = refOf(col, id, af);
    for (const p of mentionedIn(txt(af), people)) if (!was.has(p.email)) add([p], { kind: 'mention', ...r, body: snippet(txt(af), p.name) });
  }
  // Anything new on the calendar: only owners and admins are told (staff and teachers aren't; teachers hear about their own lessons below)
  if (!b4 && af && col !== 'notes') add(people.filter(p => p.role === 'owner' || p.role === 'admin'), { kind: 'lesson_new', ...refOf(col, id, af), body: newWhen(col, af) });
  if (col === 'bookings') {
    const o = b4 as unknown as Booking | undefined, n = af as unknown as Booking | null;
    const live = (b?: Booking | null): boolean => !!b && !isHire(b) && b.status !== 'Cancelled';
    // a teacher changing their own lesson tells the owners/admins instead
    // (a deleted lesson is covered by the "deleted" notification, so they aren't told twice)
    const bosses = me.role === 'teacher' && af ? people.filter(p => p.role === 'owner' || p.role === 'admin') : [];
    const tell = (b: Booking, kind: NKind, body: string): void =>
      add([...people.filter(p => !!p.teacher_id && p.teacher_id === b.teacher), ...bosses], { kind, ...refOf('bookings', b.id || id, b as unknown as Doc), body });
    if (o && n && !isHire(o) && !isHire(n) && o.teacher === n.teacher) {
      if (live(o) && !live(n)) tell(n, 'lesson_cancelled', lessonWhen(n));
      else if (!live(o) && live(n)) tell(n, 'lesson_new', lessonWhen(n));
      else if (live(n) && (['date', 'start', 'end', 'studio', 'status'] as const).some(k => (o[k] || '') !== (n[k] || '')))
        tell(n, 'lesson_changed', 'Now ' + lessonWhen(n) + (n.status === 'Tentative' ? ' (tentative)' : ''));
    } else {
      if (o && live(o)) tell(o, 'lesson_cancelled', lessonWhen(o));
      if (n && live(n)) tell(n, 'lesson_new', lessonWhen(n));
    }
  }
  if (out.length) await sendNotifs(out);
}

const NK: Record<NKind, [string, string]> = {
  mention: ['@', 'mentioned you in'], lesson_new: ['+', 'booked'], lesson_changed: ['↻', 'changed'], lesson_cancelled: ['×', 'cancelled'],
  deleted: ['🗑', 'deleted'],
};
function ago(iso: string): string {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return 'Just now';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  const d = ymd(new Date(iso));
  return d === addD(TODAY, -1) ? 'Yesterday' : short(d);
}
/** Your own private lessons on a day (teachers). */
function myLessons(day: string): Booking[] {
  return !me.teacher_id ? [] : bookings
    .filter(b => b.date === day && b.teacher === me.teacher_id && !isHire(b) && b.status !== 'Cancelled')
    .sort((a, b) => toMin(a.start) - toMin(b.start));
}
function remNew(): boolean { try { return myLessons(TODAY).length > 0 && localStorage.getItem(REM_SEEN) !== TODAY; } catch { return false; } }
function remHTML(): string {
  const t = myLessons(TODAY), tm = myLessons(addD(TODAY, 1));
  if (!t.length && !tm.length) return '';
  const n = (x: number): string => `${x} private lesson${x > 1 ? 's' : ''}`;
  const li = (b: Booking): string => `<li><time>${esc(fmtT(b.start))}</time>${esc(b.student || 'Private lesson')}${b.studio ? ' · ' + esc(b.studio) : ''}</li>`;
  return `<button type="button" class="ntf-rem${t.length ? '' : ' tmr'}" data-nrem="${t.length ? TODAY : addD(TODAY, 1)}">
   <span class="ntf-sun" aria-hidden="true">${t.length ? '☀️' : '🌙'}</span>
   <span class="ntf-rt"><b>${t.length ? `You have ${n(t.length)} today` : `Tomorrow you have ${n(tm.length)}`}</b>
   <ul>${(t.length ? t : tm).map(li).join('')}</ul>
   ${t.length && tm.length ? `<small>Tomorrow: ${n(tm.length)}, first at ${esc(fmtT(tm[0].start))}</small>` : ''}</span></button>`;
}
function renderNotifs(): void {
  const unread = notifs.filter(n => !n.read), read = notifs.filter(n => n.read);
  const count = unread.length + (remNew() ? 1 : 0);
  const dot = $('#ntfDot');
  dot.textContent = count > 9 ? '9+' : String(count);
  dot.classList.toggle('hide', !count);
  $('#ntfBtn').setAttribute('aria-label', count ? `Notifications, ${count} new` : 'Notifications');
  if ($('#ntfMenu').classList.contains('hide')) return;
  const item = (n: Notif): string => {
    const [g, v] = NK[n.kind] || NK.mention;
    const verb = n.kind === 'lesson_new' && !n.ref.startsWith('b|') ? 'added' : v;
    return `<div class="ntf-i k-${esc(n.kind)}${n.read ? '' : ' new'}" data-n="${esc(n.id)}" role="button" tabindex="0">
     <i class="ntf-ic" aria-hidden="true">${g}</i>
     <div class="ntf-t"><p><b>${esc(n.from_name || 'Someone')}</b> ${verb} <b>${esc(n.title)}</b></p>${n.body ? `<q>${esc(n.body)}</q>` : ''}<small>${esc(ago(n.created_at))}</small></div>
     <button type="button" class="ntf-x" data-nx aria-label="Dismiss" title="Dismiss">${ICON.x}</button></div>`;
  };
  const rem = remHTML();
  $('#ntfMenu').innerHTML = `<div class="ntf-h"><b>Notifications</b>${unread.length ? '<button type="button" data-nall>Mark all read</button>' : ''}</div>
  <div class="ntf-body">${rem}${unread.length ? `<h5>New</h5>${unread.map(item).join('')}` : ''}${read.length ? `<h5>Earlier</h5>${read.map(item).join('')}` : ''}
  ${!rem && !notifs.length ? `<div class="ntf-empty"><span aria-hidden="true">✨</span><b>All caught up!</b><small>${notifOn ? 'When someone @mentions you or books your lesson, it pops up here.' : 'Notifications aren’t switched on yet – ask the owner.'}</small></div>` : ''}</div>
  ${read.length || isAdmin() ? `<div class="ntf-f">${isAdmin() ? '<button type="button" data-ndel>🗑 Recently deleted</button>' : ''}${read.length ? '<button type="button" data-nclear>Clear earlier</button>' : ''}</div>` : ''}`;
}
function goToDay(d: string): void {
  cur = d; miniYm = d.slice(0, 7);
  if (!phone()) view = 'month';
  if (location.hash !== '#calendar') location.hash = '#calendar'; else renderCal();
}
function openRef(n: Notif): void {
  const [s, id, k] = n.ref.split('|');
  if (s === 'del') { void openDeleted(id); return; }
  if (s === 'note') { location.hash = '#tool/' + id; return; }
  if (s === 'task') {
    if (!tasks.some(t => t.id === id)) { toast(isStaff() ? 'That task has been deleted' : 'That’s on the to-do list, which only the office can open – the note is shown in your bell'); return; }
    location.hash = '#todo';
    setTimeout(() => { const row = $$<HTMLElement>('#v-todo [data-tkopen]').find(x => x.dataset.tkopen === id); if (row) openTaskCard(id, row.closest<HTMLElement>('.tk-row') || row); }, 150);
    return;
  }
  if (!popObj({ s, id })) { toast(s === 'm' && !isStaff() ? 'That’s a comms event only the office can open – the note is shown in your bell' : 'That one has been deleted'); return; }
  goToDay(n.day || TODAY);
  setTimeout(() => {
    const el = $$<HTMLElement>('#v-calendar [data-o]').find(x => x.dataset.o === s + '|' + id);
    openPop({ s, id, k: (k || undefined) as Kind | undefined, d: n.day || undefined }, el || $('#ntfBtn'));
  }, 120);
}
/* ---------- Recently deleted (30 days, owners & admins can restore) ---------- */
const DEL_COLS = ['comms', 'bookings', 'events'];
/** What kind of thing it was, in plain words. */
function delKind(d: Deleted): string {
  if (d.collection === 'bookings') return isHire(d.data as unknown as Booking) ? 'Studio hire' : 'Private lesson';
  if (d.collection === 'comms') return 'Comms event';
  const cal = cals.find(c => c.id === (d.data as { cal?: string }).cal);
  return cal ? cal.name : 'Event';
}
/** Keep a copy of a calendar item before it's deleted. Returns the history id ('' if not kept). */
async function keepBeforeDelete(path: string, before: unknown): Promise<string> {
  const i = path.indexOf('/'), col = path.slice(0, i), id = path.slice(i + 1);
  if (!DEL_COLS.includes(col) || !before) return '';
  const r = refOf(col, id, before as Doc);
  return keepDeleted({ collection: col, doc_id: id, data: JSON.parse(JSON.stringify(before)) as Record<string, unknown>, title: r.title, day: r.day, deleted_by: meL(), deleted_by_name: me.name || me.email });
}
/** Tell the owners and admins (not whoever deleted it). */
async function notifyDeleted(path: string, before: unknown, kept: string): Promise<void> {
  const i = path.indexOf('/'), col = path.slice(0, i), id = path.slice(i + 1);
  if (!DEL_COLS.includes(col) || !before || !people.length || !meL()) return;
  const r = refOf(col, id, before as Doc);
  const kind = delKind({ collection: col, data: before } as Deleted);
  const rows: NewNotif[] = people.filter(p => (p.role === 'owner' || p.role === 'admin') && p.email !== meL()).map(p => ({
    to_email: p.email, from_email: meL(), from_name: me.name || me.email, kind: 'deleted', title: r.title,
    body: `${kind}${r.day ? ' · ' + nice(r.day) : ''}${kept ? ' – tap to restore (within 30 days)' : ''}`, ref: kept ? 'del|' + kept : '', day: r.day,
  }));
  await sendNotifs(rows);
}
let delItems: Deleted[] = [], delFocus = '', delBusy = '';
async function openDeleted(focus = ''): Promise<void> {
  if (!isAdmin()) { toast('Only owners and admins can see deleted items'); return; }
  delFocus = focus;
  $('#delList').innerHTML = '<p class="note">Loading…</p>';
  showOv('#delov');
  const list = await listDeleted();
  if (list === null) { $('#delList').innerHTML = '<p class="note">The deleted-items history isn’t switched on yet. Run <b>supabase/deleted-history.sql</b> once in Supabase.</p>'; return; }
  delItems = list;
  void pruneDeleted();
  renderDeleted();
}
function renderDeleted(): void {
  if (!delItems.length) { $('#delList').innerHTML = '<div class="ntf-empty"><span aria-hidden="true">🧹</span><b>Nothing deleted lately</b><small>Deleted calendar items show up here for 30 days.</small></div>'; return; }
  $('#delList').innerHTML = delItems.map(d => {
    const left = Math.max(1, KEEP_DAYS - Math.floor((Date.now() - Date.parse(d.deleted_at)) / 864e5));
    const c = d.collection === 'bookings' ? bookingCol(d.data as unknown as Booking) : d.collection === 'comms' ? '#8A6FB0' : cals.find(x => x.id === (d.data as { cal?: string }).cal)?.color || '#5B7FA6';
    return `<div class="dl-i${d.id === delFocus ? ' focus' : ''}" style="--c:${esc(c)}">
     <i class="dl-bar" aria-hidden="true"></i>
     <div class="dl-t"><b>${esc(d.title || 'Untitled')}</b>
      <small>${esc(delKind(d))}${d.day ? ' · ' + esc(nice(d.day)) : ''}</small>
      <small>Deleted by ${esc(d.deleted_by === meL() ? 'you' : d.deleted_by_name || d.deleted_by)} · ${esc(ago(d.deleted_at))} · <span class="${left <= 3 ? 'dl-soon' : ''}">gone for good in ${left} day${left === 1 ? '' : 's'}</span></small></div>
     <button type="button" class="pri small" data-restore="${esc(d.id)}"${delBusy === d.id ? ' disabled' : ''}>${delBusy === d.id ? 'Restoring…' : 'Restore'}</button></div>`;
  }).join('');
  if (delFocus) setTimeout(() => $('#delList .dl-i.focus')?.scrollIntoView({ block: 'nearest' }), 50);
}
$('#delList').addEventListener('click', async e => {
  const b = closest(e, '[data-restore]');
  const d = b && delItems.find(x => x.id === b.dataset.restore);
  if (!d || delBusy) return;
  // if the old id has been used again since, give it a fresh one so nothing gets overwritten
  const taken = (id: string): boolean => !!docNow(d.collection + '/' + id);
  let id = d.doc_id;
  if (taken(id)) {
    if (d.collection === 'comms') {
      const nums = comms.map(c => { const m = /^COM-(\d+)$/.exec(c.id); return m ? Number(m[1]) : 0; });
      id = 'COM-' + pad(Math.max(86, ...nums) + 1);
    } else id = uid(d.collection === 'bookings' ? 'B' : 'E');
  }
  delBusy = d.id; renderDeleted();
  const ok = await save(d.collection + '/' + id, { ...d.data, id }, true);
  if (ok) await dropDeleted(d.id);
  delBusy = '';
  if (!ok) { renderDeleted(); return; }
  delItems = delItems.filter(x => x !== d); renderDeleted();
  toast(`Restored ✨ “${d.title || 'Item'}” is back on the calendar`);
  if (d.day) { hideOv('#delov'); goToDay(d.day); }
});
const closeNtf = (): void => $('#ntfMenu').classList.add('hide');
$('#ntfBtn').insertAdjacentHTML('afterbegin', icon('bell'));
$('#ntfBtn').onclick = e => {
  e.stopPropagation();
  const m = $('#ntfMenu');
  m.classList.toggle('hide');
  $('#acctMenu').classList.add('hide');
  if (!m.classList.contains('hide')) try { localStorage.setItem(REM_SEEN, TODAY); } catch { /* storage blocked */ }
  renderNotifs();
};
document.addEventListener('click', e => { if (!(e.target as HTMLElement).closest('#ntfMenu, #ntfBtn')) closeNtf(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#ntfMenu').classList.contains('hide')) { e.stopPropagation(); closeNtf(); $('#ntfBtn').focus(); }
  else if (e.key === 'Enter' && (e.target as HTMLElement).matches?.('#ntfMenu [data-n]')) (e.target as HTMLElement).click();
}, true);
$('#ntfMenu').addEventListener('click', e => {
  e.stopPropagation(); // the list redraws, so the outside-click check can't tell where the click was
  if (closest(e, '[data-nall]')) {
    const ids = notifs.filter(n => !n.read).map(n => n.id);
    notifs.forEach(n => { n.read = true; });
    void markRead(ids); renderNotifs(); return;
  }
  if (closest(e, '[data-nclear]')) {
    const ids = notifs.filter(n => n.read).map(n => n.id);
    notifs = notifs.filter(n => !n.read);
    void clearNotifs(ids); renderNotifs(); return;
  }
  const rem = closest(e, '[data-nrem]');
  if (rem) { closeNtf(); goToDay(rem.dataset.nrem || TODAY); return; }
  if (closest(e, '[data-ndel]')) { closeNtf(); void openDeleted(); return; }
  const el = closest(e, '[data-n]'), n = el && notifs.find(x => x.id === el.dataset.n);
  if (!n) return;
  if (closest(e, '[data-nx]')) { notifs = notifs.filter(x => x !== n); void clearNotifs([n.id]); renderNotifs(); return; }
  if (!n.read) { n.read = true; void markRead([n.id]); }
  closeNtf(); renderNotifs(); openRef(n);
});
/** A friendly once-a-day nudge for teachers with lessons today. */
function maybeRemind(): void {
  const t = myLessons(TODAY);
  if (!bookingsLoaded || !t.length) return;
  try {
    if (localStorage.getItem(REM_TOAST) === TODAY) return;
    localStorage.setItem(REM_TOAST, TODAY);
  } catch { return; }
  setTimeout(() => toast(`☀️ You have ${t.length} private lesson${t.length > 1 ? 's' : ''} today – first at ${fmtT(t[0].start)}`), 1200);
}
async function initNotifs(): Promise<void> {
  people = await listPeople();
  const email = meL();
  if (!email) return;
  const list = await listNotifs(email);
  notifOn = list !== null;
  notifs = list || [];
  renderNotifs();
  if (!notifOn) return;
  void pruneNotifs(email);
  watchNotifs(email, (type, n) => {
    if (type === 'INSERT') {
      if (n.to_email !== email || !n.id || notifs.some(x => x.id === n.id)) return;
      notifs.unshift(n as Notif);
      toast(`🔔 ${n.from_name || 'Someone'} ${(NK[n.kind as NKind] || NK.mention)[1]} ${n.title}`);
      $('#ntfBtn').classList.remove('ring'); void $('#ntfBtn').offsetWidth; $('#ntfBtn').classList.add('ring');
    } else if (type === 'UPDATE') { const x = notifs.find(y => y.id === n.id); if (x) Object.assign(x, n); }
    else if (type === 'DELETE') notifs = notifs.filter(y => y.id !== n.id);
    renderNotifs();
  });
}
const olMsg = (t: string): void => { $('#olMsg').textContent = t; };
$('#olTest').onclick = async () => {
  olMsg('Checking…');
  const r = await callFn('outlook-sync', { action: 'test' });
  olMsg(r.error ? '⚠️ ' + r.error : `✅ Connected – events go into the “${r.calendar}” calendar.`);
};
$('#olSync').onclick = async () => {
  olMsg('Syncing everything… this can take a minute.');
  const r = await callFn('outlook-sync', { action: 'resync' });
  olMsg(r.error ? '⚠️ ' + r.error : `✅ Done – ${r.added || 0} added, ${r.updated || 0} updated, ${r.removed || 0} removed.`);
};

/* ---------- drafts: unsaved work is kept (on this device) and can be picked up again ---------- */
type DKind = 'm' | 'b' | 'e';
interface Draft { key: string; kind: DKind; id: string; title: string; data: unknown; at: string; files?: string[] }
const DRAFTS = 'hq-drafts-v1';
const D_OV: Record<DKind, string> = { m: '#ov', b: '#bov', e: '#eov' };
const D_NAME: Record<DKind, string> = { m: 'Comms event', b: 'Studio booking', e: 'Calendar event' };
function loadDrafts(): Draft[] {
  try { const l = JSON.parse(localStorage.getItem(DRAFTS) || '[]') as Draft[]; return Array.isArray(l) ? l : []; } catch { return []; }
}
function putDrafts(l: Draft[]): void {
  try { localStorage.setItem(DRAFTS, JSON.stringify(l.slice(0, 20))); } catch { /* storage full or blocked */ }
  renderDraftBar();
}
/** The form that's open right now: which draft it writes to, and what it looked like when opened. */
let dOpen: { kind: DKind; key: string; id: string; base: string; saved: boolean; comm?: Comm } | null = null;
let dTimer = 0;
/** Read the open form. Closing it clears which event it was, so put that back for the moment it takes to read. */
function readKind(k: DKind): unknown {
  const ed = editing, fm = form;
  if (k === 'm' && !editing && dOpen?.comm) editing = dOpen.comm;
  if (k !== 'm' && !form && dOpen) form = { type: k, id: dOpen.id } as FormState;
  try { return k === 'm' ? readForm() : k === 'b' ? readB() : readE(); } finally { editing = ed; form = fm; }
}
/** The same data written the same way every time (so key order doesn't count as a change). */
function canon(v: unknown): string {
  return JSON.stringify(v, (_k, x: unknown) => x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.entries(x as Record<string, unknown>).filter(([, y]) => y !== undefined && y !== '').sort(([a], [b2]) => (a < b2 ? -1 : 1))) : x);
}
function draftTitle(k: DKind, d: unknown): string {
  const o = d as Record<string, string | undefined>;
  if (k === 'b') return o.kind === 'hire' ? 'Studio hire' + (o.hirer ? ' – ' + o.hirer : '') : (teacherOf(o.teacher || '')?.name || 'Private lesson') + (o.student ? ' · ' + o.student : '');
  return o.title || (k === 'm' ? 'Untitled comms event' : 'Untitled event');
}
/** Start watching a form that has just been opened. A draft already kept for it is put back in. */
function draftStart(k: DKind, id: string): void {
  const key = id ? `${k}|${id}` : `${k}|new:${uid('D')}`;
  dOpen = { kind: k, key, id, base: '', saved: false, comm: k === 'm' && editing ? { ...editing } : undefined };
  dOpen.base = canon(readKind(k));
  const old = id ? loadDrafts().find(d => d.key === key) : undefined;
  if (old) { fillKind(old); draftBanner(k, old, true); } else draftBanner(k, null);
}
/** Keep the open form as a draft if it has changes (or drop the draft if it's back to how it was). */
function draftKeep(): boolean {
  if (!dOpen || dOpen.saved) return false;
  const k = dOpen.kind, data = readKind(k), now = canon(data);
  const rest = loadDrafts().filter(d => d.key !== dOpen!.key);
  if (now === dOpen.base) { putDrafts(rest); return false; }
  putDrafts([{ key: dOpen.key, kind: k, id: dOpen.id, title: draftTitle(k, data), data, at: new Date().toISOString(), files: k === 'm' ? [...attNew] : undefined }, ...rest]);
  return true;
}
/** Saved or deleted for real: the draft goes. */
function draftDone(): void {
  if (!dOpen) return;
  const key = dOpen.key;
  dOpen.saved = true;
  putDrafts(loadDrafts().filter(d => d.key !== key));
}
function fillKind(d: Draft): void {
  if (d.kind === 'm') {
    editing = { ...(d.data as Comm) }; fillForm(editing); attNew = [...(d.files || [])];
  } else if (d.kind === 'b') {
    const b = d.data as Booking;
    fillBooking(b); $<HTMLSelectElement>('#b_teacher').disabled = me.role === 'teacher';
    setBKind(b.kind || ''); $('#bDel').classList.toggle('hide', !b.id); bLive();
  } else {
    const ev = d.data as CalEvent;
    fillEvent(ev); $('#eTitle').textContent = ev.id ? 'Edit event' : 'New event'; $('#eDel').classList.toggle('hide', !ev.id);
  }
}
/** Open a kept draft to carry on. */
function draftResume(key: string): void {
  const d = loadDrafts().find(x => x.key === key);
  if (!d) return;
  if (d.kind !== 'b' && !isStaff()) return;
  closeDraftMenu();
  $$('.ov').forEach(o => o.classList.add('hide'));
  fillKind(d);
  dOpen = { kind: d.kind, key: d.key, id: d.id, base: '', saved: false, comm: d.kind === 'm' && editing ? { ...editing } : undefined };
  draftBanner(d.kind, d, false);
  showOv(D_OV[d.kind]);
}
function draftDiscard(key: string): void {
  const d = loadDrafts().find(x => x.key === key);
  if (d?.files?.length) void removeAtts(d.files); // files added in that draft and never saved
  putDrafts(loadDrafts().filter(x => x.key !== key));
}
/** The little note at the top of a form that came from a draft. */
function draftBanner(k: DKind, d: Draft | null, restored = false): void {
  const el = $(D_OV[k] + ' .dban');
  el.classList.toggle('hide', !d);
  if (!d) return;
  el.innerHTML = `<span aria-hidden="true">📝</span><span><b>${restored ? 'Your unsaved changes are back' : 'Unsaved draft'}</b><small>From ${esc(ago(d.at).toLowerCase())}. Tap Save when you’re done.</small></span><button type="button" data-ddisc>${d.id ? 'Undo changes' : 'Discard draft'}</button>`;
}
// a banner spot at the top of each form
(Object.keys(D_OV) as DKind[]).forEach(k => {
  $(D_OV[k] + ' .sh').insertAdjacentHTML('afterend', '<div class="dban hide" role="status"></div>');
  const ov = $(D_OV[k]);
  // keep a draft a moment after each change (so even a closed tab or a crash loses nothing)
  const tick = (): void => { if (dOpen?.kind === k) { clearTimeout(dTimer); dTimer = window.setTimeout(draftKeep, 700); } };
  ov.addEventListener('input', tick); ov.addEventListener('change', tick);
  ov.addEventListener('click', e => {
    if (!closest(e, '[data-ddisc]') || !dOpen || dOpen.kind !== k) return;
    const key = dOpen.key, id = dOpen.id;
    draftDiscard(key);
    dOpen.saved = true; // nothing left to keep
    hideOv(D_OV[k]); if (k === 'm') editing = null; else form = null;
    toast(id ? 'Changes undone' : 'Draft discarded');
  });
  // closing the form in any way (✕, Esc, a tap outside): keep the work as a draft
  new MutationObserver(() => {
    if (!ov.classList.contains('hide') || !dOpen || dOpen.kind !== k) return;
    clearTimeout(dTimer);
    const kept = draftKeep(), saved = dOpen.saved;
    if (k === 'm') { if (!kept && !saved && attNew.length) void removeAtts(attNew); attNew = []; }
    dOpen = null;
    if (kept) toast('📝 Kept as a draft – tap “Drafts” at the bottom to carry on');
  }).observe(ov, { attributes: true, attributeFilter: ['class'] });
});
// the "Drafts" button, bottom-left, whenever there's unsaved work
document.body.insertAdjacentHTML('beforeend', '<div class="dbar hide" id="dBar"><button type="button" class="dbar-b" id="dBtn" aria-haspopup="true"></button><div class="dmenu hide" id="dMenu" role="dialog" aria-label="Drafts"></div></div>');
function closeDraftMenu(): void { $('#dMenu').classList.add('hide'); }
function renderDraftBar(): void {
  if (!document.getElementById('dBar')) return; // not set up yet (the page is still starting)
  const l = loadDrafts().filter(d => d.kind === 'b' || isStaff());
  $('#dBar').classList.toggle('hide', !l.length || !me.email);
  if (!l.length) { closeDraftMenu(); return; }
  $('#dBtn').innerHTML = `<span aria-hidden="true">📝</span> ${l.length} unsaved draft${l.length > 1 ? 's' : ''}`;
  $('#dMenu').innerHTML = `<div class="dmenu-h"><b>Unsaved drafts</b><small>Kept on this device until you save or discard them</small></div>` + l.map(d => `
   <div class="dm-i"><button type="button" class="dm-go" data-dgo="${esc(d.key)}"><b>${esc(d.title)}</b><small>${esc(D_NAME[d.kind])}${d.id ? ' (changes)' : ' (new)'} · ${esc(ago(d.at))}</small></button>
    <button type="button" class="pri small" data-dgo="${esc(d.key)}">Continue</button>
    <button type="button" class="dm-x" data-dx="${esc(d.key)}" aria-label="Discard ${esc(d.title)}" title="Discard">${ICON.x}</button></div>`).join('');
}
$('#dBtn').onclick = e => { e.stopPropagation(); $('#dMenu').classList.toggle('hide'); renderDraftBar(); };
$('#dMenu').addEventListener('click', e => {
  e.stopPropagation();
  const go = closest(e, '[data-dgo]');
  if (go) { draftResume(go.dataset.dgo || ''); return; }
  const x = closest(e, '[data-dx]');
  if (x) {
    if (x.dataset.arm !== '1') { x.dataset.arm = '1'; x.classList.add('arm'); x.title = 'Tap again to discard'; toast('Tap ✕ again to throw this draft away'); setTimeout(() => { x.dataset.arm = ''; x.classList.remove('arm'); }, 3500); return; }
    draftDiscard(x.dataset.dx || ''); toast('Draft discarded');
  }
});
document.addEventListener('click', e => { if (!(e.target as HTMLElement).closest('#dBar')) closeDraftMenu(); });
renderDraftBar();

/* ---------- keep work across page updates ---------- */
const hot = window.claude?.hot;
hot?.snapshot?.((): HotState => {
  let f: HotState['form'] = null;
  if (form?.type === 'b' && !$('#bov').classList.contains('hide')) f = { type: 'b', data: readB() };
  else if (form?.type === 'e' && !$('#eov').classList.contains('hide')) f = { type: 'e', data: readE() };
  return { cur, view, editing: editing ? readForm() : null, form: f };
});
hot?.ready?.(d => {
  if (d?.cur) { cur = d.cur; miniYm = cur.slice(0, 7); }
  if (d?.view) view = d.view;
  renderCal();
  if (d?.editing) { editing = d.editing; fillForm(editing); showOv('#ov'); }
  if (d?.form?.type === 'b') { fillBooking(d.form.data); bLive(); showOv('#bov'); }
  if (d?.form?.type === 'e') { fillEvent(d.form.data); showOv('#eov'); }
});

/* the "now" line in week/day view creeps down as the time passes */
setInterval(() => {
  const n = new Date(), nm = n.getHours() * 60 + n.getMinutes();
  document.querySelectorAll<HTMLElement>('.col .now').forEach(el => { el.style.top = (nm - H0 * 60) / 60 * PX + 'px'; });
}, 60_000);
