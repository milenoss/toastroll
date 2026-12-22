import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { genCode, norm, ALPHA, stateOf, expiryFor, validDate, fileType, photoId, hmacHex, now, DAY, sendEmail, ipKey, readText, HttpError, type Event, type Env } from '../src/worker/lib';
import { createCheckout, unlock, verifyStripe, webhook } from '../src/worker/stripe';
import { uploadedAt } from '../src/worker/cron';

// runCron fetches exchange rates (and R2/email in principle): keep it off the network
const noRates = () => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(null, { status: 503 }));
describe('request limits', () => {
  const at = (ip: string) => ipKey(new Request('http://x', { headers: { 'cf-connecting-ip': ip } }));
  it('keys IPv6 by its /64, however the address is written', () => {
    expect(at('2001:db8::1:2:3:4')).toBe(at('2001:db8::9:2:3:4')); // same /64, "::" inside the first four groups
    expect(at('2001:db8:0:0:1:2:3:4')).toBe('2001:db8:0:0::/64');
    expect(at('2001:db8:0:5::1')).not.toBe(at('2001:db8:0:6::1'));
    expect(at('2001:0db8::1')).toBe(at('2001:db8::2'));
    expect(at('203.0.113.9')).toBe('203.0.113.9');
  });
  it('refuses a body past the limit, even one sent without a length', async () => {
    const big = new ReadableStream({ start(c) { for (let i = 0; i < 5; i++) c.enqueue(new Uint8Array(100)); c.close(); } });
    await expect(readText(new Request('http://x', { method: 'POST', body: big, duplex: 'half' } as any), 300)).rejects.toBeInstanceOf(HttpError);
    expect(await readText(new Request('http://x', { method: 'POST', body: 'héllo' }), 300)).toBe('héllo');
  });
});
describe('codes and tokens', () => {
  it('generates codes from the alphabet and normalises input', () => {
    const c = genCode(12);
    expect(c).toHaveLength(12);
    expect([...c].every(ch => ALPHA.includes(ch))).toBe(true);
    expect(norm('ab2c-d3ef 4ghj')).toBe('AB2CD3EF4GHJ');
  });
  it('object keys reveal their upload time, so cron never trusts a DELETE on a locked file', () => {
    const id = photoId(), t = now();
    expect(Math.abs(uploadedAt(`events/ev1/${id}.jpg`)! - t)).toBeLessThan(2);
    expect(Math.abs(uploadedAt(`events/ev1/${id}.thumb.jpg`)! - t)).toBeLessThan(2);
    expect(uploadedAt('events/ev1/garbage.jpg')).toBeNull();
  });
  it('photo ids sort by time', async () => {
    const a = photoId(); await new Promise(r => setTimeout(r, 3)); const b = photoId();
    expect(a < b).toBe(true);
  });
  it('stripe signatures: valid, wrong secret, stale', async () => {
    const body = '{"a":1}', t = now();
    const sig = await hmacHex('whsec', `${t}.${body}`);
    expect(await verifyStripe('whsec', body, `t=${t},v1=${sig}`)).toBe(true);
    expect(await verifyStripe('nope', body, `t=${t},v1=${sig}`)).toBe(false);
    expect(await verifyStripe('whsec', body, `t=${t - 1000},v1=${await hmacHex('whsec', `${t - 1000}.${body}`)}`)).toBe(false);
  });
});

