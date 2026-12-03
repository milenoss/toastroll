import { it, expect } from 'vitest';
import worker from '../src/worker/index';
import type { Env } from '../src/worker/lib';

it('SPA shell (e.g. /s/<token>) is noindex and sends no referrer', async () => {
  const env = { ASSETS: { fetch: async () => new Response('<html></html>') } } as unknown as Env;
  const r = await worker.fetch(new Request('http://x/s/sometoken'), env);
  expect(r.headers.get('referrer-policy')).toBe('no-referrer');
  expect(r.headers.get('x-robots-tag')).toBe('noindex');
  expect(r.headers.get('x-frame-options')).toBe('DENY');
});
