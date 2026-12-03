import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Nav, useBusy } from './ui';
import { Field, LostCode } from './Couple';
import { api, ApiError, longDate } from './api';

// OAuth consent. Always asks for the admin code, never the stored one,
// so a forwarded authorize link can't ride on a signed-in browser. The server re-checks every parameter on approve.
const PARAMS = ['client_id', 'redirect_uri', 'state', 'code_challenge', 'code_challenge_method', 'resource'] as const;
type Scope = 'wedding:read' | 'wedding:write';
const READS = 'It can read your plan, budget, seating (with guest names and notes) and who uploaded each photo, never the photos themselves.';
const WRITES = 'It can also change them. If it moves your day plan, suppliers get an email, but only after you see a preview and say yes.';

export function Connect() {
  const q = new URLSearchParams(location.search);
  const requested = q.get('scope') || 'wedding:read', canWrite = requested.split(/\s+/).includes('wedding:write');
  const [client, setClient] = useState<{ name: string; redirect_host: string } | null>(null), [bad, setBad] = useState('');
  const [code, setCode] = useState(''), [err, setErr] = useState(''), [codeErr, setCodeErr] = useState(false), [wedding, setWedding] = useState<{ names: string; date: string } | null>(null);
  const namesRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (wedding) namesRef.current?.focus(); }, [wedding]); // the code step is gone: put focus on what replaced it
  const [scope, setScope] = useState<Scope>(canWrite ? 'wedding:write' : 'wedding:read'), [busy, run] = useBusy(), [done, setDone] = useState(false);
  const clean = code.toUpperCase().replace(/[\s-]/g, '');
  const body = (extra: object) => ({ ...Object.fromEntries(PARAMS.filter(k => q.get(k) !== null).map(k => [k, q.get(k)])), requested_scope: requested, scope, ...extra });
  useEffect(() => {
    api<{ name: string; redirect_host: string }>('/oauth/client?' + new URLSearchParams({ client_id: q.get('client_id') ?? '', redirect_uri: q.get('redirect_uri') ?? '' }))
      .then(setClient, e => setBad((e as Error).message));
  }, []);
  const send = (extra: object, headers?: Record<string, string>) => api<any>('/oauth/approve', { body: body(extra), headers });
  const fail = (e: unknown) => {
    const st = e instanceof ApiError ? e.status : 0, m = (e as Error).message;
    setCodeErr(st === 401); // only a wrong code marks the field; the rest are about the wedding or the rate
    setErr(st === 401 ? 'That code didn’t work. Check it and try again.'
      : st === 429 && (e as ApiError).code === 'server' ? 'Too many tries. Wait an hour and try again.'
      : st === 402 && !/dashboard/i.test(m) ? m + ' Upgrade in your Toast Roll dashboard.' : m);
  };
  const leave = (url: string) => { setDone(true); location.assign(url); }; // stays disabled: a second click must not send a second approve
  const clear = () => { setErr(''); setCodeErr(false); };
  const check = (e: FormEvent) => {
    e.preventDefault(); clear();
    run(async () => { try { setWedding(await send({ check: true }, { authorization: 'Bearer ' + clean })); } catch (x) { fail(x); } });
  };
  const allow = () => { clear(); run(async () => { try { leave((await send({}, { authorization: 'Bearer ' + clean })).redirect); } catch (x) { fail(x); } }); };
  const deny = () => { clear(); run(async () => { try { leave((await send({ deny: true })).redirect); } catch (x) { fail(x); } }); };
  const choices: [Scope, string][] = [['wedding:read', 'Read only'], ...(canWrite ? [['wedding:write', 'Read and change'] as [Scope, string]] : [])];
  return (
    <>
      <Nav right={<span />} />
      <main><section className="screen"><div className="narrow" style={{ display: 'grid', gap: 32 }}>
        {bad ? <div style={{ display: 'grid', gap: 12 }}><span className="eyebrow">Connect</span><h1 className="h-lg">This link didn’t work.</h1><p className="sub" role="alert">{bad}</p></div>
          : !client ? <p className="sub" role="status">Loading…</p> : <>
            <div style={{ display: 'grid', gap: 12 }}>
              <span className="eyebrow">Connect</span>
              <h1 className="h-lg">{client.name} wants to connect to your wedding.</h1>
              <p className="sub">You’ll return to {client.redirect_host}.</p>
            </div>
            {!wedding ? <div className="stack"><form className="stack" onSubmit={check} noValidate>
              <Field id="code" label="Admin code" autoComplete="off" placeholder="XXXX-XXXX-XXXX" value={code} hint="The 12-character admin code from your welcome email."
                error={codeErr ? err : undefined} alert style={{ letterSpacing: '.1em', textTransform: 'uppercase' }} onChange={e => setCode(e.target.value)} />
              {err && !codeErr && <p className="err" role="alert">{err}</p>}
              <div className="btns"><button className="btn" disabled={busy || done || !clean}>{busy ? 'Checking…' : 'Continue'}</button>
                <button type="button" className="btn ghost" disabled={busy || done} onClick={deny}>Deny</button></div>
            </form>
              <LostCode label="Lost your code?" /></div> : <div className="stack">
              <div className="card" style={{ textAlign: 'center' }}>
                <span className="eyebrow">This wedding</span>
                <h2 className="h-md" style={{ margin: 0 }} tabIndex={-1} ref={namesRef}>{wedding.names}</h2>
                <p className="sub" style={{ margin: 0 }}>{longDate(wedding.date)}</p>
              </div>
              <div style={{ display: 'grid', gap: 8 }}>
                <span className="eyebrow" id="scope-l">What {client.name} can do</span>
                <div className="seg" role="radiogroup" aria-labelledby="scope-l">{choices.map(([v, t]) =>
                  <button key={v} type="button" role="radio" aria-checked={scope === v} onClick={() => setScope(v)}>{t}</button>)}</div>
                <p className="note">{READS}</p>
                {scope === 'wedding:write' && <p className="note">{WRITES}</p>}
                <p className="note">What it reads is sent to {client.name}.</p>
              </div>
              {err && <p className="err" role="alert">{err}</p>}
              <div className="btns"><button className="btn" disabled={busy || done} onClick={allow}>Allow</button>
                <button className="btn ghost" disabled={busy || done} onClick={deny}>Deny</button></div>
            </div>}
            {done && <p className="sub" role="status">Taking you back to {client.redirect_host}…</p>}
          </>}
      </div></section></main>
    </>
  );
}
