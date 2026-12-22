// The couple's Invitations tab (docs/rsvp.md): add parties, send each its own link, see replies, meal counts for the caterer.
import { useEffect, useState } from 'react';
import { api, type EventSummary } from './api';
import { toast, useBusy, useEditing, copyLink, ago } from './ui';
import { Sheet } from './DayPlan';
import { Stage } from './Stage';

type Person = { name: string; yes: boolean; meal: string; diet: string };
type Reply = { people: Person[]; plus: Person | null; song: string; note: string };
type Inv = { id: string; names: string[]; plus_allowed: boolean; email: string | null; link: string; sent_at: number | null; sent_via: string | null; opened_at: number | null;
  replied_at: number | null; reply: Reply | null; reminders: number; emailed_at: number | null; email_status: string | null; kept: string[]; seating_full: boolean; stopped: boolean };
type Settings = { line: string; msg: string; by: string; time: string; paper: string; ask: { meal: boolean; diet: boolean; song: boolean }; meals: string[] };
type Data = { settings: Settings; closed: boolean; verified: boolean; paused: boolean; invites: Inv[] };
type Filter = 'all' | 'not' | 'wait' | 'yes' | 'no';

const list = (a: string[]) => a.length < 2 ? a[0] ?? '' : a.slice(0, -1).join(', ') + ' & ' + a.at(-1);
const everyone = (i: Inv) => i.reply ? [...i.reply.people, ...(i.reply.plus ? [i.reply.plus] : [])] : [];
const status = (i: Inv) => {
  if (i.reply) { const y = everyone(i).filter(p => p.yes).length, n = everyone(i).length; return y === n ? 'Coming' : y ? `${y} of ${n} coming` : 'Can’t come'; }
  return i.opened_at ? 'Opened' : i.sent_at ? `Sent ${i.sent_via === 'email' ? 'by email' : ''} ${ago(i.sent_at)}`.replace('  ', ' ') : 'Not sent';
};
const kind = (i: Inv): Filter => !i.reply ? (i.sent_at ? 'wait' : 'not') : everyone(i).some(p => p.yes) ? 'yes' : 'no';
const FIGURES = ['giulia', 'joao', 'claire', 'luca', 'elena'];
// "Rosa & Theo", "Sam +1", "Ada, Ben and Chloe <ada@x.com>": one party per line
export function parseParties(text: string) {
  return text.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const email = /<([^>]+)>/.exec(l)?.[1]?.trim() ?? null, plus = /\+\s*1\b/.test(l);
    const names = l.replace(/<[^>]*>/, '').replace(/\+\s*1\b/, '').split(/\s*(?:,|&|\band\b|\+)\s*/i).map(s => s.trim()).filter(Boolean);
    return { names, plus, email };
  }).filter(p => p.names.length);
}
const csvCell = (v: string) => /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;

