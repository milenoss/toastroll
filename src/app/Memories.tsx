// Photos and Voice notes in the sample's look (docs/dashboard-screens.md). Replay's moments are Photos' filters;
// its voice notes are their own screen with the tape recorder.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, type EventSummary, type Photo } from './api';
import { PhotoGrid, Viewer } from './Photos';
import { GroupRow, MoveSheet, Backfill, JevSwitch, backfillNote, targets, type Data, type Group } from './Replay';
import { downloadAll, ZIP_PART, type Progress } from './download';
import { Sheet, Unlock } from './DayPlan';
import { Stage } from './Stage';
import { toast, shareAlbum } from './ui';
import type { View } from './Menu';

type Person = { name: string | null; key: string; n: number };
const media = (g: Group) => g.counts.photos + g.counts.videos;
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

// phones: the sample's switch between the two halves
export function MemSeg({ view, open }: { view: View; open: (v: View) => void }) {
  return <div className="seg mm-seg" role="group" aria-label="Memories">
    <button aria-pressed={view === 'photos'} onClick={() => open('photos')}>Photos</button>
    <button aria-pressed={view === 'voice'} onClick={() => open('voice')}>Voice notes</button>
  </div>;
}

export function PhotosScreen({ ev, reload, openBasics }: { ev: EventSummary; reload: () => Promise<unknown>; openBasics: () => void }) {
  const [items, setItems] = useState<Photo[]>([]), [next, setNext] = useState<string | null>(null), [loading, setLoading] = useState(true);
  const [view, setView] = useState<Photo | null>(null), [more, setMore] = useState(false);
  const [select, setSelect] = useState<Set<string> | null>(null), [confirmDel, setConfirmDel] = useState(false);
  const [total, setTotal] = useState(0), [notes, setNotes] = useState(0), [dl, setDl] = useState<Progress | null>(null), [dlErr, setDlErr] = useState('');
  const [by, setBy] = useState<string | null>(null), [people, setPeople] = useState<Person[]>([]), seq = useRef(0);
  const [newest, setNewest] = useState<Photo[]>([]);
  // Replay's moments, as filters (Full wedding only)
  const full = ev.plan === 'full';
  const [rp, setRp] = useState<Data | null>(null), [rv, setRv] = useState(0), [f, setF] = useState<string | null>(null), [sorted, setSorted] = useState('');
  useEffect(() => { if (full && ev.paid_at) api<Data>('/event/replay', { admin: true }).then(setRp, e => toast(e.message)); }, [full, rv]);

  const load = async (cursor?: string, b = by) => {
    const n = ++seq.current; // a newer load (filter switch) wins over one still in flight
    setLoading(true);
    try {
      const q = new URLSearchParams(cursor ? { cursor, kind: 'media' } : { kind: 'media' }); if (b !== null) q.set('by', b);
      const r = await api<{ items: Photo[]; next: string | null; total?: number; notes?: number; people?: Person[] }>('/photos?' + q, { admin: true });
      if (n !== seq.current) return;
      setItems(x => cursor ? [...x, ...r.items] : r.items); setNext(r.next); // the list as it is now, not as it was when this started
      if (!cursor && b === null) setNewest(r.items.filter(p => p.thumb && !p.hidden).slice(0, 5));
      if (r.total !== undefined) { setTotal(r.total); setNotes(r.notes ?? 0); }
      if (r.people) { setPeople(r.people); if (b !== null && !r.people.some(p => p.key === b)) { setBy(null); return load(undefined, null); } }
    }
    catch (e) { toast((e as Error).message); }
    if (n === seq.current) setLoading(false);
  };
  const dropOne = (p: Photo) => { // keep the From counts right after a single delete
    const k = (p.by ?? '').replace(/\s+/g, ' ').trim().toLowerCase(), left = people.map(x => x.key === k ? { ...x, n: x.n - 1 } : x).filter(x => x.n > 0);
    setPeople(left); if (by !== null && !left.some(x => x.key === by)) pick(null);
  };
  const pick = (b: string | null) => { setBy(b); setSelect(null); setConfirmDel(false); setView(null); load(undefined, b); };
  useEffect(() => { if (ev.paid_at) load(); else setLoading(false); }, []);
  if (!ev.paid_at) return <div className="empty"><span className="h-sm">No album yet</span><span>Unlock the photo album to get your QR code. Guests' photos will appear here.</span></div>;

  const patch = (id: string, ch: Partial<Photo>) => setItems(xs => xs.map(p => p.id === id ? { ...p, ...ch } : p));
  // every admin action says when it failed: a silent failure leaves the screen showing a change the server never made
  const said = <A extends unknown[]>(fn: (...a: A) => Promise<unknown>) => async (...a: A) => { try { await fn(...a); } catch (e) { toast((e as Error).message); } };
  const saveToPhone = async () => { try { await saveFiles(); } catch { toast("Couldn't save. Check your connection and try again."); } };
  const saveFiles = async () => {
    const chosen = items.filter(p => select?.has(p.id));
    // ponytail: batches through the share sheet (10 files or 200 MB, whichever comes first, so videos don't fill the phone's memory); falls back to opening each file
    const batches: Photo[][] = [];
    for (const p of chosen) { const b = batches.at(-1); if (b && b.length < 10 && b.reduce((s, x) => s + x.size, 0) + p.size <= 200e6) b.push(p); else batches.push([p]); }
    for (const batch of batches) {
      const files = await Promise.all(batch.map(async p => new File([await (await fetch(p.url)).blob()], p.name, { type: p.type })));
      if (navigator.canShare?.({ files })) {
        try { await navigator.share({ files }); }
        catch (e) { if ((e as Error).name !== 'AbortError') toast("Your phone didn't open the share sheet. Tap Save to phone again."); return; } // cancelled or refused: the selection stays
      } else files.forEach(fl => { const a = document.createElement('a'), u = URL.createObjectURL(fl); a.href = u; a.download = fl.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60e3); });
    }
    setSelect(null);
  };
  const [deleting, setDeleting] = useState(false);
  const delSelected = async () => {
    if (deleting) return; // a second tap would send every DELETE twice
    setDeleting(true);
    try { for (const id of select ?? []) await api('/photos/' + id, { method: 'DELETE', admin: true }); toast('Deleted'); }
    catch (e) { toast((e as Error).message); }
    setDeleting(false); setSelect(null); setConfirmDel(false); load(); setRv(v => v + 1); // reload (keeps the filter): a failure mid-way leaves some deleted
  };
  const startDownload = async (only?: Set<string>) => {
    setDlErr('');
    try { await downloadAll(total, ev.names, setDl, only); }
    catch (e: any) { if (e?.name !== 'AbortError') setDlErr("The download couldn't start. Try again, or use Select → Save to phone."); setDl(null); }
  };
  const gb = (b: number) => b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB';
  const pics = total - notes;
  // no filters while the only group is the whole day (no moments, or no time zone)
  const groups = rp && !(rp.groups.length === 1 && rp.groups[0].key === 'day') ? rp.groups.filter(g => media(g) > 0 || g.key === f) : [];
  const g = f === null ? undefined : rp?.groups.find(x => x.key === f);
  const label = (x: Group) => x.key === 'junk' ? 'Pocket shots' : x.title;
  const switchTo = (k: string | null) => { setF(k); setSelect(null); setConfirmDel(false); setView(null); };

  return (
    <div className="mm">
      <div className="mm-head">
        <p className="st-sub">{plural(pics, 'photo')} from your guests{groups.length ? ', sorted by moment' : ''}.{notes > 0 && ' Download all includes the voice notes.'}</p>
        <div className="btns">
          {select && confirmDel ? <>
            <span className="cap">Delete {select.size} for good? This can't be undone.</span>
            <button className="btn small danger" disabled={deleting} onClick={delSelected}>{deleting ? 'Deleting…' : 'Delete'}</button>
            <button className="btn ghost small" onClick={() => setConfirmDel(false)}>Cancel</button>
          </> : select ? <>
            <button className="btn small" disabled={!select.size} onClick={saveToPhone}>Save to phone ({select.size})</button>
            <button className="btn ghost small" disabled={!select.size} onClick={() => setConfirmDel(true)}>Delete</button>
            <button className="btn ghost small" onClick={() => setSelect(null)}>Done</button>
          </> : <>
            <button className="btn small" disabled={!total || (!!dl && !dl.finished)} onClick={() => startDownload()}>Download all</button>
            <button className="btn ghost small" aria-haspopup="dialog" onClick={() => setMore(true)}>Options</button>
          </>}
        </div>
      </div>
      {more && <Sheet title="Options" close={() => setMore(false)}>
        <div className="share-acts">
          <button className="btn small" disabled={!items.length} onClick={() => { setMore(false); switchTo(null); setSelect(new Set()); }}>Select photos</button>
          <label className="switch"><input type="checkbox" checked={ev.guests_can_view} onChange={said(async e => { await api('/event', { method: 'PATCH', body: { guests_can_view: e.target.checked }, admin: true }); await reload(); })} /> {ev.guests_can_view ? <>Album is shared <span className="muted cap">Anyone with your guest code can browse.</span></> : <>Album is private <span className="muted cap">Only you two can see the photos.</span></>}</label>
          {people.length > 1 && <div className="field"><label htmlFor="byWho">From</label>
            <select id="byWho" value={by ?? '*'} onChange={e => { pick(e.target.value === '*' ? null : e.target.value); switchTo(null); }}>
              <option value="*">Everyone ({pics})</option>
              {people.map(p => <option key={p.key} value={p.key}>{p.name ?? 'No name'} ({p.n})</option>)}
            </select>
            <span className="hint">Counts include voice notes.</span></div>}
          {full && ev.jev_available && ev.jev_on && <JevSwitch on changed={() => { reload(); setRv(v => v + 1); }} />}
        </div>
      </Sheet>}
      {(dl || dlErr) && (
        <div className="card" style={{ gap: 10 }} aria-live="polite">
          {dlErr ? <p className="note bad" style={{ margin: 0 }}>{dlErr}</p> : dl && <>
            <span className="eyebrow">{dl.finished && dl.stopped ? `Stopped after ${dl.done - dl.failed.length} of ${dl.total}: the photo list didn't load` : dl.finished ? (dl.failed.length ? `${dl.done - dl.failed.length} downloaded · ${dl.failed.length} couldn't download` : `All ${dl.done} photos downloaded`) : `Downloading ${dl.done} of ${dl.total} · ${gb(dl.bytes)}`}</span>
            <div className="pr"><i style={{ width: `${dl.total ? Math.round(dl.done / dl.total * 100) : 0}%` }} /></div>
            {!dl.finished && <p className="note" style={{ margin: 0 }}>Keep this page open. {dl.mode === 'zip' ? 'ZIP files of up to 100 MB save one after another; allow multiple downloads if your browser asks. On an iPhone, Select → Save to phone works better.' : 'Photos are saving into the folder you chose.'}</p>}
            {dl.finished && dl.stopped && <div><p className="note" style={{ margin: '0 0 8px' }}>What saved is kept. Check your connection, then download again.</p><button className="btn ghost small" onClick={() => startDownload()}>Download all again</button></div>}
            {dl.finished && !dl.stopped && dl.failed.length > 0 && <div>
              {dl.mode === 'zip' && dl.failed.some(p => p.size > ZIP_PART) && <p className="note" style={{ margin: '0 0 8px' }}>Videos over 100 MB don't fit in a ZIP here. Open each one and save it, or download all in Chrome or Edge on a computer.</p>}
              <button className="btn ghost small" onClick={() => startDownload(new Set(dl.failed.map(p => p.id)))}>Try again</button></div>}
          </>}
        </div>
      )}

      {newest.length > 0 && <div className="line" aria-label="Newest photos">
        <svg viewBox="0 0 1000 80" preserveAspectRatio="none" aria-hidden="true"><path d="M0 18Q250 62 500 48T1000 18" vector-effect="non-scaling-stroke" /></svg>
        {newest.map(p => <button key={p.id} type="button" className="peg" aria-label={`Photo from ${p.by || 'a guest'}`} onClick={() => setView(p)}><img src={p.thumb!} alt="" /></button>)}
      </div>}

      {rp?.tz_missing && <div className="mm-row"><p className="note">Set your venue time zone so each photo lands under the right moment.</p><button className="btn small" onClick={openBasics}>Set time zone</button></div>}
      {/* off: in view, so Home's "Turn on Sort by picture" lands on it; on: in More */}
      {full && ev.jev_available && !ev.jev_on && <JevSwitch on={false} changed={() => { reload(); setRv(v => v + 1); }} />}
      {rp && rp.backfill.length > 0 && <Backfill ids={rp.backfill} done={r => { setSorted(backfillNote(r)); setRv(v => v + 1); }} />}
      {sorted && <div className="mm-row" role="status"><p className="note">{sorted}</p><button className="btn ghost small" onClick={() => setSorted('')}>OK</button></div>}
      {!full && <div className="mm-row"><p className="note">Full wedding sorts every photo under its moment: the ceremony, the speeches, the first dance.</p><Unlock plan={ev.plan} label="Sort by moment" /></div>}
      {full && rp && rp.groups.length === 1 && rp.groups[0].key === 'day' && !rp.tz_missing && <p className="note">Add moments to your day plan and the photos sort themselves.</p>}

      {groups.length > 0 && !select && <div className="filters" role="group" aria-label="Moment">
        <button type="button" aria-pressed={f === null} onClick={() => switchTo(null)}>All</button>
        {groups.map(x => <button key={x.key} type="button" aria-pressed={f === x.key} onClick={() => switchTo(x.key)}>{label(x)} <span className="mm-n">{media(x)}</span></button>)}
      </div>}

      {g ? <>
        <p className="cap mm-cap">Not counting hidden photos. Placed by the time each was taken{rp?.jev ? ', or by picture when there is none' : ''}. Move one and it stays.</p>
        <GroupRow key={g.key} g={g} moveTo={targets(rp!.groups)} changed={() => { setRv(v => v + 1); load(); }} grid />
      </> : <>
        {!loading && !items.length && by !== null ? <div className="empty"><span className="h-sm">No photos from this person</span></div>
          : !loading && !items.length ? <div className="empty"><span className="h-sm">Waiting for the first photo</span><span>Print your table cards and guests' photos will show up here.</span></div>
          : <PhotoGrid items={items} admin onOpen={setView} selected={select} onToggle={id => { const s = new Set(select); s.has(id) ? s.delete(id) : s.add(id); setSelect(s); }}
            onUnhide={said(async p => { await api('/photos/' + p.id, { method: 'PATCH', body: { hidden: false }, admin: true }); patch(p.id, { hidden: false }); setRv(v => v + 1); })} />}
        {next && <button className="btn ghost" disabled={loading} onClick={() => load(next)}>{loading ? 'Loading…' : 'Load more'}</button>}
      </>}
      {view && <Viewer photo={view} admin onClose={() => setView(null)} onNav={items.length > 1 ? d => setView(items[(Math.max(0, items.findIndex(p => p.id === view.id)) + d + items.length) % items.length]) : undefined}
        onHide={said(async () => { await api('/photos/' + view.id, { method: 'PATCH', body: { hidden: !view.hidden }, admin: true }); patch(view.id, { hidden: !view.hidden }); setNewest(xs => view.hidden ? xs : xs.filter(p => p.id !== view.id)); toast(view.hidden ? 'Visible to guests again' : 'Hidden from guests. Still included in downloads.'); setView(null); setRv(v => v + 1); })}
        onDelete={said(async () => { await api('/photos/' + view.id, { method: 'DELETE', admin: true }); setItems(xs => xs.filter(p => p.id !== view.id)); setNewest(xs => xs.filter(p => p.id !== view.id)); setTotal(t => t - 1); setView(null); dropOne(view); setRv(v => v + 1); toast('Deleted'); })} />}
    </div>
  );
}

