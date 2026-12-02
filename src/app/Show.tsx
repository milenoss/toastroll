import { useEffect, useRef, useState } from 'react';
import { api, longDate, type ApiError } from './api';
import { Qr, Wordmark } from './ui';
import { arrivals, isVideo, type Item } from './showQueue';

// /show/<token>: the live slideshow on a venue screen
type Data = { names: string; date: string; guest_code: string; total: number; guests: number; items: Item[] };
type Slide = { item: Item; fresh: boolean; n: number };

const SLIDE_MS = 7000, VIDEO_MS = 15000, LOAD_MS = 4000, POLL_MS = 15000, ORIGINAL_MAX = 15e6;

// resolves true once the image can show (thumbnail first), false on error or after LOAD_MS
function ready(i: Item) {
  if (isVideo(i)) return Promise.resolve(true); // the slide itself skips a video that won't play
  return new Promise<boolean>(res => {
    const im = new Image(), t = setTimeout(() => res(false), LOAD_MS);
    im.onload = () => { clearTimeout(t); res(true); };
    im.onerror = () => { clearTimeout(t); res(false); };
    im.src = i.thumb ?? i.url;
  });
}

function SlideView({ s, onDone }: { s: Slide; onDone: () => void }) {
  const { item } = s, [src, setSrc] = useState(item.thumb ?? item.url);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (isVideo(item)) return;
    const t = setTimeout(() => done.current(), SLIDE_MS);
    if (item.thumb && item.size <= ORIGINAL_MAX) { // swap the 480 px thumbnail for the original once it loads
      const im = new Image();
      im.onload = () => setSrc(item.url);
      im.src = item.url;
    }
    return () => clearTimeout(t);
  }, [item]);
  useEffect(() => { // videos: up to 15 s, skipped if they haven't started playing within 4 s
    if (!isVideo(item)) return;
    const cap = setTimeout(() => done.current(), VIDEO_MS);
    return () => clearTimeout(cap);
  }, [item]);
  const vref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!isVideo(item)) return;
    const t = setTimeout(() => { if (!vref.current || vref.current.paused) done.current(); }, LOAD_MS);
    return () => clearTimeout(t);
  }, [item]);
  return (
    <div className="show-slide">
      {item.thumb && <div className="bg" style={{ backgroundImage: `url("${item.thumb}")` }} />}
      {isVideo(item)
        ? <video ref={vref} src={item.url} muted autoPlay playsInline onEnded={() => done.current()} onError={() => done.current()} />
        : <img src={src} alt={`Photo by ${item.by || 'a guest'}`} onError={() => src === item.url && item.thumb ? setSrc(item.thumb) : done.current()} />}
      <div className="cap">
        {s.fresh && <span className="new">Just added</span>}
        {item.by && <span className="by">by {item.by}</span>}
      </div>
    </div>
  );
}

