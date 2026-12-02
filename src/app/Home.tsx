import { useEffect, useState, type ReactNode } from 'react';
import { api, type EventSummary, type WeatherRes } from './api';
import { toast, useBusy } from './ui';
import { Unlock, price, plans, CalTiles, type Day } from './DayPlan';
import { fmtMoney } from './money';
import type { BudgetData } from './Budget';
import { roleName, linkStatus } from './SuppliersTab';
import { budgetTotals, seatingSummary, weddingLive, doneCounts, upcoming, needsYou, money, fmtDay, noRate, roadmap, STEPS, LOCKED, type Tot, type StepKey } from './homeData';
import { momentEmoji, roleEmoji } from './emoji';
import { fmtTime, sortMoments } from '../worker/dayplan';
import type { Tab } from './Dashboard';

const p2 = (n: number) => String(n).padStart(2, '0');
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };

const BANNER = {
  photos: 'Your suppliers are in. For $40 more, each of them gets their own page with the day in their language, your songs and your must-take photos, Replay puts every photo and guest voice note under its moment, and you can run the day from Claude or your AI assistant.',
  unpaid: 'Planning is free. When you are ready, Full wedding ($79 once) adds the guest photo album, a phone page for every supplier in their language, Replay of every photo and guest voice note under its moment, and a private link for your AI assistant.',
};

// undefined = still loading or the read failed: that card stays neutral
type Data = { budget?: BudgetData; seating?: ReturnType<typeof seatingSummary>; photos?: number; notes?: number; loaded?: boolean };

