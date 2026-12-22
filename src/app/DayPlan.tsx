import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, longDate, member, type EventSummary, type WeatherRes } from './api';
import { toast, useBusy, useEditing, printSheet } from './ui';
import { createPortal } from 'react-dom';
import { Field, allTz, localTz } from './Couple';
import { VenueSearch } from './VenueSearch';
import { LABELS } from './supplierText';
import { TEMPLATES, fromTemplate, PLAN_TEMPLATES, planTemplate } from './templates';
import { setIntent } from './purchase';
import { fmtTime, venueNow, finished, doneTime, travelRows, type Moment } from '../worker/dayplan';
import { sunTimes } from '../worker/sun';
import { momentEmoji, roleEmoji, wxEmoji } from './emoji';
import { roleName } from './SuppliersTab';
import { lateOnRow, lateHint, weddingLive } from './homeData';
import { Stage } from './Stage';
import { standsFor } from '../shared/scenes';

export type Sup = { id: string; name: string; role: string; lang: string; email: string | null; phone: string | null; token: string; shared_at: number | null; opened_at: number | null; seen_at: number | null; call_order: number | null; call_times?: { day: string; arrive_min: number | null; ready_min: number | null }[]; link: string; price_c: number | null; price_cur: string | null };
export type Cue = { id: string; moment_id: string; song: string; artist: string | null; trigger_key: string | null; trigger_text: string | null; signal_by: string | null; link: string | null; done_at: number | null; done_by: string | null };
export type Rule = { id: string; text: string; roles: string };
export type Shot = { id: string; moment_id: string | null; preset_key: string | null; text: string | null; people: string | null; must: number; done_at: number | null; done_by: string | null };
export type Day = {
  basics: { venue: string | null; tz: string | null; lat: number | null; lon: number | null; lang: string; coord_name: string | null; coord_phone: string | null };
  moments: Moment[]; suppliers: Sup[]; tasks: { moment_id: string; supplier_id: string; note: string; done_at: number | null }[];
  cues: Cue[]; shots: Shot[]; rules: Rule[]; can_undo: boolean; plan: EventSummary['plan']; days: PlanDay[];
  mood: { id: string; caption: string | null; url: string }[]; mood_link: string | null;
  checklist: { basics: boolean; timeline: boolean; suppliers: boolean; instructions: boolean; shared: boolean };
  ai: boolean; call_draft: CallDraft | null; // call-times agent (worker/draft.ts): can the server draft, and the draft awaiting approval
};
export type CallDraft = {
  proposals: { supplier_id: string; day: string; arrive_min: number; ready_min: number; reason: string }[];
  flags: { kind: string; text: string; supplier_id: string | null; moment_id: string | null }[];
  summary: string; usage: { input_tokens: number; output_tokens: number; cache_creation_input_tokens: number; cache_read_input_tokens: number; cost_usd: number; turns: number; tool_calls: number; ms: number }; made_at: number;
};
export type PlanDay = { off: number; day: string; name: string | null; playlist: string | null };
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const offOf = (d: string, wedding: string) => Math.round((Date.parse(d + 'T00:00:00Z') - Date.parse(wedding + 'T00:00:00Z')) / 864e5);
// every plan: named days, days with items and the wedding day, in date order
export function plans(day: Day, wedding: string) {
  const ds = [...new Set([...day.days.map(d => d.day), ...day.moments.map(m => m.day), wedding])].sort();
  return ds.map(d => { const n = day.days.find(x => x.day === d); return { day: d, off: offOf(d, wedding), name: n?.name || (d === wedding ? 'Wedding day' : shortDay(d)), named: !!n?.name, playlist: n?.playlist ?? null }; });
}
export type Plan = ReturnType<typeof plans>[number];
// what a checklist Start asks a tab to open
export type Focus = 'basics' | 'add-supplier' | 'add-plan' | `moment:${string}` | `plan:${string}` | null;

export const price = (plan: EventSummary['plan']) => plan === 'photos' ? 40 : 79;
// Stripe checkout for the full plan; Dashboard reads the intent back on return to word the toast and the Purchase value
export async function buyFull(plan: EventSummary['plan']) {
  setIntent(plan === 'photos' ? 'upgrade' : 'full');
  try { location.href = (await api<{ url: string }>('/checkout', { body: { plan: 'full' }, admin: true })).url; }
  catch (e) { toast((e as Error).message); }
}
export function Unlock({ plan, label = 'Unlock sharing', ariaLabel }: { plan: EventSummary['plan']; label?: string; ariaLabel?: string }) {
  const [busy, run] = useBusy();
  if (member.active()) return <span className="note">The couple can unlock this.</span>; // staff never pay for the couple
  return <button className="btn small" aria-label={busy ? undefined : ariaLabel} disabled={busy} onClick={() => run(() => buyFull(plan))}>{busy ? 'Opening checkout…' : `${label} · $${price(plan)}`}</button>;
}

