import './style.css';
import type {
  Booking, CalEvent, CalItem, Calendar, Comm, CommTextField, Db, DoneKind, DragState, ExportDetail,
  FormState, HotState, Kind, LinkItem, Marker, Teacher, Template, View,
} from './types';
import {
  $, $$, addD, closest, diffD, esc, fld, fmtT, fromMin, nice, pad, parse, short, toMin, uid, ymd,
} from './utils';
import {
  BASE, DONE_KINDS, H0, H1, HOL, KC, KF, KINDS, KL, PAL, PX, STATIC_LINKS, TODAY, holMap,
} from './constants';

/* ---------- state ---------- */
let comms: Comm[] = [], tpls: Template[] = [], links: LinkItem[] = [], cals: Calendar[] = [];
let events: CalEvent[] = [], bookings: Booking[] = [], teachers: Teacher[] = [];
let db: Db | null = null, loaded = false;
let cur = TODAY, view: View = 'month', miniYm = TODAY.slice(0, 7), route = 'calendar';
let editing: Comm | null = null, form: FormState | null = null, drag: DragState | null = null;
type SortKey = 'id' | 'title' | 'eventDate' | 'sendDate' | 'audience' | 'status';
let sortK: SortKey = 'eventDate';
let weekScrolled = false;

let vis: Record<string, boolean> = {};
try { vis = JSON.parse(localStorage.getItem('hq-vis') || '{}'); } catch { /* keep defaults */ }
const shown = (k: string): boolean => vis[k] !== false;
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
const teacherOf = (id?: string): Teacher | undefined => teachers.find(t => t.id === id);
const calOf = (id?: string): Calendar | undefined => cals.find(c => c.id === id);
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
  if (shown('hol')) for (const [d, n] of HOL) out.push({ src: 'h', d, allDay: true, title: n, color: '#E9A8C5' });
  for (const m of markers()) {
    const cal = m.k === 'ev' ? 'comms' : 'tasks';
    if (!shown(cal) || (cal === 'tasks' && !shown('k:' + m.k))) continue;
    out.push({ src: 'm', id: m.c.id, k: m.k, d: m.d, allDay: true, title: (m.k === 'ev' ? '★ ' : KL[m.k] + ' – ') + m.c.title, color: KC[m.k], done: isDone(m) });
  }
  if (shown('bookings')) for (const b of bookings) {
    const t = teacherOf(b.teacher);
    out.push({
      src: 'b', id: b.id, d: b.date, allDay: false, start: b.start, end: b.end,
      title: (t?.name || b.teacherName || 'Teacher') + ' · ' + (b.student || 'Private lesson'),
      sub: b.studio, color: t?.color || '#5FA8A0', done: b.status === 'Cancelled', tent: b.status === 'Tentative',
    });
  }
  for (const e of events) {
    if (!shown(e.cal)) continue;
    const c = calOf(e.cal);
    let d = e.date;
    const end = e.endDate && e.endDate > d ? e.endDate : d;
    for (let i = 0; d <= end && i < 60; i++) {
      out.push({ src: 'e', id: e.id, d, allDay: !!e.allDay || !e.start, start: e.start, end: e.end, title: e.title, color: c?.color || '#477DA8' });
      d = addD(d, 1);
    }
  }
  return out;
}
const dragAttr = (x: CalItem): string =>
  x.src === 'h' ? '' : ` draggable="true" data-drag="${esc(JSON.stringify({ s: x.src, id: x.id, k: x.k || '', d: x.d }))}"`;
