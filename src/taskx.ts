/* To-do extras: the floating task card (subitems + rich notes), quiet urgency ordering, and the "done" memory. */
import { esc } from './utils';

export interface Sub { id: string; title: string; done?: boolean }
export interface Task {
  id: string; title: string; due?: string; notes?: string; done?: boolean; created: number; group?: string;
  subs?: Sub[]; html?: string; doneAt?: number; star?: boolean; archived?: boolean;
}
interface Group { id: string; name: string; color: string }

const ymdOf = (d: Date): string => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const days = (a: string, b: string): number => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);

/* ---------- quiet priority ----------
   Higher = do it sooner. Never shown as a label – it only decides the order and a faint glow. */
const URGENT_WORDS = /\b(urgent|asap|today|tonight|deadline|overdue|payments?|invoices?|refunds?|complain\w*|enquir\w*|reply|respond|call back|follow ?up|sophie)\b/i;
export function urgency(t: Task, today: string): number {
  if (t.done) return -1;
  let s: number;
  if (t.due) {
    const d = days(t.due, today);
    s = d < 0 ? 100 + Math.min(-d, 10) * 2 : d === 0 ? 90 : d === 1 ? 75 : d <= 3 ? 62 : d <= 7 ? 48 : Math.max(26, 40 - d / 3);
  } else {
    s = 22 + Math.min(12, (Date.now() - t.created) / 864e5 / 2); // undated jobs slowly bubble up
  }
  if (t.star) s += 25;
  if (URGENT_WORDS.test(t.title)) s += 12;
  const subs = t.subs || [];
  if (subs.some(x => x.done) && subs.some(x => !x.done)) s += 5; // already started – keep the momentum
  return s;
}
export const heat = (score: number): number => Math.max(0, Math.min(1, (score - 45) / 55));

