// Browser checks for the sample dashboard (docs/sample-dashboard.md, acceptance criteria 2-7). Not part of CI: they need a real browser with 3D.
//   npm run build && npx wrangler dev -c dist/toastroll/wrangler.json --port 4190
//   PLAYWRIGHT=/path/to/node_modules/playwright node scripts/check-dash.mjs [http://127.0.0.1:4190]
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const URL0 = (process.argv[2] || 'http://127.0.0.1:4190').replace(/\/$/, '');
const HOST = new URL(URL0).host;
const SIZES = [[1440, 900], [1024, 768], [390, 844], [360, 640], [320, 568], [844, 390]];
const VIEWS = ['home', 'day', 'seating', 'photos', 'voice', 'suppliers', 'budget', 'guest', 'claude', 'dj', 'more'];
const GPU = ['--use-angle=metal', '--ignore-gpu-blocklist', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];
const NO3D = ['--disable-gpu', '--disable-3d-apis', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];
const wait = ms => new Promise(r => setTimeout(r, ms));
let bad = 0;
const ok = (name, pass, seen = '') => { if (!pass) bad++; console.log(pass ? 'PASS' : 'FAIL', name, pass ? '' : seen); };
const phoneish = (w, h) => ({ viewport: { width: w, height: h }, ...(w < 900 && { hasTouch: true, isMobile: true }) });

const gpu = await chromium.launch({ args: GPU }), flat = await chromium.launch({ args: NO3D });
async function open({ path = '/sample-dashboard', browser = gpu, no3d = browser === flat, ...o } = {}) {
  const ctx = await browser.newContext(o), p = await ctx.newPage();
  p.errs = []; p.away = [];
  await p.addInitScript(() => {
    try { if (!localStorage.getItem('toastroll.consent2')) localStorage.setItem('toastroll.consent2', 'no'); } catch {}
    // keep every microphone track so a check can see it was stopped
    const md = navigator.mediaDevices, get = md?.getUserMedia?.bind(md); window.__tracks = [];
    if (get) md.getUserMedia = async c => { const s = await get(c); __tracks.push(...s.getTracks()); return s; };
  });
  p.on('pageerror', e => p.errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !(no3d && /WebGL/.test(m.text()))) p.errs.push(m.text()); });
  p.on('request', r => { const u = new URL(r.url()); if (/^https?:$/.test(u.protocol) && u.host !== HOST) p.away.push(r.url()); });
  await p.goto(URL0 + path); await wait(800);
  p.go = async v => { await p.evaluate(v => { location.hash = v; }, v); await wait(300); };
  p.ready = () => no3d ? wait(1500) : p.waitForSelector('.stage.ready', { timeout: 20000 }).catch(() => {});
  p.act = (d, q = '') => p.locator(`[data-do="${d}"]${q}`).first().click();
  p.T = s => p.textContent(s);
  p.shut = () => ctx.close();
  return p;
}

// what could be wrong with a view: sideways scroll, small tap targets on phones
const look = phone => {
  const out = [];
  if (document.documentElement.scrollWidth > innerWidth) out.push('sideways scroll ' + (document.documentElement.scrollWidth - innerWidth));
  if (phone) for (const e of document.querySelectorAll('main button,main a.btn,main input:not([type=checkbox]),main select,nav a')) {
    if (!e.checkVisibility() || e.closest('.labels')) continue;
    const r = e.getBoundingClientRect(); if (r.height < 43.5 && r.width) out.push('small: ' + (e.textContent.trim() || e.name || e.getAttribute('aria-label')).slice(0, 20) + ' ' + Math.round(r.height));
  }
  return out.join(' | ');
};

/* 1. every view at every size opens and looks right */
for (const [w, h] of SIZES) {
  const p = await open(phoneish(w, h)), name = `${w}x${h}`, phone = w < 900;
  for (const v of VIEWS) {
    await p.go(v); await wait(300);
    const seen = await p.evaluate(look, phone);
    ok(`${name} #${v} looks right`, !seen, seen);
    ok(`${name} #${v} says it is a sample`, /Nothing here is saved/.test(await p.evaluate(() => document.body.innerText)));
  }
  ok(`${name}: no errors`, !p.errs.length, p.errs.slice(0, 3).join(' | ')); await p.shut();
}

