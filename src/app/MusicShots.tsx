import { useRef, useState } from 'react';
import { api } from './api';
import { toast, useBusy, useEditing } from './ui';
import { Field } from './Couple';
import { LABELS, CUE_KEYS, SHOT_KEYS, type CueKey, type ShotKey } from './supplierText';
import { Sheet, Unlock, errMsg, plans, type Cue, type Day, type Plan, type Shot } from './DayPlan';
import { momentEmoji } from './emoji';
import { fmtTime, doneTime, type Moment } from '../worker/dayplan';
import { doneCounts } from './homeData';
import { Stage } from './Stage';
import { roleName } from './SuppliersTab';

const EN = LABELS.en;
// "n of m taken" with a bar, as in the sample
const Progress = ({ n, m, word }: { n: number; m: number; word: string }) => m > 0
  ? <div className="ms-prog"><span><b>{n} of {m}</b> {word}</span><div className="pr" role="progressbar" aria-valuemin={0} aria-valuemax={m} aria-valuenow={n} aria-label={`${n} of ${m} ${word}`}><i style={{ width: `${Math.round(n / m * 100)}%` }} /></div></div>
  : null;
const shotText = (s: Shot) => s.text ?? EN.shot[s.preset_key as ShotKey] ?? '';
const cueWhen = (c: Cue) => c.trigger_key ? EN.cue[c.trigger_key as CueKey] : c.trigger_text;

// shared by both pages: who ticked it off, and the inline delete confirm
function useRows(day: Day, reload: () => Promise<unknown>) {
  const [confirm, setConfirm] = useState<string | null>(null); // a cue or shot id
  const [busy, run] = useBusy();
  const by = (x: Cue | Shot) => { const n = day.suppliers.find(s => s.id === x.done_by)?.name; return x.done_at != null ? <span className="cap">✓ {doneTime(x.done_at, day.basics.tz)}{n && ` · ${n}`}</span> : null; };
  const has = (...roles: string[]) => day.suppliers.some(s => roles.includes(s.role));
  const del = (kind: 'cues' | 'shots', id: string) => run(async () => {
    try { await api(`/event/day/${kind}/${id}`, { method: 'DELETE', admin: true }); setConfirm(null); await reload(); }
    catch (e) { toast(errMsg(e)); }
  });
  const acts = (kind: 'cues' | 'shots', id: string, name: string, q: string, edit: () => void) => confirm === id
    ? <div className="confirm-row" role="group" aria-label={'Confirm ' + q}>
      <span>{q}</span>
      <button className="btn danger small" disabled={busy} onClick={() => del(kind, id)}>Delete</button>
      <button className="btn ghost small" autoFocus onClick={() => setConfirm(null)}>Keep</button>
    </div>
    : <span className="btns">
      <button className="btn ghost small" aria-label={'Edit ' + name} onClick={edit}>Edit</button>
      <button className="btn ghost small" aria-label={'Delete ' + name} onClick={() => setConfirm(id)}>Delete</button>
    </span>;
  return { confirm, by, has, acts };
}

