import { useEffect, useRef, useState } from 'react';
import { api, type EventSummary, type Photo } from './api';
import { Tile, Viewer } from './Photos';
import { Unlock, Sheet } from './DayPlan';
import { momentEmoji } from './emoji';
import { fmtTime } from '../worker/dayplan';
import { exifTime, heicExifAt, heicExifTime, type Taken } from './exif';
import { toast } from './ui';

// Replay: the day's photos, videos and voice notes under the moment they were taken in.
export type Group = { key: string; no: number; title: string; day: string | null; start_min: number | null; shifted_min: number; counts: { photos: number; videos: number; notes: number } };
export type Data = { tz_missing: boolean; jev: boolean; groups: Group[]; backfill: string[] };
type Item = Photo & { kind: 'photo' | 'video' | 'note'; taken_at: number | null; src: 'exif' | 'file' | 'guess' | 'pin' | null };
const MOVABLE = new Set(['before', 'after', 'unsorted']);
const total = (g: Group) => g.counts.photos + g.counts.videos + g.counts.notes;
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
// after "Sort existing photos": say what happened, so a photo that stays Unsorted isn't a mystery
export type Sorted = { placed: number; outside: number; none: number };
export function backfillNote({ placed, outside, none }: Sorted) {
  const total = placed + outside + none, left = outside + none;
  if (!total) return '';
  if (!left) return `Placed ${placed === 1 ? 'the photo' : `all ${plural(total, 'photo')}`} by the time ${placed === 1 ? 'it was' : 'they were'} taken.`;
  return [
    `Placed ${placed} of ${plural(total, 'photo')}.`,
    outside && `${outside === 1 ? '1 was' : `${outside} were`} taken on another day, so ${outside === 1 ? 'it is' : 'they are'} in Unsorted.`,
    none && `${none === 1 ? '1 has' : `${none} have`} no time we can read (common for WhatsApp and screenshots).`,
    `Move ${left === 1 ? 'it' : 'them'} by hand from Unsorted.`,
  ].filter(Boolean).join(' ');
}
const summary = (c: Group['counts']) => [c.photos && plural(c.photos, 'photo'), c.videos && plural(c.videos, 'video'), c.notes && plural(c.notes, 'voice note')].filter(Boolean).join(' · ');

export function Replay({ ev, openBasics, reloadEvent }: { ev: EventSummary; openBasics: () => void; reloadEvent?: () => void }) {
  const [d, setD] = useState<Data | null>(null), [err, setErr] = useState(''), [ver, setVer] = useState(0), [sorted, setSorted] = useState('');
  const reload = () => setVer(v => v + 1);
  useEffect(() => { if (ev.plan === 'full') api<Data>('/event/replay', { admin: true }).then(setD, e => setErr(e.message)); }, [ev.plan, ver]);

  if (ev.plan !== 'full') return (
    <div className="card" style={{ maxWidth: 640 }}>
      <p style={{ margin: 0 }}>Replay puts every guest photo, video and voice note under the moment it happened: getting ready, the ceremony, the speeches, the first dance.</p>
      <div><Unlock plan={ev.plan} label="Unlock Replay" /></div>
    </div>
  );
  if (err) return <div className="card"><p className="note bad" role="alert">{err}</p><div><button className="btn small" onClick={() => { setErr(''); reload(); }}>Retry</button></div></div>;
  if (!d) return <p className="note">Loading your day…</p>;

  const moveTo = targets(d.groups);
  return (
    <div className="rp">
      {d.tz_missing && <div className="card"><p style={{ margin: 0 }}>Set your venue time zone so Replay can place each photo at the right moment.</p><div><button className="btn small" onClick={openBasics}>Set time zone</button></div></div>}
      {d.backfill.length > 0 && <Backfill ids={d.backfill} done={r => { setSorted(backfillNote(r)); reload(); }} />}
      {sorted && <div className="card" role="status"><p style={{ margin: 0 }}>{sorted}</p><div><button className="btn ghost small" onClick={() => setSorted('')}>OK</button></div></div>}
      {ev.jev_available && <JevSwitch on={!!ev.jev_on} changed={() => { reloadEvent?.(); reload(); }} />}
      {d.groups.length === 1 && d.groups[0].key === 'day' && <p className="note">Add moments to your day plan and Replay sorts itself.</p>}
      <ol className="rp-line">{d.groups.map(g => <GroupRow key={g.key} g={g} moveTo={moveTo} changed={reload} />)}</ol>
      <p className="note">Placed by the time each photo was taken{d.jev ? ', or by picture when there is none' : ''}. Move one and it stays.</p>
    </div>
  );
}

