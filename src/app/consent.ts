// Google Tag Manager, consent-gated. Nothing here runs at import time: the prerender SSR-loads the app.
const GTM = 'GTM-PHKGRXH8', KEY = 'toastroll.consent2', OLD = 'toastroll.consent'; // OLD was Meta-only: its 'yes' doesn't cover Google
let session: 'yes' | 'no' | null = null; // choice for this page load when localStorage is blocked
let loaded = false, lastSentPath = '';

// main.tsx fills this in with every public page. The homepage is its own document and must not download them all just to know its own path.
const known = new Set(['/', '/new']);
export const addPages = (paths: string[]) => { for (const p of paths) known.add(p); };
export const marketingPage = (path: string) => known.has(path);

// Pure, so it is unit tested: an old 'no' carries over, an old 'yes' asks again
export const readConsent = (now: string | null, old: string | null): 'yes' | 'no' | null =>
  now === 'yes' || now === 'no' ? now : old === 'no' ? 'no' : null;

export function consent(): 'yes' | 'no' | null {
  try { const v = readConsent(localStorage.getItem(KEY), localStorage.getItem(OLD)); if (v) return v; } catch {}
  return session;
}

export const TRACKING_COOKIE = /^(_ga|_gid|_gat|_gac_|_gcl_|_fbp|_fbc)/;

export function dropCookies() {
  const names = document.cookie.split(';').map(c => c.split('=')[0].trim()).filter(n => TRACKING_COOKIE.test(n));
  for (const c of names) for (const d of ['', `; domain=.${location.hostname.replace(/^www\./, '')}`])
    document.cookie = `${c}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${d}`;
}

export function choose(v: 'yes' | 'no') {
  session = v;
  try { localStorage.setItem(KEY, v); localStorage.removeItem(OLD); } catch {}
  if (v === 'no') { dropCookies(); if (loaded) return location.reload(); } // a 'no' after GTM loaded: only a fresh page stops its tags
  dispatchEvent(new Event('consent'));
}

export function resetConsent() {
  try { localStorage.removeItem(KEY); localStorage.removeItem(OLD); } catch {}
  dropCookies(); location.reload();
}

function push(data: Record<string, unknown>) {
  const w = window as any;
  if (!loaded) {
    loaded = true;
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
    const s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtm.js?id=' + GTM;
    document.head.appendChild(s);
  }
  w.dataLayer.push(data);
}

// no query or hash, so fbclid, utm and anything pasted never reach Google
const where = (path: string) => ({ page_location: location.origin + path, page_title: document.title });

// One page view per navigation: StrictMode re-runs and re-renders hit the same path and are skipped
export function pageView(path: string) {
  if (!marketingPage(path)) {
    lastSentPath = '';
    if (loaded) location.reload(); // unload GTM before a guest page or dashboard runs under it
    return;
  }
  if (path === lastSentPath || consent() !== 'yes') return;
  lastSentPath = path; push({ event: 'page_view_spa', ...where(path) });
}

export function track(event: 'generate_lead') {
  if (consent() === 'yes' && marketingPage(location.pathname)) push({ event, ...where(location.pathname) });
}
