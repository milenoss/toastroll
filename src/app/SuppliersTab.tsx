import { useEffect, useState } from 'react';
import { api, ApiError, member, type EventSummary } from './api';
import { toast, useBusy, useEditing, ago } from './ui';
import { Field } from './Couple';
import { CurSelect, plain } from './Budget';
import { suggestCur, toMinor } from './money';
import { label } from './supplierText';
import { Sheet, LangSelect, Unlock, langName, PHONE, plans, hhmm, type Day, type Sup, type Focus, type Rule } from './DayPlan';
// (plans and hhmm also serve the draft card below)
import { fmtTime } from '../worker/dayplan';
import { roleEmoji } from './emoji';
import { Stage } from './Stage';

const ROLES = { dj: 'DJ', band: 'Band', photographer: 'Photographer', videographer: 'Videographer', caterer: 'Caterer', fireworks: 'Fireworks', florist: 'Florist', venue: 'Venue', mc: 'MC', coordinator: 'Coordinator', other: 'Other' } as const;
export const roleName = (r: string) => ROLES[r as keyof typeof ROLES] ?? r;
// from real supplier visits only; the couple's preview isn't counted
export function linkStatus(s: Pick<Sup, 'shared_at' | 'opened_at' | 'seen_at'>, nowSec = Date.now() / 1000) {
  if (s.seen_at && nowSec - s.seen_at < 900) return 'Active now';
  if (s.seen_at) { const m = Math.round((nowSec - s.seen_at) / 60); return `Seen ${m < 60 ? m + ' min' : m < 2880 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' days'} ago`; }
  return s.shared_at ? 'Sent' : 'Not sent';
}
// dot colour for the Page column: grey not sent, khaki sent, green once the supplier has opened it
const statusKind = (s: Pick<Sup, 'shared_at' | 'seen_at'>) => s.seen_at ? (Date.now() / 1000 - s.seen_at < 900 ? 'on' : 'seen') : s.shared_at ? 'sent' : 'off';