// where a photo or note can be moved: the day's moments, then Before / Afterwards / Unsorted
export const targets = (groups: Group[]) => groups.filter(g => g.day || MOVABLE.has(g.key)).concat(['before', 'after', 'unsorted'].filter(k => !groups.some(g => g.key === k))
  .map(k => ({ key: k, title: { before: 'Before the day', after: 'Afterwards', unsorted: 'Unsorted' }[k]! } as Group)));

// grid: Photos' moment filter (no voice notes, a plain grid; Move, Keep, Hide and Delete in the viewer)
export function GroupRow({ g, moveTo, changed, grid }: { g: Group; moveTo: Group[]; changed: () => void; grid?: boolean }) {
  const n = total(g), ref = useRef<HTMLLIElement>(null);
  const [items, setItems] = useState<Item[] | null>(null), [next, setNext] = useState<number | null>(0), [view, setView] = useState<number | null>(null), [moving, setMoving] = useState<string | null>(null);
  const [hiding, setHiding] = useState(false);
  const page = (offset: number) => api<{ items: Item[]; next: number | null }>(`/event/replay/${encodeURIComponent(g.key)}?offset=${offset}`, { admin: true });
  const more = () => next !== null && page(next).then(r => { setItems(x => [...(x ?? []), ...r.items]); setNext(r.next); }, e => toast(e.message));
  const fresh = () => page(0).then(r => { setItems(r.items); setNext(r.next); }, e => toast(e.message));
  useEffect(() => { // load a group's media when it scrolls near
    if (!n) return;
    if (!('IntersectionObserver' in window)) { more(); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); more(); } }, { rootMargin: '400px' });
    io.observe(ref.current!); return () => io.disconnect();
  }, []);
  // a move reloads only the counts; a group that gained something reloads its own strip (or loads it, if it was empty)
  const was = useRef(n);
  useEffect(() => { if (n > was.current && (items !== null || was.current === 0)) fresh(); was.current = n; }, [n]);
  const gone = (ids: string[]) => { // shown items that left: the next page starts that many earlier
    const k = (items ?? []).filter(i => ids.includes(i.id)).length;
    setItems(x => x && x.filter(i => !ids.includes(i.id))); setNext(x => x === null ? null : Math.max(0, x - k));
  };
  const move = async (id: string, to: string) => {
    try { await api(`/photos/${id}/moment`, { method: 'PATCH', body: { moment_id: to === 'clock' ? null : to }, admin: true }); setMoving(null); gone([id]); changed(); }
    catch (e) { toast((e as Error).message); }
  };
  const keep = async (id: string) => { try { await api(`/photos/${id}/keep`, { method: 'PATCH', body: {}, admin: true }); gone([id]); changed(); } catch (e) { toast((e as Error).message); } };
  const hideAll = async () => {
    setHiding(true);
    const done: string[] = [];
    try {
      const all = [...(items ?? [])];
      for (let at = next; at !== null;) { const r = await page(at); all.push(...r.items); at = r.next; } // the pages not loaded yet too
      for (const i of all) { await api(`/photos/${i.id}`, { method: 'PATCH', body: { hidden: true }, admin: true }); done.push(i.id); }
      toast(`Hid ${plural(done.length, 'photo')} from the album. Unhide any of them in Photos.`);
      setItems([]); setNext(null);
    } catch (e) { toast((done.length ? `Hid ${done.length}, then stopped: ` : '') + (e as Error).message); gone(done); }
    setHiding(false); changed();
  };
  const media = (items ?? []).filter(i => i.kind !== 'note');
  const said = (f: () => Promise<unknown>) => () => f().catch(e => toast((e as Error).message));
  if (grid) {
    const v = view !== null ? media[view] : undefined, mv = media.find(i => i.id === moving);
    return (
      <div ref={ref as any} className="mm-in">
        {g.key === 'unsorted' && n > 0 && <p className="note">Taken on another day, or no time saved. Open one and move it.</p>}
        {g.key === 'junk' && n > 0 && <div className="mm-row"><p className="note">These look like pocket or blurry shots. Nothing is hidden until you say so.</p><button className="btn ghost small" disabled={!items || hiding} onClick={hideAll}>{hiding ? 'Hiding…' : 'Hide all'}</button></div>}
        {!n ? <p className="note">Nothing here yet.</p> : !items ? <p className="note">Loading…</p> : <div className="grid">{media.map((i, k) => (
          <button key={i.id} className={'tile ' + (i.kind === 'video' ? 'video' : i.thumb ? 'img' : 'heic')} aria-label={`${i.kind === 'video' ? 'Video' : 'Photo'} by ${i.by || 'a guest'}`} onClick={() => setView(k)}>
            <Tile p={i} />{i.src === 'guess' && <span className="flag mm-guess">Sorted by picture</span>}
          </button>))}</div>}
        {items && next !== null && <button className="btn ghost small" onClick={more}>Show more</button>}
        {v && <Viewer photo={v} admin onClose={() => setView(null)} onNav={media.length > 1 ? dir => setView(x => ((x! + dir) % media.length + media.length) % media.length) : undefined}
          onHide={said(async () => { await api('/photos/' + v.id, { method: 'PATCH', body: { hidden: true }, admin: true }); setView(null); gone([v.id]); changed(); toast('Hidden from guests. Unhide it in All.'); })}
          onDelete={said(async () => { await api('/photos/' + v.id, { method: 'DELETE', admin: true }); setView(null); gone([v.id]); changed(); toast('Deleted'); })}
          extra={<><button className="btn ghost small" aria-haspopup="dialog" onClick={() => { setMoving(v.id); setView(null); }}>Move to</button>
            {g.key === 'junk' && <button className="btn ghost small" onClick={() => { setView(null); keep(v.id); }}>Keep</button>}</>} />}
        {/* the viewer closes first: it keeps focus inside itself */}
        {mv && <MoveSheet item={mv} from={g.key} moveTo={moveTo} pick={to => move(mv.id, to)} close={() => setMoving(null)} />}
      </div>
    );
  }

  return (
    <li ref={ref} className={'rp-g' + (n ? '' : ' rp-empty') + (g.day ? '' : ' synth')}>
      <h3 className="rp-h"><span>{momentEmoji(g.title) && <span aria-hidden="true">{momentEmoji(g.title)} </span>}{g.title}</span>
        {g.start_min !== null && <span className="note">{fmtTime(g.start_min)}{g.shifted_min > 0 && <span className="rp-late"> · +{g.shifted_min} min late</span>}</span>}</h3>
      <p className="note rp-sum">{n ? summary(g.counts) : 'Nothing yet'}</p>
      {g.key === 'unsorted' && n > 0 && <p className="note" style={{ margin: 0 }}>Taken on another day, or no time saved. Move them by hand.</p>}
      {g.key === 'junk' && n > 0 && <div className="btns"><span className="note">These look like pocket or blurry shots. Nothing is hidden until you say so.</span><button className="btn ghost small" disabled={!items || hiding} onClick={hideAll}>{hiding ? 'Hiding…' : 'Hide all'}</button></div>}
      {items && <div className="rp-strip">{items.map(i => (
        <div key={i.id} className={'rp-item' + (i.kind === 'note' ? ' rp-wide' : '')}>
          {i.kind === 'note'
            ? <div className="rp-note"><span className="cap">🎙️ {i.by || 'Guest'}</span><audio controls preload="none" src={i.url} /></div>
            : <button className={'tile ' + (i.kind === 'video' ? 'video' : i.thumb ? 'img' : 'heic')} aria-label={`${i.kind === 'video' ? 'Video' : 'Photo'} by ${i.by || 'a guest'}`} onClick={() => setView(media.indexOf(i))}><Tile p={i} /></button>}
          {i.src === 'guess' && <span className="rp-mark">Sorted by picture</span>}
          <span className="rp-acts">
            <button className="link" aria-haspopup="dialog" onClick={() => setMoving(i.id)}>Move</button>
            {g.key === 'junk' && <button className="link" onClick={() => keep(i.id)}>Keep</button>}
            {i.src === 'file' && <span className="rp-mark" title="Placed by the file's time, which can be off">File time</span>}
          </span>
          {moving === i.id && <MoveSheet item={i} from={g.key} moveTo={moveTo} pick={to => move(i.id, to)} close={() => setMoving(null)} />}
        </div>
      ))}</div>}
      {items && next !== null && <button className="btn ghost small" onClick={more}>Show more</button>}
      {view !== null && media[view] && <Viewer photo={media[view]} admin onClose={() => setView(null)} onNav={media.length > 1 ? dir => setView(v => ((v! + dir) % media.length + media.length) % media.length) : undefined} />}
    </li>
  );
}

