/* Read the first sheet of an .xlsx file, or a .csv file, into rows of text.
   No library: an .xlsx is a zip of XML files, which the browser can unzip and parse. */

const u16 = (b: Uint8Array, o: number): number => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number): number => (u16(b, o) | (u16(b, o + 2) << 16)) >>> 0;

/** Every file in a zip, by name, unzipped on demand. */
function unzip(buf: ArrayBuffer): Map<string, () => Promise<string>> {
  const b = new Uint8Array(buf);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
    if (u32(b, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not a zip');
  const files = new Map<string, () => Promise<string>>();
  let p = u32(b, eocd + 16);
  const n = u16(b, eocd + 10);
  const dec = new TextDecoder();
  for (let i = 0; i < n && u32(b, p) === 0x02014b50; i++) {
    const method = u16(b, p + 10), size = u32(b, p + 20);
    const nameLen = u16(b, p + 28), extraLen = u16(b, p + 30), commentLen = u16(b, p + 32);
    const local = u32(b, p + 42);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nameLen));
    files.set(name, async () => {
      const start = local + 30 + u16(b, local + 26) + u16(b, local + 28);
      const data = b.slice(start, start + size);
      if (method === 0) return dec.decode(data);
      if (method !== 8) throw new Error('unsupported zip method');
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(stream).text();
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const xml = (s: string): Document => new DOMParser().parseFromString(s, 'application/xml');
const tags = (el: Document | Element, name: string): Element[] => [...el.getElementsByTagNameNS('*', name)];
const textOf = (el: Element): string => tags(el, 't').map(t => t.textContent || '').join('');
const colIndex = (ref: string): number => {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

async function readXlsx(buf: ArrayBuffer): Promise<string[][]> {
  const files = unzip(buf);
  const get = async (name: string): Promise<string | null> => (files.has(name) ? files.get(name)!() : null);
  // Find the first sheet in the workbook's own order.
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const wb = await get('xl/workbook.xml'), rels = await get('xl/_rels/workbook.xml.rels');
  if (wb && rels) {
    const first = tags(xml(wb), 'sheet')[0];
    const rid = first?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || first?.getAttribute('r:id');
    const rel = tags(xml(rels), 'Relationship').find(r => r.getAttribute('Id') === rid);
    const target = rel?.getAttribute('Target');
    if (target) sheetPath = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
  }
  const sheet = await get(sheetPath);
  if (!sheet) throw new Error('no sheet');
  const ssXml = await get('xl/sharedStrings.xml');
  const shared = ssXml ? tags(xml(ssXml), 'si').map(textOf) : [];
  const rows: string[][] = [];
  for (const row of tags(xml(sheet), 'row')) {
    const out: string[] = [];
    tags(row, 'c').forEach((c, i) => {
      const ref = c.getAttribute('r');
      const col = ref ? colIndex(ref) : i;
      const type = c.getAttribute('t');
      const v = tags(c, 'v')[0]?.textContent ?? '';
      out[col] = type === 's' ? shared[Number(v)] ?? '' : type === 'inlineStr' ? textOf(c) : v;
    });
    rows.push(Array.from(out, x => (x ?? '').trim()));
  }
  return rows;
}

function readCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  text = text.replace(/^\uFEFF/, '');
  const sep = (text.split('\n')[0].match(/;/g)?.length || 0) > (text.split('\n')[0].match(/,/g)?.length || 0) ? ';' : ',';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim()); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows;
}

export async function readSheet(file: File): Promise<string[][]> {
  const rows = /\.csv$|\.txt$/i.test(file.name) ? readCsv(await file.text()) : await readXlsx(await file.arrayBuffer());
  return rows.filter(r => r.some(c => c));
}

/** A due date from a cell: an Excel date number, 2026-12-25, or Australian 25/12/2026. Returns 'YYYY-MM-DD' or ''. */
export function toDate(v: string): string {
  v = (v || '').trim();
  if (!v) return '';
  const p2 = (n: number) => String(n).padStart(2, '0');
  if (/^\d+(\.\d+)?$/.test(v)) {
    const n = Number(v);
    if (n < 20000 || n > 80000) return '';
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 864e5);
    return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate());
  }
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + p2(+m[2]) + '-' + p2(+m[3]);
  m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    if (+m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) return y + '-' + p2(+m[2]) + '-' + p2(+m[1]);
  }
  const d = new Date(v);
  return isNaN(d.getTime()) ? '' : d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
}