export const langName = (code: string) => {
  try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code; } catch { return code; }
};
const LANGS = Object.keys(LABELS);
export function LangSelect({ id, label, value, onChange, hint }: { id: string; label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  const [other, setOther] = useState(!LANGS.includes(value));
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={other ? 'other' : value} onChange={e => { const v = e.target.value; setOther(v === 'other'); onChange(v === 'other' ? '' : v); }}>
        {LANGS.map(l => <option key={l} value={l}>{langName(l)}</option>)}
        <option value="other">Other…</option>
      </select>
      {other && <input aria-label="Language code" placeholder="Code, like de or nl" maxLength={3} value={value} onChange={e => onChange(e.target.value.toLowerCase().replace(/[^a-z]/g, ''))} />}
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}
export const PHONE = { placeholder: '+34 600 000 000', hint: 'Include the country code so WhatsApp works.', type: 'tel', autoComplete: 'tel' } as const;
export const errMsg = (e: unknown) => (e as Error).message;

// ---------- day plan tab ----------
const signed = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
const dayLabel = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
type Shift = { moved: string[]; clashes: string[]; absorbed?: { title: string; took: number }[]; left?: number; notify: { supplier_id: string; name: string; phone: string | null; wa: string; emailed: boolean }[] };

const nc = (xs: { moment_id: string | null }[], id: string) => xs.filter(x => x.moment_id === id).length;
export function DayPlanTab({ ev, day, reload, focus, clearFocus }: { ev: EventSummary; day: Day; reload: () => Promise<unknown>; focus: Focus; clearFocus: () => void }) {
  const [basics, setBasics] = useState(false);
  const [sheet, setSheet] = useState<Moment | 'new' | null>(null);
  const [pbFocus, setPbFocus] = useState(false); // open the sheet on its plan B field
  const [late, setLate] = useState<string | null>(null);
  const [result, setResult] = useState<{ r: Shift; head: string } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null); // a moment id or 'clear': one confirm open at a time
  const [deleted, setDeleted] = useState<{ m: Moment; notes: Record<string, string>; cues: Cue[]; shotIds: string[] } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null); // a new copy to open once reload has it
  const [busy, run] = useBusy();
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 60000); return () => clearInterval(t); }, []); // re-check "finished" on the day
  useEffect(() => {
    if (focus === 'basics') setBasics(true);
    else if (focus === 'add-plan') setAddPlan(true);
    else if (focus?.startsWith('plan:')) setSel(focus.slice(5));
    else if (focus?.startsWith('moment:')) { const [, id, pb] = focus.split(':'); setSheet(day.moments.find(m => m.id === id) ?? null); setPbFocus(pb === 'planb'); }
    if (focus) clearFocus();
  }, [focus]);
  useEffect(() => {
    const m = openId && day.moments.find(x => x.id === openId);
    if (m) { setSheet(m); setOpenId(null); }
  }, [openId, day.moments]);

  const [addPlan, setAddPlan] = useState(false);
  const [rename, setRename] = useState<string | null>(null);
  const tz = day.basics.tz, now = tz ? venueNow(tz) : 0;
  const ps = plans(day, ev.date);
  // today's plan on the day, else the next one coming up, else the last
  const today = new Date((tz ? now : Date.now() / 60000 - new Date().getTimezoneOffset()) * 60000).toISOString().slice(0, 10);
  const [pick, setSel] = useState<string | null>(null);
  const sel = ps.find(p => p.day === pick) ?? ps.find(p => p.day >= today) ?? ps[ps.length - 1];
  const empty = day.moments.length === 0 && !day.days.some(d => d.name);
  useEditing(!!sheet || basics || !!late || !!confirm || addPlan || rename != null);
  const [more, setMore] = useState(false);
  const [picked, setPicked] = useState<string | null>(null); // the moment the 3D looks at
  const live = !!tz && weddingLive(day, ev), hint = lateHint(day, ev); // finished items look done only on the day
  const { lat, lon } = day.basics, full = day.plan === 'full';
  const travel = travelRows(day.moments.map(m => m.planb_on ? { ...m, place: m.planb } : m), day.basics.venue);
  // portrait/photo moments outside golden hour; after midnight counts on the next calendar day
  const golden = (m: Moment) => {
    if (!/portrait|photo/i.test(m.title) || lat == null || lon == null || !tz) return null;
    const next = m.start_min >= 1440, d = next ? new Date(Date.parse(m.day + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10) : m.day;
    const s = sunTimes(d, lat, lon, tz), a = m.start_min - (next ? 1440 : 0);
    return typeof s === 'object' && (a + m.len_min <= s.goldenStart || a >= s.sunset) ? `Golden hour is ${fmtTime(s.goldenStart)}–${fmtTime(s.sunset)}` : null;
  };
  const planbOn = (m: Moment) => run(async () => {
    try { await api('/event/day/moments/' + m.id, { method: 'PATCH', body: { planb_on: m.planb_on ? 0 : 1 }, admin: true }); await reload(); }
    catch (e) { toast(errMsg(e)); }
  });
  const who = (id: string) => day.tasks.filter(t => t.moment_id === id).flatMap(t => { const n = day.suppliers.find(s => s.id === t.supplier_id)?.name; return n ? [{ n, at: t.done_at }] : []; });
  const shifted = (r: Shift, m: Moment, mins: number) => {
    setLate(null); setDeleted(null);
    const took = r.absorbed ?? [], what = took.map(a => `${a.title} took ${a.took} min`).join(', ');
    setResult({ r, head: `Moved ${signed(mins)} min from ${m.title}.` + (!took.length ? '' : r.left ? ` ${what}, so everything after it is ${r.left} min later.` : ` ${what}, so nothing after it moved.`) });
  };

  const notesOf = (id: string) => Object.fromEntries(day.tasks.filter(t => t.moment_id === id).map(t => [t.supplier_id, t.note ?? '']));
  const reset = () => { setConfirm(null); setLate(null); setSheet(null); setResult(null); setDeleted(null); };
  // add one moment, then its notes for suppliers still here; ok=false when only the notes failed
  const recreate = async (m: Moment, notes: Record<string, string>) => {
    // everything it was (buffer, guest flag, handover if that supplier is still here, original plan time), so undo brings back the same item
    const id = (await api<{ ids: string[] }>('/event/day/moments', { body: { day: m.day, start_min: m.start_min, planned_min: m.planned_min ?? m.start_min, len_min: m.len_min, title: m.title, place: m.place ?? '', outdoor: !!m.outdoor, fixed: !!m.fixed, planb: m.planb ?? '', planb_on: m.planb_on, buffer: !!m.buffer, guest: !!m.guest,
      handover_from: m.handover_from && day.suppliers.some(s => s.id === m.handover_from) ? m.handover_from : null }, admin: true })).ids[0];
    const keep = Object.fromEntries(Object.entries(notes).filter(([sid]) => day.suppliers.some(s => s.id === sid)));
    if (!Object.keys(keep).length) return { id, ok: true };
    try { await api(`/event/day/moments/${id}/tasks`, { method: 'PUT', body: keep, admin: true }); return { id, ok: true }; }
    catch { return { id, ok: false }; }
  };
  const del = (m: Moment) => run(async () => {
    const notes = notesOf(m.id), cues = day.cues.filter(c => c.moment_id === m.id), shotIds = day.shots.filter(x => x.moment_id === m.id).map(x => x.id);
    try { await api('/event/day/moments/' + m.id, { method: 'DELETE', admin: true }); reset(); setDeleted({ m, notes, cues, shotIds }); await reload(); }
    catch (e) { toast(errMsg(e)); }
  });
  const undoDelete = () => {
    if (busy) return toast('Still saving. Tap Undo again in a moment.'); // the delete's reload is still running
    const d = deleted!;
    setDeleted(null); // gone on tap, so a second tap can't add a second copy
    run(async () => {
      try {
        const r = await recreate(d.m, d.notes);
        let ok = r.ok;
        const loose = new Set(day.shots.filter(x => x.moment_id === null).map(x => x.id)); // day is post-delete here
        for (const c of d.cues) { // sequential: keeps the song order (rowid) the DJ sees
          try { await api('/event/day/cues', { body: { moment_id: r.id, song: c.song, artist: c.artist, trigger_key: c.trigger_key, trigger_text: c.trigger_text, signal_by: c.signal_by, link: c.link }, admin: true }); } catch { ok = false; }
        }
        const shots = d.shotIds.filter(id => loose.has(id)).map(id => api(`/event/day/shots/${id}`, { method: 'PATCH', body: { moment_id: r.id }, admin: true }));
        if ((await Promise.allSettled(shots)).some(x => x.status === 'rejected')) ok = false;
        await reload(); toast(ok ? `${d.m.title} is back.` : `${d.m.title} is back, but some of its notes, songs or must-take photos didn't come back. Open it to check.`);
      }
      catch (e) { setDeleted(d); toast(errMsg(e)); }
    });
  };
  const dup = (m: Moment) => run(async () => {
    reset();
    try {
      const r = await recreate({ ...m, title: m.title.slice(0, 73) + ' (copy)', start_min: Math.min(m.start_min + m.len_min, 2879), fixed: 0, planb_on: 0 }, notesOf(m.id));
      await reload(); setOpenId(r.id);
      toast(r.ok ? 'Copied. Set its time.' : "Copied, but its supplier notes didn't save. Add them here.");
    } catch (e) { toast(errMsg(e)); }
  });
  const delPlan = (p: Plan) => run(async () => {
    try {
      await api('/event/day/plan/' + p.day, { method: 'DELETE', admin: true });
      reset(); setSel(null); setRename(null); await reload(); toast(`Deleted the ${p.name} plan.`);
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.cal[aria-pressed="true"]')?.focus() ?? document.getElementById('add-moment')?.focus());
    } catch (e) { toast(errMsg(e)); }
  });
  const keepPlan = () => { setConfirm(null); requestAnimationFrame(() => document.getElementById('del-plan')?.focus()); };
  const clear = () => run(async () => {
    try { const r = await api<{ deleted: number }>('/event/day/moments', { method: 'DELETE', admin: true }); reset(); await reload(); toast(`Cleared ${r.deleted} timeline item${r.deleted === 1 ? '' : 's'}.`); }
    catch (e) { toast(errMsg(e)); }
  });

  const barOn = day.moments.some(m => m.day === sel?.day && lateOnRow(day, ev, m));
  return (
    <div className="dayplan">
      <div className="dp-head">
        <span className="eyebrow">{tz ? `Venue time · ${tz.replace(/_/g, ' ')}` : 'Day plan'}</span>
        <div className="btns">
          <button id="add-moment" className="btn small" onClick={() => setSheet('new')}>+ Add to timeline</button>
          <span className="more">
            <button id="dp-more" className="btn ghost small" aria-expanded={more} aria-controls="dp-more-panel" onClick={() => setMore(o => !o)}>More <span aria-hidden="true">▾</span></button>
            {more && <MorePanel close={() => setMore(false)} items={[
              ...(empty ? [{ label: 'Add a plan', go: () => setAddPlan(true) }] : []),
              { label: 'Wedding details', go: () => setBasics(true) },
              ...(day.moments.length ? [{ label: 'Print run-down', go: () => printSheet('rundown') }, { label: 'Clear timeline', go: () => setConfirm('clear'), danger: true }] : []),
            ]} />}
          </span>
        </div>
      </div>
      {confirm === 'clear' && <div className="confirm-row warnbox" role="group" aria-label="Confirm clear timeline">
        <span>Delete all timeline items? Music cues are deleted; the must-take photos are kept. Your suppliers and wedding details stay. This can't be undone.</span>
        <button className="btn danger small" disabled={busy} onClick={clear}>Clear timeline</button>
        <button className="btn ghost small" autoFocus onClick={() => setConfirm(null)}>Keep</button>
      </div>}
      {deleted && <div className="shift-panel" role="status">
        <b>Deleted {deleted.m.title}.</b>
        <div className="btns"><button className="btn small" autoFocus onClick={undoDelete}>Undo</button>{/* not disabled while busy: it mounts mid-delete and must take focus; run() ignores taps meanwhile */}<button className="btn ghost small" onClick={() => setDeleted(null)}>Done</button></div>
      </div>}
      {basics && <Basics ev={ev} day={day} reload={reload} close={() => setBasics(false)} />}
      {/* with the wedding-day bar on screen the result shows under it, where the tap was */}
      {result && !barOn && <ShiftPanel {...result} canUndo={day.can_undo} reload={reload} done={() => setResult(null)} onUndo={r => setResult({ r, head: 'Undone. The times are back.' })} />}
      {!empty && <CalTiles ps={ps} sel={sel.day} pick={d => { setSel(d); setRename(null); }} add={() => setAddPlan(true)} />}
      {empty ? <Templates ev={ev} reload={reload} add={() => setSheet('new')} /> : [sel.day].map(d => (
        <section key={d} className="tl" aria-labelledby="plan-h">
          {rename === d ? <RenamePlan p={sel} reload={reload} close={() => setRename(null)} />
            : <div className="dp-head"><div><h3 id="plan-h" className="h-sm">{momentEmoji(sel.name) && <span aria-hidden="true">{momentEmoji(sel.name)} </span>}{sel.name} plan</h3><WxLine day={day} d={d} openBasics={() => setBasics(true)} addPlanB={id => { setSheet(day.moments.find(m => m.id === id) ?? null); setPbFocus(true); }} /></div>
              <span className="plan-links"><button className="link" aria-label={`Rename ${sel.name} plan`} onClick={() => setRename(d)}>Rename</button>
                <span aria-hidden="true">·</span>
                <button id="del-plan" className="link danger" aria-expanded={confirm === 'plan:' + d} onClick={() => confirm === 'plan:' + d ? keepPlan() : setConfirm('plan:' + d)}>Delete plan</button></span></div>}
          {confirm === 'plan:' + d && (n => <div className="confirm-row warnbox" role="group" aria-label={`Confirm delete ${sel.name} plan`} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); keepPlan(); } }}>
            <span>{n ? `Delete the ${sel.name} plan and its ${n} item${n === 1 ? '' : 's'}? Their songs go too; must-take photos stay in your list, unassigned. Suppliers lose these items, and any ticks on them, from their page.` : `Delete the ${sel.name} plan?`}{sel.playlist && ' Its playlist link goes too.'}{n > 0 && " This can't be undone."}</span>
            <button className="btn danger small" disabled={busy} onClick={() => delPlan(sel)}>Delete plan</button>
            <button className="btn ghost small" autoFocus onClick={keepPlan}>Keep</button>
          </div>)(day.moments.filter(m => m.day === d).length)}
          {hint && <p className="note late-hint">{hint === 'before' ? 'Running late appears on each item from 06:00 on your first wedding day.' : 'The day is over, so Running late is off. You can still edit the plan.'}</p>}
          {full && !tz && day.moments.some(m => m.day === d) && <p className="note"><button className="link" onClick={() => setBasics(true)}>Add the venue time zone in Wedding details</button> to run the day live.</p>}
          {!day.moments.some(m => m.day === d) && <StartPlan key={d + sel.name} p={sel} reload={reload} />}
          {day.moments.some(m => m.day === d) && <DayStage ms={day.moments.filter(m => m.day === d)} picked={picked} setPicked={setPicked} />}
          {day.moments.some(m => m.day === d && lateOnRow(day, ev, m)) && <LateBar day={day} ms={day.moments.filter(m => m.day === d && lateOnRow(day, ev, m))} picked={picked}
            other={late} setOther={setLate} done={(r, m, mins) => { shifted(r, m, mins); reload(); }} />}
          {result && barOn && <ShiftPanel {...result} canUndo={day.can_undo} reload={reload} done={() => setResult(null)} onUndo={r => setResult({ r, head: 'Undone. The times are back.' })} />}
          {day.moments.some(m => m.day === d) && <div className="dn-moms">{day.moments.filter(m => m.day === d).map(m => {
            const done = live && finished(m, now), diff = m.start_min - m.planned_min, names = who(m.id);
            const row = (
              <div className={'mom' + (done ? ' done' : '') + (m.buffer ? ' buffer' : '') + (picked === m.id ? ' on' : '')} data-m={m.id}>
                <button className="mom-main" onClick={() => setSheet(m)} aria-label={`Edit ${m.title}, ${fmtTime(m.start_min)}${done ? ', done' : ''}${nc(day.cues, m.id) ? `, ${nc(day.cues, m.id)} ${nc(day.cues, m.id) === 1 ? 'song' : 'songs'}` : ''}${nc(day.shots, m.id) ? `, ${nc(day.shots, m.id)} ${nc(day.shots, m.id) === 1 ? 'must-take photo' : 'must-take photos'}` : ''}${names.filter(x => x.at != null).map(x => `, ${x.n} done ${doneTime(x.at!, tz)}`).join('')}, opens details, duplicate and delete`}>
                  <span className="t">{fmtTime(m.start_min)}{diff !== 0 && <><s>{fmtTime(m.planned_min)}</s><span className="moved">{signed(diff)} min</span></>}</span>
                  <span>
                    <span className="title">{momentEmoji(m.title) && <span aria-hidden="true">{momentEmoji(m.title)} </span>}{m.title}</span>
                    <span className="meta">
                      {m.planb_on && m.planb ? <span className="cap">{m.planb} · plan B {m.place && <s>{m.place}</s>} · {m.len_min} min</span>
                        : <span className="cap">{[m.place, `${m.len_min} min`].filter(Boolean).join(' · ')}</span>}
                      {done && <span className="tag">Done</span>}
                      {!!m.outdoor && <span className="tag">Outdoor</span>}
                      {!!m.fixed && <span className="tag dark">Fixed time</span>}
                      {names.map(({ n, at }) => <span key={n} className="pill">{n}{at != null && <span aria-hidden="true"> ✓</span>}</span>)}
                      {m.handover_from && names.length > 0 && (n => n && <span className="note">from {n}</span>)(day.suppliers.find(s => s.id === m.handover_from)?.name)}
                      {nc(day.cues, m.id) > 0 && <span className="tag">♪ {nc(day.cues, m.id)}</span>}
                      {nc(day.shots, m.id) > 0 && <span className="tag">📷 {nc(day.shots, m.id)}</span>}
                      {golden(m) && <span className="note">{golden(m)}</span>}
                    </span>
                  </span>
                  <span className="mom-go" aria-hidden="true">→</span>
                </button>
                <div className="late">
                  {!!m.outdoor && !!m.planb && (full ? <button className="btn ghost small" aria-pressed={!!m.planb_on} aria-label={`Use plan B for ${m.title}`} disabled={busy} onClick={() => planbOn(m)}>Use plan B</button>
                    : <Unlock plan={day.plan} label="Use plan B" />)}
                </div>
              </div>
            );
            const t = travel.find(x => x.afterId === m.id);
            return <Fragment key={m.id}>{row}{t && (t.gap >= 10 ? <p className="note travel">{t.gap} min to get from {t.from} to {t.to} · <a className="link" href={t.url} target="_blank" rel="noopener">Directions</a></p>
              : <p className="warn travel">{t.gap >= 0 ? `Only ${t.gap} min to get from ${t.from} to ${t.to}` : `Overlaps ${t.to} by ${-t.gap} min`}</p>)}</Fragment>;
          })}</div>}
        </section>
      ))}
      {createPortal(<RunDown ev={ev} day={day} ps={ps} />, document.body)}
      {addPlan && <AddPlan ev={ev} ps={ps} reload={reload} close={(d?: string) => { setAddPlan(false); if (d) setSel(d); }} />}
      {sheet && <MomentSheet ev={ev} day={day} defDay={empty ? ev.date : sel.day} m={sheet === 'new' ? null : sheet} planbFocus={pbFocus} reload={reload} close={() => { setSheet(null); setPbFocus(false); }} onDelete={del} onDup={dup} onShifted={(r, x, mins) => { setSheet(null); shifted(r, x, mins); reload(); }} />}
    </div>
  );
}

