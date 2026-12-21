// Couple's Guest page tab: publish, what guests see from the plan, details, pose ideas, QR
//
import { useEffect, useState, type ReactNode } from 'react';
import { api, longDate, member, type EventSummary } from './api';
import { toast, useBusy, makeQr, shareAlbum } from './ui';
import { fmtTime } from '../worker/dayplan';
import { okLink } from '../worker/hub';
import type { Day } from './DayPlan';
import { GuestHub, type HubInfo } from './GuestHub';

type Hub = { wear: string; stay: string; rsvp: string; fund: string };
const fromEv = (ev: EventSummary): Hub => ({ wear: ev.hub?.wear ?? '', stay: ev.hub?.stay ?? '', rsvp: ev.hub?.rsvp ?? '', fund: ev.hub?.fund ?? '' });
const KEYS = ['wear', 'stay', 'rsvp', 'fund'] as const;
// unsaved text by wedding, so switching to another dashboard tab and back keeps it (the tab unmounts)
const drafts = new Map<string, Hub>();

export function GuestTab({ ev, day, reload, reloadDay, openBasics, poses }: {
  ev: EventSummary; day: Day | null; reload: () => Promise<unknown>; reloadDay: () => Promise<unknown>; openBasics: () => void; poses: ReactNode;
}) {
  const [saved, setSaved] = useState(() => fromEv(ev)), [f, setF] = useState(() => drafts.get(ev.guest_code) ?? saved);
  const [busy, run] = useBusy();
  const dirty = KEYS.some(k => f[k] !== saved[k]);
  useEffect(() => { if (dirty) drafts.set(ev.guest_code, f); else drafts.delete(ev.guest_code); }, [f, saved]);
  useEffect(() => { // closing or reloading the page with unsaved text asks first
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    addEventListener('beforeunload', warn); return () => removeEventListener('beforeunload', warn);
  }, [dirty]);
  // only the fields changed here, so a planner's edit to another field in the meantime is kept (the server merges)
  const changes = () => Object.fromEntries(KEYS.filter(k => f[k] !== saved[k]).map(k => [k, f[k]]));
  // what the server stored becomes saved; a field typed into while the request ran keeps the newer text
  const settle = (r: EventSummary, sent: Hub) => { const s = fromEv(r); setSaved(s); setF(x => Object.fromEntries(KEYS.map(k => [k, x[k] === sent[k] ? s[k] : x[k]])) as Hub); };
  const bad = (['rsvp', 'fund'] as const).filter(k => f[k].trim() && !okLink(f[k].trim()));
  const set = (k: keyof Hub) => (e: { target: { value: string } }) => setF(x => ({ ...x, [k]: e.target.value }));

  const save = () => run(async () => {
    const sent = f;
    try { const r = await api<EventSummary>('/event', { method: 'PATCH', body: { hub: changes() }, admin: true }); settle(r, sent); await reload(); toast(ev.hub_published ? 'Saved. Guests see it now.' : 'Saved'); }
    catch (e) { toast((e as Error).message); }
  });
  const publish = (on: boolean) => run(async () => {
    const sent = f;
    try { const r = await api<EventSummary>('/event', { method: 'PATCH', body: { ...(dirty && on ? { hub: changes() } : {}), hub_published: on }, admin: true }); if (dirty && on) settle(r, sent); await reload(); toast(on ? 'Published' : 'Unpublished'); }
    catch (e) { toast((e as Error).message); }
  });
  const tick = async (id: string, guest: boolean) => {
    try { await api(`/event/day/moments/${id}`, { method: 'PATCH', body: { guest }, admin: true }); await reloadDay(); }
    catch (e) { toast((e as Error).message); }
  };

  const items = (day?.moments ?? []).filter(m => !m.buffer);
  const days = [...new Set(items.map(m => m.day))];
  const dayName = (d: string) => day?.days.find(x => x.day === d)?.name || longDate(d);
  const link = `${location.origin}/e/${ev.guest_code}`;

  // the phone shows the typed text at once, before Save (Preview opens the saved page)
  const hub: HubInfo = { ...f, venue: ev.venue || null, map: null, tz: null, schedule: items.filter(m => m.guest).sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : a.start_min - b.start_min)
    .map(m => ({ day: m.day, day_name: day?.days.find(x => x.day === m.day)?.name ?? null, start_min: m.start_min, len_min: m.len_min, title: m.title, place: m.place || null })) };

  return <div className="gp"><div className="gp-l">
    <div className="card stack">
      <span className="status" role="status"><i />{ev.hub_published ? 'Published. Guests who scan your QR see this page.' : 'Not published yet. Guests only see the photo page.'}</span>
      <p className="note" style={{ margin: 0 }}>One QR for everything: put it on your invitations and your table cards. Guests see your schedule, the venue and the details below, and add their photos on the day.</p>
      <div className="btns">
        <button className="btn small" disabled={busy || bad.length > 0} onClick={() => publish(!ev.hub_published)}>{ev.hub_published ? 'Unpublish' : 'Publish'}</button>
        <a className="btn ghost small" href={`/e/${ev.guest_code}?preview=1${member.active() ? '&m=' + member.event() : ''}`} target="_blank" rel="noopener">{dirty ? 'Preview (saved version)' : 'Preview'}</a>
      </div>
    </div>

    <div className="card stack">
      <h3 className="h-sm">What guests see from your plan</h3>
      <p className="note" style={{ margin: 0 }}>Nothing shows until you tick it, so hair and make-up or supplier setup stay private. Times change for guests if you shift the day.</p>
      {!items.length ? <p className="note" style={{ margin: 0 }}>Your day plan is empty. Add items in Your plans, then tick the ones guests should see.</p>
        : days.map(d => <div key={d} className="guest-pick">
          {days.length > 1 && <span className="eyebrow">{dayName(d)}</span>}
          {items.filter(m => m.day === d).map(m => <label key={m.id} className="guest-pick-row">
            <input type="checkbox" checked={!!m.guest} onChange={e => tick(m.id, e.target.checked)} />
            <span>{m.title}</span><span className="note">{fmtTime(m.start_min)}</span>
          </label>)}
        </div>)}
    </div>

    <form className="card stack" onSubmit={e => { e.preventDefault(); save(); }}>
      <h3 className="h-sm">Details for guests</h3>
      <div className="field"><label>Where</label><span>{ev.venue || 'No venue yet.'} <button type="button" className="link" onClick={openBasics}>{ev.venue ? 'Change' : 'Add venue'}</button></span></div>
      <div className="field"><label htmlFor="hWear">What to wear</label><textarea id="hWear" rows={2} maxLength={500} value={f.wear} placeholder="Optional. e.g. Garden formal, flat shoes for the lawn" onChange={set('wear')} /></div>
      <div className="field"><label htmlFor="hStay">Stay and travel</label><textarea id="hStay" rows={3} maxLength={500} value={f.stay} placeholder="Optional. Hotels, taxis, parking. Links that start with https:// become clickable" onChange={set('stay')} /></div>
      <div className="field"><label htmlFor="hRsvp">RSVP link</label><input id="hRsvp" type="url" inputMode="url" maxLength={300} value={f.rsvp} placeholder="Optional. Your own form, e.g. a Google Form" onChange={set('rsvp')} />
        {bad.includes('rsvp') && <span className="note bad" role="alert">Use a link that starts with https://</span>}</div>
      <div className="field"><label htmlFor="hFund">Honeymoon fund link</label><input id="hFund" type="url" inputMode="url" maxLength={300} value={f.fund} placeholder="Optional. Your own fund page" onChange={set('fund')} />
        {bad.includes('fund') && <span className="note bad" role="alert">Use a link that starts with https://</span>}</div>
      <div className="btns" style={{ alignItems: 'center' }}><button className="btn small" disabled={busy || !dirty || bad.length > 0}>Save</button>{dirty && <span className="cap muted">Not saved yet</span>}{ev.hub_published && <span className="cap muted">Your page is published: saved changes show to guests at once.</span>}</div>
    </form>

    <div className="stack"><h3 className="h-sm">Pose ideas</h3>{poses}</div>

    <div className="card stack">
      <h3 className="h-sm">Your QR</h3>
      <dl className="kv"><dt>Link</dt><dd className="url">{link.replace(/^https?:\/\//, '')}</dd></dl>
      <div className="btns">
        <button className="btn small" onClick={() => makeQr(ev.guest_code, ev.names, 1200).download({ name: `toastroll-qr-${ev.guest_code}`, extension: 'png' })}>Download QR (PNG)</button>
        <button className="btn ghost small" onClick={() => shareAlbum(ev.guest_code, ev.names)}>Share link</button>
      </div>
      <p className="note" style={{ margin: 0 }}>{ev.state === 'unpaid' ? 'Print it on your invitations. Guests can add photos once you unlock the album.' : 'Print it on your invitations. Table cards are under Photos.'}</p>
    </div>
  </div>
    <aside className="gp-r" aria-label="What guests see">
      <div className="ph"><div tabIndex={0} aria-label="Preview of your guest page">
        <div className="top"><b>{ev.names}</b><p>{longDate(ev.date)}</p></div>
        <section className="ph-add"><span className="btn block" aria-hidden="true">Add a photo</span></section>
        <GuestHub hub={hub} />
      </div></div>
      <p className="gp-cap">{ev.hub_published ? 'Changes show here as you type. Guests see them once you save.' : 'Not published yet: guests see only the photo part until you publish. Changes show here as you type.'}</p>
    </aside>
  </div>;
}
