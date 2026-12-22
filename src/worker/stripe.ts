import { type Env, type Event, now, stateOf, fail, expiryFor, hmacHex, safeEqual, sendEmail, operator, json, hourly, HttpError } from './lib';

type Session = { id: string; client_reference_id: string | null; payment_status: string; payment_intent: string | null; amount_total?: number | null; currency?: string | null; metadata?: Record<string, string> };

const STRIPE_VERSION = '2026-08-26.dahlia'; // pinned to the account version (2026-10-01)

async function stripe<T>(env: Env, path: string, form?: Record<string, string>, idempotencyKey?: string): Promise<T> {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: form ? 'POST' : 'GET',
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'stripe-version': STRIPE_VERSION,
      ...(form && { 'content-type': 'application/x-www-form-urlencoded' }), ...(idempotencyKey && { 'idempotency-key': idempotencyKey }),
    },
    body: form && new URLSearchParams(form),
  });
  if (!r.ok) throw new Error(`stripe ${path} ${r.status}`);
  return r.json() as Promise<T>;
}

export async function createCheckout(env: Env, ev: Event, plan: 'photos' | 'full' = 'photos') {
  const st = stateOf(ev);
  // unpaid buys either plan; an open paid 'photos' event may upgrade to full; anything else is already paid
  const upgrade = st === 'open' && ev.plan === 'photos' && plan === 'full';
  if (st !== 'unpaid' && !upgrade) fail(409, 'already_paid', ev.plan === 'full' ? 'Your plan is already unlocked.' : 'Your album is already open.');
  const price = upgrade ? env.STRIPE_PRICE_UPGRADE : plan === 'full' ? env.STRIPE_PRICE_FULL : env.STRIPE_PRICE;
  const meta = upgrade ? 'upgrade' : plan;
  const s = await stripe<{ url: string }>(env, 'checkout/sessions', {
    mode: 'payment',
    'line_items[0][quantity]': '1',
    'line_items[0][price]': price, // saved products: album $39 (STRIPE_PRICE), Full wedding $79, upgrade $40; live mode has its own ids
    'payment_method_types[0]': 'card', // backend M4: no delayed bank payments; Apple/Google Pay ride on card
    client_reference_id: ev.id,
    'metadata[event_id]': ev.id,
    'metadata[plan]': meta,
    'payment_intent_data[metadata][event_id]': ev.id,
    'payment_intent_data[metadata][plan]': meta,
    'payment_intent_data[description]': `Toast Roll ${upgrade ? 'upgrade' : plan === 'full' ? 'wedding plan' : 'album'}: ${ev.names}`,
    customer_email: ev.email,
    success_url: `${env.APP_URL}/admin?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.APP_URL}/admin`,
    // ponytail: no consent_collection/withdrawal waiver yet (legal deferred); needs a Terms URL in the Stripe dashboard first
  }, `checkout-${ev.id}-${meta}-${Math.floor(Date.now() / 600_000)}`); // a double tap within 10 min reuses the same session
  return s.url;
}

// ---- business plans: monthly subscriptions ----
export async function createOrgCheckout(env: Env, org: { id: string; email: string; stripe_customer: string | null }, price: string, kind: string) {
  const s = await stripe<{ url: string }>(env, 'checkout/sessions', {
    mode: 'subscription',
    'line_items[0][quantity]': '1',
    'line_items[0][price]': price,
    client_reference_id: org.id,
    'subscription_data[metadata][org_id]': org.id, // lets subscription events find the org before the checkout event has linked the customer
    ...(org.stripe_customer ? { customer: org.stripe_customer } : { customer_email: org.email }),
    success_url: `${env.APP_URL}/pro?billing=done`,
    cancel_url: `${env.APP_URL}/pro`,
  }, `org-checkout-${org.id}-${kind}-${Math.floor(Date.now() / 600_000)}`);
  return s.url;
}
export async function orgPortal(env: Env, customer: string) {
  return (await stripe<{ url: string }>(env, 'billing_portal/sessions', { customer, return_url: `${env.APP_URL}/pro` })).url;
}

