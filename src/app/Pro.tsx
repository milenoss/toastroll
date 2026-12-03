// Business dashboard for planners and venues
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Nav, go, toast, useBusy } from './ui';
import { api, member, fmtAdmin, longDate, SUPPORT } from './api';
import { Field, Turnstile } from './Couple';
import { BrandPhone, SCREENS } from './BrandPhone';
import { onColor } from './brand';

type Org = { id: string; name: string; kind: 'planner' | 'venue'; email: string; word: string; color: string | null; logo_url: string | null; white_label: boolean; sub_status: 'trial' | 'active' | 'past_due' | 'canceled'; past_due_at: number | null };
type Me = { id: string; name: string; email: string; role: 'owner' | 'staff' };
type Wedding = { id: string; names: string; date: string; venue: string | null; plan: string | null; hub_published: boolean; state: string; shifted_min: number; signed_in: boolean; can_open: boolean };
type OrgData = {
  org: Org; me: Me; members: (Me & { created_at: number })[]; staff_limit: number; weddings: Wedding[]; templates: { id: string; names: string; date: string }[];
  usage: { n: number; limit: number; per: 'trial' | 'upcoming' | 'year' }; colors: string[]; words: string[];
};
type TabKey = 'weddings' | 'plans' | 'brand' | 'team' | 'billing';
const LABEL: Record<TabKey, string> = { weddings: 'Weddings', plans: 'House plans', brand: 'Brand', team: 'Team', billing: 'Billing' };
const err = (e: unknown) => toast((e as Error).message);
const openWedding = (id: string) => { member.open(id); go('/admin'); };
const tplLabel = (names: string) => names.replace(/^House plan: /, '');

export function Pro() {
  const [d, setD] = useState<OrgData | null>(null), [signedIn, setSignedIn] = useState(!!member.get()), [loadErr, setLoadErr] = useState('');
  const [tab, setTab] = useState<TabKey>('weddings');
  const load = useCallback(async () => {
    try { setD(await api<OrgData>('/org', { member: true })); setLoadErr(''); }
    catch (e: any) { if (e.status === 401) { member.clear(); setSignedIn(false); } else setLoadErr(e.message); }
  }, []);
  useEffect(() => { member.close(); if (signedIn) load(); }, [signedIn, load]); // back on /pro: this tab is no longer inside a wedding

  if (!signedIn) return <ProSignIn done={() => setSignedIn(true)} />;
  const signOut = <button className="btn ghost small" onClick={() => { member.clear(); setD(null); setSignedIn(false); }}>Sign out</button>;
  if (!d) return <><Nav right={signOut} /><main><section className="screen">{loadErr
    ? <><p className="note bad">{loadErr}</p><div><button className="btn" onClick={load}>Try again</button></div></>
    : <p className="note">Loading your business…</p>}</section></main></>;

  const owner = d.me.role === 'owner', tabs: TabKey[] = owner ? ['weddings', 'plans', 'brand', 'team', 'billing'] : ['weddings', 'plans'];
  const t = tabs.includes(tab) ? tab : 'weddings';
  return (
    <>
      <Nav right={signOut} />
      <main><section className="screen" style={{ gap: 24 }}>
        <div style={{ display: 'grid', gap: 8 }}>
          <span className="eyebrow">{d.org.kind === 'venue' ? 'Venue plan' : 'Planner plan'} · {d.me.name}</span>
          <h1 className="h-lg">{d.org.name}</h1>
        </div>
        <PlanNote d={d} openBilling={() => setTab('billing')} />
        <div className="btns" role="tablist" aria-label="Business sections">
          {tabs.map(k => <button key={k} role="tab" className="chip" aria-selected={t === k} aria-pressed={t === k} onClick={() => setTab(k)}>{LABEL[k]}</button>)}
        </div>
        {t === 'weddings' && <Weddings d={d} reload={load} />}
        {t === 'plans' && <Plans d={d} reload={load} />}
        {t === 'brand' && <Brand d={d} reload={load} />}
        {t === 'team' && <Team d={d} reload={load} />}
        {t === 'billing' && <Billing d={d} />}
      </section></main>
    </>
  );
}