describe('rules', () => {
  const base = { paid_at: null, expires_at: null, frozen_at: null, blocked_at: null, delete_requested_at: null, deleting_at: null, deleted_at: null } as unknown as Event;
  it('event state precedence', () => {
    expect(stateOf(base)).toBe('unpaid');
    expect(stateOf({ ...base, paid_at: 1, expires_at: now() + 10 })).toBe('open');
    expect(stateOf({ ...base, paid_at: 1, expires_at: now() - 10 })).toBe('expired');
    expect(stateOf({ ...base, paid_at: 1, expires_at: now() + 10, frozen_at: 1 })).toBe('frozen');
    expect(stateOf({ ...base, delete_requested_at: 1, frozen_at: 1 })).toBe('delete_requested');
    expect(stateOf({ ...base, blocked_at: 1 })).toBe('deleted');
  });
  it('expiry is the later of payment and wedding date, plus 365 days', () => {
    expect(expiryFor(1_000, '2030-01-01')).toBe(Date.parse('2030-01-01T00:00:00Z') / 1000 + 365 * DAY);
    expect(expiryFor(2e9, '2020-01-01')).toBe(2e9 + 365 * DAY);
  });
  it('dates beyond two years are refused', () => {
    expect(validDate(new Date(Date.now() + 100 * 864e5).toISOString().slice(0, 10))).toBe(true);
    expect(validDate('2099-01-01')).toBe(false);
    expect(validDate('2027-13-45')).toBe(false);
  });
  it('file types: mime first, extension fallback, others refused', () => {
    expect(fileType('a.HEIC', '')?.mime).toBe('image/heic');
    expect(fileType('x', 'video/quicktime')?.ext).toBe('mov');
    expect(fileType('a.svg', 'image/svg+xml')).toBeNull();
    expect(fileType('a.html', 'text/html')).toBeNull();
  });
});