export function MusicTab({ wedding, day, reload, goDay }: { wedding: string; day: Day; reload: () => Promise<unknown>; goDay: () => void }) {
  const [cue, setCue] = useState<Cue | 'new' | null>(null);
  const { confirm, by, has, acts } = useRows(day, reload);
  useEditing(!!cue || !!confirm);
  const { moments, cues } = day, [n, m] = doneCounts(day).songs;
  // songs in the order they play: by moment time, then the order they were added
  const list = moments.flatMap(mo => cues.filter(c => c.moment_id === mo.id).map(c => ({ c, mo })));
  // the record player: tap a song and the needle drops on it (looks only: we keep names and links, not the music)
  const [on, setOn] = useState<string | null>(null), k = list.findIndex(x => x.c.id === on), now = list[k]?.c;
  const guests = Math.min(6, list.length);
  const ps = plans(day, wedding);
  return (
    <div className="dayplan ms">
      <Stage kind="music" wait="Setting up the record player…" labels={[]} pick={() => {}} sync={o => {
        o.crowd(guests); o.dance(list.slice(0, guests).map(x => x.c.done_at != null));
        o.label(now ? now.song : 'Toast Roll', now ? now.artist || fmtTime(list[k].mo.start_min) : list.length ? `${list.length} must-play ${list.length === 1 ? 'song' : 'songs'}` : 'Your songs');
        o.focus(now && k < guests ? k : -1); o.play(!!now, performance.now());
      }} />
      {list.length > 0 && <div className="now mm-now ms-now">
        <button type="button" className="play" aria-label={now ? 'Lift the needle' : 'Put on the first song'} onClick={() => setOn(now ? null : list[0].c.id)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">{now ? <rect x="7" y="7" width="10" height="10" rx="1.500" /> : <path d="M8 5.500v13l10.500-6.500z" />}</svg></button>
        <div><b>{now ? now.song : 'On the record'}</b><span>{now ? [now.artist, `${fmtTime(list[k].mo.start_min)} ${list[k].mo.title}`].filter(Boolean).join(' · ') : 'Tap a song to put it on. Played songs keep their guest dancing.'}</span></div>
      </div>}
      <section className="ms-sec ms-card" aria-labelledby="pl-h">
        <h3 id="pl-h" className="eyebrow">{ps.length > 1 ? 'Playlists' : 'Playlist'}</h3>
        <p className="note">Make the playlist in Spotify, Apple Music or YouTube Music, then paste its share link. Your DJ or band gets an Open playlist button.</p>
        <ul className="ms-list">{ps.map(p => <Playlist key={p.day} p={p} one={ps.length === 1} reload={reload} />)}</ul>
      </section>
      <section className="ms-sec">
        <div className="dp-head"><h3 className="ms-h">Must-play songs</h3>
          {moments.length > 0 && <button className="btn small" onClick={() => setCue('new')}>+ Song</button>}</div>
        <Progress n={n} m={m} word="played" />
        {moments.length === 0 ? <div className="empty"><p>Add your timeline first, so each song has a moment.</p><button className="btn small" onClick={goDay}>Go to Day plan</button></div> : <>
          {cues.length > 0 && !has('dj', 'band') && <p className="note">No DJ or band yet. Add them in Suppliers so they see this.</p>}
          {list.length === 0 ? <p className="note">No songs yet. Add the ones your DJ or band must play, and when.</p>
            : <ul className="ms-list ms-card">{list.map(({ c, mo }) => (
              <li key={c.id} className={'ms-row' + (c.done_at != null ? ' done' : '')}>
                <button type="button" className="ms-t ms-on" aria-pressed={on === c.id} aria-label={`${on === c.id ? 'Lift the needle off' : 'Put on'} ${c.song}`} onClick={() => setOn(on === c.id ? null : c.id)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">{on === c.id ? <rect x="7" y="7" width="10" height="10" rx="1.500" /> : <path d="M8 5.500v13l10.500-6.500z" />}</svg><time>{fmtTime(mo.start_min)}</time></button>
                <span className="ms-g"><b>{c.song}</b>{c.artist && <> · {c.artist}</>}
                  <small>{momentEmoji(mo.title) && <span aria-hidden="true">{momentEmoji(mo.title)} </span>}{[mo.title, cueWhen(c), c.signal_by].filter(Boolean).join(' · ')}</small> {by(c)}</span>
                {acts('cues', c.id, c.song, `Delete ${c.song}?`, () => setCue(c))}
              </li>
            ))}</ul>}
        </>}
      </section>
      {cue && <CueSheet day={day} c={cue === 'new' ? null : cue} reload={reload} close={() => setCue(null)} />}
    </div>
  );
}

export function ShotsTab({ day, reload }: { day: Day; reload: () => Promise<unknown> }) {
  const [shot, setShot] = useState<Shot | 'new' | null>(null);
  const [common, setCommon] = useState(false);
  const { confirm, by, has, acts } = useRows(day, reload);
  useEditing(!!shot || common || !!confirm);
  const { moments, shots } = day, [n, m] = doneCounts(day).shots;
  const shotRow = (s: Shot) => (
    <li key={s.id} className={'ms-row' + (s.done_at != null ? ' done' : '')}>
      <span className="ms-star" aria-label={s.must ? 'Must-have' : undefined}>{s.must ? '★' : ''}</span>
      <span className="ms-g"><b>{shotText(s)}</b>{s.people && <small>{s.people}</small>} {by(s)}</span>
      {acts('shots', s.id, shotText(s), 'Remove this photo from the list?', () => setShot(s))}
    </li>
  );
  const anyTime = shots.filter(s => !s.moment_id);
  return (
    <div className="dayplan ms">
      <ShootStage day={day} n={n} m={m} />
      <MoodBoard day={day} reload={reload} />
      <section className="ms-sec">
        <div className="dp-head"><h3 className="ms-h">Shot list</h3>
          <span className="btns">
            <button className="btn small" onClick={() => setCommon(true)}>Add common photos</button>
            <button className="btn ghost small" onClick={() => setShot('new')}>+ Custom photo</button>
          </span></div>
        <Progress n={n} m={m} word="taken" />
        {shots.length > 0 && !has('photographer', 'videographer') && <p className="note">No photographer or videographer yet. Add them in Suppliers so they see this.</p>}
        {shots.length === 0 && <p className="note">No photos yet. Start with the common ones: each lands on its moment in your timeline.</p>}
        {moments.map(mo => { const xs = shots.filter(s => s.moment_id === mo.id); return xs.length > 0 && (
          <div key={mo.id} className="ms-item ms-card"><h4 className="ms-mo"><time>{fmtTime(mo.start_min)}</time> {momentEmoji(mo.title) && <span aria-hidden="true">{momentEmoji(mo.title)} </span>}{mo.title}</h4><ul className="ms-list">{xs.map(shotRow)}</ul></div>
        ); })}
        {anyTime.length > 0 && <div className="ms-item ms-card"><h4 className="ms-mo">{EN.anyTime}</h4><ul className="ms-list">{anyTime.map(shotRow)}</ul></div>}
      </section>
      {shot && <ShotSheet day={day} s={shot === 'new' ? null : shot} reload={reload} close={() => setShot(null)} />}
      {common && <CommonSheet day={day} reload={reload} close={() => setCommon(false)} />}
    </div>
  );
}

// the shoot: the couple posing, up to two of their photographers around them. The photographer ticks shots on their own page;
// the dashboard hears of it by reload or the wedding-day poll, so a rise in the count while this is open fires the flash
function ShootStage({ day, n, m }: { day: Day; n: number; m: number }) {
  const crew = day.suppliers.filter(s => s.role === 'photographer' || s.role === 'videographer').slice(0, 2), seen = useRef<number | null>(null);
  const toSup = () => { location.hash = 'suppliers'; };
  return (
    <Stage kind="shoot" wait="Setting up the shoot…" pick={toSup} sync={o => {
      o.crew(crew.length ? crew.map(s => ({ who: s.role === 'videographer' ? 'video' : 'elena' })) : [{ who: 'elena' }]); o.focus(-1);
      if (seen.current !== null && n > seen.current) o.snap(performance.now());
      seen.current = n; o.cheer(m > 0 && n === m);
    }} labels={(crew.length ? crew.map(s => ({ key: s.id, name: `${s.name}, ${roleName(s.role)}. Open Suppliers`, text: <>{s.name}<b>{roleName(s.role)}</b></> }))
      : [{ key: 'none', name: 'No photographer yet. Open Suppliers', text: <>No photographer yet</> }]).map((x, i) => ({ ...x, at: (o: any) => o.ready(i) ? o.at(i) : null, act: toSup }))} />
  );
}

function Playlist({ p, one, reload }: { p: Plan; one: boolean; reload: () => Promise<unknown> }) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(p.playlist ?? '');
  const [err, setErr] = useState('');
  const [busy, run] = useBusy();
  useEditing(edit);
  const label = one ? 'Playlist' : p.name;
  const save = () => run(async () => {
    try { await api('/event/day/days/' + p.off, { method: 'PUT', body: { playlist: v.trim() }, admin: true }); await reload(); setEdit(false); setErr(''); }
    catch (e) { setErr(errMsg(e)); }
  });
  return (
    <li className="ms-row">
      {edit ? <form className="rename" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', width: '100%' }} onSubmit={e => { e.preventDefault(); save(); }} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setEdit(false); } }}>
        <label htmlFor={'pl-' + p.off} className="sr-only">{label} playlist link</label>
        <input id={'pl-' + p.off} type="url" autoFocus maxLength={300} placeholder="https://open.spotify.com/playlist/…" value={v} onChange={e => setV(e.target.value)} />
        <span className="btns"><button className="btn small" disabled={busy}>Save</button><button type="button" className="btn ghost small" onClick={() => setEdit(false)}>Cancel</button></span>
        {err && <p className="err" role="alert">{err}</p>}
      </form> : <>
        <span>{!one && <><strong>{momentEmoji(p.name) && <span aria-hidden="true">{momentEmoji(p.name)} </span>}{p.name}</strong><br /></>}
          {p.playlist ? <a className="link" href={p.playlist} target="_blank" rel="noopener noreferrer" style={{ overflowWrap: 'anywhere' }}>{p.playlist.replace(/^https?:\/\//, '').slice(0, 48)}</a> : <span className="note">No playlist yet</span>}</span>
        <button className="btn ghost small" aria-label={(p.playlist ? 'Edit ' : 'Add ') + label + ' playlist'} onClick={() => setEdit(true)}>{p.playlist ? 'Edit' : '+ Add link'}</button>
      </>}
    </li>
  );
}

// downscale to 2000px JPEG before upload; anything the browser can't decode goes as is
async function shrink(file: File): Promise<Blob> {
  let bmp: ImageBitmap | undefined;
  const c = document.createElement('canvas');
  try {
    bmp = await createImageBitmap(file);
    const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise<Blob>(r => c.toBlob(b => r(b ?? file), 'image/jpeg', 0.85));
  } catch { return file; }
  finally { bmp?.close(); c.width = c.height = 0; }
}

function MoodBoard({ day, reload }: { day: Day; reload: () => Promise<unknown> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState<string | null>(null); // null = not editing
  const [err, setErr] = useState(''), [ask, setAsk] = useState<string | null>(null); // a mood photo id waiting for its delete confirm
  useEditing(!!busy || link != null || !!ask);
  const full = day.plan === 'full', left = 30 - day.mood.length;
  const upload = async (files: FileList) => {
    setErr('');
    const fs = [...files].slice(0, left), msgs: string[] = [];
    for (const [i, f] of fs.entries()) {
      setBusy(`Adding ${i + 1} of ${fs.length}…`);
      try { await api('/event/day/mood', { method: 'POST', raw: await shrink(f), admin: true }); }
      catch (e) { msgs.push(`${f.name}: ${errMsg(e)}`); break; }
    }
    if (files.length > left) msgs.push(`Only ${left} more fit: the mood board holds 30 photos.`);
    setErr(msgs.join(' '));
    await reload(); setBusy(null);
  };
  // true once saved; on failure the error shows and the caller keeps what was typed
  const call = (path: string, method: string, body?: unknown) => api(path, { method, body, admin: true }).then(async () => { setErr(''); await reload(); return true; }, e => { setErr(errMsg(e)); return false; });
  return (
    <section className="ms-sec" aria-labelledby="mood-h">
      <h3 id="mood-h" className="ms-h">Mood board</h3>
      <p className="note">Photos of the looks, poses and light you love. Your photographer and videographer see them on their page.</p>
      {full && day.mood.length > 0 && <div className="line" aria-label="Mood board">
        <svg viewBox="0 0 1000 80" preserveAspectRatio="none" aria-hidden="true"><path d="M0 18Q250 62 500 48T1000 18" vector-effect="non-scaling-stroke" /></svg>
        {day.mood.slice(0, 5).map((m, i) => <a key={m.id} className="peg" href={m.url} target="_blank" rel="noopener noreferrer" aria-label={m.caption || `Mood board photo ${i + 1}`}><img src={m.url} alt="" /></a>)}
      </div>}
      {!full ? <div className="btns"><span className="note">The mood board comes with the Full wedding.</span><Unlock plan={day.plan} label="Unlock" /></div> : <div className="ms-card ms-mood">
        <div className="ms-row">
          {link == null ? <>
            <span>{day.mood_link ? <a className="link" href={day.mood_link} target="_blank" rel="noopener noreferrer" style={{ overflowWrap: 'anywhere' }}>{day.mood_link.replace(/^https?:\/\//, '').slice(0, 48)}</a> : <span className="note">No Pinterest board linked</span>}</span>
            <button className="btn ghost small" onClick={() => setLink(day.mood_link ?? '')}>{day.mood_link ? 'Edit link' : '+ Pinterest board'}</button>
          </> : <form className="rename" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', width: '100%' }} onSubmit={e => { e.preventDefault(); call('/event/day/mood-link', 'PUT', { link: link.trim() }).then(ok => { if (ok) setLink(null); }); }} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setLink(null); } }}>
            <label htmlFor="mood-link" className="sr-only">Pinterest board link</label>
            <input id="mood-link" type="url" autoFocus maxLength={300} placeholder="https://pinterest.com/…" value={link} onChange={e => setLink(e.target.value)} />
            <span className="btns"><button className="btn small">Save</button><button type="button" className="btn ghost small" onClick={() => setLink(null)}>Cancel</button></span>
          </form>}
        </div>
        {day.mood.length > 0 && <ul className="mood-grid">{day.mood.map((m, i) => (
          <li key={m.id}>
            <a href={m.url} target="_blank" rel="noopener noreferrer"><img src={m.url} alt={m.caption || `Mood board photo ${i + 1}`} loading="lazy" /></a>
            <input aria-label={`Caption for photo ${i + 1}`} placeholder="Add a note" maxLength={120} defaultValue={m.caption ?? ''}
              onBlur={e => { if (e.target.value.trim() !== (m.caption ?? '')) call('/event/day/mood/' + m.id, 'PATCH', { caption: e.target.value }); }} />
            {ask === m.id ? <span className="confirm-row" role="group" aria-label={`Confirm remove photo ${i + 1}`}><span>Remove this photo?</span>
              <button className="btn danger small" onClick={() => { setAsk(null); call('/event/day/mood/' + m.id, 'DELETE'); }}>Remove</button>
              <button className="btn ghost small" autoFocus onClick={() => setAsk(null)}>Keep</button></span>
              : <button className="btn ghost small" aria-label={`Remove photo ${i + 1}`} onClick={() => setAsk(m.id)}>Remove</button>}
          </li>
        ))}</ul>}
        {left > 0 && <div><button className="btn small" disabled={!!busy} onClick={() => file.current?.click()}>{busy ?? `+ Add photos${day.mood.length ? ` (${left} left)` : ''}`}</button>
          <input ref={file} type="file" accept="image/*" multiple hidden onChange={e => { if (e.target.files?.length) upload(e.target.files); e.target.value = ''; }} /></div>}
        {err && <p className="err" role="alert">{err}</p>}
      </div>}
    </section>
  );
}

function CueSheet({ day, c, reload, close }: { day: Day; c: Cue | null; reload: () => Promise<unknown>; close: () => void }) {
  const [f, setF] = useState({
    m: c?.moment_id ?? day.moments[0].id, song: c?.song ?? '', artist: c?.artist ?? '', trig: c ? (c.trigger_key ?? 'other') : 'start', text: c?.trigger_text ?? '',
    signal: c?.signal_by ?? '', link: c?.link ?? '',
  });
  const [err, setErr] = useState('');
  const [busy, run] = useBusy();
  const save = () => run(async () => {
    if (!f.song.trim()) return setErr('Enter the song.');
    if (f.trig === 'other' && !f.text.trim()) return setErr('Describe when to start.');
    const body = {
      moment_id: f.m, song: f.song.trim(), artist: f.artist.trim(), signal_by: f.signal.trim(), link: f.link.trim(),
      trigger_key: f.trig === 'other' ? '' : f.trig, trigger_text: f.trig === 'other' ? f.text.trim() : '',
    };
    try { await api('/event/day/cues' + (c ? '/' + c.id : ''), { method: c ? 'PATCH' : 'POST', body, admin: true }); await reload(); close(); }
    catch (e) { setErr(errMsg(e)); }
  });
  return (
    <Sheet title={c ? 'Edit song' : 'Song'} close={close}>
      <form className="sheet-form" onSubmit={e => { e.preventDefault(); save(); }}>
        <div className="field"><label htmlFor="c-m">Moment</label>
          <select id="c-m" value={f.m} onChange={e => setF({ ...f, m: e.target.value })}>
            {day.moments.map(m => <option key={m.id} value={m.id}>{fmtTime(m.start_min)} {m.title}</option>)}</select></div>
        <Field id="c-song" label="Song" required maxLength={120} placeholder="Perfect" value={f.song} onChange={e => setF({ ...f, song: e.target.value })} />
        <Field id="c-artist" label="Artist" maxLength={80} placeholder="Ed Sheeran" value={f.artist} onChange={e => setF({ ...f, artist: e.target.value })} />
        <div className="field"><label htmlFor="c-trig">When to start</label>
          <select id="c-trig" value={f.trig} onChange={e => setF({ ...f, trig: e.target.value })}>
            {CUE_KEYS.map(k => <option key={k} value={k}>{EN.cue[k]}</option>)}<option value="other">Something else…</option></select></div>
        {f.trig === 'other' && <Field id="c-text" label="Describe when" maxLength={160} value={f.text} onChange={e => setF({ ...f, text: e.target.value })} />}
        <Field id="c-signal" label="Who gives the signal" maxLength={80} placeholder="e.g. Sofia, venue planner" value={f.signal} onChange={e => setF({ ...f, signal: e.target.value })} />
        <Field id="c-link" label="Listen link" type="url" maxLength={300} placeholder="https://…" value={f.link} onChange={e => setF({ ...f, link: e.target.value })} />
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn block" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Sheet>
  );
}

// where each common photo usually happens; first matching moment wins, else Any time
const WHERE: Record<ShotKey, RegExp> = {
  rings: /getting ready|prep/i, details: /getting ready|prep/i, getting_ready: /getting ready|prep/i, first_look: /first look|portrait/i,
  procession: /ceremony|vows|church|pheras|nikah/i, vows: /ceremony|vows|church|pheras|nikah/i, ring_exchange: /ceremony|vows|church|pheras|nikah/i,
  kiss: /ceremony|vows|church/i, exit: /ceremony|church/i, couple: /portrait|couple/i,
  family_both: /family|group|drinks|cocktail|aperitiv/i, family_each: /family|group|drinks|cocktail|aperitiv/i, party: /group|drinks|cocktail|aperitiv/i,
  grandparents: /family|group|drinks|cocktail|aperitiv/i, candid: /drinks|cocktail|aperitiv|party/i, venue: /dinner|lunch|reception/i,
  cake: /cake/i, first_dance: /first dance/i, speeches: /speech|toast/i, fireworks: /firework|sparkler/i,
};
export const guess = (k: ShotKey, ms: Moment[]) => ms.find(m => WHERE[k].test(m.title))?.id ?? '';

const WhenSelect = ({ id, day, value, onChange }: { id: string; day: Day; value: string; onChange: (v: string) => void }) => (
  <select id={id} value={value} onChange={e => onChange(e.target.value)}>
    <option value="">{EN.anyTime}</option>
    {day.moments.map(m => <option key={m.id} value={m.id}>{fmtTime(m.start_min)} {m.title}</option>)}
  </select>
);

function ShotSheet({ day, s, reload, close }: { day: Day; s: Shot | null; reload: () => Promise<unknown>; close: () => void }) {
  const preset = !!s?.preset_key;
  const [f, setF] = useState({ text: s?.text ?? '', people: s?.people ?? '', when: s?.moment_id ?? '', must: !!s?.must });
  const [err, setErr] = useState('');
  const [busy, run] = useBusy();
  const save = () => run(async () => {
    if (!preset && !f.text.trim()) return setErr('Describe the photo.');
    const body = { ...(preset ? {} : { text: f.text.trim() }), people: f.people.trim(), moment_id: f.when || null, must: f.must };
    try { await api('/event/day/shots' + (s ? '/' + s.id : ''), { method: s ? 'PATCH' : 'POST', body, admin: true }); await reload(); close(); }
    catch (e) { setErr(errMsg(e)); }
  });
  return (
    <Sheet title={s ? 'Edit photo' : 'Custom photo'} close={close}>
      <form className="sheet-form" onSubmit={e => { e.preventDefault(); save(); }}>
        {preset ? <p><strong>{EN.shot[s!.preset_key as ShotKey]}</strong></p>
          : <Field id="s-text" label="What" required maxLength={160} value={f.text} onChange={e => setF({ ...f, text: e.target.value })} />}
        <Field id="s-people" label="Who's in it" maxLength={120} placeholder="e.g. Grandma Rosa" value={f.people} onChange={e => setF({ ...f, people: e.target.value })} />
        <div className="field"><label htmlFor="s-when">When</label><WhenSelect id="s-when" day={day} value={f.when} onChange={when => setF({ ...f, when })} /></div>
        <label className="switch"><input type="checkbox" checked={f.must} onChange={e => setF({ ...f, must: e.target.checked })} />Must-have</label>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn block" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Sheet>
  );
}

function CommonSheet({ day, reload, close }: { day: Day; reload: () => Promise<unknown>; close: () => void }) {
  const [pick, setPick] = useState<Partial<Record<ShotKey, string>>>({}); // preset key -> moment id ('' = any time)
  const [err, setErr] = useState('');
  const [busy, run] = useBusy();
  const keys = Object.keys(pick) as ShotKey[], n = keys.length;
  const add = () => run(async () => {
    try {
      await api('/event/day/shots', { body: { shots: keys.map(k => ({ preset_key: k, moment_id: pick[k] || null })) }, admin: true });
      await reload(); close();
    } catch (e) { setErr(errMsg(e)); }
  });
  return (
    <Sheet title="Add common photos" close={close}>
      <form className="sheet-form" onSubmit={e => { e.preventDefault(); add(); }}>
        {SHOT_KEYS.map(k => (
          <div key={k} className="ms-pick">
            <label className="switch"><input type="checkbox" checked={k in pick} onChange={e => setPick(p => {
              const x = { ...p }; if (e.target.checked) x[k] = guess(k, day.moments); else delete x[k]; return x;
            })} />{EN.shot[k]}</label>
            {k in pick && <WhenSelect id={'w-' + k} day={day} value={pick[k] ?? ''} onChange={v => setPick(p => ({ ...p, [k]: v }))} />}
          </div>
        ))}
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn block" disabled={busy || n === 0}>{busy ? 'Adding…' : `Add ${n} ${n === 1 ? 'photo' : 'photos'}`}</button>
      </form>
    </Sheet>
  );
}
