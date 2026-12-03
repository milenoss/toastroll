import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import type { Env } from '../src/worker/lib';
import { RECOVER_SQL } from '../src/worker/api';

// The lookups that used to read whole tables use an index (migrations/0029): sign-in recovery by email and the per-event delete queue.
describe('lookup indexes', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = proxy.env as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
  }, 60_000);
  afterAll(() => proxy?.dispose());
  const plan = async (sql: string, ...a: unknown[]) => (await env.DB.prepare('EXPLAIN QUERY PLAN ' + sql).bind(...a).all<{ detail: string }>()).results.map(r => r.detail).join(' | ');

  it('recover by email searches the email indexes, not the whole events table', async () => {
    const p = await plan(RECOVER_SQL, 'a@x', 0);
    expect(p).toContain('events_email_nc');
    expect(p).toContain('events_prev_email_nc');
    expect(p).not.toMatch(/SCAN events(?! USING)/);
  });

  it("an event's queued deletes are a key range on the primary key", async () => {
    expect(await plan('SELECT r2_key FROM pending_deletes WHERE r2_key >= ? AND r2_key < ?', 'events/e1/', 'events/e10')).toMatch(/SEARCH pending_deletes/);
  });
});
