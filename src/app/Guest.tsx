import { memo, useEffect, useRef, useState } from 'react';
import { Nav, Link, go, toast, shareAlbum } from './ui';
import { api, ApiError, longDate, type Photo } from './api';
import { PhotoGrid, Viewer } from './Photos';
import { EXAMPLES } from './poses';
import { PoseIdea } from './PoseIdea';
import { takenOf, type Taken } from './exif';
import { GuestHub, type HubInfo } from './GuestHub';
import { BrandBar, MadeWith, brandStyle, type Brand } from './brand';

type Info = { names: string; date: string; state: string; guests_can_view: boolean; photo_count: number | null; poses: string[] | null; plan_full?: boolean; day_on?: boolean; jev?: boolean; hub?: HubInfo; brand?: Brand };
type Item = {
  key: string; file?: Blob; name: string; type: string; size: number;
  id?: string; undo?: string; photoId?: string; thumb?: Blob | null; checked?: boolean; lost?: boolean;
  picked?: number; modified?: number; taken?: Taken; // capture time for Replay, read when the file is checked
  state: 'queued' | 'up' | 'wait' | 'done' | 'failed'; pct: number; tries: number; msg?: string; waitUntil?: number;
};
const MAX_PHOTO = 50e6, MAX_VIDEO = 1e9, MAX_SECONDS = 180, KEEP_MAX = 100e6, SENDING = 6, SENDING_VIDEOS = 2;
const sig = (i: { name: string; size: number }) => `${i.name}|${i.size}`;