function PlanNote({ d, openBilling }: { d: OrgData; openBilling: () => void }) {
  const s = d.org.sub_status, owner = d.me.role === 'owner';
  const text = s === 'trial' ? 'Free trial: set up one wedding before you subscribe. We check every new business and unlock it, usually within one working day.'
    : s === 'past_due' ? (owner ? 'Your last payment failed. Update your card in Billing so your brand stays on your weddings.' : 'The last payment failed. Ask the account owner to update the card so your brand stays on your weddings.')
    : s === 'canceled' ? 'Your plan has ended. Weddings in their final week still run. ' + (owner ? 'Resubscribe to invite couples again.' : 'The account owner can resubscribe to invite couples again.') : '';
  if (!text) return null;
  return <div className={s === 'trial' ? 'card' : 'warn'} role="note"><p style={{ margin: 0 }}>{text}</p>{owner && <div><button className="link" onClick={openBilling}>Open Billing</button></div>}</div>;
}

// ---- sign in, sign up, forgot ----
function ProSignIn({ done }: { done: () => void }) {
  const [mode, setMode] = useState<'in' | 'new' | 'forgot'>(() => new URLSearchParams(location.search).has('start') ? 'new' : 'in');
  const [code, setCode] = useState(''), [codeErr, setCodeErr] = useState('');
  const [f, setF] = useState({ name: '', kind: 'planner' as 'planner' | 'venue', owner: '', email: '' }), [token, setToken] = useState('');
  const [sent, setSent] = useState(''), [busy, run] = useBusy();
  const signIn = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      member.set(code.toUpperCase().replace(/[\s-]/g, ''));
      try { await api('/org/session', { method: 'POST', member: true }); done(); } catch (x) { member.clear(); setCodeErr((x as Error).message); }
    });
  };
  const create = (e: FormEvent) => {
    e.preventDefault();
    if (!f.name.trim()) return toast('Enter your business name.');
    if (!/^\S+@\S+\.\S+$/.test(f.email)) return toast('Enter an email we can send your code to.');
    if (!token) return toast("Confirm you're human first.");
    run(async () => {
      try { const r = await api('/orgs', { body: { ...f, turnstile: token } }); setSent(r.email_sent ? `We sent your sign-in code to ${f.email}.` : `We couldn't email ${f.email}. Write to ${SUPPORT} and we'll sort it out.`); setMode('in'); }
      catch (x) { err(x); setToken(''); window.turnstile?.reset(); }
    });
  };
  const forgot = (e: FormEvent) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(f.email)) return toast('Enter the email on your team account.');
    run(async () => { try { await api('/org/recover', { body: { email: f.email } }); setSent('If that email is on a business team, we sent a sign-in link. It works once and expires in 1 hour.'); setMode('in'); } catch (x) { err(x); } });
  };
  return (
    <>
      <Nav />
      <main><section className="screen"><div className="narrow" style={{ display: 'grid', gap: 28 }}>
        <div style={{ display: 'grid', gap: 12 }}>
          <span className="eyebrow">Planners and venues</span>
          <h1 className="h-lg">{mode === 'new' ? 'Start a business account.' : mode === 'forgot' ? 'Get a new code.' : 'Sign in to your business.'}</h1>
          {mode === 'new' && <p className="sub">Run one wedding free. Then Planner is $119 a month and Venue $249 a month. <a className="link" href="/sample-venue">See what you get</a></p>}
        </div>
        {sent && <p className="note" role="status">{sent}</p>}
        {mode === 'in' && <form className="stack" onSubmit={signIn} noValidate>
          <Field id="proCode" label="Your team code" autoComplete="off" placeholder="XXXX-XXXX-XXXX" value={code} error={codeErr} style={{ letterSpacing: '.1em', textTransform: 'uppercase' }} onChange={e => { setCode(e.target.value); setCodeErr(''); }} hint="Twelve characters, from your email. Couples sign in at /admin instead." />
          <button className="btn block" disabled={busy}>{busy ? 'Checking…' : 'Open business dashboard'}</button>
        </form>}
        {mode === 'new' && <form className="stack" onSubmit={create} noValidate>
          <Field id="orgName" label="Business name" maxLength={60} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
          <div className="seg" role="radiogroup" aria-label="Business type">
            {(['planner', 'venue'] as const).map(k => <button key={k} type="button" role="radio" aria-checked={f.kind === k} onClick={() => setF({ ...f, kind: k })}>{k === 'planner' ? 'Planner' : 'Venue or hotel'}</button>)}
          </div>
          <Field id="orgOwner" label="Your name" maxLength={60} value={f.owner} onChange={e => setF({ ...f, owner: e.target.value })} />
          <Field id="orgEmail" label="Email for your code" type="email" autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
          <Turnstile onToken={setToken} />
          <button className="btn block" disabled={busy}>{busy ? 'Creating…' : 'Create business account'}</button>
        </form>}
        {mode === 'forgot' && <form className="stack" onSubmit={forgot} noValidate>
          <Field id="proForgot" label="Your email" type="email" autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
          <button className="btn block" disabled={busy}>Email me a new code</button>
        </form>}
        <div className="btns">
          {mode !== 'in' && <button className="link" onClick={() => setMode('in')}>I have a code</button>}
          {mode !== 'new' && <button className="link" onClick={() => setMode('new')}>Start a business account</button>}
          {mode !== 'forgot' && <button className="link" onClick={() => setMode('forgot')}>Forgot your code?</button>}
        </div>
      </div></section></main>
    </>
  );
}

