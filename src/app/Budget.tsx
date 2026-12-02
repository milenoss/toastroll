import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type EventSummary } from './api';
import { toast, useBusy } from './ui';
import { Field } from './Couple';
import { Sheet, Unlock, errMsg } from './DayPlan';
import { CATEGORIES, CATEGORY_LABEL, convert, decimals, fmtMoney, lineSums, suggestCur, toMinor, type Rates } from './money';
import { budgetTotals, fmtDay, money, noRate, sumLines, type Tot } from './homeData';

export type Line = { id: string; supplier_id: string | null; title: string; category: string; cur: string | null; planned_c: number | null; actual_c: number | null; note: string | null };
export type Payment = { id: string; line_id: string; label: string; amount_c: number; due: string | null; paid_at: number | null };
type ReceiptMeta = { id: string; line_id: string; name: string; content_type: string; size: number; created_at: number };
export type BudgetData = { home_cur: string | null; email: string | null; lines: Line[]; payments: Payment[]; receipts: ReceiptMeta[]; rates: Rates | null };

const COMMON = ['GBP', 'EUR', 'USD', 'INR', 'AUD', 'CAD', 'CHF', 'THB', 'AED'];
let curOpts: [string, string][] | undefined;
const currencies = () => curOpts ??= [...COMMON, ...(Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf('currency').filter(c => !COMMON.includes(c))]
  .map(c => {
    let s = c;
    try { s = new Intl.NumberFormat('en', { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find(p => p.type === 'currency')?.value ?? c; } catch { /* unknown code */ }
    return [c, s === c ? c : `${s} ${c}`];
  });
export const CurSelect = (p: { id: string; value: string; onChange: (c: string) => void; disabled?: boolean; describedBy?: string }) => (
  <select id={p.id} value={p.value} disabled={p.disabled} aria-describedby={p.describedBy} onChange={e => p.onChange(e.target.value)}>
    {currencies().map(([c, l]) => <option key={c} value={c}>{l}</option>)}
  </select>
);

// minor units -> plain text for an input
export const plain = (minor: number | null, cur: string) => {
  if (minor == null) return '';
  const d = decimals(cur), v = minor / 10 ** d;
  return minor % 10 ** d ? v.toFixed(d) : String(v);
};
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const byDue = (a: Payment, b: Payment) => (a.due ?? '9') < (b.due ?? '9') ? -1 : 1;

const Clip = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M21 11l-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7" /></svg>;

export function BudgetTab({ ev }: { ev: EventSummary }) {
  const [b, setB] = useState<BudgetData | null>(null);
  const [err, setErr] = useState('');
  const [sheet, setSheet] = useState<string | null>(null); // a line id or 'new'
  const [busy, run] = useBusy();
  const loaded = useRef(false);
  const load = useCallback(() => api<BudgetData>('/event/budget', { admin: true }).then(d => { loaded.current = true; setB(d); setErr(''); }, e => {
    if (loaded.current) toast(errMsg(e)); else setErr(errMsg(e));
  }), []);
  useEffect(() => { load(); }, [load]);
  const setHome = (cur: string) => run(async () => {
    try { await api('/event/budget/home', { method: 'PUT', body: { cur }, admin: true }); await load(); }
    catch (e) { toast(errMsg(e)); }
  });

  if (!b) return err
    ? <div className="card"><p className="note bad" role="alert">{err}</p><div><button className="btn small" onClick={load}>Retry</button></div></div>
    : <p className="note">Loading your budget…</p>;

  const head = (picker: boolean) => (
    <div className="bud-head">
      <div><p className="note" style={{ margin: 0 }}>Free on every plan. Both of you see the same numbers.</p></div>
      {picker && <div className="btns">
        <div className="field"><label htmlFor="bud-tot">Totals in</label><CurSelect id="bud-tot" value={b.home_cur!} disabled={busy} onChange={setHome} /></div>
        <button className="btn" onClick={() => setSheet('new')}>+ Add cost</button>
      </div>}
    </div>
  );
  if (!b.home_cur) return <div className="dayplan">{head(false)}<HomeCard save={setHome} busy={busy} /></div>;

  const home = b.home_cur, rates = b.rates, today = ymd(new Date());
  const soon = (() => { const d = new Date(); d.setDate(d.getDate() + 7); return ymd(d); })();
  const curOf = (l: Line) => l.cur ?? home;
  const paysOf = (id: string) => b.payments.filter(p => p.line_id === id);

  const R = budgetTotals(b, today), T = R, over = R.overCount, next = R.next;
  const total = (ls: Line[], k: 'planned' | 'actual' | 'paid' | 'left') => sumLines(ls, b.payments, home, rates, k);
  const big = (t: Tot) => (t.conv ? '≈ ' : '') + fmtMoney(t.sum, home, true);
  const missed = noRate;
  const late = !!next?.late;
  const open = sheet === 'new' ? null : b.lines.find(l => l.id === sheet);

  const paySummary = (ps: Payment[], c: string) => {
    if (!ps.length) return { text: 'No payments yet', due: false };
    const unpaid = ps.filter(p => !p.paid_at).sort(byDue);
    if (!unpaid.length) return { text: 'Paid', due: false };
    const n = unpaid[0], k = ps.length - unpaid.length;
    return { text: `${money(n.amount_c, c)} ${n.due ? 'due ' + fmtDay(n.due) : 'to pay'}${ps.length > 1 ? ` · ${k} of ${ps.length} paid` : ''}`, due: !!n.due && n.due <= soon };
  };
  const groups = CATEGORIES.map(cat => [cat, b.lines.filter(l => (CATEGORIES.includes(l.category) ? l.category : 'other') === cat)] as const).filter(([, ls]) => ls.length);

  return (
    <div className="dayplan">
      {head(true)}
      <div className="bud-cards">
        <div className="card bud-card"><span className="eyebrow">Planned</span><span className="bud-big">{big(T.planned)}</span>
          {missed(T.planned) && <span className="bud-sub">{missed(T.planned)}</span>}</div>
        <div className="card bud-card"><span className="eyebrow">Agreed</span><span className="bud-big">{big(T.actual)}</span>
          {missed(T.actual) && <span className="bud-sub">{missed(T.actual)}</span>}
          {over > 0 && <span className="bud-alert">{over} {over === 1 ? 'cost' : 'costs'} over plan</span>}</div>
        <div className="card bud-card"><span className="eyebrow">Paid · left to pay</span><span className="bud-big">{big(T.paid)}</span>
          {missed(T.paid) && <span className="bud-sub">{missed(T.paid)}</span>}
          <span className="bud-sub">{big(T.left)}{missed(T.left)} still to pay</span></div>
        {next
          ? <div className="card bud-card next"><span className="eyebrow">Next payment</span><span className={late ? 'bud-big bud-alert' : 'bud-big'}>{money(next.amount_c, next.cur)}</span><span className={late ? 'bud-alert' : undefined}>{next.title} · {fmtDay(next.due, true)}{late && ' · overdue'}</span></div>
          : <div className="card bud-card"><span className="eyebrow">Next payment</span><span className="bud-big">Nothing due</span></div>}
      </div>

      {b.lines.length === 0 ? (
        <div className="empty">
          <div className="tbl-wrap bud-eg" aria-hidden="true"><table className="cmp bud-tbl"><tbody>
            {([['Venue', 12000], ['Photo & video', 3000], ['Wedding dress', 2200]] as const).map(([t, v]) => (
              <tr key={t}><td>{t}</td><td className="num">{fmtMoney(v * 10 ** decimals(home), home, true)}</td><td>No payments yet</td></tr>
            ))}
          </tbody></table></div>
          <button className="btn small" onClick={() => setSheet('new')}>+ Add your first cost</button>
        </div>
      ) : (
        <div className="tbl-wrap">
          <table className="cmp bud-tbl">
            <thead><tr><th>Cost</th><th className="num">Planned</th><th className="num">Agreed</th><th>Payments</th><th className="num">Files</th></tr></thead>
            {groups.map(([cat, ls]) => { const sub = total(ls, 'actual'); return (
              <tbody key={cat}>
                <tr className="bud-grp"><th colSpan={2} scope="rowgroup">{CATEGORY_LABEL[cat]}</th>
                  <td className="num">{big(sub)}{missed(sub)}</td><td colSpan={2} /></tr>
                {ls.map(l => {
                  const c = curOf(l), ps = paysOf(l.id), sum = paySummary(ps, c), files = b.receipts.filter(r => r.line_id === l.id).length;
                  const act = l.actual_c ?? (ps.length ? lineSums(l, ps).actual : null);
                  const conv = c !== home && act != null ? convert(act, c, home, rates) : null;
                  return (
                    <tr key={l.id} className="bud-row" onClick={() => setSheet(l.id)}>
                      <td><button className="bud-open" onClick={() => setSheet(l.id)}>{l.title}</button>{l.supplier_id && <span className="pill">Supplier</span>}</td>
                      <td className="num bud-muted">{l.planned_c != null ? money(l.planned_c, c) : '—'}</td>
                      <td className="num">
                        <div className={l.actual_c == null && act != null ? 'bud-muted' : undefined}>{act != null ? money(act, c) : '—'}</div>
                        {conv != null && <div className="bud-sub">≈ {fmtMoney(conv, home, true)}</div>}
                        {l.planned_c != null && l.actual_c != null && l.actual_c > l.planned_c && <div className="bud-sub bud-alert">{money(l.actual_c - l.planned_c, c)} over</div>}
                      </td>
                      <td className={sum.due ? 'bud-alert' : undefined}>{sum.text}</td>
                      <td className="num"><span className="bud-clip"><Clip />{files}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            ); })}
          </table>
        </div>
      )}

      <p className="note" style={{ margin: 0 }}>
        {rates ? `≈ converted at European Central Bank rates, ${new Date(rates.day + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}.` : 'Rates unavailable right now.'}
        {b.email && ` Reminders go to ${b.email} 7 days and 1 day before each payment.`}
      </p>

      {ev.plan !== 'full' && (
        <div className="card ck-up">
          <p style={{ margin: 0 }}>Your suppliers are in. Give each of them their own page with the day's timeline, in their language.</p>
          <Unlock plan={ev.plan} label="Unlock supplier pages" />
        </div>
      )}

      {sheet && (sheet === 'new' || open) && <LineSheet key={sheet} line={open ?? null} files={open ? b.receipts.filter(r => r.line_id === open.id) : []} pays={open ? paysOf(open.id) : []} home={home} reload={load} close={() => setSheet(null)} />}
    </div>
  );
}

function HomeCard({ save, busy }: { save: (cur: string) => void; busy: boolean }) {
  const [cur, setCur] = useState(() => suggestCur(navigator.language));
  return (
    <div className="card">
      <h3 className="h-sm">Which currency do you think in?</h3>
      <div className="field"><label htmlFor="bud-home">Currency</label><CurSelect id="bud-home" value={cur} onChange={setCur} /></div>
      <div><button className="btn small" disabled={busy} onClick={() => save(cur)}>{busy ? 'Saving…' : 'Save'}</button></div>
    </div>
  );
}

type Row = { key: string; label: string; amount: string; due: string; paid: boolean };
type Saved = { id: string; label: string; amount_c: number; due: string | null; paid: boolean };
let rowN = 0;

function LineSheet({ line, files, pays, home, reload, close }: { line: Line | null; files: ReceiptMeta[]; pays: Payment[]; home: string; reload: () => Promise<unknown>; close: () => void }) {
  const lineCur = line?.cur ?? home;
  const [f, setF] = useState({
    title: line?.title ?? '', category: line?.category ?? 'other', cur: lineCur,
    planned: plain(line?.planned_c ?? null, lineCur), actual: plain(line?.actual_c ?? null, lineCur), note: line?.note ?? '',
  });
  const [rows, setRows] = useState<Row[]>(() => pays.map(p => ({ key: p.id, label: p.label, amount: plain(p.amount_c, lineCur), due: p.due ?? '', paid: !!p.paid_at })));
  // what the server holds, by row key; kept current as each call succeeds so a retry after a failure doesn't repeat work
  const saved = useRef(new Map<string, Saved>(pays.map(p => [p.id, { id: p.id, label: p.label, amount_c: p.amount_c, due: p.due, paid: !!p.paid_at }])));
  const lineId = useRef(line?.id);
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, run] = useBusy();

  const locked = (!!line || !!lineId.current) && rows.some(r => saved.current.has(r.key)); // saved payments pin the currency
  const setRow = (key: string, o: Partial<Row>) => setRows(rs => rs.map(r => r.key === key ? { ...r, ...o } : r));
  const actual = f.actual.trim() ? toMinor(f.actual, f.cur) : null;
  const paySum = rows.reduce((s, r) => s + (toMinor(r.amount, f.cur) ?? 0), 0);

  const save = () => run(async () => {
    if (!f.title.trim()) return setErr('Give this cost a title.');
    const amt = (t: string) => t.trim() ? toMinor(t, f.cur) : null;
    const planned_c = amt(f.planned), actual_c = amt(f.actual);
    if ((f.planned.trim() && planned_c == null) || (f.actual.trim() && actual_c == null)) return setErr('Enter amounts as numbers, like 1200 or 1,200.50.');
    const ps = rows.map(r => ({ r, amount_c: toMinor(r.amount, f.cur) }));
    if (ps.some(p => !p.amount_c)) return setErr('Enter an amount above zero for each payment.');
    setErr('');
    try {
      for (const [key, s] of [...saved.current]) if (!rows.some(r => r.key === key)) {
        await api(`/event/budget/payments/${s.id}`, { method: 'DELETE', admin: true }); saved.current.delete(key);
      }
      const body = { title: f.title.trim(), category: f.category, cur: f.cur, planned_c, actual_c, note: f.note.trim() };
      if (lineId.current) await api(`/event/budget/lines/${lineId.current}`, { method: 'PATCH', body, admin: true });
      else lineId.current = (await api<{ id: string }>('/event/budget/lines', { body, admin: true })).id;
      for (const { r, amount_c } of ps) {
        const now: Saved = { id: '', label: r.label.trim(), amount_c: amount_c!, due: r.due || null, paid: r.paid }, s = saved.current.get(r.key);
        if (!s) {
          const { id } = await api<{ id: string }>('/event/budget/payments', { body: { line_id: lineId.current, label: now.label, amount_c: now.amount_c, due: now.due, paid: now.paid }, admin: true });
          saved.current.set(r.key, { ...now, id });
          continue;
        }
        const diff: Record<string, unknown> = {};
        if (now.label !== s.label) diff.label = now.label;
        if (now.amount_c !== s.amount_c) diff.amount_c = now.amount_c;
        if (now.due !== s.due) diff.due = now.due;
        if (now.paid !== s.paid) diff.paid = now.paid;
        if (Object.keys(diff).length) await api(`/event/budget/payments/${s.id}`, { method: 'PATCH', body: diff, admin: true });
        saved.current.set(r.key, { ...now, id: s.id });
      }
      await reload(); close();
    } catch (e) { toast(errMsg(e)); await reload(); }
  });
  const del = () => run(async () => {
    try { await api(`/event/budget/lines/${line!.id}`, { method: 'DELETE', admin: true }); await reload(); close(); }
    catch (e) { toast(errMsg(e)); }
  });

  return (
    <Sheet title={line ? line.title : 'Add cost'} close={close}>
      <form className="sheet-form" onSubmit={e => { e.preventDefault(); save(); }}>
        <Field id="b-title" label="Title" required maxLength={80} placeholder="Wedding dress" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} />
        <div className="two">
          <div className="field"><label htmlFor="b-cat">Category</label>
            <select id="b-cat" value={f.category} onChange={e => setF({ ...f, category: e.target.value })}>
              {CATEGORIES.map(c => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></div>
          <div className="field"><label htmlFor="b-cur">Currency</label>
            <CurSelect id="b-cur" value={f.cur} disabled={locked} describedBy={locked ? 'b-cur-hint' : undefined} onChange={cur => setF({ ...f, cur })} />
            {locked && <span className="hint" id="b-cur-hint">Remove its payments to change the currency.</span>}</div>
        </div>
        <div className="two">
          <Field id="b-planned" label="Planned" inputMode="decimal" autoComplete="off" value={f.planned} onChange={e => setF({ ...f, planned: e.target.value })} />
          <Field id="b-actual" label="Agreed price" inputMode="decimal" autoComplete="off" value={f.actual} onChange={e => setF({ ...f, actual: e.target.value })} />
        </div>

        <div className="bud-pays">
          <h3 className="eyebrow" style={{ margin: 0 }}>Payments</h3>
          {rows.map((r, i) => (
            <div key={r.key} className="bud-pay" role="group" aria-label={`Payment ${i + 1}`}>
              <input aria-label={`Payment ${i + 1} label`} placeholder="Deposit" maxLength={60} value={r.label} onChange={e => setRow(r.key, { label: e.target.value })} />
              <input aria-label={`Payment ${i + 1} amount`} placeholder="Amount" inputMode="decimal" autoComplete="off" value={r.amount} onChange={e => setRow(r.key, { amount: e.target.value })} />
              <input type="date" aria-label={`Payment ${i + 1} due date`} value={r.due} onChange={e => setRow(r.key, { due: e.target.value })} />
              <div className="bud-pay-end">
                <label className="bud-paid"><input type="checkbox" aria-label={`Payment ${i + 1} paid`} checked={r.paid} onChange={e => setRow(r.key, { paid: e.target.checked })} />Paid</label>
                <button type="button" className="btn ghost small" aria-label={`Remove payment ${i + 1}`} onClick={() => setRows(rs => rs.filter(x => x.key !== r.key))}>Remove</button>
              </div>
            </div>
          ))}
          {actual != null && paySum > actual && <p className="note bad" style={{ margin: 0 }}>Payments add up to more than the agreed price.</p>}
          <div><button type="button" className="btn ghost small" disabled={rows.length >= 20}
            onClick={() => setRows(rs => [...rs, { key: 'n' + ++rowN, label: '', amount: '', due: '', paid: false }])}>+ Payment</button></div>
        </div>

        <Receipts line={line} files={files} reload={reload} />

        <div className="field"><label htmlFor="b-note">Note</label>
          <textarea id="b-note" rows={2} maxLength={300} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></div>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn block" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        {line && (confirm
          ? <div className="confirm-row" role="group" aria-label={`Confirm delete ${line.title}`}>
              <span>Delete {line.title}? Its payments and receipts go too.</span>
              <button type="button" className="btn danger small" disabled={busy} onClick={del}>Delete</button>
              <button type="button" className="btn ghost small" autoFocus onClick={() => setConfirm(false)}>Keep</button>
            </div>
          : <div><button type="button" className="btn ghost small bud-del" onClick={() => setConfirm(true)}>Delete cost</button></div>)}
      </form>
    </Sheet>
  );
}

const MAX = 10_000_000;
function Receipts({ line, files, reload }: { line: Line | null; files: ReceiptMeta[]; reload: () => Promise<unknown> }) {
  const [busy, run] = useBusy();
  const [ask, setAsk] = useState<string | null>(null);
  if (!line) return <div className="bud-pays"><h3 className="eyebrow" style={{ margin: 0 }}>Receipts</h3><p className="note" style={{ margin: 0 }}>Save the cost first to add receipts.</p></div>;
  const open = (r: ReceiptMeta) => {
    const w = window.open('', '_blank'); // opened now, while the tap still counts, so the popup isn't blocked
    if (!w) return toast('Allow pop-ups to open receipts.');
    w.opener = null;
    run(async () => {
      try { const { url } = await api<{ url: string }>(`/event/budget/receipts/${r.id}`, { admin: true }); w.location.href = url; }
      catch (e) { w.close(); toast(errMsg(e)); }
    });
  };
  const add = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so the same file can be picked again
    if (!file) return;
    if (file.size > MAX) return toast('Files can be up to 10 MB.');
    run(async () => {
      try { await api(`/event/budget/lines/${line.id}/receipts`, { method: 'POST', raw: file, admin: true, headers: { 'x-file-name': encodeURIComponent(file.name) } }); await reload(); }
      catch (err) { toast(errMsg(err)); }
    });
  };
  const del = (r: ReceiptMeta) => run(async () => {
    try { await api(`/event/budget/receipts/${r.id}`, { method: 'DELETE', admin: true }); setAsk(null); await reload(); }
    catch (e) { toast(errMsg(e)); }
  });
  return (
    <div className="bud-pays">
      <h3 className="eyebrow" style={{ margin: 0 }}>Receipts</h3>
      {files.map(r => (
        <div key={r.id} className="bud-rcpt" role="group" aria-label={r.name}>
          <span className="bud-rname">{r.name}</span><span className="note">{Math.max(1, Math.round(r.size / 1024))} KB</span>
          {ask === r.id
            ? <span className="confirm-row"><span>Delete this file?</span>
                <button type="button" className="btn danger small" disabled={busy} onClick={() => del(r)}>Delete</button>
                <button type="button" className="btn ghost small" autoFocus onClick={() => setAsk(null)}>Keep</button></span>
            : <span className="btns">
                <button type="button" className="btn ghost small" disabled={busy} aria-label={`Open ${r.name}`} onClick={() => open(r)}>Open</button>
                <button type="button" className="btn ghost small" aria-label={`Delete ${r.name}`} onClick={() => setAsk(r.id)}>Delete</button></span>}
        </div>
      ))}
      <div><label className={'btn ghost small bud-file' + (busy ? ' off' : '')}>{busy ? 'Working…' : 'Add a photo or PDF'}
        <input type="file" accept="image/*,application/pdf" disabled={busy} onChange={add} /></label></div>
    </div>
  );
}
