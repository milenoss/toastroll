// Browser checks for the homepage (docs/homepage.md, "Done when"). Not part of CI: they need a real browser with 3D.
//   npm run build && npx wrangler dev -c dist/toastroll/wrangler.json --port 4190
//   PLAYWRIGHT=/path/to/node_modules/playwright node scripts/check-home.mjs [http://127.0.0.1:4190]
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const URL0 = (process.argv[2] || 'http://127.0.0.1:4190').replace(/\/$/, '');
const SIZES = [[1440, 900], [820, 1180], [390, 844], [360, 640], [844, 390], [320, 568]];
const GPU = ['--use-angle=metal', '--ignore-gpu-blocklist'];
const wait = ms => new Promise(r => setTimeout(r, ms));
let bad = 0;
const ok = (name, pass, seen = '') => { if (!pass) bad++; console.log(pass ? 'PASS' : 'FAIL', name, pass ? '' : seen); };

const b = await chromium.launch({ args: GPU });
// cookies: 'yes' | 'no' is a visitor who already chose; undefined sees the bar
async function open({ path = '/', cookies, browser = b, quiet = /$^/, settle = 1500, ...o } = {}) {
  const ctx = await browser.newContext(o), p = await ctx.newPage();
  p.errs = []; p.google = [];
  if (cookies) await p.addInitScript(v => { try { if (!localStorage.getItem('toastroll.consent2')) localStorage.setItem('toastroll.consent2', v); } catch {} }, cookies);
  p.on('pageerror', e => p.errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !quiet.test(m.text())) p.errs.push(m.text()); });
  p.on('request', r => { if (/google/.test(r.url())) p.google.push(r.url()); });
  await ctx.route(/google/, r => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' })); // never count a test as a visit
  await p.goto(URL0 + path); await wait(settle);
  p.stop = async (c, ms = 1900) => { await p.evaluate(c => { const d = document.querySelector('.day'); scrollTo(0, c / 7 * (d.offsetHeight - innerHeight)); }, c); await wait(ms); };
  p.at = () => p.evaluate(() => [...document.querySelectorAll('.say')].findIndex(e => { const s = getComputedStyle(e); return s.visibility === 'visible' && +s.opacity > .9; }));
  p.shut = () => ctx.close();
  return p;
}
const phoneish = (w, h) => ({ viewport: { width: w, height: h }, ...(w < 900 && { hasTouch: true, isMobile: true }) });

// what could be wrong with how a stop looks: things covered, cut off, off screen or too small to tap
const look = c => {
  const R = e => e.getBoundingClientRect(), out = [], $ = q => document.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
  const words = e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
  const hit = (a, z) => a.width && z.width && a.left < z.right - 1 && z.left < a.right - 1 && a.top < z.bottom - 1 && z.top < a.bottom - 1;
  const bar = $('#cookie').hidden ? innerHeight : R($('#cookie')).top, rail = R($('#scrub')), say = $$('.say')[c];
  if (document.documentElement.scrollWidth > innerWidth) out.push('sideways scroll');
  if (R($('.rail')).bottom > bar + 1) out.push('cookie bar covers the slider');
  const text = $$('h1,h2,p,.btn,.text', say).filter(e => e.offsetHeight).map(e => [e, words(e)]);
  for (const [e, r] of text) {
    if (r.left < 0 || r.right > innerWidth) out.push('cut off: ' + e.textContent.slice(0, 20));
    if (hit(r, rail)) out.push('slider over: ' + e.textContent.slice(0, 20));
    if (r.top < R($('.nav .btn')).bottom - 4) out.push('under the header: ' + e.textContent.slice(0, 20));
  }
  for (const e of $$('.btn,button', say)) if (e.offsetHeight && e.offsetHeight < 44) out.push('small button ' + e.textContent);
  const g = R($('#screen'));
  if (c >= 3 && c <= 6) {
    if (g.left < 0 || g.right > innerWidth || g.bottom > bar) out.push('phone off screen');
    for (const [e, r] of text) if (hit(r, g)) out.push('phone over: ' + e.textContent.slice(0, 20));
    for (const e of $$('*', $(['#v-sup', '#v-late', '#v-song', '#v-voice'][c - 3]))) { const r = R(e); if (r.height && !e.closest('.roll') && getComputedStyle(e).visibility !== 'hidden' && (r.bottom > g.bottom - 3 || r.right > g.right - 2)) out.push('cut off on the phone: ' + (e.id || e.className || e.textContent)); }
  }
  if (c === 4) {
    const a = $$('.alert').map(R);
    if (a.some(x => text.some(([, r]) => hit(x, r)))) out.push('new times over the words');
    if (a.some((x, i) => a.some((y, j) => j > i && hit(x, y)))) out.push('new times over each other');
    if (a.some(x => hit(x, g))) out.push('new times over the phone');
  }
  if (c === 1) {
    const code = R($('.print svg')), names = words($('.print b'));
    for (const e of $$('.ph div')) if (getComputedStyle(e).visibility === 'visible' && (hit(R(e), code) || hit(R(e), names))) out.push('photo over the table card');
    for (const [e, r] of text) if (hit(r, code)) out.push('words over the code: ' + e.textContent.slice(0, 20));
  }
  return out.join(' | ');
};

