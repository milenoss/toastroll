import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, adminCode, member } from './api';
import { label, roleLabel } from './supplierText';
import { BrandBar, type Brand } from './brand';
import { tickQueue, type Kind } from './ticks';
import { nowNext, venueNow, fmtTime, wall, finished, doneTime, type Moment } from '../worker/dayplan';

type M = Moment & { note: string | null; task: boolean; done_at: number | null; from_name?: string; to_names?: string[] };
type CT = { day: string; arrive_min: number | null; ready_min: number | null };
type Plan = { locked: false; preview?: boolean; server_now?: number; names: string; date: string; venue: string | null; tz: string | null; coord_name: string | null; coord_phone: string | null; lang: string; text_lang: string; supplier: { name: string; role: string }; rules?: string[]; calls?: { name: string; phone: string }[]; notes?: { moment_id: string; name: string; note: string }[]; contacts?: { name: string; role: string; phone: string | null }[]; call_times?: CT[]; arrivals?: (CT & { name: string; role: string })[]; moments: M[]; cues: Cue[]; shots: Shot[]; days?: { day: string; name: string | null; playlist: string | null }[]; mood?: { id: string; caption: string | null; url: string }[]; mood_link?: string | null };
type Cue = { id: string; done_at: number | null; moment_id: number | string; song: string; artist: string | null; trigger_key: string | null; trigger_text: string | null; signal_by: string | null; link: string | null };
type Shot = { id: string; done_at: number | null; moment_id: number | string | null; preset_key: string | null; text: string | null; people: string | null; must: boolean | number };
type Data = (Plan | { locked: true; names: string }) & { brand?: Brand };

type Lbl = ReturnType<typeof label>;
const dict = (o: Record<string, string>, k: string | null, t: string | null) => (k && Object.hasOwn(o, k) && o[k]) || t || '';
type Q = ReturnType<typeof tickQueue> & { ro?: boolean };
type TP = { L: Lbl; q: Q; tz: string | null };
// checkbox + struck-through content; the saved time sits outside the strike
const Tick = ({ L, q, tz, kind, id, server, what, children }: TP & { kind: Kind; id: string; server: number | null; what: string; children: ReactNode }) => {
  const v = q.view(kind, id, server);
  return <span style={{ display: 'flex', alignItems: 'flex-start' }}>
    <label className="tick"><input type="checkbox" checked={v.done} disabled={q.ro} aria-label={L.doneFor.replace('{what}', what)} onChange={e => q.set(kind, id, e.target.checked)} /></label>
    <span style={{ flex: 1, minWidth: 0, paddingTop: 10 }}><span style={{ display: 'block', textDecoration: v.done ? 'line-through' : undefined }}>{children}</span>{v.done && v.at != null && <span className="note">✓ {L.doneAt.replace('{time}', doneTime(v.at, tz))}</span>}{v.failed && <span className="note bad" style={{ display: 'block' }}>{L.notSaved}</span>}</span>
  </span>;
};
const ShotRow = ({ L, s, q, tz }: TP & { s: Shot }) => { const what = dict(L.shot, s.preset_key, s.text); return <Tick L={L} q={q} tz={tz} kind="shot" id={s.id} server={s.done_at} what={what}>{s.must ? <><span aria-label={L.mustHave} role="img">★</span>{' '}</> : null}{what}{s.people && <span className="note" style={{ display: 'block' }}>{s.people}</span>}</Tick>; };
const Extras = ({ L, q, tz, m, cues, shots }: TP & { m: M; cues: Cue[]; shots: Shot[] }) => <>
  {cues.filter(c => c.moment_id === m.id).map(c => <span key={'c' + c.id} className="xtra">
    <Tick L={L} q={q} tz={tz} kind="cue" id={c.id} server={c.done_at} what={c.song}>
      <span><span aria-hidden="true">♪</span> {c.song}{c.artist && ' · ' + c.artist}</span>
      <span className="note"><span aria-hidden="true">▶</span> {dict(L.cue, c.trigger_key, c.trigger_text)}</span>
      {c.signal_by && <span className="note">{L.signal.replace('{name}', c.signal_by)}</span>}
    </Tick>
    {c.link && <a className="btn ghost small" href={c.link} target="_blank" rel="noopener noreferrer" style={{ justifySelf: 'start' }}>{L.listen}</a>}
  </span>)}
  {shots.filter(s => s.moment_id === m.id).map(s => <ShotRow key={'s' + s.id} L={L} q={q} tz={tz} s={s} />)}
