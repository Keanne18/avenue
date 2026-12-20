/* Cute date & time boxes for the pop-up forms, in the same style as the calendar.
   The real <input type="date|time"> stays in the page (hidden) and keeps its value, so all the form
   code keeps working.
   - Dates: a button shows the date nicely and opens a small floating calendar.
   - Times: a friendly box you type into ("3:30pm", "330", "15:30", "4") that tidies itself up. */

const pad = (n: number): string => String(n).padStart(2, '0');
const ymd = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string): Date => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const toMin = (t: string): number => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); };
const fromMin = (m: number): string => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const fmtTime = (t: string): string => {
  const m = toMin(t), h = Math.floor(m / 60), mm = m % 60;
  return `${h % 12 || 12}${mm ? ':' + pad(mm) : ''}${h < 12 ? 'am' : 'pm'}`;
};
const NATIVE = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!;

/** Inputs that must always have a value (no "Clear" button / can't be emptied). */
const REQUIRED = new Set(['b_date', 'e_date', 'b_start', 'b_end']);

/**
 * Read a typed time. Understands "3:30pm", "3.30 pm", "330p", "15:30", "1530", "4", "noon".
 * Without am/pm, 1–7 means afternoon (lessons run after school) and 8–11 means morning.
 * Returns "HH:MM" or null.
 */
export function parseTime(raw: string): string | null {
  let s = raw.trim().toLowerCase().replace(/\s+/g, '').replace(/\./g, ':');
  if (!s) return null;
  if (s === 'noon' || s === 'midday') return '12:00';
  const ap = /(am|a|pm|p)$/.exec(s)?.[1];
  if (ap) s = s.slice(0, -ap.length);
  let h: number, m = 0;
  if (/^\d{1,2}$/.test(s)) h = +s;
  else if (/^\d{3,4}$/.test(s)) { h = +s.slice(0, -2); m = +s.slice(-2); }
  else { const x = /^(\d{1,2}):(\d{1,2})$/.exec(s); if (!x) return null; h = +x[1]; m = +x[2]; }
  if (m > 59) return null;
  if (ap) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (ap[0] === 'p' ? 12 : 0);
  } else if (h > 23) return null;
  else if (h >= 1 && h <= 7) h += 12;
  return fromMin(h * 60 + m);
}

let pop: HTMLElement, open: HTMLInputElement | null = null, openBtn: HTMLButtonElement | null = null, ym = '';

const CAL = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
const CLOCK = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';

/** Show the current value in the cute box (date button or time text box). */
function refresh(inp: HTMLInputElement): void {
  const v = NATIVE.get!.call(inp) as string;
  const box = inp.nextElementSibling as HTMLElement | null;
  if (!box?.classList.contains('pk-btn')) return;
  if (inp.type === 'date') {
    box.innerHTML = `<i>${CAL}</i><span>${v ? parse(v).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '<span class="pk-ph">Pick a date</span>'}</span>`;
    return;
  }
  const t = box.querySelector('input');
  if (t && document.activeElement !== t) t.value = v ? fmtTime(v) : '';
  box.classList.remove('bad');
}
/** Set the value the way a person typing would, so the form reacts (lesson length, price, clash check…). */
function pick(inp: HTMLInputElement, v: string): void {
  inp.value = v;
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  inp.dispatchEvent(new Event('change', { bubbles: true }));
}

/* ---------- dates: floating month calendar ---------- */
function dateHTML(inp: HTMLInputElement): string {
  const today = ymd(new Date()), sel = NATIVE.get!.call(inp) as string;
  const [y, m] = ym.split('-').map(Number);
  const first = new Date(y, m - 1, 1), start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7));
  let g = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => `<span>${d}</span>`).join('');
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    if (i === 35 && d.getMonth() !== m - 1) break;
    const s = ymd(d);
    g += `<button type="button" data-pkd="${s}" class="${d.getMonth() !== m - 1 ? 'o' : ''}${s === today ? ' t' : ''}${s === sel ? ' s' : ''}"${s === sel ? ' aria-pressed="true"' : ''}>${d.getDate()}</button>`;
  }
  return `<div class="pk-h"><button type="button" data-pkm="-1" aria-label="Previous month">‹</button><b>${first.toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })}</b><button type="button" data-pkm="1" aria-label="Next month">›</button></div>
   <div class="pk-g">${g}</div>
   <div class="pk-f">${REQUIRED.has(inp.id) ? '<span></span>' : '<button type="button" data-pkclear>Clear</button>'}<button type="button" data-pkd="${today}" class="pk-today">Today</button></div>`;
}
function render(): void {
  if (open) pop.innerHTML = dateHTML(open);
}
function place(): void {
  if (!openBtn) return;
  if (innerWidth <= 600) { pop.style.left = ''; pop.style.top = ''; return; }
  const r = openBtn.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
  pop.style.left = Math.max(10, Math.min(innerWidth - w - 10, r.left)) + 'px';
  pop.style.top = (r.bottom + 6 + h > innerHeight - 10 ? Math.max(10, r.top - h - 6) : r.bottom + 6) + 'px';
}
function show(inp: HTMLInputElement, btn: HTMLButtonElement, kb = false): void {
  if (open === inp) { hide(); return; }
  open = inp; openBtn = btn;
  const v = NATIVE.get!.call(inp) as string;
  ym = (v || ymd(new Date())).slice(0, 7);
  pop.classList.remove('hide');
  btn.setAttribute('aria-expanded', 'true');
  render(); place();
  // keyboard users land inside the calendar; mouse and touch users don't get a focus ring
  if (kb) (pop.querySelector<HTMLElement>('.s') || pop.querySelector<HTMLElement>('.t') || pop.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true });
}
function hide(): void {
  if (!open) return;
  openBtn?.setAttribute('aria-expanded', 'false');
  pop.classList.add('hide');
  const b = openBtn; open = null; openBtn = null;
  b?.focus({ preventScroll: true });
}

