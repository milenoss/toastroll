import { useEffect, useRef, useState, type ReactNode } from 'react';
import QRCodeStyling from 'qr-code-styling';
import type { Brand } from './brand';

export function go(path: string) {
  if (path === '/' || path.startsWith('/#') || path.startsWith('/sample-dashboard')) return location.assign(path); // the homepage and the sample dashboard are their own documents (src/home, src/dash)
  history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate'));
  const id = path.split('#')[1];
  setTimeout(() => id ? document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }) : scrollTo(0, 0), 50);
}
export function Link({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  return <a href={to} className={className} onClick={e => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(to); }}>{children}</a>;
}

// Phone browsers return from print() before printing, so the sheet choice and @page size
// must stay until 'afterprint', not be undone on the next line.
// iPhone browsers other than Safari (Chrome, Firefox, Edge, in-app) ignore print(), so the
// sheet stays chosen and we point to the browser's own Share → Print instead.
const noPrint = () => /iPhone|iPad|iPod/.test(navigator.userAgent) && (/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent) || !/Version\/[\d.]+.*Safari/.test(navigator.userAgent));
// Saved tool settings, trusting a field only when its type matches the default (old or hand-edited data can't crash a tool).
export function loadSaved<T extends object>(key: string, start: T): T {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}');
    const out = { ...start };
    for (const k of Object.keys(start) as (keyof T)[]) if (saved && typeof saved[k] === typeof start[k]) out[k] = saved[k];
    return out;
  } catch { return start; }
}
export type Paper = 'A4' | 'letter';
// Letter where it's the norm (US, Canada, Mexico); A4 everywhere else, and when there's no navigator.
export const defaultPaper = (): Paper => { try { return /^en-(US|CA)|es-(MX|US)/.test(navigator.language) ? 'letter' : 'A4'; } catch { return 'A4'; } };
export const PaperSeg = ({ paper, setPaper }: { paper: Paper; setPaper: (p: Paper) => void }) => (
  <div className="seg" role="radiogroup" aria-label="Paper size">{(['A4', 'letter'] as const).map(p => <button key={p} type="button" role="radio" aria-checked={paper === p} onClick={() => setPaper(p)}>{p === 'A4' ? 'A4' : 'Letter'}</button>)}</div>
);
export function printSheet(kind: 'plan' | 'cards' | 'rundown' | 'qr' | 'tables' | 'places' | 'checklist' | 'speech' | 'sign', page = '') {
  const style = document.getElementById('print-page') ?? document.head.appendChild(Object.assign(document.createElement('style'), { id: 'print-page' }));
  style.textContent = page && `@page { size: ${page}; margin: 10mm; }`;
  document.body.dataset.print = kind;
  if (noPrint()) return toast('This browser can\u2019t print from a button. Tap Share, then Print (pinch out on the preview to save a PDF), or open this page in Safari.');
  addEventListener('afterprint', () => { style.remove(); delete document.body.dataset.print; }, { once: true });
  window.print();
}

let toastTimer: number | undefined;
export function toast(msg: string) { dispatchEvent(new CustomEvent('toast', { detail: msg })); }
export function Toast() {
  const [msg, setMsg] = useState('');
  useEffect(() => {
    const on = (e: Event) => { setMsg((e as CustomEvent).detail); clearTimeout(toastTimer); toastTimer = window.setTimeout(() => setMsg(''), Math.max(3000, (e as CustomEvent).detail.length * 70)); };
    addEventListener('toast', on); return () => removeEventListener('toast', on);
  }, []);
  return msg ? <div className="toast" role="status">{msg}</div> : null;
}

// The o's are drawn shapes, so the visible letters read "tastrll"; crawlers and screen readers get the real name instead.
export const Wordmark = () => <><span className="tr-wordmark" aria-hidden="true">t<span className="tr-lens" />astr<span className="tr-bubble" />ll</span><span className="sr-only">Toast Roll</span></>;

// `home`: inside the dashboard the wordmark goes to the dashboard's Home, not the marketing site
export function Nav({ right, home }: { right?: ReactNode; home?: () => void }) {
  return (
    <header className="nav"><div className="nav-in">
      {home ? <a href={location.pathname} className="mark" aria-label="Toast Roll, your wedding home" onClick={e => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); home(); }}><Wordmark /></a>
        : <Link to="/" className="mark"><Wordmark /></Link>}
      <div className="nav-links">{right ?? <>
        <Link to="/#product" className="ln">What's inside</Link>
        <Link to="/admin" className="ln keep">Sign in</Link>
        <Link to="/new" className="btn small">Start free</Link>
      </>}</div>
    </div></header>
  );
}


