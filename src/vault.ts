/* Vault — a private, PIN-locked password list.
   Security model:
   - Entries are encrypted with AES-256-GCM. The key is derived from the PIN with PBKDF2-SHA256 (600k rounds)
     and a random salt. The PIN itself is never stored, and it is not in the code: a PIN is "right" only if it
     decrypts the vault.
   - The encrypted vault lives in this browser only (localStorage). It is never sent to the shared studio database.
   - Wrong PINs back off (5 free tries, then 30 s, 60 s, …), and the vault auto-locks when idle or when you leave the page.
   - Backups are the same encrypted blob, so a backup file is useless without the PIN. */
import { esc } from './utils';
import { icon } from './tools';

type Cat = 'Studio' | 'Socials' | 'Email' | 'Banking' | 'Personal' | 'Other';
const CATS: [Cat, string][] = [['Studio', '#D77BA9'], ['Socials', '#1A9FDB'], ['Email', '#5B7FA6'], ['Banking', '#5FA8A0'], ['Personal', '#A98BC5'], ['Other', '#8A8F98']];
const catColor = (c: string): string => (CATS.find(x => x[0] === c) || CATS[5])[1];

interface Entry { id: string; title: string; user: string; pass: string; url: string; cat: Cat; notes: string; fav: boolean; updated: string }
interface Stored { v: 1; iter: number; salt: string; iv: string; ct: string }
interface UI { toast: (t: string) => void; copy: (t: string) => void }

const KEY = 'studiohq.vault', FAILS = 'studiohq.vault.fails', PREF = 'studiohq.vault.autolock';
const ITER = 600_000, PIN_LEN = 6;
const enc = new TextEncoder(), dec = new TextDecoder();

/* ---------- crypto ---------- */
const b64 = (u: Uint8Array): string => { let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); };
const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function deriveKey(pin: string, salt: Uint8Array<ArrayBuffer>, iter: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const readStored = (): Stored | null => {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || 'null');
    return o && o.v === 1 && o.salt && o.iv && o.ct && o.iter ? o : null;
  } catch { return null; }
};
const validStored = (o: unknown): o is Stored => {
  const s = o as Stored;
  return !!s && s.v === 1 && typeof s.salt === 'string' && typeof s.iv === 'string' && typeof s.ct === 'string' && typeof s.iter === 'number';
};

