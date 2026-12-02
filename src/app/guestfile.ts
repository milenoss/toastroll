import { unzipSync, strFromU8 } from 'fflate';

// Turns a guest-list file into paste-box text (one name per line), read in the browser only.
// ponytail: regex over the Office XML, not a full parser; covers what Word/Excel/Sheets/Numbers export.

const unxml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(x?)([\da-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10))).replace(/&amp;/g, '&');
const texts = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<${tag}(?: [^>]*)?>([^<]*)</${tag}>`, 'g'))].map(m => unxml(m[1])).join('');
const all = (xml: string, re: RegExp) => xml.match(re) ?? [];

export function docxRows(xml: string): string[][] {
  xml = xml.replace(/<w:(br|cr)\b[^>]*\/>/g, '<w:t>\n</w:t>').replace(/<w:tab\/>/g, '<w:t>, </w:t>'); // soft breaks split names, tabs split name/note
  return all(xml, /<w:tbl>[\s\S]*?<\/w:tbl>|<w:p[ >][\s\S]*?<\/w:p>|<w:p\/>/g).flatMap(b => b.startsWith('<w:tbl')
    ? all(b, /<w:tr[ >][\s\S]*?<\/w:tr>/g).map(tr => all(tr, /<w:tc[ >][\s\S]*?<\/w:tc>/g).map(tc => texts(tc, 'w:t')))
    : texts(b, 'w:t').split('\n').map(l => l.split(/,(.*)/s, 2))); // a typed line "Name, note" keeps its note
}

export function xlsxRows(sheet: string, shared = ''): string[][] {
  const strs = all(shared, /<si>[\s\S]*?<\/si>/g).map(si => texts(si, 't'));
  return all(sheet, /<row[^>]*\/>|<row[ >][\s\S]*?<\/row>/g).map(row => {
    const out: string[] = [];
    for (const [, attrs, body = ''] of row.matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attrs.match(/r="([A-Z]+)/)?.[1];
      const col = !ref ? out.length : [...ref].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      const t = attrs.match(/t="(\w+)"/)?.[1], v = body.match(/<v>([^<]*)<\/v>/)?.[1] ?? '';
      out[col] = t === 's' ? strs[+v] ?? '' : t === 'inlineStr' ? texts(body, 't') : unxml(v);
    }
    return Array.from(out, c => c ?? '');
  });
}

export function csvRows(text: string): string[][] {
  text = text.replace(/\r\n?/g, '\n');
  const first = text.split('\n')[0];
  const sep = first.includes('\t') ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ',');
  const rows: string[][] = [[]];
  let cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { rows.at(-1)!.push(cell); cell = ''; }
    else if (ch === '\n') { rows.at(-1)!.push(cell); cell = ''; rows.push([]); }
    else if (ch !== '\r') cell += ch;
  }
  rows.at(-1)!.push(cell);
  return rows;
}

// Header row decides the name column ("First name" + "Last name", "Name"/"Guest"); no header: column A. Other columns are ignored.
export function rowsToLines(rows: string[][]): string {
  rows = rows.map(r => r.map(c => c.replace(/\s+/g, ' ').trim())).filter(r => r.some(Boolean));
  // titles above a table ("Smith Wedding Guest List") are one-cell rows before the real columns
  const FIRST = /^(first|given)( ?name)?$/, LAST = /^(last|sur|family)( ?name)?$/, NAME = /^(full |guest )?names?$/, GUEST = /^guests?$/;
  const NOTE = /^(notes?|comments?|diet.*|allerg.*|meal.*|access.*|requirements?)$/;
  const isHead = (r: string[]) => r.length > 1 && r.some(c => [FIRST, LAST, NAME, GUEST, NOTE].some(re => re.test(c.toLowerCase())));
  const k = rows.findIndex(isHead);
  if (k > 0 && rows.slice(0, k).every(r => r.filter(Boolean).length <= 1)) rows = rows.slice(k);
  else if (k < 0 && /guest list|wedding|^guests?$|^names?$/i.test(rows[0]?.[0] ?? '')) rows.shift();
  const head = (rows[0] ?? []).map(c => c.toLowerCase());
  const find = (...res: RegExp[]) => res.reduce((i, re) => i >= 0 ? i : head.findIndex(h => re.test(h)), -1);
  const fi = find(FIRST), la = find(LAST), ni = find(NAME, GUEST);
  const hasHead = fi >= 0 || ni >= 0 || find(NOTE) >= 0, cols = hasHead && head.length > 1;
  const body = hasHead ? rows.slice(1) : rows;
  // names only: dietary/notes columns stay out (they'd print on the seating plan); couples add notes by hand
  return body.map(r => (cols && fi >= 0 && la >= 0 ? `${r[fi] ?? ''} ${r[la] ?? ''}` : r[cols && ni >= 0 ? ni : 0] ?? '').replace(/\s*,\s*/g, ' ').trim())
    .filter(Boolean).join('\n');
}

export async function readGuestFile(file: File): Promise<string> {
  const ext = file.name.toLowerCase().split('.').pop();
  if (file.size > 5e6) throw new Error('That file is over 5 MB. Save just the guest list and try again.');
  if (ext === 'doc' || ext === 'xls') throw new Error('Old .doc/.xls files can’t be read. Save it as .docx, .xlsx or CSV and try again.');
  if (ext === 'csv' || ext === 'tsv') return rowsToLines(csvRows(await file.text()));
  if (ext === 'txt') {
    const buf = new Uint8Array(await file.arrayBuffer());
    const text = new TextDecoder(buf[0] === 0xff && buf[1] === 0xfe ? 'utf-16le' : 'utf-8').decode(buf); // Excel "Unicode Text" is UTF-16
    return text.includes('\t') ? rowsToLines(csvRows(text)) : text;
  }
  if (ext !== 'docx' && ext !== 'xlsx') throw new Error('Use a Word (.docx), Excel (.xlsx), CSV or text file.');
  let zip: Record<string, Uint8Array>;
  const want = (n: string) => n === 'word/document.xml' || /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/.test(n);
  // the filter skips images and caps zip bombs
  try { zip = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: f => want(f.name) && f.originalSize < 50e6 }); } catch { throw new Error('That file couldn’t be opened. Is it password-protected?'); }
  const get = (p: string) => zip[p] ? strFromU8(zip[p]) : '';
  // ponytail: lowest-numbered sheet file, not workbook order; read workbook.xml rels if reordered sheets show up
  const sheet = Object.keys(zip).filter(k => k.includes('worksheets/')).sort((a, b) => parseInt(a.slice(19)) - parseInt(b.slice(19)))[0] ?? '';
  return rowsToLines(ext === 'docx' ? docxRows(get('word/document.xml')) : xlsxRows(get(sheet), get('xl/sharedStrings.xml')));
}
