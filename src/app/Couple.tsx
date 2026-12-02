import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Nav, Link, go, toast, useBusy } from './ui';
import { api, adminCode, member, fmtAdmin, ApiError, visit, BOOKING, PRO_FREE } from './api';
import { track } from './consent';
import { VenueSearch } from './VenueSearch';

const SITEKEY = import.meta.env.VITE_TURNSTILE_SITEKEY || '1x00000000000000000000AA'; // Cloudflare's always-pass test key

declare global { interface Window { turnstile?: { render(el: HTMLElement, o: object): string; reset(id?: string): void } } }
export function Turnstile({ onToken }: { onToken: (t: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let id: string | undefined;
    const render = () => { if (ref.current && window.turnstile && !id) id = window.turnstile.render(ref.current, { sitekey: SITEKEY, callback: onToken, 'expired-callback': () => onToken('') }); };
    if (window.turnstile) render();
    else {
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true; s.onload = render;
      document.head.appendChild(s);
    }
  }, []);
  return <div ref={ref} style={{ minHeight: 65 }} />;
}

// alert: the error is also announced when it appears (for a form that has no other error message)
export function Field({ id, label, error, hint, alert, ...rest }: { id: string; label: string; error?: string; hint?: string; alert?: boolean } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={!!error} aria-describedby={error ? id + '-err' : hint ? id + '-hint' : undefined} {...rest} />
      {hint && !error && <span className="hint" id={id + '-hint'}>{hint}</span>}
      {error && <span className="err" id={id + '-err'} role={alert ? 'alert' : undefined}>{error}</span>}
    </div>
  );
}