// "Move to": the day's moments as big rows (emoji, title, time), then Before / Afterwards / Unsorted. A sheet on phones, a side panel on desktop.
export function MoveSheet({ item, from, moveTo, pick, close }: { item: Item; from: string; moveTo: Group[]; pick: (to: string) => void; close: () => void }) {
  const days = new Set(moveTo.filter(m => m.day).map(m => m.day)).size > 1;
  const when = (m: Group) => m.start_min == null || !m.day ? '' : (days && m.day ? new Date(m.day + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }) + ' ' : '') + fmtTime(m.start_min);
  return (
    <Sheet title="Move to" close={close}>
      <p className="note" style={{ margin: 0 }}>Pick where this {item.kind === 'note' ? 'voice note' : item.kind} belongs. Your choice stays, even if the day runs late.</p>
      <div className="rp-move">
        {moveTo.filter(m => m.key !== from).map(m => (
          <button key={m.key} className={m.day ? '' : 'synth'} onClick={() => pick(m.key)}>
            <span aria-hidden="true" className="em">{(m.day && momentEmoji(m.title)) || '·'}</span>
            <span className="t">{m.title}</span>{when(m) && <span className="tm">{when(m)}</span>}
          </button>
        ))}
        {item.src === 'pin' && <button className="synth" onClick={() => pick('clock')}><span aria-hidden="true" className="em">↺</span><span className="t">Back to when it was taken</span></button>}
      </div>
    </Sheet>
  );
}

