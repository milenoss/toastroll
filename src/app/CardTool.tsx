import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { printSheet, defaultPaper, PaperSeg, loadSaved, type Paper } from './ui';

// Printable table numbers and place cards.
// One card markup for the screen preview and the printout: sizes are in container units (cqw), so the same card
// scales into the preview box and prints at its real size in mm.
export type Style = 'classic' | 'modern' | 'botanical';
type F = { tables: string; word: string; small: string; names: string; style: Style };
const START: F = { tables: '1\n2\n3\n4\n5\n6\n7\n8\n9\n10', word: 'Table', small: '', names: '', style: 'classic' };
const KEY = 'toastroll.cards';
export const TABLES_PER_PAGE = 2, PLACES_PER_PAGE = 6, BLANK_PLACES = 6;

export const lines = (s: string, max = 200) => s.split('\n').map(x => x.trim()).filter(Boolean).slice(0, max);
export const pages = <X,>(list: X[], per: number): X[][] => Array.from({ length: Math.ceil(list.length / per) }, (_, i) => list.slice(i * per, i * per + per));
// Big numbers, smaller words: "7" fills the card, "Lavender Fields" still fits on one or two lines.
// The preview shows what's most likely not to fit: the longest table name (or the first, when they're all numbers) and the two longest guests.
const longest = (list: string[]) => list.reduce((a, x) => (x.length > a.length ? x : a), '');
export function previewOf(tables: string[], names: string[]) {
  const table = tables.every(t => t.length <= 3) ? tables[0] ?? '1' : longest(tables);
  const first = longest(names), rest = names.slice(); rest.splice(names.indexOf(first), 1);
  return { table, guests: [first, longest(rest)] };
}
export const fit = (t: string, big: number, word: number) => (t.length <= 3 ? big : Math.max(word * 0.62, word * Math.min(1, 9 / t.length)));

const Vine = ({ flip }: { flip?: boolean }) => (
  <svg className={flip ? 'tn-vine flip' : 'tn-vine'} viewBox="0 0 120 60" aria-hidden="true">
    <path d="M4 56 C30 50 44 34 62 30 S100 18 116 4" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
    {[[22, 50, -30], [38, 40, -45], [54, 32, -20], [72, 27, -50], [88, 20, -25], [104, 11, -55]].map(([x, y, r], i) => (
      <ellipse key={i} cx={x} cy={y + (i % 2 ? 5 : -5)} rx="6.5" ry="2.6" transform={`rotate(${r + (i % 2 ? 60 : 0)} ${x} ${y + (i % 2 ? 5 : -5)})`} fill="none" stroke="currentColor" strokeWidth="1" />
    ))}
  </svg>
);

export function TableCard({ text, word, small, style }: { text: string; word: string; small: string; style: Style }) {
  return (
    <div className={`tn-card tn-${style}`}>
      {style === 'botanical' && <><Vine /><Vine flip /></>}
      <div className="tn-in">
        {word.trim() && text.length <= 3 && <span className="tn-word">{word.trim()}</span>}
        <span className="tn-num" style={{ fontSize: `${fit(text, style === 'modern' ? 36 : style === 'botanical' ? 33 : 40, 15)}cqw` }}>{text}</span>
        {small.trim() && <span className="tn-small">{small.trim()}</span>}
      </div>
    </div>
  );
}

// A tent card: the back half is the same name upside down, so it reads from both sides of the table.
export function PlaceCard({ name, style }: { name: string; style: Style }) {
  const face = (back?: boolean) => (
    <div className={back ? 'pc-face back' : 'pc-face'}>
      {style === 'botanical' && <Vine />}
      {name ? <span className="pc-name" style={{ fontSize: `${style === 'modern' ? Math.min(7, 120 / name.length) : fit(name, 13, 13)}cqw` }}>{name}</span> : <span className="pc-line" />}
    </div>
  );
  return <div className={`pc-card tn-${style}`}>{face(true)}{face()}</div>;
}