/* ---------- passwords ---------- */
export function strength(p: string): { s: 0 | 1 | 2 | 3 | 4; label: string } {
  if (!p) return { s: 0, label: '' };
  let pool = 0;
  if (/[a-z]/.test(p)) pool += 26;
  if (/[A-Z]/.test(p)) pool += 26;
  if (/\d/.test(p)) pool += 10;
  if (/[^A-Za-z0-9]/.test(p)) pool += 33;
  let bits = p.length * Math.log2(Math.max(pool, 2));
  if (/^(.)\1+$/.test(p) || /password|123456|qwerty|letmein|iloveyou|avenue|admin|welcome/i.test(p)) bits = Math.min(bits, 20);
  const s = bits < 36 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
  return { s, label: ['', 'Weak', 'Okay', 'Strong', 'Very strong'][s] };
}
interface GenOpts { len: number; up: boolean; low: boolean; num: boolean; sym: boolean }
const rnd = (n: number): number => {
  const lim = Math.floor(2 ** 32 / n) * n, a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= lim);
  return a[0] % n;
};
/** A random password with at least one character from each chosen set (look-alike characters left out). */
export function generate(o: GenOpts): string {
  const sets = [o.low && 'abcdefghijkmnopqrstuvwxyz', o.up && 'ABCDEFGHJKLMNPQRSTUVWXYZ', o.num && '23456789', o.sym && '!@#$%^&*-_=+?'].filter(Boolean) as string[];
  if (!sets.length) sets.push('abcdefghijkmnopqrstuvwxyz');
  const all = sets.join(''), out = sets.map(s => s[rnd(s.length)]);
  while (out.length < o.len) out.push(all[rnd(all.length)]);
  for (let i = out.length - 1; i > 0; i--) { const j = rnd(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out.join('');
}
const hostOf = (u: string): string => {
  if (!u) return '';
  try { return new URL(/^https?:\/\//i.test(u) ? u : 'https://' + u).hostname.replace(/^www\./, ''); } catch { return ''; }
};
const hrefOf = (u: string): string => (hostOf(u) ? (/^https?:\/\//i.test(u) ? u : 'https://' + u) : '');

/** What the home tile says instead of "passwords" – a different one each visit. */
export const VAULT_QUIPS = [
  'Nothing to see here 👀', 'Shhh… classified 🤫', 'Definitely not passwords 🙈', 'My diary. KEEP OUT 📕',
  'Mind ya business, mate 😏', 'Top secret tea ☕🤐', 'Grandma’s secret scone recipe 🧁', 'Where I hide the good biscuits 🍪',
  'Area 51 of the studio 👽', 'Classified. Like, CIA-level 🕵️‍♀️', 'Not for sticky beaks 🐦', 'Secret squirrel stuff 🐿️',
];

/* ---------- state ---------- */
type Stage = 'setup' | 'confirm' | 'locked' | 'open' | 'oldpin' | 'newpin' | 'newpin2';
let root: HTMLElement, ui: UI;
let key: CryptoKey | null = null, salt: Uint8Array<ArrayBuffer> | null = null, items: Entry[] = [];
let stage: Stage = 'locked', pin = '', firstPin = '', msg = '', working = false, shake = false;
let q = '', cat = 'all';
const shown = new Set<string>();
let edit: Entry | null = null, isNew = false, peek = false;
let gen: GenOpts = { len: 16, up: true, low: true, num: true, sym: true };
let lastAct = Date.now(), visible = false;
const autolockMin = (): number => +(localStorage.getItem(PREF) || 5);

const fails = (): { n: number; until: number } => {
  try { return JSON.parse(localStorage.getItem(FAILS) || '') || { n: 0, until: 0 }; } catch { return { n: 0, until: 0 }; }
};

async function persist(): Promise<void> {
  if (!key || !salt) return;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(items))));
  const s: Stored = { v: 1, iter: ITER, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
  localStorage.setItem(KEY, JSON.stringify(s));
}
async function open(p: string): Promise<boolean> {
  const st = readStored();
  if (!st) return false;
  const s = unb64(st.salt), k = await deriveKey(p, s, st.iter);
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(st.iv) }, k, unb64(st.ct));
    items = JSON.parse(dec.decode(pt));
    key = k; salt = s;
    return true;
  } catch { return false; }
}
async function setPin(p: string): Promise<void> {
  salt = crypto.getRandomValues(new Uint8Array(16));
  key = await deriveKey(p, salt, ITER);
  await persist();
}
function lock(): void {
  key = null; salt = null; items = []; shown.clear(); edit = null; peek = false; pin = ''; msg = ''; q = ''; cat = 'all';
  stage = readStored() ? 'locked' : 'setup';
}

/* ---------- PIN pad ---------- */
const PAD_TEXT: Record<Exclude<Stage, 'open'>, [string, string]> = {
  setup: ['Make a secret code 🤫', 'Pick a 6-digit PIN. Only this code opens your secrets.'],
  confirm: ['Once more, with feeling 😌', 'Type the same 6 digits again.'],
  locked: ['Shh… it’s locked 🤫', 'What’s the secret code, legend?'],
  oldpin: ['Change PIN', 'First, enter your current PIN.'],
  newpin: ['Change PIN', 'Now choose a new 6-digit PIN.'],
  newpin2: ['Change PIN', 'Type the new PIN again to confirm.'],
};
function padHTML(): string {
  const [title, sub] = PAD_TEXT[stage as Exclude<Stage, 'open'>];
  const f = fails(), wait = Math.ceil((f.until - Date.now()) / 1000);
  const blocked = wait > 0 && stage === 'locked';
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'x', '0', 'back'];
  const changing = stage === 'oldpin' || stage === 'newpin' || stage === 'newpin2';
  return `
  <div class="vx-lock">
   <div class="vx-lockcard">
    <div class="vx-badge">${icon(working ? 'key' : 'shield')}</div>
    <h2>${esc(title)}</h2>
    <p class="vx-sub">${esc(sub)}</p>
    <div class="vx-dots${shake ? ' shake' : ''}${working ? ' busy' : ''}" aria-label="${pin.length} of ${PIN_LEN} digits entered">${Array.from({ length: PIN_LEN }, (_, i) => `<i class="${i < pin.length ? 'on' : ''}"></i>`).join('')}</div>
    <p class="vx-msg" aria-live="polite">${working ? 'Unlocking…' : blocked ? `Too many tries, Sherlock 🕵️ – wait ${wait}s` : esc(msg)}</p>
    <div class="vx-pad">${keys.map(k => k === 'x'
      ? (changing ? `<button class="vx-k ghost" data-act="cancelpin">Cancel</button>` : '<span></span>')
      : `<button class="vx-k${k === 'back' ? ' ghost' : ''}" data-k="${k}" ${blocked || working ? 'disabled' : ''} aria-label="${k === 'back' ? 'Delete' : k}">${k === 'back' ? '⌫' : k}</button>`).join('')}</div>
    ${stage === 'locked' ? '<button class="vx-link" data-act="forgot">Forgot PIN?</button>' : ''}
    ${stage === 'locked' || stage === 'setup' ? '<p class="vx-fine">Your secrets are encrypted and saved only on this device 🔐</p>' : ''}
   </div>
  </div>`;
}
async function press(k: string): Promise<void> {
  if (working) return;
  if (stage === 'locked' && fails().until > Date.now()) return;
  if (k === 'back') { pin = pin.slice(0, -1); msg = ''; render(); return; }
  if (pin.length >= PIN_LEN) return;
  pin += k; msg = '';
  render();
  if (pin.length < PIN_LEN) return;
  const p = pin;
  await new Promise(r => setTimeout(r, 120)); // let the last dot fill in
  if (stage === 'setup') { firstPin = p; pin = ''; stage = 'confirm'; render(); return; }
  if (stage === 'newpin') { firstPin = p; pin = ''; stage = 'newpin2'; render(); return; }
  if (stage === 'confirm' || stage === 'newpin2') {
    if (p !== firstPin) { pin = ''; firstPin = ''; msg = 'PINs didn’t match – start again'; stage = stage === 'confirm' ? 'setup' : 'newpin'; bad(); return; }
    working = true; render();
    await setPin(p);
    working = false; pin = ''; firstPin = '';
    ui.toast(stage === 'confirm' ? 'Vault created 🔐' : 'PIN changed 🔐');
    stage = 'open'; touch(); render();
    return;
  }
  // locked / oldpin: check the PIN by trying to decrypt
  working = true; render();
  const ok = await open(p);
  working = false; pin = '';
  if (!ok) {
    const f = fails(); f.n++;
    if (f.n >= 5) f.until = Date.now() + Math.min(30 * 2 ** (f.n - 5), 900) * 1000;
    localStorage.setItem(FAILS, JSON.stringify(f));
    msg = ['Nice try, sticky beak 😏', 'Nope! Wrong code 🙅‍♀️', 'Crikey, that’s not it 🦘', 'Wrong PIN – the secrets stay secret 🤐'][Math.min(f.n - 1, 3)];
    if (f.until > Date.now()) setTimeout(render, f.until - Date.now() + 50);
    bad(); return;
  }
  localStorage.removeItem(FAILS);
  stage = stage === 'oldpin' ? 'newpin' : 'open';
  touch(); render();
}
function bad(): void {
  shake = true; render();
  setTimeout(() => { shake = false; root.querySelector('.vx-dots')?.classList.remove('shake'); }, 450);
}