/* 2. every main action, on desktop, tablet, phone, reduced motion and without 3D (the prototype's test, against the built page) */
for (const [n, w, h, o] of [['desktop', 1440, 900, {}], ['tablet', 1024, 768, {}], ['phone', 390, 844, {}], ['small phone', 320, 568, {}], ['reduced', 1280, 800, { reducedMotion: 'reduce' }], ['no 3D', 1280, 800, { browser: flat }]]) {
  const p = await open({ ...phoneish(w, h), ...o }), no = o.browser === flat, wide = w > 820;
  // day plan
  await p.go('day'); await p.ready(); await wait(no ? 0 : 2600);
  await p.selectOption('#lfrom', { label: 'Dinner' }); await p.act('late', '[data-n="15"]');
  let d = await p.T('.day'); ok(`${n}: dinner moves, drinks and fireworks stay`, d.includes('18:45') && d.includes('17:45') && d.includes('23:30') && !d.includes('23:45'));
  await p.act('late', '[data-n="5"]'); ok(`${n}: delays add up`, (await p.T('.day')).includes('18:50'));
  if (!no && wide) ok(`${n}: 3D labels agree`, (await p.T('.labels')).includes('18:50'));
  await p.go('dj'); const dj = await p.T('#djp'); ok(`${n}: the DJ's times follow, the fireworks don't`, dj.includes('18:50') && dj.includes('23:30'), dj);
  await p.go('day'); await p.act('undo'); await p.act('undo'); ok(`${n}: undo`, !(await p.T('.day')).includes('+') && await p.locator('[data-do=undo]').count() === 0);
  await p.selectOption('#lfrom', { label: 'Sparklers' }); for (let i = 0; i < 4; i++) await p.act('late', '[data-n="30"]');
  ok(`${n}: clash warning`, (await p.T('#lmsg')).includes('can’t move')); for (let i = 0; i < 4; i++) await p.act('undo');
  await p.act('add'); await p.fill('[name=title]', 'Bus home <b>'); await p.fill('.form [name=t]', '16:00'); await p.click('.form .btn');
  d = await p.locator('.day .g b').allTextContents(); ok(`${n}: add a moment, escaped and sorted`, d[0] === 'Bus home <b>' && d.length === 9, d[0]);
  await p.locator('.day .row').first().click(); await p.act('del'); ok(`${n}: delete a moment`, await p.locator('.day>li').count() === 8);
  // seating
  await p.go('seating'); await p.ready(); ok(`${n}: shows who needs a chair`, await p.locator('#glist .row').count() === 8);
  await p.act('guest'); ok(`${n}: asks where`, await p.isVisible('.place'));
  await p.locator('.place [data-do=sit]:not([disabled])').first().click(); ok(`${n}: seat a guest`, (await p.T('.head')).includes('87 of 94'));
  await p.act('who', '[data-w=all]'); await p.fill('#find', 'nonn'); ok(`${n}: search`, await p.locator('#glist .row').count() === 1);
  await p.act('guest'); await p.act('stand'); ok(`${n}: take a guest off`, (await p.T('.head')).includes('86 of 94')); await p.fill('#find', '');
  // photos
  await p.go('photos'); await p.act('filter', '[data-s="5"]'); ok(`${n}: filter photos`, await p.locator('.grid button').count() === 2);
  await p.locator('.grid button').first().click(); await wait(300); ok(`${n}: open a photo`, await p.isVisible('[data-v=x]'));
  await p.click('[data-v=h]'); await p.click('[data-v=x]'); await wait(150); ok(`${n}: hide from guests`, await p.locator('.grid .hid').count() === 1);
  // voice notes
  await p.go('voice'); await p.ready(); await p.act('note', '[data-i="2"]'); await wait(1300);
  ok(`${n}: a voice note plays`, (await p.T('#vt')) !== '0:00' && (await p.T('#now')).includes('Mei'), await p.T('#vt')); await p.act('play');
  await p.locator('[data-do=rec]').click(); await wait(2300); ok(`${n}: recording`, (await p.T('#now')).includes('Recording you'));
  await p.locator('[data-do=rec]').click(); await wait(500); ok(`${n}: my note is first`, (await p.T('.notes')).trim().startsWith('You'));
  await p.locator('[data-do=rec]').click(); await wait(400); await p.go('home'); await wait(300);
  ok(`${n}: leaving stops the microphone`, await p.evaluate(() => __tracks.length > 0 && __tracks.every(t => t.readyState === 'ended')));
  // the rest
  await p.go('suppliers'); await p.locator('[data-do=send]').last().click(); await p.fill('.add [name=name]', 'Ana'); await p.fill('.add [name=role]', 'Cake'); await p.click('.add .btn');
  ok(`${n}: supplier added`, (await p.T('.tbl')).includes('Ana'));
  await p.go('budget'); await p.act('paid'); await p.fill('.add [name=what]', 'Cake'); await p.fill('.add [name=cost]', '500'); await p.click('.add .btn');
  ok(`${n}: payment added and sums`, (await p.T('.sum')).includes('$24,700') && (await p.T('.sum')).includes('$18,200'), await p.T('.sum'));
  await p.go('guest'); await p.fill('[name=wear]', 'Blue'); await p.uncheck('[name=schedule]'); ok(`${n}: guest page preview follows`, (await p.T('#gp')).includes('Blue') && !(await p.T('#gp')).includes('The day'));
  await p.go('claude'); await p.act('ask'); await p.go('day'); ok(`${n}: Claude asks first`, !(await p.T('.day')).includes('+'));
  await p.go('claude'); await p.act('yes'); await p.go('day'); d = await p.T('.day'); ok(`${n}: then the day moves, not the fireworks`, d.includes('18:45') && d.includes('23:30'), d.slice(0, 200));
  await p.go('home'); await p.act('wday'); ok(`${n}: wedding day view`, (await p.T('.hero')).includes('Dinner')); await p.act('late', '[data-n="5"]'); ok(`${n}: late from home`, (await p.T('.hero')).includes('20 minutes'));
  // 3D off and back, and 3D taken away
  if (!no) {
    await p.go('day'); await p.ready(); await p.act('3d'); ok(`${n}: 3D hidden`, await p.locator('.stage.off').count() === 1 && await p.isVisible('.day'));
    let d3 = false; p.on('request', r => { if (/scene3d/.test(r.url())) d3 = true; }); await p.reload(); await wait(1200);
    ok(`${n}: stays hidden, 3D not downloaded`, await p.locator('.stage.off').count() === 1 && !d3); await p.act('3d'); await p.ready();
    await p.evaluate(() => document.querySelector('.stage canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()); await wait(500);
    ok(`${n}: lost 3D leaves the list`, await p.isVisible('.day') && await p.locator('.stage.off').count() === 1);
  }
  ok(`${n}: nothing loaded from other sites`, !p.away.length, p.away.slice(0, 3).join(' '));
  ok(`${n}: no errors`, !p.errs.length, p.errs.slice(0, 3).join(' | ')); await p.shut();
}

/* 3. the DJ page from outside, and the character picker */
{
  let p = await open({ ...phoneish(390, 844), path: '/sample-dashboard#dj' });
  ok('/sample-dashboard#dj opens the Italian page', /Ciao Luca/.test(await p.T('#djp') ?? ''));
  await p.go('nope'); ok('an unknown view shows Home', await p.isVisible('#pickopen')); await p.shut();
  p = await open({ ...phoneish(1440, 900), path: '/' }); await p.evaluate(() => document.querySelector('a[href="/sample-dashboard#dj"]').click()); await wait(2000);
  ok('the homepage link opens the DJ page', /Ciao Luca/.test(await p.T('#djp') ?? ''), p.url()); await p.goBack(); await wait(1500); ok('back returns to the homepage', new URL(p.url()).pathname === '/'); await p.shut();
  p = await open({ ...phoneish(1440, 900), path: '/compare' }); await p.evaluate(() => [...document.querySelectorAll('footer a')].find(a => a.getAttribute('href') === '/sample-dashboard').click()); await wait(2500);
  ok('a React page links in with a full load', new URL(p.url()).pathname === '/sample-dashboard' && await p.locator('#root').count() === 0 && await p.isVisible('#pickopen'), p.url()); await p.shut();
  p = await open(phoneish(1440, 900));
  await p.go('day'); await p.go('seating'); await p.goBack(); await wait(400); ok('back moves between views', new URL(p.url()).hash === '#day');
  await p.go('home'); await p.click('#pickopen'); await wait(400); await p.click('.picker [data-k=outfit][data-v=light]'); await p.click('.picker [data-k=style][data-v=curly]');
  const cast = await p.evaluate(() => localStorage.getItem('dash.cast')); await p.reload(); await wait(1200);
  await p.click('#pickopen'); await wait(400);
  ok('the picker is remembered on reload', /curly/.test(cast) && await p.getAttribute('.picker [data-k=style][data-v=curly]', 'aria-pressed') === 'true' && await p.getAttribute('.picker [data-k=outfit][data-v=light]', 'aria-pressed') === 'true');
  await p.keyboard.press('Escape'); await wait(400); ok('Escape closes the picker', !await p.isVisible('.picker'));
  ok('picker: no errors', !p.errs.length, p.errs.slice(0, 3).join(' | ')); await p.shut();
  const priv = await gpu.newContext(); await priv.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); });
  const q = await priv.newPage(), errs = []; q.on('pageerror', e => errs.push(e.message)); await q.goto(URL0 + '/sample-dashboard'); await wait(1500);
  await q.click('#pickopen'); await wait(300); await q.click('.picker [data-k=style][data-v=bob]'); ok('storage blocked: the picker still works', !errs.length && await q.getAttribute('.picker [data-k=style][data-v=bob]', 'aria-pressed') === 'true', errs.join(' | ')); await priv.close();
}