// ---------- weather and sunset card ----------
const shortDay = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
// one line under the plan name: date, weather, golden hour and sunset; warnings for that day below it
function WxLine({ day, d, openBasics, addPlanB }: { day: Day; d: string; openBasics: () => void; addPlanB: (id: string) => void }) {
  const { lat, lon, tz } = day.basics;
  const [w, setW] = useState<WeatherRes | null>(null);
  const mkey = day.moments.map(m => `${m.id}:${m.day}:${m.start_min}:${m.len_min}:${m.outdoor}`).join() + day.days.map(x => x.day).join();
  useEffect(() => {
    if (lat != null && lon != null) api<WeatherRes>('/event/weather', { admin: true }).then(setW, () => setW({ status: 'unavailable' }));
  }, [lat, lon, mkey]);
  const ok = w?.status === 'ok' ? w : null, us = ok?.units === 'us';
  const deg = (c: number) => `${Math.round(us ? c * 9 / 5 + 32 : c)}°`, wind = (k: number) => `wind ${us ? `${Math.round(k / 1.609344)} mph` : `${Math.round(k)} km/h`}`;
  const s = tz && lat != null && lon != null ? sunTimes(d, lat, lon, tz) : null, sum = ok?.days.find(x => x.day === d)?.summary;
  const mm = sum ? (sum.rain_mm < 1 ? Math.round(sum.rain_mm * 10) / 10 : Math.round(sum.rain_mm)) : 0;
  const E = ({ e }: { e: string }) => <span aria-hidden="true">{e} </span>;
  return <div className="wx-line">
    <span className="note">{shortDay(d)}
      {sum && <> · <E e={wxEmoji(sum)} />{deg(sum.tmax)}{mm > 0 && ` · rain ${mm} mm${sum.rain_from != null && sum.rain_to != null ? ` ${hhmm(sum.rain_from)}–${hhmm(sum.rain_to)}` : ''}`}{sum.wind_max >= 40 && ` · ${wind(sum.wind_max)}`}</>}
      {typeof s === 'object' && s && <> · <E e="✨" /><span className="sr-only">golden hour </span>{fmtTime(s.goldenStart)} · <E e="🌅" /><span className="sr-only">sunset </span>{fmtTime(s.sunset)}</>}
      {lat == null && <> · <button className="link" onClick={openBasics}>Pick your venue for weather and sunset</button></>}
      {w?.status === 'later' && ` · forecast from ${longDate(w.opens_on)}`}
      {w?.status === 'locked' && ' · rain warnings with Full wedding'}
      {ok && <> · <a className="link" href="https://api.met.no" target="_blank" rel="noopener">MET Norway</a></>}
    </span>
    {ok?.warnings.map(x => {
      const m = day.moments.find(y => y.id === x.moment_id);
      if (!m || m.day !== d) return null;
      const what = x.kind === 'rain' ? `rain ${x.value < 1 ? Math.round(x.value * 10) / 10 : Math.round(x.value)} mm` : x.kind === 'wind' ? wind(x.value) : deg(x.value);
      return <p key={x.moment_id} className="warn"><E e="⚠️" />{m.title}{m.place && ` at ${m.place}`}: {what}{m.planb?.trim() ? ' · plan B ready' : <> · <button className="link" onClick={() => addPlanB(m.id)}>Add a plan B</button></>}</p>;
    })}
  </div>;
}