/* ---------- open vault ---------- */
function counts(): { weak: number; reused: Set<string> } {
  const seen = new Map<string, number>();
  for (const e of items) if (e.pass) seen.set(e.pass, (seen.get(e.pass) || 0) + 1);
  const reused = new Set([...seen].filter(([, n]) => n > 1).map(([p]) => p));
  return { weak: items.filter(e => e.pass && strength(e.pass).s <= 1).length, reused };
}
function openHTML(): string {
  const { weak, reused } = counts();
  const favs = items.filter(e => e.fav).length;
  return `
  <div class="vx-head">
   <div class="vx-hi"><span class="vx-badge sm">${icon('shield')}</span>
    <div><h2>Vault</h2><p>${items.length} saved · encrypted on this device · locks after ${autolockMin()} min idle</p></div></div>
   <div class="vx-hact"><button class="pri" data-act="add">${icon('plus')}Add password</button><button data-act="lock">${icon('lock')}Lock</button></div>
  </div>
  <div class="vx-stats">
   <div><b>${items.length}</b><span>Passwords</span></div>
   <div class="${weak ? 'vbad' : 'good'}"><b>${weak}</b><span>Weak</span></div>
   <div class="${reused.size ? 'vbad' : 'good'}"><b>${items.filter(e => reused.has(e.pass)).length}</b><span>Reused</span></div>
   <div><b>${favs}</b><span>Favourites</span></div>
  </div>
  <div class="vx-bar">
   <label class="vx-search">${icon('search')}<input id="vxQ" type="search" placeholder="Search name, website or username…" value="${esc(q)}" autocomplete="off"></label>
  </div>
  <div class="vx-chips" id="vxChips"></div>
  <div class="vx-grid" id="vxGrid"></div>
  <details class="vx-set">
   <summary>${icon('key')}Vault settings &amp; backup</summary>
   <div class="vx-setin">
    <label class="vx-row2"><span>Auto-lock after</span>
     <select id="vxAuto">${[1, 5, 15, 30].map(m => `<option value="${m}" ${m === autolockMin() ? 'selected' : ''}>${m} min</option>`).join('')}</select></label>
    <div class="vx-btns">
     <button data-act="chpin">${icon('key')}Change PIN</button>
     <button data-act="backup">${icon('doc')}Download backup</button>
     <button data-act="restore">${icon('folder')}Restore backup</button>
     <input type="file" id="vxFile" accept=".json,application/json" hidden>
    </div>
    <p class="note">Your passwords are encrypted with your PIN (AES-256) and saved only in this browser on this device – they never go to the shared studio database.
     Download a backup now and then: if this browser’s data is cleared, the backup file plus your PIN brings everything back.</p>
    <button class="vx-danger" data-act="reset">Delete vault from this device</button>
   </div>
  </details>`;
}
function listHTML(): { chips: string; grid: string } {
  const { reused } = counts();
  const n = (c: string): number => (c === 'all' ? items.length : c === 'fav' ? items.filter(e => e.fav).length : items.filter(e => e.cat === c).length);
  const chip = (id: string, label: string, color = ''): string =>
    `<button class="vx-chip${cat === id ? ' on' : ''}" data-cat="${id}" ${color ? `style="--c:${color}"` : ''}>${color ? '<i></i>' : ''}${esc(label)}<small>${n(id)}</small></button>`;
  const chips = chip('all', 'All') + chip('fav', '★ Favourites') + CATS.filter(([c]) => n(c)).map(([c, col]) => chip(c, c, col)).join('');
  const qq = q.trim().toLowerCase();
  const list = items
    .filter(e => cat === 'all' || (cat === 'fav' ? e.fav : e.cat === cat))
    .filter(e => !qq || [e.title, e.url, e.user, e.notes, e.cat].some(v => (v || '').toLowerCase().includes(qq)))
    .sort((a, b) => Number(b.fav) - Number(a.fav) || a.title.localeCompare(b.title));
  if (!items.length) return { chips: '', grid: `
   <div class="vx-empty"><div class="vx-badge">${icon('key')}</div><h3>No secrets yet… suspicious 🤨</h3><p>Add your first login – it’s encrypted the moment you save it.</p><button class="pri" data-act="add">${icon('plus')}Add password</button></div>` };
  const grid = list.map(e => {
    const st = strength(e.pass), host = hostOf(e.url), href = hrefOf(e.url), show = shown.has(e.id);
    return `
   <article class="vx-card" style="--c:${catColor(e.cat)}" data-id="${esc(e.id)}">
    <div class="vx-top">
     <span class="vx-av">${esc((e.title.trim()[0] || '?').toUpperCase())}</span>
     <div class="vx-tt"><b>${esc(e.title)}</b><small>${esc(host || e.cat)}</small></div>
     <button class="vx-star${e.fav ? ' on' : ''}" data-act="fav" title="${e.fav ? 'Remove from favourites' : 'Add to favourites'}" aria-label="Favourite">★</button>
    </div>
    <div class="vx-line"><span class="vx-lbl">User</span><span class="vx-val">${esc(e.user || '—')}</span>${e.user ? `<button class="vx-ib" data-act="cu" title="Copy username" aria-label="Copy username">${icon('copy')}</button>` : ''}</div>
    <div class="vx-line"><span class="vx-lbl">Pass</span><span class="vx-val mono">${e.pass ? (show ? esc(e.pass) : '•'.repeat(10)) : '—'}</span>
     ${e.pass ? `<button class="vx-ib" data-act="eye" title="${show ? 'Hide' : 'Show'} password" aria-label="${show ? 'Hide' : 'Show'} password">${icon(show ? 'eyeoff' : 'eye')}</button><button class="vx-ib" data-act="cp" title="Copy password" aria-label="Copy password">${icon('copy')}</button>` : ''}</div>
    <div class="vx-foot">
     ${st.s ? `<span class="vx-str s${st.s}">${st.label}</span>` : ''}${reused.has(e.pass) ? '<span class="vx-tag">Reused</span>' : ''}
     <span class="sp"></span>
     ${href ? `<a class="vx-ib" href="${esc(href)}" target="_blank" rel="noopener noreferrer" title="Open ${esc(host)}" aria-label="Open website">${icon('ext')}</a>` : ''}
     <button class="vx-edit" data-act="edit">Edit</button>
    </div>
   </article>`;
  }).join('') || `<p class="note vx-none">No passwords match “${esc(q)}”.</p>`;
  return { chips, grid };
}
function paintList(): void {
  const c = root.querySelector('#vxChips'), g = root.querySelector('#vxGrid');
  if (!c || !g) return;
  const { chips, grid } = listHTML();
  c.innerHTML = chips; g.innerHTML = grid;
}