export function InvitesTab({ ev }: { ev: EventSummary }) {
  const [d, setD] = useState<Data | null>(null), [err, setErr] = useState('');
  const [f, setF] = useState<Filter>('all'), [open, setOpen] = useState<string | 'add' | 'settings' | null>(null);
  const [busy, run] = useBusy();
  useEditing(!!open);
  const load = async () => { try { setD(await api<Data>('/event/invites', { admin: true })); setErr(''); } catch (e) { setErr((e as Error).message); } };
  useEffect(() => { load(); }, []);
  if (!d) return <div className="dayplan sp"><p className="note" role={err ? 'alert' : undefined}>{err || 'Loading your invitations…'}</p>{err && <button className="btn ghost small" onClick={load}>Try again</button>}</div>;

  const people = d.invites.flatMap(i => i.reply ? everyone(i) : i.names.map(name => ({ name, yes: false, meal: '', diet: '', waiting: true })));
  const yes = people.filter(p => p.yes), no = people.filter(p => !p.yes && !('waiting' in p)), wait = people.filter(p => 'waiting' in p);
  const shown = d.invites.filter(i => f === 'all' || kind(i) === f);
  const unsentEmail = d.invites.filter(i => i.email && !i.sent_at && !i.stopped).length;
  const sel = typeof open === 'string' && open !== 'add' && open !== 'settings' ? d.invites.find(i => i.id === open) : undefined;
  const emailAll = () => run(async () => {
    try { const r = await api<{ sent: number; failed: number; left: number; stop: string }>('/event/invites/email-all', { body: {}, admin: true }); await load();
      toast([`Emailed ${r.sent}.`, r.failed && `${r.failed} didn't send. Share those links instead.`, r.stop].filter(Boolean).join(' ')); }
    catch (e) { toast((e as Error).message); }
  });
  const verify = () => run(async () => { try { const r = await api<{ email_sent: boolean }>('/event/verify-email', { body: {}, admin: true }); toast(r.email_sent ? `Sent. Open the link in the email to ${ev.email}.` : 'The email didn’t send. Try again later.'); } catch (e) { toast((e as Error).message); } });
  const unseat = (i: Inv) => run(async () => { try { await api(`/event/invites/${i.id}/unseat`, { body: {}, admin: true }); await load(); toast(`Took ${list(i.kept)} off their table.`); } catch (e) { toast((e as Error).message); } });
  const csv = () => {
    const rows = [['Party', 'Name', 'Answer', 'Dinner', 'Food needs', 'Song', 'Note'], ...d.invites.flatMap(i => i.reply
      ? everyone(i).map(p => [i.names.join(' & '), p.name, p.yes ? 'Yes' : 'No', p.meal, p.diet, i.reply!.song, i.reply!.note])
      : i.names.map(n => [i.names.join(' & '), n, 'Waiting', '', '', '', '']))];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv' }));
    a.download = 'guest-replies.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const meals = new Map<string, number>(); yes.forEach(p => p.meal && meals.set(p.meal, (meals.get(p.meal) ?? 0) + 1));
  const six = yes.slice(0, 6);

  return (
    <div className="dayplan sp iv">
      <div className="dp-head">
        <p className="sp-lead">{d.invites.length ? `${yes.length} coming · ${no.length} can’t · ${wait.length} waiting` : 'Send each guest their own invitation. A yes goes straight into your seating plan.'}</p>
        <div className="btns">
          <button className="btn small" onClick={() => setOpen('add')}>Add guests</button>
          {unsentEmail > 0 && d.verified && !d.paused && <button className="btn ghost small" disabled={busy} onClick={emailAll}>Email {unsentEmail} not sent</button>}
          <button className="btn ghost small" onClick={() => setOpen('settings')}>Invitation</button>
          {d.invites[0] && <a className="btn ghost small" href={d.invites[0].link + '?preview=1'} target="_blank" rel="noopener">Preview</a>}
        </div>
      </div>
      {!d.verified && d.invites.some(i => i.email) && <div className="warnbox confirm-row"><span>To email invitations, confirm your email first ({ev.email}). Sharing links works without it.</span><button className="btn small" disabled={busy} onClick={verify}>Send confirm link</button></div>}
      {d.paused && <p className="warnbox" role="status">Email is paused for this wedding because guests reported or bounced it. Share the links instead, or write to us.</p>}
      {d.closed && <p className="note">Replies closed on {d.settings.by}. Reopen one party from their row, or move the date in Invitation.</p>}
      {d.invites.filter(i => i.kept.length).map(i => <div key={i.id} className="warnbox confirm-row"><span>{list(i.kept)} can’t come any more, but they’re still at a table.</span><button className="btn small" disabled={busy} onClick={() => unseat(i)}>Take off the table</button></div>)}
      {d.invites.filter(i => i.seating_full).map(i => <p key={i.id} className="warnbox">Seating is full. Add {list(i.names)} by hand.</p>)}
      {!d.invites.length ? <div className="empty"><span>No invitations yet.</span><span className="cap">Paste your guest list, one party per line, or bring it over from your seating plan.</span></div> : <>
        {six.length > 0 && <Stage kind="crew" wait="Calling your guests…" sync={o => { o.crew(six.map((_, i) => ({ who: FIGURES[i % FIGURES.length] }))); o.focus(-1); }} pick={() => {}}
          labels={six.map((p, i) => ({ key: p.name + i, cls: 'crew', name: p.name, text: <><span>{p.name}</span><b>{p.meal || 'Coming'}</b></>, at: (o: any) => o.ready(i) ? o.at(i) : null, act: () => {} }))}>
          {yes.length > 6 && <p className="more">and {yes.length - 6} more coming</p>}
        </Stage>}
        <div className="seg" role="group" aria-label="Show">
          {([['all', 'All'], ['not', 'Not sent'], ['wait', 'Waiting'], ['yes', 'Coming'], ['no', 'Can’t come']] as const).map(([k, l]) =>
            <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)}>{l} ({k === 'all' ? d.invites.length : d.invites.filter(i => kind(i) === k).length})</button>)}
        </div>
        <ul className="iv-rows">{shown.map(i => <li key={i.id}>
          <button type="button" className="iv-row" onClick={() => setOpen(i.id)}>
            <b>{list(i.reply ? everyone(i).map(p => p.name) : i.names)}</b>
            <span className="note">{status(i)}{i.stopped ? ' · stopped emails' : i.email_status === 'bounced' ? ' · email bounced' : i.email_status === 'failed' ? ' · email didn’t send' : ''}{i.reply && everyone(i).some(p => p.meal) ? ' · ' + everyone(i).filter(p => p.yes && p.meal).map(p => p.meal).join(', ') : ''}</span>
          </button></li>)}
          {!shown.length && <li className="note">Nobody here.</li>}</ul>
        <section className="card" aria-label="For the caterer" style={{ display: 'grid', gap: 8 }}>
          <div className="dp-head"><span className="eyebrow">For the caterer</span><button className="btn ghost small" onClick={csv}>Download CSV</button></div>
          {yes.length ? <>
            {meals.size > 0 && <p>{[...meals].sort((a, b) => b[1] - a[1]).map(([m, n]) => `${n} × ${m}`).join(' · ')}</p>}
            {yes.some(p => p.diet) && <ul className="iv-diet">{yes.filter(p => p.diet).map((p, k) => <li key={k}><b>{p.name}</b> {p.diet}</li>)}</ul>}
            {d.invites.some(i => i.reply?.song) && <p className="note">Songs: {d.invites.filter(i => i.reply?.song).map(i => i.reply!.song).join(', ')}</p>}
          </> : <span className="note">Dinner choices show up here as people reply.</span>}
        </section>
      </>}
      {open === 'add' && <AddSheet ev={ev} have={d.invites} close={() => setOpen(null)} done={load} />}
      {open === 'settings' && <SettingsSheet ev={ev} s={d.settings} close={() => setOpen(null)} done={load} />}
      {sel && <PartySheet ev={ev} i={sel} verified={d.verified && !d.paused} closed={d.closed} close={() => setOpen(null)} done={load} />}
    </div>
  );
}