const openAttr = (x: CalItem): string => (x.src === 'h' ? '' : ` data-o="${x.src}|${esc(x.id)}"`);
function chip(x: CalItem): string {
  return `<button class="ev" style="--c:${esc(x.color)}"${openAttr(x)}${dragAttr(x)} title="${esc(x.title + (x.start ? ' ' + fmtT(x.start) + '–' + fmtT(x.end) : ''))}"${x.done ? ' data-done' : ''}><span${x.done ? ' style="text-decoration:line-through;opacity:.6"' : ''}>${x.start && !x.allDay ? esc(fmtT(x.start)) + ' ' : ''}${esc(x.title)}</span></button>`;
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
    `<label class="${cls}" style="--c:${esc(color)}"><input type="checkbox" data-vis="${esc(k)}" ${shown(k) ? 'checked' : ''}><span>${esc(name)}</span>${extra}</label>`;
  $('#myCals').innerHTML = BASE.map(([k, n, c]) => row(k, n, c)
    + (k === 'tasks' ? KINDS.slice(1).map(([kk, l]) => row('k:' + kk, l, KC[kk], '', 'sub')).join('') : '')
    + (k === 'bookings' ? `<button class="lnk" id="openTeachers">Manage teachers & rates (${teachers.length})</button>` : '')).join('')
    + cals.map(c => row(c.id, c.name, c.color, `<button class="x" data-delcal="${esc(c.id)}" aria-label="Delete calendar">✕</button>`)).join('');
  $('#otherCals').innerHTML = row('hol', 'NSW Public Holidays', '#E9A8C5');
}

/* ---------- calendar views ---------- */
function weekStart(s: string): string {
  const d = parse(s);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return ymd(d);
}
function renderCal(): void {
  fld('#view').value = view;
  const by: Record<string, CalItem[]> = {};
  for (const x of items()) (by[x.d] ??= []).push(x);
  if (view === 'month') renderMonth(by); else renderWeek(by, view === 'week' ? 7 : 1);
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
    const hol = shown('hol') && holMap[s];
    h += `<div class="day ${dt.getMonth() !== m - 1 ? 'out' : ''} ${s === TODAY ? 'today' : ''} ${hol ? 'hol' : ''}" data-d="${s}" data-drop><div class="n"><b>${dt.getDate()}</b></div>${hol ? `<div class="hl">${esc(hol)}</div>` : ''}${list.slice(0, 4).map(chip).join('')}${list.length > 4 ? `<span class="more">+${list.length - 4} more</span>` : ''}</div>`;
  }
  $('#calv').innerHTML = `<div class="grid">${h}</div>`;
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
  const days = [...Array(n)].map((_, i) => addD(s0, i));
  $('#mlabel').textContent = n === 1 ? nice(cur)
    : (parse(days[0]).getMonth() === parse(days[6]).getMonth() ? parse(days[0]).getDate() : short(days[0])) + ' – '
      + parse(days[6]).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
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
    const nowLine = d === TODAY && nm > H0 * 60 && nm < H1 * 60 ? `<div class="now" style="top:${(nm - H0 * 60) / 60 * PX}px"></div>` : '';
    return `<div class="col ${d === TODAY ? 't' : ''}" data-d="${d}" data-drop data-time style="height:${(H1 - H0) * PX}px">${blocks}${nowLine}</div>`;
  }).join('');
  $('#calv').innerHTML = `<div class="wk" style="--n:${n}"><div class="wr wh"><div></div>${head}</div><div class="wr wa"><div>all day</div>${alld}</div><div class="wb" id="wb"><div class="wr"><div class="hrs">${hrs}</div>${colsH}</div></div></div>`;
  const wb = document.querySelector<HTMLElement>('#wb');
  if (wb && !weekScrolled) {
    wb.scrollTop = (Math.max(H0, Math.min(nm / 60, 15)) - H0 - 1) * PX;
    weekScrolled = true;
  }
}