/* ---------- editor ---------- */
function editorHTML(): string {
  if (!edit) return '';
  const e = edit, st = strength(e.pass);
  return `
  <div class="vx-ov" data-act="closebg">
   <form class="vx-modal" id="vxForm" autocomplete="off">
    <div class="vx-mh"><span class="vx-av" style="--c:${catColor(e.cat)}">${esc((e.title.trim()[0] || '+').toUpperCase())}</span><h3>${isNew ? 'Add password' : 'Edit password'}</h3><button type="button" class="vx-x" data-act="cancel" aria-label="Close">✕</button></div>
    <label>Name<input name="title" required maxlength="80" placeholder="e.g. Instagram" value="${esc(e.title)}"></label>
    <label>Website<input name="url" maxlength="300" placeholder="instagram.com" value="${esc(e.url)}" inputmode="url"></label>
    <label>Username or email<input name="user" maxlength="200" value="${esc(e.user)}" autocomplete="off"></label>
    <label>Password
     <div class="vx-pw"><input name="pass" type="${peek ? 'text' : 'password'}" maxlength="200" value="${esc(e.pass)}" autocomplete="new-password" spellcheck="false">
      <button type="button" class="vx-ib" data-act="peek" title="${peek ? 'Hide' : 'Show'}" aria-label="${peek ? 'Hide' : 'Show'} password">${icon(peek ? 'eyeoff' : 'eye')}</button>
      <button type="button" class="vx-gen" data-act="gen" title="Make a strong password">${icon('dice')}Generate</button></div></label>
    <div class="vx-meter s${st.s}"><i></i><i></i><i></i><i></i><span>${st.label || 'Type or generate a password'}</span></div>
    <div class="vx-genopts">
     <label class="vx-len">Length <input type="range" name="glen" min="8" max="32" value="${gen.len}"><output>${gen.len}</output></label>
     ${(['up', 'low', 'num', 'sym'] as const).map(k => `<label class="vx-tg"><input type="checkbox" name="g_${k}" ${gen[k] ? 'checked' : ''}><span>${{ up: 'A–Z', low: 'a–z', num: '0–9', sym: '#$%' }[k]}</span></label>`).join('')}
    </div>
    <div class="vx-two">
     <label>Category<select name="cat">${CATS.map(([c]) => `<option ${c === e.cat ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
     <label class="vx-fav"><input type="checkbox" name="fav" ${e.fav ? 'checked' : ''}><span>★ Favourite</span></label>
    </div>
    <label>Notes<textarea name="notes" rows="3" maxlength="2000" placeholder="Security questions, PIN hints, who uses it…">${esc(e.notes)}</textarea></label>
    <div class="vx-mact">${isNew ? '' : '<button type="button" class="vx-danger" data-act="del">Delete</button>'}<span class="sp"></span><button type="button" data-act="cancel">Cancel</button><button class="pri" type="submit">Save</button></div>
   </form>
  </div>`;
}
const form = (): HTMLFormElement | null => root.querySelector<HTMLFormElement>('#vxForm');
const fv = (name: string): HTMLInputElement => form()!.elements.namedItem(name) as HTMLInputElement;
function readForm(): void {
  if (!edit || !form()) return;
  edit = { ...edit, title: fv('title').value.trim(), url: fv('url').value.trim(), user: fv('user').value.trim(), pass: fv('pass').value,
    cat: fv('cat').value as Cat, fav: fv('fav').checked, notes: (form()!.elements.namedItem('notes') as HTMLTextAreaElement).value };
  gen = { len: +fv('glen').value, up: fv('g_up').checked, low: fv('g_low').checked, num: fv('g_num').checked, sym: fv('g_sym').checked };
}
function paintMeter(): void {
  const m = root.querySelector('.vx-meter');
  if (!m) return;
  const st = strength(fv('pass').value);
  m.className = 'vx-meter s' + st.s;
  m.querySelector('span')!.textContent = st.label || 'Type or generate a password';
}

/* ---------- render ---------- */
function render(): void {
  if (!root || !visible) return;
  const focusQ = document.activeElement?.id === 'vxQ';
  root.innerHTML = `<a class="crumb" href="#home">${icon('back')}All dashboards</a><div class="vx">${stage === 'open' ? openHTML() : padHTML()}</div>${stage === 'open' ? editorHTML() : ''}`;
  if (stage === 'open') {
    paintList();
    if (focusQ) { const i = root.querySelector<HTMLInputElement>('#vxQ')!; i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
    if (edit) form()?.querySelector<HTMLInputElement>(isNew ? '[name=title]' : '[name=pass]')?.focus();
  }
}
const touch = (): void => { lastAct = Date.now(); };

async function act(a: string, el: HTMLElement): Promise<void> {
  const id = el.closest<HTMLElement>('[data-id]')?.dataset.id;
  const it = items.find(e => e.id === id);
  switch (a) {
    case 'lock': lock(); render(); ui.toast('Locked tighter than a drum 🔒'); return;
    case 'forgot':
      if (confirm('Forgot your PIN?\n\nThe vault can’t be opened without it – not even by us. You can delete the vault and start fresh (all saved passwords will be lost), or restore a backup and use that backup’s PIN.\n\nDelete the vault and start again?')
        && confirm('Are you sure? This permanently deletes every password in the vault on this device.')) {
        localStorage.removeItem(KEY); localStorage.removeItem(FAILS); lock(); render();
      }
      return;
    case 'cancelpin': pin = ''; firstPin = ''; msg = ''; stage = key ? 'open' : readStored() ? 'locked' : 'setup'; render(); return;
    case 'add': edit = { id: 'v' + Date.now().toString(36) + rnd(1e6).toString(36), title: '', user: '', pass: '', url: '', cat: 'Studio', notes: '', fav: false, updated: '' }; isNew = true; peek = false; render(); return;
    case 'edit': if (it) { edit = { ...it }; isNew = false; peek = false; render(); } return;
    case 'cancel': case 'closebg': edit = null; render(); return;
    case 'peek': readForm(); peek = !peek; render(); return;
    case 'gen': {
      readForm();
      edit!.pass = generate(gen); peek = true; render();
      return;
    }
    case 'del':
      if (it && confirm(`Delete “${it.title}” from the vault?`)) { items = items.filter(e => e.id !== it.id); edit = null; await persist(); render(); ui.toast('Deleted'); }
      return;
    case 'fav': if (it) { it.fav = !it.fav; await persist(); render(); } return;
    case 'eye': if (it) { if (shown.has(it.id)) shown.delete(it.id); else shown.add(it.id); paintList(); } return;
    case 'cu': if (it) { ui.copy(it.user); } return;
    case 'cp': if (it) { navigator.clipboard?.writeText(it.pass).then(() => ui.toast('Password copied – paste it where you need it'), () => ui.toast('Copy blocked – tap the eye and copy it')); } return;
    case 'chpin': stage = 'oldpin'; pin = ''; msg = ''; render(); return;
    case 'backup': {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const d = new Date(), name = `avenue-vault-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
      const a2 = document.createElement('a');
      a2.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
      a2.download = name; a2.click();
      setTimeout(() => URL.revokeObjectURL(a2.href), 2000);
      ui.toast('Encrypted backup downloaded');
      return;
    }
    case 'restore': root.querySelector<HTMLInputElement>('#vxFile')?.click(); return;
    case 'reset':
      if (confirm('Delete the whole vault from this device? Every saved password here will be gone.') && confirm('Really delete? Download a backup first if you might need them.')) {
        localStorage.removeItem(KEY); localStorage.removeItem(FAILS); lock(); render(); ui.toast('Vault deleted');
      }
      return;
  }
}