describe('payments against local D1', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const ev = (id: string, extra = '') => env.DB.prepare(`SELECT * FROM events WHERE id=?`).bind(id).first<Event>() as Promise<Event>;
  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    // R2 fakes so the album filter test runs without .dev.vars (CI has none)
    env = { ...proxy.env, STRIPE_WEBHOOK_SECRET: 'whsec', OPERATOR_EMAIL: 'ops@x', SUPPORT_EMAIL: 'h@x', APP_URL: 'http://x', RESEND_API_KEY: '', R2_ACCOUNT_ID: 'acc', R2_BUCKET: 'b', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's' } as Env;
    vi.spyOn(console, 'log').mockImplementation(() => {});
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    for (const id of ['e1', 'e2']) await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at) VALUES (?, 'A & B', '2027-06-12', 'a@x', ?, ?, 0)").bind(id, 'h' + id, 'G' + id).run();
  }, 60_000);
  afterAll(() => proxy?.dispose());

  const paid = (id: string, pi: string) => ({ id: 'cs_' + pi, client_reference_id: id, payment_status: 'paid', payment_intent: pi });
  const hook = async (type: string, object: object) => {
    const body = JSON.stringify({ type, data: { object } }), t = now();
    return webhook(new Request('http://x', { method: 'POST', body, headers: { 'stripe-signature': `t=${t},v1=${await hmacHex('whsec', `${t}.${body}`)}` } }), env);
  };

  it('a session for another event never unlocks this one', async () => {
    expect(await unlock(env, await ev('e1'), paid('e2', 'pi_x'))).toBe(false);
    expect((await ev('e1')).paid_at).toBeNull();
  });
  it('unlock is idempotent, and the owner hears about it once', async () => {
    const alerts = () => vi.mocked(console.log).mock.calls.filter(c => String(c[0]).includes('[ops] New album')).length, before = alerts();
    expect(await unlock(env, await ev('e1'), paid('e1', 'pi_1'))).toBe(true);
    expect(await unlock(env, await ev('e1'), paid('e1', 'pi_1'))).toBe(false);
    expect(stateOf(await ev('e1'))).toBe('open');
    expect(alerts() - before).toBe(1);
  });
  it('full refund before any photo relocks, and the refunded session cannot unlock again', async () => {
    await hook('charge.refunded', { amount: 3900, amount_refunded: 3900, payment_intent: 'pi_1' });
    expect(stateOf(await ev('e1'))).toBe('unpaid');
    expect(await unlock(env, await ev('e1'), paid('e1', 'pi_1'))).toBe(false); // reload of the success URL
    expect(await unlock(env, await ev('e1'), paid('e1', 'pi_2'))).toBe(true);  // a fresh payment works
  });
  it('two refunded payments: neither session can unlock again (every refund is remembered)', async () => {
    for (const id of ['e3']) await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at) VALUES (?, 'A & B', '2027-06-12', 'a@x', 'he3', 'Ge3', 0)").bind(id).run();
    for (const pi of ['pi_r1', 'pi_r2']) {
      expect(await unlock(env, await ev('e3'), paid('e3', pi))).toBe(true);
      await hook('charge.refunded', { amount: 3900, amount_refunded: 3900, payment_intent: pi });
    }
    expect((await ev('e3')).refunded_pi).toBe('pi_r1 pi_r2');
    expect(await unlock(env, await ev('e3'), paid('e3', 'pi_r1'))).toBe(false);
    expect(await unlock(env, await ev('e3'), paid('e3', 'pi_r2'))).toBe(false);
    expect(stateOf(await ev('e3'))).toBe('unpaid');
  });
  it('a lost dispute ends the album as expired, so the usual deletion follows', async () => {
    await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at) VALUES ('e4', 'A & B', '2027-06-12', 'a@x', 'he4', 'Ge4', 0)").run();
    await unlock(env, await ev('e4'), paid('e4', 'pi_d4'));
    await hook('charge.dispute.created', { payment_intent: 'pi_d4' });
    expect(stateOf(await ev('e4'))).toBe('frozen');
    await hook('charge.dispute.closed', { payment_intent: 'pi_d4', status: 'lost' });
    expect(stateOf(await ev('e4'))).toBe('expired');
  });
  it('refund after the first photo keeps access', async () => {
    await env.DB.prepare('UPDATE events SET first_photo_at=1 WHERE id=?').bind('e1').run();
    await hook('charge.refunded', { amount: 3900, amount_refunded: 3900, payment_intent: 'pi_2' });
    expect(stateOf(await ev('e1'))).toBe('open');
  });
  it('a dispute freezes uploads; a forged webhook is refused', async () => {
    await hook('charge.dispute.created', { payment_intent: 'pi_2' });
    expect(stateOf(await ev('e1'))).toBe('frozen');
    await hook('charge.dispute.closed', { payment_intent: 'pi_2', status: 'won' }); // won: the album opens again
    expect(stateOf(await ev('e1'))).toBe('open');
    await hook('charge.dispute.created', { payment_intent: 'pi_2' });
    const r = await webhook(new Request('http://x', { method: 'POST', body: '{}', headers: { 'stripe-signature': `t=${now()},v1=deadbeef` } }), env);
    expect(r.status).toBe(400);
  });

  it('a flood of forged webhooks emails the owner at most 3 times an hour', async () => {
    const alerts = () => vi.mocked(console.log).mock.calls.filter(c => String(c[0]).includes('Webhook signature failed')).length, n = alerts();
    for (let i = 0; i < 10; i++) expect((await webhook(new Request('http://x', { method: 'POST', body: '{}', headers: { 'stripe-signature': `t=${now()},v1=bad` } }), env)).status).toBe(400);
    expect(alerts() - n).toBeLessThanOrEqual(3);
  });

  it('a live site without the email key never logs a mail body, and says it was not sent', async () => {
    const before = vi.mocked(console.log).mock.calls.length;
    expect(await sendEmail({ ...env, APP_URL: 'https://toastroll.com' }, 'a@x', 'Your admin code', 'ABCD-EFGH-JKMN')).toBe(false);
    expect(vi.mocked(console.log).mock.calls.slice(before).map(c => String(c[0])).join()).not.toContain('ABCD-EFGH-JKMN');
  });

  describe('plans', () => {
    const add = (id: string, plan: string | null, paidAt: number | null) => env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, plan, paid_at, expires_at, stripe_payment_intent) VALUES (?, 'P & Q', '2027-06-12', 'p@x', ?, ?, 0, ?, ?, ?, ?)")
      .bind(id, 'h' + id, 'G' + id, plan, paidAt, paidAt && now() + DAY * 100, paidAt && 'pi_' + id).run();
    const up = (id: string, pi: string) => ({ ...paid(id, pi), metadata: { plan: 'upgrade' } });
    const mails = (subject: string) => vi.mocked(console.log).mock.calls.filter(c => String(c[0]).includes(subject)).length;
    const form = async (e: Event, plan: 'photos' | 'full') => {
      let f: URLSearchParams | undefined, key = '';
      vi.stubGlobal('fetch', async (_u: string, init: any) => { f = init.body; key = init.headers['idempotency-key']; return new Response('{"url":"https://co"}'); });
      try { await createCheckout({ ...env, STRIPE_PRICE: 'p_photos', STRIPE_PRICE_FULL: 'p_full', STRIPE_PRICE_UPGRADE: 'p_up' } as Env, e, plan); } finally { vi.unstubAllGlobals(); }
      return { f: f!, key };
    };
    it('checkout picks the right price per plan state', async () => {
      await add('c1', null, null); await add('c2', 'photos', now());
      const a = await form(await ev('c1'), 'photos'), b = await form(await ev('c1'), 'full'), u = await form(await ev('c2'), 'full');
      expect(a.f.get('line_items[0][price]')).toBe('p_photos'); expect(a.f.get('metadata[plan]')).toBe('photos');
      expect(b.f.get('line_items[0][price]')).toBe('p_full'); expect(b.f.get('payment_intent_data[metadata][plan]')).toBe('full');
      expect(u.f.get('line_items[0][price]')).toBe('p_up'); expect(u.f.get('metadata[plan]')).toBe('upgrade'); expect(u.f.get('payment_intent_data[metadata][plan]')).toBe('upgrade');
      expect(a.key).not.toBe(b.key);
      await expect(form(await ev('c2'), 'photos')).rejects.toMatchObject({ status: 409 });   // paid photos buying photos
      await add('c3', 'full', now());
      await expect(form(await ev('c3'), 'full')).rejects.toMatchObject({ status: 409 });
    });
    it('a full-plan session unlocks plan full', async () => {
      await add('f1', null, null);
      expect(await unlock(env, await ev('f1'), { ...paid('f1', 'pi_f1'), metadata: { plan: 'full' } })).toBe(true);
      expect((await ev('f1')).plan).toBe('full');
    });
    it('upgrade session sets plan full without touching expiry, once', async () => {
      await add('u1', 'photos', now());
      const before = await ev('u1'), mailsBefore = mails('[ops] Upgrade'), sent = mails('wedding plan is unlocked');
      expect(await unlock(env, before, up('u1', 'pi_up1'))).toBe(true);
      const after = await ev('u1');
      expect(after).toMatchObject({ plan: 'full', upgrade_pi: 'pi_up1', paid_at: before.paid_at, expires_at: before.expires_at, stripe_payment_intent: before.stripe_payment_intent });
      expect(await unlock(env, await ev('u1'), up('u1', 'pi_up1'))).toBe(false);  // second webhook: nothing
      expect(mails('[ops] Upgrade') - mailsBefore).toBe(1);
      expect(mails('wedding plan is unlocked') - sent).toBe(1);
    });
    it('an upgrade never applies to an unpaid or full event', async () => {
      await add('u2', null, null); await add('u3', 'full', now());
      expect(await unlock(env, await ev('u2'), up('u2', 'pi_up2'))).toBe(false);
      expect(await unlock(env, await ev('u3'), up('u3', 'pi_up3'))).toBe(false);
      expect((await ev('u2')).paid_at).toBeNull(); expect((await ev('u3')).upgrade_pi).toBeNull();
    });
    it('refunding the upgrade drops back to photos', async () => {
      await add('r1', 'photos', now()); await unlock(env, await ev('r1'), up('r1', 'pi_upr1'));
      await hook('charge.refunded', { amount: 3000, amount_refunded: 1000, payment_intent: 'pi_upr1' });
      expect((await ev('r1')).plan).toBe('full');   // partial refund changes nothing
      await hook('charge.refunded', { amount: 3000, amount_refunded: 3000, payment_intent: 'pi_upr1' });
      expect(await ev('r1')).toMatchObject({ plan: 'photos', upgrade_pi: null, stripe_payment_intent: 'pi_r1' });
    });
    it('refunding the album clears the plan', async () => {
      await add('r2', 'photos', now());
      await hook('charge.refunded', { amount: 3900, amount_refunded: 3900, payment_intent: 'pi_r2' });
      expect(await ev('r2')).toMatchObject({ plan: null, paid_at: null });
    });
    it('a dispute on the upgrade freezes the event and alerts', async () => {
      await add('d1', 'photos', now()); await unlock(env, await ev('d1'), up('d1', 'pi_upd1'));
      const n = mails('[ops] Dispute');
      await hook('charge.dispute.created', { payment_intent: 'pi_upd1' });
      expect(stateOf(await ev('d1'))).toBe('frozen');
      expect(mails('[ops] Dispute') - n).toBe(1);
    });
    it('checkout/confirm applies an upgrade on an already-paid event', async () => {
      const { handleApi } = await import('../src/worker/api');
      const e = { ...env, PEPPER: 'pep' } as Env, code = 'ABCDEFGHJKMN';
      await add('k1', 'photos', now());
      await env.DB.prepare('UPDATE events SET admin_code_hash=? WHERE id=?').bind(await hmacHex('pep', code), 'k1').run();
      vi.stubGlobal('fetch', async () => new Response(JSON.stringify(up('k1', 'pi_upk1'))));
      try {
        const r = await handleApi(new Request('http://x/api/checkout/confirm', { method: 'POST', body: '{"session_id":"cs_x"}', headers: { authorization: `Bearer ${code}` } }), e);
        expect((await r.json() as any).plan).toBe('full');
      } finally { vi.unstubAllGlobals(); }
      expect((await ev('k1')).upgrade_pi).toBe('pi_upk1');
    });
    it('a refunded upgrade cannot be replayed for free', async () => {
      await add('x1', 'photos', now()); await unlock(env, await ev('x1'), up('x1', 'pi_upx1'));
      await hook('charge.refunded', { amount: 3000, amount_refunded: 3000, payment_intent: 'pi_upx1' });
      const sent = mails('wedding plan is unlocked');
      expect(await unlock(env, await ev('x1'), up('x1', 'pi_upx1'))).toBe(false);
      expect(await ev('x1')).toMatchObject({ plan: 'photos', upgrade_pi: null, refunded_upgrade_pi: 'pi_upx1' });
      expect(mails('wedding plan is unlocked') - sent).toBe(0);
      expect(await unlock(env, await ev('x1'), up('x1', 'pi_upx1b'))).toBe(true); // a fresh payment still works
    });
    it('pro free first wedding: hand-unlock SQL, decline, payment after unlock alerts', async () => {
      const { unlockSql } = await import('../src/worker/api');
      await add('fp1', null, null);
      const r = await env.DB.prepare(unlockSql('fp1')).run(), t = now();
      expect(r.meta.changes).toBe(1);
      const e1 = await ev('fp1');
      expect(stateOf(e1)).toBe('open'); expect(e1.plan).toBe('full');
      expect(Math.abs(e1.expires_at! - expiryFor(t, e1.date))).toBeLessThanOrEqual(5);
      expect((await env.DB.prepare(unlockSql('fp1')).run()).meta.changes).toBe(0); // second run is a no-op
      const n = mails('[ops] Double payment');
      expect(await unlock(env, e1, paid('fp1', 'pi_fp1late'))).toBe(false);       // paid after the hand unlock
      expect(mails('[ops] Double payment') - n).toBe(1);
      expect(await ev('fp1')).toMatchObject({ stripe_payment_intent: null, plan: 'full' });
      await env.DB.prepare("UPDATE events SET who='couple' WHERE id='fp1'").run();
      expect((await ev('fp1')).who).toBe('couple');
    });
    it('an upgrade that unlocks nothing alerts the owner once; a replay stays quiet', async () => {
      await add('n1', null, null); await add('n2', 'photos', now());
      const n = mails('[ops] Upgrade not applied');
      expect(await unlock(env, await ev('n1'), up('n1', 'pi_upn1'))).toBe(false);
      expect(mails('[ops] Upgrade not applied') - n).toBe(1);
      await unlock(env, await ev('n2'), up('n2', 'pi_upn2'));
      await unlock(env, await ev('n2'), up('n2', 'pi_upn2'));
      expect(mails('[ops] Upgrade not applied') - n).toBe(1);
    });
    it('a stale event read never fires a false "Upgrade not applied"', async () => {
      const n = mails('[ops] Upgrade not applied');
      await add('s1', 'photos', now()); const stale = await ev('s1');
      await unlock(env, await ev('s1'), up('s1', 'pi_ups1'));        // webhook applies between confirm's read and its unlock
      expect(await unlock(env, stale, up('s1', 'pi_ups1'))).toBe(false);
      await add('s2', 'photos', now()); await unlock(env, await ev('s2'), up('s2', 'pi_ups2'));
      const stale2 = await ev('s2');
      await hook('charge.refunded', { amount: 3000, amount_refunded: 3000, payment_intent: 'pi_ups2' });
      expect(await unlock(env, stale2, up('s2', 'pi_ups2'))).toBe(false); // refunded replay with a stale read
      expect(mails('[ops] Upgrade not applied') - n).toBe(0);
      await add('s3', null, null);                                      // genuinely unapplied: plan NULL
      expect(await unlock(env, await ev('s3'), up('s3', 'pi_ups3'))).toBe(false);
      expect(mails('[ops] Upgrade not applied') - n).toBe(1);
    });
    it('POST /api/events stores venue, tz, who and cleans bad values; checkout defaults to photos', async () => {
      const { handleApi } = await import('../src/worker/api');
      const e = { ...env, PEPPER: 'pep', TURNSTILE_SECRET: 's' } as Env;
      const create = async (extra: object) => {
        vi.stubGlobal('fetch', async () => new Response('{"success":true}'));
        try {
          const r = await handleApi(new Request('http://x/api/events', { method: 'POST', headers: { 'cf-connecting-ip': '8.8.' + Math.random() },
            body: JSON.stringify({ names: 'V & W', date: new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10), email: 'v@x.com', turnstile: 't', ...extra }) }), e);
          expect(r.status).toBe(201);
          const { guest_code } = await r.json() as any;
          return env.DB.prepare('SELECT venue, tz, who FROM events WHERE guest_code=?').bind(guest_code).first<any>();
        } finally { vi.unstubAllGlobals(); }
      };
      const pros = () => mails('[ops] New planner signup') + mails('[ops] New venue signup'), n0 = pros();
      expect(await create({ venue: 'The Barn', tz: 'Europe/London', who: 'planner' })).toEqual({ venue: 'The Barn', tz: 'Europe/London', who: 'planner' });
      expect(mails('[ops] New planner signup') - n0).toBe(1); // a pro lead alerts the operator once
      expect(vi.mocked(console.log).mock.calls.map(c => String(c[0])).filter(c => c.includes('[ops] New planner signup')).pop()).toMatch(/Event [a-z0-9]+.*UPDATE events SET plan='full'.*no refund.*SET who='couple'/s);
      expect(await create({ names: 'X & Y', tz: 'Mars/Base', who: 'hacker' })).toEqual({ venue: null, tz: null, who: 'couple' });
      expect(pros() - n0).toBe(1); // couples never do
      vi.stubGlobal('fetch', async () => new Response('{"success":true}'));
      try { // same names, email (any case) and date again: no second event, a sign-in link instead
        const date = new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10);
        const before = (await env.DB.prepare("SELECT COUNT(*) n FROM events WHERE names='V & W'").first<any>()).n;
        await expect(handleApi(new Request('http://x/api/events', { method: 'POST', headers: { 'cf-connecting-ip': '8.8.' + Math.random() },
          body: JSON.stringify({ names: 'v & w', date, email: 'V@x.com', turnstile: 't' }) }), e)).rejects.toMatchObject({ status: 409, code: 'exists' });
        expect((await env.DB.prepare("SELECT COUNT(*) n FROM events WHERE names='V & W'").first<any>()).n).toBe(before);
      } finally { vi.unstubAllGlobals(); }
      const code = 'ABCDEFGHJKLM'; // checkout with no body
      await add('k2', null, null);
      await env.DB.prepare('UPDATE events SET admin_code_hash=? WHERE id=?').bind(await hmacHex('pep', code), 'k2').run();
      let f: URLSearchParams | undefined;
      vi.stubGlobal('fetch', async (_u: string, init: any) => { f = init.body; return new Response('{"url":"https://co"}'); });
      try { await handleApi(new Request('http://x/api/checkout', { method: 'POST', headers: { authorization: `Bearer ${code}` } }), { ...e, STRIPE_PRICE: 'p_photos', STRIPE_PRICE_FULL: 'p_full' } as Env); } finally { vi.unstubAllGlobals(); }
      expect(f!.get('line_items[0][price]')).toBe('p_photos');
    });
  });

  it('filters the album by who uploaded', async () => {
    const { listPhotos } = await import('../src/worker/api');
    const add = (id: string, by: string | null, hidden = false) => env.DB.prepare("INSERT INTO photos (id, event_id, r2_key, uploader_name, content_type, size, created_at, hidden_at) VALUES (?, 'e2', ?, ?, 'image/jpeg', 1, 0, ?)").bind(id, `events/e2/${id}.jpg`, by, hidden ? 1 : null).run();
    await add('p1', 'Anu'); await add('p2', 'anu'); await add('p3', 'Sam', true); await add('p4', null); await add('p5', '');
    const e2 = await ev('e2'), keys = (r: { items: { id: string }[] }) => r.items.map(p => p.id);
    const all = await listPhotos(env, e2, null, true);
    expect(all.total).toBe(5);
    expect(all.people).toEqual([{ name: 'Anu', key: 'anu', n: 2 }, { name: 'Sam', key: 'sam', n: 1 }, { name: null, key: '', n: 2 }]);
    expect(keys(await listPhotos(env, e2, null, true, ' ANU '))).toEqual(['p2', 'p1']);
    expect(keys(await listPhotos(env, e2, null, true, ''))).toEqual(['p5', 'p4']);
    const filtered = await listPhotos(env, e2, null, true, 'anu');
    expect(filtered.total).toBeUndefined(); // Download all keeps the whole-album count
    const guest = await listPhotos(env, e2, null, false);
    expect(guest.people).toBeUndefined();
    expect(keys(guest)).not.toContain('p3');
  });
  it('the deletion scrub wipes the couple\'s pose ideas with their names', async () => {
    const { runCron } = await import('../src/worker/cron');
    await env.DB.prepare(`INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, poses_json)
      VALUES ('old', 'C & D', '2020-01-01', 'c@x', 'hold', 'Gold', 0, '["our pose"]')`).run();
    const fx = noRates();
    try { await runCron(env); } finally { fx.mockRestore(); }
    const ev = await env.DB.prepare("SELECT deleted_at, names, poses_json FROM events WHERE id='old'").first<any>();
    expect(ev.deleted_at).toBeTruthy(); expect(ev.names).toBeNull(); expect(ev.poses_json).toBeNull();
  });
  it('stale cleanup never touches a paid event or one with a photo, and their day plans stay', async () => {
    const { runCron } = await import('../src/worker/cron');
    const DB = env.DB;
    await DB.batch([
      DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, paid_at) VALUES ('oldpaid', 'Paid & Old', '2020-01-01', 'p@x', 'hop', 'Gop', 0, 1)"),
      DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at) VALUES ('oldpic', 'Pic & Old', '2020-01-01', 'q@x', 'hoq', 'Goq', 0)"),
      DB.prepare("INSERT INTO photos (id, event_id, r2_key, content_type, size, created_at) VALUES ('opic', 'oldpic', 'events/oldpic/opic.jpg', 'image/jpeg', 1, 0)"),
      ...['oldpaid', 'oldpic'].flatMap(id => [
        DB.prepare("INSERT INTO moments (id, event_id, day, start_min, planned_min, len_min, title) VALUES (?, ?, '2020-01-01', 600, 600, 30, 'Cake')").bind('m_' + id, id),
        DB.prepare("INSERT INTO suppliers (id, event_id, name, role, lang, token, created_at) VALUES (?, ?, 'Dj', 'dj', 'en', ?, 0)").bind('s_' + id, id, 'TOK' + id),
        DB.prepare("INSERT INTO tasks (moment_id, supplier_id, note) VALUES (?, ?, 'x')").bind('m_' + id, 's_' + id),
      ]),
    ]);
    const fx = noRates();
    try { await runCron(env); } finally { fx.mockRestore(); }
    for (const [id, names] of [['oldpaid', 'Paid & Old'], ['oldpic', 'Pic & Old']]) {
      expect(await DB.prepare('SELECT deleted_at, names FROM events WHERE id=?').bind(id).first()).toEqual({ deleted_at: null, names });
      const n = (await DB.prepare(`SELECT (SELECT COUNT(*) FROM moments WHERE event_id=?1) + (SELECT COUNT(*) FROM suppliers WHERE event_id=?1) + (SELECT COUNT(*) FROM tasks WHERE moment_id='m_' || ?1) n`).bind(id).first<{ n: number }>())!.n;
      expect(n).toBe(3);
    }
  });
});