function AddSheet({ ev, have, close, done }: { ev: EventSummary; have: Inv[]; close: () => void; done: () => Promise<void> }) {
  const [text, setText] = useState(''), [busy, run] = useBusy();
  const add = (parties: { names: string[]; plus?: boolean; email?: string | null; seat_ids?: string[] }[]) => run(async () => {
    try { const r = await api<{ added: number }>('/event/invites', { body: { parties }, admin: true }); await done(); toast(`Added ${r.added} invitation${r.added === 1 ? '' : 's'}.`); close(); }
    catch (e) { toast((e as Error).message); }
  });
  // every seating guest not already invited by name, one invitation each, linked so a yes never makes a duplicate
  const fromSeating = () => run(async () => {
    try {
      const plan = await api<{ guests: { id: string; name: string }[] } | null>('/event/seating', { admin: true });
      const named = new Set(have.flatMap(i => i.names.map(n => n.toLowerCase())));
      const g = (plan?.guests ?? []).filter(x => !named.has(x.name.toLowerCase()));
      if (!g.length) return toast('Everyone in your seating plan already has an invitation.');
      const r = await api<{ added: number }>('/event/invites', { body: { parties: g.map(x => ({ names: [x.name], seat_ids: [x.id] })) }, admin: true });
      await done(); toast(`Added ${r.added} from your seating plan.`); close();
    } catch (e) { toast((e as Error).message); }
  });
  const parsed = parseParties(text);
  return <Sheet title="Add guests" close={close}>
    <div className="field"><label htmlFor="iv-paste">One invitation per line</label>
      <textarea id="iv-paste" rows={7} value={text} onChange={e => setText(e.target.value)} placeholder={'Rosa & Theo\nSam +1\nAda, Ben and Chloe <ada@example.com>'} />
      <span className="hint">“+1” lets them bring someone. An email in &lt;&gt; lets Toast Roll email it for you ({ev.names} as the sender).</span></div>
    <div className="btns">
      <button className="btn small" disabled={busy || !parsed.length} onClick={() => add(parsed)}>Add {parsed.length || ''} invitation{parsed.length === 1 ? '' : 's'}</button>
      <button className="btn ghost small" disabled={busy} onClick={fromSeating}>Add from seating</button>
    </div>
  </Sheet>;
}

