import { useEffect, useRef, useState, type CSSProperties } from 'react';

// /sample-venue brand preview (prototype 2026-11-25, artifact 6TGuKJaF452KWHUu7dqKMR): a phone with three screens a guest or
// supplier sees under the business's brand. It plays on its own until the visitor touches the brand panel (paused prop).
// Prerender and reduced motion show the resting guest page.
export const SCREENS: [title: string, sub: string, legend: string][] = [
  ['Guest page', 'Opens from the QR', 'A guest scans the table card and lands here. Your name and colour sit on top.'],
  ['QR table card', 'One per table', 'Every table card and invitation QR carries your colour and name.'],
  ['Supplier page', 'Each supplier’s phone', 'Suppliers see their call time move when you tap Running late, under your brand.'],
];
const UPLOADS: [who: string, where: string, n: number, tint: string][] = [
  ['Jess', 'Table 4', 3, '#d6b892'], ['Uncle Tom', 'Table 9', 6, '#9fb3a1'], ['Marco', 'Bar', 2, '#c9a0a0'], ['Aisha', 'Table 2', 11, '#a7b4cc'], ['Ana', 'Table 7', 4, '#d1c08f'],
];
export const still = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;

// a fixed QR-looking pattern with the three finder squares; decorative only
const QR = (() => {
  let s = 7; const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280, cells: [number, number][] = [];
  for (let y = 0; y < 25; y++) for (let x = 0; x < 25; x++) if (!((x < 8 && y < 8) || (x > 16 && y < 8) || (x < 8 && y > 16)) && rnd() > 0.52) cells.push([x, y]);
  return cells;
})();
const Finder = ({ x, y }: { x: number; y: number }) => <><rect x={x} y={y} width="7" height="7" /><rect x={x + 1} y={y + 1} width="5" height="5" fill="#fff" /><rect x={x + 2} y={y + 2} width="3" height="3" /></>;

type Props = { word: string; name: string; color: string; fg: string; wl: boolean; view: number; setView: (v: number) => void; where: string; stay: string; book?: boolean; place: string };
export function BrandPhone({ word, name, color, fg, wl, view, setView, where, stay, book, place }: Props) {
  const [feed, setFeed] = useState<{ k: number; i: number }[]>([{ k: 0, i: 0 }]);
  const [ripple, setRipple] = useState(0), first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } if (!still()) setRipple(r => r + 1); }, [color, word]);
  useEffect(() => {
    if (still()) return;
    let k = 1; const t = setInterval(() => { const n = k++; setFeed(f => [{ k: n, i: n % UPLOADS.length }, ...f].slice(0, 2)); }, 2800);
    return () => clearInterval(t);
  }, []);
  const vars = { '--brand': color, '--on-brand': fg } as CSSProperties;
  const bar = <div className="bp-bar">{ripple > 0 && <i key={ripple} className="bp-ripple" aria-hidden="true" />}<span className="bp-logo" aria-hidden="true">{name[0].toUpperCase()}</span><span>{word} <b>{name}</b></span></div>;
  const foot = <div className="bp-foot"><span>Made with Toast Roll</span></div>;
  const cls = (i: number) => 'bp-view' + (i < view ? ' left' : i > view ? ' right' : '');
  return (
    <div className="bp" style={vars}>
      <div className={'bp-phone' + (wl ? ' wl' : '')}>
        <div className="bp-notch" aria-hidden="true" />
        <div className="bp-screen">
          <div className="bp-status" aria-hidden="true"><span>16:02</span><span>●●● ▮</span></div>
          <div className="bp-views">
            <div className={cls(0)} aria-hidden={view !== 0}>
              {bar}
              <div className="bp-pad">
                <div className="bp-names">Ayu &amp; Daniel</div><div className="bp-date">Sunday 29 November 2026</div>
                <div className="bp-cta">Choose photos and videos</div>
                <div className="bp-feed" aria-hidden="true">{feed.map(({ k, i }) => { const [who, at, n, tint] = UPLOADS[i]; return <div key={k} className="bp-toast"><i style={{ background: `linear-gradient(135deg, ${tint}, #fff)` }} /><span><b>{who}</b> added {n} photos · {at}</span></div>; })}</div>
                <div className="bp-sec"><span className="eyebrow">Now</span><span><span className="bp-now" />16:00 Ceremony · {place}</span></div>
                <div className="bp-sec"><span className="eyebrow">Where</span><span>{where} · <u>Open in Maps</u></span></div>
                <div className="bp-sec"><span className="eyebrow">Stay</span><span>{stay}{book && <> <u>Book a room</u></>}</span></div>
              </div>
              {foot}<div className="bp-only">© {name}</div>
            </div>
            <div className={cls(1)} aria-hidden={view !== 1}>
              {bar}
              <div className="bp-card">
                <span className="eyebrow">Ayu &amp; Daniel</span><div className="bp-table">Table 4</div>
                <div className="bp-qr"><svg viewBox="0 0 25 25" shapeRendering="crispEdges" fill="var(--carbon)">{QR.map(([x, y]) => <rect key={x + '.' + y} x={x} y={y} width="1" height="1" />)}<Finder x={0} y={0} /><Finder x={18} y={0} /><Finder x={0} y={18} /></svg><i className="bp-scan" /></div>
                <span className="bp-date">Scan to add your photos. No app needed.</span><b className="bp-card-name">{name}</b>
              </div>
              {foot}
            </div>
            <div className={cls(2)} aria-hidden={view !== 2}>
              {bar}
              <div className="bp-pad"><span className="eyebrow" style={{ textAlign: 'center' }}>Made · Photographer</span>
                <div className="bp-call"><s>15:00</s>15:10</div><div className="bp-date">Your new call time</div></div>
              <div className="bp-late">Running 10 min late. Every supplier’s times have moved.</div>
              <div className="bp-pad"><div className="bp-sec"><span className="eyebrow">Your shots</span><span>First look · Family groups · Sparklers</span></div></div>
              {foot}
            </div>
          </div>
        </div>
      </div>
      <div className="bp-dots">{SCREENS.map(([t], i) => <button key={t} type="button" aria-label={'Show the ' + t.toLowerCase()} aria-pressed={i === view} onClick={() => setView(i)} />)}</div>
      <p className="note bp-legend" aria-live="polite">{SCREENS[view][2]}</p>
    </div>
  );
}