// ---- weddings: list, invite, join code ----
function Weddings({ d, reload }: { d: OrgData; reload: () => Promise<unknown> }) {
  const u = d.usage, per = { trial: 'on your free trial', upcoming: 'upcoming', year: 'this year' }[u.per];
  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <section className="card stack" aria-labelledby="w-h">
        <span className="home-top"><h2 id="w-h" className="eyebrow">All weddings</h2><span className="note">{u.n} of {u.limit} {per}</span></span>
        {d.weddings.length ? <div className="home-rows">{d.weddings.map(w => <WeddingRow key={w.id} w={w} reload={reload} />)}</div>
          : <p className="note">No weddings yet. Invite a couple below, or give them a join code.</p>}
      </section>
      <Invite d={d} reload={reload} />
      <JoinCode />
    </div>
  );
}

function WeddingRow({ w, reload }: { w: Wedding; reload: () => Promise<unknown> }) {
  const [resend, setResend] = useState(false), [email, setEmail] = useState(''), [busy, run] = useBusy();
  const flags = [w.plan === 'full' ? 'Full wedding' : 'Locked until unlocked', w.hub_published ? 'Guest page out' : 'Guest page not out', w.signed_in ? 'Couple signed in' : 'Couple not signed in yet', w.shifted_min > 0 && `Running ${w.shifted_min} min late`].filter(Boolean);
  return (
    <div className="home-row split" style={{ alignItems: 'start', flexWrap: 'wrap', gap: 8 }}>
      <span style={{ display: 'grid', gap: 2 }}>
        <b>{w.names}</b>
        <span className="note">{longDate(w.date)}{w.venue ? ` · ${w.venue}` : ''}</span>
        <span className="note">{flags.join(' · ')}</span>
        {resend && <form className="btns" onSubmit={e => { e.preventDefault(); run(async () => { try { const r = await api(`/org/weddings/${w.id}/resend`, { body: { email }, member: true }); toast(r.email_sent ? 'Invite sent again' : "Couldn't send that email"); setResend(false); await reload(); } catch (x) { err(x); } }); }}>
          <input aria-label={`Couple's email for ${w.names}`} type="email" placeholder="Couple's email" value={email} onChange={e => setEmail(e.target.value)} />
          <button className="btn small" disabled={busy}>Send</button>
        </form>}
      </span>
      <span className="btns">
        {!w.signed_in && !resend && <button className="btn ghost small" onClick={() => setResend(true)}>Resend invite</button>}
        {w.can_open ? <button className="btn small" onClick={() => openWedding(w.id)}>Open</button> : <span className="note">Closed</span>}
      </span>
    </div>
  );
}

