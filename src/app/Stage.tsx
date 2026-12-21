// A 3D window like the sample's (docs/dashboard-screens.md): one canvas per scene file for the page's lifetime,
// HTML labels over it, drag to turn, tap to pick. Always an extra: everything it does can be done in the rows below it.
import { useEffect, useRef, useState, type ReactNode } from 'react';

export type Kind = 'day' | 'voice' | 'music' | 'room' | 'crew' | 'shoot';
export type Label = { key: string; text: ReactNode; cls?: string; on?: boolean; name?: string; at: (o: any) => number[] | null; act: () => void };
type Built = { c: HTMLCanvasElement; o: any; made: Record<string, Promise<unknown>>; freeing?: boolean; timer?: number };

const file = (k: Kind) => k === 'room' ? 'room' : 'worlds';
const cache: Record<string, Promise<Built> | undefined> = {}, lost = new Set<string>();
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = () => innerWidth <= 820 || innerHeight <= 500;
export const want3 = { get on() { try { return localStorage.getItem('dash3d') !== 'off'; } catch { return true; } } };
let has3: boolean | undefined;
const can3 = () => has3 ??= (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } })();

function get(k: Kind, arg: object): Promise<Built> {
  const f = file(k);
  const b = cache[f] ??= (async () => {
    const c = document.createElement('canvas'); c.setAttribute('aria-hidden', 'true');
    const me: Built = { c, o: null, made: {} }, { build3 } = await import('../home/load3d.js');
    me.o = await build3(f === 'room' ? 'seating' : 'worlds', c, f === 'room' ? { still: calm, fit: true, ...arg } : { still: calm, spare: 12, strip: true }, () => {
      if (me.freeing) return; // we let it go on purpose
      lost.add(f); cache[f] = undefined; dispatchEvent(new Event('stage-lost'));
    });
    return me;
  })();
  b.catch(() => { lost.add(f); cache[f] = undefined; });
  return f === 'worlds' ? b.then(async me => { const { pieces } = await import('../home/load3d.js'); await (me.made[k] ??= pieces(me.o.prep(k))); return me; }) : b;
}
// a scene nobody has looked at for a minute gives its graphics memory back; it is built again on return
function free(f: string) {
  cache[f]?.then(me => {
    clearTimeout(me.timer);
    me.timer = window.setTimeout(() => {
      me.freeing = true; cache[f] = undefined;
      (me.c.getContext('webgl2') || me.c.getContext('webgl'))?.getExtension('WEBGL_lose_context')?.loseContext();
    }, 60000);
  }, () => {});
}

export function Stage({ kind, arg = {}, sync, labels, pick, children, wait = 'Setting the scene…', busy = false }: {
  kind: Kind; arg?: object; sync: (o: any) => void; labels: Label[]; pick: (i: number) => void; children?: ReactNode; wait?: string; busy?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null), tags = useRef<Record<string, HTMLButtonElement | null>>({});
  const [o, setO] = useState<any>(null), [on, setOn] = useState(() => want3.on), [gone, setGone] = useState(() => !can3() || lost.has(file(kind)));
  const live = useRef({ labels, pick, sync, poke: performance.now() }); live.current = { ...live.current, labels, pick, sync };

  useEffect(() => { const l = () => setGone(lost.has(file(kind))); addEventListener('stage-lost', l); return () => removeEventListener('stage-lost', l); }, [kind]);
  useEffect(() => {
    if (!on || gone) return;
    let stop = false;
    get(kind, arg).then(me => { if (stop) return; clearTimeout(me.timer); box.current!.insertBefore(me.c, box.current!.firstChild); if (kind !== 'room') me.o.open(kind); setO(me.o); }, () => !stop && setGone(true));
    return () => { stop = true; setO(null); cache[file(kind)]?.then(me => me.c.remove(), () => {}); free(file(kind)); };
  }, [on, gone, kind]);

  useEffect(() => { if (o) { size(); live.current.sync(o); if (kind !== 'room') o.enter(performance.now()); } }, [o]);
  useEffect(() => { if (o) live.current.sync(o); }); // every render: the parent's state is what the scene shows

  function size() {
    const el = box.current; if (!o || !el?.clientWidth) return;
    o.size(el.clientWidth, el.clientHeight, Math.min(devicePixelRatio || 1, phone() ? 1.5 : 1.6));
  }
  useEffect(() => {
    if (!o) return;
    const el = box.current!, c = el.querySelector('canvas')!;
    let frame = 0, last = 0, seen = true, x0: number | null = null;
    const wake = () => { live.current.poke = performance.now(); run(); };
    const draw = (n: number) => {
      const dt = Math.min(60, Math.max(0, n - last)); last = n;
      // no idle rest: the figures keep moving while the stage is on screen (it stops off screen and in a hidden tab)
      o.draw(dt, n);
      const w = el.clientWidth, h = el.clientHeight;
      for (const t of live.current.labels) {
        const b = tags.current[t.key]; if (!b) continue;
        const p = t.at(o), ok = !!p && p[0] > -30 && p[0] < w + 30;
        b.style.visibility = ok ? 'visible' : 'hidden';
        if (ok) { const half = b.offsetWidth / 2 + 6; b.style.transform = `translate3d(${Math.min(w - half, Math.max(half, p![0])).toFixed(1)}px,${Math.min(h - 26, Math.max(26, p![1])).toFixed(1)}px,0) translate(-50%,-50%)`; }
      }
      frame = requestAnimationFrame(draw);
    };
    const run = () => { if (!frame && seen && !document.hidden) { last = performance.now(); frame = requestAnimationFrame(draw); } };
    const ro = new ResizeObserver(() => { size(); live.current.sync(o); wake(); }), io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (!seen) { cancelAnimationFrame(frame); frame = 0; } else wake(); });
    ro.observe(el); io.observe(el);
    c.onclick = e => { const r = c.getBoundingClientRect(), i = o.pick(e.clientX - r.left, e.clientY - r.top); if (i >= 0) live.current.pick(i); };
    c.onpointerdown = e => { x0 = e.clientX; };
    c.onpointermove = e => { if (x0 !== null && e.buttons) { o.turn(-(e.clientX - x0) * .004); x0 = e.clientX; } };
    const evs = ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart'];
    evs.forEach(n => addEventListener(n, wake, { passive: true })); document.addEventListener('visibilitychange', wake);
    run();
    return () => { cancelAnimationFrame(frame); ro.disconnect(); io.disconnect(); evs.forEach(n => removeEventListener(n, wake)); document.removeEventListener('visibilitychange', wake); c.onclick = c.onpointerdown = c.onpointermove = null; };
  }, [o, busy]);

  const flip = () => { const v = !on; try { localStorage.setItem('dash3d', v ? 'on' : 'off'); } catch {} setOn(v); };
  if (gone) return null; // no 3D here: the rows carry on
  if (!on) return <button type="button" className="btn ghost small dn-show3" onClick={flip}>Show the 3D view</button>;
  return (
    <div ref={box} className={'dn-stage' + (o ? ' ready' : '')}>
      <p className="wait" aria-hidden="true">{wait}</p>
      <div className="labels">{o && labels.map(t => <button key={t.key} ref={b => { tags.current[t.key] = b; }} type="button" className={'lb ' + (t.cls ?? '')} aria-label={t.name} aria-pressed={!!t.on} onClick={t.act}>{t.text}</button>)}</div>
      <button type="button" className="hide3" onClick={flip}>Hide 3D</button>
      {children}
    </div>
  );
}