const SUB_STATUS: Record<string, 'active' | 'past_due' | 'canceled'> = { active: 'active', trialing: 'active', past_due: 'past_due', unpaid: 'past_due', canceled: 'canceled', incomplete_expired: 'canceled', paused: 'canceled' };
type Sub = { id: string; status: string; customer: string; items?: { data?: { price?: { id?: string } }[] } };

// each event updates the org only if it is not older than the last one applied, so a late "updated" cannot undo a "deleted"
async function orgEvent(env: Env, evt: { type: string; created?: number; data: { object: any } }) {
  const o = evt.data.object, at = evt.created ?? now();
  let status: string | undefined, sub: Sub | undefined, customer: string | null = o.customer ?? null;
  if (evt.type === 'checkout.session.completed') {
    if (!['paid', 'no_payment_required'].includes(o.payment_status) || !o.subscription) return;
    sub = await stripe<Sub>(env, `subscriptions/${encodeURIComponent(o.subscription)}`); // the price (so the kind) is not on the session
    status = SUB_STATUS[sub.status];
  } else if (evt.type.startsWith('customer.subscription.')) { sub = o; status = SUB_STATUS[o.status]; }
  else if (evt.type === 'invoice.paid') status = 'active';
  else if (evt.type === 'invoice.payment_failed') status = 'past_due';
  if (!status) return; // incomplete, or an event we don't use
  const orgId = evt.type === 'checkout.session.completed' ? o.client_reference_id : o.metadata?.org_id ?? null;
  const org = await env.DB.prepare('SELECT id, email, stripe_sub, sub_status FROM orgs WHERE id=?1 OR (?2 IS NOT NULL AND stripe_customer=?2)').bind(orgId, customer).first<{ id: string; email: string; stripe_sub: string | null; sub_status: string }>();
  if (!org) { console.log(JSON.stringify({ stripe_org_unknown: evt.type, customer })); return; }
  // only the subscription the latest checkout made counts: an older one ending must not cancel the org
  if (evt.type.startsWith('customer.subscription.') && org.stripe_sub && o.id !== org.stripe_sub) return;
  // the same for a bill: one from an older subscription, or any bill once cancelled (a final invoice), never changes the status
  const invSub = o.subscription ?? o.parent?.subscription_details?.subscription;
  if (evt.type.startsWith('invoice.') && (org.sub_status === 'canceled' || (invSub && org.stripe_sub && invSub !== org.stripe_sub))) return;
  const price = sub?.items?.data?.[0]?.price?.id, kind = price && price === env.STRIPE_PRICE_PLANNER ? 'planner' : price && price === env.STRIPE_PRICE_VENUE ? 'venue' : null;
  if (price && !kind) console.log(JSON.stringify({ stripe_price_unknown: price }));
  const r = await env.DB.prepare(`UPDATE orgs SET sub_status=?3, kind=COALESCE(?4, kind), stripe_customer=COALESCE(stripe_customer, ?5), stripe_sub=CASE WHEN ?7 THEN ?6 ELSE COALESCE(stripe_sub, ?6) END,
    past_due_at=CASE WHEN ?3='past_due' THEN COALESCE(past_due_at, ?2) WHEN ?3='active' THEN NULL ELSE past_due_at END, stripe_at=?2 WHERE id=?1 AND stripe_at<=?2`)
    .bind(org.id, at, status, kind, customer, sub?.id ?? null, evt.type === 'checkout.session.completed' ? 1 : 0).run();
  if (evt.type === 'invoice.payment_failed' && r.meta.changes)
    await sendEmail(env, org.email, 'Your Toast Roll payment failed', 'We could not take your latest Toast Roll payment. Update your card in Billing to keep your plan running.', { url: `${env.APP_URL}/pro`, label: 'Open billing' });
}

export const retrieveSession = (env: Env, id: string) => stripe<Session>(env, `checkout/sessions/${encodeURIComponent(id)}`);