export function SuppliersTab({ ev, day, reload, focus, clearFocus }: { ev: EventSummary; day: Day; reload: () => Promise<unknown>; focus: Focus; clearFocus: () => void }) {
  const [edit, setEdit] = useState<Sup | 'new' | null>(null);
  const [rule, setRule] = useState<Rule | 'new' | null>(null);
  const [needsFull, setNeedsFull] = useState(false);
  useEffect(() => { if (focus === 'add-supplier') { setEdit('new'); clearFocus(); } }, [focus]);
  useEditing(!!edit || !!rule);
  const locked = day.plan !== 'full' || needsFull;
  // call-times agent: the run takes up to three minutes and the server stores the draft, so reload shows the card
  const [drafting, runDraft] = useBusy();
  const draft = () => runDraft(async () => {
    try { await api('/event/day/call-draft', { body: {}, admin: true, timeout: 0 /* the agent can take minutes */ }); await reload(); }
    catch (e) { if ((e as ApiError).status === 402) setNeedsFull(true); else toast((e as Error).message); }
  });
  const canDraft = !locked && day.ai;
  const [askAll, setAskAll] = useState(false), [wiping, runWipe] = useBusy();
  const wipe = () => runWipe(async () => {
    try { const r = await api<{ deleted: number }>('/event/day/suppliers', { method: 'DELETE', admin: true }); setAskAll(false); await reload(); toast(`Deleted ${r.deleted} supplier${r.deleted === 1 ? '' : 's'}.`); }
    catch (e) { toast((e as Error).message); }
  });

  return (
    <div className="dayplan sp">
      <div className="dp-head">
        <p className="sp-lead">Each one gets a page with their times, in their language. It changes when your day plan does. <a className="link" href="/wedding-run-of-show" target="_blank" rel="noopener">How supplier pages work</a></p>
        <div className="btns">
          {locked && <Unlock plan={day.plan} />}
          {canDraft && day.suppliers.length > 0 && <button className="btn small" disabled={drafting} onClick={draft}>{drafting ? 'Drafting…' : 'Draft call times'}</button>}
          <button className="btn ghost small" onClick={() => setEdit('new')}>+ Supplier</button>
          {day.suppliers.length > 1 && <button className="btn ghost small" aria-expanded={askAll} onClick={() => setAskAll(!askAll)}>Delete all</button>}
        </div>
      </div>
      {askAll && <div className="confirm-row warnbox" role="group" aria-label="Confirm delete all suppliers">
        <span>Delete all {day.suppliers.length} suppliers? Their pages stop working, and their call times and timeline tasks go. Your timeline and budget lines stay. This can't be undone.</span>
        <button className="btn danger small" disabled={wiping} onClick={wipe}>Delete all suppliers</button>
        <button className="btn ghost small" autoFocus onClick={() => setAskAll(false)}>Keep</button>
      </div>}
      {locked && <p className="note">Build everything now. Sending links needs the Full wedding plan.</p>}
      {canDraft && day.suppliers.length > 0 && <p className="note">{drafting ? 'Drafting… this can take up to three minutes.' : 'Draft call times: an AI reads your plan, the forecast and the sunset, and suggests when each supplier should arrive and be ready. You approve before anything is saved.'}</p>}
      {day.call_draft && <DraftCard ev={ev} day={day} reload={reload} />}
      {day.suppliers.length === 0 ? (
        <div className="empty"><span>No suppliers yet.</span><span className="cap">Add your DJ, band, photographer and anyone else working on the day. Each gets their own page with only their part.</span></div>
      ) : (<>
        <CrewStage sups={day.suppliers} open={edit && edit !== 'new' ? edit.id : null} pick={setEdit} />
        <table className="tbl sp-tbl">
          <thead><tr><th>Who</th><th>Arrives</th><th>Their page</th><th><span className="sr-only">Action</span></th></tr></thead>
          <tbody>{day.suppliers.map(s => <Row key={s.id} ev={ev} s={s} locked={locked} on402={() => setNeedsFull(true)} edit={() => setEdit(s)} reload={reload} />)}</tbody>
        </table>
      </>)}
      {day.suppliers.length > 0 && <section className="card" style={{ display: 'grid', gap: 8 }}>
        <div className="dp-head"><span className="eyebrow">House rules</span><button className="btn ghost small" onClick={() => setRule('new')}>+ Rule</button></div>
        {day.rules.length === 0 ? <span className="note">Lines pinned to the top of chosen suppliers' pages, like "Sparklers are lit for the couple only" or "No bouquet toss".</span>
          : day.rules.map(r => <div key={r.id} className="split" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'baseline' }}>
            <span>{r.text} <span className="note">· {r.roles === '*' ? 'Everyone' : r.roles.split(',').map(roleName).join(', ')}</span></span>
            <button className="link" aria-label={`Edit rule: ${r.text}`} onClick={() => setRule(r)}>Edit</button>
          </div>)}
      </section>}
      {rule && <RuleSheet r={rule === 'new' ? null : rule} reload={reload} close={() => setRule(null)} />}
      {edit && <SupplierSheet ev={ev} day={day} s={edit === 'new' ? null : edit} reload={reload} close={() => setEdit(null)} />}
    </div>
  );
}

// the crew: one homepage figure per supplier, in row order, up to six; tapping one opens their sheet like their row does
const FIGURE: Record<string, string> = { photographer: 'elena', videographer: 'elena', dj: 'luca', band: 'luca', mc: 'luca', caterer: 'joao', florist: 'claire' };
function CrewStage({ sups, open, pick }: { sups: Sup[]; open: string | null; pick: (s: Sup) => void }) {
  const six = sups.slice(0, 6), sel = six.findIndex(s => s.id === open);
  return (
    <Stage kind="crew" wait="Calling the crew…" sync={o => { o.crew(six.map(s => ({ who: FIGURE[s.role] ?? 'giulia' }))); o.focus(sel); }} pick={i => six[i] && pick(six[i])}
      labels={six.map((s, i) => ({ key: s.id, cls: 'crew', on: i === sel, name: `${s.name}, ${roleName(s.role)}`, text: <><span>{s.name}</span><b>{roleName(s.role)}</b></>,
        at: (o: any) => o.ready(i) ? o.at(i) : null, act: () => pick(s) }))}>
      {sups.length > 6 && <p className="more">and {sups.length - 6} more in the list</p>}
    </Stage>
  );
}

