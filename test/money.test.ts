import { describe, it, expect, afterAll } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import type { Env } from '../src/worker/lib';
import { CATEGORIES, CATEGORY_LABEL, convert, decimals, lineSums, roleCategory, suggestCur, toMinor, validCur } from '../src/app/money';

describe('money helpers', () => {
  it('currency basics', () => {
    expect(decimals('JPY')).toBe(0); expect(decimals('EUR')).toBe(2);
    expect(validCur('AED')).toBe(true); expect(validCur('XYZ1')).toBe(false); expect(validCur('eur')).toBe(false);
    expect(CATEGORIES.every(c => CATEGORY_LABEL[c])).toBe(true);
  });
  it('toMinor', () => {
    expect(toMinor('3,400.50', 'EUR')).toBe(340050); expect(toMinor('500000', 'JPY')).toBe(500000);
    expect(toMinor('3.400,00', 'EUR')).toBeNull(); expect(toMinor('5,50', 'EUR')).toBeNull(); expect(toMinor('1,2,3', 'EUR')).toBeNull();
    expect(toMinor('12,345,678.9', 'EUR')).toBe(1234567890); expect(toMinor('3400', 'EUR')).toBe(340000);
    expect(toMinor('1.005', 'USD')).toBeNull(); expect(toMinor('1.01', 'USD')).toBe(101); expect(toMinor('0.29', 'USD')).toBe(29); expect(toMinor('.5', 'EUR')).toBe(50); expect(toMinor('500.5', 'JPY')).toBeNull();
    expect(toMinor('-1', 'EUR')).toBeNull(); expect(toMinor('', 'EUR')).toBeNull(); expect(toMinor('abc', 'EUR')).toBeNull();
  });
  it('convert', () => {
    const r = { base: 'EUR' as const, day: '2026-11-02', rates: { GBP: 0.85, JPY: 160 } };
    expect(convert(120000, 'EUR', 'GBP', r)).toBe(102000); expect(convert(100, 'GBP', 'EUR', r)).toBe(118); expect(convert(10000, 'EUR', 'JPY', r)).toBe(16000);
    expect(convert(100, 'AED', 'GBP', r)).toBeNull(); expect(convert(100, 'EUR', 'GBP', null)).toBeNull();
  });
  it('roles, locale, sums', () => {
    expect(roleCategory('band')).toBe('music'); expect(roleCategory('fireworks')).toBe('other');
    expect(suggestCur('en-GB')).toBe('GBP'); expect(suggestCur('it-IT')).toBe('EUR'); expect(suggestCur('en')).toBe('USD');
    expect(lineSums({ planned_c: 300000, actual_c: null }, [{ amount_c: 100000, paid_at: 1 }, { amount_c: 120000, paid_at: null }])).toEqual({ planned: 300000, actual: 220000, paid: 100000, left: 120000 });
  });
});

describe('migration 0008', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>;
  afterAll(() => proxy?.dispose());
  it('backfills a budget line per existing supplier', async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    const db = proxy.env.DB;
    const run = async (f: string) => { for (const s of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(s).run(); };
    const files = readdirSync('migrations').filter(f => f.endsWith('.sql')).sort();
    for (const f of files.filter(f => f < '0008')) await run(f);
    await db.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at) VALUES ('e1', 'A & B', '2027-06-12', 'a@x', 'h', 'G1', 0, 1)").run();
    await db.prepare("INSERT INTO suppliers (id, event_id, name, role, lang, token, created_at) VALUES ('s1', 'e1', 'DJ Max', 'dj', 'en', 't1', 1)").run();
    await run('0008_budget.sql');
    expect(await db.prepare("SELECT event_id, title, category, cur FROM budget_lines WHERE supplier_id='s1'").first()).toEqual({ event_id: 'e1', title: 'DJ Max', category: 'music', cur: null });
  }, 60_000);
});
