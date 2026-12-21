import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from './api';
import { toast, printSheet } from './ui';
import { readGuestFile } from './guestfile';

export type Guest = { id: string; name: string; note: string; table: string | null };
export type Table = { id: string; name: string; seats: number };
export type Plan = { guests: Guest[]; tables: Table[] };
const uid = () => Math.random().toString(36).slice(2, 10);
const EMPTY: Plan = { guests: [], tables: [{ id: uid(), name: 'Table 1', seats: 8 }, { id: uid(), name: 'Table 2', seats: 8 }] };

// The free planner on /free-wedding-seating-chart keeps its plan here until an event takes it in.
const LOCAL = 'toastroll.plan';
const MAX = 256 * 1024; // the server's own limit, so a local plan can always move into an event
export function readLocalPlan(raw: string | null): Plan | null {
  try { const p = JSON.parse(raw ?? ''); return Array.isArray(p?.guests) && Array.isArray(p?.tables) ? p : null; } catch { return null; }
}
export const shouldAdopt = (server: Plan | null, local: Plan | null) => !server?.guests?.length && !!local?.guests.length;
const localGet = () => { try { return localStorage.getItem(LOCAL); } catch { return null; } };

// Free seating pages pass paper (Letter for the US page, A4 for the UK one), their own print title, and blanks:
// empty seats print as lines to write on, so a plan with nobody seated prints as a blank template.
// the server's rev of a plan (worker/seating.ts): sha256 of the stored JSON, which is the saved body as sent
export const revOf = async (p: Plan | null) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(p) ?? 'null')))].map(b => b.toString(16).padStart(2, '0')).join('');

