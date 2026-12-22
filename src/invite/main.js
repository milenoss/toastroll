// The guest's invitation (docs/rsvp.md): one scroll, from sealed envelope to reply. Ported from the approved prototype.
import './style.css';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), step = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const list = a => (a.length < 2 ? a[0] || '' : a.slice(0, -1).join(', ') + ' and ' + a.at(-1)), amp = a => (a.length < 2 ? a[0] || '' : a.slice(0, -1).join(', ') + ' & ' + a.at(-1));
const stillQ = matchMedia('(prefers-reduced-motion: reduce)'), still = () => stillQ.matches;
const day = (iso, o) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
const token = decodeURIComponent(location.pathname.split('/')[2] || ''), api = '/api/i/' + encodeURIComponent(token);
// the couple's preview: their admin code, as the supplier page's preview sends it, so nothing is counted or saved
const code = new URLSearchParams(location.search).has('preview') ? (() => { try { return localStorage.getItem('toastroll.admin') || ''; } catch { return ''; } })() : '';
const root = document.documentElement;

async function call(method, path = '', body) {
  let r;
  try { r = await fetch(api + path, { method, headers: { ...(body && { 'content-type': 'application/json' }), ...(code && { authorization: 'Bearer ' + code }) }, body: body && JSON.stringify(body) }); }
  catch { throw Object.assign(new Error('Couldn’t reach Toast Roll. Check your connection and try again.'), { code: 'offline' }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.message || 'Something went wrong. Try again.'), { code: j.error, status: r.status });
  return j;
}
// a plain page for when there's no invitation to show (bad link, stop emails)
function plain(html) { root.classList.add('no3d', 'flat'); $('.stage').hidden = true; $('.bar').hidden = true; $('.rail').hidden = true; $('.caps').hidden = true; $('.track').hidden = true; $('.sheet').innerHTML = html; }

let D;
call('GET').then(d => { D = d; open(); }, e => plain(`<h2>${e.status === 404 ? 'This invitation isn’t active' : 'We couldn’t open your invitation'}</h2><p class="soft">${e.status === 404 ? 'Ask the couple for a new link.' : esc(e.message)}</p>`));

function open() {
if (new URLSearchParams(location.search).get('stop') === '1') {
  plain(`<h2>No more emails?</h2><p class="soft">Stop emails from Toast Roll about ${esc(D.couple)}’s wedding. Your invitation link keeps working.</p><button type="button" class="btn big-btn" data-stop>Stop emails</button>`);
  $('[data-stop]').addEventListener('click', async e => {
    e.target.disabled = true;
    try { await call('POST', '/stop'); $('.sheet').innerHTML = `<h2>Done</h2><p class="soft">You won’t get more emails about ${esc(D.couple)}’s wedding. Ask them if you need the link again.</p>`; }
    catch (x) { e.target.disabled = false; e.target.insertAdjacentHTML('afterend', `<p class="err" role="alert">${esc(x.message)}</p>`); }
  });
} else start();
}

