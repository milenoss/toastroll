import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { printSheet, toast } from './ui';

// The speech guides' fill-in template as a writer (docs/seo-phase3.md). Before mount it renders the plain template,
// exactly as the prerender did, so search engines and no-JS readers see the same text.
type Part = string | { key: string; label: string; cap: boolean } | { hint: string };
export type Blank = { key: string; label: string; long: boolean };

const isHint = (label: string) => /\.$/.test(label) || /^optional:/i.test(label);
export function parse(template: string[]) {
  const blanks: Blank[] = [], seen = new Set<string>();
  const lines = template.map(line => line.split(/(\[[^\]]+\])/).filter(Boolean).map((t): Part => {
    if (!/^\[[^\]]+\]$/.test(t)) return t;
    const label = t.slice(1, -1).trim();
    if (isHint(label)) return { hint: label };
    const key = label.toLowerCase();
    if (!seen.has(key)) { seen.add(key); blanks.push({ key, label, long: !/name/i.test(label) && label.split(/\s+/).length > 2 }); }
    return { key, label, cap: /^\p{Lu}/u.test(label) };
  }));
  return { blanks, lines };
}

const fillOne = (p: Exclude<Part, string | { hint: string }>, a: Record<string, string>) => {
  const v = (a[p.key] ?? '').trim();
  return !v ? `[${p.label}]` : p.cap ? v[0].toUpperCase() + v.slice(1) : v;
};
// Plain text of the speech: hints left out, empty blanks kept as [label].
export function fill(lines: Part[][], a: Record<string, string>) {
  return lines.map(l => l.map(p => typeof p === 'string' ? p : 'hint' in p ? '' : fillOne(p, a)).join('').replace(/ {2,}/g, ' ').trim()).filter(Boolean).join('\n\n');
}

const Static = ({ template }: { template: string[] }) => (
  <div className="tpl">{template.map((l, i) => <p key={i}>{l.split(/(\[[^\]]+\])/).map((t, j) => t.startsWith('[') ? <span key={j} className="blank">{t}</span> : t)}</p>)}</div>
);

export function SpeechWriter({ slug, template }: { slug: string; template: string[] }) {
  const KEY = `toastroll.speech.${slug}`;
  const { blanks, lines } = useMemo(() => parse(template), [template]);
  const [mounted, setMounted] = useState(false);
  const [a, setA] = useState<Record<string, string>>({});
  const [undo, setUndo] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); if (s && typeof s === 'object') setA(Object.fromEntries(Object.entries(s).filter(([, v]) => typeof v === 'string')) as Record<string, string>); } catch { /* private mode or bad data: start empty */ }
    setMounted(true);
  }, [KEY]);
  useEffect(() => { if (mounted) try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* private mode: nothing to keep */ } }, [a, mounted, KEY]);
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), 5000); return () => clearTimeout(t); }, [undo]);

  if (!mounted) return <Static template={template} />;
  const text = fill(lines, a), words = text.split(/\s+/).filter(Boolean).length, mins = Math.max(1, Math.round(words / 130));
  const copy = async () => { try { await navigator.clipboard.writeText(text); toast('Speech copied.'); } catch { toast('Couldn’t copy here. Select the speech and copy it.'); } };
  const clear = () => { setUndo(a); setA({}); };

  return (
    <div className="sw">
      <div className="sw-fields">{blanks.map(b => {
        const id = `sw-${b.key.replace(/[^a-z0-9]+/g, '-')}`, v = a[b.key] ?? '', on = (e: { target: { value: string } }) => setA(x => ({ ...x, [b.key]: e.target.value }));
        return <div className="field" key={b.key}><label htmlFor={id}>{b.label}</label>
          {b.long ? <textarea id={id} rows={3} maxLength={300} value={v} onChange={on} /> : <input id={id} maxLength={300} value={v} onChange={on} autoComplete="off" />}</div>;
      })}</div>
      <div className="tpl sw-out" aria-live="off">{lines.map((l, i) => <p key={i}>{l.map((p, j) => typeof p === 'string' ? p
        : 'hint' in p ? <span key={j} className="sw-hint">{p.hint}</span>
        : (a[p.key] ?? '').trim() ? <b key={j}>{fillOne(p, a)}</b> : <span key={j} className="blank">[{p.label}]</span>)}</p>)}</div>
      <p className="note">{words} words, about {mins} {mins === 1 ? 'minute' : 'minutes'} out loud. Saved in this browser only; nothing is sent anywhere.</p>
      <div className="btns">
        <button type="button" className="btn" onClick={copy}>Copy speech</button>
        <button type="button" className="btn ghost" onClick={() => printSheet('speech')}>Print</button>
        <button type="button" className="btn ghost" onClick={clear}>Clear</button>
      </div>
      {undo && <div className="toast undo" role="status">Speech cleared. <button type="button" className="link" onClick={() => { setA(undo); setUndo(null); }}>Undo</button></div>}
      {createPortal(<div className="print-speech" aria-hidden="true">{text.split('\n\n').map((p, i) => <p key={i}>{p}</p>)}</div>, document.body)}
    </div>
  );
}
