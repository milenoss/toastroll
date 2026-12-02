import { useState } from 'react';
import { Nav, Link, TableCard } from './ui';
import { Footer } from './Landing';
import { PhotoGrid, Viewer } from './Photos';
import type { Photo } from './api';

// /sample-album: what guests and couples get, with no sign-up and no API calls.
// Photos are from the founders' own wedding (shown as Tim & Kylie), used with the photographer's permission; captioned by moment, never by a made-up guest.
export const SAMPLE_URL = 'https://toastroll.com/sample-album';
const PHOTOS: Photo[] = ([
  ['fireworks', 'Fireworks'], ['sparklers', 'Sparkler exit'], ['dance', 'Dance floor'],
  ['toast', 'The toast'], ['ceremony', 'Ceremony'], ['speech', 'Speeches', true],
] as [string, string, boolean?][]).map(([f, by, hidden]) => ({
  id: f, by, type: 'image/jpeg', size: 0, created_at: 0, hidden: !!hidden, name: f + '.jpg', url: `/sample/${f}.jpg`, thumb: `/sample/${f}-t.jpg`,
}));
const GUEST = PHOTOS.filter(p => !p.hidden);

export function SampleAlbum() {
  const [couple, setCouple] = useState(false), [msg, setMsg] = useState(''), [view, setView] = useState<Photo | null>(null);
  const list = couple ? PHOTOS : GUEST;
  const nav = (d: 1 | -1) => view && setView(list[(list.findIndex(p => p.id === view.id) + d + list.length) % list.length]);
  return (
    <>
      <Nav />
      <div className="sample-banner"><div className="in">
        <p><b>Sample album.</b> This is what guests see when they scan the QR on their table. Real wedding photos, used with the photographer’s permission.</p>
        <Link to="/new">Make one for your wedding →</Link>
      </div></div>
      <main><section className="screen sample">
        <div className="sample-top">
          <div className="sample-card"><TableCard code="SAMPLE00" names="Tim & Kylie" url={SAMPLE_URL} /></div>
          <p className="note sample-cap"><span className="wide">Scan this with your phone to try it like a guest.</span><span className="narrow-only">This is the card on each table. You’re already on the page it opens.</span></p>
          <div className="seg" role="group" aria-label="Whose view">
            <button type="button" aria-pressed={!couple} onClick={() => { setCouple(false); setMsg(''); }}>What guests see</button>
            <button type="button" aria-pressed={couple} onClick={() => { setCouple(true); setMsg(''); }}>What you see</button>
          </div>
        </div>
        <div className="guest">
          {couple ? <>
            <div className="guest-head"><span className="eyebrow">Your dashboard · Photos</span><h1 className="h-lg">Tim &amp; Kylie’s album</h1>
              <span className="cap muted">{PHOTOS.length} photos · 1 hidden from guests</span></div>
            <button type="button" className="btn block" aria-disabled="true" onClick={() => setMsg('Downloads are off in the sample. In your album, Download all saves everything, one folder per guest.')}>Download all</button>
          </> : <>
            <div className="guest-head"><span className="eyebrow">You’re at</span><h1 className="h-lg">Tim &amp; Kylie</h1><span className="cap muted">October 2026</span></div>
            <button type="button" className="btn block big-pick" aria-disabled="true" onClick={() => setMsg('Uploads are off in the sample. At a real wedding this opens the guest’s camera roll. No app, no account.')}>Choose photos and videos</button>
          </>}
          <p className="note" aria-live="polite" style={{ textAlign: 'center', margin: 0, minHeight: '1.45em' }}>{msg}</p>
          <div style={{ display: 'grid', gap: 12 }}>
            <span className="eyebrow">The album · {list.length}</span>
            <PhotoGrid items={list} admin={couple} onOpen={setView} />
          </div>
          {couple && <p className="note" style={{ margin: 0 }}>In your album you can also filter by guest, hide or delete any photo, and turn album viewing off for guests.</p>}
        </div>
      </section>
      <section className="lp-end in"><div className="lp-in">
        <h2>Want this for <em>your</em> wedding?</h2>
        <p className="sample-endp">Setup is free. The album opens for $39, once, and guests never pay.</p>
        <div className="lp-endcta"><Link to="/new" className="btn lp-y lp-big">Create your wedding, free →</Link><span>No card needed</span></div>
      </div></section></main>
      {view && <Viewer photo={view} sample onClose={() => setView(null)} onNav={nav} />}
      <Footer />
    </>
  );
}
