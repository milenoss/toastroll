// Home's top: the couple's names, the two of them dancing in 3D in front, and "Make them you" (docs/dashboard.md)
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { api, type EventSummary } from './api';
import { quiet, toast } from './ui';
import { Sheet } from './DayPlan';
import { DEFAULT, HAIR, OUTFIT, SKIN, STYLE, twoNames, wide, type Cast, type Look } from '../shared/cast';
import type { Couple } from '../home/load3d';

/* ---------- the characters: what this page picked wins over the server's copy until the page is reloaded ---------- */
export function useCast(ev: EventSummary | null) {
  const [mine, setMine] = useState<Cast | null>(null);
  const r = useRef({ now: null as Cast | null, saved: '', busy: false }).current;
  const save = async () => {
    if (!r.now || r.busy) return;
    r.busy = true; quiet.n++;
    try {
      // one save at a time, then the latest look
      for (let s = JSON.stringify(r.now); s !== r.saved; s = JSON.stringify(r.now)) {
        await api('/event', { method: 'PATCH', body: { cast: JSON.parse(s) }, admin: true, keepalive: true });
        r.saved = s;
      }
    } catch (e) { toast(`Your characters aren't saved yet. ${(e as Error).message}`); }
    finally { r.busy = false; quiet.n--; }
  };
  const cast = mine ?? ev?.cast ?? DEFAULT;
  const pick = (c: Cast) => { r.saved ||= JSON.stringify(cast); r.now = c; setMine(c); };
  return { cast, pick, save };
}

/* ---------- one canvas for the page's lifetime: building the couple takes a second, so Home only moves it back in ---------- */
let canvas: HTMLCanvasElement, couple: Promise<Couple> | undefined, worn = DEFAULT.map(l => JSON.stringify(l));
const load = () => couple ??= import('../home/load3d.js').then(m => m.build3('founders', canvas = document.createElement('canvas'), { still: () => matchMedia('(prefers-reduced-motion: reduce)').matches }, () => {
  // the browser took the graphics memory back: the picture stays until the next page load
  couple = Promise.reject(new Error('lost')); couple.catch(() => {}); dispatchEvent(new Event('couple-lost'));
})).then(c => { c.enter(performance.now()); return c; });