/* ---------- day panel & chooser ---------- */
function openDay(s: string): void {
  const list = items().filter(x => x.d === s && x.src !== 'h').sort((a, b) => toMin(a.start) - toMin(b.start));
  $('#dTitle').textContent = nice(s);
  $('#dAdd').dataset.d = s;
  $('#dList').innerHTML = (holMap[s] ? `<p class="hl" style="font-size:14px">${esc(holMap[s])} – NSW public holiday</p>` : '')
    + (list.length ? list.map(x => x.src === 'm' && x.k
      ? rowHTML({ d: x.d, k: x.k, c: comms.find(c => c.id === x.id) })
      : `<div class="row"><span class="pill" style="--c:${esc(x.color)}">${x.start ? esc(fmtT(x.start)) : 'All day'}</span><div class="t"${openAttr(x)}>${esc(x.title)}<small>${x.start ? esc(fmtT(x.start) + ' – ' + fmtT(x.end)) : ''}${x.sub ? ' · ' + esc(x.sub) : ''}</small></div></div>`).join('')
      : '<p class="note">Nothing on this day yet.</p>');
  showOv('#dov');
}
function chooser(date: string, time: string): void {
  $('#cTitle').textContent = 'Add on ' + nice(date) + (time ? ' at ' + fmtT(time) : '');
  const opts: [string, string, string, string][] = [
    ['b', 'Studio booking', 'Private lesson – teacher, student, time and rate', '#5FA8A0'],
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
  else if (k === 'm') openEdit(null, d);
  else if (k === 'newcal') openAddCal();
  else openEvent(null, d, t, k.slice(2));
});
function rowHTML(x: { d: string; k: Kind; c?: Comm }): string {
  const c = x.c;
  if (!c) return '';
  return `<div class="row"><input type="checkbox" data-tick="${esc(c.id)}|${x.k}" ${isDone({ d: x.d, k: x.k, c }) ? 'checked' : ''} aria-label="Mark done"><span class="pill k-${x.k}">${esc(KL[x.k])}</span><div class="t" data-id="${esc(c.id)}">${esc(c.title)}<small>${x.k !== 'ev' && c.eventDate ? 'Event ' + esc(short(c.eventDate)) + ' · ' : ''}${esc(c.audience || '')}${c.subject ? ' · “' + esc(c.subject) + '”' : ''}</small></div></div>`;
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
const clashText = (o: Booking): string => {
  const t = teacherOf(o.teacher);
  return `Already booked: ${t?.name || o.teacherName || 'a teacher'} with ${o.student || 'a student'}, ${fmtT(o.start)}–${fmtT(o.end)} at ${o.studio || 'the studio'}.`;
};
function fillTeachers(sel: HTMLSelectElement, val?: string): void {
  sel.innerHTML = '<option value="">— pick teacher —</option>' + teachers.map(t => `<option value="${esc(t.id)}">${esc(t.name)}${t.rate ? ' · $' + esc(t.rate) + '/hr' : ''}</option>`).join('');
  sel.value = val || '';
}
const B_FIELDS = ['student', 'studio', 'date', 'start', 'end', 'rate', 'status', 'notes'] as const;
function fillBooking(b: Booking): void {
  form = { type: 'b', id: b.id };
  fillTeachers($<HTMLSelectElement>('#b_teacher'), b.teacher);
  for (const f of B_FIELDS) fld('#b_' + f).value = String(b[f] ?? '');
}
function openBooking(id: string | null, date = TODAY, time = ''): void {
  const start = time || '16:00';
  const b: Booking | undefined = id ? bookings.find(x => x.id === id)
    : { id: '', teacher: '', student: '', studio: 'Loftus', date, start, end: fromMin(toMin(start) + 60), rate: '', status: 'Booked', notes: '' };
  if (!b) return;
  fillBooking(b);
  $('#bTitle').textContent = id ? 'Edit booking' : 'New studio booking';
  $('#bDel').classList.toggle('hide', !id);
  $('#bDel').textContent = 'Delete this booking';
  if (!teachers.length) toast('Add your teachers first – tap “Manage teachers & rates”');
  bLive();
  showOv('#bov');
}
function readB(): Booking {
  const v = (f: string) => fld('#b_' + f).value.trim();
  const rate = fld('#b_rate').value;
  const teacher = v('teacher');
  return {
    id: form?.id || '', teacher, student: v('student'), studio: v('studio'), date: v('date'), start: v('start'), end: v('end'),
    status: v('status'), notes: v('notes'), rate: rate === '' ? '' : +rate, teacherName: teacherOf(teacher)?.name || '',
  };
}
function bLive(): void {
  const b = readB();
  const hrs = (toMin(b.end) - toMin(b.start)) / 60;
  const cost = b.rate !== '' ? ` × $${b.rate}/hr = $${(hrs * b.rate).toFixed(2).replace(/\.00$/, '')}` : '';
  $('#bSum').textContent = hrs > 0 ? `${+hrs.toFixed(2)} hr${hrs === 1 ? '' : 's'}${cost}` : 'End time must be after start time';
  const c = clash(b);
  $('#bWarn').classList.toggle('hide', !c);
  if (c) $('#bWarn').textContent = clashText(c) + ' Change the time or studio.';
}
$('#bov').addEventListener('input', bLive);
$('#b_teacher').addEventListener('change', () => {
  const t = teacherOf(fld('#b_teacher').value);
  if (t && t.rate !== '') fld('#b_rate').value = String(t.rate);
  bLive();
});
$('#bSave').onclick = async () => {
  const b = readB();
  if (!b.teacher) return toast('Pick a teacher');
  if (!b.date || !b.start || !b.end || toMin(b.end) <= toMin(b.start)) return toast('Check the date and times');
  if (clash(b)) return toast('That time is already booked');
  if (!b.id) b.id = uid('B');
  if (await save('bookings/' + b.id, b)) { hideOv('#bov'); form = null; }
};
$('#bDel').onclick = e => { if (form) void armDel(e.currentTarget as HTMLElement, 'bookings/' + form.id, '#bov'); };

/* ---------- teachers ---------- */
function renderTeachers(): void {
  $('#tList').innerHTML = teachers.length
    ? teachers.map(t => `<div class="trow"><i style="background:${esc(t.color)}"></i><span><b>${esc(t.name)}</b> ${t.rate !== '' && t.rate != null ? '· $' + esc(t.rate) + '/hr' : ''}</span><button class="small" data-deltch="${esc(t.id)}">Remove</button></div>`).join('')
    : '<p class="note">No teachers yet. Add each teacher and their private lesson rate.</p>';
}
$<HTMLFormElement>('#tForm').addEventListener('submit', async e => {
  e.preventDefault();
  const rate = fld('#t_rate').value;
  const t: Teacher = { id: uid('T'), name: fld('#t_name').value.trim(), rate: rate === '' ? '' : +rate, color: fld('#t_color').value };
  if (await save('teachers/' + t.id, t)) $<HTMLFormElement>('#tForm').reset();
});
$('#tList').addEventListener('click', e => {
  const id = closest(e, '[data-deltch]')?.dataset.deltch;
  if (id && db) db.doc('teachers/' + id).delete().then(() => toast('Teacher removed'), () => toast('Could not remove'));
});

/* ---------- custom calendars & events ---------- */
function openAddCal(): void {
  showOv('#aov');
  fld('#a_name').focus();
}
$<HTMLFormElement>('#aForm').addEventListener('submit', async e => {
  e.preventDefault();
  const c: Calendar = { id: uid('C'), name: fld('#a_name').value.trim(), color: fld('#a_color').value };
  if (await save('calendars/' + c.id, c)) { $<HTMLFormElement>('#aForm').reset(); hideOv('#aov'); }
});
const E_FIELDS = ['title', 'cal', 'date', 'endDate', 'start', 'end', 'notes'] as const;
function fillEvent(ev: CalEvent): void {
  form = { type: 'e', id: ev.id };
  $('#e_cal').innerHTML = cals.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
  for (const f of E_FIELDS) fld('#e_' + f).value = ev[f] ?? '';
  $<HTMLInputElement>('#e_allDay').checked = !!ev.allDay;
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
  showOv('#eov');
  fld('#e_title').focus();
}
function readE(): CalEvent {
  const v = (f: string) => fld('#e_' + f).value.trim();
  const start = v('start');
  return {
    id: form?.id || '', title: v('title'), cal: v('cal'), date: v('date'), endDate: v('endDate'), start, end: v('end'),
    notes: v('notes'), allDay: $<HTMLInputElement>('#e_allDay').checked || !start,
  };
}
$('#eSave').onclick = async () => {
  const ev = readE();
  if (!ev.title || !ev.date) return toast('Add a title and date');
  if (!ev.id) ev.id = uid('E');
  if (await save('events/' + ev.id, ev)) { hideOv('#eov'); form = null; }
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
  try {
    await db.doc(path).delete();
    toast('Deleted');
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
    void save('comms/' + o.id, o, true).then(ok => ok && toast(`Moved ${KL[kind]} to ${short(date)}`));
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
    if (c) return toast(clashText(c));
    local(bookings, o);
    renderAll();
    void save('bookings/' + o.id, o, true).then(ok => ok && toast('Booking moved to ' + short(date) + ' ' + fmtT(o.start)));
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
    void save('events/' + o.id, o, true).then(ok => ok && toast('Moved to ' + short(o.date)));
  }
}

/* ---------- to-do ---------- */
function renderTodo(): void {
  const ms = markers();
  const byDate = (a: Marker, b: Marker) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  const od = ms.filter(x => x.k !== 'ev' && x.d < TODAY && !isDone(x)).sort(byDate);
  const end = addD(TODAY, 14);
  const sn = ms.filter(x => x.d >= TODAY && x.d <= end).sort(byDate);
  const grp = (a: Marker[]): string => {
    let h = '', last = '';
    for (const x of a) {
      if (x.d !== last) {
        h += `<div class="dh">${x.d === TODAY ? 'Today · ' : ''}${esc(nice(x.d))}${holMap[x.d] ? ' · ' + esc(holMap[x.d]) : ''}</div>`;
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
  $('#reg').innerHTML = list.map(c => `<tr data-id="${esc(c.id)}"><td>${esc(c.id)}</td><td><b>${esc(c.title)}</b>${c.subject ? `<br><small class="note">${esc(c.subject)}</small>` : ''}</td><td>${esc(c.eventDate ? short(c.eventDate) + (c.eventEnd ? ' – ' + short(c.eventEnd) : '') : c.eventNote)}</td><td>${esc(short(c.sendDate) || 'TBC')}${c.done?.send ? ' ✓' : ''}</td><td>${esc(c.audience)}</td><td>${esc(c.status)}</td></tr>`).join('')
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
function renderTpls(): void {
  $('#tpls').innerHTML = tpls.length ? tpls.map(t => `<div class="card tpl" data-t="${esc(t.id)}"><h3>${esc(t.name)}</h3><div class="meta">${esc(t.id)} · ${esc(t.channel)} · ${esc(t.lead)}</div><div class="meta">Checklist: ${esc(t.checklist)}</div>
 <label>Subject line</label><input data-f="subject" value="${esc(t.subject)}">
 <label>Body</label><textarea data-f="body">${esc(t.body)}</textarea>
 <label>Google Doc link (optional)</label><input data-f="docUrl" value="${esc(t.docUrl)}" placeholder="https://docs.google.com/…">
 <div class="acts"><button class="pri small" data-save>Save</button><button class="small" data-cs>Copy subject</button><button class="small" data-cb>Copy body</button>${/^https:\/\//.test(t.docUrl || '') ? `<a class="chip" href="${esc(t.docUrl)}" target="_blank" rel="noopener">Open doc</a>` : ''}</div></div>`).join('')
    : '<p class="note">Templates will appear here once saved data loads.</p>';
  $('#f_template').innerHTML = '<option value="">— none —</option>' + tpls.map(t => `<option value="${esc(t.id)}">${esc(t.id)} · ${esc(t.name)}</option>`).join('');
  if (editing) fld('#f_template').value = editing.template || '';
}
$('#tpls').addEventListener('click', e => {
  const card = closest(e, '[data-t]');
  const target = e.target as HTMLElement;
  if (!card) return;
  const v = (f: string): string => card.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-f=${f}]`)?.value ?? '';
  if (target.matches('[data-cs]')) copy(v('subject'));
  if (target.matches('[data-cb]')) copy(v('body'));
  if (target.matches('[data-save]')) {
    const t = tpls.find(x => x.id === card.dataset.t);
    if (t) void save('templates/' + t.id, { ...t, subject: v('subject'), body: v('body'), docUrl: v('docUrl').trim() });
  }
});

/* ---------- links ---------- */
interface LinkView { group: string; title: string; sub: string; url: string; id?: string; mine?: boolean }
function renderLinks(): void {
  const all: LinkView[] = [
    ...STATIC_LINKS.map(([group, title, sub, url]) => ({ group, title, sub, url })),
    ...links.map(l => ({ ...l, sub: 'Added by you', mine: true })),
  ];
  const safe = (l: LinkView) => /^https:\/\//.test(l.url);
  $('#quick').innerHTML = all.filter(l => l.group === 'My tools' && safe(l))
    .map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.title)}</a>`).join('');
  const groups = [...new Set(['My tools', 'Studio documents', 'Studio website', ...all.map(l => l.group)])];
  $('#linkcols').innerHTML = groups.map(g => {
    const ls = all.filter(l => l.group === g);
    if (!ls.length) return '';
    return `<div class="card"><h3>${esc(g)}</h3><div class="lks">${ls.map(l => safe(l)
      ? `<div style="display:flex;gap:6px"><a class="lk" style="flex:1" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.title)}<small>${esc(l.sub)}</small></a>${l.mine ? `<button class="small" data-dl="${esc(l.id)}" aria-label="Remove link">✕</button>` : ''}</div>`
      : '').join('')}</div></div>`;
  }).join('');
}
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
  void save('links/' + id, link).then(ok => ok && $<HTMLFormElement>('#lform').reset());
});

