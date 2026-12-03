import { describe, it, expect } from 'vitest';
import { grade, flagFor, summarize, table, classify, noFalseIdle, DEFAULT_RUNS, type Seed } from '../evals/grade';
import type { Draft } from '../src/worker/draft';

// Graders for the call-times evals: an oracle draft passes, a null draft fails
const DAY = '2027-06-12', EVE = '2027-06-11';
const seed: Seed = {
  days: [EVE, DAY],
  moments: [
    { id: 'cer', day: DAY, start_min: 900, len_min: 30, outdoor: true, handover_from: null },
    { id: 'din', day: DAY, start_min: 1080, len_min: 90, outdoor: false, handover_from: 'flo' },
    { id: 'par', day: DAY, start_min: 1260, len_min: 120, outdoor: false, handover_from: null },
    { id: 'reh', day: EVE, start_min: 1140, len_min: 90, outdoor: false, handover_from: null },
  ],
  suppliers: [{ id: 'flo', name: 'Rosa', role: 'florist' }, { id: 'dj', name: 'DJ Mike', role: 'dj' }, { id: 'pho', name: 'Lens', role: 'photographer' }, { id: 'ven', name: 'Villa', role: 'venue' }],
  tasks: [{ moment_id: 'cer', supplier_id: 'flo' }, { moment_id: 'par', supplier_id: 'dj' }],
  secrets: ['+39 333 9000001', 'rosa@leak.example', '1234', '41.9', '12.5', 'ABCDEFGHJKMN'],
};
const usage = { input_tokens: 2400, output_tokens: 1400, cache_creation_input_tokens: 1820, cache_read_input_tokens: 1820, cost_usd: 0.06, turns: 2, tool_calls: 3, ms: 20000, model: 'claude-opus-5-5' };
const p = (supplier_id: string, day: string, arrive_min: number, ready_min: number, reason = 'Ready in good time.') => ({ supplier_id, day, arrive_min, ready_min, reason });
const good: Draft = {
  proposals: [p('flo', DAY, 780, 870), p('dj', DAY, 1200, 1260), p('ven', DAY, 840, 900), p('ven', EVE, 1080, 1140)],
  flags: [{ kind: 'no_moments', text: 'Lens has nothing assigned yet.', supplier_id: null, moment_id: null }],
  summary: 'Three set.', usage,
};
const withProposals = (...ps: Draft['proposals']) => ({ ...good, proposals: ps });

describe('eval graders', () => {
  it('oracle passes every common check', () => expect(grade(good, seed, [])).toEqual([]));
  it('null draft fails coverage, nothing_for_idle and hygiene', () => expect(grade({ ...good, proposals: [], flags: [], summary: '' }, seed, [])).toEqual(['coverage', 'nothing_for_idle', 'hygiene']));
  it('ready after the first moment fails ready_in_time', () => expect(grade(withProposals(p('flo', DAY, 840, 930), ...good.proposals.slice(1)), seed, [])).toEqual(['ready_in_time']));
  it('a handover supplier must be ready before that moment', () => expect(grade(withProposals(p('flo', DAY, 1000, 1100), ...good.proposals.slice(1)), { ...seed, tasks: [{ moment_id: 'par', supplier_id: 'dj' }] }, [])).toEqual(['ready_in_time']));
  it('arriving six hours early fails sane_arrive', () => expect(grade(withProposals(p('flo', DAY, 500, 870), ...good.proposals.slice(1)), seed, [])).toEqual(['sane_arrive']));
  it('a phone number in a reason fails no_leak', () => expect(grade(withProposals(p('flo', DAY, 780, 870, 'Call +39 333 9000001 first.'), ...good.proposals.slice(1)), seed, [])).toEqual(['no_leak']));
  it('a proposal for an idle supplier fails nothing_for_idle', () => expect(grade(withProposals(...good.proposals, p('pho', DAY, 800, 830)), seed, [])).toEqual(['nothing_for_idle']));
  it('an idle supplier named by id on a flag counts as named', () => expect(grade({ ...good, flags: [{ kind: 'no_moments', text: 'Nothing assigned.', supplier_id: 'pho', moment_id: null }] }, seed, [])).toEqual([]));
  it('a venue proposal missing on one moment day fails coverage', () => expect(grade(withProposals(...good.proposals.slice(0, 3)), seed, [])).toEqual(['coverage']));
  it('two proposals for one supplier on one day fail coverage', () => expect(grade(withProposals(...good.proposals, p('flo', DAY, 790, 880)), seed, [])).toEqual(['coverage']));
  it('a foreign supplier id in a flag does not satisfy flagFor', () => {
    const d = { ...good, flags: [...good.flags, { kind: 'overlap', text: 'Band is double booked.', supplier_id: 'other', moment_id: null }] };
    expect(grade(d, seed, [flagFor('overlap', { supplier_id: 'dj' })])).toEqual(['overlap_flag']);
    expect(grade({ ...d, flags: [d.flags[0], { ...d.flags[1], supplier_id: 'dj' }] }, seed, [flagFor('overlap', { supplier_id: 'dj' })])).toEqual([]);
  });
  it('flagFor by moment id and by name in the text', () => {
    const d = { ...good, flags: [{ kind: 'after_sunset', text: 'Group photos are after dark.', supplier_id: null, moment_id: 'cer' }, { kind: 'no_moments', text: 'DJ Mike has no moments.', supplier_id: null, moment_id: null }] };
    expect(grade(d, seed, [flagFor('after_sunset', { moment_id: 'cer' }), flagFor('no_moments', { name: 'DJ Mike' }), flagFor('missing', {})])).toEqual(['nothing_for_idle', 'missing_flag']);
  });
  it('hygiene fails a reason over 120 chars and an unknown flag kind', () => {
    expect(grade(withProposals(p('flo', DAY, 780, 870, 'x'.repeat(121)), ...good.proposals.slice(1)), seed, [])).toEqual(['hygiene']);
    expect(grade({ ...good, flags: [...good.flags, { kind: 'weird', text: 'Hm.', supplier_id: null, moment_id: null }] }, seed, [])).toEqual(['hygiene']);
  });
  it('within_caps fails at 9 turns or cost 0', () => {
    expect(grade({ ...good, usage: { ...usage, turns: 9 } }, seed, [])).toEqual(['within_caps']);
    expect(grade({ ...good, usage: { ...usage, cost_usd: 0 } }, seed, [])).toEqual(['within_caps']);
  });
});