// ---- tiny IndexedDB store so a locked phone or reload resumes ----
const idb = () => new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('toastroll', 1); r.onupgradeneeded = () => r.result.createObjectStore('q', { keyPath: 'key' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const tx = async (mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void) => {
  try { const db = await idb(); return await new Promise<any>((res, rej) => { const t = db.transaction('q', mode); const r = fn(t.objectStore('q')); t.oncomplete = () => res(r && (r as IDBRequest).result); t.onerror = () => rej(t.error); }); }
  catch { return undefined; } // private mode etc.: queue just isn't persisted
};
// The list is always saved; a file's bytes only while it's being sent (at most SENDING, each ≤ KEEP_MAX),
// so picking 200 photos never copies them all into phone storage (that crashed iPhones).
const record = (code: string, it: Item) => {
  const sending = it.state === 'up' || it.state === 'wait', { file, thumb, ...meta } = it;
  return { ...meta, ...(sending && it.size <= KEEP_MAX ? { file, thumb } : {}), code, at: Date.now(), state: sending ? 'queued' : it.state };
};
const saveItems = (code: string, its: Item[]) => its.length ? tx('readwrite', s => { for (const it of its) s.put(record(code, it)); }) : undefined;
const dropItem = (key: string) => tx('readwrite', s => { s.delete(key); });
const loadItems = async (code: string): Promise<Item[]> => {
  const all: any[] = (await tx('readonly', s => s.getAll())) ?? [];
  const old = all.filter(i => i.at && Date.now() - i.at > 86400e3); // a day later the list is stale
  if (old.length) tx('readwrite', s => { for (const i of old) s.delete(i.key); });
  return all.filter(i => i.code === code && !old.includes(i));
};

// ---- undo secrets live on this phone for 30 minutes ----
const UNDO = 'toastroll.undo';
const undoMap = (): Record<string, { secret: string; at: number }> => { try { return JSON.parse(localStorage.getItem(UNDO) || '{}'); } catch { return {}; } };
const setUndo = (photoId: string, secret: string) => { try { const m = undoMap(); for (const k in m) if (Date.now() - m[k].at > 1800e3) delete m[k]; m[photoId] = { secret, at: Date.now() }; localStorage.setItem(UNDO, JSON.stringify(m)); } catch {} };
const canUndo = (photoId: string) => { const u = undoMap()[photoId]; return !!u && Date.now() - u.at < 1800e3; };

// one full-size decode at a time: six 48 MP photos decoded together (~1 GB) get the tab killed on iPhones
let decoding: Promise<unknown> = Promise.resolve();
const oneAtATime = <T,>(f: () => Promise<T>): Promise<T> => { const p = decoding.then(f, f); decoding = p.catch(() => {}); return p; };
async function makeThumb(file: Blob): Promise<Blob | null> {
  let bmp: ImageBitmap | undefined;
  const c = document.createElement('canvas');
  try {
    bmp = await createImageBitmap(file);
    const s = Math.min(1, 560 / Math.max(bmp.width, bmp.height)); // 560: a 16:9 thumbnail stays over Jev's 280 px minimum side
    c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(b => r(b), 'image/jpeg', 0.8));
  } catch { return null; } // e.g. HEIC outside Safari: placeholder tile instead
  finally { bmp?.close(); c.width = c.height = 0; } // free the full-size decode now, not at garbage collection
}
function videoTooLong(file: Blob) {
  return new Promise<boolean>(res => {
    const v = document.createElement('video'), u = URL.createObjectURL(file);
    let over = false;
    const done = (long: boolean) => { if (over) return; over = true; clearTimeout(t); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(u); res(long); }; // releases the decoder (iOS keeps it otherwise)
    v.preload = 'metadata'; v.onloadedmetadata = () => done(v.duration > MAX_SECONDS + 1); v.onerror = () => done(false); // unreadable: size limit is the backstop
    const t = setTimeout(() => done(false), 4000); v.src = u;
  });
}
function put(url: string, body: Blob, headers: Record<string, string>, onProgress: (sent: number) => void) {
  return new Promise<void>((res, rej) => {
    const x = new XMLHttpRequest(); x.open('PUT', url);
    let last = Date.now();
    const dog = setInterval(() => { if (document.hidden) last = Date.now(); else if (Date.now() - last > 60e3) x.abort(); }, 5e3); // no progress for a visible minute: give up and retry (time in the background doesn't count)
    const end = (f: () => void) => { clearInterval(dog); f(); };
    for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
    x.upload.onprogress = e => { last = Date.now(); onProgress(e.loaded); };
    x.onload = () => end(() => x.status < 300 ? res() : rej(new Error('put ' + x.status)));
    x.onerror = x.ontimeout = x.onabort = () => end(() => rej(new Error('network')));
    x.send(body);
  });
}
const ext = (n: string) => (n.split('.').pop() || '').toLowerCase();
const thumbUrls = new WeakMap<Blob, string>();
const thumbUrl = (b: Blob) => thumbUrls.get(b) ?? (thumbUrls.set(b, URL.createObjectURL(b)), thumbUrls.get(b)!);
const forgetThumbs = (its: Item[]) => its.forEach(i => { const u = i.thumb && thumbUrls.get(i.thumb); if (u) { URL.revokeObjectURL(u); thumbUrls.delete(i.thumb!); } });
const isVideo = (f: { type: string; name: string }) => f.type.startsWith('video/') || ['mp4', 'mov'].includes(ext(f.name));
const isNote = (f: { type: string }) => f.type.startsWith('audio/');
const thLabel = (it: Item) => isNote(it) ? 'NOTE' : isVideo(it) ? 'VIDEO' : 'PHOTO';

// A voice note for the couple (Replay spec, "Voice notes"): 60 s, preview, re-record, then the normal upload queue.
const NOTE_SECONDS = 60;
// AAC and opus recordings run at several KB a second even when quiet; under 500 bytes a second means the mic gave nothing
export const noteEmpty = (b: Blob, ms: number) => b.size < Math.max(1000, ms / 2);
function VoiceNote({ dayOn, send }: { dayOn: boolean; send: (b: Blob, startedAt: number) => void }) {
  const [st, setSt] = useState<'idle' | 'rec' | 'done'>('idle'), [left, setLeft] = useState(NOTE_SECONDS), [note, setNote] = useState<{ blob: Blob; url: string } | null>(null);
  const rec = useRef<MediaRecorder | null>(null), startedAt = useRef(0), timer = useRef<any>(null);
  useEffect(() => () => { clearInterval(timer.current); rec.current?.state === 'recording' && rec.current.stop(); }, []);
  useEffect(() => () => { if (note) URL.revokeObjectURL(note.url); }, [note]);
  if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) return null;
  const stop = () => { clearInterval(timer.current); if (rec.current?.state === 'recording') rec.current.stop(); };
  const start = async () => {
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { toast('Allow the microphone to leave a voice note.'); return; }
    const mime = MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : 'audio/webm;codecs=opus', chunks: Blob[] = [];
    const r = new MediaRecorder(stream, MediaRecorder.isTypeSupported(mime) ? { mimeType: mime } : undefined);
    r.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    r.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(chunks, { type: (r.mimeType || mime).split(';')[0] });
      // an iPhone on a phone call (or a mic another app holds) records nothing: say so instead of offering Send on an empty note
      if (noteEmpty(blob, Date.now() - startedAt.current)) { setSt('idle'); toast("Couldn't hear anything. If you're on a call, hang up and try again."); return; }
      setNote({ blob, url: URL.createObjectURL(blob) }); setSt('done');
    };
    rec.current = r; startedAt.current = Date.now(); r.start(1000); setSt('rec'); setLeft(NOTE_SECONDS);
    timer.current = setInterval(() => setLeft(n => { if (n <= 1) { stop(); return 0; } return n - 1; }), 1000);
  };
  return (
    <div className="card voice">
      <span className="h-sm"><span aria-hidden="true">🎙️ </span>Leave a voice note</span>
      <p className="note" style={{ margin: 0 }}>{dayOn ? 'The day is on. Leave them 20 seconds.' : 'Leave them a message they can keep.'} Only the couple hears it.</p>
      {st === 'idle' && <div><button className="btn small" onClick={start}>Record, up to {NOTE_SECONDS} s</button></div>}
      {st === 'rec' && <div className="btns" style={{ alignItems: 'center' }} aria-live="polite"><span className="voice-dot" aria-hidden="true" />Recording · {left} s left<button className="btn small" onClick={stop}>Stop</button></div>}
      {st === 'done' && note && <div style={{ display: 'grid', gap: 8 }}>
        <audio controls src={note.url} />
        <div className="btns"><button className="btn small" onClick={() => { send(note.blob, startedAt.current); setNote(null); setSt('idle'); }}>Send</button>
          <button className="btn ghost small" onClick={() => { setNote(null); start(); }}>Record again</button></div>
      </div>}
    </div>
  );
}