// backend §6.2: idempotent, refund-aware, bound to the right event
export async function unlock(env: Env, ev: Event, s: Session) {
  if (s.client_reference_id !== ev.id || s.payment_status !== 'paid' || !s.payment_intent) return false;
  const t = now();
  const full = s.metadata?.plan === 'full';
  let changed = 0;
  if (s.metadata?.plan === 'upgrade') { // writes upgrade_pi only: paid_at, expiry and the album's PI stay as they were
    changed = (await env.DB.prepare("UPDATE events SET plan='full', upgrade_pi=?1 WHERE id=?2 AND plan='photos' AND instr(' ' || COALESCE(refunded_upgrade_pi, '') || ' ', ' ' || ?1 || ' ') = 0").bind(s.payment_intent, ev.id).run()).meta.changes;
    // paid but nothing unlocked: re-read, since ev may be stale (the webhook applied or a refund landed meanwhile); otherwise the owner must refund
    const cur = changed ? null : await env.DB.prepare('SELECT plan, upgrade_pi, refunded_upgrade_pi FROM events WHERE id=?').bind(ev.id).first<{ plan: string | null; upgrade_pi: string | null; refunded_upgrade_pi: string | null }>();
    if (cur && cur.upgrade_pi !== s.payment_intent && !(cur.refunded_upgrade_pi ?? '').split(' ').includes(s.payment_intent)) {
      try { await operator(env, 'Upgrade not applied', `${ev.names} paid an upgrade (${s.payment_intent}) on event ${ev.id} but it was not applied (plan: ${cur.plan}). Refund it.`); } catch (e) { console.log(JSON.stringify({ owner_alert_failed: String(e).slice(0, 120) })); }
    }
    if (changed) {
      await sendEmail(env, ev.email, 'Your Toast Roll wedding plan is unlocked', `The wedding day planner for ${ev.names} is unlocked. Open your dashboard to start.`);
      try { await operator(env, `Upgrade: ${ev.names}`, `${ev.names} upgraded to the full plan. Wedding ${ev.date}. Event ${ev.id}.`); } catch (e) { console.log(JSON.stringify({ owner_alert_failed: String(e).slice(0, 120) })); }
    }
    return changed > 0;
  }
  try {
    const r = await env.DB.prepare(`UPDATE events SET paid_at=?1, expires_at=?2, stripe_payment_intent=?3, plan=?5
      WHERE id=?4 AND paid_at IS NULL AND instr(' ' || COALESCE(refunded_pi, '') || ' ', ' ' || ?3 || ' ') = 0`)
      .bind(t, expiryFor(t, ev.date), s.payment_intent, ev.id, full ? 'full' : 'photos').run();
    changed = r.meta.changes;
  } catch (e) {
    console.log(JSON.stringify({ unlock_conflict: ev.id, err: String(e).slice(0, 120) })); // UNIQUE on the PI: already applied elsewhere
    return false;
  }
  if (changed) await sendEmail(env, ev.email, full ? 'Your Toast Roll wedding plan is unlocked' : 'Your Toast Roll album is open',
    full ? `Your wedding plan for ${ev.names} is unlocked. Print your table cards and build your day plan from your dashboard.` : `Your photo album for ${ev.names} is open. Print your table cards from your dashboard.`);
  if (changed) { // owner alert; never fails the payment
    const paid = s.amount_total ? ` ${(s.amount_total / 100).toFixed(2)} ${(s.currency || '').toUpperCase()}` : '';
    try { await operator(env, `New ${full ? 'wedding plan' : 'album'}: ${ev.names}`, `${ev.names} paid${paid}. Wedding ${ev.date}. Event ${ev.id}.`); } catch (e) { console.log(JSON.stringify({ owner_alert_failed: String(e).slice(0, 120) })); }
  }
  else if (ev.paid_at && ev.stripe_payment_intent !== s.payment_intent)
    await operator(env, 'Double payment', `Event ${ev.id} was already unlocked or paid (${ev.stripe_payment_intent ?? 'free unlock'}); payment ${s.payment_intent} was not applied. Email them before deciding: a refund costs the Stripe fee.`);
  return changed > 0;
}