// the plan, loading, saving (1 s debounce, flushed on leave), refresh on return, undo: shared by the free planner and the dashboard's Seating
export function usePlan(local: boolean, onEmpty?: () => void) {
  const [plan, setPlanRaw] = useState<Plan | null>(null);
  const [save, setSave] = useState<'saved' | 'saving' | 'failed' | 'big'>('saved');
  const [undo, setUndo] = useState<{ label: string; plan: Plan } | null>(null);
  const timer = useRef<number>(0), undoTimer = useRef<number>(0), pending = useRef<Plan | null>(null);
  // base: the server's version this tab last saw (seating.ts rev). Saves send it, so a change made meanwhile (the AI connector) is never overwritten
  const base = useRef<string | null>(null), queue = useRef<Promise<unknown>>(Promise.resolve()), inFlight = useRef(0);
  const put = (p: Plan, keepalive?: boolean) => api('/event/seating', { method: 'PUT', body: p, admin: true, keepalive, ...(base.current && { headers: { 'if-match': base.current } }) });

  // leaving within the 1 s debounce must not lose the last edit
  useEffect(() => {
    // shortcut: with a save still in flight its base is not known yet, so this one goes unchecked; rare (an edit, then closing within a second)
    const flush = () => { if (!timer.current || !pending.current) return; clearTimeout(timer.current); timer.current = 0;
      (inFlight.current ? api('/event/seating', { method: 'PUT', body: pending.current, admin: true, keepalive: true }) : put(pending.current, true)).catch(() => {}); pending.current = null; };
    addEventListener('pagehide', flush); return () => { removeEventListener('pagehide', flush); flush(); };
  }, []); // ponytail: keepalive bodies cap at 64 KB (~1,000 guests); past that the last edit can still drop on close

  useEffect(() => {
    const open = (p: Plan | null) => { setPlanRaw(p?.guests ? p : EMPTY); if (!p?.guests?.length) onEmpty?.(); };
    if (local) open(readLocalPlan(localGet()));
    else api<Plan | null>('/event/seating', { admin: true }).then(async p => {
      base.current = await revOf(p);
      const mine = readLocalPlan(localGet());
      if (shouldAdopt(p, mine)) {
        await put(mine!).then(async () => {
          p = mine; base.current = await revOf(mine); try { localStorage.removeItem(LOCAL); } catch {}
          toast('Added the seating plan you started on the free planner.');
        }, () => {}); // stays in the browser; the next visit to this tab tries again
      }
      open(p);
    }).catch(e => toast(e.message));
  }, []);

  useEffect(() => {
    if (local) return;
    const fresh = () => { if (document.visibilityState === 'visible' && !pending.current) api<Plan | null>('/event/seating', { admin: true }).then(async p => { const r = await revOf(p); if (p?.guests && !pending.current && !inFlight.current) { base.current = r; setPlanRaw(p); } }, () => {}); };
    addEventListener('focus', fresh); document.addEventListener('visibilitychange', fresh);
    return () => { removeEventListener('focus', fresh); document.removeEventListener('visibilitychange', fresh); };
  }, []);

  const persist = (p: Plan) => {
    if (local) {
      const s = JSON.stringify(p);
      if (s.length > MAX) return setSave('big');
      try { localStorage.setItem(LOCAL, s); setSave('saved'); } catch { setSave('failed'); }
      return;
    }
    setSave('saving'); clearTimeout(timer.current); pending.current = p;
    // pending stays set until the save lands, so a focus reload can't put the older plan back on screen meanwhile
    // one save at a time, each sending the version the one before it made
    timer.current = window.setTimeout(() => { timer.current = 0; inFlight.current++; queue.current = queue.current.then(() => put(p).then(async () => { base.current = await revOf(p); setSave('saved'); }, async e => {
      if (e.code === 'seating_changed') { // changed elsewhere since this tab loaded it: show that version, say so, keep nothing half-merged
        const fresh = await api<Plan | null>('/event/seating', { admin: true }).catch(() => null);
        if (fresh) { base.current = await revOf(fresh); setPlanRaw(fresh?.guests ? fresh : EMPTY); setSave('saved'); }
        else setSave('failed');
        toast('The seating plan was changed somewhere else, maybe by your AI assistant. This is the latest version: please redo your last change.');
      } else { setSave('failed'); if (e.code === 'plan_too_large') toast(e.message); }
    }).finally(() => { inFlight.current--; if (pending.current === p) pending.current = null; })); }, 1000);
  };
  const setPlan = (p: Plan, undoLabel?: string) => {
    if (undoLabel && plan) { setUndo({ label: undoLabel, plan }); clearTimeout(undoTimer.current); undoTimer.current = window.setTimeout(() => setUndo(null), 8000); }
    setPlanRaw(p); persist(p);
  };
  const seated = (t: Table) => plan ? plan.guests.filter(g => g.table === t.id) : [];
  // false when the table is full: the caller keeps the guest chosen
  const assign = (gid: string, t: Table) => {
    if (!plan) return false;
    const g = plan.guests.find(x => x.id === gid);
    if (!g || g.table === t.id) return true;
    if (seated(t).length >= t.seats) { toast(`${t.name} is full (${t.seats}/${t.seats}). Unseat someone or add seats.`); return false; }
    setPlan({ ...plan, guests: plan.guests.map(x => x.id === gid ? { ...x, table: t.id } : x) });
    return true;
  };
  const updGuest = (id: string, ch: Partial<Guest>, label?: string) => plan && setPlan({ ...plan, guests: plan.guests.map(g => g.id === id ? { ...g, ...ch } : g) }, label);
  const addGuests = (rows: { name: string; note: string }[]) => plan && setPlan({ ...plan, guests: [...plan.guests, ...rows.map(r => ({ id: uid(), name: r.name.slice(0, 80), note: r.note.slice(0, 80), table: null }))] });
  const addTable = () => plan && setPlan({ ...plan, tables: [...plan.tables, { id: uid(), name: `Table ${plan.tables.length + 1}`, seats: 8 }] });
  const updTable = (id: string, ch: Partial<Table>) => plan && setPlan({ ...plan, tables: plan.tables.map(x => x.id === id ? { ...x, ...ch } : x) });
  const removeTable = (t: Table) => plan && setPlan({ tables: plan.tables.filter(x => x.id !== t.id), guests: plan.guests.map(g => g.table === t.id ? { ...g, table: null } : g) }, `Removed ${t.name}`);
  const removeGuest = (g: Guest) => plan && setPlan({ ...plan, guests: plan.guests.filter(x => x.id !== g.id) }, `Deleted ${g.name}`);
  const undoIt = () => { if (undo) { setPlan(undo.plan); setUndo(null); } };
  return { plan, save, persist, setPlan, undo, undoIt, seated, assign, updGuest, addGuests, addTable, updTable, removeTable, removeGuest };
}