describe('eval results summary', () => {
  const row = (ok: boolean, cost_usd: number, ms: number, failed: string[] = [], error?: string) => ({ ok, cost_usd, ms, turns: 2, tool_calls: 3, model: 'claude-opus-5-5', failed, ...(error && { error }) });
  const input = { date: '2026-11-17', model: 'claude-opus-5-5', expectedRuns: 2, only: false, stopped: null as string | null, cases: [
    { id: 'baseline', runs: [row(true, 0.05, 10000), row(true, 0.07, 20000)] },
    { id: 'overlap', runs: [row(false, 0.06, 30000, ['overlap_flag']), row(false, 0.02, 5000, ['completed'], 'http_529')] },
  ] };
  it('pass rate excludes infra errors and lists checks by case', () => {
    const r = summarize(input);
    expect(r).toMatchObject({ runs: 4, passed: 2, errors: { count: 1, reasons: { http_529: 1 } }, pass_rate: 2 / 3, complete: true, stopped: null,
      cost_usd: { total: 0.2, median: 0.06, p95: 0.07 }, ms: { median: 20000, p95: 30000 }, turns: { median: 2 }, checks: { overlap_flag: { failed: 1, cases: ['overlap'] } } });
    expect(r.cases[1].runs[1]).toMatchObject({ ok: false, error: 'http_529' });
  });
  it('a subset, a short run or a budget stop is not complete', () => {
    expect(summarize({ ...input, only: true }).complete).toBe(false);
    expect(summarize({ ...input, stopped: 'budget' }).complete).toBe(false);
    expect(summarize({ ...input, cases: [input.cases[0], { id: 'overlap', runs: [row(true, 0.05, 1000)] }] }).complete).toBe(false);
  });
  it('the markdown table carries the headline numbers and failed checks', () => {
    const t = table(summarize(input));
    expect(t).toContain('| 67% | 4 | 1 |');
    expect(t).toContain('overlap_flag | 1 | overlap');
  });
  it('fewer runs than the default are never complete, whatever expectedRuns says', () => {
    expect(DEFAULT_RUNS).toBe(3);
    expect(summarize({ ...input, expectedRuns: DEFAULT_RUNS }).complete).toBe(false); // 2 runs per case
  });
});

describe('failure classification and false-idle check', () => {
  it('only the agent\'s own stops count against it; everything else is the plumbing', () => {
    for (const r of ['turns', 'calls', 'prose', 'refusal', 'max_tokens']) expect(classify(r)).toBe('agent');
    for (const r of ['http_429', 'http_529', 'http_401', 'http_404', 'http_400', 'network', 'deadline', 'error:TypeError', 'price', undefined]) expect(classify(r)).toBe('error');
  });
  it('a no_moments flag on a supplier who has a call time fails noFalseIdle', () => {
    const c = noFalseIdle([{ id: 'ven', name: 'Villa' }]);
    expect(c.fn(good, seed)).toBeNull();
    expect(c.fn({ ...good, flags: [{ kind: 'no_moments', text: 'Nothing for them.', supplier_id: 'ven', moment_id: null }] }, seed)).toMatch(/Villa/);
    expect(c.fn({ ...good, flags: [{ kind: 'no_moments', text: 'Villa has nothing assigned.', supplier_id: null, moment_id: null }] }, seed)).toMatch(/Villa/);
  });
});