export async function verifyStripe(secret: string, raw: string, header: string | null, tolerance = 300) {
  if (!header) return false;
  const kv = header.split(',').map(p => p.split('='));
  const t = kv.find(([k]) => k === 't')?.[1];
  if (!t || Math.abs(now() - Number(t)) > tolerance) return false;
  const expected = await hmacHex(secret, `${t}.${raw}`);
  return kv.some(([k, v]) => k === 'v1' && !!v && safeEqual(v, expected));
}

export async function webhook(req: Request, env: Env) {
  const raw = await req.text();
  if (!await verifyStripe(env.STRIPE_WEBHOOK_SECRET, raw, req.headers.get('stripe-signature'))) {
    // at most 3 alerts an hour: anyone can post junk here, and every alert is an email
    try { await hourly(env, 'webhook-fail', 3); await operator(env, 'Webhook signature failed', new Date().toISOString()); }
    catch (e) { if (!(e instanceof HttpError)) throw e; console.log(JSON.stringify({ webhook_bad_signature: true })); }
    return new Response('bad signature', { status: 400 });
  }
  const evt = JSON.parse(raw) as { type: string; created?: number; data: { object: any } };
  const o = evt.data.object;
  // business subscriptions branch first; a one-time payment (no mode, or mode=payment) keeps the path below untouched
  if (evt.type.startsWith('customer.subscription.') || evt.type.startsWith('invoice.') || (evt.type === 'checkout.session.completed' && o.mode === 'subscription')) {
    await orgEvent(env, evt);
    return json({ received: true });
  }
  if (evt.type === 'checkout.session.completed' && o.payment_status === 'paid') {
    const ev = await env.DB.prepare('SELECT * FROM events WHERE id=?').bind(o.client_reference_id).first<Event>();
    if (ev) await unlock(env, ev, o);
  } else if (evt.type === 'charge.refunded' && o.amount_refunded === o.amount && o.payment_intent) {
    // backend M3/M10: relock only if no photo ever arrived, in one statement
    const r = await env.DB.prepare(`UPDATE events SET refunded_pi=TRIM(COALESCE(refunded_pi, '') || ' ' || stripe_payment_intent), stripe_payment_intent=NULL, paid_at=NULL, expires_at=NULL, plan=NULL
      WHERE stripe_payment_intent=? AND first_photo_at IS NULL`).bind(o.payment_intent).run();
    // a refunded upgrade falls back to photos (NULL if the album itself was relocked meanwhile)
    const u = await env.DB.prepare(`UPDATE events SET plan=CASE WHEN paid_at IS NOT NULL THEN 'photos' END, refunded_upgrade_pi=TRIM(COALESCE(refunded_upgrade_pi, '') || ' ' || upgrade_pi), upgrade_pi=NULL WHERE upgrade_pi=?`).bind(o.payment_intent).run();
    console.log(JSON.stringify({ refund: o.payment_intent, relocked: r.meta.changes, downgraded: u.meta.changes }));
  } else if (evt.type === 'charge.dispute.created' && o.payment_intent) {
    await env.DB.prepare('UPDATE events SET frozen_at=?1 WHERE (stripe_payment_intent=?2 OR upgrade_pi=?2) AND frozen_at IS NULL').bind(now(), o.payment_intent).run();
    await operator(env, 'Dispute opened', `Payment ${o.payment_intent} disputed; uploads paused.`);
  } else if (evt.type === 'charge.dispute.closed' && o.payment_intent) {
    // won: open the album again. Lost: Stripe sends no refund event, so the album ends as if expired (30 days to download, then the usual deletion)
    if (o.status === 'won') await env.DB.prepare('UPDATE events SET frozen_at=NULL WHERE stripe_payment_intent=?1 OR upgrade_pi=?1').bind(o.payment_intent).run();
    else if (o.status === 'lost') await env.DB.prepare('UPDATE events SET frozen_at=NULL, expires_at=MIN(COALESCE(expires_at, ?2), ?2) WHERE stripe_payment_intent=?1 OR upgrade_pi=?1').bind(o.payment_intent, now()).run();
    await operator(env, 'Dispute closed', `Payment ${o.payment_intent}: ${o.status}.${o.status === 'won' ? ' Uploads open again.' : ''}`);
  }
  return json({ received: true });
}
