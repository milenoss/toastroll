import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCodeStyling, { type Options } from 'qr-code-styling';
import { printSheet, toast, defaultPaper, PaperSeg, loadSaved, type Paper } from './ui';
import { SAMPLE_URL } from './Sample';

// /tools/wedding-qr-code-generator. Runs in the browser only:
// nothing is sent to a server, and settings (not the logo) are remembered in localStorage.

// http(s) only; "example.com/rsvp" gets https://. Returns null for anything else (javascript:, data:, mailto:…).
export function normaliseUrl(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(withScheme);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u.href : null;
  } catch { return null; }
}
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
// A rule of thumb borrowed from the WCAG 4.5:1 text ratio, not a QR standard. Dots must also be the darker colour.
export function scanRisk(fg: string, bg: string): boolean {
  const a = lum(fg), b = lum(bg);
  return a >= b || (b + 0.05) / (a + 0.05) < 4.5;
}

type Dots = 'square' | 'rounded' | 'dots' | 'classy';
type Corners = 'square' | 'rounded' | 'dot';
type Centre = 'none' | 'initials' | 'heart' | 'logo';
export type S = { url: string; dots: Dots; corners: Corners; fg: string; bg: string; clear: boolean; centre: Centre; initials: string; frame: boolean; names: string; caption: string };
export const START: S = { url: 'toastroll.com/sample-album', dots: 'rounded', corners: 'rounded', fg: '#2c2c26', bg: '#ffffff', clear: false, centre: 'initials', initials: 'T&K', frame: true, names: 'Tim & Kylie', caption: 'Scan to share your photos' };
const PRESETS: [string, string, string][] = [['Classic black', '#000000', '#ffffff'], ['Sage', '#4f5a43', '#f3f4ee'], ['Blush', '#7a3b46', '#fbf1f1'], ['Navy and gold', '#1f2a44', '#f7f0dc'], ['Champagne', '#5a4a2f', '#fbf7ee']];
const CAPTIONS = ['Scan for our wedding website', 'Scan to RSVP', 'Scan to share your photos', 'Scan for the playlist'];
const KEY = 'toastroll.qrtool';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Logo picked but none loaded (the file is never saved, so after a reload too): show the initials, not an empty middle.
export const centreImage = (s: S, logo: string) => {
  if (s.centre === 'logo' && logo) return logo;
  if (s.centre === 'none') return undefined;
  const inner = s.centre === 'heart'
    ? `<path d='M50 80 C20 60 14 42 26 32 C36 24 46 28 50 37 C54 28 64 24 74 32 C86 42 80 60 50 80Z' fill='${s.fg}'/>`
    : `<text x='50' y='61' text-anchor='middle' font-family='Georgia,serif' font-size='${s.initials.length > 4 ? 24 : 32}' fill='${s.fg}'>${esc(s.initials.slice(0, 7))}</text>`;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><circle cx='50' cy='50' r='47' fill='${s.clear ? '#ffffff' : s.bg}' stroke='${s.fg}' stroke-width='3'/>${inner}</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
};
// The quiet zone: about 4 modules for the link lengths people use here.
const options = (s: S, data: string, logo: string, size: number): Options => ({
  width: size, height: size, type: 'svg', data, margin: Math.round(size * 0.08), image: centreImage(s, logo),
  qrOptions: { errorCorrectionLevel: s.centre === 'none' ? 'M' : 'H' },
  dotsOptions: { type: s.dots, color: s.fg },
  cornersSquareOptions: { type: s.corners === 'rounded' ? 'extra-rounded' : s.corners, color: s.fg },
  cornersDotOptions: { type: s.corners === 'square' ? 'square' : 'dot', color: s.fg },
  backgroundOptions: { color: s.clear ? 'transparent' : s.bg },
  imageOptions: { margin: Math.round(size * 0.01), imageSize: 0.3, hideBackgroundDots: true },
});