// ---- Voice notes ----
type Note = Photo & { group_title?: string | null };
const PLAY = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.500v13l10.500-6.500z" /></svg>;
const STOP = <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="1.500" /></svg>;
const clock = (s: number) => isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '–:–';

export function VoiceScreen({ ev, open }: { ev: EventSummary; open: (v: View) => void }) {
  const full = ev.plan === 'full' && !!ev.paid_at;
  const [list, setList] = useState<Note[] | null>(null), [next, setNext] = useState<string | null>(null), [err, setErr] = useState('');
  const [cur, setCur] = useState(0), [playing, setPlaying] = useState(false), [t, setT] = useState(0), [len, setLen] = useState<Record<string, number>>({});
  const [moveTo, setMoveTo] = useState<Group[]>([]), [moving, setMoving] = useState<Note | null>(null), [del, setDel] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null), retried = useRef(false);

  const page = (cursor?: string) => api<{ items: Note[]; next: string | null }>('/photos?' + new URLSearchParams({ kind: 'notes', replay: '1', ...(cursor ? { cursor } : {}) }), { admin: true });
  const fresh = () => page().then(r => { setList(r.items); setNext(r.next); setErr(''); }, e => setErr(e.message));
  useEffect(() => {
    if (!full) return;
    fresh();
    api<Data>('/event/replay', { admin: true }).then(d => setMoveTo(targets(d.groups)), () => {});
    return () => { audio.current?.pause(); audio.current = null; };
  }, [full]);
  // length isn't stored: read it from each file's header as the browser loads it
  useEffect(() => {
    for (const n of list ?? []) if (!(n.id in len)) {
      const a = new Audio(); a.preload = 'metadata';
      a.onloadedmetadata = () => setLen(l => ({ ...l, [n.id]: a.duration })); a.onerror = () => setLen(l => ({ ...l, [n.id]: NaN })); a.src = n.url;
    }
  }, [list]);

  const stop = () => { audio.current?.pause(); audio.current = null; setPlaying(false); setT(0); };
  const play = (i: number, l = list!) => {
    stop(); setCur(i);
    const n = l[i], a = new Audio(n.url); audio.current = a;
    a.ontimeupdate = () => setT(a.currentTime);
    a.onended = () => { if (audio.current === a) stop(); };
    a.onerror = () => {
      if (audio.current !== a) return;
      stop();
      // the file links last an hour: reload the list once and try again
      if (!retried.current) { retried.current = true; page().then(r => { setList(r.items); setNext(r.next); const k = r.items.findIndex(x => x.id === n.id); if (k >= 0) play(k, r.items); }, e => toast(e.message)); }
      else toast("This note couldn't play. Try Download.");
    };
    a.play().then(() => { setPlaying(true); retried.current = false; }, () => { if (audio.current === a) { stop(); toast("This browser couldn't play it. Try Download."); } });
  };
  const tap = (i: number) => playing && i === cur ? stop() : play(i);

  const move = async (n: Note, to: string) => {
    try { await api(`/photos/${n.id}/moment`, { method: 'PATCH', body: { moment_id: to === 'clock' ? null : to }, admin: true }); setMoving(null); fresh(); toast('Moved'); }
    catch (e) { toast((e as Error).message); }
  };
  const remove = async (n: Note) => {
    try { await api('/photos/' + n.id, { method: 'DELETE', admin: true }); if (list![cur]?.id === n.id) stop(); setDel(null); setList(l => l!.filter(x => x.id !== n.id)); setCur(0); toast('Deleted'); }
    catch (e) { toast((e as Error).message); }
  };

  const n = list?.[cur], d = n ? len[n.id] : NaN;
  const guests = Math.min(6, list?.length ?? 0); // a guest by the recorder for each note
  const stage = <Stage kind="voice" sync={o => { o.crowd(guests); o.focus(playing && cur < guests ? cur : -1); o.play(playing, performance.now()); }} labels={[]} pick={() => {}} wait="Setting up the recorder…" />;
  const intro = (body: ReactNode) => <div className="mm">{stage}<div className="mm-row mm-intro">{body}</div></div>;

  if (!full) return intro(<><p className="note">Guests leave you a 60-second message from your QR code, and only the two of you can hear them. Voice notes come with Full wedding.</p><Unlock plan={ev.plan} label="Unlock voice notes" /></>);
  if (err && !list) return <div className="card"><p className="note bad" role="alert">{err}</p><div><button className="btn small" onClick={fresh}>Retry</button></div></div>;
  if (!list) return <p className="note">Loading your voice notes…</p>;
  if (!list.length) return intro(<><p className="note">No voice notes yet. Guests record them from your QR code, and only the two of you can hear them.</p>
    <div className="btns"><button className="btn small" onClick={() => shareAlbum(ev.guest_code, ev.names)}>Share link</button><button className="btn ghost small" onClick={() => open('photos')}>Print your QR</button></div></>);

  return (
    <div className="mm">
      <p className="st-sub">{plural(list.length, 'message')}{next ? ' so far' : ''}. Only the two of you can hear them.</p>
      {stage}
      <div className="now mm-now">
        <button type="button" className="play" aria-label={playing ? 'Stop' : 'Play'} onClick={() => tap(cur)}>{playing ? STOP : PLAY}</button>
        <div><b>{n?.by || 'A guest'}</b><span>{n?.group_title ? `During ${n.group_title.toLowerCase()}` : 'Voice note'}</span></div>
        <span className="num">{playing ? clock(t) : clock(d)}</span>
        <div className="bar"><i style={{ width: playing && isFinite(d) && d > 0 ? `${Math.min(100, t / d * 100)}%` : 0 }} /></div>
      </div>
      <ul className="rows notes mm-notes">{list.map((x, i) => (
        <li key={x.id}>
          <button type="button" className="row" aria-pressed={i === cur} onClick={() => tap(i)}>
            <span className="ic">{playing && i === cur ? STOP : PLAY}</span>
            <span className="g"><b>{x.by || 'A guest'}</b><small>{x.group_title ? `During ${x.group_title.toLowerCase()}` : new Date(x.created_at * 1000).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</small></span>
            <span className="num">{x.id in len ? clock(len[x.id]) : '–:–'}</span>
          </button>
          <div className="mm-acts">
            {moveTo.length > 0 && <button className="link" aria-haspopup="dialog" onClick={() => setMoving(x)}>Move to</button>}
            <a className="link" href={x.url} download={x.name}>Download</a>
            {del === x.id ? <span className="mm-del"><span className="cap">Delete for good?</span><button className="btn small danger" onClick={() => remove(x)}>Delete</button><button className="btn ghost small" onClick={() => setDel(null)}>Cancel</button></span>
              : <button className="link" onClick={() => setDel(x.id)}>Delete</button>}
          </div>
        </li>))}</ul>
      {next && <button className="btn ghost small" onClick={() => page(next).then(r => { setList(l => [...(l ?? []), ...r.items]); setNext(r.next); }, e => toast(e.message))}>Show more</button>}
      {moving && <MoveSheet item={{ ...moving, kind: 'note', taken_at: null, src: null }} from="" moveTo={moveTo} pick={to => move(moving, to)} close={() => setMoving(null)} />}
    </div>
  );
}
