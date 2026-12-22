import { useEffect, useMemo, useState } from 'react';
import { ideas, part, shuffle, type Group, type Idea } from './hashtags';
import { createPortal } from 'react-dom';
import { loadSaved, printSheet } from './ui';

// The free wedding hashtag generator. Pure and deterministic until "Shuffle", so the prerender shows real ideas
// for the example names and the client (createRoot, no hydration) starts from the same list.
type F = { a: string; b: string; surname: string; year: string };
const NOW = new Date().getFullYear(), NEXT = String(NOW + 1);
const START: F = { a: 'Ana', b: 'Sam', surname: 'Garcia', year: NEXT };
const KEY = 'toastroll.hashtags';
const SHOWN = 12;
const GROUPS: [Group | 'all', string][] = [['all', 'All'], ['simple', 'Names'], ['surname', 'Surname'], ['punny', 'Punny'], ['short', 'Short']];

// Round-robin across groups, so the first 12 aren't all "AnaAndSam…".
const mix = (list: Idea[]) => {
  const by = (['simple', 'surname', 'punny', 'short'] as Group[]).map(g => list.filter(i => i.group === g));
  const out: Idea[] = [];
  for (let i = 0; out.length < list.length; i++) for (const g of by) if (g[i]) out.push(g[i]);
  return out;
};

export function HashtagTool() {
  // A year already past is a stale default (the whole state is saved on first visit), so it moves on to next year.
  const [f, setF] = useState<F>(() => { const v = loadSaved(KEY, START); return v.year && +v.year < NOW ? { ...v, year: NEXT } : v; });
  const [group, setGroup] = useState<Group | 'all'>('all');
  const [seed, setSeed] = useState(0), [all, setAll] = useState(false), [copied, setCopied] = useState(''), [ok, setOk] = useState(true);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* private mode: nothing to keep */ } }, [f]);
  const set = (p: Partial<F>) => { setF(x => ({ ...x, ...p })); setCopied(''); };

  const list = useMemo(() => {
    const base = ideas(f).filter(i => group === 'all' || i.group === group);
    return seed ? shuffle(base, seed) : mix(base);
  }, [f, group, seed]);
  const shown = all ? list : list.slice(0, SHOWN);
  const missing = !f.a.trim() || !f.b.trim();
  const latin = missing || (!!part(f.a) && !!part(f.b)); // hashtags here are A–Z and 0–9 only

  const copy = async (tag: string, el?: HTMLElement) => {
    setCopied(''); // so the status line is announced again on a repeat click
    let done = true;
    try { await navigator.clipboard.writeText(tag); }
    catch { // No clipboard (old browser, or an insecure frame): select the text, try the old copy command, else a long-press or Ctrl+C copies it.
      if (el) { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s?.removeAllRanges(); s?.addRange(r); }
      try { done = document.execCommand('copy'); } catch { done = false; }
    }
    setOk(done); setCopied(tag);
  };

  return (
    <div className="ht">
      <div className="ht-form">
        <div className="field"><label htmlFor="ht-a">First name</label><input id="ht-a" autoComplete="off" maxLength={24} value={f.a} onChange={e => set({ a: e.target.value })} /></div>
        <div className="field"><label htmlFor="ht-b">Partner’s first name</label><input id="ht-b" autoComplete="off" maxLength={24} value={f.b} onChange={e => set({ b: e.target.value })} /></div>
        <div className="field"><label htmlFor="ht-s">Shared surname <span className="ht-opt">optional</span></label><input id="ht-s" autoComplete="off" maxLength={30} value={f.surname} onChange={e => set({ surname: e.target.value })} /></div>
        <div className="field"><label htmlFor="ht-y">Year <span className="ht-opt">optional</span></label><input id="ht-y" inputMode="numeric" maxLength={4} value={f.year} placeholder={NEXT} onChange={e => set({ year: e.target.value.replace(/\D/g, '') })} /></div>
      </div>

      <div className="ht-bar">
        <div className="seg" role="radiogroup" aria-label="Kind of hashtag">{GROUPS.map(([g, t]) => <button key={g} type="button" role="radio" aria-checked={group === g} onClick={() => { setGroup(g); setAll(false); }}>{t}</button>)}</div>
        <span className="note" aria-live="polite">{missing || !latin ? '' : `${shown.length} of ${list.length} ideas`}</span>
      </div>

      {missing ? <p className="ht-empty">Enter both first names to see ideas.</p>
        : !latin ? <p className="ht-empty">Hashtags work best with Latin letters (A–Z). Try typing the names that way.</p>
        : list.length === 0 ? <p className="ht-empty">{group === 'surname' || group === 'punny' ? 'Add a surname for these ideas.' : 'No ideas of this kind yet. Try another tab.'}</p>
        : <ul className="ht-list">{shown.map(i => (
          <li key={i.tag}><button type="button" className={copied === i.tag ? 'ht-tag on' : 'ht-tag'} onClick={e => copy(i.tag, e.currentTarget.firstElementChild as HTMLElement)}>
            <span>{i.tag}</span><small>{copied === i.tag ? (ok ? 'Copied' : 'Selected') : 'Copy'}</small></button></li>))}</ul>}

      {!missing && list.length > 0 && <div className="btns">
        <button type="button" className="btn ghost" onClick={() => { setSeed(s => s + 1); setCopied(''); }}>Shuffle</button>
        {list.length > SHOWN && <button type="button" className="btn ghost" onClick={() => setAll(x => !x)}>{all ? `Show ${SHOWN}` : `Show all ${list.length}`}</button>}
      </div>}

      <p className="ht-done" role="status">{copied && <>{ok ? <>Copied <b>{copied}</b>.</> : <>Selected <b>{copied}</b>. Press Ctrl+C (⌘C on Mac) or long-press to copy.</>} Before you print it, <a href={`https://www.instagram.com/explore/tags/${copied.slice(1)}/`} rel="nofollow noopener" target="_blank">see it on Instagram</a> (it may ask you to sign in) to check nobody else uses it. <button type="button" className="link" onClick={() => printSheet('sign')}>Print a sign</button></>}</p>
      {copied && createPortal(<div className="print-sign" aria-hidden="true"><span className="s1">Share your photos</span><span className="s2" style={{ fontSize: `${Math.min(54, Math.round(700 / copied.length))}pt` }}>{copied}</span>
        {f.a.trim() && f.b.trim() && <span className="s3">{f.a.trim()} &amp; {f.b.trim()}</span>}</div>, document.body)}
      <p className="note">Made in your browser. Nothing you type is sent anywhere.</p>
    </div>
  );
}
