/* @mentions: type "@" in a notes box and pick a person; the note keeps "@Their Name" as plain text.
   Who was mentioned is worked out later by looking for "@Name" in the text. */
import type { Person } from './notify';

const esc = (s: string): string => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const reEsc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ROLE_NAME: Record<string, string> = { owner: 'Owner', admin: 'Admin', staff: 'Staff', teacher: 'Teacher' };

/** People whose "@Name" appears in the text. */
export function mentionedIn(text: string, people: Person[]): Person[] {
  if (!text || !text.includes('@')) return [];
  return people.filter(p => p.name && new RegExp('@' + reEsc(p.name) + '(?![\\p{L}\\p{N}])', 'iu').test(text));
}

/** The note as safe HTML, with each "@Name" shown as a little tag (yours highlighted). */
export function mentionHTML(text: string, people: Person[], meEmail = ''): string {
  const named = people.filter(p => p.name).sort((a, b) => b.name.length - a.name.length);
  if (!named.length || !text.includes('@')) return esc(text).replace(/\n/g, '<br>');
  const re = new RegExp('@(' + named.map(p => reEsc(p.name)).join('|') + ')(?![\\p{L}\\p{N}])', 'giu');
  let out = '', last = 0;
  for (const m of text.matchAll(re)) {
    const p = named.find(x => x.name.toLowerCase() === m[1].toLowerCase());
    out += esc(text.slice(last, m.index)) + `<span class="mtag${p?.email === meEmail ? ' me' : ''}">@${esc(m[1])}</span>`;
    last = m.index! + m[0].length;
  }
  return (out + esc(text.slice(last))).replace(/\n/g, '<br>');
}

/** A short bit of the note around the first mention of `name`. */
export function snippet(text: string, name = ''): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const i = name ? flat.toLowerCase().indexOf('@' + name.toLowerCase()) : -1;
  if (flat.length <= 90) return flat;
  const from = Math.max(0, (i < 0 ? 0 : i) - 30);
  return (from ? '…' : '') + flat.slice(from, from + 90).trim() + (from + 90 < flat.length ? '…' : '');
}

/* ---------- the pick list ---------- */
let menu: HTMLDivElement | null = null;
let field: HTMLTextAreaElement | HTMLInputElement | null = null;
let found: Person[] = [];
let pickAt = 0;
let at = -1; // where the "@" is in the text

function where(el: HTMLTextAreaElement | HTMLInputElement): { x: number; y: number } {
  // a hidden copy of the box tells us where the caret sits
  const cs = getComputedStyle(el), m = document.createElement('div');
  for (const k of ['boxSizing', 'width', 'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderLeftWidth', 'textAlign'] as const) m.style[k] = cs[k];
  Object.assign(m.style, { position: 'fixed', visibility: 'hidden', whiteSpace: el.tagName === 'TEXTAREA' ? 'pre-wrap' : 'pre', overflowWrap: 'break-word', top: '0', left: '-9999px' });
  m.textContent = el.value.slice(0, el.selectionStart ?? 0);
  const s = document.createElement('span'); s.textContent = '\u200b'; m.appendChild(s);
  document.body.appendChild(m);
  const r = el.getBoundingClientRect();
  const pos = { x: r.left + s.offsetLeft - el.scrollLeft, y: r.top + s.offsetTop - el.scrollTop + s.offsetHeight + 4 };
  m.remove();
  return pos;
}

function close(): void { menu?.classList.add('hide'); found = []; at = -1; }

function draw(): void {
  if (!menu || !field) return;
  menu.innerHTML = `<p>Mention someone</p>` + found.map((p, i) => `<button type="button" class="${i === pickAt ? 'on' : ''} r-${esc(p.role)}" data-mi="${i}" role="option" aria-selected="${i === pickAt}"><i>${esc(p.name.charAt(0).toUpperCase())}</i><span>${esc(p.name)}<small>${esc(ROLE_NAME[p.role] || '')}</small></span></button>`).join('');
  menu.classList.remove('hide');
  const { x, y } = where(field), w = menu.offsetWidth, h = menu.offsetHeight;
  menu.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - 12)) + 'px';
  menu.style.top = (y + h > innerHeight - 8 ? Math.max(8, y - h - 30) : y) + 'px';
}

function pick(i: number): void {
  const p = found[i], el = field;
  if (!p || !el || at < 0) return;
  const caret = el.selectionStart ?? el.value.length;
  const ins = '@' + p.name + ' ';
  el.value = el.value.slice(0, at) + ins + el.value.slice(caret);
  const pos = at + ins.length;
  el.setSelectionRange(pos, pos);
  close();
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.focus();
}

function check(el: HTMLTextAreaElement | HTMLInputElement, people: Person[]): void {
  const caret = el.selectionStart ?? 0;
  const before = el.value.slice(0, caret);
  const m = /(^|[\s(])@([\p{L}\p{N}' .-]{0,30})$/u.exec(before);
  if (!m) return close();
  if (!people.length) { // names not loaded yet (or nobody else can sign in)
    field = el; found = []; at = -1;
    menu!.innerHTML = '<p>Mention someone</p><span class="mnone">Loading names… try again in a moment</span>';
    menu!.classList.remove('hide');
    const { x, y } = where(el); menu!.style.left = Math.max(8, Math.min(innerWidth - menu!.offsetWidth - 8, x - 12)) + 'px'; menu!.style.top = y + 'px';
    return;
  }
  const q = m[2].toLowerCase();
  const list = people.filter(p => p.name && (p.name.toLowerCase().startsWith(q) || (!q.includes(' ') && p.name.toLowerCase().split(/\s+/).some(w => w.startsWith(q)))));
  if (!list.length || (q.endsWith(' ') && q.trim().length && !list.some(p => p.name.toLowerCase().startsWith(q)))) return close();
  field = el; found = list.slice(0, 6); at = caret - m[2].length - 1;
  if (pickAt >= found.length) pickAt = 0;
  draw();
}

/**
 * Turn on @mentions for every box matching `selector` (also ones drawn later).
 * `people(el)` says who can be picked in that box.
 */
export function enableMentions(selector: string, people: (el: HTMLElement) => Person[]): void {
  if (!menu) {
    menu = document.createElement('div');
    menu.className = 'mmenu hide';
    menu.setAttribute('role', 'listbox');
    document.body.appendChild(menu);
    menu.addEventListener('mousedown', e => e.preventDefault()); // keep the caret in the box
    menu.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-mi]'); if (b) pick(+b.dataset.mi!); });
    addEventListener('scroll', close, true);
    addEventListener('resize', close);
  }
  const is = (t: EventTarget | null): t is HTMLTextAreaElement | HTMLInputElement => t instanceof HTMLElement && t.matches(selector);
  document.addEventListener('input', e => { if (is(e.target)) { pickAt = 0; check(e.target, people(e.target)); } });
  document.addEventListener('click', e => { if (is(e.target)) check(e.target, people(e.target)); else if (!menu!.contains(e.target as Node)) close(); });
  document.addEventListener('focusout', e => { if (is(e.target)) setTimeout(() => { if (document.activeElement !== field) close(); }, 120); });
  document.addEventListener('keydown', e => {
    if (!is(e.target) || !found.length || menu!.classList.contains('hide')) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); pickAt = (pickAt + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length; draw(); }
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); pick(pickAt); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } // don't close the whole form
  }, true);
}