/* ---------- comms editor ---------- */
const F: CommTextField[] = ['title', 'eventDate', 'eventEnd', 'eventNote', 'audience', 'channel', 'band', 'status', 'prepDate', 'sendDate', 'bandDate', 'followDate', 'dueDate', 'deadline', 'template', 'subject', 'body', 'bandPost', 'notes'];
/** Text areas keep their whitespace; everything else is trimmed. */
const UNTRIMMED: CommTextField[] = ['body', 'bandPost', 'notes'];
const checkbox = (k: DoneKind) => $<HTMLInputElement>('#d_' + k);
function openEdit(id: string | null, date?: string): void {
  const c: Comm | undefined = id ? comms.find(x => x.id === id)
    : { id: '', title: '', eventDate: date || '', channel: 'DSP Email + BAND', band: 'All Studio Groups', audience: 'All Enrolled Families', status: 'Draft', done: {} };
  if (!c) return;
  editing = { ...c, done: { ...(c.done || {}) } };
  fillForm(editing);
  hideOv('#dov');
  showOv('#ov');
  fld('#f_title').focus();
}
function fillForm(c: Comm): void {
  $('#mTitle').textContent = c.id ? c.id : 'New comms event';
  for (const f of F) fld('#f_' + f).value = c[f] ?? '';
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
  return o;
}
const closeEdit = (): void => { hideOv('#ov'); editing = null; };
$('#mClose').onclick = closeEdit;
$('#dClose').onclick = () => hideOv('#dov');
$$('[data-close]').forEach(b => { b.onclick = () => { b.closest('.ov')?.classList.add('hide'); form = null; }; });
$$('.ov').forEach(o => o.addEventListener('click', e => {
  if (e.target !== o) return;
  o.classList.add('hide');
  if (o.id === 'ov') editing = null; else form = null;
}));
addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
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
  if (await save('comms/' + o.id, o)) closeEdit();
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
$('#useT').onclick = () => {
  const t = tpls.find(x => x.id === fld('#f_template').value);
  if (!t) return toast('Pick a template');
  fld('#f_subject').value = t.subject;
  fld('#f_body').value = t.body;
  toast('Template filled in – edit the {brackets}');
};
$('#cpS').onclick = () => copy(fld('#f_subject').value);
$('#cpB').onclick = () => copy(fld('#f_body').value);
$('#cpP').onclick = () => copy(fld('#f_bandPost').value);