/* 1. every stop, at every size, with and without the cookie bar */
for (const [w, h] of SIZES) for (const cookies of ['no', undefined]) {
  const p = await open({ ...phoneish(w, h), cookies, settle: 3000 }), name = `${w}x${h}${cookies ? '' : ' with cookie bar'}`;
  if (!cookies) ok(`${name}: the bar shows`, await p.isVisible('#cookie'));
  for (let c = 0; c < 8; c++) {
    await p.stop(c, c === 4 ? 4200 : 1900);
    ok(`${name}: lands on stop ${c}`, await p.at() === c, await p.at());
    const seen = await p.evaluate(look, c); ok(`${name}: stop ${c} looks right`, !seen, seen);
  }
  if (!cookies) {
    await p.stop(3); await p.click('#cookie [data-v=no]'); await wait(1200);
    ok(`${name}: bar goes, scene fills the window, same stop`, !await p.isVisible('#cookie') && await p.evaluate(() => document.querySelector('.stage').offsetHeight === innerHeight) && await p.at() === 3);
  }
  ok(`${name}: no errors`, !p.errs.length, p.errs.join(' | ')); await p.shut();
}

/* 2. planners and prices */
const planners = async (name, o, calm) => {
  const p = await open({ ...o, cookies: 'no' }), T = q => p.textContent(q), times = () => p.evaluate(() => [...document.querySelectorAll('#wtags .roll')].map(e => e.dataset.v).join());
  await p.stop(2); const y = await p.evaluate(() => scrollY);
  await p.click('#openseats'); await wait(calm ? 400 : 3500);
  await p.evaluate(() => document.querySelector('#tray .tag3').click()); await wait(300); await p.evaluate(() => document.querySelector('.tags .empty').click()); await wait(300);
  ok(`${name}: seating someone works`, /has a chair/.test(await T('#pnote')), await T('#pnote'));
  await p.click('#pdone'); await wait(400); ok(`${name}: closing the seat planner gives the place back`, Math.abs(await p.evaluate(() => scrollY) - y) < 2);
  await p.stop(4, 1000); await p.evaluate(() => document.querySelector('#openday').click()); await wait(calm ? 400 : 3500);
  if (/20:15/.test(await times())) await p.click('#wundo');
  await p.click('#wchips [data-l="30"]'); ok(`${name}: half an hour late moves the day, not the fireworks`, await times() === '17:00,17:45,18:30,20:30,21:15,21:30,22:00,23:30', await times());
  await p.keyboard.press('Escape'); await wait(700); ok(`${name}: the phone follows the planner`, await p.evaluate(() => document.querySelector('#v-late .roll').dataset.v) === '20:30');
  await p.stop(6); await p.click('#openvoice'); await wait(calm ? 400 : 2600); await p.click('#wplay'); await wait(500);
  ok(`${name}: a voice note plays its words`, /first shoes/.test(await p.getAttribute('#wcap', 'aria-label') ?? '')); await p.click('#wdone');
  await p.evaluate(() => document.querySelector('#pst').scrollIntoView({ block: 'center' })); await wait(calm ? 400 : 4200);
  for (const [i, want] of [[0, '$0'], [1, '$39'], [2, '$79']]) { await p.click(`#plans button:nth-child(${i + 1})`); ok(`${name}: ${want}`, await T('#amt .sr') === want, await T('#amt .sr')); }
  ok(`${name}: no errors in the planners`, !p.errs.length, p.errs.join(' | ')); await p.shut();
};
await planners('desktop', phoneish(1440, 900)); await planners('phone', phoneish(390, 844)); await planners('reduced motion', { ...phoneish(1440, 900), reducedMotion: 'reduce' }, true);