/* 4. without JavaScript */
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const ctx = await gpu.newContext({ ...phoneish(w, h), javaScriptEnabled: false }), p = await ctx.newPage(); await p.goto(URL0 + '/sample-dashboard');
  const t = await p.evaluate(() => document.body.innerText);
  ok(`${w}x${h} without JavaScript: the views, the DJ page and the footer are readable`, /Tim & Kylie/.test(t) && /Day plan/.test(t) && /Seating/.test(t) && /DJ|Luca/.test(t) && /Create your wedding/.test(t) && !!await p.locator('footer a').count());
  await ctx.close();
}

/* 5. speed on a phone: what is downloaded before the 3D, and the longest freeze while switching views */
{
  const ctx = await gpu.newContext({ ...phoneish(390, 844), deviceScaleFactor: 2 }), p = await ctx.newPage(), cdp = await ctx.newCDPSession(p);
  await p.addInitScript(() => { localStorage.setItem('toastroll.consent2', 'no'); window.slow = []; new PerformanceObserver(l => l.getEntries().forEach(e => slow.push(e.duration))).observe({ type: 'longtask', buffered: true }); });
  let bytes = 0, all = 0, d3 = false;
  await cdp.send('Network.enable'); cdp.on('Network.responseReceived', e => { if (/scene3d/.test(e.response.url)) d3 = true; }); cdp.on('Network.loadingFinished', e => { all += e.encodedDataLength; if (!d3) bytes += e.encodedDataLength; });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 }); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await p.goto(URL0 + '/sample-dashboard'); await wait(9000);
  const worst = () => p.evaluate(() => { const m = Math.round(Math.max(0, ...slow)); slow.length = 0; return m; }), load = await worst();
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); // switching is timed on the CPU, not the network
  // the first visit to each view builds its 3D, a piece at a time; going back only shows it again
  const visit = async () => { const t = []; for (const v of VIEWS) { await p.evaluate(v => { location.hash = v; }, v); await wait(2500); t.push([v, await worst()]); } return t; };
  const first = await visit(), again = await visit(), freeze = Math.max(...first.map(t => t[1]), ...again.map(t => t[1]));
  const say = t => t.map(x => x.join(' ')).join(', ');
  console.log(`INFO before 3D ${Math.round(bytes / 1024)} KB, in all ${Math.round(all / 1024)} KB, longest freeze ${load} ms loading; switching views, first visit: ${say(first)}; again: ${say(again)}`);
  ok('1 MB or less before the 3D', bytes <= 1048576, bytes); ok('no freeze over 200 ms switching views', freeze <= 200, freeze); await ctx.close();
}
await gpu.close(); await flat.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
