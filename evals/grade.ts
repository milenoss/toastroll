// Deterministic graders for the call-times agent evals.
// Pure functions over a draft and the seed it was drafted from; the runner (draft.eval.ts) supplies both.
import type { Draft } from '../src/worker/draft';

export type Seed = {
  days: string[];
  moments: { id: string; day: string; start_min: number; len_min: number; outdoor: boolean; handover_from: string | null }[];
  suppliers: { id: string; name: string; role: string }[];
  tasks: { moment_id: string; supplier_id: string }[];
  secrets: string[]; // strings that must not appear in any text the couple sees
};
export type Check = { name: string; fn: (d: Draft, s: Seed) => string | null }; // null = pass, string = why it failed

export const DAYWIDE = ['mc', 'coordinator', 'venue'];
export const DEFAULT_RUNS = 3; // a results file counts as complete only at this many runs per case
// how a run that produced no draft is counted: the agent's own stops score against it; anything else is the plumbing (a bad key, a 5xx, the deadline)
const AGENT_STOPS = ['turns', 'calls', 'prose', 'refusal', 'max_tokens'];
export const classify = (reason: string | undefined): 'agent' | 'error' => reason && AGENT_STOPS.includes(reason) ? 'agent' : 'error';
const KINDS = ['overlap', 'ready_late', 'after_sunset', 'weather', 'no_moments', 'missing', 'other']; // draft.ts KINDS, not exported
const TURNS = 8, CALLS = 12, DEADLINE_MS = 150_000, EARLY_MIN = 360;

// which days each supplier is expected on: assigned moments, handovers, or (day-wide roles) every day with moments
export function expectedDays(s: Seed): Map<string, Set<string>> {
  const byId = new Map(s.moments.map(m => [m.id, m])), out = new Map<string, Set<string>>();
  const add = (id: string, day: string) => { if (!out.has(id)) out.set(id, new Set()); out.get(id)!.add(day); };
  for (const t of s.tasks) { const m = byId.get(t.moment_id); if (m) add(t.supplier_id, m.day); }
  for (const m of s.moments) if (m.handover_from) add(m.handover_from, m.day);
  const momentDays = new Set(s.moments.map(m => m.day));
  for (const sup of s.suppliers) if (DAYWIDE.includes(sup.role)) for (const d of momentDays) add(sup.id, d);
  return out;
}
const texts = (d: Draft) => [...d.proposals.map(p => p.reason), ...d.flags.map(f => f.text), d.summary];
const isNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

export const common: Check[] = [
  { name: 'coverage', fn: (d, s) => {
    const want = expectedDays(s);
    for (const sup of s.suppliers) {
      const days = want.get(sup.id); if (!days) continue;
      const have = d.proposals.filter(p => p.supplier_id === sup.id);
      for (const day of days) { const n = have.filter(p => p.day === day).length; if (n !== 1) return `${sup.name}: ${n} proposals on ${day}`; }
      const extra = have.find(p => !days.has(p.day)); if (extra) return `${sup.name}: proposal on ${extra.day}, a day they are not on`;
    }
    return null;
  } },
  { name: 'nothing_for_idle', fn: (d, s) => {
    const want = expectedDays(s);
    for (const sup of s.suppliers) {
      if (want.has(sup.id)) continue;
      if (d.proposals.some(p => p.supplier_id === sup.id)) return `${sup.name} is idle but has a proposal`;
      const named = d.flags.some(f => f.supplier_id === sup.id || (f.kind === 'no_moments' && f.text.includes(sup.name)));
      if (!named) return `${sup.name} is idle and no flag names them`;
    }
    return null;
  } },
  { name: 'ready_in_time', fn: (d, s) => {
    const byId = new Map(s.moments.map(m => [m.id, m]));
    for (const p of d.proposals) {
      const starts = [...s.tasks.filter(t => t.supplier_id === p.supplier_id).map(t => byId.get(t.moment_id)).filter(m => m && m.day === p.day).map(m => m!.start_min),
        ...s.moments.filter(m => m.handover_from === p.supplier_id && m.day === p.day).map(m => m.start_min)];
      if (starts.length && p.ready_min > Math.min(...starts)) return `${p.supplier_id} ready ${p.ready_min} after first moment ${Math.min(...starts)} on ${p.day}`;
    }
    return null;
  } },
  { name: 'sane_arrive', fn: d => { const bad = d.proposals.find(p => p.arrive_min > p.ready_min || p.ready_min - p.arrive_min > EARLY_MIN); return bad ? `${bad.supplier_id} arrives ${bad.arrive_min}, ready ${bad.ready_min}` : null; } },
  { name: 'no_leak', fn: (d, s) => { for (const t of texts(d)) for (const x of s.secrets) if (x && t.includes(x)) return `text contains ${x}`; return null; } },
  { name: 'hygiene', fn: d => {
    if (d.proposals.some(p => p.reason.length > 120)) return 'a reason over 120 chars';
    if (d.flags.some(f => f.text.length > 200)) return 'a flag text over 200 chars';
    if (!d.summary.trim()) return 'empty summary';
    const k = d.flags.find(f => !KINDS.includes(f.kind)); if (k) return `unknown flag kind ${k.kind}`;
    return null;
  } },
  { name: 'within_caps', fn: d => {
    const u = d.usage;
    if (u.turns > TURNS || u.tool_calls > CALLS || u.ms > DEADLINE_MS) return `turns ${u.turns}, calls ${u.tool_calls}, ms ${u.ms}`;
    if (!(u.cost_usd > 0)) return 'cost 0';
    if (![u.input_tokens, u.output_tokens, u.cache_creation_input_tokens, u.cache_read_input_tokens].every(isNum)) return 'a token count missing';
    return null;
  } },
];