function SettingsSheet({ ev, s, close, done }: { ev: EventSummary; s: Settings; close: () => void; done: () => Promise<void> }) {
  const [v, setV] = useState({ ...s, meals: s.meals.join(', ') }), [busy, run] = useBusy();
  const save = () => run(async () => {
    try { await api('/event/invite', { method: 'PUT', body: { ...v, meals: v.meals.split(',').map(m => m.trim()).filter(Boolean) }, admin: true }); await done(); toast('Saved. Guests see it now.'); close(); }
    catch (e) { toast((e as Error).message); }
  });
  const ask = (k: keyof Settings['ask'], label: string) => <label className="switch"><input type="checkbox" checked={v.ask[k]} onChange={e => setV({ ...v, ask: { ...v.ask, [k]: e.target.checked } })} /> {label}</label>;
  return <Sheet title="Your invitation" close={close}>
    <p className="note">Names, date and venue come from your wedding details.</p>
    <div className="field"><label htmlFor="iv-line">The line under your names</label><input id="iv-line" maxLength={80} value={v.line} onChange={e => setV({ ...v, line: e.target.value })} /></div>
    <div className="field"><label htmlFor="iv-msg">A message</label><textarea id="iv-msg" rows={3} maxLength={300} value={v.msg} onChange={e => setV({ ...v, msg: e.target.value })} /><span className="hint">Plain text. Links are taken out.</span></div>
    <div className="field"><label htmlFor="iv-time">Ceremony time</label><input id="iv-time" type="time" value={v.time} onChange={e => setV({ ...v, time: e.target.value })} /></div>
    <div className="field"><label htmlFor="iv-by">Reply by</label><input id="iv-by" type="date" max={ev.date} value={v.by} onChange={e => setV({ ...v, by: e.target.value })} /></div>
    <div className="field"><span className="eyebrow">Envelope</span><div className="seg" role="radiogroup" aria-label="Envelope colour">{['dusk', 'olive', 'plum', 'ivory'].map(p =>
      <button key={p} type="button" role="radio" aria-checked={v.paper === p} aria-pressed={v.paper === p} onClick={() => setV({ ...v, paper: p })}>{p[0].toUpperCase() + p.slice(1)}</button>)}</div></div>
    <div role="group" aria-label="Ask guests" style={{ display: 'grid', gap: 12 }}><span className="eyebrow">Ask guests</span>{ask('meal', 'Their dinner choice')}{ask('diet', 'Allergies or food needs')}{ask('song', 'A song for the dance floor')}</div>
    {v.ask.meal && <div className="field"><label htmlFor="iv-meals">Dinner choices</label><input id="iv-meals" value={v.meals} onChange={e => setV({ ...v, meals: e.target.value })} placeholder="Sea bass, Roast beef, Mushroom risotto" /><span className="hint">Separate with commas. Up to 8.</span></div>}
    <div className="btns"><button className="btn small" disabled={busy} onClick={save}>Save</button></div>
  </Sheet>;
}