export function Hero({ ev, when, left, cast, pick, save, children }: { ev: EventSummary; when: string; left: string; children?: ReactNode } & ReturnType<typeof useCast>) {
  const box = useRef<HTMLDivElement>(null), [three, setThree] = useState<Couple | null>(null), [picking, setPicking] = useState(false);

  useEffect(() => {
    let gone = false;
    load().then(c => !gone && setThree(c), () => {}); // no 3D: the picture stays
    const lost = () => { setThree(null); setPicking(false); };
    addEventListener('couple-lost', lost);
    return () => { gone = true; removeEventListener('couple-lost', lost); };
  }, []);

  useEffect(() => {
    if (!three) return;
    const el = box.current!; let frame = 0, seen = true, x = 0, y = 0;
    el.appendChild(canvas);
    const size = () => { if (el.clientWidth) three.size(el.clientWidth, el.clientHeight, Math.min(devicePixelRatio || 1, innerWidth <= 820 || innerHeight <= 500 ? 1.5 : 1.8)); };
    const draw = (t: number) => { three.draw(t, x, y); frame = requestAnimationFrame(draw); };
    const run = () => { cancelAnimationFrame(frame); if (seen && !document.hidden) frame = requestAnimationFrame(draw); };
    const ro = new ResizeObserver(size), io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); });
    const move = (e: PointerEvent) => { if (e.pointerType === 'mouse') { x = e.clientX / innerWidth - .5; y = e.clientY / innerHeight - .5; } };
    size(); ro.observe(el); io.observe(el); run();
    document.addEventListener('visibilitychange', run); addEventListener('pointermove', move, { passive: true });
    return () => { cancelAnimationFrame(frame); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', run); removeEventListener('pointermove', move); canvas.remove(); };
  }, [three]);

  useEffect(() => { // only the one that changed is made again
    if (!three) return;
    const next = cast.map(l => JSON.stringify(l)), change = cast.map((l, i) => next[i] === worn[i] ? null : l);
    if (change.some(Boolean)) three.recast(change[0], change[1]);
    worn = next;
  }, [three, cast]);

  // the picker gets its own history entry, so a phone's back swipe closes it instead of leaving the page
  useEffect(() => { const back = () => setPicking(false); addEventListener('popstate', back); return () => removeEventListener('popstate', back); }, []);
  const open = () => { history.pushState({ tr: 1, up: 1, pick: 1 }, ''); setPicking(true); };
  const close = () => { if (history.state?.pick) history.back(); else setPicking(false); };

  const two = twoNames(ev.names), names = ev.names ?? '';
  const size = { '--all': wide(names), '--one': two ? Math.max(wide(two[0] + two[1]), wide(two[2])) : wide(names) } as React.CSSProperties;
  return (
    <section className="dn-hero" aria-labelledby="dash-h1">
      <div className="dn-when"><p>{when}</p>{ev.venue && <p>{ev.venue}</p>}<p className="dn-left">{left}</p></div>
      <h1 id="dash-h1" tabIndex={-1} style={size}>{two ? <><span>{two[0]}{/and/i.test(two[1]) ? two[1].trimEnd() : <i>{two[1].trim()}</i>}</span> <span>{two[2]}</span></> : names}</h1>
      <div ref={box} className={'dn-duo' + (three ? ' live' : '')} aria-hidden="true"
        onPointerDown={e => { const b = e.currentTarget.getBoundingClientRect(); three?.tap((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height, performance.now()); }}>
        <img src="/home/stage-1.webp" alt="" width="1100" height="720" />
      </div>
      <div className="btns dn-ctas">{children}{three && !ev.member && <button className="btn dn-glass" aria-haspopup="dialog" onClick={open}>Make them you</button>}</div>
      {picking && <Picker names={two && [two[0], two[2]]} cast={cast} pick={pick} save={save} close={close} />}
    </section>
  );
}

const PARTS = [['outfit', 'Outfit'], ['skin', 'Skin'], ['style', 'Hair'], ['hair', 'Hair colour']] as const;
const first = (s: string) => s.trim().split(/\s+/)[0];

function Picker({ names, cast, pick, save, close }: { names: [string, string] | null; close: () => void } & ReturnType<typeof useCast>) {
  const [who, setWho] = useState(0), [part, setPart] = useState<typeof PARTS[number][0]>('outfit'), row = useRef<HTMLDivElement>(null);
  const me = cast[who], who2 = names?.map(first), labels = who2 && who2[0] !== who2[1] ? who2 : ['Partner 1', 'Partner 2'];
  useLayoutEffect(() => { document.documentElement.classList.add('picking'); return () => document.documentElement.classList.remove('picking'); }, []);
  // closing by any route saves; so does leaving the page. save() does nothing when nothing changed.
  const last = useRef(save); last.current = save;
  useEffect(() => { const out = () => void last.current(); addEventListener('pagehide', out); return () => { removeEventListener('pagehide', out); out(); }; }, []);
  useEffect(() => { const r = row.current!, on = r.querySelector<HTMLElement>('[aria-pressed="true"]'); if (on) r.scrollLeft = on.offsetLeft - (r.clientWidth - on.offsetWidth) / 2; }, [part, who]);
  const set = (v: string) => pick(cast.map((l, i) => i === who ? { ...l, [part]: v } : l) as Cast);
  const draw = (v: string, label: string) => (
    <button key={v} className="dn-pick" aria-pressed={me[part] === v} onClick={() => set(v)}>{part === 'outfit' ? <Outfit of={v} /> : <Head look={{ ...me, style: v }} />}{label}</button>
  );
  const dot = (v: string, label: string) => <button key={v} className="dn-dot" style={{ '--c': v } as React.CSSProperties} aria-label={label} title={label} aria-pressed={me[part] === v} onClick={() => set(v)} />;
  return (
    <Sheet title="Make them you" close={close} closeLabel="Done">
      <div className="dn-who">
        <div className="seg" role="group" aria-label="Who">{labels.map((n, i) => <button key={i} aria-pressed={i === who} onClick={() => setWho(i)}>{n}</button>)}</div>
        <button className="link" onClick={() => pick(DEFAULT)}>Start again</button>
      </div>
      <div className="dn-parts" role="group" aria-label="What to change">{PARTS.map(([k, l]) => <button key={k} aria-pressed={k === part} onClick={() => setPart(k)}>{l}</button>)}</div>
      <div className="dn-row" ref={row} role="group" aria-label={PARTS.find(p => p[0] === part)![1]}>
        {part === 'skin' ? SKIN.map((v, i) => dot(v, 'Skin tone ' + (i + 1))) : part === 'hair' ? HAIR.map(([v, l]) => dot(v, l)) : (part === 'outfit' ? OUTFIT : STYLE).map(([v, l]) => draw(v, l))}
      </div>
    </Sheet>
  );
}