function Templates({ ev, reload, add }: { ev: EventSummary; reload: () => Promise<unknown>; add: () => void }) {
  const [pick, setPick] = useState(TEMPLATES[0]);
  const [busy, run] = useBusy();
  const multi = pick.moments.some(m => m.dayOffset !== 0);
  return (
    <div className="card tpl">
      <h2 className="h-sm">Pick a starting point</h2>
      <div className="choice" role="group" aria-label="Template">
        {TEMPLATES.map(t => <button key={t.id} aria-pressed={pick.id === t.id} className={pick.id === t.id ? 'on' : ''} onClick={() => setPick(t)}>{t.name}<br /><span className="cap">{t.moments.length} moments</span></button>)}
      </div>
      <p className="note">Preview. Change any time, delete what you don't need.</p>
      <ol className="tpl-list">
        {pick.moments.map((m, i) => <li key={i}><span className="tm">{fmtTime(m.start_min)}</span><span>{m.title}</span><span className="cap">{multi ? ['Day before', 'Wedding day', 'Day after'][m.dayOffset + 1] : ''}</span></li>)}
      </ol>
      <button className="btn block" disabled={busy} onClick={() => run(async () => {
        try {
          await api('/event/day/moments', { body: { moments: fromTemplate(pick, ev.date) }, admin: true });
          if (multi) await Promise.all([[-1, 'Welcome'], [0, 'Wedding day'], [1, 'Farewell']].map(([o, name]) => api('/event/day/days/' + o, { method: 'PUT', body: { name }, admin: true })));
          await reload(); toast('Timeline added. Tap an item to set its time.'); }
        catch (e) { toast(errMsg(e)); }
      })}>{busy ? 'Adding…' : 'Use this, then set our times'}</button>
      <button className="link" onClick={add}>Or start with one item of your own</button>
    </div>
  );
}