export function GuestEntry() {
  const [code, setCode] = useState('');
  return <><Nav /><main><section className="screen"><div className="guest">
    <div className="guest-head"><span className="eyebrow">Guest</span><h1 className="h-lg">Enter the code from your invitation or table card.</h1></div>
    <form style={{ display: 'flex', gap: 8 }} onSubmit={e => { e.preventDefault(); const c = code.toUpperCase().replace(/[\s-]/g, ''); if (c) go('/e/' + c); }}>
      <input className="search" value={code} onChange={e => setCode(e.target.value)} placeholder="8 characters" aria-label="Guest code" autoCapitalize="characters" style={{ textTransform: 'uppercase', letterSpacing: '.1em', flex: 1, minWidth: 0 }} />
      <button className="btn">Go</button>
    </form>
  </div></section></main></>;
}

export function Guest({ code }: { code: string }) {
  const [info, setInfo] = useState<Info | null>(null), [err, setErr] = useState<ApiError | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [name, setName] = useState(() => { try { return localStorage.getItem('toastroll.guest') || ''; } catch { return ''; } });
  const [album, setAlbum] = useState<Photo[] | null>(null), [view, setView] = useState<Photo | null>(null);
  const [resumed, setResumed] = useState(0), [finished, setFinished] = useState(false), [, tick] = useState(0), [onScreen, setOnScreen] = useState(false);
  const itemsRef = useRef<Item[]>([]), nameRef = useRef(name), fileInput = useRef<HTMLInputElement>(null);
  const started = useRef({ t: 0, bytes: 0 }), sent = useRef<Record<string, number>>({}), wake = useRef<any>(null), doneSigs = useRef(new Set<string>());
  nameRef.current = name;

  const update = (key: string, ch: Partial<Item>) => {
    itemsRef.current = itemsRef.current.map(i => i.key === key ? { ...i, ...ch } : i);
    setItems(itemsRef.current);
    const it = itemsRef.current.find(i => i.key === key);
    if (it && ('state' in ch || 'id' in ch)) saveItems(code, [it]); // progress ticks aren't saved
  };

  // the couple's Preview button opens /e/CODE?preview=1 and sends their admin code, so they see the page before publishing
  const preview = new URLSearchParams(location.search).has('preview');
  const loadInfo = () => { setErr(null); api<Info>('/e/' + encodeURIComponent(code) + (preview ? '?preview=1' : ''), { admin: preview }).then(setInfo, setErr); };
  const [albumNext, setAlbumNext] = useState<string | null>(null), [albumTotal, setAlbumTotal] = useState(0);
  // one page at a time: a double tap on Load more would append the same page twice
  const albumBusy = useRef(false), [albumLoading, setAlbumLoading] = useState(false);
  const loadAlbum = (cursor?: string) => {
    if (albumBusy.current) return;
    albumBusy.current = true; setAlbumLoading(true);
    return api<{ items: Photo[]; next: string | null; total?: number }>(`/e/${encodeURIComponent(code)}/photos` + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''))
      .then(r => { setAlbum(a => cursor ? [...(a ?? []), ...r.items] : r.items); setAlbumNext(r.next); if (r.total !== undefined) setAlbumTotal(r.total); },
        e => { if (cursor) toast((e as Error).message); }) // a failed Load more says so; the first quiet load can just be tried again
      .finally(() => { albumBusy.current = false; setAlbumLoading(false); });
  };

  useEffect(() => {
    loadInfo();
    loadItems(code).then(saved => {
      doneSigs.current = new Set(saved.filter(i => i.state === 'done').map(sig));
      // files that were being sent resume; the rest were never copied, so the guest picks them again
      const back = saved.filter(i => i.state !== 'done' && i.state !== 'failed').map((i): Item => i.file ? { ...i, state: 'queued', pct: 0 } : { ...i, state: 'failed', lost: true, pct: 0, msg: "Didn't finish" });
      if (back.length) { itemsRef.current = back; setItems(back); setResumed(back.filter(i => i.file).length); pump(); }
    });
    const vis = () => { if (document.visibilityState === 'visible') { pump(); lockScreen(); } };
    document.addEventListener('visibilitychange', vis);
    const clock = setInterval(() => tick(x => x + 1), 1000); // countdowns + time left
    return () => { document.removeEventListener('visibilitychange', vis); clearInterval(clock); };
  }, [code]);

  const busy = items.some(i => i.state === 'queued' || i.state === 'up' || i.state === 'wait');
  const lockScreen = async () => { try { if (itemsRef.current.some(i => ['queued', 'up', 'wait'].includes(i.state)) && !wake.current) wake.current = await (navigator as any).wakeLock?.request('screen'); } catch {} };
  useEffect(() => { if (busy) lockScreen(); else { wake.current?.release?.(); wake.current = null; } }, [busy]);
  useEffect(() => {
    if (items.length && !busy && items.every(i => i.state === 'done')) { setFinished(true); loadAlbum(); }
  }, [busy, items]);

  async function upload(it: Item) {
    const enc = encodeURIComponent(code);
    update(it.key, { state: 'up', pct: 0, msg: undefined });
    if (!it.checked) { // checked just before sending, so only the files being sent are ever decoded
      const video = isVideo(it), photo = it.type.startsWith('image/') || ['heic', 'heif', 'jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext(it.name));
      const bad = !video && !photo ? 'Not a photo or video' : !video && it.size > MAX_PHOTO ? 'Photo over 50 MB' : video && it.size > MAX_VIDEO ? 'Video over 1 GB'
        : video && await videoTooLong(it.file!) ? 'Video over 3 minutes' : '';
      if (bad) { update(it.key, { state: 'failed', msg: bad }); return pump(); }
      const taken = await takenOf(it.file!, it.name, it.picked ?? Date.now(), it.modified).catch((): Taken => ({ src: 'none' }));
      it = { ...it, checked: true, taken, thumb: video ? null : await oneAtATime(() => makeThumb(it.file!)) };
      update(it.key, { checked: true, taken, thumb: it.thumb, state: 'up' }); // saved with the file now that it's being sent
    }
    try {
      if (it.id) { // resuming: maybe the PUT landed but the response was lost (backend M2)
        try { const r = await api(`/e/${enc}/upload-complete`, { body: { id: it.id, uploader_name: nameRef.current, has_thumb: !!it.thumb } }); return finish(it, r.photo_id, r.on_screen); }
        catch (e) { if ((e as ApiError).code !== 'not_uploaded') throw e; }
      }
      const r = await api(`/e/${enc}/upload-url`, { body: { name: it.name, type: it.type, size: it.size, thumb_size: it.thumb?.size, id: it.id, taken: it.taken } });
      const undo = r.undo_secret ?? it.undo;
      update(it.key, { id: r.id, undo });
      try {
        await put(r.put_url, it.file!, r.headers, n => { sent.current[it.key] = n; const pct = Math.min(99, Math.round(n / it.size * 100)); if (pct !== itemsRef.current.find(i => i.key === it.key)?.pct) update(it.key, { pct }); });
      } catch (e) {
        try { const c = await api(`/e/${enc}/upload-complete`, { body: { id: r.id, uploader_name: nameRef.current, has_thumb: false } }); return finish({ ...it, undo }, c.photo_id, c.on_screen); }
        catch { throw e; }
      }
      if (r.thumb_put_url && it.thumb) await put(r.thumb_put_url, it.thumb, { 'content-type': 'image/jpeg', ...Object.fromEntries(Object.entries(r.headers as Record<string, string>).filter(([k]) => k.startsWith('x-amz-meta'))) }, () => {}).catch(() => {});
      const c = await api(`/e/${enc}/upload-complete`, { body: { id: r.id, uploader_name: nameRef.current, has_thumb: !!(r.thumb_put_url && it.thumb) } });
      finish({ ...it, undo }, c.photo_id, c.on_screen);
    } catch (e) {
      const a = e as ApiError;
      const final = ['type', 'size', 'too_big', 'quota_reached', 'closed', 'invalid', 'upload_expired', 'unknown_upload', 'code_not_recognized'].includes(a.code);
      const tries = it.tries + 1;
      // the server forgot this upload: Retry must start a new one, not ask about the old id again
      if (['invalid', 'upload_expired', 'unknown_upload'].includes(a.code)) update(it.key, { id: undefined, undo: undefined });
      if (final || tries > 3) update(it.key, { state: 'failed', msg: a.status ? a.message : "Couldn't upload. Check your connection.", tries });
      else { const wait = [2, 5, 15][tries - 1]; update(it.key, { state: 'wait', tries, waitUntil: Date.now() + wait * 1000 }); setTimeout(() => { if (itemsRef.current.find(i => i.key === it.key)?.state === 'wait') { update(it.key, { state: 'queued' }); pump(); } }, wait * 1000); }
    }
    pump();
  }
  function finish(it: Item, photoId: string, screen?: boolean) {
    if (screen) setOnScreen(true); // a venue screen polled in the last 2 minutes (live slideshow)
    if (it.undo) setUndo(photoId, it.undo);
    doneSigs.current.add(sig(it));
    update(it.key, { state: 'done', pct: 100, photoId });
    pump();
  }
  function pump() { // up to SENDING files at once, at most SENDING_VIDEOS of them videos
    const up = itemsRef.current.filter(i => i.state === 'up');
    let n = up.length, v = up.filter(isVideo).length;
    for (const i of itemsRef.current) {
      if (n >= SENDING) break;
      if (i.state !== 'queued' || (isVideo(i) && v >= SENDING_VIDEOS)) continue;
      i.state = 'up'; n++; if (isVideo(i)) v++;
      upload(i);
    }
  }

  // Instant: no per-file work here. Re-picked files fill "didn't finish" rows; ones already added on this phone are skipped.
  function addFiles(files: File[]) {
    setFinished(false);
    if (!started.current.t || !busy) started.current = { t: Date.now(), bytes: 0 };
    const lost = new Map(itemsRef.current.filter(i => i.lost).map(i => [sig(i), i.key])), back = new Map<string, File>(), fresh: Item[] = [];
    const have = new Set([...doneSigs.current, ...itemsRef.current.filter(i => i.state !== 'failed').map(sig)]); // added, or still on its way
    let skipped = 0;
    const picked = Date.now();
    for (const f of files) {
      const k = lost.get(sig(f));
      if (k) { back.set(k, f); lost.delete(sig(f)); }
      else if (have.has(sig(f))) { skipped++; continue; }
      else fresh.push({ key: Math.random().toString(36).slice(2), file: f, name: f.name, type: f.type, size: f.size, picked, modified: f.lastModified, state: 'queued', pct: 0, tries: 0 });
      started.current.bytes += f.size;
    }
    itemsRef.current = [...itemsRef.current.map(i => back.has(i.key) ? { ...i, file: back.get(i.key)!, picked, modified: back.get(i.key)!.lastModified, lost: false, state: 'queued' as const, msg: undefined, tries: 0 } : i), ...fresh];
    setItems(itemsRef.current); saveItems(code, fresh);
    if (skipped) toast(`${skipped} already added or on the way, skipped`);
    pump();
  }
  const pick = () => fileInput.current?.click();
  const sendNote = (blob: Blob, startedAt: number) => {
    setFinished(false);
    const it: Item = { key: Math.random().toString(36).slice(2), file: blob, name: blob.type === 'audio/mp4' ? 'note.m4a' : 'note.webm', type: blob.type, size: blob.size,
      picked: Date.now(), taken: { src: 'file', at: Math.floor(startedAt / 1000) }, checked: true, thumb: null, state: 'queued', pct: 0, tries: 0 };
    itemsRef.current = [...itemsRef.current, it]; setItems(itemsRef.current); saveItems(code, [it]); pump();
  };
  const voice = info?.plan_full && info.state === 'open' && <VoiceNote dayOn={!!info.day_on} send={sendNote} />;
  const retry = (key: string) => { update(key, { state: 'queued', tries: 0 }); pump(); };
  const remove = (key: string) => { forgetThumbs(itemsRef.current.filter(i => i.key === key)); itemsRef.current = itemsRef.current.filter(i => i.key !== key); setItems(itemsRef.current); dropItem(key); };

  // ---- render ----
  if (err) {
    if (err.status === 404) return <GuestBad />;
    return <Shell brand={info?.brand}><div className="closed"><span className="h-sm">{err.message}</span><button className="btn" onClick={loadInfo}>Try again</button></div></Shell>;
  }
  if (!info) return <Shell><div className="guest-head"><span className="eyebrow">You're at</span><div className="skeleton" style={{ height: 48, width: '70%' }} /></div><button className="btn block" disabled>Choose photos and videos</button></Shell>;

  const bar = preview && info.hub && <div className="preview-bar" role="status">Preview. Guests see this only after you publish.</div>;
  const head = <>{bar}<div className="guest-head"><span className="eyebrow">You're at</span><h1 className="h-lg">{info.names}</h1><span className="cap muted">{longDate(info.date)}</span></div></>;
  // a page published, then emptied: nothing to show, so no empty block
  const h = info.hub, hub = h && (h.schedule.length || h.wear || h.stay || h.rsvp || h.fund || h.venue) ? <GuestHub hub={h} /> : null;
  const done = items.filter(i => i.state === 'done').length, failed = items.filter(i => i.state === 'failed'), lost = failed.filter(i => i.lost);
  const why = Object.entries(failed.filter(i => !i.lost).reduce<Record<string, number>>((m, i) => ({ ...m, [i.msg!]: (m[i.msg!] || 0) + 1 }), {})).map(([m, n]) => `${n} × ${m.toLowerCase()}`).join(', ');
  const elapsed = (Date.now() - started.current.t) / 1000, sentBytes = Object.values(sent.current).reduce((a, b) => a + b, 0);
  const left = busy && elapsed > 3 && sentBytes > 0 ? Math.max(0, (started.current.bytes - sentBytes) / (sentBytes / elapsed)) : null;
  const leftText = left === null ? '' : left < 60 ? ' · under a minute left' : ` · about ${Math.ceil(left / 60)} min left`;

  const albumBlock = info.guests_can_view && info.state !== 'unpaid' && (
    album ? <div style={{ display: 'grid', gap: 12 }}>
      <span className="eyebrow">The album · {Math.max(albumTotal, album.length)}</span>
      <PhotoGrid items={album} onOpen={setView} mine={p => canUndo(p.id)} />
      {albumNext && <button className="btn ghost block" disabled={albumLoading} onClick={() => loadAlbum(albumNext)}>{albumLoading ? 'Loading…' : 'Load more'}</button>}
    </div> : (info.photo_count ?? 0) > 0 && <button className="btn ghost block" onClick={() => loadAlbum()}>See the album · {info.photo_count} photos</button>
  );
  const ideas = info.poses && (info.poses.length ? info.poses : EXAMPLES);
  const pose = ideas && <PoseIdea ideas={ideas} />;
  const viewer = view && <Viewer photo={view} onClose={() => setView(null)} onNav={album && album.length > 1 ? d => setView(album[(Math.max(0, album.findIndex(p => p.id === view.id)) + d + album.length) % album.length]) : undefined}
    onReport={reason => api(`/e/${encodeURIComponent(code)}/reports`, { body: { photo_id: view.id, reason } }).then(() => {})}
    onUndo={canUndo(view.id) ? async () => {
      try { await api(`/e/${encodeURIComponent(code)}/photos/${view.id}`, { method: 'DELETE', headers: { 'x-undo-secret': undoMap()[view.id].secret } }); setAlbum(a => a?.filter(p => p.id !== view.id) ?? null); setAlbumTotal(t => t - 1); setView(null); toast('Removed'); }
      catch (e) { toast((e as Error).message); }
    } : undefined} />;

  // album hidden: the guest can't reach Undo in the viewer, so list this visit's uploads with their own Undo
  const mine = info.guests_can_view ? [] : items.filter(i => i.state === 'done' && i.photoId && canUndo(i.photoId));
  const undoMine = (it: Item) => api(`/e/${encodeURIComponent(code)}/photos/${it.photoId}`, { method: 'DELETE', headers: { 'x-undo-secret': undoMap()[it.photoId!].secret } })
    .then(() => { remove(it.key); toast(`Removed ${it.name}`); }, e => toast((e as Error).message));

  if (info.state === 'unpaid') return <Shell brand={info?.brand}>{head}{hub ? <><p className="note" style={{ margin: 0 }}>📷 Photos open on the day. Keep this page.</p>{hub}</>
    : <div className="closed"><span className="h-sm">Album opens soon.</span><p className="note">{info.names} haven't opened their album yet.</p></div>}</Shell>;
  if (info.state !== 'open') return <Shell brand={info?.brand}>{head}<div className="closed"><span className="h-sm">This album is closed to new photos.</span>{info.guests_can_view && <p className="note">You can still look through the photos below.</p>}</div>{albumBlock}{hub}{viewer}</Shell>;

  if (finished && !failed.length) return <Shell brand={info?.brand}>{head}
    <div className="closed">{done ? <><span className="h-md">{onScreen ? 'Look up. You’re on the big screen in a few seconds.' : 'Thank you!'}</span><p style={{ margin: 0 }}>{done} {done === 1 ? 'photo' : 'photos'} added.</p></>
      : <><span className="h-md">All removed.</span><p style={{ margin: 0 }}>Nothing of yours is in the album now.</p></>}
      {info.guests_can_view ? <p className="note">Uploaded something by mistake? Tap it in the album and choose Undo within 30 minutes.</p>
        : mine.length > 0 && <p className="note">Uploaded something by mistake? Tap Undo next to it within 30 minutes.</p>}
      <button className="btn" onClick={() => { forgetThumbs(itemsRef.current); itemsRef.current = []; setItems([]); setFinished(false); setOnScreen(false); pick(); }}>{done ? 'Add more' : 'Add photos'}</button></div>
    {mine.length > 0 && <div style={{ display: 'grid', gap: 8 }}>
      <span className="eyebrow">Your uploads</span>
      <div className="queue">{mine.map(it => <div key={it.key} className="qi">
        <div className="th">{it.thumb ? <img src={thumbUrl(it.thumb)} alt="" /> : thLabel(it)}</div>
        <div className="nm" style={{ minWidth: 0 }}>{it.name}</div>
        <span className="st"><button className="link" aria-label={`Undo ${it.name}`} onClick={() => undoMine(it)}>Undo</button></span>
      </div>)}</div>
    </div>}
    {voice}
    {pose}
    {info.guests_can_view && <div className="btns" style={{ alignItems: 'center' }}><span className="note" style={{ margin: 0 }}>Want to see everyone's photos later? Save this link.</span>
      <button className="btn ghost small" onClick={() => shareAlbum(code, info.names)}>Share link</button></div>}
    {albumBlock}
    {hub}
    {!info.brand && <a className="note" href="/" style={{ justifySelf: 'center' }}>Planning your own wedding? Toast Roll is free to start →</a>}
    {viewer}<input ref={fileInput} type="file" accept="image/*,video/*,.heic,.heif" multiple hidden onChange={e => { addFiles([...e.target.files!]); e.target.value = ''; }} />
  </Shell>;

  return (
    <Shell brand={info?.brand}>
      {head}
      <button className="btn block big-pick" style={brandStyle(info.brand)} onClick={pick}>Choose photos and videos</button>
      <p className="note" style={{ textAlign: 'center', margin: 0 }}>Pick as many as you like. Photos up to 50 MB, videos up to 3 minutes. Keep this page open until it says Thank you.</p>
      <input ref={fileInput} type="file" accept="image/*,video/*,.heic,.heif" multiple hidden onChange={e => { addFiles([...e.target.files!]); e.target.value = ''; }} />
      <p className="note" style={{ textAlign: 'center', margin: 0 }}>
        {info.guests_can_view ? `Photos go to ${info.names}'s album. Anyone with this table's code can view them.` : `Photos go to ${info.names}. Only they can see them.`}{info.jev && ' Thumbnails are checked by TypeSafe (AI) to sort the album.'} <Link to="/privacy" className="link">Privacy</Link>
      </p>
      {voice}
      {!items.length && pose}
      {items.length > 0 && (
        <div style={{ display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }} aria-live="polite">
            <span className="eyebrow">{resumed && busy ? `Picking up ${resumed} unfinished` : 'Uploading'}</span>
            <span className="cap muted">{done} of {items.length} added{leftText}</span>
          </div>
          <div className="queue">
            {items.map(it => <Row key={it.key} it={it} onRetry={retry} onRemove={remove} />)}
          </div>
          {busy && <p className="note">Keep your screen on until your uploads finish.</p>}
          {lost.length > 0 && <div className="warn" style={{ display: 'grid', gap: 8 }}>
            <span>{lost.length} didn't finish before the page closed. Choose them again and they'll carry on. Ones already added are skipped.</span>
            <div><button className="btn small" onClick={pick}>Choose them again</button></div>
          </div>}
          {!busy && failed.length > lost.length && <div className="warn" style={{ display: 'grid', gap: 8 }}>
            <span>{done} {done === 1 ? 'photo' : 'photos'} added. {failed.length - lost.length} couldn't be added ({why}).</span>
            <div><button className="btn small" onClick={() => { forgetThumbs(failed); itemsRef.current = itemsRef.current.filter(i => i.state !== 'failed'); setItems(itemsRef.current); failed.forEach(f => dropItem(f.key)); setFinished(true); loadAlbum(); }}>Done</button></div>
          </div>}
          <div className="field"><label htmlFor="gName">Add your name so {info.names} know who took these</label>
            <input id="gName" maxLength={40} value={name} placeholder="Optional" onChange={e => { setName(e.target.value); try { localStorage.setItem('toastroll.guest', e.target.value); } catch {} }} /></div>
        </div>
      )}
      {albumBlock}{hub}{viewer}
    </Shell>
  );
}

// memo: during a 200-file batch only rows that changed re-render (rows waiting to retry still tick their countdown)
const Row = memo(function Row({ it, onRetry, onRemove }: { it: Item; onRetry: (key: string) => void; onRemove: (key: string) => void }) {
  return <div className="qi">
    <div className="th">{it.thumb ? <img src={thumbUrl(it.thumb)} alt="" /> : thLabel(it)}</div>
    <div style={{ minWidth: 0 }}><div className="nm">{it.name}</div><div className="pr"><i style={{ width: it.pct + '%' }} /></div></div>
    <span className={'st' + (it.state === 'failed' ? ' bad' : '')}>
      {{ queued: 'Waiting', up: it.pct + '%', wait: `Retrying in ${Math.max(0, Math.ceil(((it.waitUntil ?? 0) - Date.now()) / 1000))} s`, done: 'Added', failed: it.msg }[it.state]}
      {it.state === 'failed' && <span className="qi-actions">
        {!it.lost && !/Not a photo|over/.test(it.msg || '') && <button className="link" onClick={() => onRetry(it.key)}>Retry</button>}
        <button className="link" onClick={() => onRemove(it.key)}>Remove</button>
      </span>}
    </span>
  </div>;
}, (a, b) => a.it === b.it && a.it.state !== 'wait');

// a business wedding: its brand bar replaces the Toast Roll nav; "Made with Toast Roll" goes unless white label
function Shell({ children, brand }: { children: React.ReactNode; brand?: Brand }) {
  return <>{brand ? <BrandBar brand={brand} /> : <Nav right={<span />} />}<main><section className="screen"><div className="guest">{children}{brand && !brand.white_label && <MadeWith />}</div></section></main></>;
}
function GuestBad() {
  return <Shell><div className="closed"><span className="h-sm">Code not recognized.</span><p className="note">Check the 8 characters on your invitation or table card.</p><GuestEntryInline /></div></Shell>;
}
function GuestEntryInline() {
  const [c, setC] = useState('');
  return <form style={{ display: 'flex', gap: 8, width: '100%' }} onSubmit={e => { e.preventDefault(); go('/e/' + c.toUpperCase().replace(/[\s-]/g, '')); }}>
    <input className="search" value={c} onChange={e => setC(e.target.value)} aria-label="Guest code" style={{ textTransform: 'uppercase', flex: 1, minWidth: 0 }} /><button className="btn">Go</button></form>;
}