function Invite({ d, reload }: { d: OrgData; reload: () => Promise<unknown> }) {
  const [f, setF] = useState({ names: '', date: '', email: '', template_id: d.templates[0]?.id ?? '' }), [busy, run] = useBusy();
  useEffect(() => { if (!f.template_id && d.templates[0]) setF(x => ({ ...x, template_id: d.templates[0].id })); }, [d.templates, f.template_id]);
  const send = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      try {
        const r = await api('/org/invite', { body: f, member: true });
        toast(r.email_sent ? `Invite sent to ${f.email}` : `Wedding made, but we couldn't email ${f.email}. Use Resend invite.`);
        setF({ ...f, names: '', date: '', email: '' }); await reload();
      } catch (x) { err(x); }
    });
  };
  if (!d.templates.length) return <section className="card stack"><span className="eyebrow">Invite a couple</span><p className="note" style={{ margin: 0 }}>Make a house plan first. Every couple you invite starts from a copy of one.</p></section>;
  return (
    <form className="card stack" onSubmit={send} aria-labelledby="inv-h">
      <h2 id="inv-h" className="eyebrow">Invite a couple</h2>
      <p className="note" style={{ margin: 0 }}>They get their own sign-in code and the Full wedding, starting from your house plan. They never pay.</p>
      <Field id="invNames" label="Couple's names" maxLength={80} value={f.names} onChange={e => setF({ ...f, names: e.target.value })} />
      <Field id="invDate" label="Wedding date" type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} />
      <Field id="invEmail" label="Couple's email" type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
      <div className="field"><label htmlFor="invTpl">Start from</label>
        <select id="invTpl" value={f.template_id} onChange={e => setF({ ...f, template_id: e.target.value })}>{d.templates.map(t => <option key={t.id} value={t.id}>{tplLabel(t.names)}</option>)}</select></div>
      <div><button className="btn small" disabled={busy}>{busy ? 'Sending…' : 'Send invite'}</button></div>
    </form>
  );
}

function JoinCode() {
  const [c, setC] = useState<{ code: string; expires_at: number } | null>(null), [busy, run] = useBusy();
  return (
    <section className="card stack" aria-labelledby="join-h">
      <h2 id="join-h" className="eyebrow">Couple already on Toast Roll?</h2>
      <p className="note" style={{ margin: 0 }}>Give them a join code. They enter it in their Settings and their wedding appears here. One use, valid 7 days.</p>
      {c ? <div className="codebox"><span className="big">{c.code}</span><span className="cap">Valid until {longDate(c.expires_at)}</span></div>
        : <div><button className="btn ghost small" disabled={busy} onClick={() => run(async () => { try { setC(await api('/org/joins', { method: 'POST', member: true })); } catch (x) { err(x); } })}>Make a join code</button></div>}
    </section>
  );
}

// ---- house plans: hidden template weddings edited in the normal day plan editor ----
function Plans({ d, reload }: { d: OrgData; reload: () => Promise<unknown> }) {
  const [label, setLabel] = useState(''), [del, setDel] = useState(''), [busy, run] = useBusy();
  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <section className="card stack" aria-labelledby="p-h">
        <h2 id="p-h" className="eyebrow">Your house plans</h2>
        <p className="note" style={{ margin: 0 }}>Your usual day: timeline, places and rain plan, suppliers, rules, and the guest page text for what to wear and where to stay. Make one per venue you work at. Changing a couple's copy never changes yours.</p>
        {d.templates.length ? <div className="home-rows">{d.templates.map(t => (
          <div key={t.id} className="home-row split" style={{ flexWrap: 'wrap', gap: 8 }}>
            <b>{tplLabel(t.names)}</b>
            <span className="btns">{del === t.id ? <>
              <span className="note">Delete this house plan? Weddings made from it keep their copy.</span>
              <button className="btn small" disabled={busy} onClick={() => run(async () => { try { await api('/org/templates/' + t.id, { method: 'DELETE', member: true }); setDel(''); await reload(); } catch (x) { err(x); } })}>Delete</button>
              <button className="btn ghost small" onClick={() => setDel('')}>Cancel</button>
            </> : <>
              <button className="btn ghost small" onClick={() => setDel(t.id)}>Delete</button>
              <button className="btn small" onClick={() => openWedding(t.id)}>Edit</button>
            </>}</span>
          </div>))}</div> : <p className="note">No house plans yet.</p>}
      </section>
      <form className="card stack" onSubmit={e => { e.preventDefault(); run(async () => { try { const r = await api('/org/templates', { body: { label }, member: true }); setLabel(''); await reload(); openWedding(r.id); } catch (x) { err(x); } }); }}>
        <Field id="tplLabel" label="New house plan name" placeholder="e.g. Cliff garden, or Villa Damar" maxLength={40} value={label} onChange={e => setLabel(e.target.value)} />
        <div><button className="btn small" disabled={busy || !label.trim()}>Make and edit</button></div>
      </form>
    </div>
  );
}