/* ---------- clicks ---------- */
document.addEventListener('click', e => {
  const target = e.target as HTMLElement;
  if (closest(e, '.ov .sheet') && !closest(e, '#dList')) return;
  const o = closest(e, '[data-o]');
  if (o?.dataset.o) {
    const [s, id] = o.dataset.o.split('|');
    e.stopPropagation();
    hideOv('#dov');
    if (s === 'm') openEdit(id); else if (s === 'b') openBooking(id); else if (s === 'e') openEvent(id);
    return;
  }
  const r = closest(e, '[data-id]');
  if (r?.dataset.id && !target.matches('input')) { openEdit(r.dataset.id); return; }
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
  if (day?.dataset.d) { openDay(day.dataset.d); return; }
  if (closest(e, '[data-add]')) openEdit(null, TODAY);
  if (target.id === 'openTeachers') { renderTeachers(); showOv('#tov'); }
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
$('#dAdd').onclick = e => chooser((e.currentTarget as HTMLElement).dataset.d || TODAY, '');
$('#addCal').onclick = openAddCal;
$('#sideT').onclick = () => $('#side').classList.toggle('open');
$('#view').onchange = e => { view = (e.target as HTMLSelectElement).value as View; weekScrolled = false; renderCal(); };
const shift = (n: number): void => {
  if (view === 'month') {
    const d = parse(cur.slice(0, 7) + '-01');
    d.setMonth(d.getMonth() + n);
    cur = ymd(d);
  } else cur = addD(cur, n * (view === 'week' ? 7 : 1));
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
for (const s of ['#t_color', '#a_color']) $(s).innerHTML = PAL.map(([c, n]) => `<option value="${c}">${n}</option>`).join('');

/* ---------- routing ---------- */
const ROUTES = ['calendar', 'todo', 'register', 'templates', 'links', 'info'];
function go(): void {
  const h = location.hash.slice(1);
  route = ROUTES.includes(h) ? h : 'calendar';
  for (const r of ROUTES) $('#v-' + r).classList.toggle('hide', r !== route);
  $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.r === route));
}
addEventListener('hashchange', go);

function renderAll(): void {
  renderCal(); renderTodo(); renderReg(); renderTpls(); renderLinks();
  if (!$('#tov').classList.contains('hide')) renderTeachers();
}
$('#hols').innerHTML = HOL.filter(h => h[0] >= '2027').map(([d, n]) => `<b>${esc(short(d))}</b><span>${esc(n)}</span>`).join('');

/* ---------- data ---------- */
async function save(path: string, data: unknown, quiet = false): Promise<boolean> {
  if (!db) { toast('Not saved – open this page signed in to Claude'); return false; }
  try {
    await db.doc(path).set(data);
    if (!quiet) toast('Saved');
    return true;
  } catch {
    toast('Could not save – try again');
    return false;
  }
}
go();
renderAll();
const loadTimer = setTimeout(() => { if (!loaded) $('#sync').textContent = 'Saved data is taking a while…'; }, 10000);
void (async () => {
  db = (await window.claude?.use?.('db')) ?? null;
  if (!db) { clearTimeout(loadTimer); $('#sync').textContent = 'Viewing only – sign in to save'; return; }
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
  const byName = <T extends { name?: string }>(a: T[]): T[] => a.sort((x, y) => (x.name || '').localeCompare(y.name || ''));
  sub<Comm>('comms', a => { comms = a; });
  sub<Template>('templates', a => { tpls = a.sort((x, y) => (x.id < y.id ? -1 : 1)); });
  sub<LinkItem>('links', a => { links = a; });
  sub<Calendar>('calendars', a => { cals = byName(a); });
  sub<CalEvent>('events', a => { events = a; });
  sub<Booking>('bookings', a => { bookings = a; });
  sub<Teacher>('teachers', a => { teachers = byName(a); });
})();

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
