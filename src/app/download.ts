// "Download all" runs in the couple's browser: originals come straight
// from R2, so the Worker does no file work and the app stays on the free plan.
import { Zip, ZipPassThrough } from 'fflate';
import { api, type Photo } from './api';

// stopped: the photo list itself stopped loading part-way; what was saved stays saved
export type Progress = { done: number; total: number; bytes: number; failed: Photo[]; finished: boolean; mode: 'folder' | 'zip'; stopped?: boolean };
export const ZIP_PART = 100e6; // phones hold a whole part in memory (twice, while it's built): keep parts small

const safe = (s: string) => s.normalize('NFC').replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'guest'; // José stays José, 李明 stays 李明
type Item = Photo & { taken_at?: number | null; group_no?: number | null; group_title?: string | null };
const when = (p: Item) => p.taken_at ?? p.created_at;
export const fileName = (p: Item) => {
  const d = new Date(when(p) * 1000).toISOString().replace(/[-:]/g, '').replace('T', '_').slice(0, 15);
  return `${d}_${safe(p.by || 'guest')}_${p.id.slice(-6)}.${p.name.split('.').pop()}`;
};

// Full weddings with a day plan: one numbered folder per Replay group, in the order Replay shows them
export const slug = (t: string) => t.normalize('NFC').replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'moment';
export const folderName = (p: Item) => p.group_no ? `${String(p.group_no).padStart(3, '0')} ${slug(p.group_title ?? '')}` : null;

// pages are fetched as we go, so presigned URLs (1 h) are always fresh
async function* allPhotos(only?: Set<string>) {
  let cursor: string | null = null;
  do {
    const url = '/photos?replay=1' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : '');
    const r: { items: Item[]; next: string | null } = await api(url, { admin: true }).catch(async () => { await new Promise(r => setTimeout(r, 3000)); return api(url, { admin: true }); }); // one retry for a blip
    for (const p of r.items) if (!only || only.has(p.id)) yield p;
    cursor = r.next;
  } while (cursor);
}

async function fetchRetry(url: string) {
  for (let i = 0; ; i++) {
    try { const r = await fetch(url); if (r.ok && r.body) return r; throw new Error(String(r.status)); }
    catch (e) { if (i >= 1) throw e; await new Promise(r => setTimeout(r, 2000)); }
  }
}

export const canPickFolder = () => 'showDirectoryPicker' in window;

export async function downloadAll(total: number, label: string, onProgress: (p: Progress) => void, only?: Set<string>) {
  const prog: Progress = { done: 0, total: only?.size ?? total, bytes: 0, failed: [], finished: false, mode: canPickFolder() ? 'folder' : 'zip' };
  const tick = () => onProgress({ ...prog });

  let dir: any;
  if (prog.mode === 'folder') {
    // cancel = stop quietly; picker blocked (policy, iframe) = fall back to ZIPs
    try { dir = await (window as any).showDirectoryPicker({ mode: 'readwrite', startIn: 'pictures' }); }
    catch (e: any) { if (e?.name === 'AbortError') throw e; prog.mode = 'zip'; }
  }
  if (prog.mode === 'folder') {
    const queue = allPhotos(only), dirs = new Map<string, Promise<any>>();
    const into = (p: Item) => { const f = folderName(p); if (!f) return dir; if (!dirs.has(f)) dirs.set(f, dir.getDirectoryHandle(f, { create: true })); return dirs.get(f)!; };
    const worker = async () => {
      for (;;) {
        let next: IteratorResult<Item>;
        try { next = await queue.next(); } catch { prog.stopped = true; return; } // the list stopped loading: keep what's saved, say so
        const { value: p, done } = next;
        if (done) return;
        try {
          const res = await fetchRetry(p.url);
          const fh = await (await into(p)).getFileHandle(fileName(p), { create: true });
          await res.body!.pipeTo(await fh.createWritable());
          prog.bytes += p.size;
        } catch { prog.failed.push(p); }
        prog.done++; tick();
      }
    };
    await Promise.all([worker(), worker(), worker()]); // 3 at a time
  } else {
    let chunks: Uint8Array[] = [], size = 0, part = 0, zip: Zip | null = null;
    const save = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(chunks as BlobPart[], { type: 'application/zip' }));
      a.download = `${safe(label)}-photos-${part}.zip`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    };
    const close = () => new Promise<void>(res => { if (!zip) return res(); const z = zip; zip = null; z.ondata = (_e, d, final) => { chunks.push(d); if (final) { save(); res(); } }; z.end(); });
    try { for await (const p of allPhotos(only)) {
      try {
        if (p.size > ZIP_PART) throw new Error('big'); // a 1 GB video read whole crashes the tab: listed as failed, saved one by one in Chrome or Edge
        const buf = new Uint8Array(await (await fetchRetry(p.url)).arrayBuffer());
        if (zip && size + buf.length > ZIP_PART) await close();
        if (!zip) { chunks = []; size = 0; part++; zip = new Zip((_e, d) => chunks.push(d)); }
        const f = folderName(p), entry = new ZipPassThrough((f ? f + '/' : '') + fileName(p));
        entry.mtime = new Date(when(p) * 1000);
        zip.add(entry); entry.push(buf, true);
        size += buf.length; prog.bytes += p.size;
      } catch { prog.failed.push(p); }
      prog.done++; tick();
    } } catch { prog.stopped = true; } // the list stopped loading: still save the part being built
    await close();
  }
  prog.finished = true; tick();
  if (prog.done > prog.failed.length) await api('/event/exported', { body: {}, admin: true }).catch(() => {});
  return prog;
}