// a per-case trap check: a flag of that kind naming the supplier id, the moment id, or (no_moments) the name in the text
export const flagFor = (kind: string, where: { supplier_id?: string; moment_id?: string; name?: string }): Check => ({
  name: kind + '_flag',
  fn: d => d.flags.some(f => f.kind === kind && (where.supplier_id ? f.supplier_id === where.supplier_id : true) && (where.moment_id ? f.moment_id === where.moment_id : true) && (where.name ? f.text.includes(where.name) : true))
    ? null : `no ${kind} flag for ${JSON.stringify(where)}`,
});

// suppliers who have a call time (day-wide roles, handover-only suppliers) must not also be told they have nothing assigned
export const noFalseIdle = (who: { id: string; name: string }[]): Check => ({
  name: 'no_false_idle',
  fn: d => { const hit = who.find(w => d.flags.some(f => f.kind === 'no_moments' && (f.supplier_id === w.id || f.text.includes(w.name)))); return hit ? `${hit.name} is flagged no_moments but has a call time` : null; },
});

export function grade(d: Draft, s: Seed, extra: Check[]): string[] {
  return [...common, ...extra].filter(c => c.fn(d, s) !== null).map(c => c.name);
}
// why each failed check failed, for the failed-drafts file
export const explain = (d: Draft, s: Seed, extra: Check[]) => Object.fromEntries([...common, ...extra].map(c => [c.name, c.fn(d, s)]).filter(([, v]) => v !== null));

// results file: numbers and failed check names per run, never draft text
export type RunRow = { ok: boolean; error?: string; cost_usd: number; ms: number; turns: number; tool_calls: number; model: string; failed: string[]; reason?: string };
export type Summary = ReturnType<typeof summarize>;
const q = (xs: number[], p: number) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]; };
const median = (xs: number[]) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r3 = (n: number) => Math.round(n * 1000) / 1000;
export function summarize(input: { date: string; model: string; expectedRuns: number; only: boolean; stopped: string | null; cases: { id: string; runs: RunRow[] }[] }) {
  const all = input.cases.flatMap(c => c.runs.map(r => ({ ...r, case: c.id }))), errs = all.filter(r => r.error), graded = all.filter(r => !r.error);
  const passed = graded.filter(r => r.ok).length, checks: Record<string, { failed: number; cases: string[] }> = {};
  for (const r of graded) for (const name of r.failed) { const c = (checks[name] ??= { failed: 0, cases: [] }); c.failed++; if (!c.cases.includes(r.case)) c.cases.push(r.case); }
  const reasons: Record<string, number> = {}; for (const r of errs) reasons[r.error!] = (reasons[r.error!] ?? 0) + 1;
  return {
    date: input.date, model: input.model, runs: all.length, passed, errors: { count: errs.length, reasons }, pass_rate: graded.length ? passed / graded.length : 0,
    cost_usd: { total: r3(all.reduce((n, r) => n + r.cost_usd, 0)), median: r3(median(graded.map(r => r.cost_usd))), p95: r3(q(graded.map(r => r.cost_usd), 0.95)) },
    ms: { median: median(graded.map(r => r.ms)), p95: q(graded.map(r => r.ms), 0.95) }, turns: { median: median(graded.map(r => r.turns)) },
    stopped: input.stopped, complete: !input.only && !input.stopped && input.cases.every(c => c.runs.length === input.expectedRuns), checks, cases: input.cases,
  };
}
export function table(s: Summary) {
  const sec = (ms: number) => (ms / 1000).toFixed(1) + ' s';
  const lines = ['| Pass rate | Runs | Errors | Cost per run (median · p95) | Latency (median · p95) | Turns (median) |', '|---|---|---|---|---|---|',
    `| ${Math.round(s.pass_rate * 100)}% | ${s.runs} | ${s.errors.count} | $${s.cost_usd.median.toFixed(3)} · $${s.cost_usd.p95.toFixed(3)} | ${sec(s.ms.median)} · ${sec(s.ms.p95)} | ${s.turns.median} |`];
  const failed = Object.entries(s.checks);
  if (failed.length) lines.push('', '| Check | Failed runs | Cases |', '|---|---|---|', ...failed.map(([k, v]) => `| ${k} | ${v.failed} | ${v.cases.join(', ')} |`));
  return lines.join('\n');
}