/* 3. cookies */
{
  const p = await open(phoneish(390, 844)); await p.stop(2);
  ok('nothing from Google before a choice', !p.google.length, p.google.join());
  await p.click('#cookie [data-v=yes]'); await wait(800);
  ok('Accept loads Google and sends one page view', p.google.length === 1 && await p.evaluate(() => dataLayer.filter(e => e.event === 'page_view_spa').length) === 1, p.google.join());
  await p.reload(); await wait(1200); ok('the choice is kept', !await p.isVisible('#cookie') && p.google.length === 2);
  await p.evaluate(() => document.querySelector('#cookies').click()); await wait(2000); ok('Cookie settings asks again', await p.isVisible('#cookie'));
  ok('the visit keeps its source', /^\/ ← direct$/.test(await p.evaluate(() => sessionStorage.getItem('toastroll.src'))));
  await p.shut();
}

/* 4. old links, and going back */
{
  for (const [hash, want] of [['#product', 0], ['#photos', 1], ['#pricing', '.price'], ['#faq', '#faq']]) {
    const check = async p => typeof want === 'number' ? await p.at() === want : await p.evaluate(q => Math.abs(document.querySelector(q).getBoundingClientRect().top) < 120, want);
    const p = await open({ ...phoneish(1440, 900), cookies: 'no', path: '/' + hash, settle: 3000 }); ok(`/${hash} lands in the right place`, await check(p)); await p.shut();
    const q = await open({ ...phoneish(1440, 900), cookies: 'no', path: '/compare' }); // the app's footer links to #product, #pricing and #faq
    if (hash !== '#photos') { await q.evaluate(h => [...document.querySelectorAll('footer a')].find(a => a.getAttribute('href') === '/' + h).click(), hash); await wait(3500); ok(`/${hash} from inside the app too`, new URL(q.url()).hash === hash && await check(q), q.url()); }
    await q.shut();
  }
  const p = await open({ ...phoneish(390, 844), cookies: 'no' }); await p.stop(4, 2500);
  await p.evaluate(() => document.querySelector('.nav .btn').click()); await p.waitForURL('**/new'); await wait(1200); await p.goBack(); await wait(3000);
  ok('back from /new returns to the same stop', await p.at() === 4, await p.at());
  await p.evaluate(() => document.querySelector('#openday').click()); await wait(1500); await p.goto(URL0 + '/new'); await wait(800); await p.goBack(); await wait(2500);
  const stuck = await p.evaluate(() => { const d = document.querySelector('dialog[open]'); if (d) d.querySelector('#wdone,#pdone').click(); return getComputedStyle(document.documentElement).overflowY; }); await wait(500); await p.stop(2);
  ok('back with a planner open leaves a working page', await p.at() === 2, `${stuck} ${await p.at()}`); ok('history: no errors', !p.errs.length, p.errs.join(' | ')); await p.shut();
}