export const localTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };
export const allTz = (cur: string): string[] => {
  try { const l = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone'); if (l?.length) return l; } catch { /* old browser */ }
  return [cur];
};
const WHO = [['couple', "We're the couple", '💍'], ['planner', "I'm a planner", '📋'], ['venue', 'Hotel or venue', '🏨']] as const;
const STEP_OF: Record<string, number> = { names: 1, date: 1, venue: 2, who: 2, email: 3, turnstile: 3 };

export function Create() {
  const [step, setStep] = useState(1);
  const [f, setF] = useState({ names: '', date: '', email: '', venue: '', tz: localTz(), who: 'couple', lat: null as number | null, lon: null as number | null });
  const [token, setToken] = useState('');
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, run] = useBusy();
  const [done, setDone] = useState<{ code: string; sent: boolean } | null>(null);
  const [changeTz, setChangeTz] = useState(false);
  const [tzManual, setTzManual] = useState(false);
  const [focusId, setFocusId] = useState('');

  useEffect(() => { if (focusId) { document.getElementById(focusId)?.focus(); setFocusId(''); } }, [focusId, step]);

  const check = (n: number) => {
    const errs: Record<string, string> = {};
    if (n === 1) {
      if (!f.names.trim()) errs.names = 'Enter the couple’s names.';
      if (!f.date) errs.date = 'Pick the wedding date.';
    }
    if (n === 3) {
      if (!/^\S+@\S+\.\S+$/.test(f.email)) errs.email = 'Enter an email we can send your code to.';
      if (!token) errs.turnstile = "Confirm you're human first.";
    }
    return errs;
  };
  const fail = (errs: Record<string, string>) => {
    setErr(errs);
    const k = Object.keys(STEP_OF).find(k => errs[k]);
    if (k) { setStep(STEP_OF[k]); setFocusId(k); }
  };
  const next = () => { const errs = check(step); if (Object.keys(errs).length) return fail(errs); setErr({}); setStep(step + 1); };
  const back = () => { setErr({}); setToken(''); setStep(step - 1); };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (step < 3) return next();
    const errs = { ...check(1), ...check(3) };
    if (Object.keys(errs).length) return fail(errs);
    run(async () => {
      try {
        const r = await api('/events', { body: { ...f, venue: f.venue.trim(), turnstile: token, src: visit.get() } });
        adminCode.set(r.admin_code);
        track('generate_lead');
        setDone({ code: r.admin_code, sent: r.email_sent });
      } catch (e) {
        const a = e as ApiError;
        const k = STEP_OF[a.code] ? a.code : 'form';
        setToken(''); window.turnstile?.reset();
        if (k === 'form') setErr({ form: a.message }); else fail({ [k]: a.message });
      }
    });
  };

  if (done) return <AdminCode code={done.code} email={f.email} sent={done.sent} who={f.who} />;
  return (
    <>
      <Nav />
      <main><section className="screen"><div className="narrow" style={{ display: 'grid', gap: 32 }}>
        <div style={{ display: 'grid', gap: 12 }}>
          <div className="dots" role="img" aria-label={`Step ${step} of 3`}>{[1, 2, 3].map(n => <i key={n} className={n <= step ? 'on' : ''} />)}</div>
          <span className="eyebrow">New event, step {step} of 3</span>
          <h1 className="h-lg">{step === 1 ? 'Tell us whose wedding it is.' : step === 2 ? 'Where is it, and who is planning?' : 'Where should we send your code?'}</h1>
          <p className="sub">{step === 3 ? "No password. We'll give you an admin code and email you a copy." : step === 2 ? 'The venue sets your time zone. You can skip it for now.' : 'Three quick steps.'}</p>
        </div>
        <form className="stack" onSubmit={submit} noValidate>
          {step === 1 && <>
            <Field id="names" label="The couple’s names" placeholder="Priya & Tom" maxLength={80} value={f.names} error={err.names} onChange={e => setF({ ...f, names: e.target.value })} />
            <Field id="date" label="Wedding date" type="date" value={f.date} error={err.date} onChange={e => setF({ ...f, date: e.target.value })} />
          </>}
          {step === 2 && <>
              <VenueSearch id="venue" label={<>Venue or town <span className="tag">optional</span></>} placeholder="Start typing a venue or town" value={f.venue} error={err.venue}
                onChange={v => { if (v.picked) setTzManual(false); setF(x => ({ ...x, venue: v.venue, lat: v.lat, lon: v.lon, tz: v.picked ? v.tz || x.tz : tzManual ? x.tz : localTz() })); }}>
              <span className="hint">Time zone: {f.tz.replace(/_/g, ' ')}{' '}
                <button type="button" className="link" onClick={() => setChangeTz(!changeTz)}>change</button></span>
              {changeTz && <select id="tz" aria-label="Time zone" value={f.tz} onChange={e => { setTzManual(true); setF({ ...f, tz: e.target.value }); }}>
                {(allTz(f.tz).includes(f.tz) ? allTz(f.tz) : [f.tz, ...allTz(f.tz)]).map(z => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
              </select>}
              </VenueSearch>
            <fieldset className="choice">
              <legend className="eyebrow">Who is planning?</legend>
              {WHO.map(([v, l, ic]) => (
                <button key={v} id={v === 'couple' ? 'who' : undefined} type="button" className={f.who === v ? 'on' : ''} aria-pressed={f.who === v} onClick={() => setF({ ...f, who: v })}><span className="ic" aria-hidden="true">{ic}</span>{l}</button>
              ))}
              {err.who && <span className="err" style={{ gridColumn: '1 / -1' }}>{err.who}</span>}
            </fieldset>
            {f.who !== 'couple' && <div className="card" style={{ textAlign: 'left' }}>
              <p style={{ margin: 0 }}>Running weddings for clients? Your next one is free. Book a 15-minute walkthrough and I’ll set you up.</p>
              <a href={BOOKING} target="_blank" rel="noopener">Book a walkthrough →</a>
            </div>}
          </>}
          {step === 3 && <>
            <Field id="email" label="Email" type="email" autoComplete="email" placeholder="you@example.com" value={f.email} error={err.email}
              hint="Only used for your code and reminders about storage and payments." onChange={e => setF({ ...f, email: e.target.value })} />
            <Turnstile onToken={setToken} />
            {err.turnstile && <span className="err" id="turnstile" tabIndex={-1}>{err.turnstile}</span>}
          </>}
          {err.form && <p className="note bad" role="alert">{err.form}</p>}
          <div className="btns">
            {step > 1 && <button className="btn ghost" type="button" onClick={back}>Back</button>}
            <button className="btn" style={{ flex: 1 }} type="submit" disabled={busy}>{step < 3 ? 'Next' : busy ? 'Creating…' : f.who === 'couple' ? 'Create your wedding' : 'Create the wedding'}</button>
          </div>
          <p className="note" style={{ textAlign: 'center' }}>Already have an event? <Link to="/admin" className="link">Sign in with your code</Link></p>
        </form>
      </div></section></main>
    </>
  );
}

function AdminCode({ code, email: email0, sent: sent0, who }: { code: string; email: string; sent: boolean; who: string }) {
  const [email, setEmail] = useState(email0), [sent, setSent] = useState(sent0);
  const [editing, setEditing] = useState(false), [draft, setDraft] = useState(email0);
  const [busy, run] = useBusy();
  const copy = () => navigator.clipboard?.writeText(fmtAdmin(code)).then(() => toast('Copied'), () => toast('Select the code and copy it'));
  const resend = () => run(async () => {
    try { const r = await api('/event/email', { method: 'PATCH', body: { email: draft }, admin: true }); setEmail(r.email); setSent(r.email_sent); setEditing(false); toast('Sent'); }
    catch (e) { toast((e as Error).message); }
  });
  return (
    <>
      <Nav right={<span />} />
      <main><section className="screen"><div className="narrow center">
        <span className="eyebrow">New event</span>
        <h1 className="h-lg">This is your admin code.</h1>
        <div className="codebox">
          <span className="eyebrow">Admin code</span>
          <span className="big">{fmtAdmin(code)}</span>
          <div><button className="btn small invert" onClick={copy}>Copy code</button></div>
        </div>
        <div className="warn"><strong>Save this, it's your only key.</strong><br /><span className="note">Anyone with this code can manage your event. You'll stay signed in on this device.</span></div>
        {editing ? (
          <form className="stack" style={{ width: '100%' }} onSubmit={e => { e.preventDefault(); resend(); }}>
            <Field id="fixEmail" label="Correct email" type="email" autoComplete="email" value={draft} onChange={e => setDraft(e.target.value)} />
            <button className="btn ghost block" disabled={busy}>{busy ? 'Sending…' : 'Save and resend'}</button>
          </form>
        ) : (
          <p className={'note' + (sent ? '' : ' bad')}>
            {sent ? <>Sent to {email}. </> : <>We couldn't email {email}. Your event exists, so copy the code now. </>}
            <button className="link" onClick={() => setEditing(true)}>Wrong address?</button>
          </p>
        )}
        {who !== 'couple' && <div className="card" style={{ textAlign: 'left', width: '100%' }}>
          <p style={{ margin: 0 }}>{PRO_FREE}</p>
          <a href={BOOKING} target="_blank" rel="noopener">Book a 15-minute walkthrough →</a>
        </div>}
        <button className="btn block" onClick={() => go('/admin')}>I've saved it, continue</button>
      </div></section></main>
    </>
  );
}

export function SignIn() {
  const [code, setCode] = useState(''), [err, setErr] = useState('');
  const [busy, run] = useBusy();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const c = code.toUpperCase().replace(/[\s-]/g, '');
      adminCode.set(c);
      try { await api('/event', { admin: true }); go('/admin'); }
      catch (e) { adminCode.clear(); setErr((e as Error).message); }
    });
  };
  return (
    <>
      <Nav />
      <main><section className="screen"><div className="narrow" style={{ display: 'grid', gap: 32 }}>
        <div style={{ display: 'grid', gap: 12 }}>
          <span className="eyebrow">Sign in</span>
          <h1 className="h-lg">Enter your admin code.</h1>
          <p className="sub">Twelve characters. Capitals, spaces and dashes don't matter.</p>
        </div>
        <form className="stack" onSubmit={submit} noValidate>
          <Field id="code" label="Admin code" autoComplete="off" placeholder="XXXX-XXXX-XXXX" value={code} error={err}
            style={{ letterSpacing: '.1em', textTransform: 'uppercase' }} onChange={e => setCode(e.target.value)} />
          <button className="btn block" disabled={busy}>{busy ? 'Checking…' : 'Open dashboard'}</button>
        </form>
        <LostCode label="Forgot your code?" />
      </div></section></main>
    </>
  );
}

