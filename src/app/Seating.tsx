// The dashboard's Seating in the sample's look (docs/dashboard-screens.md): the guest list, the 3D room built from the
// couple's own tables, and the tables as cards. Same plan, same saving as the free planner (usePlan); a guest has a table, not a chair.
import { useRef, useState } from 'react';
import { Stage } from './Stage';
import { usePlan, GuestEdit, PasteBox, PrintPlan, type Table, type Guest } from './Planner';
import { printSheet } from './ui';

const small = () => !!globalThis.matchMedia?.('(max-width: 820px)').matches;
// what the 3D room draws well; bigger rooms are cards only
export const fits3 = (ts: { seats: number }[]) => ts.length > 0 && ts.length <= 24 && ts.every(t => t.seats <= 12);
const num = (t: Table) => /^Table (\d+)$/.exec(t.name)?.[1];
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function Seating() {
  const [pasteOpen, setPasteOpen] = useState(false);
  const P = usePlan(false, () => setPasteOpen(true));
  const [held, setHeld] = useState<string | null>(null), [at, setAt] = useState(-1), [find, setFind] = useState(''), [who, setWho] = useState<'all' | 'no'>('all');
  const [editing, setEditing] = useState<string | null>(null), [sheet, setSheet] = useState<string | null>(null), [newGuest, setNewGuest] = useState(''), [said, say] = useState('');
  const rebuild = useRef(0), live = useRef<{ seats: number[]; show: (o: any) => void }>({ seats: [], show: () => {} });
  const { plan } = P;
  if (!plan) return <p className="note">Loading your seating plan…</p>;

  const ts = plan.tables, t0 = at < ts.length ? at : -1, h = plan.guests.find(g => g.id === held);
  const sat = plan.guests.filter(g => g.table && ts.some(t => t.id === g.table)).length, left = plan.guests.length - sat;
  const free = (t: Table) => t.seats - P.seated(t).length;
  const where = (g: Guest) => ts.find(t => t.id === g.table)?.name ?? 'No chair';
  const go = (i: number) => { setAt(i); };
  const sit = (i: number) => {
    const t = ts[i]; if (!h || !t) return;
    if (!P.assign(h.id, t)) return;
    setHeld(null); setAt(i);
    const rest = left - (h.table ? 0 : 1);
    say(rest ? `${h.name} sits at ${t.name}. ${plural(rest, 'guest')} to go.` : `That's everyone. All ${plan.guests.length} have a chair.`);
  };
  const choose = (g: Guest) => {
    const on = held === g.id ? null : g.id; setHeld(on); setEditing(null);
    if (on) { setAt(ts.findIndex(t => t.id === g.table)); if (small()) requestAnimationFrame(() => document.querySelector('.st-place')?.scrollIntoView({ block: 'center' })); }
  };
  const q = find.trim().toLowerCase(), list = plan.guests.filter(g => (who === 'all' || !g.table) && (g.name + ' ' + g.note).toLowerCase().includes(q));
  const seats = ts.map(t => t.seats), room = fits3(ts);
  // chairs fill in list order: empty chairs are the ones after the seated guests
  const empties = ts.flatMap((t, i) => Array.from({ length: Math.max(0, t.seats - P.seated(t).length) }, (_, k) => [i, P.seated(t).length + k]));
  live.current = { seats, show: o => { o.focus(t0); o.empty(empties); } };
  const sheetT = ts.find(t => t.id === sheet);

  return (
    <div className="seating">
      <p className="st-sub">{plan.guests.length ? `${sat} of ${plural(plan.guests.length, 'guest')} have a chair.` : 'Add your guests, then give each a table.'}
        <span className={'status ' + (P.save === 'saved' ? 'ok' : P.save === 'failed' ? 'bad' : '')} aria-live="polite"><i />
          {P.save === 'saved' ? 'Saved' : P.save === 'saving' ? 'Saving…' : <>Not saved. <button className="link" onClick={() => P.persist(plan)}>Retry</button></>}</span></p>
      <div className="st-grid">
        <section className="st-people" aria-label="Guests">
          <label className="sr-only" htmlFor="st-find">Find a guest</label>
          {plan.guests.length > 0 && <input id="st-find" type="search" className="search" placeholder="Find a guest" value={find} onChange={e => setFind(e.target.value)} />}
          {plan.guests.length > 0 && <div className="seg" role="group" aria-label="Show">
            <button type="button" aria-pressed={who === 'all'} onClick={() => setWho('all')}>Everyone</button>
            <button type="button" aria-pressed={who === 'no'} onClick={() => setWho('no')}>No chair ({left})</button>
          </div>}
          <ul className="st-rows">
            {list.map(g => editing === g.id
              ? <li key={g.id}><GuestEdit g={g} onSave={ch => { P.updGuest(g.id, ch); setEditing(null); }} onDelete={() => { P.removeGuest(g); setEditing(null); if (held === g.id) setHeld(null); }} onCancel={() => setEditing(null)} /></li>
              : <li key={g.id}>
                <button type="button" className="st-row" draggable aria-pressed={held === g.id} onDragStart={e => e.dataTransfer.setData('text/plain', g.id)} onClick={() => choose(g)}>
                  <span className="g"><b>{g.name}</b>{g.note && <small>{g.note}</small>}</span><small className={g.table ? '' : 'none'}>{where(g)}</small>
                </button>
                <button type="button" className="st-edit" aria-label={`Edit ${g.name}`} onClick={() => setEditing(g.id)}>✎</button>
              </li>)}
            {!list.length && <li className="note">{!plan.guests.length ? 'Paste your guest list to start. One name per line.' : who === 'no' && !q ? 'Everyone has a chair.' : 'Nobody by that name.'}</li>}
          </ul>
          <form className="st-add" onSubmit={e => { e.preventDefault(); if (newGuest.trim()) { P.addGuests([{ name: newGuest.trim(), note: '' }]); setNewGuest(''); } }}>
            <input className="search" placeholder="Add a guest" aria-label="Guest name" value={newGuest} onChange={e => setNewGuest(e.target.value)} />
            <button className="btn small">Add</button>
          </form>
          <button className="link" onClick={() => setPasteOpen(!pasteOpen)}>{pasteOpen ? 'Hide the paste box' : 'Paste or import a list'}</button>
          <div hidden={!pasteOpen}><PasteBox add={P.addGuests} done={() => setPasteOpen(false)} /></div>
        </section>

        <div className="st-main">
          {room ? <Stage kind="room" arg={{ tables: seats }} wait="Setting the tables…"
            sync={o => {
              // a different room (tables or seats changed): rebuilt after a short pause, the old one shows meanwhile
              if (o.tables?.join() !== seats.join()) {
                clearTimeout(rebuild.current);
                rebuild.current = window.setTimeout(() => { o.rebuild(live.current.seats); live.current.show(o); }, 400);
                return;
              }
              live.current.show(o);
            }}
            pick={i => { if (h && ts[i] && free(ts[i]) > 0) sit(i); else go(i); }}
            labels={t0 < 0 ? ts.map((t, i) => ({
              key: t.id, cls: num(t) ? 'n' + (free(t) ? ' gap' : '') : free(t) ? 'gap' : '', text: num(t) ?? t.name,
              name: `${t.name}, ${free(t) ? plural(free(t), 'free chair') : 'full'}`, at: (o: any) => o.tables?.length === ts.length ? o.table(i) : null,
              act: () => (h && free(t) ? sit(i) : go(i)),
            })) : Array.from({ length: ts[t0].seats }, (_, k) => {
              const g = P.seated(ts[t0])[k];
              return {
                key: ts[t0].id + k, cls: 's' + (g ? '' : ' free'), on: !!g && held === g.id, text: g ? g.name : 'Free', name: g ? `${g.name}, ${ts[t0].name}` : `Free chair at ${ts[t0].name}`,
                at: (o: any) => o.tables?.[t0] === ts[t0].seats ? o.seat(t0, k) : null,
                act: () => { if (g) choose(g); else if (h) sit(t0); else { setWho('no'); say('Choose a guest from the list to sit here.'); } },
              };
            })}>
            <div className="stepper">
              <button type="button" aria-label="Previous table" onClick={() => go(t0 < 0 ? ts.length - 1 : (t0 + ts.length - 1) % ts.length)}>‹</button>
              <button type="button" className="tw" onClick={() => go(-1)}>{t0 < 0 ? 'All tables' : ts[t0].name}</button>
              <button type="button" aria-label="Next table" onClick={() => go((t0 + 1) % ts.length)}>›</button>
            </div>
          </Stage> : ts.length > 0 && <p className="note">This room has more than 24 tables or more than 12 seats at a table, so it shows as cards, without the 3D view.</p>}

          <p className="note st-said" aria-live="polite">{said}</p>
          {h && <div className="st-place" role="group" aria-label={`Choose a table for ${h.name}`}>
            <div className="st-place-top"><b>Where should {h.name} sit?</b><button type="button" className="link" onClick={() => setHeld(null)}>Cancel</button></div>
            <div className="st-tb">{ts.map((t, i) => <button key={t.id} type="button" disabled={!free(t) || t.id === h.table} aria-label={`${t.name}, ${free(t) ? plural(free(t), 'free chair') : 'full'}`} onClick={() => sit(i)}>
              {num(t) ?? t.name}<small>{t.id === h.table ? 'here now' : free(t) ? `${free(t)} free` : 'full'}</small></button>)}</div>
            {h.table && <button type="button" className="btn ghost small" onClick={() => { P.updGuest(h.id, { table: null }, `Unseated ${h.name}`); setHeld(null); say(`${h.name} needs a chair.`); }}>Take off the table</button>}
          </div>}

          <div className="st-cards">
            {ts.map((t, i) => {
              const ss = P.seated(t);
              return (
                <section key={t.id} className={'st-card' + (i === t0 ? ' on' : '')} aria-label={t.name}
                  onDragOver={e => { e.preventDefault(); e.currentTarget.classList.add('drop'); }} onDragLeave={e => e.currentTarget.classList.remove('drop')}
                  onDrop={e => { e.preventDefault(); e.currentTarget.classList.remove('drop'); const g = plan.guests.find(x => x.id === e.dataTransfer.getData('text/plain')); if (g && P.assign(g.id, t)) say(`${g.name} sits at ${t.name}.`); }}>
                  <div className="st-card-top">
                    <button type="button" className="st-tname" onClick={() => go(i)}>{t.name}<small>{ss.length} of {t.seats}</small></button>
                    <button type="button" className="link" aria-label={`Table settings for ${t.name}`} onClick={() => setSheet(t.id)}>Edit</button>
                  </div>
                  <ul>{ss.map(g => <li key={g.id}><button type="button" className="st-name" aria-pressed={held === g.id} onClick={() => choose(g)}>{g.name}</button>
                    <button type="button" className="x" aria-label={`Unseat ${g.name}`} onClick={() => P.updGuest(g.id, { table: null }, `Unseated ${g.name}`)}>×</button></li>)}
                    {!ss.length && <li className="note">Empty table</li>}</ul>
                </section>
              );
            })}
          </div>
          <div className="btns">
            <button className="btn ghost" onClick={P.addTable}>Add table</button>
            <button className="btn ghost" onClick={() => printSheet('plan', '')}>Print view</button>
          </div>
        </div>
      </div>
      <p className="note">Chairs fill in list order, so names can move round a table when someone is taken off it.</p>

      {sheetT && <TableSheet t={sheetT} n={P.seated(sheetT).length} close={() => setSheet(null)}
        save={ch => P.updTable(sheetT.id, ch)} remove={() => { P.removeTable(sheetT); setSheet(null); setAt(-1); }} />}
      {P.undo && <div className="toast undo" role="status">{P.undo.label} <button className="link" onClick={P.undoIt}>Undo</button></div>}
      <PrintPlan plan={plan} title="Seating plan" />
    </div>
  );
}