describe('email', () => {
  it('html layout escapes input, links URLs and boxes the admin code', async () => {
    const { emailHtml } = await import('../src/worker/lib');
    const h = emailHtml({ APP_URL: 'https://x', SUPPORT_EMAIL: 's@x' } as Env, 'Hi', 'For <b>A & B</b>:\n\nABCD-EFGH-JKMN\n\nOpen https://x/admin/recover?token=abc');
    expect(h).toContain('&lt;b&gt;A &amp; B&lt;/b&gt;');
    expect(h).toMatch(/letter-spacing:\.12em[^>]*>ABCD-EFGH-JKMN</);
    expect(h).toContain('<a href="https://x/admin/recover?token=abc"');
  });
});

import { docxRows, xlsxRows, csvRows, rowsToLines } from '../src/app/guestfile';
describe('guest list import', () => {
  it('reads Excel with a First/Last/Dietary header and shared strings', () => {
    const shared = '<sst><si><t>First name</t></si><si><t>Last name</t></si><si><t>Dietary</t></si><si><t>Rose</t></si><si><r><t>Ok</t></r><r><t>afor</t></r></si><si><t>vegan</t></si></sst>';
    const sheet = '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row><row r="2"/><row r="3"><c r="A3" t="s"><v>3</v></c><c r="B3" t="s"><v>4</v></c><c r="C3" t="s"><v>5</v></c></row><row r="4"><c r="B4" t="inlineStr"><is><t>Haddad &amp; co</t></is></c></row></sheetData>';
    expect(rowsToLines(xlsxRows(sheet, shared))).toBe('Rose Okafor\nHaddad & co');
  });
  it('reads Word paragraphs and tables, names only', () => {
    const doc = '<w:body><w:p><w:r><w:t>Grandma Rose,</w:t></w:r><w:r><w:t xml:space="preserve"> wheelchair</w:t></w:r></w:p><w:p/><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Sam Okafor</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>vegetarian</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body>';
    expect(rowsToLines(docxRows(doc))).toBe('Grandma Rose\nSam Okafor');
  });
  it('reads CSV with quotes and semicolons, header skipped, commas in names dropped', () => {
    expect(rowsToLines(csvRows('Guest;Notes\r\n"Smith, John";"no nuts; please"\r\nLeila\r\n'))).toBe('Smith John\nLeila');
    expect(rowsToLines(csvRows('Ana,plus one\nBo'))).toBe('Ana\nBo');
  });
  it('handles the review cases', () => {
    const p = (t: string) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
    expect(rowsToLines(docxRows(p('Grandma Rose, wheelchair access') + p('Sam Okafor')))).toBe('Grandma Rose\nSam Okafor');
    expect(rowsToLines([['Smith Wedding Guest List'], ['Name', 'Dietary'], ['Sam', 'vegan']])).toBe('Sam');
    expect(rowsToLines([['Guest of', 'Name', 'Meal'], ['Bride', 'Sam', 'fish']])).toBe('Sam');
    expect(rowsToLines(csvRows('Sam\rLeila\rRose\r'))).toBe('Sam\nLeila\nRose');
    expect(rowsToLines(docxRows('<w:p><w:r><w:t>Sam Okafor</w:t><w:br/><w:t>Leila</w:t><w:tab/><w:t>vegan</w:t></w:r></w:p>'))).toBe('Sam Okafor\nLeila');
    expect(rowsToLines(xlsxRows('<row><c t="inlineStr"><is><t>Sam</t></is></c><c t="inlineStr"><is><t>vegan</t></is></c></row>'))).toBe('Sam');
    expect(rowsToLines([['Guest list'], ['Sam']])).toBe('Sam');
    expect(rowsToLines([['Name', 'Table', 'Diet'], ['Sam', '3', 'vegan']])).toBe('Sam');
  });
});