function start() {
  const S = D.settings, names = D.names, [a, b = ''] = D.couple.split(/\s+(?:&|and|\+)\s+/);
  const one = names.length === 1 && !D.plus_allowed, our = one ? 'my' : 'our';
  const C = { a, b, day: day(D.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(',', ''), time: S.time, venue: D.venue || '', town: '', line: S.line, by: day(S.by, { day: 'numeric', month: 'long' }), stampDay: day(D.date, { day: 'numeric', month: 'short' }), stampYear: D.date.slice(0, 4) };
  const when = [C.day, C.time].filter(Boolean).join(', ') + (C.venue ? ` at ${C.venue}` : '');
  document.title = `${D.couple} invite you`;
  $('.from').textContent = D.couple; $('#now').textContent = D.reply ? 'See your reply' : 'Reply now';
  $('#hello').textContent = `${list(names)}, you’ve got post.`; $('#msg').textContent = S.msg || 'It won’t be the same without you.';
  $('#chair').textContent = names.length > 1 ? 'Your chairs are waiting.' : 'Your chair is waiting.';
  $('#vows').innerHTML = `${S.time ? `<p class="clock">${esc(S.time)}</p>` : ''}<h2>We say yes.</h2>${C.venue ? `<p>At ${esc(C.venue)}.</p>` : ''}`;
  $('#card').innerHTML = `<h2>${esc(D.couple)} are getting married ${esc(S.line)}</h2><p>${esc(when)}. Please reply by ${esc(C.by)}.</p>`;
  $('.big').innerHTML = b ? `<span>${esc(a)} <i>&amp;</i></span> <span>${esc(b)}</span>` : `<span>${esc(a)}</span>`;
  if (D.preview) document.body.insertAdjacentHTML('afterbegin', '<p class="pv" role="status">Preview: this is what your guests see. Replies are off.</p>');
  const tall = () => innerWidth / innerHeight <= 0.8, CH = () => (tall() ? { x: [37.8, 61.45, 11.6, 87.3], y: 83.6, w: 6.2 } : { x: [44.55, 55.2, 66.8, 33.2, 78.1], y: 83.55, w: 2.8 });
  const tags = () => { const c = CH(); $('.tags').innerHTML = names.slice(0, c.x.length).map((n, i) => `<span style="left:${c.x[i]}%;top:${c.y}%;width:${c.w}%;--n:${Math.max(3.4, n.length)}">${esc(n)}</span>`).join(''); };

  /* ---------- scroll ---------- */
  let c = 0, S3 = null, L3 = null, look = [], unit = 1, sentAt = 0, gone = false;
  const END = 9.4, track = $('.track'), rail = $('.rail input'), caps = $$('.cap[data-in]'), el = { big: $('.big'), fg: $('.fg'), night: $('.bg.night'), fn: $('.fnight'), tags: $('.tags'), rail: $('.rail'), bar: $('.bar') };
  let lastW = 0; const layout = force => { if (!force && innerWidth === lastW) return; lastW = innerWidth; unit = innerHeight * 0.8; track.style.height = END * unit + 'px'; tags(); size(); };
  const size = () => S3?.size($('#gl').clientWidth, $('#gl').clientHeight, Math.min(devicePixelRatio, innerWidth > 900 ? 2 : 1.75));
  let px = 0, py = 0; addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { px = (e.clientX / innerWidth) * 2 - 1; py = (e.clientY / innerHeight) * 2 - 1; } });
  addEventListener('resize', () => { layout(); size(); });
  const show = () => L3 && S3?.guests(look.filter(p => p.yes).map(p => ({ key: p.key, look: L3.lookFor(p.name || 'guest', p.turn) })));
  function frame(ms) {
    requestAnimationFrame(frame); if (document.hidden) return;
    const goal = scrollY / unit; c = still() ? goal : c + (goal - c) * 0.16; if (Math.abs(goal - c) < 0.001) c = goal;
    const N = step(5.7, 7.2, c), R = step(8.2, 9.1, c), table = step(5.35, 5.9, c) * (1 - step(6.95, 7.4, c)), zoom = step(5.9, 6.45, c) * (1 - step(6.75, 7.1, c)), wide = !tall();
    caps.forEach(q => { const a = +q.dataset.in, b = +q.dataset.out, o = step(a, a + 0.22, c) * (1 - step(b - 0.18, b, c)); q.style.opacity = o; q.style.transform = `translateY(${(1 - step(a, a + 0.3, c)) * 26 - step(b - 0.2, b, c) * 26}px)`; q.style.visibility = o < 0.01 ? 'hidden' : ''; });
    el.night.style.opacity = N; el.fn.style.opacity = step(6.72, 7.0, c); el.tags.style.opacity = 1 - step(6.65, 6.85, c);
    const bo = step(3.3, 3.65, c) * (1 - step(4.2, 4.45, c)); el.big.style.opacity = bo; el.big.style.transform = `translate(-50%,${(1 - step(3.25, 3.8, c)) * 40}%)`;
    const z = 1 + zoom * (wide ? 1.15 : 0.75), shift = names.length === 1 ? (wide ? 5.4 : 12) : names.length === 3 ? (wide ? -5.6 : 0) : 0; el.fg.style.visibility = table < 0.005 ? 'hidden' : 'visible'; el.fg.style.transform = `translate(-50%,${(1 - table) * 75 - zoom * (wide ? 13 : 9)}%) translateX(${shift * zoom * z}%) scale(${z})`;
    el.fg.style.setProperty('--m', zoom * 60 + '%'); el.rail.style.opacity = 1 - step(8.1, 8.5, c); el.rail.style.visibility = c > 8.5 ? 'hidden' : ''; if (document.activeElement !== rail || !drag) rail.value = Math.round((Math.min(c, 8.5) / 8.5) * 1000); rail.style.setProperty('--p', Math.min(1, c / 8.5) * 100 + '%');
    el.bar.classList.toggle('off', c > 8.6);
    if (!S3 || gone) return;
    S3.draw(ms, { flip: step(0.2, 0.85, c), flap: step(0.9, 1.4, c), rise: step(1.35, 1.85, c), fall: step(1.8, 2.3, c), open: step(2.2, 2.7, c), out: step(3.15, 3.6, c), mail: c < 3.65 || !!sentAt, burst: step(1.2, 2.3, c) % 1, petals: step(3.3, 4.4, c) * (1 - step(5.3, 5.7, c)) * 0.9 + 0.22 * (c < 1 ? 1 : 0) + step(7.2, 7.6, c) * 0.3,
      couple: step(3.35, 3.95, c), night: N, table: table > 0.5, dance: step(7.15, 7.5, c) * (1 - step(8.2, 8.5, c)), cheer: 0, reply: R, lift: zoom * (wide ? 1.05 : 0.95), side: step(4.3, 4.8, c) * (1 - R) }, px, py);
  }
  let drag = false; rail.addEventListener('pointerdown', () => (drag = true)); addEventListener('pointerup', () => (drag = false));
  rail.addEventListener('input', () => scrollTo({ top: (rail.value / 1000) * 8.5 * unit, behavior: 'instant' }));
  $('#now').addEventListener('click', e => { e.preventDefault(); toReply(); }); $('.skip').addEventListener('click', e => { e.preventDefault(); toReply(); });
  function toReply() { const y = END * unit; if (Math.abs(scrollY - y) > 1.5 * unit) c = END - 0.9; scrollTo({ top: y, behavior: 'instant' }); $('#reply').focus({ preventScroll: true }); }

  /* ---------- the reply ---------- */
  const form = $('.sheet'), blank = (name, key) => ({ key, name, yes: null, meal: '', diet: '', turn: 0 });
  const fromReply = r => [...names.map((n, i) => ({ ...blank(n, 'p' + i), ...(r?.people[i] ?? {}), name: n })), ...(r?.plus ? [{ ...blank('', 'plus'), ...r.plus, yes: true, extra: true }] : [])];
  let extra = { song: D.reply?.song || '', note: D.reply?.note || '' };
  look = fromReply(D.reply);
  const pick = (k, i, v, label, on) => `<label class="pick"><input type="radio" name="${k}${i}" data-k="${k}" data-i="${i}" value="${esc(v)}"${on ? ' checked' : ''}><span>${esc(label)}</span></label>`;
  const privacy = `<p class="soft small priv">Your reply goes to ${esc(D.couple)} only. Toast Roll deletes the written parts 90 days after the wedding. <a href="/privacy">Privacy</a></p>`;
  function draw(msg = '') {
    const n = look.length;
    form.innerHTML = `<h2>${n > 1 ? (n === 2 ? 'Will you both be there?' : 'Will you all be there?') : 'Will you be there?'}</h2><p class="soft">${esc(when)}. Reply by ${esc(C.by)}.</p>` +
      look.map((p, i) => `<fieldset data-p="${i}"><legend>${p.extra ? 'Your guest' : esc(p.name)}</legend>
        ${p.extra ? `<label class="field"><span>Their name</span><input data-f="name" data-i="${i}" value="${esc(p.name)}" maxlength="40" autocomplete="off"></label>` : `<div class="seg">${pick('yes', i, 'y', one || n === 1 ? 'I’ll be there' : 'Will be there', p.yes === true)}${pick('yes', i, 'n', 'Can’t make it', p.yes === false)}</div>`}
        <div class="more"${p.yes ? '' : ' hidden'}>
          ${S.ask.meal && S.meals.length ? `<div role="radiogroup" aria-label="Dinner for ${esc(p.name || 'your guest')}"><p class="q">Dinner</p><div class="picks">${S.meals.map(m => pick('meal', i, m, m, p.meal === m)).join('')}</div></div>` : ''}
          ${S.ask.diet ? `<label class="field"><span>Any allergies or food needs?</span><input data-f="diet" data-i="${i}" value="${esc(p.diet)}" maxlength="80" autocomplete="off" placeholder="Optional. No medical details needed"></label>` : ''}
          <div class="row"><button type="button" class="quiet" data-look="${i}">Change ${p.extra || n > 1 ? 'their' : 'my'} look</button>${p.extra ? `<button type="button" class="quiet" data-drop="${i}">Remove guest</button>` : ''}</div>
        </div><p class="err" role="alert"></p></fieldset>`).join('') +
      (D.plus_allowed && n === names.length ? `<button type="button" class="add" data-plus${look[0].yes ? '' : ' hidden'}>Bring someone with you</button>` : '') +
      `<div class="last">${S.ask.song ? `<label class="field" data-song${look.some(p => p.yes) ? '' : ' hidden'}><span>A song that gets ${n > 1 ? 'you' : 'you'} dancing</span><input data-f="song" value="${esc(extra.song)}" maxlength="80" autocomplete="off"></label>` : ''}
      <label class="field"><span>A note for ${esc(D.couple)}</span><textarea data-f="note" rows="2" maxlength="500">${esc(extra.note)}</textarea></label></div>
      <p class="err" role="alert" data-all>${esc(msg)}</p>
      <button class="btn big-btn"${D.preview ? ' disabled' : ''}>Send ${our} reply</button>${privacy}`;
  }
  form.addEventListener('input', e => { const t = e.target, f = t.dataset.f; if (!f) return; if (f === 'song' || f === 'note') extra[f] = t.value; else look[t.dataset.i][f] = t.value; });
  form.addEventListener('change', e => {
    const t = e.target, k = t.dataset.k, i = +t.dataset.i; if (t.dataset.f === 'name') show(); if (!k) return; const p = look[i], f = t.closest('fieldset'); f.querySelector('.err').textContent = '';
    if (k === 'meal') return void (p.meal = t.value); p.yes = t.value === 'y'; f.querySelector('.more').hidden = !p.yes;
    // the plus-one comes with the first person: a no takes them off
    if (i === 0 && D.plus_allowed) { if (!p.yes && look.at(-1)?.extra) { look.pop(); draw(); form.querySelector('[data-k=yes][value=n]').focus(); } const b = $('[data-plus]', form); if (b) b.hidden = !p.yes; }
    const s = $('[data-song]', form); if (s) s.hidden = !look.some(q => q.yes); show();
  });
  form.addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.look) { look[t.dataset.look].turn++; show(); }
    if (t.dataset.drop) { look.splice(+t.dataset.drop, 1); draw(); show(); $('[data-plus]', form)?.focus(); }
    if (t.dataset.plus !== undefined) { look.push({ ...blank('', 'plus'), yes: true, extra: true }); draw(); show(); form.querySelector('[data-f=name]').focus(); }
    if (t.dataset.again !== undefined) { sentAt = 0; S3?.unsend(); draw(); $('#reply').focus({ preventScroll: true }); scrollTo({ top: END * unit, behavior: still() ? 'instant' : 'smooth' }); }
    if (t.dataset.ics !== undefined) calendar();
    if (t.dataset.forget !== undefined) {
      t.disabled = true;
      try { const r = await call('DELETE', '/reply'); D.rev = r.rev; D.reply = null; look = fromReply(null); extra = { song: '', note: '' }; sentAt = 0; S3?.unsend(); show(); draw('Your reply is deleted. You can reply again any time before the date.'); }
      catch (x) { t.disabled = false; form.querySelector('[data-all]').textContent = x.message; }
    }
  });
  form.addEventListener('submit', async e => {
    e.preventDefault(); let bad = null;
    look.forEach((p, i) => { const f = form.querySelector(`[data-p="${i}"]`), m = p.extra && !p.name.trim() ? 'Add their name, so there’s a card on their chair.' : p.yes === null ? `Choose an answer for ${p.name}.` : p.yes && S.ask.meal && S.meals.length && !p.meal ? 'Choose a dinner.' : ''; f.querySelector('.err').textContent = m; if (m && !bad) bad = f; });
    if (bad) { bad.scrollIntoView({ block: 'center', behavior: still() ? 'instant' : 'smooth' }); return bad.querySelector('input').focus({ preventScroll: true }); }
    const btn = form.querySelector('.big-btn'), plus = look.find(p => p.extra);
    btn.disabled = true;
    try {
      const r = await call('POST', '/reply', { rev: D.rev, people: look.filter(p => !p.extra).map(({ yes, meal, diet }) => ({ yes, meal, diet })), plus: plus ? { name: plus.name.trim(), meal: plus.meal, diet: plus.diet } : null, song: extra.song, note: extra.note });
      D.rev = r.rev; D.reply = r.reply;
    } catch (x) {
      btn.disabled = false;
      if (x.code === 'changed') { const d = await call('GET').catch(() => null); if (d) { D = d; look = fromReply(d.reply); extra = { song: d.reply?.song || '', note: d.reply?.note || '' }; show(); } }
      if (x.code === 'closed') D.closed = true;
      return D.closed ? done(look.some(p => p.yes), x.message) : (draw(x.message), form.querySelector('[data-all]').focus?.());
    }
    const any = look.some(p => p.yes);
    sentAt = performance.now(); done(any); S3?.send(any); $('#reply').focus({ preventScroll: true }); scrollTo({ top: END * unit, behavior: still() ? 'instant' : 'smooth' });
  });
  function done(any, msg = '') {
    const y = look.filter(p => p.yes), n = look.filter(p => !p.yes);
    const head = !D.reply ? `<h2>Replies are closed</h2><p class="soft">${esc(msg || `Replies closed on ${C.by}. Message ${D.couple} if something changed.`)}</p>`
      : `<h2>${any ? `See you there, ${esc(list(y.map(p => p.name)))}.` : `We’ll miss you, ${esc(list(n.map(p => p.name)))}.`}</h2><p class="soft">${esc(msg) || (any ? `Your reply is with ${esc(D.couple)}.` : `${esc(D.couple)} know you can’t make it.`)}</p>`;
    form.innerHTML = head + (D.reply ? `<ul class="sum">${look.map(p => `<li><b>${esc(p.name)}</b><span>${p.yes ? esc([p.meal, p.diet].filter(Boolean).join(', ') || 'Will be there') : 'Can’t make it'}</span></li>`).join('')}</ul>` : '') +
      (any && D.reply ? `<button type="button" class="btn big-btn" data-ics>Add it to my calendar</button>` : '') +
      (D.closed ? '' : `<button type="button" class="quiet wide" data-again>Change ${our} reply</button><p class="soft small">You can change it until ${esc(C.by)} with the same link.</p>`) +
      (D.reply && !D.preview ? `<button type="button" class="quiet wide" data-forget>Delete my reply</button>` : '') + `<p class="err" role="alert" data-all></p>` + privacy;
  }
  function calendar() {
    const d = D.date.replace(/-/g, ''), s = v => String(v).replace(/([,;\\])/g, '\\$1').replace(/\n/g, ' ');
    const when = S.time ? [`DTSTART:${d}T${S.time.replace(':', '')}00`, `DTEND:${d}T235900`] : [`DTSTART;VALUE=DATE:${d}`];
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Toast Roll//Invitation//EN', 'BEGIN:VEVENT', `UID:${token.slice(0, 8)}-${d}@toastroll.com`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, ...when, `SUMMARY:${s(D.couple)}’s wedding`, ...(C.venue ? [`LOCATION:${s(C.venue)}`] : []), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = 'wedding.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  if (D.reply || D.closed) done(look.some(p => p.yes)); else draw();
  layout(true); requestAnimationFrame(frame);
  (async () => {
    try {
      const cv = $('#gl'); cv.addEventListener('webglcontextlost', () => { gone = true; root.classList.add('no3d'); });
      L3 = await import('./scene.js');
      S3 = await L3.stage(cv, { still, wedding: C, to: amp(names), look: S.paper, photo: '/home/bg-day.webp' }); size(); show(); root.classList.add('ready');
    } catch (e) { console.warn(e); root.classList.add('no3d'); }
  })();
  if (location.hash === '#reply') { history.replaceState(null, '', location.pathname + location.search); toReply(); }
}