// ---- brand (owner) ----
function Brand({ d, reload }: { d: OrgData; reload: () => Promise<unknown> }) {
  const o = d.org, [name, setName] = useState(o.name), [busy, run] = useBusy(), [view, setView] = useState(0);
  const color = o.color ?? '#2c2c26'; // --carbon, the default bar
  const patch = (body: object) => run(async () => { try { await api('/org', { method: 'PATCH', body, member: true }); await reload(); toast('Saved'); } catch (x) { err(x); } });
  const logo = (file: File | undefined) => file && run(async () => {
    try { await api('/org/logo', { method: 'PUT', raw: file, member: true, headers: { 'content-type': file.type } }); await reload(); toast('Logo saved'); } catch (x) { err(x); }
  });
  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <section className="card stack" aria-label="Brand preview">
        <span className="eyebrow">{SCREENS[view][0]} · what guests and suppliers see</span>
        <div className="btns" role="group" aria-label="Preview screen">{SCREENS.map(([t], i) => <button key={t} type="button" className="chip" aria-pressed={i === view} onClick={() => setView(i)}>{t}</button>)}</div>
        <BrandPhone word={o.word} name={o.name} color={color} fg={onColor(color)} wl={o.white_label} view={view} setView={setView} where={d.org.kind === 'venue' ? o.name : 'Your venue'} stay="Rooms nearby: see the list from the couple." place="Ceremony" />
        {o.logo_url && <span className="note">Your logo <img src={o.logo_url} alt="" style={{ height: 20, width: 'auto', verticalAlign: 'middle', borderRadius: 3, background: '#fff' }} /> shows in the bar on the real pages.</span>}
        <span className="note">{o.white_label ? 'White label is on: "Made with Toast Roll" is hidden on guest and supplier pages.' : 'Guest and supplier pages end with "Made with Toast Roll".'}</span>
      </section>
      <form className="card stack" onSubmit={e => { e.preventDefault(); patch({ name }); }}>
        <Field id="bName" label="Business name" maxLength={60} value={name} onChange={e => setName(e.target.value)} />
        <div><button className="btn small" disabled={busy || name === o.name}>Save name</button></div>
      </form>
      <section className="card stack">
        <span className="eyebrow">Shown as</span>
        <div className="seg" role="radiogroup" aria-label="Wording">{d.words.map(w => <button key={w} type="button" role="radio" aria-checked={o.word === w} disabled={busy} onClick={() => patch({ word: w })}>{w}</button>)}</div>
        <span className="eyebrow">Colour</span>
        <div className="btns" role="radiogroup" aria-label="Colour">
          <button type="button" role="radio" aria-checked={!o.color} className="chip" aria-pressed={!o.color} disabled={busy} onClick={() => patch({ color: null })}>Default</button>
          {d.colors.map(c => <button key={c} type="button" role="radio" aria-checked={o.color === c} aria-label={'Colour ' + c} disabled={busy} onClick={() => patch({ color: c })}
            style={{ width: 44, height: 44, borderRadius: 6, background: c, border: o.color === c ? '3px solid var(--ink)' : '1px solid var(--ash)', cursor: 'pointer' }} />)}
        </div>
        <label className="switch"><input type="checkbox" checked={o.white_label} disabled={busy} onChange={e => patch({ white_label: e.target.checked })} /> White label: take "Made with Toast Roll" off guest and supplier pages</label>
      </section>
      <section className="card stack">
        <label className="eyebrow" htmlFor="bLogo">Logo</label>
        <input id="bLogo" type="file" accept="image/png,image/jpeg" disabled={busy} onChange={e => { logo(e.target.files?.[0]); e.target.value = ''; /* so the same file can be picked again */ }} />
        <span className="hint">PNG or JPEG, up to 500 KB and 1024 by 1024 pixels.</span>
      </section>
    </div>
  );
}