/* ---------- safe rich text ---------- */
const OK = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DEL', 'UL', 'OL', 'LI', 'A', 'BR', 'DIV', 'P', 'SPAN']);
const DROP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'NOSCRIPT', 'TEXTAREA', 'SELECT', 'BUTTON', 'INPUT', 'IMG', 'VIDEO', 'AUDIO', 'LINK', 'META']);
/** Keep only simple formatting tags (and safe links) – notes are shared, so nothing else gets through. */
export function cleanHtml(html: string): string {
  const src = new DOMParser().parseFromString('<div>' + html + '</div>', 'text/html').body.firstChild as Element;
  const out = document.implementation.createHTMLDocument('');
  const root = out.createElement('div');
  const walk = (from: Node, to: Node): void => {
    for (const c of Array.from(from.childNodes)) {
      if (c.nodeType === 3) { to.appendChild(out.createTextNode(c.textContent || '')); continue; }
      if (c.nodeType !== 1) continue;
      const el = c as Element, tag = el.tagName;
      if (DROP.has(tag)) continue;
      if (!OK.has(tag)) { walk(el, to); continue; }
      const n = out.createElement(tag.toLowerCase());
      if (tag === 'A') {
        const href = (el.getAttribute('href') || '').trim();
        if (/^(https?:|mailto:)/i.test(href)) { n.setAttribute('href', href); n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener noreferrer'); }
      }
      if (tag === 'SPAN' && el.classList.contains('mention')) { n.className = 'mention'; n.setAttribute('contenteditable', 'false'); }
      if (tag === 'UL' && el.classList.contains('chk')) n.className = 'chk';
      if (tag === 'LI' && el.classList.contains('done')) n.className = 'done';
      walk(el, n);
      to.appendChild(n);
    }
  };
  walk(src, root);
  return root.innerHTML;
}
const notesHtml = (t: Task): string => (t.html != null ? cleanHtml(t.html) : esc(t.notes || '').replace(/\n/g, '<br>'));
const plain = (html: string): string => new DOMParser().parseFromString(html, 'text/html').body.textContent?.trim() || '';

/* ---------- the floating task card ---------- */
export interface CardDeps {
  get: (id: string) => Task | undefined;
  groups: () => Group[];
  groupOf: (t: Task) => string;
  save: (t: Task) => Promise<boolean>;
  remove: (id: string) => void;
  people: () => string[];
  toast: (s: string) => void;
}
let D: CardDeps, card: HTMLElement;
let cur: Task | null = null, anchorEl: HTMLElement | null = null, notesTimer = 0, savingNotes = false;

const ICO = {
  star: '<svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z"/></svg>',
  del: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
  x: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
};
const TB: [string, string, string][] = [
  ['bold', '<b>B</b>', 'Bold (Ctrl+B)'], ['italic', '<i>I</i>', 'Italic (Ctrl+I)'], ['underline', '<u>U</u>', 'Underline (Ctrl+U)'], ['strikeThrough', '<s>S</s>', 'Strikethrough'],
  ['|', '', ''],
  ['insertUnorderedList', '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/></svg>', 'Bullet list'],
  ['insertOrderedList', '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M3.5 15.5c0-1 2.5-1.5 2.5 0 0 1-2.5 2-2.5 3h2.5"/></svg>', 'Numbered list'],
  ['check', '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 6 1.5 1.5L7 5M3 12l1.5 1.5L7 11M11 6h10M11 12h10M11 18h10M3.5 16.5h3v3h-3z"/></svg>', 'Checklist'],
  ['|', '', ''],
  ['link', '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>', 'Add link'],
  ['mention', '<b>@</b>', 'Mention someone'],
];

function topHTML(t: Task): string {
  const gs = D.groups(), gid = D.groupOf(t), g = gs.find(x => x.id === gid);
  const subs = t.subs || [], nd = subs.filter(s => s.done).length;
  const made = new Date(t.created).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
  const doneOn = t.done && t.doneAt ? new Date(t.doneAt).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }) : '';
  return `
  <div class="ptools"><button data-tc="star" class="tc-star${t.star ? ' on' : ''}" title="${t.star ? 'Not important any more' : 'Mark as important'}" aria-pressed="${!!t.star}">${ICO.star}</button><button data-tc="del" title="Delete task" aria-label="Delete task">${ICO.del}</button><button data-tc="x" title="Close" aria-label="Close">${ICO.x}</button></div>
  <div class="tc-head" style="--g:${esc(g?.color || '#D77BA9')}">
   <input type="checkbox" class="tk-cb" data-tc="done" ${t.done ? 'checked' : ''} aria-label="Done">
   <textarea class="tc-title" data-tc="title" rows="1" maxlength="300" aria-label="Task name">${esc(t.title)}</textarea>
  </div>
  <div class="tc-meta">
   <label class="tc-pill" title="Due date"><span>📅</span><input type="date" data-tc="due" value="${esc(t.due || '')}" aria-label="Due date"></label>
   <label class="tc-pill" title="Group"><i style="background:${esc(g?.color || '#D77BA9')}"></i><select data-tc="group" aria-label="Group">${gs.map(x => `<option value="${esc(x.id)}" ${x.id === gid ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
   <span class="tc-when">Added ${esc(made)}${doneOn ? ` · <b>Done ${esc(doneOn)} ✓</b>` : ''}</span>
  </div>
  <div class="tc-sh"><h4>Subitems</h4>${subs.length ? `<span>${nd}/${subs.length}</span>` : ''}</div>
  ${subs.length ? `<div class="tc-bar"><i style="width:${Math.round(nd / subs.length * 100)}%"></i></div>` : ''}`;
}
function subsHTML(t: Task): string {
  return (t.subs || []).map(s => `
   <div class="tc-sub${s.done ? ' done' : ''}" data-sid="${esc(s.id)}">
    <input type="checkbox" class="tk-cb sm" data-tc="subdone" ${s.done ? 'checked' : ''} aria-label="Subitem done">
    <input class="tc-subt" data-tc="subtitle" value="${esc(s.title)}" maxlength="200" aria-label="Subitem">
    <button class="tc-subx" data-tc="subdel" title="Remove subitem" aria-label="Remove subitem">✕</button>
   </div>`).join('');
}
function shellHTML(t: Task): string {
  return `<div id="tcTop">${topHTML(t)}</div>
  <div id="tcSubs" class="tc-subs">${subsHTML(t)}</div>
  <form class="tc-add" data-tc="addsub" autocomplete="off"><span>↳</span><input name="s" placeholder="+ Add subitem" maxlength="200" aria-label="Add subitem"></form>
  <h4 class="tc-nh">Notes <small class="tc-saved" aria-live="polite"></small></h4>
  <div class="tc-notes">
   <div class="tc-tb" role="toolbar" aria-label="Formatting">${TB.map(([c, h, tl]) => c === '|' ? '<span class="tc-sep"></span>' : `<button type="button" data-cmd="${c}" title="${tl}" aria-label="${tl}">${h}</button>`).join('')}</div>
   <div class="tc-ed" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Notes" data-ph="Write notes, or type [] for a checklist…">${notesHtml(t)}</div>
   <div class="tc-men hide" role="listbox"></div>
  </div>`;
}
const ed = (): HTMLElement => card.querySelector<HTMLElement>('.tc-ed')!;
const grow = (): void => { const ta = card.querySelector<HTMLTextAreaElement>('.tc-title'); if (ta) { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; } };
function place(): void {
  card.style.left = card.style.top = '';
  if (!anchorEl || innerWidth <= 600 || !anchorEl.isConnected) return;
  const r = anchorEl.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
  let left = r.right + 12;
  if (left + w > innerWidth - 10) left = Math.max(10, r.right - w - 60);
  card.style.left = Math.max(10, Math.min(innerWidth - w - 10, left)) + 'px';
  card.style.top = Math.max(10, Math.min(innerHeight - h - 10, r.top - 30)) + 'px';
}
async function commit(t: Task, quiet = true): Promise<void> {
  cur = t;
  const ok = await D.save(t);
  if (!ok && !quiet) D.toast('Could not save – try again');
}
const paintTop = (): void => { if (cur) { card.querySelector('#tcTop')!.innerHTML = topHTML(cur); grow(); } };
const paintSubs = (): void => { if (cur) card.querySelector('#tcSubs')!.innerHTML = subsHTML(cur); };
function flushNotes(): void {
  if (!notesTimer || !cur) return;
  clearTimeout(notesTimer); notesTimer = 0;
  const html = cleanHtml(ed().innerHTML);
  const t = { ...cur, html, notes: plain(html).slice(0, 500) };
  savingNotes = true;
  void commit(t).then(() => { savingNotes = false; const s = card.querySelector('.tc-saved'); if (s) { s.textContent = 'Saved'; setTimeout(() => { if (s.textContent === 'Saved') s.textContent = ''; }, 1500); } });
}
const queueNotes = (): void => { clearTimeout(notesTimer); notesTimer = window.setTimeout(() => { notesTimer = 1; flushNotes(); }, 700); const s = card.querySelector('.tc-saved'); if (s) s.textContent = 'Saving…'; };

/** The <ul> that holds the caret, if any. */
function listAtCaret(): HTMLUListElement | null {
  const n = getSelection()?.anchorNode;
  const el = n ? (n.nodeType === 1 ? n as Element : n.parentElement) : null;
  return el?.closest('ul') && ed().contains(el) ? el.closest('ul') : null;
}
function cmd(c: string): void {
  ed().focus();
  if (c === 'check') {
    const ul = listAtCaret();
    if (ul?.classList.contains('chk')) { ul.classList.remove('chk'); document.execCommand('insertUnorderedList'); }
    else { if (!ul) document.execCommand('insertUnorderedList'); listAtCaret()?.classList.add('chk'); }
  } else if (c === 'link') {
    const sel = getSelection(), range = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    let u = prompt('Link address (e.g. theavenue.net.au)')?.trim();
    if (!u) return;
    if (!/^(https?:|mailto:)/i.test(u)) u = (u.includes('@') && !u.includes('/') ? 'mailto:' : 'https://') + u;
    ed().focus();
    if (range) { sel!.removeAllRanges(); sel!.addRange(range); }
    if (!range || range.collapsed) document.execCommand('insertHTML', false, `<a href="${esc(u)}">${esc(u.replace(/^(https?:\/\/|mailto:)/, ''))}</a>&nbsp;`);
    else document.execCommand('createLink', false, u);
  } else if (c === 'mention') {
    openMentions();
    return;
  } else {
    document.execCommand(c);
  }
  queueNotes();
}
let menRange: Range | null = null;
/** Set while a typed "@name" is being completed: the text node and where the "@" starts. */
let menTyped: { node: Text; at: number } | null = null;
const menBox = (): HTMLElement => card.querySelector<HTMLElement>('.tc-men')!;
function openMentions(q = '', typed = false): void {
  const sel = getSelection();
  menRange = sel && sel.rangeCount && ed().contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
  if (!typed) menTyped = null;
  const ql = q.toLowerCase();
  const list = D.people().filter(p => !ql || p.toLowerCase().startsWith(ql) || p.toLowerCase().split(/\s+/).some(w => w.startsWith(ql)));
  const box = menBox();
  if (typed && !list.length) { box.classList.add('hide'); return; }
  box.innerHTML = '<p>Mention someone</p>' + (list.length ? list.map((p, i) => `<button type="button" data-men="${esc(p)}" class="${typed && !i ? 'on' : ''}"><i>${esc(p[0])}</i>${esc(p)}</button>`).join('')
    : '<span class="tc-men-none">No one to mention yet</span>');
  box.classList.remove('hide');
}
function insertMention(name: string): void {
  menBox().classList.add('hide');
  ed().focus();
  const sel = getSelection()!;
  if (menTyped && menRange) {
    // replace the typed "@na" with the person's tag
    const r = document.createRange();
    r.setStart(menTyped.node, menTyped.at);
    r.setEnd(menRange.endContainer, menRange.endOffset);
    sel.removeAllRanges(); sel.addRange(r);
    menTyped = null;
  } else if (menRange) { sel.removeAllRanges(); sel.addRange(menRange); }
  else { const r = document.createRange(); r.selectNodeContents(ed()); r.collapse(false); sel.removeAllRanges(); sel.addRange(r); }
  document.execCommand('insertHTML', false, `<span class="mention" contenteditable="false">@${esc(name)}</span>&nbsp;`);
  queueNotes();
}

export function initTaskCard(el: HTMLElement, deps: CardDeps): void {
  card = el; D = deps;
  card.addEventListener('mousedown', e => { if ((e.target as HTMLElement).closest('[data-cmd],[data-men]')) e.preventDefault(); }); // keep the text selection
  card.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    const c = t.closest<HTMLElement>('[data-cmd]');
    if (c) { cmd(c.dataset.cmd!); return; }
    const m = t.closest<HTMLElement>('[data-men]');
    if (m) { insertMention(m.dataset.men!); return; }
    if (!t.closest('.tc-men')) card.querySelector('.tc-men')?.classList.add('hide');
    // tick a checklist line by clicking its box
    const li = t.closest('ul.chk > li');
    if (li && ed().contains(li) && e instanceof MouseEvent && e.clientX - li.getBoundingClientRect().left < 24) { li.classList.toggle('done'); queueNotes(); return; }
    const a = t.closest<HTMLAnchorElement>('.tc-ed a');
    if (a && (e.ctrlKey || e.metaKey)) { window.open(a.href, '_blank', 'noopener'); return; }
    const b = t.closest<HTMLElement>('[data-tc]');
    if (!b || !cur) return;
    const act = b.dataset.tc;
    if (act === 'x') { closeTaskCard(); return; }
    if (act === 'star') { void commit({ ...cur, star: !cur.star }); paintTop(); return; }
    if (act === 'del') {
      if (b.dataset.arm !== '1') { b.dataset.arm = '1'; b.classList.add('arm'); D.toast('Tap the bin again to delete'); setTimeout(() => { b.dataset.arm = ''; b.classList.remove('arm'); }, 3500); return; }
      const id = cur.id; closeTaskCard(); D.remove(id); return;
    }
    if (act === 'subdel') {
      const sid = b.closest<HTMLElement>('[data-sid]')!.dataset.sid;
      void commit({ ...cur, subs: (cur.subs || []).filter(s => s.id !== sid) }); paintSubs(); paintTop(); return;
    }
  });
  card.addEventListener('change', e => {
    const t = e.target as HTMLInputElement;
    if (!cur || !t.dataset.tc) return;
    const act = t.dataset.tc;
    if (act === 'done') { void commit({ ...cur, done: t.checked, doneAt: t.checked ? Date.now() : undefined }); paintTop(); if (t.checked) D.toast('Done & dusted ✨'); }
    if (act === 'due') void commit({ ...cur, due: t.value });
    if (act === 'group') { void commit({ ...cur, group: t.value }); paintTop(); }
    if (act === 'subdone') {
      const sid = t.closest<HTMLElement>('[data-sid]')!.dataset.sid;
      void commit({ ...cur, subs: (cur.subs || []).map(s => (s.id === sid ? { ...s, done: t.checked } : s)) });
      t.closest('.tc-sub')!.classList.toggle('done', t.checked); paintTop();
    }
    if (act === 'subtitle') {
      const sid = t.closest<HTMLElement>('[data-sid]')!.dataset.sid, v = t.value.trim();
      void commit({ ...cur, subs: v ? (cur.subs || []).map(s => (s.id === sid ? { ...s, title: v } : s)) : (cur.subs || []).filter(s => s.id !== sid) });
      if (!v) paintSubs();
    }
  });
  card.addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target as HTMLFormElement, i = f.elements.namedItem('s') as HTMLInputElement, v = i.value.trim();
    if (!cur || !v) return;
    void commit({ ...cur, subs: [...(cur.subs || []), { id: 's' + Date.now().toString(36), title: v }] });
    i.value = ''; paintSubs(); paintTop(); i.focus();
  });
  card.addEventListener('input', e => {
    const t = e.target as HTMLElement;
    if (t.classList.contains('tc-title')) { grow(); return; }
    if (!t.classList.contains('tc-ed')) return;
    // "[] " at the start of a line turns it into a checklist
    const sel = getSelection(), n = sel?.anchorNode;
    // typing "@" starts a mention
    const before = n && n.nodeType === 3 ? (n.textContent || '').slice(0, sel!.anchorOffset) : '';
    const m = /(^|[\s\u00a0(])@([\p{L}\p{N}' .-]{0,25})$/u.exec(before);
    if (m) { menTyped = { node: n as Text, at: before.length - m[2].length - 1 }; openMentions(m[2], true); }
    else if (menTyped) { menTyped = null; menBox().classList.add('hide'); }
    if (n && n.nodeType === 3 && /^\[\][\s\u00a0]/.test(n.textContent || '') && !(n.parentElement?.closest('ul.chk'))) {
      n.textContent = (n.textContent || '').slice(3);
      const r = document.createRange(); r.setStart(n, 0); r.collapse(true); sel!.removeAllRanges(); sel!.addRange(r);
      if (!listAtCaret()) document.execCommand('insertUnorderedList');
      listAtCaret()?.classList.add('chk');
    }
    queueNotes();
  });
  card.addEventListener('keydown', e => {
    const t = e.target as HTMLElement;
    if (t.classList.contains('tc-title') && e.key === 'Enter') { e.preventDefault(); (t as HTMLTextAreaElement).blur(); }
    if (t.classList.contains('tc-subt') && e.key === 'Enter') { e.preventDefault(); (t as HTMLInputElement).blur(); }
    const box = menBox();
    if (menTyped && !box.classList.contains('hide')) {
      const bs = [...box.querySelectorAll<HTMLElement>('[data-men]')], i = bs.findIndex(b => b.classList.contains('on'));
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const j = (i + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length;
        bs.forEach((b, k) => b.classList.toggle('on', k === j)); return;
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && bs.length) { e.preventDefault(); insertMention(bs[Math.max(0, i)].dataset.men!); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); menTyped = null; box.classList.add('hide'); return; }
    }
    if (e.key === 'Escape') { e.stopPropagation(); closeTaskCard(); }
  });
  card.addEventListener('focusout', e => {
    const t = e.target as HTMLElement;
    if (t.classList.contains('tc-title') && cur) {
      const v = (t as HTMLTextAreaElement).value.trim();
      if (v && v !== cur.title) void commit({ ...cur, title: v });
      else (t as HTMLTextAreaElement).value = cur.title;
    }
    if (t.classList.contains('tc-ed')) flushNotes();
  });
  // close when clicking anywhere else (but not on another task's Open button – that just switches)
  document.addEventListener('pointerdown', e => {
    if (!cur || card.contains(e.target as Node) || (e.target as HTMLElement).closest('[data-tkopen]')) return;
    closeTaskCard();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && cur) closeTaskCard(); });
  addEventListener('resize', () => { if (cur) place(); });
}
export function openTaskCard(id: string, anchor: HTMLElement): void {
  const t = D.get(id);
  if (!t) return;
  if (cur && cur.id !== id) flushNotes();
  cur = { ...t }; anchorEl = anchor;
  card.innerHTML = shellHTML(cur);
  card.classList.remove('hide');
  grow(); place();
  if (innerWidth > 600) card.querySelector<HTMLInputElement>('.tc-add input')?.focus({ preventScroll: true });
}
export function closeTaskCard(): void {
  if (!cur) return;
  flushNotes();
  const ta = card.querySelector<HTMLTextAreaElement>('.tc-title');
  if (ta && document.activeElement === ta) ta.blur();
  cur = null; anchorEl = null;
  card.classList.add('hide'); card.innerHTML = '';
}
/** Fresh data arrived: refresh the open card without disturbing whatever is being typed. */
export function refreshTaskCard(): void {
  if (!cur) return;
  const t = D.get(cur.id);
  if (!t) { closeTaskCard(); return; }
  if (notesTimer || savingNotes) return;
  const a = document.activeElement;
  cur = { ...t };
  if (!card.querySelector('#tcTop')?.contains(a)) paintTop();
  if (!card.querySelector('#tcSubs')?.contains(a)) paintSubs();
  if (a !== ed()) { const h = notesHtml(t); if (ed().innerHTML !== h) ed().innerHTML = h; }
}

/* ---------- done memory ---------- */
export type LogRange = 'today' | 'week' | 'month' | 'all';
export function doneLogHTML(tasks: Task[], groups: Group[], groupOf: (t: Task) => string, today: string, range: LogRange): string {
  const done = tasks.filter(t => t.done).map(t => ({ t, at: t.doneAt || t.created, d: ymdOf(new Date(t.doneAt || t.created)) }));
  const td = new Date(today + 'T00:00:00');
  const mon = new Date(td); mon.setDate(td.getDate() - ((td.getDay() + 6) % 7));
  const weekStart = ymdOf(mon), monthStart = today.slice(0, 8) + '01';
  const inR = (d: string, r: LogRange): boolean => r === 'all' || (r === 'today' ? d === today : r === 'week' ? d >= weekStart && d <= today : d >= monthStart && d <= today);
  const n = (r: LogRange) => done.filter(x => inR(x.d, r)).length;
  // this week, Mon–Sun, as little bars
  const week = Array.from({ length: 7 }, (_, i) => { const d = new Date(mon); d.setDate(mon.getDate() + i); const k = ymdOf(d); return { k, n: done.filter(x => x.d === k).length, lab: 'MTWTFSS'[i], today: k === today, future: k > today }; });
  const max = Math.max(1, ...week.map(w => w.n));
  const list = done.filter(x => inR(x.d, range)).sort((a, b) => b.at - a.at);
  const byDay = new Map<string, typeof list>();
  for (const x of list.slice(0, 200)) { const a = byDay.get(x.d) || []; a.push(x); byDay.set(x.d, a); }
  const dayName = (d: string): string => d === today ? 'Today' : days(today, d) === 1 ? 'Yesterday' : new Date(d + 'T00:00:00').toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'short' });
  const tabs: [LogRange, string][] = [['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['all', 'All time']];
  const cheer = n('week') >= 15 ? 'Absolute weapon this week 🔥' : n('week') >= 5 ? 'Cracking week so far ✨' : n('today') ? 'Nice work today 👏' : 'Your wins will show up here';
  return `
  <div class="lg-h"><div><h3>Done &amp; dusted <span>🎉</span></h3><p class="note">${cheer}</p></div>
   <div class="lg-week" aria-label="Tasks done each day this week">${week.map(w => `<div class="${w.today ? 'td' : ''}${w.future ? ' fu' : ''}" title="${w.n} done"><i style="--h:${w.n ? Math.max(12, Math.round(w.n / max * 100)) : 0}%"></i><span>${w.lab}</span></div>`).join('')}</div></div>
  <div class="lg-tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-lr="${k}" class="${k === range ? 'on' : ''}" aria-selected="${k === range}">${l}<b>${n(k)}</b></button>`).join('')}</div>
  <div class="lg-list">${list.length ? [...byDay].map(([d, xs]) => `<div class="lg-day"><div class="lg-dh">${esc(dayName(d))}<span>${xs.length}</span></div>${xs.map(({ t, at }) => {
    const g = groups.find(x => x.id === groupOf(t));
    return `<button class="lg-it" data-tkopen="${esc(t.id)}" style="--g:${esc(g?.color || '#D77BA9')}"><i></i><span>${esc(t.title)}</span><small>${esc(g?.name || '')} · ${new Date(at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}</small></button>`;
  }).join('')}</div>`).join('') : `<p class="note lg-empty">${range === 'today' ? 'Nothing ticked off yet today – you’ve got this 💪' : 'Nothing finished in this period yet.'}</p>`}</div>`;
}
