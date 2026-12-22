import { describe, it, expect, afterAll, beforeAll, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { hmacHex, HttpError, json, type Env } from '../src/worker/lib';
import { handleApi } from '../src/worker/api';
import { syncSeats, noteOf, purgeInvites, verifyToken } from '../src/worker/invites';

describe('syncSeats', () => {
  const yes = (key: string, name: string, note = '') => ({ key, name, yes: true, note }), no = (key: string, name: string) => ({ key, name, yes: false, note: '' });
  it('adds a yes without a chair, and removes them again on no while unseated', () => {
    const a = syncSeats(null, { map: {} }, [yes('n0', 'Rosa', 'Vegetarian'), no('n1', 'Theo')]);
    expect(a.plan.guests).toEqual([{ id: a.seats.map.n0.id, name: 'Rosa', note: 'Vegetarian', table: null }]);
    const b = syncSeats(a.plan, a.seats, [no('n0', 'Rosa'), no('n1', 'Theo')]);
    expect(b.plan.guests).toEqual([]); expect(b.seats.map).toEqual({});
  });
  it('keeps a seated guest who changes to no, and reports it; force takes them off', () => {
    const a = syncSeats(null, { map: {} }, [yes('n0', 'Omar')]);
    a.plan.guests[0].table = 't3';
    const b = syncSeats(a.plan, a.seats, [no('n0', 'Omar')]);
    expect(b.plan.guests).toHaveLength(1); expect(b.seats.kept).toEqual(['Omar']);
    expect(syncSeats(b.plan, b.seats, [no('n0', 'Omar')], true).plan.guests).toEqual([]);
  });
  it("updates name and note only where the couple hasn't changed them", () => {
    const a = syncSeats(null, { map: {} }, [yes('n0', 'Rosa', 'Vegetarian')]);
    a.plan.guests[0].note = 'Bride’s aunt';
    const b = syncSeats(a.plan, a.seats, [yes('n0', 'Rosa M', 'Vegan')]);
    expect(b.plan.guests[0]).toMatchObject({ name: 'Rosa M', note: 'Bride’s aunt' });
  });
  it('adds a deleted guest again only while still a yes, and links existing seating guests', () => {
    const plan = { guests: [{ id: 'g1', name: 'Ada', note: '', table: 't1' }], tables: [] };
    const a = syncSeats(plan, { map: { n0: { id: 'g1', name: 'Ada', note: '' } } }, [yes('n0', 'Ada', 'Vegan')]);
    expect(a.plan.guests).toEqual([{ id: 'g1', name: 'Ada', note: 'Vegan', table: 't1' }]);
    const gone = { ...a.plan, guests: [] };
    expect(syncSeats(gone, a.seats, [no('n0', 'Ada')]).plan.guests).toEqual([]);
    expect(syncSeats(gone, a.seats, [yes('n0', 'Ada', 'Vegan')]).plan.guests).toHaveLength(1);
  });
  it('fits the note in 80 characters', () => {
    expect(noteOf({ name: 'x', yes: true, diet: 'Vegetarian, no nuts' })).toBe('Vegetarian, no nuts');
    expect([...noteOf({ name: 'x', yes: true, diet: 'D'.repeat(80) })]).toHaveLength(80);
    expect([...noteOf({ name: 'x', yes: true, diet: 'D'.repeat(81) })].at(-1)).toBe('…');
  });
});

describe('invitations api', () => {
  let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env;
  const A = 'ABCDEFGHJKMN', B = 'PQRSTUVWXYZ2';
  const call = async (code: string, method: string, path: string, body?: unknown) => {
    const req = new Request('http://x/api' + path, { method, headers: { ...(code && { authorization: 'Bearer ' + code }), 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const r = await handleApi(req, env).catch(e => { if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status); throw e; });
    return { status: r.status, j: (await r.json()) as any };
  };
  const seating = async (id = 'v1') => JSON.parse((await env.DB.prepare('SELECT seating_json FROM events WHERE id=?').bind(id).first<{ seating_json: string }>())!.seating_json || 'null');
  const list = async () => (await call(A, 'GET', '/event/invites')).j;
  const token = (link: string) => link.split('/i/')[1];
  beforeAll(async () => {
    proxy = await getPlatformProxy<Env>({ persist: false });
    env = { ...proxy.env, PEPPER: 'pep', APP_URL: 'http://app', RESEND_API_KEY: '' } as Env;
    for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort())
      for (const stmt of readFileSync(`migrations/${f}`, 'utf8').split(';').map(s => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
    for (const [id, code] of [['v1', A], ['v2', B]])
      await env.DB.prepare("INSERT INTO events (id, names, date, email, admin_code_hash, guest_code, created_at, tz) VALUES (?, 'Tim & Kylie', '2099-06-19', 'tk@x.com', ?, ?, 0, 'Europe/Rome')").bind(id, await hmacHex('pep', code), 'G' + id).run();
    await env.DB.prepare(`UPDATE events SET seating_json=? WHERE id='v1'`).bind(JSON.stringify({ guests: [{ id: 'g1', name: 'Ada', note: '', table: null }], tables: [{ id: 't1', name: 'Table 1', seats: 8 }] })).run();
  }, 60_000);
  afterAll(() => proxy?.dispose());

  it('works on an unpaid wedding: settings, adding parties, one link each', async () => {
    expect((await call(A, 'PUT', '/event/invite', { ask: { diet: true, song: true }, msg: 'Come! https://evil.example', by: '2099-05-01' })).j.msg).toBe('Come!');
    expect((await call(A, 'PUT', '/event/invite', { by: '2100-01-01' })).status).toBe(400);
    const r = await call(A, 'POST', '/event/invites', { parties: [{ names: ['Rosa', 'Theo'], plus: false, email: 'rosa@x.com' }, { names: ['Sam'], plus: true }, { names: ['Ada'], seat_ids: ['g1'] }] });
    expect(r.status).toBe(201);
    const l = await list();
    expect(l.invites.map((i: any) => i.names.join('&'))).toEqual(['Rosa&Theo', 'Sam', 'Ada']);
    expect(new Set(l.invites.map((i: any) => i.link)).size).toBe(3);
    expect((await call(B, 'GET', '/event/invites')).j.invites).toEqual([]);
    expect((await call('', 'GET', '/event/invites')).status).toBe(401);
  });
  it("shows a guest only their own party, and nothing for a made-up token", async () => {
    const [rosa] = (await list()).invites;
    const g = await call('', 'GET', '/i/' + token(rosa.link));
    expect(g.j.names).toEqual(['Rosa', 'Theo']); expect(g.j.couple).toBe('Tim & Kylie'); expect(JSON.stringify(g.j)).not.toContain('Sam');
    expect(JSON.stringify(g.j)).not.toContain('rosa@x.com');
    expect((await call('', 'GET', '/i/0000000000000000000000')).status).toBe(404);
    expect((await list()).invites[0].opened_at).toBeTruthy();
    // the couple's preview doesn't count and can't reply
    const sam = (await list()).invites[1];
    await call(A, 'GET', '/i/' + token(sam.link));
    expect((await list()).invites[1].opened_at).toBeNull();
    expect((await call(A, 'POST', `/i/${token(sam.link)}/reply`, { rev: 0, people: [{ yes: true, diet: 'Vegetarian' }] })).status).toBe(403);
  });
  it('a yes goes into seating; changing to no takes them out, or warns when seated', async () => {
    const [rosa] = (await list()).invites, t = token(rosa.link);
    const r = await call('', 'POST', `/i/${t}/reply`, { rev: 0, people: [{ yes: true, diet: 'No nuts' }, { yes: true }], song: 'Volare', note: 'Yay' });
    expect(r.status).toBe(200);
    let s = await seating();
    expect(s.guests.map((g: any) => [g.name, g.note, g.table])).toEqual([['Ada', '', null], ['Rosa', 'No nuts', null], ['Theo', '', null]]);
    expect(s.tables).toHaveLength(1);
    // stale version: refused
    expect((await call('', 'POST', `/i/${t}/reply`, { rev: 0, people: [{ yes: false }, { yes: false }] })).j.error).toBe('changed');
    // Theo gets a chair, then both say no: Rosa goes, Theo stays and the couple is told
    s.guests.find((g: any) => g.name === 'Theo').table = 't1';
    await env.DB.prepare("UPDATE events SET seating_json=? WHERE id='v1'").bind(JSON.stringify(s)).run();
    await call('', 'POST', `/i/${t}/reply`, { rev: 1, people: [{ yes: false }, { yes: false }] });
    s = await seating();
    expect(s.guests.map((g: any) => g.name)).toEqual(['Ada', 'Theo']);
    const row = (await list()).invites[0];
    expect(row.kept).toEqual(['Theo']);
    await call(A, 'POST', `/event/invites/${row.id}/unseat`);
    expect((await seating()).guests.map((g: any) => g.name)).toEqual(['Ada']);
  });
  it('links "Add from seating" guests instead of duplicating them, and leaves the undo point alone', async () => {
    await env.DB.prepare("UPDATE events SET seating_prev='PREV' WHERE id='v1'").run();
    const ada = (await list()).invites[2];
    await call('', 'POST', `/i/${token(ada.link)}/reply`, { rev: 0, people: [{ yes: true, diet: 'Vegetarian' }] });
    expect((await seating()).guests).toEqual([{ id: 'g1', name: 'Ada', note: 'Vegetarian', table: null }]);
    expect((await env.DB.prepare("SELECT seating_prev FROM events WHERE id='v1'").first<any>()).seating_prev).toBe('PREV');
  });
  it('plus-one, delete my reply, and closed replies', async () => {
    const sam = (await list()).invites[1], t = token(sam.link);
    expect((await call('', 'POST', `/i/${t}/reply`, { rev: 0, people: [{ yes: true, diet: 'Vegetarian' }], plus: { name: '' } })).j.error).toBe('plus');
    await call('', 'POST', `/i/${t}/reply`, { rev: 0, people: [{ yes: true, diet: 'Vegetarian' }], plus: { name: 'Priya', diet: 'Vegan' } });
    expect((await seating()).guests.map((g: any) => g.name)).toEqual(['Ada', 'Sam', 'Priya']);
    expect((await call('', 'DELETE', `/i/${t}/reply`)).status).toBe(200);
    expect((await seating()).guests.map((g: any) => g.name)).toEqual(['Ada']);
    await call(A, 'PUT', '/event/invite', { by: '2020-01-01' });
    const g = await call('', 'GET', '/i/' + t);
    expect(g.j.closed).toBe(true);
    expect((await call('', 'POST', `/i/${t}/reply`, { rev: g.j.rev, people: [{ yes: false }] })).j.error).toBe('closed');
    await call(A, 'PATCH', `/event/invites/${sam.id}`, { reopen: true });
    expect((await call('', 'POST', `/i/${t}/reply`, { rev: g.j.rev, people: [{ yes: false }] })).status).toBe(200);
  });
  it('emails only from a confirmed address, with reminders limited, and honours stop', async () => {
    const rosa = (await list()).invites[0];
    expect((await call(A, 'POST', `/event/invites/${rosa.id}/email`)).j.error).toBe('email_unverified');
    expect((await call(A, 'POST', '/event/verify-email')).j.email_sent).toBe(true);
    const ev = (await env.DB.prepare("SELECT * FROM events WHERE id='v1'").first<any>());
    expect((await call('', 'POST', '/event/confirm-email', { e: 'v1', t: 'nope' })).status).toBe(400);
    expect((await call('', 'POST', '/event/confirm-email', { e: 'v1', t: await verifyToken(env, ev) })).status).toBe(200);
    // two taps at once: one email, never two
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const mails = () => vi.mocked(console.log).mock.calls.filter(c => String(c[0]).includes('dev_email') && String(c[0]).includes('your invitation')).length, n0 = mails();
    const two = await Promise.all([1, 2].map(() => call(A, 'POST', `/event/invites/${rosa.id}/email`)));
    expect(two.map(r => r.status).sort()).toEqual([200, 409]); expect(mails() - n0).toBe(1);
    const sent = two.find(r => r.status === 200)!;
    expect(sent.j.ok).toBe(true); expect(sent.j.invite.sent_via).toBe('email');
    expect((await call(A, 'POST', `/event/invites/${rosa.id}/email`)).j.error).toBe('already_emailed');
    expect((await call(A, 'POST', `/event/invites/${rosa.id}/email`, { remind: true })).j.ok).toBe(true);
    expect((await call(A, 'POST', `/event/invites/${rosa.id}/email`, { remind: true })).j.error).toBe('remind_limit');
    // one-click unsubscribe is a form POST
    const stop = await handleApi(new Request(`http://x/api/i/${token(rosa.link)}/stop`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' }), env);
    expect(stop.status).toBe(200);
    expect((await list()).invites[0].stopped).toBe(true);
    await env.DB.prepare("UPDATE invites SET last_reminded_at=0, reminders=0 WHERE id=?").bind(rosa.id).run();
    expect((await call(A, 'POST', `/event/invites/${rosa.id}/email`, { remind: true })).j.error).toBe('stopped');
    // changing the email takes the confirmation away
    await call(A, 'PATCH', '/event/email', { email: 'new@x.com' });
    expect((await list()).verified).toBe(false);
  });
  it('purges emails and written answers 90 days after the wedding, keeping the counts', async () => {
    await env.DB.prepare("UPDATE events SET date='2020-01-01' WHERE id='v1'").run();
    expect(await purgeInvites(env)).toBe(3);
    const rows = (await list()).invites;
    expect(rows.every((r: any) => r.email === null)).toBe(true);
    const ada = rows[2].reply;
    expect(ada.people[0]).toMatchObject({ yes: true, diet: '' }); expect(ada.note).toBe('');
  });
});

describe('pasting a guest list', async () => {
  const { parseParties } = await import('../src/app/Invites');
  it('reads one party per line, with +1 and an email', () => {
    expect(parseParties('Rosa & Theo\n\nSam +1\nAda, Ben and Chloe <ada@x.com>')).toEqual([
      { names: ['Rosa', 'Theo'], plus: false, email: null }, { names: ['Sam'], plus: true, email: null }, { names: ['Ada', 'Ben', 'Chloe'], plus: false, email: 'ada@x.com' }]);
  });
});