// The finished design as one SVG: the code alone, or the code on a card with names, caption and the link.
export async function designSvg(s: S, data: string, logo: string): Promise<{ svg: string; w: number; h: number }> {
  const size = 1024;
  const raw = await (await new QRCodeStyling(options(s, data, logo, size)).getRawData('svg') as Blob).text();
  const inner = raw.replace(/<\?xml[^>]*\?>/, '').replace('<svg ', `<svg x="X" y="Y" `);
  if (!s.frame) return { svg: inner.replace('x="X" y="Y" ', ''), w: size, h: size };
  const pad = 72, top = s.names.trim() ? 150 : 40, bottom = 170, w = size + pad * 2, h = size + top + bottom;
  const link = data.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const card = s.clear ? '#ffffff' : s.bg;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`
    + `<rect x="4" y="4" width="${w - 8}" height="${h - 8}" rx="36" fill="${card}" stroke="${s.fg}" stroke-width="6"/>`
    + (s.names.trim() ? `<text x="${w / 2}" y="${top - 30}" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-size="78" fill="${s.fg}">${esc(s.names.trim().slice(0, 40))}</text>` : '')
    + inner.replace('x="X" y="Y"', `x="${pad}" y="${top}"`)
    + `<text x="${w / 2}" y="${top + size + 62}" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="40" letter-spacing="4" fill="${s.fg}">${esc(s.caption.trim().slice(0, 40).toUpperCase())}</text>`
    + `<text x="${w / 2}" y="${top + size + 124}" text-anchor="middle" font-family="Menlo,Consolas,monospace" font-size="${link.length > 40 ? 26 : 34}" fill="${s.fg}">${esc(link.slice(0, 60))}</text>`
    + `</svg>`;
  return { svg, w, h };
}
const save = (blob: Blob, name: string) => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};
async function toPng(svg: string, w: number, h: number): Promise<Blob> {
  const img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
  const k = 2048 / w, c = document.createElement('canvas'); c.width = 2048; c.height = Math.round(h * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
  return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('png')), 'image/png'));
}
// Logos are shrunk to 256 px on the device and never stored.
const readLogo = (f: File) => new Promise<string>((ok, no) => {
  const img = new Image(), url = URL.createObjectURL(f);
  img.onload = () => { const k = Math.min(1, 256 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url); ok(c.toDataURL('image/png')); };
  img.onerror = () => { URL.revokeObjectURL(url); no(new Error('logo')); };
  img.src = url;
});

function Seg<T extends string>({ label, value, set, items }: { label: string; value: T; set: (v: T) => void; items: [T, string][] }) {
  return <div className="qt-row"><span className="qt-l" id={`qt-${label}`}>{label}</span>
    <div className="seg" role="radiogroup" aria-labelledby={`qt-${label}`}>{items.map(([v, t]) => <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => set(v)}>{t}</button>)}</div></div>;
}

export function QrTool() {
  const [s, setS] = useState<S>(() => loadSaved(KEY, START));
  const [logo, setLogo] = useState(''), [paper, setPaper] = useState<Paper>(defaultPaper);
  const [busy, setBusy] = useState(false), [sheet, setSheet] = useState('');
  const box = useRef<HTMLDivElement>(null), qr = useRef<QRCodeStyling | null>(null);
  const set = (p: Partial<S>) => setS(x => ({ ...x, ...p }));
  const data = normaliseUrl(s.url);
  const sample = data?.replace(/\/$/, '') === SAMPLE_URL;
  const risk = scanRisk(s.fg, s.clear ? '#ffffff' : s.bg);

  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} }, [s]);
  useEffect(() => {
    if (!data || !box.current) return;
    const o = options(s, data, logo, 300);
    if (!qr.current) { qr.current = new QRCodeStyling(o); box.current.innerHTML = ''; qr.current.append(box.current); }
    else qr.current.update(o);
  }, [s, logo, data]);
  useEffect(() => { if (!data) qr.current = null; }, [data]);

  const run = async (kind: 'png' | 'svg' | 'print') => {
    if (!data || busy) return;
    setBusy(true);
    try {
      const d = await designSvg(s, data, logo), name = 'wedding-qr-code';
      if (kind === 'svg') save(new Blob([d.svg], { type: 'image/svg+xml' }), name + '.svg');
      else if (kind === 'png') save(await toPng(d.svg, d.w, d.h), name + '.png');
      else { setSheet('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(d.svg)); setTimeout(() => printSheet('qr', paper), 300); }
    } catch { toast('That didn’t work. Try again, or try a different logo.'); }
    setBusy(false);
  };

  return (
    <div className="qt">
      <div className="qt-preview">
        <div className={s.frame ? 'qt-card framed' : 'qt-card'} style={{ background: s.frame || !s.clear ? (s.clear ? '#ffffff' : s.bg) : 'transparent', color: s.fg, borderColor: s.fg }}>
          {s.frame && s.names.trim() && <span className="qt-names">{s.names.slice(0, 40)}</span>}
          {data ? <div ref={box} className="qt-code" role="img" aria-label={`QR code for ${data}`} /> : <div className="qt-code qt-empty">Enter a link to make your code</div>}
          {s.frame && <><span className="qt-cap">{s.caption.slice(0, 40)}</span><span className="qt-link">{data?.replace(/^https?:\/\//, '').replace(/\/$/, '')}</span></>}
        </div>
        {sample && <p className="note">This is our sample link. Paste your own link before you download or print.</p>}
        {risk && <p className="warn" role="status">Phones may not scan this. Make the dots darker than the background.</p>}
        {s.clear && <p className="note">Transparent background: print it on light paper.</p>}
        {data && data.length > 300 && <p className="note">Long links make dense codes. Use a short link if you can.</p>}
        <div className="btns">
          <button type="button" className="btn" disabled={!data || busy} onClick={() => run('png')}>Download PNG</button>
          <button type="button" className="btn ghost" disabled={!data || busy} onClick={() => run('svg')}>SVG</button>
        </div>
        <div className="qt-row">
          <PaperSeg paper={paper} setPaper={setPaper} />
          <button type="button" className="link" disabled={!data || busy} onClick={() => run('print')}>Print 4 per page</button>
        </div>
        <p className="note">Made in your browser. Nothing is uploaded, and the code never expires.</p>
      </div>

      <div className="qt-controls">
        <div className="field"><label htmlFor="qt-url">Your link</label>
          <input id="qt-url" inputMode="url" autoComplete="url" value={s.url} placeholder="ourwedding.com/rsvp" onChange={e => set({ url: e.target.value })} aria-invalid={!data} aria-describedby="qt-url-err" />
          <span id="qt-url-err" className="note" role="alert">{s.url.trim() && !data ? 'Enter a web address starting with http:// or https://, like ourwedding.com/rsvp.' : ''}</span></div>
        <div className="qt-row"><span className="qt-l">Colors</span>
          <div className="qt-presets">{PRESETS.map(([n, fg, bg]) => <button key={n} type="button" className="qt-swatch" aria-pressed={s.fg === fg && s.bg === bg && !s.clear} onClick={() => set({ fg, bg, clear: false })}>
            <i style={{ background: bg, boxShadow: `inset 0 0 0 6px ${fg}` }} aria-hidden="true" />{n}</button>)}</div></div>
        <div className="qt-row qt-colours">
          <label htmlFor="qt-fg">Dots <input id="qt-fg" type="color" value={s.fg} onChange={e => set({ fg: e.target.value })} /></label>
          <label htmlFor="qt-bg">Background <input id="qt-bg" type="color" value={s.bg} disabled={s.clear} onChange={e => set({ bg: e.target.value })} /></label>
          <label htmlFor="qt-clear" className="qt-check"><input id="qt-clear" type="checkbox" checked={s.clear} onChange={e => set({ clear: e.target.checked })} /> Transparent</label>
        </div>
        <Seg label="Dot shape" value={s.dots} set={dots => set({ dots })} items={[['square', 'Square'], ['rounded', 'Rounded'], ['dots', 'Dots'], ['classy', 'Classy']]} />
        <Seg label="Corners" value={s.corners} set={corners => set({ corners })} items={[['square', 'Square'], ['rounded', 'Rounded'], ['dot', 'Dot']]} />
        <Seg label="Middle" value={s.centre} set={centre => set({ centre })} items={[['none', 'None'], ['initials', 'Initials'], ['heart', 'Heart'], ['logo', 'Logo']]} />
        {s.centre === 'initials' && <div className="field"><label htmlFor="qt-ini">Initials</label><input id="qt-ini" maxLength={7} value={s.initials} onChange={e => set({ initials: e.target.value })} /></div>}
        {s.centre === 'logo' && <div className="field"><label htmlFor="qt-logo">Logo or monogram (PNG, JPG or SVG)</label>
          <input id="qt-logo" type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" onChange={e => { const f = e.target.files?.[0]; if (f) readLogo(f).then(setLogo, () => toast('That image couldn’t be read. Try a PNG or JPG.')); }} />
          <span className="note">It stays on your device.</span></div>}
        <label htmlFor="qt-frame" className="qt-check"><input id="qt-frame" type="checkbox" checked={s.frame} onChange={e => set({ frame: e.target.checked })} /> Put it on a card with your names</label>
        {s.frame && <>
          <div className="field"><label htmlFor="qt-names">Names</label><input id="qt-names" maxLength={40} value={s.names} onChange={e => set({ names: e.target.value })} /></div>
          <div className="field"><label htmlFor="qt-cap">Caption</label><input id="qt-cap" maxLength={40} list="qt-caps" value={s.caption} onChange={e => set({ caption: e.target.value })} />
            <datalist id="qt-caps">{CAPTIONS.map(c => <option key={c} value={c} />)}</datalist></div>
        </>}
      </div>
      {sheet && createPortal(<div className="print-qr" aria-hidden="true">{[0, 1, 2, 3].map(i => <img key={i} src={sheet} alt="" />)}</div>, document.body)}
    </div>
  );
}