function Basics({ ev, day, reload, close }: { ev: EventSummary; day: Day; reload: () => Promise<unknown>; close: () => void }) {
  const b = day.basics;
  const [f, setF] = useState({ venue: b.venue ?? '', tz: b.tz ?? localTz(), lang: b.lang || 'en', coord_name: b.coord_name ?? '', coord_phone: b.coord_phone ?? '', lat: undefined as number | null | undefined, lon: undefined as number | null | undefined }); // undefined = venue untouched, left out of the PATCH
  const [err, setErr] = useState<{ field?: string; msg: string } | null>(null);
  const [busy, run] = useBusy();
  const zones = allTz(f.tz);
  return (
    <form className="card basics" onSubmit={e => { e.preventDefault(); run(async () => {
      if (!f.lang) return setErr({ field: 'lang', msg: 'Enter a 2 or 3 letter language code.' });
      try { await api('/event/day', { method: 'PATCH', body: { ...f, venue: f.venue.trim() || null }, admin: true }); await reload(); toast("Wedding details saved"); close(); }
      catch (e) { setErr({ field: (e as ApiError).code, msg: errMsg(e) }); }
    }); }}>
      <h2 className="h-sm">Wedding details</h2>
      <div className="basics-grid"><div className="basics-fields">
      <VenueSearch id="b-venue" label="Venue" placeholder="e.g. Villa Rufolo, Ravello" value={f.venue}
        onChange={v => setF(x => ({ ...x, venue: v.venue, tz: v.tz || x.tz, lat: v.lat, lon: v.lon }))} />
      <div className="field">
        <label htmlFor="b-tz">Venue time zone</label>
        <select id="b-tz" value={f.tz} onChange={e => setF({ ...f, tz: e.target.value })}>
          {(zones.includes(f.tz) ? zones : [f.tz, ...zones]).map(z => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
        </select>
        <span className="hint">All times in the plan are venue time.</span>
      </div>
      <LangSelect id="b-lang" label="Language you write the plan in" value={f.lang} onChange={lang => setF({ ...f, lang })} />
      <Field id="b-cname" label="Day-of coordinator" placeholder="e.g. Sofia, venue planner" hint="The person suppliers call on the day." value={f.coord_name} maxLength={80} onChange={e => setF({ ...f, coord_name: e.target.value })} />
      <Field id="b-cphone" label="Coordinator phone" {...PHONE} placeholder="e.g. +39 333 123 4567" value={f.coord_phone} maxLength={20} error={err?.field === 'coord_phone' ? err.msg : undefined} onChange={e => setF({ ...f, coord_phone: e.target.value })} />
      </div>
      <SupplierPreview names={ev.names} date={ev.date} venue={f.venue.trim()} tz={f.tz} coord={f.coord_name.trim()} phone={f.coord_phone.trim()} />
      </div>
      {err && err.field !== 'coord_phone' && <p className="err" role="alert">{err.msg}</p>}
      <div className="btns"><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="btn ghost" onClick={close}>Cancel</button></div>
    </form>
  );
}

// live example of the supplier phone page, so planners see what each field is for
function SupplierPreview({ names, date, venue, tz, coord, phone }: { names: string; date: string; venue: string; tz: string; coord: string; phone: string }) {
  const L = LABELS.en;
  return (
    <aside className="basics-preview" aria-label="Preview of a supplier's phone page">
      <span className="eyebrow">What your suppliers see</span>
      <div className="sup mini">
        <div className="sup-head">
          <span className="eyebrow">Photographer · Example</span>
          <span className="h-sm">{names}</span>
          <span className="note">{[longDate(date), venue || 'Your venue', `${L.venueTime} ${fmtTime(venueNow(tz) % 1440)}`].join(' · ')}</span>
        </div>
        <div className="nowbig">
          <span className="eyebrow" style={{ color: 'var(--ink)' }}>{L.next} · {L.inMin.replace('{n}', '15')}</span>
          <span className="t">17:30</span>
          <b>Ceremony</b>
          <span className="cap">Your notes for each supplier show here.</span>
        </div>
        {phone ? <span className="btn block">{L.call}{coord ? ` (${coord})` : ''}</span>
          : <span className="note">Add the coordinator's phone to show call and WhatsApp buttons here.</span>}
      </div>
    </aside>
  );
}

// the Day plan's secondary actions: a small dropdown like Running late's, plain buttons, Escape or a tap outside closes
function MorePanel({ close, items }: { close: () => void; items: { label: string; go: () => void; danger?: boolean }[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const back = () => { close(); document.getElementById('dp-more')?.focus(); };
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('button')?.focus();
    const out = (e: MouseEvent) => { if (!ref.current?.parentElement?.contains(e.target as Node)) close(); };
    document.addEventListener('mousedown', out);
    return () => document.removeEventListener('mousedown', out);
  }, []);
  return (
    <div id="dp-more-panel" className="late-menu more-menu" ref={ref} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); back(); } }}>
      {items.map(x => <Fragment key={x.label}>{x.danger && <hr />}<button className={x.danger ? 'danger' : undefined} onClick={() => { close(); x.go(); }}>{x.label}</button></Fragment>)}
    </div>
  );
}

// extras: opened from the wedding-day bar, which already has +5 to +30, so only what the bar lacks
function RunningLate({ m, plan, close, done, extras = false }: { m: Moment; plan: EventSummary['plan']; close: () => void; done: (r: Shift, mins: number) => void; extras?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [custom, setCustom] = useState('');
  const [locked, setLocked] = useState(plan !== 'full');
  const [busy, run] = useBusy(), send = useShift();
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('button')?.focus();
    const out = (e: MouseEvent) => { if (!ref.current?.parentElement?.contains(e.target as Node)) close(); };
    document.addEventListener('mousedown', out);
    return () => document.removeEventListener('mousedown', out);
  }, []);
  const shift = (mins: number) => run(async () => {
    try { done(await send({ moment_id: m.id, mins }), mins); }
    catch (e) { if ((e as ApiError).status === 402) setLocked(true); else toast(errMsg(e)); }
  });
  const n = Number(custom), ok = Number.isInteger(n) && n !== 0 && n >= -120 && n <= 240;
  return (
    <div className="late-menu" ref={ref} role="dialog" aria-label={`Running late from ${m.title}`}
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); close(); (ref.current?.previousElementSibling as HTMLElement | null)?.focus(); } }}>
      {locked ? <>
        <span className="cap">Running late needs the Full wedding plan.</span>
        <Unlock plan={plan} label="Unlock" />
      </> : <>
        {!extras && <><span className="eyebrow">Shift this and everything after</span>
        <div className="btns">{[5, 10, 15, 30].map(x => <button key={x} className="btn small" disabled={busy} onClick={() => shift(x)}>+{x}</button>)}</div></>}
        <button className="btn ghost small" disabled={busy} onClick={() => shift(-5)}>−5, ahead of time</button>
        {/* not a <form>: this menu also opens inside the item editor's form, and nested forms submit the page */}
        <div className="late-custom">
          <label htmlFor={'late-' + m.id} className="cap">Custom minutes</label>
          <input id={'late-' + m.id} type="number" inputMode="numeric" min={-120} max={240} step={1} value={custom} onChange={e => setCustom(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (ok) shift(n); } }} />
          <button type="button" className="btn small" disabled={busy || !ok} onClick={() => shift(n)}>Shift</button>
        </div>
        {!extras && <span className="note">Fixed-time items stay put.</span>}
      </>}
    </div>
  );
}