export const guestUrl = (code: string) => `${location.origin}/e/${code}`;
export const shortUrl = (code: string) => `${location.host}/e/${code}`;
// share sheet where the browser has one, else copy; called straight from a tap (browsers require it)
export function shareAlbum(code: string, names: string) {
  const url = guestUrl(code), copy = () => navigator.clipboard?.writeText(url).then(() => toast('Link copied'), () => toast(`The link is ${shortUrl(code)}`)) ?? toast(`The link is ${shortUrl(code)}`);
  if (!navigator.share) return copy();
  navigator.share({ title: `${names} · photo album`, url }).catch(e => { if ((e as Error).name !== 'AbortError') copy(); });
}
const initials = (names: string) => names.split(/\s*(?:&|and|\+)\s*/i).map(n => n.trim()[0]).filter(Boolean).slice(0, 2).join('&').toUpperCase() || 'TR';

// Monogram center: the couple's initials, rounded dots, error correction H so the logo never breaks scanning
function monogram(names: string) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><circle cx='50' cy='50' r='48' fill='#fff' stroke='#2c2c26' stroke-width='3'/><text x='50' y='62' text-anchor='middle' font-family='Georgia,serif' font-size='34' fill='#2c2c26'>${initials(names).replace('&', '&amp;')}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
// url overrides the guest link (sample cards must never point at /e/…)
export function makeQr(code: string, names: string, size = 600, url?: string) {
  return new QRCodeStyling({
    width: size, height: size, type: 'svg', data: url ?? guestUrl(code), margin: 0, image: monogram(names),
    qrOptions: { errorCorrectionLevel: 'H' },
    dotsOptions: { type: 'rounded', color: '#2c2c26' },
    cornersSquareOptions: { type: 'extra-rounded', color: '#000000' },
    cornersDotOptions: { type: 'dot', color: '#000000' },
    backgroundOptions: { color: '#ffffff' },
    imageOptions: { margin: 6, imageSize: 0.3, hideBackgroundDots: true },
  });
}
export function Qr({ code, names, size = 600, url }: { code: string; names: string; size?: number; url?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = ref.current!; el.innerHTML = ''; makeQr(code, names, size, url).append(el); }, [code, names, size, url]);
  return <div ref={ref} className="qr" aria-label={`QR code linking to ${url ? url.replace(/^https:\/\//, '') : shortUrl(code)}`} role="img" />;
}

export function TableCard({ code, names, sample, url, screen, brand }: { code: string; names: string; sample?: boolean; url?: string; screen?: boolean; brand?: Brand }) {
  return (
    <div className="tcard">
      {sample && <span className="tag sample">Sample</span>}
      <span className="names">{names}</span>
      <Qr code={code} names={names} url={url} />
      <span className="scan">{screen ? 'Scan to get your photos on the big screen' : 'Scan to share your photos'}</span>
      <span className="short">{url ? url.replace(/^https:\/\//, '').replace(/\/$/, '') : shortUrl(code)}</span>
      {brand && <span className="by">{brand.logo_url && <img src={brand.logo_url} alt="" onError={e => { e.currentTarget.hidden = true; }} />}<span>{brand.word} <b>{brand.name}</b></span></span>}
    </div>
  );
}

// Count of in-flight saves and open editors; the day poll skips while it is above zero.
export const quiet = { n: 0 };
export function useEditing(open: boolean) { useEffect(() => { if (!open) return; quiet.n++; return () => { quiet.n--; }; }, [open]); }

export function useBusy() {
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => { if (busy) return; setBusy(true); quiet.n++; try { await fn(); } finally { quiet.n--; setBusy(false); } };
  return [busy, run] as const;
}

// Trustpilot Review Collector (home page and paying couples' dashboard). The bootstrap script scans the page once,
// so a widget React mounts later is handed to it with loadFromElement.
declare global { interface Window { Trustpilot?: { loadFromElement(el: HTMLElement, force?: boolean): void } } }
export function TrustBox({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const load = () => { if (ref.current) window.Trustpilot?.loadFromElement(ref.current, true); };
    if (window.Trustpilot) { load(); return; }
    const s = document.createElement('script');
    s.src = 'https://widget.trustpilot.com/bootstrap/v5/tp.widget.bootstrap.min.js'; s.async = true; s.onload = load;
    document.head.appendChild(s);
  }, []);
  return (
    <div className="stack" style={{ gap: 8, textAlign: 'center' }}>
      <p className="note">{text}</p>
      <div ref={ref} className="trustpilot-widget" data-locale="en-GB" data-template-id="56278e9abfbbba0bdcd568bc" data-businessunit-id="6abf841145f29990a0678857" data-style-height="52px" data-style-width="100%" data-token="6c8561aa-8ded-4b1d-96a9-ab9ada6b354a">
        <a href="https://uk.trustpilot.com/review/toastroll.com" target="_blank" rel="noopener">Review us on Trustpilot</a>
      </div>
    </div>
  );
}

export const ago = (t: number) => { const m = Math.max(0, Math.round((Date.now() / 1000 - t) / 60)); return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
export const copyLink = (url: string) => navigator.clipboard?.writeText(url).then(() => toast('Link copied'), () => toast('The link is ' + url)) ?? toast('The link is ' + url);