/* 5. without JavaScript, on paper, without 3D, and when the 3D is taken away */
const flat = () => {
  const R = e => e.getBoundingClientRect(), seen = e => { const s = getComputedStyle(e), r = R(e); return s.visibility === 'visible' && +s.opacity > .9 && r.width > 20 && r.height > 10; }, out = [];
  for (const e of document.querySelectorAll('.say h1,.say h2,.say p,.fg .sunlit img,.grp li,.amt,blockquote,summary,.links a')) if (!seen(e)) out.push('not visible: ' + (e.textContent || e.tagName).slice(0, 24));
  const s = [...document.querySelectorAll('.say')].map(R); s.forEach((r, i) => { if (i && r.top < s[i - 1].bottom) out.push('stops overlap'); });
  if (R(document.querySelector('.day')).height > innerHeight * 3.2) out.push('empty screens: ' + Math.round(R(document.querySelector('.day')).height)); return out.join(' | ');
};
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const p = await open({ ...phoneish(w, h), javaScriptEnabled: false }); const seen = await p.evaluate(flat); ok(`${w}x${h} without JavaScript: everything is readable`, !seen, seen); await p.shut();
  const q = await open({ ...phoneish(w, h), cookies: 'no' }); await q.stop(4, 1500); await q.emulateMedia({ media: 'print' }); await wait(300); const paper = await q.evaluate(flat); ok(`${w}x${h} on paper: the same`, !paper, paper); await q.shut();
}
{
  const p = await open({ ...phoneish(1440, 900), cookies: 'no', settle: 4000 }); await p.stop(3, 2500);
  for (const id of ['clay', 'gl']) await p.evaluate(id => document.getElementById(id).getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(), id);
  await wait(500); ok('3D lost: pictures and a flat phone instead', await p.evaluate(() => { const c = document.querySelector('.stage').classList; return c.contains('nogl') && !c.contains('clay') && getComputedStyle(document.querySelector('.who3 img')).display !== 'none'; })); await p.shut();
  const none = await chromium.launch({ args: ['--disable-gpu', '--disable-3d-apis'] });
  const q = await open({ ...phoneish(1440, 900), cookies: 'no', browser: none, quiet: /WebGL/ });
  for (const c of [0, 3, 4, 7]) { await q.stop(c, 2000); ok(`no 3D: stop ${c}`, await q.at() === c); }
  await q.stop(4, 1000); await q.click('#openday'); await wait(1500); ok('no 3D: the planner still has its moments', await q.evaluate(() => [...document.querySelectorAll('#wtags .tag3')].filter(e => +e.style.opacity > .9).length) === 8);
  ok('no 3D: no errors', !q.errs.length, q.errs.join(' | ')); await q.shut(); await none.close();
}

/* 6. speed on a phone: what is downloaded before the 3D, when the biggest picture paints on slow 4G, and the longest freeze */
{
  const ctx = await b.newContext({ ...phoneish(390, 844), deviceScaleFactor: 2 }), p = await ctx.newPage(), cdp = await ctx.newCDPSession(p);
  await p.addInitScript(() => { localStorage.setItem('toastroll.consent2', 'no'); window.slow = []; window.lcp = 0; new PerformanceObserver(l => l.getEntries().forEach(e => slow.push(e.duration))).observe({ type: 'longtask', buffered: true }); new PerformanceObserver(l => l.getEntries().forEach(e => { lcp = e.startTime; })).observe({ type: 'largest-contentful-paint', buffered: true }); });
  let bytes = 0, all = 0, d3 = false; const names = new Map();
  await cdp.send('Network.enable'); cdp.on('Network.responseReceived', e => { names.set(e.requestId, e.response.url); if (/scene3d/.test(e.response.url)) d3 = true; }); cdp.on('Network.loadingFinished', e => { all += e.encodedDataLength; if (!d3) bytes += e.encodedDataLength; });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 }); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await p.goto(URL0 + '/'); await wait(9000);
  // browsers leave pictures that fill the window out of "largest paint", so the two that make the first view are timed as well
  const lcp = await p.evaluate(() => Math.round(Math.max(lcp, ...performance.getEntriesByType('resource').filter(r => /-day-s/.test(r.name)).map(r => r.responseEnd)))), worst = () => p.evaluate(() => { const m = Math.round(Math.max(0, ...slow)); slow.length = 0; return m; }), load = await worst();
  await p.evaluate(() => new Promise(done => { const z = document.body.scrollHeight - innerHeight, s = performance.now(); (function k(n) { const q = (n - s) / 14000; if (q < 1) { scrollTo(0, z * q); requestAnimationFrame(k); } else done(); })(s); })); const scroll = await worst();
  console.log(`INFO before 3D ${Math.round(bytes / 1024)} KB, in all ${Math.round(all / 1024)} KB, first view complete ${lcp} ms on slow 4G, longest freeze ${load} ms loading, ${scroll} ms scrolling`);
  ok('1 MB or less before the 3D', bytes <= 1048576, bytes); ok('first view complete within 2.5 s', lcp <= 2500, lcp); ok('no freeze over 200 ms', Math.max(load, scroll) <= 200, `${load} ${scroll}`); await ctx.close();
}
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