</>;

// growth link for suppliers; hidden when the couple previews their own supplier page. English, whatever the page language.
const Made = ({ brand }: { brand?: Brand }) => wantsPreview() || brand?.white_label ? null : brand ? <a className="note" href="/" lang="en" style={{ justifySelf: 'center', marginTop: 24 }}>Made with Toast Roll</a> : <a className="note" href="/" lang="en" style={{ justifySelf: 'center', marginTop: 24, textAlign: 'center' }}>Made with Toast Roll<br />Planning a wedding? Start free →</a>;
const dayFmt = (lang: string, day: string, month = false) => {
  try { return new Date(day + 'T12:00:00Z').toLocaleDateString(lang, { weekday: 'short', day: 'numeric', ...(month && { month: 'short' }), timeZone: 'UTC' }); }
  catch { return day; }
};

const wantsPreview = () => { try { return new URLSearchParams(location.search).has('preview') && !!(adminCode.get() || member.active()); } catch { return false; } };

export function Supplier({ token }: { token: string }) {
  const [asCouple] = useState(wantsPreview);
  const [data, setData] = useState<Data | null>(null), [gone, setGone] = useState(''), [offline, setOffline] = useState(false), [, tick] = useState(0);
  const loadRef = useRef<() => void>(() => {});
  const skew = useRef(0), [loadedAt, setLoadedAt] = useState(0); // phone clock minus server clock, ms; when the last update arrived
  // unsaved ticks survive a dropped tab, keyed by the link's end (the link itself stays out of storage); a preview never ticks
  const q: Q = useMemo(() => tickQueue((kind, id, done) => api<{ done_at: number | null }>('/s/' + encodeURIComponent(token) + '/done', { body: { kind, id, done } }), { change: () => tick(n => n + 1), locked: () => loadRef.current(), gone: setGone }, asCouple ? undefined : 'ticks:' + token.slice(-10)), [token]);
  useEffect(() => {
    let live = true, busy = false, t = 0;
    const load = async () => {
      if (busy) return; busy = true; // one load at a time: a slow older answer can't land after a newer one
      try {
        await q.flush(); if (!live) return; const st = q.stamp();
        const d = await api<Data>('/s/' + encodeURIComponent(token), { admin: asCouple });
        if (!live) return;
        q.confirm(st); setData(d); setOffline(false); setGone(''); setLoadedAt(Date.now());
        if (!d.locked && d.server_now) skew.current = Date.now() - d.server_now * 1000;
      } catch (err) {
        const e = err as ApiError;
        if (!live) return;
        if (e.status === 404) { setGone(e.message); live = false; clearInterval(t); } // a replaced link stays gone: stop asking
        else setOffline(true); // offline, 429, 5xx: keep the last data and keep polling
      } finally { busy = false; }
    };
    loadRef.current = load;
    load();
    t = window.setInterval(() => { load(); tick(n => n + 1); }, 30000);
    const fl = () => { load(); }, vis = () => { if (document.visibilityState === 'visible') fl(); }; // waking up: send what's waiting and fetch fresh
    window.addEventListener('online', fl); document.addEventListener('visibilitychange', vis);
    return () => { live = false; clearInterval(t); window.removeEventListener('online', fl); document.removeEventListener('visibilitychange', vis); };
  }, [token, q]);
  const full = data && !data.locked ? data : null;
  useEffect(() => { if (full) document.documentElement.lang = full.lang || 'en'; }, [full?.lang]); // the page's own words; plan text is marked below
  const L = label(full?.lang || 'en');
  q.ro = asCouple || !!full?.preview; // a code for another wedding still never ticks as the supplier

  if (gone) return <main className="sup"><div className="closed"><span className="h-sm">{gone}</span></div><Made brand={data?.brand} /></main>;
  if (!data) return <main className="sup"><p className="note">{offline ? L.updates : '…'}</p>{offline && <Made />}</main>;
  if (data.locked) return <main className="sup">{data.brand && <BrandBar brand={data.brand} />}<span className="eyebrow">{data.names}</span><div className="closed"><span className="h-sm">{L.locked}</span></div><Made brand={data.brand} /></main>;

  const anyTime = data.shots.filter(s => s.moment_id == null);
  // no venue zone set: the phone's own zone, since suppliers are at the venue on the day (UTC would be hours off)
  const tz = data.tz || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', now = venueNow(tz, Date.now() - skew.current), ms = data.moments;
  const tl = data.text_lang && data.text_lang !== data.lang ? data.text_lang : undefined, T = (s: string | null) => tl ? <span lang={tl}>{s}</span> : s;
  const { now: cur, next } = nowNext(ms, now), big = cur ?? next;
  const rest = ms.filter(m => m !== big), phone = data.coord_phone || '', digits = phone.replace(/\D/g, '');
  const diff = (m: M) => m.start_min - m.planned_min, signed = (n: number) => (n > 0 ? '+' : '') + n;
  const mins = big ? wall(big.day, big.start_min) - now : 0;
  const multi = new Set(ms.map(m => m.day)).size > 1, time = (m: M, withDay = false) => <>{withDay && <span className="cap" style={{ display: 'block', fontFamily: 'var(--mono)', letterSpacing: 0 }}>{dayFmt(data.lang, m.day)}</span>}{fmtTime(m.start_min)}</>; // day on its own line: fits the 56px column
  const days = data.days ?? [], nameOf = (d: string) => days.find(x => x.day === d)?.name;
  const lists = data.supplier.role === 'mc' ? [] : days.filter(d => d.playlist);
  const tasks = ms.filter(m => m.task), cnt = (n: number, k: number) => ({ n: String(n), m: String(k) });
  const fill = (t: string, c: { n: string; m: string }) => t.replace('{n}', c.n).replace('{m}', c.m);
  // the MC reads with a mic in one hand: time and the words to say, no ticks, counts or playlists
  const mc = data.supplier.role === 'mc';
  // who this item passes between: the coordinator sees both sides, a supplier only their own
  const hand = (m: M) => m.from_name && m.to_names?.length ? `${m.from_name} → ${m.to_names.join(', ')}` : m.to_names?.length ? L.handOver.replace('{name}', m.to_names.join(', ')) : m.from_name ? L.takeOver.replace('{name}', m.from_name) : '';
  const dayName = (d: string) => [nameOf(d), dayFmt(data.lang, d, true)].filter(Boolean).join(' · ');
  const cts = (data.call_times ?? []).filter(c => wall(c.day, 1440) > now);
  const prog = mc ? [] : [
    tasks.length && fill(L.progress, cnt(tasks.filter(m => q.view('task', String(m.id), m.done_at).done).length, tasks.length)),
    data.cues.length && fill(L.songs, cnt(data.cues.filter(c => q.view('cue', c.id, c.done_at).done).length, data.cues.length)),
    data.shots.length && fill(L.shotsDone, cnt(data.shots.filter(x => q.view('shot', x.id, x.done_at).done).length, data.shots.length)),
  ].filter(Boolean);
  return (
    <main className="sup">
      {data.brand && <BrandBar brand={data.brand} />}
      <div className="sup-head">
        <span className="eyebrow">{(r => !r || data.supplier.name.toLowerCase().startsWith(r.toLowerCase()) ? data.supplier.name : `${r} · ${data.supplier.name}`)(roleLabel(data.lang, data.supplier.role))}</span>
        <span className="h-sm">{data.names}</span>
        <span className="note">{[[nameOf(data.date), dayFmt(data.lang, data.date, true)].filter(Boolean).join(' · '), data.venue, `${L.venueTime} ${fmtTime(now % 1440)}`].filter(Boolean).join(' · ')}</span>
      </div>
      {data.preview && <p className="warnbox" role="note"><b>Preview.</b> This is what {data.supplier.name} sees. Ticks are switched off here, and your visit isn't counted as theirs.</p>}
      {asCouple && !data.preview && <p className="warnbox" role="note"><b>Preview.</b> You're signed in to a different wedding, so ticks are off here. Open this page from that wedding's Suppliers tab.</p>}
      <p className="note bad" role="status">{q.pending() > 0 && L.notSaved}</p>
      {prog.length > 0 && <p className="note">{prog.join(' · ')}</p>}
      <p className="note bad" role="status">{offline && `${L.updates} · ${doneTime(loadedAt / 1000, tz)}`}</p>
      {!!data.rules?.length && <section className="rules" aria-label={L.rules}><span className="eyebrow">{L.rules}</span><ul>{data.rules.map((r, i) => <li key={i}>{r}</li>)}</ul></section>}
      {cts.length > 0 && <section className="card dark ct" aria-label={L.callTime}><span className="eyebrow">{L.callTime}</span>
        {cts.map(c => <div key={c.day}>{cts.length > 1 && <span className="cap">{dayName(c.day)}</span>}
          {c.arrive_min != null && <div className="split"><span>{L.arrive}</span><b>{fmtTime(c.arrive_min)}</b></div>}
          {c.ready_min != null && <div className="split"><span>{L.readyBy}</span><b>{fmtTime(c.ready_min)}</b></div>}</div>)}
      </section>}
      {big ? (
        <div className="nowbig">
          <span className="eyebrow" style={{ color: 'var(--ink)' }}>{big === cur ? L.now : `${L.next} · ${L.inMin.replace('{n}', String(Math.max(mins, 0)))}`}</span>
          <span className="t">{time(big, multi)}</span>
          {mc && big.note ? <><span className="cap">{T(big.title)}</span><b className="script">{T(big.note)}</b></> : big.task && !mc ? <Tick L={L} q={q} tz={tz} kind="task" id={String(big.id)} server={big.done_at} what={big.title}><b>{T(big.title)}</b></Tick> : <b>{T(big.title)}</b>}
          {hand(big) && <span className="hand">{hand(big)}</span>}
          {big.place && <span className="cap">{big.place}{big.planb_on ? <> <span className="tag">{L.planB}</span></> : null}</span>}
          {big.note && !mc && <span className="do">{T(big.note)}</span>}
          {data.notes?.filter(n => n.moment_id === big.id).map((n, j) => <span key={j} className="do" style={{ fontSize: 14 }}><b>{n.name}:</b> {T(n.note)}</span>)}
          {diff(big) !== 0 && <span className="tag alert" style={{ justifySelf: 'start' }}>{L.moved.replace('{n}', signed(diff(big)))}</span>}
          <Extras L={L} q={q} tz={tz} m={big} cues={data.cues} shots={data.shots} />
        </div>
      ) : ms.length || anyTime.length ? null : <div className="closed"><span className="h-sm">{L.nothing}</span></div>}
      {lists.length > 0 && <div className="btns">{lists.map(d => <a key={d.day} className="btn ghost small" href={d.playlist!} target="_blank" rel="noopener noreferrer"><span aria-hidden="true">🎵 </span>{L.playlist}{lists.length > 1 && ` · ${d.name || dayFmt(data.lang, d.day)}`}</a>)}</div>}
      {!!data.arrivals?.length && <section className="calls" aria-label={L.arrivals}><span className="eyebrow">{L.arrivals}</span>
        {data.arrivals.map((a, i) => <div key={i} className="split"><span>{a.name}{roleLabel(data.lang, a.role) && <span className="note"> · {roleLabel(data.lang, a.role)}</span>}{multi && <span className="note" style={{ display: 'block' }}>{dayName(a.day)}</span>}</span>
          <span style={{ textAlign: 'right' }}>{a.arrive_min != null && <b>{fmtTime(a.arrive_min)}</b>}{a.ready_min != null && <span className="note" style={{ display: 'block' }}>{L.readyBy} {fmtTime(a.ready_min)}</span>}</span></div>)}
      </section>}
      {rest.length > 0 && <span className="eyebrow">{data.supplier.role === 'coordinator' ? L.runOfShow : L.yours}</span>}
      {rest.map((m, i) => (<Fragment key={m.id}>
        {multi && m.day !== rest[i - 1]?.day && <span className="eyebrow">{[nameOf(m.day), dayFmt(data.lang, m.day, true)].filter(Boolean).join(' · ')}</span>}
        <div className={'tl-row' + (m.buffer ? ' buffer' : '')} style={{ opacity: finished(m, now) ? .4 : 1 }}>
          <span className="tm">{time(m)}</span>
          <span>{mc ? <>{m.note ? <><span className="cap" style={{ display: 'block' }}>{T(m.title)}</span><span className="script">{T(m.note)}</span></> : m.title}{hand(m) && <span className="hand">{hand(m)}</span>}</> : <>{m.task ? <Tick L={L} q={q} tz={tz} kind="task" id={String(m.id)} server={m.done_at} what={m.title}>{T(m.title)}</Tick> : m.title}{hand(m) && <span className="hand">{hand(m)}</span>}{m.note && <span className="do">{T(m.note)}</span>}{data.notes?.filter(n => n.moment_id === m.id).map((n, j) => <span key={j} className="do" style={{ fontSize: 14 }}><b>{n.name}:</b> {n.note}</span>)}</>}<Extras L={L} q={q} tz={tz} m={m} cues={data.cues} shots={data.shots} /></span>
          {diff(m) !== 0 ? <span className="tag alert">{L.moved.replace('{n}', signed(diff(m)))}</span> : <span />}
        </div>
      </Fragment>))}
      {anyTime.length > 0 && <><span className="eyebrow">{L.shots} · {L.anyTime}</span>{anyTime.map(s => <div key={s.id} className="tl-row"><span /><ShotRow L={L} q={q} tz={tz} s={s} /><span /></div>)}</>}
      {(data.mood?.length || data.mood_link) && <section className="mood" aria-label={L.mood}>
        <span className="eyebrow">{L.mood}</span>
        {data.mood_link && <a className="btn ghost small" href={data.mood_link} target="_blank" rel="noopener noreferrer" style={{ justifySelf: 'start' }}>{L.board}</a>}
        {!!data.mood?.length && <ul className="mood-grid">{data.mood.map((m, i) => <li key={m.id}>
          <a href={m.url} target="_blank" rel="noopener noreferrer"><img src={m.url} alt={m.caption || `${L.mood} ${i + 1}`} loading="lazy" /></a>
          {m.caption && <span className="note">{m.caption}</span>}
        </li>)}</ul>}
      </section>}
      {data.contacts?.length ? <section className="calls" aria-label={L.contacts}><span className="eyebrow">{L.contacts}</span>
        {data.contacts.map((c, i) => <div key={i} className="split"><span>{c.name}{roleLabel(data.lang, c.role) && <span className="note"> · {roleLabel(data.lang, c.role)}</span>}</span>{c.phone ? <a className="link" href={`tel:${c.phone}`}>{c.phone}</a> : <span className="note">–</span>}</div>)}
      </section> : null}
      {data.calls?.length ? <section className="calls" aria-label={L.callOrder}><span className="eyebrow">{L.callOrder}</span>
        {data.calls.filter(c => /\d/.test(c.phone)).map((c, i) => <div key={i} className="call"><span><span className="cap" style={{ display: 'block' }}>{L.nth[i]}</span>{c.name}</span>
          <span className="btns"><a className="btn ghost small" href={`tel:${c.phone}`} aria-label={`${L.call}: ${c.name}`}>📞</a><a className="btn ghost small" href={`https://wa.me/${c.phone.replace(/\D/g, '')}`}>{L.whatsapp}</a></span></div>)}
      </section> : <>
        {digits && <a className="btn block" href={`tel:${phone}`}>{L.call}</a>}
        {digits && <a className="btn ghost block" href={`https://wa.me/${digits}`}>{L.whatsapp}</a>}
      </>}
      <Made brand={data.brand} />
    </main>
  );
}