/* ---------- public ---------- */
export function initVault(el: HTMLElement, u: UI): void {
  root = el; ui = u;
  stage = readStored() ? 'locked' : 'setup';
  for (const t of ['pointerdown', 'keydown', 'input']) root.addEventListener(t, touch, { passive: true });
  root.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    const k = t.closest<HTMLElement>('[data-k]');
    if (k) { void press(k.dataset.k!); return; }
    const c = t.closest<HTMLElement>('[data-cat]');
    if (c) { cat = c.dataset.cat!; paintList(); return; }
    const a = t.closest<HTMLElement>('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'closebg' && t !== a) return; // only a click on the dim backdrop itself closes
    void act(a.dataset.act!, a);
  });
  root.addEventListener('input', e => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'vxQ') { q = t.value; paintList(); return; }
    if (!form()?.contains(t)) return;
    if (t.name === 'pass') paintMeter();
    if (t.name === 'glen') { t.nextElementSibling!.textContent = t.value; readForm(); edit!.pass = generate(gen); fv('pass').value = edit!.pass; fv('pass').type = 'text'; peek = true; paintMeter(); }
    if (t.name === 'title') { const av = form()!.querySelector('.vx-av'); if (av) av.textContent = (t.value.trim()[0] || '+').toUpperCase(); }
  });
  root.addEventListener('change', e => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'vxAuto') { localStorage.setItem(PREF, t.value); render(); return; }
    if (t.name === 'cat') { const av = form()!.querySelector<HTMLElement>('.vx-av'); av?.style.setProperty('--c', catColor(t.value)); return; }
    if (t.id === 'vxFile' && t.files?.[0]) {
      void t.files[0].text().then(txt => {
        let o: unknown;
        try { o = JSON.parse(txt); } catch { o = null; }
        if (!validStored(o)) { ui.toast('That file isn’t a Vault backup'); return; }
        if (!confirm('Restore this backup? It replaces the vault on this device. You’ll need the PIN the backup was made with.')) return;
        localStorage.setItem(KEY, JSON.stringify(o)); localStorage.removeItem(FAILS);
        lock(); msg = 'Backup restored – enter its PIN'; render();
      });
    }
  });
  root.addEventListener('submit', async e => {
    e.preventDefault();
    readForm();
    if (!edit || !edit.title) return;
    edit.updated = new Date().toISOString();
    const i = items.findIndex(x => x.id === edit!.id);
    if (i >= 0) items[i] = edit; else items.push(edit);
    edit = null;
    await persist();
    render();
    ui.toast('Secret safely stashed 🤫🔐');
  });
  // keyboard for the PIN pad; Esc closes the editor
  document.addEventListener('keydown', e => {
    if (!visible) return;
    if (e.key === 'Escape' && edit) { edit = null; render(); return; }
    if (stage === 'open') return;
    const t = e.target as HTMLElement;
    if (t.matches('input, textarea, select')) return;
    if (/^\d$/.test(e.key)) { e.preventDefault(); void press(e.key); }
    else if (e.key === 'Backspace') { e.preventDefault(); void press('back'); }
  });
  // auto-lock when idle, and soon after the tab is hidden
  setInterval(() => {
    if (key && Date.now() - lastAct > autolockMin() * 60_000) { lock(); render(); }
  }, 10_000);
  document.addEventListener('visibilitychange', () => { if (document.hidden && key) lastAct = Math.min(lastAct, Date.now() - Math.max(0, autolockMin() * 60_000 - 60_000)); });
}
/** Called when the Vault page is shown. */
export function showVault(): void { visible = true; render(); }
/** Called when leaving the Vault page: it locks straight away. */
export function leaveVault(): void {
  if (!visible) return;
  visible = false;
  if (key) lock();
  if (root) root.innerHTML = '';
}