// the AI draft: tick what to keep, Apply writes those call times through the same route as the form; Dismiss drops the draft
export function DraftCard({ ev, day, reload }: { ev: EventSummary; day: Day; reload: () => Promise<unknown> }) {
  const d = day.call_draft!, names = new Map(day.suppliers.map(s => [s.id, s])), labels = new Map(plans(day, ev.date).map(p => [p.day, p.name]));
  const rows = d.proposals.filter(p => names.has(p.supplier_id)); // a supplier removed since the draft is not shown
  const [off, setOff] = useState<Set<string>>(new Set());
  const [busy, run] = useBusy();
  const apply = () => run(async () => {
    try { await api('/event/day/call-draft/apply', { body: { supplier_ids: [...new Set(rows.map(r => r.supplier_id))].filter(id => !off.has(id)) }, admin: true }); await reload(); toast('Call times saved'); }
    catch (e) { toast((e as Error).message); }
  });
  const dismiss = () => run(async () => { try { await api('/event/day/call-draft', { method: 'DELETE', admin: true }); await reload(); } catch (e) { toast((e as Error).message); } });
  const was = (p: typeof rows[number]) => names.get(p.supplier_id)!.call_times?.find(c => c.day === p.day);
  const cell = (now: number, old: number | null | undefined) => old != null && old !== now ? <><s>{hhmm(old)}</s> {hhmm(now)}</> : hhmm(now);
  return (
    <section className="card" aria-label="Draft call times" style={{ display: 'grid', gap: 10 }}>
      <div className="dp-head"><span className="eyebrow">Draft call times · made {ago(d.made_at)} · took {Math.round(d.usage.ms / 1000)} s</span></div>
      {d.summary && <p style={{ margin: 0 }}>{d.summary}</p>}
      {rows.length > 0 && <div className="tbl-wrap"><table className="cmp">
        <thead><tr><th><span className="sr-only">Keep</span></th><th>Supplier</th><th>Day</th><th>Arrives</th><th>Ready by</th><th>Why</th></tr></thead>
        <tbody>{rows.map(p => { const s = names.get(p.supplier_id)!, w = was(p), id = `dr-${p.supplier_id}-${p.day}`; return <tr key={id}>
          <td><input id={id} type="checkbox" aria-label={`Keep ${s.name}`} checked={!off.has(p.supplier_id)} onChange={() => setOff(x => { const n = new Set(x); n.has(p.supplier_id) ? n.delete(p.supplier_id) : n.add(p.supplier_id); return n; })} /></td>
          <th scope="row" data-label="Supplier">{s.name}</th>
          <td data-label="Day">{labels.get(p.day) ?? p.day}</td>
          <td data-label="Arrives">{cell(p.arrive_min, w?.arrive_min)}</td>
          <td data-label="Ready by">{cell(p.ready_min, w?.ready_min)}</td>
          <td data-label="Why" className="note">{p.reason}</td>
        </tr>; })}</tbody>
      </table></div>}
      {d.flags.length > 0 && <div><span className="eyebrow">Look at these</span><ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{d.flags.map((f, i) => <li key={i}>{f.text}</li>)}</ul></div>}
      <div className="btns">
        {day.plan === 'full' && rows.length > 0 && <button className="btn small" disabled={busy || off.size >= new Set(rows.map(r => r.supplier_id)).size} onClick={apply}>Apply ticked</button>}
        <button className="btn ghost small" disabled={busy} onClick={dismiss}>Dismiss</button>
      </div>
    </section>
  );
}