function PartySheet({ ev, i, verified, closed, close, done }: { ev: EventSummary; i: Inv; verified: boolean; closed: boolean; close: () => void; done: () => Promise<void> }) {
  const [names, setNames] = useState(i.names.join(', ')), [email, setEmail] = useState(i.email ?? ''), [plus, setPlus] = useState(i.plus_allowed);
  const [ask, setAsk] = useState(false), [busy, run] = useBusy();
  const msg = `${ev.names} would love you at their wedding. Your invitation: ${i.link}`;
  const call = (path: string, body: object, method = 'POST', ok = '') => run(async () => { try { await api(path, { method, body, admin: true }); await done(); if (ok) toast(ok); } catch (e) { toast((e as Error).message); } });
  const sent = (via: string) => !i.sent_at && call(`/event/invites/${i.id}`, { sent: true, via }, 'PATCH');
  const share = async () => {
    if (navigator.share) { try { await navigator.share({ text: msg }); sent('link'); } catch (e) { if ((e as Error).name !== 'AbortError') copyLink(i.link); } }
    else { copyLink(i.link); sent('link'); }
  };
  const save = () => call(`/event/invites/${i.id}`, { names: names.split(/\s*(?:,|&|\band\b)\s*/i).map(s => s.trim()).filter(Boolean), email, plus_allowed: plus }, 'PATCH', 'Saved');
  const r = i.reply;
  return <Sheet title={list(i.names)} close={close}>
    {r ? <div className="iv-reply">
      {[...r.people, ...(r.plus ? [{ ...r.plus, name: r.plus.name + ' (their guest)' }] : [])].map((p, k) => <p key={k}><b>{p.name}</b> {p.yes ? [p.meal, p.diet].filter(Boolean).join(', ') || 'is coming' : 'can’t make it'}</p>)}
      {r.song && <p><b>Song</b> {r.song}</p>}{r.note && <blockquote>{r.note}</blockquote>}
      <p className="note">Replied {ago(i.replied_at!)}.</p>
      {closed && <button className="btn ghost small" disabled={busy} onClick={() => call(`/event/invites/${i.id}`, { reopen: true }, 'PATCH', 'They can change their reply again.')}>Reopen their reply</button>}
    </div> : <p className="note">{status(i)}.</p>}
    <div className="btns">
      <button className="btn small" onClick={share}>Share</button>
      <a className="btn ghost small" href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener" onClick={() => sent('whatsapp')}>WhatsApp</a>
      <a className="btn ghost small" href={`sms:?&body=${encodeURIComponent(msg)}`} onClick={() => sent('text')}>Text</a>
      <button className="btn ghost small" onClick={() => copyLink(i.link)}>Copy link</button>
      {i.email && !i.stopped && verified && !i.emailed_at && !i.reply && <button className="btn ghost small" disabled={busy} onClick={() => call(`/event/invites/${i.id}/email`, {}, 'POST', `Emailed ${i.email}`)}>Email it</button>}
      {i.email && !i.stopped && verified && !i.reply && i.sent_at && <button className="btn ghost small" disabled={busy || i.reminders >= 2} onClick={() => call(`/event/invites/${i.id}/email`, { remind: true }, 'POST', 'Reminder sent')}>Email a reminder{i.reminders ? ` (${2 - i.reminders} left)` : ''}</button>}
      {i.sent_at && !i.emailed_at && !i.reply && <button className="btn ghost small" disabled={busy} onClick={() => call(`/event/invites/${i.id}`, { sent: false }, 'PATCH')}>Mark as not sent</button>}
    </div>
    {i.stopped && <p className="note">This guest asked for no more emails. Share the link instead.</p>}
    <div className="field"><label htmlFor="iv-names">Names</label><input id="iv-names" value={names} onChange={e => setNames(e.target.value)} disabled={!!r} /><span className="hint">{r ? 'Reopen their reply to change names.' : 'Separate with commas.'}</span></div>
    <div className="field"><label htmlFor="iv-email">Email (optional)</label><input id="iv-email" type="email" value={email} onChange={e => setEmail(e.target.value)} /></div>
    <label className="switch"><input type="checkbox" checked={plus} onChange={e => setPlus(e.target.checked)} /> They can bring someone</label>
    <div className="btns">
      <button className="btn small" disabled={busy} onClick={save}>Save</button>
      {!ask ? <button className="btn ghost small" onClick={() => setAsk(true)}>Delete</button> : <>
        <span className="note">Delete this invitation? The link stops working.{r && everyone(i).some(p => p.yes) ? ' Their guests stay in your seating plan.' : ''}</span>
        <button className="btn danger small" disabled={busy} onClick={() => run(async () => { try { await api(`/event/invites/${i.id}`, { method: 'DELETE', admin: true }); await done(); close(); toast('Deleted'); } catch (e) { toast((e as Error).message); } })}>Delete invitation</button>
        <button className="btn ghost small" onClick={() => setAsk(false)}>Keep</button></>}
    </div>
  </Sheet>;
}

// /admin/confirm?e=&t=: the link from "Confirm your email". A button, not the link itself, confirms (mail scanners open links)
export function ConfirmEmail() {
  const q = new URLSearchParams(location.search), [state, setState] = useState<'ask' | 'done' | string>('ask'), [busy, run] = useBusy();
  const go = () => run(async () => { try { await api('/event/confirm-email', { body: { e: q.get('e'), t: q.get('t') } }); setState('done'); } catch (e) { setState((e as Error).message); } });
  return <main className="wrap narrow" style={{ padding: '48px 20px' }}>
    <h1 className="h-sm">{state === 'done' ? 'Email confirmed' : 'Confirm your email'}</h1>
    {state === 'ask' && <><p>Confirm this is your email, so Toast Roll can send your wedding invitations from it.</p><button className="btn" disabled={busy} onClick={go}>Confirm my email</button></>}
    {state === 'done' && <><p>You can now email invitations from your dashboard.</p><a className="btn" href="/admin#invites">Open Invitations</a></>}
    {state !== 'ask' && state !== 'done' && <p className="err" role="alert">{state}</p>}
  </main>;
}