export function Home({ ev, day, open, start, openPlan, reload }: { ev: EventSummary; day: Day | null; reload: () => unknown; open: (v: Tab) => void; start: (k: StepKey) => void; openPlan: (d: string | 'add') => void }) {
  const [d, setD] = useState<Data>({});
  useEffect(() => {
    let live = true;
    Promise.allSettled([
      api<BudgetData>('/event/budget', { admin: true }),
      api<{ guests: { table?: string | null }[]; tables: unknown[] } | null>('/event/seating', { admin: true }),
      ev.plan ? api<{ total?: number; notes?: number }>('/photos', { admin: true }) : Promise.reject(),
    ]).then(([b, s, p]) => live && setD({
      budget: b.status === 'fulfilled' ? b.value : undefined,
      seating: s.status === 'fulfilled' ? seatingSummary(s.value) : undefined,
      photos: p.status === 'fulfilled' ? p.value.total : undefined, notes: p.status === 'fulfilled' ? p.value.notes : undefined, loaded: true,
    }));
    return () => { live = false; };
  }, [ev.plan]);

  const [wx, setWx] = useState<WeatherRes | null>(null);
  const lat = day?.basics.lat;
  useEffect(() => {
    if (ev.plan === 'full' && lat != null) api<WeatherRes>('/event/weather', { admin: true }).then(setWx, () => {});
  }, [ev.plan, lat]);
  const wm = wx?.status === 'ok' ? wx.warnings.map(w => ({ w, m: day?.moments.find(y => y.id === w.moment_id) })).filter(x => x.m) : [];

  const today = localToday(), full = ev.plan === 'full';
  const pics = d.photos !== undefined ? d.photos - (d.notes ?? 0) : undefined; // guest photos and videos, without voice notes
  const needs = needsYou({ budget: d.budget ?? null, day, seating: d.seating ?? null, today,
    jev: { full, available: !!ev.jev_available, on: !!ev.jev_on, date: ev.date } })
    .filter(x => !ev.member || !['photos', 'replay', 'budget', 'settings'].includes(x.go)); // nothing staff can't open
  const T = d.budget && budgetTotals(d.budget, today);
  const big = (t: Tot) => (t.conv ? '≈ ' : '') + fmtMoney(t.sum, T!.home, true) + noRate(t);
  const pct = (a: number, b: number) => b ? Math.min(100, Math.round(a / b * 100)) : 0;
  const ms = upcoming(day), ps = day ? plans(day, ev.date) : [];
  const moments = day ? sortMoments(day.moments.filter(m => !m.buffer)) : [], n = moments.length;

  return (
    <>
      {ev.org && !ev.member && <OrgLine ev={ev} reload={reload} />}
      {!full && !ev.member && (
        <section className="home-banner">
          <p>{BANNER[ev.plan === 'photos' ? 'photos' : 'unpaid']}</p>
          <Unlock plan={ev.plan} label="Unlock" />
        </section>
      )}

      {needs.length > 0 && (
        <section className="card home-needs" aria-labelledby="needs-h">
          <h2 id="needs-h" className="eyebrow">Needs you</h2>
          <div>{needs.map(n => (
            <button key={n.kind} data-opener={'need:' + n.kind} onClick={() => open(n.go)}><i className={n.kind === 'pay' ? 'alert' : ''} aria-hidden="true" />{n.text}</button>
          ))}</div>
        </section>
      )}

      {!ev.member && day && d.loaded && today <= ps[ps.length - 1].day && <Roadmap ev={ev} r={roadmap({ day, budget: d.budget ?? null, seating: d.seating ?? null, full })} start={start} />}

      <h2 className="sr-only">Your wedding</h2>
      <div className="home-grid">
        {!ev.member && <Card icon="💰" title="Budget" go="Open budget" onClick={() => open('budget')}>
          {T && (d.budget!.lines.length || Object.keys(T.planned.missed).length || Object.keys(T.actual.missed).length ? <>
            <span className="home-big">{big(T.actual)}</span>
            <span className="note">agreed, of {big(T.planned)} planned</span>
            <Bar p={pct(T.actual.sum, T.planned.sum)} label="of planned budget agreed" />
            <span className="note">Paid {big(T.paid)} · Left to pay {big(T.left)}</span>
            {T.next && <span className="home-next"><span className="eyebrow">Next payment</span>
              <span>{money(T.next.amount_c, T.next.cur)} · {T.next.title} · {fmtDay(T.next.due, true)}{T.next.late && <span className="home-late"> (overdue)</span>}</span></span>}
          </> : <span className="note">Add your first cost</span>)}
        </Card>}

        <section className="card home-card" aria-labelledby="plans-h">
          <span className="home-top"><h3 id="plans-h" className="home-h"><span aria-hidden="true">🗓️ </span>{ps.length > 1 ? 'Your plans' : 'Day plan'}</h3>{day && ps.length > 1 && <span className="note">{ps.length} plans</span>}</span>
          {day && (day.moments.length || day.days.some(x => x.name) ? <CalTiles ps={ps} pick={openPlan} add={() => openPlan('add')} /> : null)}
          {day && (ms.length ? <span className="note">Next: {ms.slice(0, 2).map((m, i) => <span key={m.id}>{i > 0 && ' · '}{fmtTime(m.start_min)} {momentEmoji(m.title) && <span aria-hidden="true">{momentEmoji(m.title)} </span>}{m.title}</span>)}</span>
            : <span className="note">{day.moments.length || day.days.some(x => x.name) ? 'Open a plan to start its timeline' : 'No plans yet. Start one from a template.'}</span>)}
          {wm[0] && <span className="note"><span aria-hidden="true">⚠️ </span>{{ rain: 'Rain', wind: 'Wind', hot: 'Heat', cold: 'Cold' }[wm[0].w.kind]} at {wm[0].m!.title}{wm[0].m!.planb?.trim() ? ' · plan B ready' : ' · no plan B yet'}{wm.length > 1 && ` · +${wm.length - 1} more`}</span>}
          {day && ev.plan === 'full' && weddingLive(day, ev) && (([n, m]) => m > 0 && <span className="note">{n} of {m} tasks done</span>)(doneCounts(day).tasks)}
          <button className="link home-go" data-opener="Day plan" onClick={() => open('day')}>{ps.length > 1 ? 'Open your plans' : 'Open day plan'} <span aria-hidden="true">→</span></button>
        </section>

        <Card icon="🤝" title="Suppliers" meta={day && day.suppliers.length > 0 && `${day.suppliers.length} ${day.suppliers.length === 1 ? 'supplier' : 'suppliers'}`} go="Open suppliers" onClick={() => open('suppliers')}>
          {day && (day.suppliers.length ? <span className="home-rows">{day.suppliers.slice(0, 4).map(s => (
            <span key={s.id} className="home-row split"><span><span aria-hidden="true">{roleEmoji(s.role)} </span>{s.name} <span className="note">· {roleName(s.role)}</span></span>
              <span className="note">{!full ? 'Page locked' : linkStatus(s)}</span></span>
          ))}</span> : <span className="note">Add your suppliers</span>)}
        </Card>

        {!ev.member && <>
        <Card icon="🖼️" title="Guest photos" meta={!ev.plan && <span className="tag">From $39</span>} go="Open photos" onClick={() => open('photos')}>
          {!ev.plan ? <span className="note">Guests scan one QR code and share every photo here.</span>
            : pics !== undefined && <span className="home-big">{pics} {pics === 1 ? 'photo' : 'photos'}</span>}
        </Card>

        {full ? <Card icon="🎞️" title="Replay" go="Replay the day" onClick={() => open('replay')}>
          <span className="note">{d.photos !== undefined && n ? `${n} moments · ${d.photos} photos, videos and notes` : 'Every photo sorted under the moment it happened'}</span>
        </Card> : <Locked ev={ev} title="Replay" look={() => open('replay')}
          rows={moments.length ? moments.slice(0, 3).map(m => [fmtTime(m.start_min), (momentEmoji(m.title) ? momentEmoji(m.title) + ' ' : '') + m.title] as [string, string]) : [['14:00', '💍 Ceremony · 46 photos'], ['18:30', '🥂 Speeches · 21 photos']]}
          pitch={`${pics ? `Your ${pics} ${pics === 1 ? 'photo' : 'photos'}` : 'Every photo'}, sorted under the moment it happened.`} />}

        {full ? <Card icon="🎙️" title="Voice notes" meta={!!d.notes && `${d.notes} ${d.notes === 1 ? 'note' : 'notes'}`} go="Listen in Replay" onClick={() => open('replay')}>
          <span className="note">{d.notes ? 'Messages from your guests, under the moment they were left.' : 'Guests can leave you a 60-second message from the photo page.'}</span>
        </Card> : <Locked ev={ev} title="Voice notes" look={() => open('replay')}
          rows={[['21:14', '🎙️ Anna · 42 s'], ['22:03', '🎙️ Uncle Raj · 58 s']]}
          pitch="Guests leave you 60-second voice messages from the photo page." />}
        </>}

        <Card icon="📱" title="Guest page" meta={ev.hub_published ? 'Published' : 'Not published'} go="Open guest page" onClick={() => open('guest')}>
          <span className="note">{ev.hub_published ? 'Guests who scan your QR see your schedule, venue and details' : 'One QR for invitations and table cards: schedule, venue, details and photos'}</span>
        </Card>

        <Card icon="🪑" title="Seating" meta={d.seating && d.seating.tables > 0 && `${d.seating.tables} ${d.seating.tables === 1 ? 'table' : 'tables'}`} go="Open seating" onClick={() => open('plan')}>
          {d.seating && (d.seating.guests ? <>
            <span className="home-big">{d.seating.seated} of {d.seating.guests}</span>
            <span className="note">guests seated</span>
            <Bar p={pct(d.seating.seated, d.seating.guests)} label="of guests seated" />
          </> : <span className="note">Add your guest list</span>)}
        </Card>

        {full ? <>
          <Card icon="🎵" title="Music" meta={day && day.cues.length > 0 && `${day.cues.length} ${day.cues.length === 1 ? 'song' : 'songs'}`} go="Open music" onClick={() => open('music')}>
            {day && (day.cues.length ? (([n, m]) => n > 0 ? <span><span aria-hidden="true">♪ </span>{n} of {m} played</span> : <Rows rows={songRows(day)} />)(doneCounts(day).songs)
              : <span className="note">Add the songs for your DJ or band</span>)}
          </Card>
          <Card icon="📸" title="Must-take photos" meta={day && day.shots.length > 0 && `${day.shots.length} ${day.shots.length === 1 ? 'photo' : 'photos'}`} go="Open must-take photos" onClick={() => open('shots')}>
            {day && (day.shots.length ? (([n, m]) => <span><span aria-hidden="true">📸 </span>{n > 0 ? `${n} of ${m} taken` : `${m} on your photographer's list`}</span>)(doneCounts(day).shots)
              : <span className="note">Add the photos your photographer can't miss</span>)}
          </Card>
          <Card icon="⏱️" title="Running late" go="Open running late" onClick={() => open('day')}>
            <span>Shift the rest of the day in one tap</span>
          </Card>
        </> : <>
          <Locked ev={ev} title="Music" look={() => open('music')}
            rows={[['16:00', '♪ Perfect · when the couple enters'], ['21:00', '♪ First dance · signal: Sofia']]}
            pitch="Your DJ or band sees every song and when to start it, in their own language." />
          <Locked ev={ev} title="Must-take photos" look={() => open('shots')}
            rows={[['17:00', '📸 Both families together'], ['17:40', '📸 With the grandparents']]}
            pitch="Your photographer gets the list on their phone and ticks each photo off." />
          <Locked ev={ev} title="Running late" look={() => open('day')}
            rows={[['16:00', 'Ceremony → 16:20'], ['17:00', 'Aperitivo → 17:20'], ['23:30', 'Fireworks stays fixed']]}
            pitch="One tap moves the rest of the day. Every supplier's phone updates and fixed times like fireworks stay put." />
        </>}
      </div>
    </>
  );
}

function Roadmap({ ev, r, start }: { ev: EventSummary; r: ReturnType<typeof roadmap>; start: (k: StepKey) => void }) {
  const [show, setShow] = useState(false), full = ev.plan === 'full', all = r.count === r.total;
  return (
    <section className="card road" aria-labelledby="road-h">
      <div className="ck-head"><h2 id="road-h" className="h-sm">{all ? <>All set <span aria-hidden="true">🎉</span> Your wedding is planned</> : 'Your wedding, step by step'}</h2>
        {all ? <button className="link" aria-expanded={show} onClick={() => setShow(!show)}>{show ? 'Hide steps' : 'Show steps'}</button> : <span className="cap">{r.count} of {r.total} done</span>}</div>
      {(!all || show) && <ol>{STEPS.map(([k, icon, label, why]) => {
        const v = r.done[k], cur = k === r.next, lock = !full && LOCKED.includes(k);
        const state = v === true ? 'Done' : v === 'na' ? 'Not needed yet' : v === null ? "Couldn't check" : 'Not done';
        return <li key={k} className={'road-step' + (v === true || v === 'na' ? ' done' : '') + (cur ? ' cur' : '')}>
          <span className="road-dot" aria-hidden="true">{v === true ? '✓' : icon}</span>
          {k === 'shared' && !full ? <span className="road-row"><span><b>{label}</b><span className="note"> {why}</span></span><Unlock plan={ev.plan} label="Unlock" ariaLabel={`Unlock ${label} · $${price(ev.plan)}`} /></span>
            : <button className="road-row" data-opener={'step:' + k} onClick={() => start(k)} aria-current={cur ? 'step' : undefined}>
              <span>{cur ? <b>{label}</b> : label}<span className="sr-only">, {state}</span>{cur && <span className="note" style={{ display: 'block' }}>{why}</span>}{v === 'na' && <span className="note"> · Not needed yet</span>}{v === null && <span className="note"> · Couldn't check</span>}</span>
              {lock ? <span className="tag dark">Full wedding</span> : cur ? <span className="btn small" aria-hidden="true">Start</span> : <span aria-hidden="true">→</span>}
            </button>}
        </li>;
      })}</ol>}
    </section>
  );
}

// a card that navigates is one button: spans only, so the content stays valid inside it
function Card({ icon, title, opener, meta, go, onClick, children }: { icon: string; title: string; opener?: string; meta?: ReactNode; go: string; onClick: () => void; children?: ReactNode }) {
  return (
    <button className="card home-card" data-opener={opener ?? title} onClick={onClick}>
      <span className="home-top"><span className="home-h"><span aria-hidden="true">{icon} </span>{title}</span>{meta && <span className="note">{meta}</span>}</span>
      {children}
      <span className="home-go">{go} <span aria-hidden="true">→</span></span>
    </button>
  );
}

function Locked({ ev, title, rows, pitch, look }: { ev: EventSummary; title: string; rows: [string, string][]; pitch: string; look: () => void }) {
  return (
    <section className="card home-card">
      <div className="home-top"><h3 className="home-h">{title}</h3><span className="tag dark">Full wedding</span></div>
      <div aria-hidden="true" style={{ opacity: 0.35 }}><Rows rows={rows} /></div>
      <p>{pitch}</p>
      <div className="btns home-go"><Unlock plan={ev.plan} label="Unlock" ariaLabel={`Unlock ${title} · $${price(ev.plan)}`} /><button className="link" onClick={look}>Look inside</button></div>
    </section>
  );
}

// the first songs in the order they play
const songRows = (day: Day): [string, string][] => sortMoments(day.moments).flatMap(m => day.cues.filter(c => c.moment_id === m.id).map(c => [fmtTime(m.start_min), '♪ ' + c.song] as [string, string])).slice(0, 3);

const Rows = ({ rows }: { rows: [ReactNode, ReactNode][] }) => (
  <span className="home-rows">{rows.map(([a, b], i) => <span key={i} className="home-row"><span className="note">{a}</span><span>{b}</span></span>)}</span>
);

const Bar = ({ p, label }: { p: number; label: string }) => (
  <span className="home-bar" role="img" aria-label={`${p}% ${label}`}><i style={{ width: p + '%' }} /></span>
);

// a wedding run with a planner or venue (business plans spec, "Couple side"): the couple can remove them or share the album
function OrgLine({ ev, reload }: { ev: EventSummary; reload: () => unknown }) {
  const [busy, run] = useBusy(), [ask, setAsk] = useState(false), name = ev.org!.name;
  const share = (on: boolean) => run(async () => {
    try { await api('/event', { method: 'PATCH', body: { org_album: on }, admin: true }); await reload(); } catch (e) { toast((e as Error).message); }
  });
  const remove = () => run(async () => {
    try { await api('/event/org', { method: 'DELETE', admin: true }); toast(`${name} removed`); await reload(); } catch (e) { toast((e as Error).message); }
  });
  return (
    <section className="card" aria-label="Your planner or venue">
      <p style={{ margin: 0 }}>Planned with <b>{name}</b>. They can edit your plan and run the day with you.</p>
      <label className="switch"><input type="checkbox" checked={!!ev.org_album} disabled={busy} onChange={e => share(e.target.checked)} /> Share our album with {name}</label>
      <span className="note">{ev.org_album ? 'They can see the photos guests can see.' : 'They can’t see your guests’ photos.'}</span>
      {ask ? <div className="btns">
        <span className="note">Remove {name}? Your plan stays as it is.</span>
        <button className="btn small" disabled={busy} onClick={remove}>Remove</button>
        <button className="btn ghost small" onClick={() => setAsk(false)}>Cancel</button>
      </div> : <div><button className="link" onClick={() => setAsk(true)}>Remove {name}</button></div>}
    </section>
  );
}
