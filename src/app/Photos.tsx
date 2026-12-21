import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Photo } from './api';
import { toast } from './ui';

const kind = (p: Photo) => p.type.startsWith('audio/') ? 'note' : p.type.startsWith('video/') ? 'video' : p.thumb ? 'img' : 'heic';

export function Tile({ p, admin }: { p: Photo; admin?: boolean }) {
  const k = kind(p);
  return <>
    {k === 'img' && <img src={p.thumb!} alt="" loading="lazy" />}
    {/* a grid of videos would fetch every original: its thumb if it has one, else a play mark; the viewer plays it */}
    {k === 'video' && (p.thumb ? <img src={p.thumb} alt="" loading="lazy" /> : <span className="ph" aria-hidden="true">▶</span>)}
    {k === 'heic' && <span className="ph">Preview not available</span>}
    {k === 'note' && <span className="ph"><span aria-hidden="true">🎙️ ▶</span><br />Voice note</span>}
    {k === 'video' && <span className="flag">Video</span>}
    {admin && p.hidden && <span className="flag">Hidden</span>}
    <span className="meta">{p.by || 'Guest'}</span>
  </>;
}

export function PhotoGrid({ items, admin, onOpen, selected, onToggle, onUnhide, mine }: {
  items: Photo[]; admin?: boolean; onOpen: (p: Photo) => void;
  selected?: Set<string> | null; onToggle?: (id: string) => void; onUnhide?: (p: Photo) => void; mine?: (p: Photo) => boolean;
}) {
  return (
    <div className="grid">
      {items.map(p => (
        <div key={p.id} className="tile-wrap">
          <button className={`tile ${kind(p)}${admin && p.hidden ? ' hidden-item' : ''}${selected?.has(p.id) ? ' picked' : ''}`}
            aria-label={`${p.type.startsWith('audio/') ? 'Voice note' : p.type.startsWith('video/') ? 'Video' : 'Photo'} by ${p.by || 'a guest'}${admin && p.hidden ? ', hidden' : ''}`}
            aria-pressed={selected ? selected.has(p.id) : undefined}
            onClick={() => selected && onToggle ? onToggle(p.id) : onOpen(p)}>
            <Tile p={p} admin={admin} />
          </button>
          {admin && p.hidden && !selected && onUnhide && <button className="btn small tile-action" onClick={() => onUnhide(p)}>Unhide</button>}
          {mine?.(p) && <span className="flag mine">Yours</span>}
        </div>
      ))}
    </div>
  );
}

export function Viewer({ photo, admin, sample, onClose, onHide, onDelete, onReport, onUndo, onNav, extra }: {
  photo: Photo; admin?: boolean; sample?: boolean; onClose: () => void; onHide?: () => void; onDelete?: () => void;
  onReport?: (reason: string) => Promise<void>; onUndo?: () => void; onNav?: (dir: 1 | -1) => void; extra?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null), nav = useRef(onNav);
  nav.current = onNav;
  const [confirmDel, setConfirmDel] = useState(false), [report, setReport] = useState<'' | 'ask' | 'sent'>('');
  useEffect(() => { setConfirmDel(false); setReport(''); }, [photo.id]);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('button')?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      // arrows on a playing video or voice note scrub it; they move to the next photo everywhere else
      if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !(e.target as HTMLElement | null)?.closest?.('video, audio, input')) nav.current?.(e.key === 'ArrowRight' ? 1 : -1);
      if (e.key === 'Tab' && ref.current) { // keep focus inside the dialog
        const f = [...ref.current.querySelectorAll<HTMLElement>('button, a, input')];
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1)?.focus(); }
        else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0]?.focus(); }
      }
    };
    addEventListener('keydown', key);
    return () => { removeEventListener('keydown', key); opener?.focus(); };
  }, []);
  const k = kind(photo);
  return (
    <div className="viewer" role="dialog" aria-modal="true" aria-label={`Photo by ${photo.by || 'a guest'}`} ref={ref}>
      <header><span className="cap">{photo.by || 'Guest'}{!sample && ' · ' + new Date(photo.created_at * 1000).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}</span>
        <div className="btns">{onNav && <><button className="btn ghost small" aria-label="Previous photo" onClick={() => onNav(-1)}>‹</button><button className="btn ghost small" aria-label="Next photo" onClick={() => onNav(1)}>›</button></>}
          <button className="btn ghost small" onClick={onClose}>Close</button></div></header>
      <div className="stage">
        {k === 'note' ? <audio src={photo.url} controls autoPlay /> : k === 'video' ? <video src={photo.url} controls playsInline /> : k === 'img' ? <img key={photo.id} src={photo.url} alt="" onError={e => { const img = e.currentTarget; img.onerror = null; if (photo.thumb && img.src !== photo.thumb) img.src = photo.thumb; }} /> : <div className="tile heic" style={{ width: 'min(70vw,60vh)' }}><span className="ph">Preview not available. Download to view.</span></div>}
      </div>
      <footer>
        <div className="btns">
          {sample ? <span className="cap" role="status">Download is off in the sample</span> : <a className="btn small invert" href={photo.url}>Download</a>}
          {onUndo && <button className="btn ghost small" onClick={onUndo}>Undo my upload</button>}
          {extra}
          {admin && <><button className="btn ghost small" onClick={onHide}>{photo.hidden ? 'Unhide' : 'Hide from guests'}</button>
            <button className="btn ghost small" onClick={() => setConfirmDel(true)}>Delete</button></>}
        </div>
        {onReport && report !== 'sent' && <button className="link" style={{ color: 'var(--moss)' }} onClick={() => setReport('ask')}>Report</button>}
        {confirmDel && <div className="confirm"><span>Delete this {k === 'video' ? 'video' : k === 'note' ? 'voice note' : 'photo'} for good? This can't be undone.</span>
          <button className="btn small danger" onClick={onDelete}>Delete</button><button className="btn ghost small dark-text" onClick={() => setConfirmDel(false)}>Cancel</button></div>}
        {report === 'ask' && <div className="confirm"><span>Why are you reporting this?</span>
          {[['inappropriate', 'Inappropriate'], ['me_or_my_child', 'Shows me or my child'], ['other', 'Other']].map(([v, l]) =>
            <button key={v} className="btn ghost small dark-text" onClick={() => onReport!(v).then(() => setReport('sent'), e => toast(e.message))}>{l}</button>)}</div>}
        {report === 'sent' && <div className="confirm" role="status">Thanks. We'll review this.</div>}
      </footer>
    </div>
  );
}
