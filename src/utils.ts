/* DOM and date helpers. Dates are 'YYYY-MM-DD' strings, times are 'HH:MM'. */

export type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

export function $<T extends Element = HTMLElement>(sel: string): T {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error('Missing element: ' + sel);
  return el;
}
export const $$ = <T extends Element = HTMLElement>(sel: string): T[] => [...document.querySelectorAll<T>(sel)];
/** A form control by selector. */
export const fld = (sel: string): Field => $<Field>(sel);
/** The nearest element matching sel from an event's target. */
export const closest = (e: Event, sel: string): HTMLElement | null =>
  e.target instanceof Element ? e.target.closest<HTMLElement>(sel) : null;

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v: unknown): string => String(v ?? '').replace(/[&<>"']/g, c => ESC[c]);

export const pad = (n: number): string => String(n).padStart(2, '0');
export const ymd = (d: Date): string => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const parse = (s: string): Date => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addD = (s: string, n: number): string => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
export const diffD = (a: string, b: string): number => Math.round((parse(a).getTime() - parse(b).getTime()) / 864e5);
export const nice = (s?: string): string =>
  s ? parse(s).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '';
export const short = (s?: string): string => (s ? parse(s).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) : '');

export const toMin = (t?: string): number => {
  if (!t) return 0;
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
};
export const fromMin = (m: number): string => {
  m = Math.max(0, Math.min(1439, Math.round(m)));
  return pad(Math.floor(m / 60)) + ':' + pad(m % 60);
};
export const fmtT = (t?: string): string => {
  if (!t) return '';
  let [h, m] = t.split(':').map(Number);
  const ap = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return h + (m ? ':' + pad(m) : '') + ap;
};
export const uid = (p: string): string => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