export function CardTool() {
  const [f, setF] = useState<F>(() => loadSaved(KEY, START));
  const [paper, setPaper] = useState<Paper>(defaultPaper);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* private mode: nothing to keep */ } }, [f]);
  const set = (p: Partial<F>) => setF(x => ({ ...x, ...p }));
  const tables = lines(f.tables), names = lines(f.names, 300);
  const pv = previewOf(tables, names);
  const places = names.length ? names : Array<string>(BLANK_PLACES).fill('');

  return (
    <div className="tn">
      <div className="tn-preview" role="region" aria-label="Preview">
        <TableCard text={pv.table} word={f.word} small={f.small} style={f.style} />
        <div className="tn-pcs"><PlaceCard name={pv.guests[0]} style={f.style} /><PlaceCard name={pv.guests[1]} style={f.style} /></div>
        <p className="note">Preview shows your longest names, so you can check they fit. Table numbers print 2 to a page at 7×5 in (178×127 mm); place cards 6 to a page, folded.</p>
      </div>
      <div className="tn-controls">
        <div className="qt-row"><span className="qt-l" id="tn-style">Style</span>
          <div className="seg" role="radiogroup" aria-labelledby="tn-style">{([['classic', 'Classic'], ['modern', 'Modern'], ['botanical', 'Botanical']] as [Style, string][]).map(([v, t]) =>
            <button key={v} type="button" role="radio" aria-checked={f.style === v} onClick={() => set({ style: v })}>{t}</button>)}</div></div>
        <div className="field"><label htmlFor="tn-tables">Table numbers or names, one per line</label>
          <textarea id="tn-tables" rows={5} value={f.tables} onChange={e => set({ tables: e.target.value })} /></div>
        <div className="tn-two">
          <div className="field"><label htmlFor="tn-word">Word above numbers</label><input id="tn-word" maxLength={20} value={f.word} placeholder="Table" onChange={e => set({ word: e.target.value })} /></div>
          <div className="field"><label htmlFor="tn-small">Small print <span className="ht-opt">optional</span></label><input id="tn-small" maxLength={40} value={f.small} placeholder="Ana & Sam · 12.06.2027" onChange={e => set({ small: e.target.value })} /></div>
        </div>
        <div className="field"><label htmlFor="tn-names">Guest names for place cards, one per line <span className="ht-opt">optional</span></label>
          <textarea id="tn-names" rows={4} value={f.names} placeholder={'Ana Garcia\nSam Garcia'} onChange={e => set({ names: e.target.value })} />
          <span className="note">Leave it empty to print blank place cards to write on.</span></div>
        <div className="qt-row">
          <PaperSeg paper={paper} setPaper={setPaper} />
        </div>
        <div className="btns">
          <button type="button" className="btn" disabled={!tables.length} onClick={() => printSheet('tables', paper)}>Print {tables.length} table {tables.length === 1 ? 'number' : 'numbers'}</button>
          <button type="button" className="btn ghost" onClick={() => printSheet('places', paper)}>{names.length ? `Print ${names.length} place ${names.length === 1 ? 'card' : 'cards'}` : `Print ${BLANK_PLACES} blank place cards`}</button>
        </div>
        <p className="note">Made in your browser. Nothing is uploaded. Print at 100% (actual size), not “fit to page”.</p>
      </div>
      {createPortal(<div className="print-tables" aria-hidden="true">{pages(tables, TABLES_PER_PAGE).map((pg, i) =>
        <div key={i} className="print-page">{pg.map((t, j) => <TableCard key={j} text={t} word={f.word} small={f.small} style={f.style} />)}</div>)}</div>, document.body)}
      {createPortal(<div className="print-places" aria-hidden="true">{pages(places, PLACES_PER_PAGE).map((pg, i) =>
        <div key={i} className="print-page">{pg.map((n, j) => <PlaceCard key={j} name={n} style={f.style} />)}</div>)}</div>, document.body)}
    </div>
  );
}