// "Forgot your code?" on sign-in and "Lost your code?" on the consent page: emails a one-time link to /admin/recover
export function LostCode({ label }: { label: string }) {
  const [forgot, setForgot] = useState(false), [email, setEmail] = useState(''), [sentNote, setSentNote] = useState(false);
  const [busy, run] = useBusy();
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <button type="button" className="link" style={{ justifySelf: 'start' }} onClick={() => setForgot(!forgot)}>{label}</button>
      {forgot && (
        <form className="stack" noValidate onSubmit={e => { e.preventDefault(); if (!/^\S+@\S+\.\S+$/.test(email)) { toast('Enter the email you used for your event.'); document.getElementById('forgotEmail')?.focus(); return; } run(async () => { try { await api('/recover', { body: { email } }); setSentNote(true); } catch (e) { toast((e as Error).message); } }); }}>
          <Field id="forgotEmail" label="Email used for the event" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
          <button className="btn ghost block" disabled={busy}>Send sign-in link</button>
          {sentNote && <p className="note" role="status">If that email has events, we've sent a link. It works once and expires in 1 hour.</p>}
        </form>
      )}
    </div>
  );
}

// backend §6.9: the token is spent only on this click, so email link scanners can't burn it
export function Recover({ pro = false }: { pro?: boolean }) { // pro: a business member's link (/pro/recover)
  const token = new URLSearchParams(location.search).get('token') || '';
  const [code, setCode] = useState(''), [err, setErr] = useState('');
  const [busy, run] = useBusy();
  const reveal = () => run(async () => {
    try {
      if (pro) { const r = await api('/org/recover/confirm', { body: { token } }); member.set(r.code); setCode(r.code); }
      else { const r = await api('/recover/confirm', { body: { token } }); adminCode.set(r.admin_code); setCode(r.admin_code); }
    }
    catch (e) { setErr((e as Error).message); }
  });
  return (
    <>
      <Nav />
      <main><section className="screen"><div className="narrow center">
        <span className="eyebrow">{pro ? 'Recover your business code' : 'Recover your event'}</span>
        {code ? <>
          <h1 className="h-lg">{pro ? 'Your new business code.' : 'Your new admin code.'}</h1>
          <div className="codebox"><span className="big">{fmtAdmin(code)}</span>
            <div><button className="btn small invert" onClick={() => navigator.clipboard?.writeText(fmtAdmin(code)).then(() => toast('Copied'))}>Copy code</button></div></div>
          <div className="warn"><strong>Your old code no longer works.</strong> Save this one.</div>
          <button className="btn block" onClick={() => go(pro ? '/pro' : '/admin')}>I've saved it, continue</button>
        </> : err ? <>
          <h1 className="h-lg">{err}</h1>
          <Link to={pro ? '/pro' : '/admin'} className="btn">Request a new one</Link>
        </> : <>
          <h1 className="h-lg">{pro ? 'Get a new business code.' : 'Get a new admin code.'}</h1>
          <p className="sub">This replaces your old code. Anyone using the old one will be signed out.</p>
          <button className="btn block" disabled={busy} onClick={reveal}>{busy ? 'Working…' : 'Show my new code'}</button>
        </>}
      </div></section></main>
    </>
  );
}