export function Planner({ local = false, paper = '', printTitle = 'Seating plan', blanks = false }: { local?: boolean; paper?: 'A4' | 'letter' | ''; printTitle?: string; blanks?: boolean }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [q, setQ] = useState(''), [newGuest, setNewGuest] = useState(''), [pasteOpen, setPasteOpen] = useState(false);
  const [narrow, setNarrow] = useState(() => matchMedia('(max-width: 820px)').matches);
  useEffect(() => { const mq = matchMedia('(max-width: 820px)'), on = () => setNarrow(mq.matches); mq.addEventListener('change', on); return () => mq.removeEventListener('change', on); }, []);
  const { plan, save, persist, setPlan, undo, undoIt, seated, assign: seat, updGuest, addGuests, addTable, updTable, removeTable, removeGuest } = usePlan(local, () => setPasteOpen(true));
  if (!plan) return <p className="note">Loading your seating plan…</p>;

  const pool = plan.guests.filter(g => !g.table);
  const shown = pool.filter(g => (g.name + ' ' + g.note).toLowerCase().includes(q.toLowerCase()));
  const sel = plan.guests.find(g => g.id === selected);

  const assign = (gid: string, t: Table) => { if (seat(gid, t)) setSelected(null); };

  return (
    <div className="planner">
      <div className="pool card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span className="eyebrow">Unseated ({pool.length})</span>
          <span className={'status ' + (save === 'saved' ? 'ok' : save === 'failed' ? 'bad' : '')} aria-live="polite"><i />
            {save === 'saved' ? (local ? 'Saved in this browser' : 'Saved') : save === 'saving' ? 'Saving…' : save === 'big' ? 'Not saved. Remove some notes.'
              : local ? 'Not saved in this browser. Save it to your event to keep it.' : <>Not saved. <button className="link" onClick={() => persist(plan)}>Retry</button></>}</span>
        </div>
        {plan.guests.length > 0 && <input className="search" type="search" placeholder="Search guests" aria-label="Search unseated guests" value={q} onChange={e => setQ(e.target.value)} />}
        <div className="chips">
          {shown.map(g => editing === g.id ? (
            <GuestEdit key={g.id} g={g} onSave={ch => { updGuest(g.id, ch); setEditing(null); }} onDelete={() => { removeGuest(g); setEditing(null); }} onCancel={() => setEditing(null)} />
          ) : (
            <span key={g.id} className="chip-wrap">
              <button className="chip" draggable aria-pressed={selected === g.id}
                onDragStart={e => e.dataTransfer.setData('text/plain', g.id)} onClick={() => setSelected(selected === g.id ? null : g.id)}>
                {g.name}{g.note && <small>{g.note}</small>}
              </button>
              <button className="x" aria-label={`Edit ${g.name}`} onClick={() => setEditing(g.id)}>✎</button>
            </span>
          ))}
          {!shown.length && <span className="note">{!plan.guests.length ? 'Paste your guest list to start. One name per line.' : pool.length ? 'No unseated guest matches.' : 'Everyone has a seat.'}</span>}
        </div>
        <p className="note" aria-live="polite">{sel ? `Now tap a table for ${sel.name}.` : 'Tap a guest, then tap a table. On a computer you can drag.'}</p>
        <form style={{ display: 'flex', gap: 8 }} onSubmit={e => { e.preventDefault(); if (newGuest.trim()) { addGuests([{ name: newGuest.trim(), note: '' }]); setNewGuest(''); } }}>
          <input className="search" placeholder="Add a guest" aria-label="Guest name" value={newGuest} onChange={e => setNewGuest(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
          <button className="btn small">Add</button>
        </form>
        <button className="link" style={{ justifySelf: 'start' }} onClick={() => setPasteOpen(!pasteOpen)}>{pasteOpen ? 'Hide the paste box' : 'Paste or import a list'}</button>
        <div hidden={!pasteOpen}><PasteBox add={addGuests} done={() => setPasteOpen(false)} /></div>{/* stays mounted: hiding keeps what was pasted, as before */}
      </div>

      <div style={{ display: 'grid', gap: 16, minWidth: 0 }}>
        <div className="tables">
          {plan.tables.map(t => {
            const ss = seated(t), full = ss.length >= t.seats;
            return (
              <div key={t.id} className={`table${sel ? ' target' : ''}${full ? ' full' : ''}`}
                onDragOver={e => { e.preventDefault(); e.currentTarget.classList.add('drop'); }} onDragLeave={e => e.currentTarget.classList.remove('drop')}
                onDrop={e => { e.preventDefault(); e.currentTarget.classList.remove('drop'); assign(e.dataTransfer.getData('text/plain'), t); }}>
                <div className="table-top">
                  <input defaultValue={t.name} aria-label="Table name" maxLength={40}
                    onBlur={e => { const v = e.target.value.trim() || 'Untitled table'; e.target.value = v; if (v !== t.name) updTable(t.id, { name: v }); }} />
                  <span className="seats">{ss.length}/{t.seats}</span>
                </div>
                <div className="ring" aria-hidden="true">{Array.from({ length: t.seats }, (_, i) => <i key={i} className={i < ss.length ? 'on' : ''} />)}</div>
                {sel && !narrow && <button className="btn small block" disabled={full} onClick={() => assign(sel.id, t)}>{full ? 'Full' : `Seat ${sel.name} here`}</button>}
                <ul className="seated">
                  {ss.map(g => <li key={g.id}><span>{g.name}{g.note && <span className="muted cap"> {g.note}</span>}</span>
                    <button className="x" aria-label={`Unseat ${g.name}`} onClick={() => updGuest(g.id, { table: null }, `Unseated ${g.name}`)}>×</button></li>)}
                  {!ss.length && <li className="muted cap">Empty table</li>}
                </ul>
                <div className="table-foot">
                  <label className="muted">Seats <input type="number" min={1} max={30} defaultValue={t.seats} key={t.seats}
                    onBlur={e => {
                      const v = Math.max(1, Math.min(30, Number(e.target.value) || 8));
                      if (v < ss.length) { toast(`${t.name} has ${ss.length} guests seated. Unseat some first.`); e.target.value = String(t.seats); return; }
                      if (v !== t.seats) updTable(t.id, { seats: v });
                    }} /></label>
                  <button className="link" onClick={() => removeTable(t)}>Remove</button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="btns">
          <button className="btn ghost" onClick={addTable}>Add table</button>
          <button className="btn ghost" onClick={() => printSheet('plan', paper)}>{paper ? `Print on ${paper === 'A4' ? 'A4' : 'Letter'}` : 'Print view'}</button>
        </div>
      </div>

      {narrow && sel && (
        <div className="sheet" role="dialog" aria-label={`Choose a table for ${sel.name}`}>
          <div className="sheet-head"><span className="eyebrow">Seat {sel.name}</span><button className="btn ghost small" onClick={() => setSelected(null)}>Cancel</button></div>
          <div className="sheet-list">
            {plan.tables.map(t => { const left = t.seats - seated(t).length; return (
              <button key={t.id} className="btn ghost block" disabled={left <= 0} onClick={() => assign(sel.id, t)}>{t.name} · {left > 0 ? `${left} left` : 'Full'}</button>
            ); })}
          </div>
        </div>
      )}
      {undo && <div className="toast undo" role="status">{undo.label} <button className="link" onClick={undoIt}>Undo</button></div>}

      <PrintPlan plan={plan} title={printTitle} blanks={blanks} />
    </div>
  );
}

export function GuestEdit({ g, onSave, onDelete, onCancel }: { g: Guest; onSave: (ch: Partial<Guest>) => void; onDelete: () => void; onCancel: () => void }) {
  const [name, setName] = useState(g.name), [note, setNote] = useState(g.note);
  return (
    <form className="guest-edit" onSubmit={e => { e.preventDefault(); if (name.trim()) onSave({ name: name.trim(), note: note.trim() }); }}>
      <input className="search" aria-label="Name" value={name} onChange={e => setName(e.target.value)} autoFocus />
      <input className="search" aria-label="Note" placeholder="Note" value={note} onChange={e => setNote(e.target.value)} />
      <div className="btns"><button className="btn small">Save</button><button type="button" className="btn ghost small" onClick={onDelete}>Delete guest</button><button type="button" className="link" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

export function PasteBox({ add, done }: { add: (rows: { name: string; note: string }[]) => void; done: () => void }) {
  const [paste, setPaste] = useState(''), fileRef = useRef<HTMLInputElement>(null);
  return (
          <form className="stack" onSubmit={e => {
            e.preventDefault();
            const rows = paste.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [name, ...rest] = l.split(','); return { name: name.trim(), note: rest.join(',').trim() }; });
            if (!rows.length) return;
            add(rows); setPaste(''); done(); toast(`Added ${rows.length} guest${rows.length === 1 ? '' : 's'}`);
          }}>
            <div className="field"><label htmlFor="pasteBox">One name per line, optional ", note"</label>
              <textarea id="pasteBox" rows={6} value={paste} onChange={e => setPaste(e.target.value)} placeholder={'Grandma Rose, wheelchair\nSam Okafor\nLeila Haddad, vegetarian'} /></div>
            <div className="btns">
              <button className="btn small">Add guests</button>
              <button type="button" className="btn small ghost" onClick={() => fileRef.current?.click()}>Choose a file</button>
              <input ref={fileRef} type="file" hidden accept=".docx,.xlsx,.csv,.tsv,.txt,.doc,.xls" onChange={async e => {
                const f = e.target.files?.[0]; e.target.value = '';
                if (!f) return;
                try {
                  const text = (await readGuestFile(f)).trim();
                  if (!text) return toast('No names found in that file. Names should be in the first column, or one per line.');
                  setPaste(p => p.trim() ? `${p.trim()}\n${text}` : text);
                  toast(`Found ${text.split('\n').length} names. Check the list, then tap Add guests.`);
                } catch (err) { toast((err as Error).message); }
              }} />
            </div>
            <span className="hint">Word, Excel, CSV or text. Read on this device, not uploaded.</span>
            <details className="hint">
              <summary>How should my file look?</summary>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                <li>One guest per row or line.</li>
                <li>Excel: names in the first column, or a column headed <b>Name</b> (or <b>First name</b> and <b>Last name</b>). Other columns, like dietary needs, are left out.</li>
                <li>Word: one name per line, or a simple table. Anything after a comma is left out.</li>
                <li>No merged cells or tables inside tables. Only the first sheet is read.</li>
              </ul>
            </details>
          </form>
  );
}

// what Print shows (screen-hidden; print.css shows it)
export function PrintPlan({ plan, title, blanks = false }: { plan: Plan; title: string; blanks?: boolean }) {
  const seated = (t: Table) => plan.guests.filter(g => g.table === t.id), pool = plan.guests.filter(g => !g.table);
  return createPortal(<div className="print-plan" aria-hidden="true">
        <h2 className="print-title">{title} <small>{plan.guests.length - pool.length} seated · {plan.tables.length} tables</small></h2>
        {plan.tables.map(t => <div key={t.id} className="print-table"><h3>{t.name} <small>{seated(t).length}/{t.seats}</small></h3><ol>{seated(t).map(g => <li key={g.id}><span>{g.name}{g.note && <small> ({g.note})</small>}</span></li>)}{blanks && Array.from({ length: Math.max(0, t.seats - seated(t).length) }, (_, i) => <li key={'b' + i} className="blank"><span /></li>)}</ol></div>)}
        {pool.length > 0 && <div className="print-table"><h3>Unseated <small>{pool.length}</small></h3><ul>{pool.map(g => <li key={g.id}><span>{g.name}{g.note && <small> ({g.note})</small>}</span></li>)}</ul></div>}
      </div>, document.body);
}