function Row({ ev, s, locked, on402, edit, reload }: { ev: EventSummary; s: Sup; locked: boolean; on402: () => void; edit: () => void; reload: () => Promise<unknown> }) {
  const [busy, run] = useBusy();
  const [open, setOpen] = useState(false);
  // every way of sending the link marks it shared first; the server refuses (402) without the full plan
  const shared = async (email = false) => {
    try { return await api<{ emailed?: boolean }>(`/event/day/suppliers/${s.id}/shared`, { body: { email }, admin: true }); }
    catch (e) { if ((e as ApiError).status === 402) on402(); else toast((e as Error).message); return null; }
  };
  const [manual, setManual] = useState(false);
  // the clipboard write starts inside the tap (iOS Safari rejects it later) and waits on the share call
  const copy = () => {
    setOpen(false);
    const blob = shared().then(r => { if (!r) throw new Error('locked'); return new Blob([s.link], { type: 'text/plain' }); });
    run(async () => {
      try {
        if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
        else { await blob; await navigator.clipboard.writeText(s.link); }
        toast('Link copied');
      } catch { if (await blob.then(() => true, () => false)) setManual(true); } // shared but not copied: show the link to copy by hand
      reload();
    });
  };
  const whatsapp = () => {
    setOpen(false);
    const w = window.open('', '_blank'); // opened now, while the tap still counts, so the popup isn't blocked
    if (w) w.opener = null;
    run(async () => {
      if (!(await shared())) { w?.close(); return; }
      const text = label(s.lang).shareMsg.replace('{names}', () => ev.names).replace('{link}', () => s.link);
      const url = `https://wa.me/${(s.phone ?? '').replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
      if (w) w.location.href = url; else location.href = url;
      reload();
    });
  };
  const email = () => run(async () => {
    setOpen(false);
    const r = await shared(true);
    if (!r) return;
    toast(r.emailed ? `Emailed ${s.name}` : `Couldn't email ${s.name} right now. Try WhatsApp or copy the link.`);
    reload();
  });
  // shortcut: the first plan day's arrival only; several days show in the sheet
  const arrives = [...(s.call_times ?? [])].filter(c => c.arrive_min != null).sort((a, b) => a.day < b.day ? -1 : 1)[0]?.arrive_min ?? null;
  return (
    <tr>
      <th scope="row"><b>{s.name}</b><span className="soft"><span aria-hidden="true">{roleEmoji(s.role)} </span>{roleName(s.role)} · {langName(s.lang)}</span></th>
      <td className="num" aria-label={arrives == null ? 'No call time' : undefined}>{arrives == null ? '–' : fmtTime(arrives)}</td>
      <td><span className={'chip ' + statusKind(s)}>{linkStatus(s)}</span></td>
      <td className="r">
        {manual && <div className="field">
          <label htmlFor={'link-' + s.id}>Copy this link</label>
          <input id={'link-' + s.id} readOnly value={s.link} autoFocus onFocus={e => e.currentTarget.select()} />
        </div>}
        <div className="btns" style={{ alignItems: 'center' }}>
          {!locked && (open ? <>
            {s.phone && <button className="btn small" disabled={busy} onClick={whatsapp}>WhatsApp</button>}
            {s.email && <button className={s.phone ? 'btn ghost small' : 'btn small'} disabled={busy} onClick={email}>Email</button>}
            <button className={s.phone || s.email ? 'btn ghost small' : 'btn small'} disabled={busy} onClick={copy}>Copy link</button>
            <button className="link" onClick={() => setOpen(false)}>Cancel</button>
          </> : <button className="btn small" onClick={() => setOpen(true)}>{s.shared_at ? 'Send again' : 'Send link'}</button>)}
          {!open && <>
            <a className="link" href={'/s/' + s.token + '?preview=1' + (member.active() ? '&m=' + member.event() : '')} target="_blank" rel="noopener">Preview</a>
            <button className="link" aria-label={`Edit ${s.name}`} onClick={edit}>Edit</button>
          </>}
        </div>
      </td>
    </tr>
  );
}

const toMin = (t: string) => t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null;

function SupplierSheet({ ev, day, s, reload, close }: { ev: EventSummary; day: Day; s: Sup | null; reload: () => Promise<unknown>; close: () => void }) {
  // call times: one row per plan the API accepts (two weeks before to a week after)
  const ps = plans(day, ev.date).filter(p => p.off >= -14 && p.off <= 7);
  const [ct, setCt] = useState<Record<string, { a: string; r: string }>>(() => Object.fromEntries((s?.call_times ?? []).map(c => [c.day, { a: c.arrive_min == null ? '' : hhmm(c.arrive_min), r: c.ready_min == null ? '' : hhmm(c.ready_min) }])));
  // their first item that day: one they're involved in, or one they hand over on
  const first = (d: string) => Math.min(...day.moments.filter(m => m.day === d && s && (m.handover_from === s.id || day.tasks.some(t => t.moment_id === m.id && t.supplier_id === s.id))).map(m => m.start_min));
  const [f, setF] = useState({ name: s?.name ?? '', role: s?.role ?? 'dj', lang: s?.lang ?? 'en', email: s?.email ?? '', phone: s?.phone ?? '', call_order: s?.call_order ?? 1 });
  const cur0 = s?.price_cur ?? suggestCur(navigator.language), price0 = plain(s?.price_c ?? null, cur0);
  const [price, setPrice] = useState(price0), [cur, setCur] = useState(cur0);
  const [err, setErr] = useState<{ field: string; msg: string } | null>(null);
  const [ask, setAsk] = useState<'' | 'del' | 'link'>('');
  const [busy, run] = useBusy();
  const bad = (k: string) => err?.field === k ? err.msg : undefined;
  const badPrice = bad('price') ?? bad('price_c') ?? bad('price_cur');
  const save = () => run(async () => {
    if (!/^[a-z]{2,3}$/.test(f.lang)) return setErr({ field: 'lang', msg: 'Enter a 2 or 3 letter language code.' });
    const price_c = price.trim() ? toMinor(price, cur) : null;
    if (price.trim() && price_c == null) return setErr({ field: 'price', msg: 'Enter the price as a number, like 1200 or 1,200.50.' });
    const call_times = ps.flatMap(p => { const c = ct[p.day]; return c && (c.a || c.r) ? [{ day: p.day, arrive_min: toMin(c.a), ready_min: toMin(c.r) }] : []; });
    const body = { ...(s && (price !== price0 || cur !== cur0) ? { ...f, price_c, price_cur: cur } : f), call_times };
    try {
      await api('/event/day/suppliers' + (s ? '/' + s.id : ''), { method: s ? 'PATCH' : 'POST', body, admin: true });
      await reload(); close(); toast(s ? 'Saved' : `${f.name.trim()} added`);
    } catch (e) { setErr({ field: (e as ApiError).code, msg: (e as Error).message }); }
  });
  return (
    <Sheet title={s ? 'Edit supplier' : 'New supplier'} close={close}>
      <form className="sheet-form" onSubmit={e => { e.preventDefault(); save(); }}>
        <Field id="s-name" label="Name" required maxLength={80} placeholder="DJ Marco" value={f.name} error={bad('name')} onChange={e => setF({ ...f, name: e.target.value })} />
        <div className="field"><label htmlFor="s-role">Role</label>
          <select id="s-role" value={f.role} onChange={e => setF({ ...f, role: e.target.value })}>{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          {f.role === 'coordinator' && <span className="note">Coordinators see the whole plan and everyone's phone numbers.{s && s.role !== 'coordinator' && ' Saving gives them a new link, so send it again.'}</span>}</div>
        {f.role === 'coordinator' && <div className="field"><label htmlFor="s-call">Call order</label>
          <select id="s-call" value={f.call_order} onChange={e => setF({ ...f, call_order: Number(e.target.value) })}>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{['1st', '2nd', '3rd', '4th', '5th'][n - 1]} call</option>)}</select>
          <span className="note">Every supplier's page lists coordinators in this order.</span></div>}
        <LangSelect id="s-lang" label="Their language" value={f.lang} onChange={lang => setF({ ...f, lang })} hint="Their page buttons and messages use this language." />
        {bad('lang') && <span className="err">{bad('lang')}</span>}
        <Field id="s-phone" label="Phone" {...PHONE} maxLength={20} value={f.phone} error={bad('phone')} onChange={e => setF({ ...f, phone: e.target.value })} />
        <Field id="s-email" label="Email" type="email" autoComplete="email" maxLength={200} value={f.email} error={bad('email')} onChange={e => setF({ ...f, email: e.target.value })} />
        <fieldset className="who">
          <legend className="eyebrow">Call time</legend>
          {ps.map(p => { const c = ct[p.day] ?? { a: '', r: '' }, set = (k: 'a' | 'r', v: string) => setCt({ ...ct, [p.day]: { ...c, [k]: v } }), r = toMin(c.r), f1 = first(p.day); return <div key={p.day} className="field">
            {ps.length > 1 && <span className="note">{p.name}</span>}
            <div className="two">
              <div className="field"><label htmlFor={'s-arr-' + p.day}>Arrives</label><input id={'s-arr-' + p.day} type="time" value={c.a} onChange={e => set('a', e.target.value)} /></div>
              <div className="field"><label htmlFor={'s-rdy-' + p.day}>Ready by</label><input id={'s-rdy-' + p.day} type="time" value={c.r} onChange={e => set('r', e.target.value)} /></div>
            </div>
            {r != null && r > f1 && <span className="note bad">Ready by {fmtTime(r)} is after their first item at {fmtTime(f1)}.</span>}
          </div>; })}
          <span className="note">Shown at the top of their page. Running late doesn't move it.</span>
        </fieldset>
        {s && <div className="two">
          <Field id="s-price" label="Price (optional)" inputMode="decimal" autoComplete="off" value={price} error={badPrice} onChange={e => setPrice(e.target.value)} />
          <div className="field"><label htmlFor="s-pcur">Currency</label><CurSelect id="s-pcur" value={cur} onChange={setCur} /></div>
        </div>}
        {err && !['name', 'lang', 'phone', 'email', 'price', 'price_c', 'price_cur'].includes(err.field) && <p className="err" role="alert">{err.msg}</p>}
        <button className="btn block" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        {s && ask === 'link' && <div className="confirm-row" role="group" aria-label="Confirm new link">
          <span>Make a new link for {s.name}? The old one stops working, so send them the new one.</span>
          <button type="button" className="btn small" disabled={busy} onClick={() => run(async () => {
            try { await api(`/event/day/suppliers/${s.id}/new-link`, { body: {}, admin: true }); await reload(); close(); toast('New link made. The old one no longer works.'); } catch (e) { setErr({ field: '', msg: (e as Error).message }); }
          })}>Make new link</button>
          <button type="button" className="btn ghost small" onClick={() => setAsk('')}>Cancel</button>
        </div>}
        {s && (ask === 'del' ? (
          <div className="confirm-row" role="group" aria-label="Confirm delete">
            <span>Remove {s.name}? Their link stops working. Their budget line stays.{s.shared_at && ' You already sent them the link.'}</span>
            <button type="button" className="btn danger small" disabled={busy} onClick={() => run(async () => {
              try { await api('/event/day/suppliers/' + s.id, { method: 'DELETE', admin: true }); await reload(); close(); toast(`${s.name} removed`); } catch (e) { setErr({ field: '', msg: (e as Error).message }); }
            })}>Remove</button>
            <button type="button" className="btn ghost small" onClick={() => setAsk('')}>Keep</button>
          </div>
        ) : !ask && <div className="btns"><button type="button" className="link" onClick={() => setAsk('link')}>New link</button><button type="button" className="link" onClick={() => setAsk('del')}>Remove this supplier</button></div>)}
      </form>
    </Sheet>
  );
}

function RuleSheet({ r, reload, close }: { r: Rule | null; reload: () => Promise<unknown>; close: () => void }) {
  const [text, setText] = useState(r?.text ?? '');
  const [roles, setRoles] = useState<string[]>(!r || r.roles === '*' ? [] : r.roles.split(',')); // empty = everyone
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(false);
  const [busy, run] = useBusy();
  const save = () => run(async () => {
    try {
      await api('/event/day/rules' + (r ? '/' + r.id : ''), { method: r ? 'PATCH' : 'POST', body: { text, roles: roles.length ? roles : '*' }, admin: true });
      await reload(); close(); toast(r ? 'Saved' : 'Rule added');
    } catch (e) { setErr((e as Error).message); }
  });
  const flip = (k: string) => setRoles(x => x.includes(k) ? x.filter(y => y !== k) : [...x, k]);
  return (
    <Sheet title={r ? 'Edit rule' : 'New house rule'} close={close}>
      <form className="sheet-form" onSubmit={e => { e.preventDefault(); save(); }}>
        <div className="field"><label htmlFor="r-text">Rule</label>
          <textarea id="r-text" rows={2} maxLength={200} required value={text} placeholder="Sparklers are lit for the couple only, not before." onChange={e => setText(e.target.value)} />
          <span className="note">Shown as typed, at the top of their page.</span></div>
        <fieldset className="who"><legend className="eyebrow">Who sees it</legend>
          <div className="btns">
            <button type="button" className="chip" aria-pressed={!roles.length} onClick={() => setRoles([])}>Everyone</button>
            {Object.entries(ROLES).map(([k, v]) => <button type="button" key={k} className="chip" aria-pressed={roles.includes(k)} onClick={() => flip(k)}>{v}</button>)}
          </div>
        </fieldset>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn block" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        {r && (ask ? <div className="confirm-row" role="group" aria-label="Confirm delete">
          <span>Delete this rule? It leaves every page at once.</span>
          <button type="button" className="btn danger small" disabled={busy} onClick={() => run(async () => {
            try { await api('/event/day/rules/' + r.id, { method: 'DELETE', admin: true }); await reload(); close(); toast('Rule deleted'); } catch (e) { setErr((e as Error).message); }
          })}>Delete</button>
          <button type="button" className="btn ghost small" onClick={() => setAsk(false)}>Keep</button>
        </div> : <button type="button" className="link" onClick={() => setAsk(true)}>Delete this rule</button>)}
      </form>
    </Sheet>
  );
}