// Sort by picture (AI), here as well as in Settings: it only sees photos uploaded while it is on
export function JevSwitch({ on, changed }: { on: boolean; changed: () => void }) {
  const [busy, setBusy] = useState(false);
  const flip = async (v: boolean) => { setBusy(true); try { await api('/event', { method: 'PATCH', body: { jev_on: v }, admin: true }); changed(); } catch (x) { toast((x as Error).message); } setBusy(false); };
  return (
    <div className="card stack">
      <label className="switch"><input type="checkbox" checked={on} disabled={busy} onChange={e => flip(e.target.checked)} /> Sort photos by picture (AI)</label>
      <p className="note" style={{ margin: 0 }}>Places photos with no time saved and flags pocket shots. Off until you turn it on.<br />Only photos uploaded while it's on are checked. Thumbnails go to TypeSafe and aren't used for training.</p>
    </div>
  );
}

// Photos uploaded before Replay: read each one's capture time from the original (JPEG or iPhone HEIC), in this browser.
export function Backfill({ ids, done }: { ids: string[]; done: (r: Sorted) => void }) {
  const [busy, setBusy] = useState(false), [n, setN] = useState(0);
  const run = async () => {
    setBusy(true);
    try {
      const want = new Set(ids), found: Photo[] = [], sum: Sorted = { placed: 0, outside: 0, none: 0 };
      for (let cursor: string | null = null, first = true; first || cursor; first = false) {
        const r: { items: Photo[]; next: string | null } = await api('/photos' + (cursor ? '?cursor=' + cursor : ''), { admin: true });
        found.push(...r.items.filter(p => want.has(p.id))); cursor = r.next;
      }
      for (let k = 0; k < found.length; k += 50) {
        const batch = await Promise.all(found.slice(k, k + 50).map(async p => {
          let taken: Taken = { src: 'none' };
          const part = async (from: number, to: number) => (await fetch(p.url, { headers: { range: `bytes=${from}-${to}` } })).arrayBuffer();
          try {
            let e = null;
            if (p.type === 'image/jpeg') e = exifTime(await part(0, 131071));
            else if (/^image\/hei[cf]/.test(p.type)) { // iPhone originals: the Exif item is wherever the meta box says
              const at = heicExifAt(await part(0, 131071));
              if (at && at.len < 1e6) e = heicExifTime(await part(at.at, at.at + at.len - 1));
            }
            if (e) taken = { src: 'exif', ...e };
          } catch { /* unreadable: stays Unsorted */ }
          return { id: p.id, taken };
        }));
        const r = await api<Sorted>('/event/replay/taken', { body: batch, admin: true }); // the server's count: what it stored, and where it lands
        sum.placed += r.placed; sum.outside += r.outside; sum.none += r.none; setN(k + batch.length);
      }
      done(sum);
    } catch (e) { toast((e as Error).message); setBusy(false); }
  };
  return (
    <div className="card">
      <p style={{ margin: 0 }}>{plural(ids.length, 'photo')} came in before Replay. Sort them by when they were taken.</p>
      <div><button className="btn small" disabled={busy} onClick={run}>{busy ? `Sorting… ${n} of ${ids.length}` : 'Sort existing photos'}</button></div>
    </div>
  );
}