/* ---------- small drawings of the hair styles and outfits ---------- */
const CAP = 'M11 27C10 14 17 11 24 11s14 3 13 16c-3-6-7-9-13-9s-10 3-13 9z';
const curls = (n: number, r: number, from: number, to: number) => Array.from({ length: n }, (_, i) => { const a = (from + (to - from) * i / (n - 1)) * Math.PI / 180; return <circle key={i} cx={24 + Math.cos(a) * r} cy={26 + Math.sin(a) * r} r="4.200" />; });
const BEHIND: Record<string, ReactNode> = {
  bun: <circle cx="24" cy="9" r="6.500" />, topknot: <circle cx="24" cy="7.500" r="4.500" />,
  bob: <path d="M9 26C8 8 40 8 39 26v9q-2 4-6 3H15q-4 1-6-3z" />, long: <path d="M9 26C8 8 40 8 39 26l1 18q-5 3-9 1H17q-4 2-9-1z" />,
  curly: curls(13, 15, 150, 390),
};
const FRONT: Record<string, ReactNode> = {
  quiff: <path d="M11 27c-1-9 1-12 5-13C18 5 36 4 37 14c1 5 .5 9 0 13-3-6-7-8-13-8s-10 2-13 8z" />,
  curly: curls(8, 12.500, 195, 345), bald: <path d="M11.500 23q-2 5 .5 9l1.500-8zM36.500 23q2 5-.5 9l-1.500-8z" />,
};
const Head = ({ look }: { look: Look }) => (
  <svg viewBox="0 0 48 48" aria-hidden="true">
    <g fill={look.hair}>{BEHIND[look.style]}</g>
    <path d="M20 36h8v5q8 1 9 7H11q1-6 9-7z" fill={look.skin} /><ellipse cx="24" cy="27" rx="12" ry="13" fill={look.skin} />
    <g fill={look.hair}>{FRONT[look.style] ?? <path d={CAP} />}</g>
    <g fill="#14183a"><circle cx="19.500" cy="28" r="1.500" /><circle cx="28.500" cy="28" r="1.500" /></g><path d="M20.500 33q3.500 3 7 0" fill="none" stroke="#14183a" strokeWidth="1.500" strokeLinecap="round" />
  </svg>
);
const Outfit = ({ of }: { of: string }) => {
  const c = of === 'navy' ? '#26325c' : '#cfd2de', d = of === 'navy' ? '#1c2648' : '#aeb2c4';
  return <svg viewBox="0 0 48 48" aria-hidden="true">{of === 'gown'
    ? <><path d="M18 6q6 5 12 0l1 12q2 14 11 26-18 5-36 0 9-12 11-26z" fill="#fffaf2" stroke="#c9ccdf" /><path d="M17 18q7 3 14 0M20 24q-2 12-6 20M28 24q2 12 6 20" fill="none" stroke="#c9ccdf" /></>
    : <><path d="M9 14l10-6h10l10 6 2 28H7z" fill={c} /><path d="M19 8l5 17 5-17z" fill="#fff" /><path d="M19 8l-4 7 9 15 9-15-4-7-5 17z" fill={d} /><path d="M24 12l-2 3 2 8 2-8z" fill="#8d93e8" /><circle cx="24" cy="35" r="1.200" fill="#fff" /></>}</svg>;
};
