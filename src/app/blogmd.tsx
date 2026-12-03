// Blog posts as Markdown. content/blog/<slug>.md = one JSON line block, a line "---", then the body.
// The body is a strict subset: ## and ### headings, paragraphs, - and 1. lists, **bold**, [text](/path) and [text](https://...).
// Anything else throws, so a bad post fails the build instead of rendering oddly.
import type { ReactNode } from 'react';
import { Link } from './ui';

export type PostHead = { title: string; description: string; h1: string; date: string; summary: string; topic: string; faq: [string, string][] };
type Inline = string | { b: string } | { a: string; text: string };
export type Block = { h: 2 | 3; text: Inline[] } | { p: Inline[] } | { list: 'ul' | 'ol'; items: Inline[][] };

const HEAD_KEYS = ['title', 'description', 'h1', 'date', 'summary', 'topic', 'faq'];

function inline(s: string, where: string): Inline[] {
  const out: Inline[] = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (const m of s.matchAll(re)) {
    if (m.index! > last) out.push(s.slice(last, m.index));
    if (m[1] !== undefined) out.push({ b: m[1] });
    else {
      if (!/^\/[a-z0-9/-]*$/.test(m[3]) && !/^https:\/\/[^\s]+$/.test(m[3])) throw new Error(`${where}: link must be /path or https://, got ${m[3]}`);
      out.push({ a: m[3], text: m[2] });
    }
    last = m.index! + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  for (const t of out) if (typeof t === 'string' && /[*_`<>[\]|]|!\[|^#/.test(t)) throw new Error(`${where}: unsupported Markdown in "${t.trim().slice(0, 60)}"`);
  return out;
}

export function parsePost(raw: string, file: string): { head: PostHead; blocks: Block[] } {
  const cut = raw.indexOf('\n---\n');
  if (cut < 0) throw new Error(`${file}: no "---" line after the JSON head`);
  let head: PostHead;
  try { head = JSON.parse(raw.slice(0, cut)); } catch (e) { throw new Error(`${file}: JSON head: ${(e as Error).message}`); }
  for (const k of HEAD_KEYS) if (!(k in head)) throw new Error(`${file}: head is missing "${k}"`);
  for (const k of Object.keys(head)) if (!HEAD_KEYS.includes(k)) throw new Error(`${file}: unknown head field "${k}"`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(head.date)) throw new Error(`${file}: date must be YYYY-MM-DD`);
  if (!Array.isArray(head.faq) || head.faq.some(f => !Array.isArray(f) || f.length !== 2 || f.some(x => typeof x !== 'string'))) throw new Error(`${file}: faq must be [question, answer] pairs`);

  const blocks: Block[] = [];
  const lines = raw.slice(cut + 5).split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd(), where = `${file}:${i + 1}`;
    if (!line.trim()) continue;
    const h = line.match(/^(#{2,3}) (.+)$/);
    if (h) { blocks.push({ h: h[1].length as 2 | 3, text: inline(h[2], where) }); continue; }
    const li = /^(- |\d+\. )/;
    if (li.test(line)) {
      const list = line.startsWith('- ') ? 'ul' : 'ol', items: Inline[][] = [];
      for (; i < lines.length && li.test(lines[i]); i++) {
        if (lines[i].startsWith('- ') !== (list === 'ul')) throw new Error(`${file}:${i + 1}: mixed - and 1. in one list`);
        items.push(inline(lines[i].replace(li, '').trim(), `${file}:${i + 1}`));
      }
      i--;
      blocks.push({ list, items });
      continue;
    }
    if (/^\s/.test(line)) throw new Error(`${where}: indented lines aren't supported`);
    const para: string[] = [];
    for (; i < lines.length && lines[i].trim() && !/^(#{1,6} |- |\d+\. )/.test(lines[i]); i++) para.push(lines[i].trim());
    if (!para.length) throw new Error(`${where}: unsupported Markdown in "${line.slice(0, 60)}"`);
    i--;
    blocks.push({ p: inline(para.join(' '), where) });
  }
  return { head, blocks };
}

const txt = (xs: Inline[]) => xs.map(x => typeof x === 'string' ? x : 'b' in x ? x.b : x.text).join('');
export const blockText = (b: Block) => 'h' in b ? txt(b.text) : 'p' in b ? txt(b.p) : b.items.map(txt).join('\n');
export const links = (blocks: Block[]) => blocks.flatMap(b => ('h' in b ? [b.text] : 'p' in b ? [b.p] : b.items)).flat().flatMap(x => typeof x === 'object' && 'a' in x ? [x.a] : []);

const ins = (xs: Inline[]) => xs.map((x, i) => typeof x === 'string' ? x
  : 'b' in x ? <b key={i}>{x.b}</b>
  : x.a.startsWith('/') ? <Link key={i} to={x.a}>{x.text}</Link>
  : <a key={i} href={x.a} rel="nofollow noopener">{x.text}</a>);
export const renderBlocks = (blocks: Block[]): ReactNode => blocks.map((b, i) =>
  'h' in b ? (b.h === 2 ? <h2 key={i}>{ins(b.text)}</h2> : <h3 key={i}>{ins(b.text)}</h3>)
  : 'p' in b ? <p key={i}>{ins(b.p)}</p>
  : b.list === 'ul' ? <ul key={i}>{b.items.map((it, j) => <li key={j}>{ins(it)}</li>)}</ul>
  : <ol key={i}>{b.items.map((it, j) => <li key={j}>{ins(it)}</li>)}</ol>);