// ---------- the 3D path of the open day (docs/dashboard-screens.md) ----------
const small = () => !!globalThis.matchMedia?.('(max-width: 820px), (max-height: 500px)').matches;
function DayStage({ ms, picked, setPicked }: { ms: Moment[]; picked: string | null; setPicked: (id: string | null) => void }) {
  const stands = standsFor(ms.map(m => m.title)), on = ms.map((m, i) => ({ m, s: stands[i] })).filter((x): x is { m: Moment; s: number } => x.s !== null);
  const cur = on.find(x => x.m.id === picked) ?? (small() ? on[0] : undefined), focus = cur ? cur.s : -1;
  const key = useRef('');
  const go = (id: string | null) => { setPicked(id); if (id && small()) document.querySelector(`.mom[data-m="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' }); };
  const step = (d: number) => { const i = on.findIndex(x => x === cur), n = on.length; go(on[i < 0 ? (d > 0 ? 0 : n - 1) : (i + d + n) % n].m.id); };
  if (!on.length) return null;
  return (
    <Stage kind="day" sync={o => {
      const k = on.map(x => `${x.s}:${x.m.start_min - x.m.planned_min}`).join() + '|' + focus;
      if (k === key.current) return;
      key.current = k;
      o.order(on.map(x => x.s), on.map(x => Math.max(0, x.m.start_min - x.m.planned_min)));
      o.focus(focus);
    }} pick={i => { const x = on.find(y => y.s === i); if (x) go(x.m.id); }}
      labels={on.map(({ m, s }) => ({ key: m.id, cls: m.fixed ? 'fix' : m.start_min !== m.planned_min ? 'moved' : '', on: cur?.m.id === m.id,
        name: `${m.title}, ${fmtTime(m.start_min)}`, text: <>{m.title}<b>{fmtTime(m.start_min)}</b></>,
        at: (o: any) => o.ready(s) && (focus < 0 || focus === s) ? o.at(s) : null, act: () => go(cur?.m.id === m.id && !small() ? null : m.id) }))}>
      <div className="stepper">
        <button type="button" aria-label="Previous moment" onClick={() => step(-1)}>‹</button>
        <button type="button" className="w" onClick={() => go(null)}>Whole day</button>
        <button type="button" aria-label="Next moment" onClick={() => step(1)}>›</button>
      </div>
    </Stage>
  );
}

// One id per shift attempt, kept after a timeout ("it may have saved"), so tapping again can't move the plan twice: the server refuses a repeat
function useShift() {
  const req = useRef('');
  return (body: { moment_id: string; mins: number }) => {
    req.current ||= crypto.randomUUID();
    return api<Shift>('/event/day/shift', { body: { ...body, req: req.current }, admin: true })
      .then(r => { req.current = ''; return r; }, (e: ApiError) => { if (e.code !== 'timeout') req.current = ''; throw e; });
  };
}

// Running late as one bar, like the sample: from which moment, and by how much. Other opens the full menu (ahead of time, custom minutes).
function LateBar({ day, ms, picked, other, setOther, done }: { day: Day; ms: Moment[]; picked: string | null; other: string | null; setOther: (id: string | null) => void; done: (r: Shift, m: Moment, mins: number) => void }) {
  const [from, setFrom] = useState<string | null>(null), [busy, run] = useBusy(), [locked, setLocked] = useState(day.plan !== 'full');
  const m = ms.find(x => x.id === (from ?? picked)) ?? ms[0], send = useShift();
  const shift = (mins: number) => run(async () => {
    try { done(await send({ moment_id: m.id, mins }), m, mins); }
    catch (e) { if ((e as ApiError).status === 402) setLocked(true); else toast(errMsg(e)); }
  });
  return (
    <div className="dn-late">
      <label htmlFor="lfrom">Running late from</label>
      <select id="lfrom" value={m.id} onChange={e => setFrom(e.target.value)}>{ms.map(x => <option key={x.id} value={x.id}>{fmtTime(x.start_min)} {x.title}</option>)}</select>
      {locked ? <Unlock plan={day.plan} label="Unlock Running late" /> : <div className="mins" role="group" aria-label="Minutes late">
        {[5, 10, 15, 30].map(n => <button key={n} type="button" disabled={busy} onClick={() => shift(n)}>+{n}</button>)}
        <span className="more"><button type="button" aria-expanded={other === m.id} onClick={() => setOther(other === m.id ? null : m.id)}>Other</button>
          {other === m.id && <RunningLate extras m={m} plan={day.plan} close={() => setOther(null)} done={(r, mins) => { setOther(null); done(r, m, mins); }} />}</span>

      </div>}
      <p className="note">Fixed-time items stay put. Suppliers see the new times on their pages.</p>
    </div>
  );
}

function ShiftPanel(
{ r, head, canUndo, reload, done, onUndo }: { r: Shift; head: string; canUndo: boolean; reload: () => Promise<unknown>; done: () => void; onUndo: (r: Shift) => void }) {
  const [busy, run] = useBusy();
  const emailed = r.notify.filter(x => x.emailed).map(x => x.name);
  return (
    <div className="shift-panel" role="status">
      <b>{head}</b>
      {r.moved.length > 0 && <span className="cap">Supplier pages update within 30 seconds.{emailed.length > 0 && ` Emailed: ${emailed.join(', ')}.`}</span>}
      {r.notify.some(x => x.wa) && <div className="btns">{r.notify.filter(x => x.wa).map(x => <a key={x.supplier_id} className="btn ghost small" href={x.wa} target="_blank" rel="noopener noreferrer">Tell {x.name} on WhatsApp</a>)}</div>}
      {r.clashes.length > 0 && <p className="warnbox">{r.clashes.join(', ')} {r.clashes.length > 1 ? 'have' : 'has'} a fixed time and now overlaps. Shorten an item or talk to the supplier.</p>}
      <div className="btns">
        {canUndo && <button className="btn small" disabled={busy} onClick={() => run(async () => {
          try { const u = await api<Shift>('/event/day/undo', { body: {}, admin: true }); onUndo(u); await reload(); }
          catch (e) { toast(errMsg(e)); }
        })}>Undo</button>}
        <button className="btn ghost small" onClick={done}>Done</button>
      </div>
    </div>
  );
}

// printable run-down: every plan, every item, who does what
function RunDown({ ev, day, ps }: { ev: EventSummary; day: Day; ps: Plan[] }) {
  const b = day.basics;
  return <div className="print-rundown" aria-hidden="true">
    <h1>{ev.names}</h1>
    <p>{[longDate(ev.date), b.venue, b.tz && `times are venue time (${b.tz.replace(/_/g, ' ')})`].filter(Boolean).join(' · ')}{b.coord_name && <><br />Coordinator: {b.coord_name}{b.coord_phone && ` · ${b.coord_phone}`}</>}</p>
    {ps.filter(p => day.moments.some(m => m.day === p.day)).map(p => <section key={p.day}>
      <h2>{p.name} plan · {longDate(p.day)}</h2>
      <table><thead><tr><th>Time</th><th>What</th><th>Who</th></tr></thead><tbody>
        {day.moments.filter(m => m.day === p.day).map(m => <tr key={m.id}>
          <td>{fmtTime(m.start_min)}</td>
          <td>{m.title}{m.fixed ? ' (fixed time)' : ''}<span className="sub">{[m.planb_on && m.planb ? `${m.planb} (plan B)` : m.place, `${m.len_min} min`, m.outdoor && m.planb && !m.planb_on && `plan B: ${m.planb}`].filter(Boolean).join(' · ')}</span>
            {day.cues.filter(c => c.moment_id === m.id).map(c => <span key={c.id} className="sub">♪ {c.song}{c.artist && ` · ${c.artist}`}</span>)}</td>
          <td>{day.tasks.filter(t => t.moment_id === m.id).map(t => { const s = day.suppliers.find(x => x.id === t.supplier_id); return s && <span key={s.id} style={{ display: 'block' }}>{s.name}{t.note && <span className="sub">{t.note}</span>}</span>; })}</td>
        </tr>)}
      </tbody></table>
    </section>)}
    {day.suppliers.length > 0 && <><h2>Suppliers</h2><table><tbody>{day.suppliers.map(s => <tr key={s.id}><td colSpan={2}>{s.name} · {roleName(s.role)}</td><td>{[s.phone, s.email].filter(Boolean).join(' · ')}</td></tr>)}</tbody></table></>}
  </div>;
}

// the plans as calendar date tiles
export function CalTiles({ ps, sel, pick, add }: { ps: Plan[]; sel?: string; pick: (d: string) => void; add?: () => void }) {
  const today = new Date().toLocaleDateString('en-CA'); // ponytail: viewer's date, not venue's; off by a day at most
  return <div className="plan-tabs" role="group" aria-label="Your plans">{ps.map(p => { const t = new Date(p.day + 'T12:00:00Z'), past = p.day < today; return (
    <button key={p.day} className={past ? 'cal past' : 'cal'} aria-pressed={sel ? p.day === sel : undefined} aria-label={`${p.name}, ${longDate(p.day)}${past ? ', past' : ''}`} onClick={() => pick(p.day)}>
      <span className="cal-m">{t.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}</span>
      <span className="cal-d">{t.getUTCDate()}</span>
      <span className="cal-n">{momentEmoji(p.name) && <span aria-hidden="true">{momentEmoji(p.name)}<br /></span>}{p.name}</span>
    </button>); })}
    {add && <button className="cal cal-add" onClick={add}><span className="cal-m">&nbsp;</span><span className="cal-d" aria-hidden="true">+</span><span className="cal-n">Add a plan</span></button>}
  </div>;
}

// ---------- an empty plan: its typical timeline as editable rows, saved in one go ----------
type Row = { time: string; len: string; title: string; outdoor?: 1 };
const toRows = (name: string): Row[] => (PLAN_TEMPLATES.find(t => t.name === name)?.rows ?? []).map(x => ({ time: hhmm(x.start_min), len: String(x.len_min), title: x.title, outdoor: x.outdoor }));
function StartPlan({ p, reload }: { p: Plan; reload: () => Promise<unknown> }) {
  const [from, setFrom] = useState(planTemplate(p.name)?.name ?? '');
  const [rows, setRows] = useState<Row[]>(() => toRows(from));
  const [err, setErr] = useState('');
  const [busy, run] = useBusy();
  useEditing(rows.length > 0);
  const set = (i: number, x: Partial<Row>) => setRows(rs => rs.map((r, j) => j === i ? { ...r, ...x } : r));
  const ok = rows.filter(r => r.time && r.title.trim());
  const add = () => run(async () => {
    const bad = ok.find(r => !(Number(r.len) >= 1 && Number(r.len) <= 720));
    if (bad) return setErr(`Length of ${bad.title} is 1 to 720 minutes.`);
    try {
      await api('/event/day/moments', { body: { moments: ok.map(r => { const [h, m] = r.time.split(':').map(Number); return { day: p.day, start_min: h * 60 + m, len_min: Number(r.len), title: r.title.trim(), outdoor: !!r.outdoor }; }) }, admin: true });
      await reload(); toast(`Added ${ok.length} items to ${p.name}.`);
    } catch (e) { setErr(errMsg(e)); }
  });
  return (
    <div className="card start-plan">
      <div className="field"><label htmlFor="sp-from">Start from</label>
        <select id="sp-from" value={from} onChange={e => { setFrom(e.target.value); setRows(toRows(e.target.value)); }}>
          {PLAN_TEMPLATES.map(t => <option key={t.name} value={t.name}>A typical {t.name}</option>)}<option value="">Nothing, I'll add my own</option></select></div>
      {rows.length > 0 && <p className="note">Change anything, then add. Edit or move items any time after.</p>}
      <ol className="sp-rows">{rows.map((r, i) => (
        <li key={i}>
          <input type="time" aria-label={`Time, row ${i + 1}`} value={r.time} onChange={e => set(i, { time: e.target.value })} />
          <input aria-label={`What, row ${i + 1}`} maxLength={80} value={r.title} onChange={e => set(i, { title: e.target.value })} />
          <span className="sp-len"><input type="number" inputMode="numeric" min={1} max={720} aria-label={`Minutes, row ${i + 1}`} value={r.len} onChange={e => set(i, { len: e.target.value })} /> min</span>
          <button type="button" className="btn ghost small" aria-label={`Remove ${r.title || 'row ' + (i + 1)}`} onClick={() => setRows(rs => rs.filter((_, j) => j !== i))}>✕</button>
        </li>
      ))}</ol>
      <div className="btns">
        <button type="button" className="btn ghost small" onClick={() => setRows(rs => [...rs, { time: '', len: '30', title: '' }])}>+ Add a row</button>
        {ok.length > 0 && <button className="btn small" disabled={busy} onClick={add}>{busy ? 'Adding…' : `Add ${ok.length === 1 ? 'this item' : `these ${ok.length} items`}`}</button>}
      </div>
      {err && <p className="err" role="alert">{err}</p>}
    </div>
  );
}

// ---------- plans: add and rename ----------
const QUICK = ['Pre-wedding shoot', 'Mehendi', 'Haldi', 'Sangeet', 'Welcome dinner', 'Cocktail', 'Wedding day', 'Reception', 'Brunch'];
function AddPlan({ ev, ps, reload, close }: { ev: EventSummary; ps: Plan[]; reload: () => Promise<unknown>; close: (d?: string) => void }) {
  const [f, setF] = useState({ day: addDays(ev.date, -1), name: '' });
  const [err, setErr] = useState('');
  const [busy, run] = useBusy();
  const save = () => run(async () => {
    if (!f.name.trim()) return setErr('Give the plan a name.');
    if (!f.day) return setErr('Pick a date.');
    if (ps.some(p => p.day === f.day && p.named)) return setErr('That date already has a plan.');
    try { await api('/event/day/days/' + offOf(f.day, ev.date), { method: 'PUT', body: { name: f.name.trim() }, admin: true }); await reload(); close(f.day); }
    catch (e) { setErr(errMsg(e)); }
  });
  return (
    <Sheet title="Add a plan" close={() => close()}>
      <form className="sheet-form" onSubmit={e => { e.preventDefault(); save(); }}>
        <div className="btns" role="group" aria-label="Quick names">{QUICK.map(q => <button type="button" key={q} className="chip" aria-pressed={f.name === q} onClick={() => setF({ ...f, name: q })}>{momentEmoji(q) && <span aria-hidden="true">{momentEmoji(q)} </span>}{q}</button>)}</div>
        <Field id="p-name" label="Name" required maxLength={40} placeholder="e.g. Mehendi" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
        <div className="field"><label htmlFor="p-day">Date</label>
          <input id="p-day" type="date" required min={addDays(ev.date, -14)} max={addDays(ev.date, 7)} value={f.day} onChange={e => setF({ ...f, day: e.target.value })} />
          <span className="hint">From two weeks before to a week after the wedding.</span></div>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn block" disabled={busy}>{busy ? 'Adding…' : 'Add plan'}</button>
      </form>
    </Sheet>
  );
}

function RenamePlan({ p, reload, close }: { p: Plan; reload: () => Promise<unknown>; close: () => void }) {
  const [name, setName] = useState(p.name);
  const [err, setErr] = useState('');
  const [busy, run] = useBusy();
  const send = () => run(async () => {
    if (!name.trim()) return setErr('Give the plan a name.');
    try { await api('/event/day/days/' + p.off, { method: 'PUT', body: { name: name.trim() }, admin: true }); await reload(); close(); }
    catch (e) { setErr(errMsg(e)); }
  });
  return (
    <form className="dp-head rename" onSubmit={e => { e.preventDefault(); send(); }} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }}>
      <label htmlFor="plan-name" className="sr-only">Plan name</label>
      <input id="plan-name" autoFocus maxLength={40} value={name} onChange={e => setName(e.target.value)} />
      <span className="btns">
        <button className="btn small" disabled={busy}>Save</button>
        <button type="button" className="btn ghost small" onClick={close}>Cancel</button>
      </span>
      {err && <p className="err" role="alert">{err}</p>}
    </form>
  );
}

// ---------- moment editor: bottom sheet on phone, side panel from 900px (option 3B) ----------
export const hhmm = (min: number) => fmtTime(min % 1440).slice(0, 5);

// start="title": a menu of actions, so focus the title, not the first action
export function Sheet({ title, close, children, start, closeLabel = 'Close' }: { title: string; close: () => void; children: ReactNode; start?: 'title'; closeLabel?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null, el = ref.current;
    (start === 'title' ? el?.querySelector<HTMLElement>('#sheet-title') : el?.querySelector<HTMLElement>('input, select, textarea, button:not(.sheet-x)'))?.focus();
    // hand focus back unless something else took it on close (e.g. Undo after a delete)
    return () => { const a = document.activeElement; if (!a || a === document.body || el?.contains(a)) back?.focus?.(); };
  }, []);
  return (
    <>
      <div className="scrim" onClick={close} />
      <div className="msheet" ref={ref} role="dialog" aria-modal="true" aria-labelledby="sheet-title" onKeyDown={e => {
        if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
        if (e.key !== 'Tab') return;
        const f = [...ref.current!.querySelectorAll<HTMLElement>('input, select, textarea, button, a[href]')].filter(x => !(x as HTMLButtonElement).disabled);
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }}>
        <div className="grab" aria-hidden />
        <div className="sheet-head"><h2 className="h-sm" id="sheet-title" tabIndex={-1}>{title}</h2><button className="btn ghost small sheet-x" onClick={close}>{closeLabel}</button></div>
        {children}
      </div>
    </>
  );
}

function MomentSheet({ ev, day, defDay, m, planbFocus, reload, close, onDelete, onDup, onShifted }: { ev: EventSummary; day: Day; defDay: string; m: Moment | null; planbFocus: boolean; reload: () => Promise<unknown>; close: () => void; onDelete: (m: Moment) => void; onDup: (m: Moment) => void; onShifted: (r: Shift, m: Moment, mins: number) => void }) {
  const ps = plans(day, ev.date);
  const before = Object.fromEntries(day.tasks.filter(t => m && t.moment_id === m.id).map(t => [t.supplier_id, t.note ?? '']));
  const [f, setF] = useState({
    time: m ? hhmm(m.start_min) : '', night: !!m && m.start_min >= 1440, len: String(m?.len_min ?? 30), title: m?.title ?? '', place: m?.place ?? '',
    outdoor: !!m?.outdoor, fixed: !!m?.fixed, day: m?.day ?? defDay, planb: m?.planb ?? '', buffer: !!m?.buffer,
  });
  useEffect(() => { if (planbFocus) document.getElementById('m-planb')?.focus(); }, []); // runs after Sheet's first-field focus
  const [notes, setNotes] = useState<Record<string, string>>(before);
  const [from, setFrom] = useState(m?.handover_from ?? '');
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(false);
  const lost = m ? day.tasks.filter(t => t.moment_id === m.id).length + day.cues.filter(c => c.moment_id === m.id).length + day.shots.filter(x => x.moment_id === m.id).length : 0;
  const [move, setMove] = useState(false);
  const [busy, run] = useBusy();
  const created = useRef<string | null>(null); // a new moment saved but its tasks not: retries update it instead of adding another

  // a handover needs someone to hand to, and comes from someone not involved
  const handFrom = !f.buffer && Object.keys(notes).length && !(from in notes) ? from : '';
  const named = (id: string) => day.suppliers.find(x => x.id === id)?.name ?? '';
  const save = () => run(async () => {
    const [h, mi] = f.time.split(':').map(Number), len = Number(f.len);
    if (!f.time) return setErr('Pick a start time.');
    if (!f.title.trim()) return setErr('Say what happens.');
    if (!Number.isInteger(len) || len < (f.buffer ? 0 : 1) || len > 720) return setErr(`Length is ${f.buffer ? 0 : 1} to 720 minutes.`);
    const start = h * 60 + mi + (f.night ? 1440 : 0);
    const body: Record<string, unknown> = { len_min: len, title: f.title.trim(), place: f.place.trim(), outdoor: f.outdoor, fixed: f.fixed && !f.buffer, planb: f.planb.trim(), buffer: f.buffer, handover_from: handFrom || null };
    // sending start_min resets the planned time, so only send it when it changed
    if (!m || start !== m.start_min) body.start_min = start;
    if (!m || f.day !== m.day) body.day = f.day;
    try {
      const id = m?.id ?? created.current;
      if (id) await api('/event/day/moments/' + id, { method: 'PATCH', body, admin: true });
      else created.current = (await api<{ ids: string[] }>('/event/day/moments', { body, admin: true })).ids[0];
      if (!f.buffer && (!m || JSON.stringify(notes) !== JSON.stringify(before))) await api(`/event/day/moments/${id ?? created.current}/tasks`, { method: 'PUT', body: notes, admin: true });
      await reload(); close();
    } catch (e) { setErr(errMsg(e)); }
  });

  return (
    <Sheet title={m ? "Edit timeline item" : "New timeline item"} close={close}>
      <form className="sheet-form" onSubmit={e => { e.preventDefault(); save(); }}>
        <div className="two">
          <div className="field"><label htmlFor="m-time">Time</label><input id="m-time" type="time" required value={f.time} onChange={e => setF({ ...f, time: e.target.value })} /></div>
          <div className="field"><label htmlFor="m-len">Length, minutes</label><input id="m-len" type="number" inputMode="numeric" min={f.buffer ? 0 : 1} max={720} required value={f.len} onChange={e => setF({ ...f, len: e.target.value })} /></div>
        </div>
        {f.time && <label className="switch"><input type="checkbox" checked={f.night} onChange={e => setF({ ...f, night: e.target.checked })} />After midnight, +1 day</label>}
        <Field id="m-title" label="What" required maxLength={80} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} />
        <Field id="m-place" label="Place" maxLength={80} placeholder="Terrace" value={f.place} onChange={e => setF({ ...f, place: e.target.value })} />
        {ps.length > 1 && <div className="field"><label htmlFor="m-day">Plan</label>
          <select id="m-day" value={f.day} onChange={e => setF({ ...f, day: e.target.value })}>{ps.map(p => <option key={p.day} value={p.day}>{p.name} · {longDate(p.day)}</option>)}</select></div>}
        <div className="switches">
          <label className="switch"><input type="checkbox" checked={f.outdoor} onChange={e => setF({ ...f, outdoor: e.target.checked })} />Outdoor</label>
          {!f.buffer && <label className="switch"><input type="checkbox" checked={f.fixed} onChange={e => setF({ ...f, fixed: e.target.checked })} />Fixed time, never moves</label>}
          <label className="switch"><input type="checkbox" checked={f.buffer} onChange={e => setF({ ...f, buffer: e.target.checked, title: e.target.checked && !f.title.trim() ? 'Buffer' : f.title })} />This is buffer time</label>
        </div>
        {f.buffer && <p className="note">Spare time. When you run late, it gets used up first, and items after it only move if it runs out. Suppliers don't see it.{m && !m.buffer && lost > 0 && ` Saving removes ${lost} supplier ${lost === 1 ? 'note, song or photo' : 'notes, songs and photos'} from this item.`}</p>}
        {f.outdoor && <Field id="m-planb" label="Plan B place" maxLength={80} placeholder="Covered terrace" hint="Where it moves if the weather turns." value={f.planb} onChange={e => setF({ ...f, planb: e.target.value })} />}
        {!f.buffer && <fieldset className="who">
          <legend className="eyebrow">Who's involved</legend>
          {day.suppliers.length === 0 ? <span className="note">Add suppliers in the Suppliers tab to give them instructions.</span> : <>
            <div className="btns">{day.suppliers.map(s => (
              <button type="button" key={s.id} className="chip" aria-pressed={s.id in notes} onClick={() => setNotes(n => {
                const x = { ...n }; if (s.id in x) delete x[s.id]; else x[s.id] = ''; return x;
              })}><span aria-hidden="true">{roleEmoji(s.role)} </span>{s.name}<small>{s.role}</small></button>
            ))}</div>
            {day.suppliers.filter(s => s.id in notes).map(s => (
              <div className="field" key={s.id}>
                <label htmlFor={'n-' + s.id}>{s.role === 'mc' ? `The exact words for ${s.name} to say` : `Note for ${s.name}, they'll see it in ${langName(day.basics.lang)}`}</label>
                <textarea id={'n-' + s.id} rows={s.role === 'mc' ? 4 : 2} maxLength={s.role === 'mc' ? 1000 : 300} value={notes[s.id]} onChange={e => setNotes(n => ({ ...n, [s.id]: e.target.value }))} />
                {s.role === 'mc' && notes[s.id].length > 250 && <span className="note">{notes[s.id].length} of 1000</span>}
              </div>
            ))}
            {Object.keys(notes).length > 0 && <div className="field"><label htmlFor="m-from">Takes over from</label>
              <select id="m-from" value={handFrom} onChange={e => setFrom(e.target.value)}>
                <option value="">Nobody</option>
                {day.suppliers.filter(s => !(s.id in notes)).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              {handFrom && (to => <span className="note">{named(handFrom)} sees "Stop and hand over to {to}". {to} {Object.keys(notes).length === 1 ? 'sees' : 'see'} "Take over from {named(handFrom)}".</span>)(Object.keys(notes).map(named).join(', '))}
            </div>}
          </>}
        </fieldset>}
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn block" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        {m && (ask ? (
          <div className="confirm-row" role="group" aria-label="Confirm delete">
            <span>Delete {m.title}?{(n => n > 0 && ` ${n} supplier${n === 1 ? '' : 's'} lose${n === 1 ? 's' : ''} it from their page.`)(day.tasks.filter(t => t.moment_id === m.id && day.suppliers.some(x => x.id === t.supplier_id)).length)}</span>
            <button type="button" className="btn danger small" disabled={busy} onClick={() => onDelete(m)}>Delete</button>
            <button type="button" className="btn ghost small" onClick={() => setAsk(false)}>Keep</button>
          </div>
        ) : <div className="btns sheet-more">
          <button type="button" className="link" onClick={() => onDup(m)}>Duplicate</button>
          {day.basics.tz && !m.fixed && !finished(m, venueNow(day.basics.tz)) && <button type="button" className="link" aria-expanded={move} onClick={() => setMove(!move)}>Move this and everything after</button>}
          <button type="button" className="link" onClick={() => setAsk(true)}>Delete this item</button>
        </div>)}
        {m && move && !ask && <RunningLate m={m} plan={day.plan} close={() => setMove(false)} done={(r, mins) => onShifted(r, m, mins)} />}
      </form>
    </Sheet>
  );
}