/* ---------- times: type it in ---------- */
function timeBox(inp: HTMLInputElement): HTMLElement {
  const box = document.createElement('label');
  box.className = 'pk-btn pk-type';
  box.innerHTML = `<i>${CLOCK}</i><input type="text" id="${inp.id}_pk" autocomplete="off" spellcheck="false" inputmode="text" placeholder="e.g. 3:30pm"><small class="pk-hint" aria-live="polite"></small>`;
  const t = box.querySelector('input')!, hint = box.querySelector<HTMLElement>('.pk-hint')!;
  const fail = (msg: string): void => {
    box.classList.remove('bad'); void box.offsetWidth; box.classList.add('bad');
    hint.textContent = msg;
  };
  const commit = (): void => {
    const raw = t.value;
    if (!raw.trim()) {
      if (REQUIRED.has(inp.id)) { refresh(inp); return; } // can't be empty: put the old time back
      if (NATIVE.get!.call(inp)) pick(inp, '');
      return;
    }
    const v = parseTime(raw);
    if (!v) { fail('Try something like 3:30pm'); return; }
    // an end time has to come after the start
    const si = inp.id.endsWith('_end') ? document.getElementById(inp.id.replace(/_end$/, '_start')) as HTMLInputElement | null : null;
    const st = si ? NATIVE.get!.call(si) as string : '';
    if (st && toMin(v) <= toMin(st)) { fail(`Make it after ${fmtTime(st)}`); return; }
    t.value = fmtTime(v);
    box.classList.remove('bad'); hint.textContent = '';
    if (v !== NATIVE.get!.call(inp)) pick(inp, v);
  };
  t.addEventListener('focus', () => t.select());
  t.addEventListener('input', () => { if (box.classList.contains('bad')) { box.classList.remove('bad'); hint.textContent = ''; } });
  t.addEventListener('blur', commit);
  t.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); commit(); }
    if (e.key === 'Escape' && box.classList.contains('bad')) { e.stopPropagation(); refresh(inp); hint.textContent = ''; }
    // ↑/↓ nudge by 15 minutes
    const k = e.key === 'ArrowUp' ? 15 : e.key === 'ArrowDown' ? -15 : 0;
    if (k) {
      e.preventDefault();
      const cur = parseTime(t.value) || NATIVE.get!.call(inp) as string || '16:00';
      t.value = fmtTime(fromMin(Math.max(0, Math.min(23 * 60 + 45, toMin(cur) + k))));
    }
  });
  return box;
}

/** Turn every date/time box inside the pop-up forms into a cute one. */
export function initPickers(root: ParentNode = document): void {
  pop = document.getElementById('pk') || Object.assign(document.createElement('div'), { id: 'pk', className: 'pk hide' });
  if (!pop.isConnected) { pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Choose a date'); document.body.appendChild(pop); }
  root.querySelectorAll<HTMLInputElement>('.ov input[type=date], .ov input[type=time]').forEach(inp => {
    if (inp.classList.contains('pk-src')) return;
    inp.classList.add('pk-src');
    inp.tabIndex = -1;
    inp.setAttribute('aria-hidden', 'true');
    let box: HTMLElement;
    if (inp.type === 'date') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pk-btn';
      btn.id = inp.id + '_pk';
      btn.setAttribute('aria-haspopup', 'dialog');
      btn.setAttribute('aria-expanded', 'false');
      btn.addEventListener('click', e => show(inp, btn, e.detail === 0));
      box = btn;
    } else box = timeBox(inp);
    inp.after(box);
    document.querySelectorAll<HTMLLabelElement>(`label[for="${inp.id}"]`).forEach(l => { l.htmlFor = inp.id + '_pk'; });
    // keep the cute box in step whenever the form code sets the value
    Object.defineProperty(inp, 'value', {
      configurable: true,
      get() { return NATIVE.get!.call(this); },
      set(v: string) { NATIVE.set!.call(this, v); refresh(this as HTMLInputElement); },
    });
    refresh(inp);
  });
  pop.addEventListener('click', e => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t || !open) return;
    if (t.dataset.pkm) { const d = parse(ym + '-01'); d.setMonth(d.getMonth() + +t.dataset.pkm); ym = ymd(d).slice(0, 7); render(); place(); return; }
    const inp = open;
    if (t.dataset.pkd) { pick(inp, t.dataset.pkd); hide(); return; }
    if (t.hasAttribute('data-pkclear')) { pick(inp, ''); hide(); }
  });
  document.addEventListener('pointerdown', e => {
    if (open && !pop.contains(e.target as Node) && e.target !== openBtn && !openBtn?.contains(e.target as Node)) hide();
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && open) { e.stopPropagation(); hide(); } }, true);
  addEventListener('resize', () => { if (open) place(); });
  addEventListener('scroll', e => { if (open && !pop.contains(e.target as Node)) place(); }, true);
  // a form closing takes its calendar with it
  document.addEventListener('click', e => { if (open && (e.target as HTMLElement).closest('[data-close]')) hide(); });
}