function TableSheet({ t, n, close, save, remove }: { t: Table; n: number; close: () => void; save: (ch: Partial<Table>) => void; remove: () => void }) {
  const [name, setName] = useState(t.name), [seats, setSeats] = useState(String(t.seats));
  const s = Math.max(1, Math.min(30, Number(seats) || 0)), low = s < n;
  return (
    <div className="sheet st-sheet" role="dialog" aria-label={`Table settings for ${t.name}`} onKeyDown={e => e.key === 'Escape' && close()}>
      <div className="sheet-head"><span className="eyebrow">{t.name}</span><button className="btn ghost small" onClick={close}>Close</button></div>
      <form className="sheet-form" onSubmit={e => { e.preventDefault(); if (low) return; save({ name: name.trim() || 'Untitled table', seats: s }); close(); }}>
        <div className="field"><label htmlFor="st-tn">Name</label><input id="st-tn" maxLength={40} value={name} onChange={e => setName(e.target.value)} autoFocus /></div>
        <div className="field"><label htmlFor="st-ts">Seats</label><input id="st-ts" type="number" inputMode="numeric" min={1} max={30} value={seats} onChange={e => setSeats(e.target.value)} />
          {low && <span className="hint bad">{t.name} has {n} guests seated. Take some off first.</span>}</div>
        <div className="btns"><button className="btn small" disabled={low}>Save</button><button type="button" className="btn ghost small" onClick={remove}>Remove table</button></div>
      </form>
    </div>
  );
}