export function Show({ token }: { token: string }) {
  const [data, setData] = useState<Data | null>(null), [status, setStatus] = useState<'loading' | 'ok' | 'off' | 'closed'>('loading');
  const [slides, setSlides] = useState<Slide[]>([]), [notice, setNotice] = useState(''), [idle, setIdle] = useState(false);
  const seen = useRef(new Set<string>()), first = useRef(true), list = useRef<Item[]>([]), jump = useRef<Item[]>([]);
  const cur = useRef<Slide | null>(null), loopId = useRef<string | null>(null), n = useRef(0), notices = useRef<string[]>([]), advancing = useRef(false);

  const nextLoop = () => { // a hidden loop item is gone from the list: findIndex -1 restarts at the newest
    const at = list.current.findIndex(i => i.id === loopId.current);
    return list.current.length ? list.current[(at + 1) % list.current.length] : null;
  };
  // next item: queued arrivals first, then the loop (newest first) after the last loop item shown
  const pick = (): { item: Item; fresh: boolean } | null => {
    const ids = new Set(list.current.map(i => i.id));
    jump.current = jump.current.filter(i => ids.has(i.id));
    const j = jump.current.shift();
    if (j) return { item: j, fresh: true };
    const item = nextLoop();
    if (!item) return null;
    loopId.current = item.id;
    return { item, fresh: false };
  };
  const advance = async () => {
    if (advancing.current) return;
    advancing.current = true;
    try {
      for (let tries = 0; tries <= list.current.length + jump.current.length; tries++) {
        const next = pick();
        if (!next) { cur.current = null; setSlides([]); return; }
        if (!await ready(next.item)) continue; // didn't load in 4 s or failed: skip it
        const s = { ...next, n: ++n.current };
        cur.current = s;
        setSlides(prev => [...prev.slice(-1), s]);
        const after = jump.current[0] ?? nextLoop(); // warm the browser cache for the slide after this one
        if (after && !isVideo(after)) new Image().src = after.thumb ?? after.url;
        return;
      }
    } finally { advancing.current = false; }
  };

  useEffect(() => {
    let stop = false;
    const poll = async () => {
      if (stop) return;
      try {
        const d = await api<Data>('/show/' + encodeURIComponent(token));
        if (stop) return;
        const a = arrivals(seen.current, d.items, first.current);
        first.current = false;
        list.current = d.items;
        jump.current = [...jump.current, ...a.jump];
        notices.current.push(...a.notices);
        setData(d); setStatus('ok');
        document.title = `${d.names} · Slideshow`;
        const c = cur.current;
        if (!c || !d.items.some(i => i.id === c.item.id)) advance(); // hidden or deleted while on screen: move on now
      } catch (e) {
        const st = (e as ApiError).status;
        if (st === 404) { setStatus('off'); setSlides([]); cur.current = null; stop = true; clearInterval(t); } // a turned-off link never comes back: stop asking
        else if (st === 409) setStatus('closed'); // keeps looping what it has
        // anything else (network, 429, 5xx): keep looping, try again next poll
      }
    };
    poll();
    const t = setInterval(poll, POLL_MS);
    const vis = () => { if (document.visibilityState === 'visible') poll(); };
    document.addEventListener('visibilitychange', vis);
    return () => { stop = true; clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, [token]);

  useEffect(() => { // one notice at a time, 3.5 s each
    const t = setInterval(() => setNotice(notices.current.shift() ?? ''), 3500);
    return () => clearInterval(t);
  }, []);

  useEffect(() => { // keep the venue laptop awake; the lock drops whenever the tab is hidden
    let lock: any = null;
    const get = async () => { try { if (document.visibilityState === 'visible' && !lock) { lock = await (navigator as any).wakeLock?.request('screen'); lock?.addEventListener?.('release', () => { lock = null; }); } } catch {} };
    get();
    document.addEventListener('visibilitychange', get);
    return () => { document.removeEventListener('visibilitychange', get); lock?.release?.(); };
  }, []);

  useEffect(() => { // hide the cursor and the button after 3 s without the mouse moving
    let t = setTimeout(() => setIdle(true), 3000);
    const move = () => { setIdle(false); clearTimeout(t); t = setTimeout(() => setIdle(true), 3000); };
    addEventListener('mousemove', move); addEventListener('keydown', move);
    return () => { clearTimeout(t); removeEventListener('mousemove', move); removeEventListener('keydown', move); };
  }, []);

  const full = () => document.documentElement.requestFullscreen?.().catch(() => {});

  if (status === 'loading') return <div className="show"><p className="show-msg">Loading the slideshow…</p></div>;
  if (status === 'off') return <div className="show"><p className="show-msg">This slideshow was turned off. Ask the couple for the new link.</p></div>;
  if (!data) return <div className="show"><p className="show-msg">This album is closed to new photos.</p></div>; // closed on the first poll: nothing to loop
  const d = data, empty = !d.items.length;
  const count = <div className="count"><b>{d.total}</b>{d.total === 1 ? 'photo' : 'photos'}{d.guests > 0 && ` · ${d.guests} ${d.guests === 1 ? 'guest' : 'guests'}`}</div>;
  return (
    <div className={`show${idle ? ' idle' : ''}${empty ? ' show-empty' : ''}`}>
      {!empty && <div className="show-stage">
        {slides.map(s => <SlideView key={s.n} s={s} onDone={() => { if (cur.current?.n === s.n) advance(); }} />)}
        <div className={`show-notice${notice ? ' on' : ''}`} role="status" aria-live="polite">{notice}</div>
      </div>}
      <aside className="show-side">
        <div><div className="names">{d.names}</div><div className="date">{longDate(d.date)}</div></div>
        <div className="ask">{empty ? <>Be the first: scan to add <mark>your photos</mark></> : <>Scan to put <mark>your photos</mark> up here</>}</div>
        <Qr code={d.guest_code} names={d.names} />
        <div className="how">{status === 'closed' ? 'This album is closed to new photos.' : 'Open your camera, point it at the code, pick photos. No app, no sign-up.'}</div>
        <div className="foot">{count}<Wordmark /></div>
      </aside>
      <button type="button" className="show-full" onClick={full}>Full screen</button>
    </div>
  );
}
