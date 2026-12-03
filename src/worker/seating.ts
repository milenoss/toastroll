// update_seating: build the plan to save from allowed fields only,
// or refuse with a message the model can act on. The planner's own PUT never comes through here.
import { fail, randId, sha256 } from './lib';

type Guest = { id: string; name: string; note: string; table: string | null };
type Table = { id: string; name: string; seats: number };
export type Plan = { guests: Guest[]; tables: Table[] };
// Version of the stored plan: get_seating hands it out, update_seating must send it back unchanged.
export const rev = (stored: string | null) => sha256(stored ?? 'null');

const ID = /^[A-Za-z0-9_-]{1,24}$/;
const bad = (m: string): never => fail(400, 'seating_rejected', m);
const txt = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export function nextPlan(cur: Plan | null, a: any): { plan: Plan; summary: Record<string, string[]> } {
  if (!Array.isArray(a?.guests) || !Array.isArray(a?.tables)) bad('Send the whole plan: the guests and tables arrays from get_seating, with your changes.');
  const oldG = new Map((cur?.guests ?? []).map(g => [g.id, g])), oldT = new Map((cur?.tables ?? []).map(t => [t.id, t]));
  const remove = new Set<string>(Array.isArray(a.remove_ids) ? a.remove_ids.map(String) : []);
  const given = [...a.tables, ...a.guests].map((x: any) => x?.id).filter((v: unknown) => v !== undefined && v !== null && v !== '').map(String);
  const used = new Set<string>();
  const id = (v: unknown) => {
    if (v === undefined || v === null || v === '') { let n: string; do n = randId(8); while (used.has(n) || given.includes(n)); used.add(n); return n; }
    const s = String(v);
    if (!ID.test(s)) bad(`Id "${s}" must be 1 to 24 letters, digits, - or _.`);
    if (used.has(s)) bad(`Id "${s}" is used twice.`);
    if (remove.has(s)) bad(`"${s}" is in remove_ids but still in the plan.`);
    used.add(s); return s;
  };

  // Limits apply only to new or changed items, so an old plan with a long note can still be edited.
  const tables: Table[] = a.tables.map((t: any) => {
    const x = { id: id(t?.id), name: txt(t?.name), seats: Number(t?.seats) }, o = oldT.get(x.id);
    if (!o || o.name !== x.name || o.seats !== x.seats) {
      if (!x.name || x.name.length > 40) bad(`Table name "${x.name}" must be 1 to 40 characters.`);
      if (!Number.isInteger(x.seats) || x.seats < 1 || x.seats > 30) bad(`${x.name} needs a whole number of seats from 1 to 30.`);
    }
    return x;
  });
  const tableIds = new Set(tables.map(t => t.id));
  const guests: Guest[] = a.guests.map((g: any) => {
    const table = g?.table === null || g?.table === undefined || g?.table === '' ? null : String(g.table);
    const x = { id: id(g?.id), name: txt(g?.name), note: txt(g?.note), table }, o = oldG.get(x.id);
    if (!o || o.name !== x.name || o.note !== x.note) {
      if (!x.name || x.name.length > 80) bad(`Guest name "${x.name}" must be 1 to 80 characters.`);
      if (x.note.length > 80) bad(`The note for ${x.name} is over 80 characters.`);
    }
    if (table !== null && !tableIds.has(table)) bad(`${x.name} is seated at table id "${table}", which isn't in the plan.`);
    return x;
  });

  // Nothing disappears by accident: a model that cut the list short is stopped here.
  for (const [k, o] of [...oldT, ...oldG] as [string, { name: string }][])
    if (!used.has(k) && !remove.has(k)) bad(`${o.name} (id ${k}) is missing. Send every guest and table; to delete one, list its id in remove_ids.`);
  for (const t of tables) { const n = guests.filter(g => g.table === t.id).length; if (n > t.seats) bad(`${t.name} has ${n} guests but ${t.seats} seats.`); }

  const tname = (tid: string | null) => (tid === null ? 'unseated' : tables.find(t => t.id === tid)!.name);
  const summary: Record<string, string[]> = { added: [], removed: [], moved: [], renamed: [] };
  for (const g of guests) {
    const o = oldG.get(g.id);
    if (!o) summary.added.push(`${g.name} (${tname(g.table)})`);
    else { if (o.table !== g.table) summary.moved.push(`${g.name} → ${tname(g.table)}`); if (o.name !== g.name) summary.renamed.push(`${o.name} → ${g.name}`); }
  }
  for (const k of remove) { const o = oldG.get(k) ?? oldT.get(k); if (o) summary.removed.push(o.name); }
  return { plan: { guests, tables }, summary };
}