// ---- team (owner) ----
function Team({ d, reload }: { d: OrgData; reload: () => Promise<unknown> }) {
  const [f, setF] = useState({ name: '', email: '' }), [del, setDel] = useState(''), [busy, run] = useBusy();
  const staff = d.members.filter(m => m.role !== 'owner').length;
  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <section className="card stack" aria-labelledby="t-h">
        <span className="home-top"><h2 id="t-h" className="eyebrow">Your team</h2><span className="note">{staff} of {d.staff_limit} staff</span></span>
        <div className="home-rows">{d.members.map(m => (
          <div key={m.id} className="home-row split" style={{ flexWrap: 'wrap', gap: 8 }}>
            <span><b>{m.name}</b> <span className="note">· {m.role === 'owner' ? 'Owner: billing, brand, team' : 'Staff: all weddings'} · {m.email}</span></span>
            {m.role !== 'owner' && (del === m.id ? <span className="btns">
              <button className="btn small" disabled={busy} onClick={() => run(async () => { try { await api('/org/members/' + m.id, { method: 'DELETE', member: true }); setDel(''); await reload(); } catch (x) { err(x); } })}>Remove</button>
              <button className="btn ghost small" onClick={() => setDel('')}>Cancel</button>
            </span> : <button className="btn ghost small" onClick={() => setDel(m.id)}>Remove</button>)}
          </div>))}</div>
        <p className="note" style={{ margin: 0 }}>Staff see every wedding and can run the day. They can't change billing, the brand or the team. Removing someone signs them out at once.</p>
      </section>
      <form className="card stack" onSubmit={e => { e.preventDefault(); run(async () => { try { const r = await api('/org/members', { body: f, member: true }); toast(r.email_sent ? `Code sent to ${f.email}` : `Added, but we couldn't email ${f.email}`); setF({ name: '', email: '' }); await reload(); } catch (x) { err(x); } }); }}>
        <span className="eyebrow">Add staff</span>
        <Field id="tName" label="Name" maxLength={60} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
        <Field id="tEmail" label="Email for their own code" type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
        <div><button className="btn small" disabled={busy || staff >= d.staff_limit}>Add and email their code</button></div>
      </form>
    </div>
  );
}

// ---- billing (owner): Stripe Checkout to start, the Stripe portal to change or cancel ----
function Billing({ d }: { d: OrgData }) {
  const [busy, run] = useBusy(), s = d.org.sub_status;
  const goTo = (path: string, body: object = {}) => run(async () => { try { location.href = (await api<{ url: string }>(path, { body, member: true })).url; } catch (x) { err(x); } });
  const status = { trial: 'Free trial', active: 'Active', past_due: 'Payment failed', canceled: 'Ended' }[s];
  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <section className="card stack">
        <span className="home-top"><span className="eyebrow">Your plan</span><span className="tag">{status}</span></span>
        {s === 'active' || s === 'past_due'
          ? <><p className="note" style={{ margin: 0 }}>Change your card, switch plan, see invoices or cancel in the billing portal.</p>
            <div><button className="btn small" disabled={busy} onClick={() => goTo('/org/portal')}>Manage billing</button></div></>
          : <div className="split">
            {(['planner', 'venue'] as const).map(k => (
              <div key={k} className="card stack" style={{ boxShadow: 'none' }}>
                <span className="eyebrow">{k === 'planner' ? 'Planner' : 'Venue or hotel'}</span>
                <span className="h-md">${k === 'planner' ? 119 : 249} / month</span>
                <span className="note">{k === 'planner' ? 'Up to 15 upcoming weddings, 2 staff, your brand and white label.' : '50 weddings a year, 5 staff, your brand and white label, priority support.'}</span>
                <div><button className={k === d.org.kind ? 'btn small' : 'btn ghost small'} disabled={busy} onClick={() => goTo('/org/checkout', { kind: k })}>Subscribe</button></div>
              </div>))}
          </div>}
        <p className="note" style={{ margin: 0 }}>Monthly, cancel any time. Couples you invite get the Full wedding free. If you stop, weddings in their final week still run and your brand comes off. Questions: {SUPPORT}</p>
      </section>
      <p className="note">Your sign-in code: <span className="code-inline">{fmtAdmin(member.get())}</span></p>
    </div>
  );
}
