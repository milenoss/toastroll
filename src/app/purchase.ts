// What a Stripe return bought. Pure, so it is unit tested.
export type Intent = 'photos' | 'full' | 'upgrade';
const KEY = 'toastroll.checkout';

// set at every checkout start, read and removed once on the return
export const setIntent = (i: Intent) => { try { sessionStorage.setItem(KEY, i); } catch {} };
export const takeIntent = (): Intent => {
  let v: string | null = null;
  try { v = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); } catch {}
  return v === 'full' || v === 'upgrade' ? v : 'photos';
};

// has /checkout/confirm applied what was bought? An upgrade returns an already-paid event, so wait for the plan itself
export const applied = (intent: Intent, e: { paid_at: number | null; plan: string | null }) => !!e.paid_at && (intent === 'photos' || e.plan === 'full');

