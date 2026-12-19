// The pinned scene: one scroll through the wedding day, and the three full-screen planners that open from it
import { animate, createDraggable, stagger, spring, utils, svg } from './vendor/anime.js';
import { $, $$, clamp, clock, IMG, inout, isWide, mix, out, roll, splitWords, step, still } from './kit.js';
import { build3, calm, pieces, queue } from './load3d.js';
import { price } from './price.js';

const LAST = 7,
  T = [1035, 1065, 1110, 1155, 1200, 1260, 1320, 1410]; // 17:15 to 23:30
const [HERO, TABLE, SEATS, TEAM, LATE, DANCE, VOICE, SKY] = [0, 1, 2, 3, 4, 5, 6, 7];
const stage = $('.stage'),
  screen = $('#screen'),
  says = $$('.say'),
  sayB = [];
let W,
  H,
  FW,
  FH,
  clay = null,
  phone3 = null;
// in a short window the table sits lower, so the sky keeps room for the name
const drop = () => Math.max(0, FH - H) * 0.32;

/* ---------- things pinned to the photograph, in its own pixels (2720 x 1530) ---------- */
const pin = (x, y) => `left:${x / 27.2}%;top:${y / 15.3}%`;
$('.flames').innerHTML = [
  [192, 1058],
  [262, 1052],
  [631, 1050],
  [667, 1060],
  [1120, 1060],
  [1145, 1046],
  [1584, 1045],
  [1618, 1058],
  [2107, 1045],
  [2134, 1050],
  [2509, 1048],
  [2556, 1060],
]
  .map(([x, y], i) => `<i style="${pin(x, y)};animation-delay:-${(i * 0.37) % 2.1}s;animation-duration:${1.5 + ((i * 0.29) % 1)}s"></i>`)
  .join('');
const CHAIRS = [303, 598, 890, 1210, 1501, 1817, 2124, 2437];

const back = $('#back'),
  front = $('#front'),
  bx = back.getContext('2d'),
  fx = front.getContext('2d');
function size() {
  W = stage.clientWidth;
  H = stage.clientHeight;
  FW = Math.max(W, (H * 16) / 9);
  FH = (FW * 9) / 16;
  stage.style.setProperty('--fw', FW + 'px');
  stage.style.setProperty('--fh', FH + 'px');
  const tall = W / H <= 0.8,
    cta = $('.say .cta'),
    top = $('.copy').offsetTop + cta.offsetTop + cta.offsetHeight,
    gap = H + drop() - FH * (tall ? 0.3 : 0.325) - top - (tall ? 22 : 16);
  const ws = Math.min(W * (tall ? 0.375 : 0.21), gap / (tall ? 1.5 : 0.79));
  stage.style.setProperty('--ws', Math.max(64, ws) + 'px');
  stage.classList.toggle('noname', ws < 52); // no room for the big name: the header has it
  const d = Math.min(devicePixelRatio || 1, 1.5);
  for (const c of [back, front]) {
    c.width = W * d;
    c.height = H * d;
    c.getContext('2d').setTransform(d, 0, 0, d, 0, 0);
  }
  says.forEach((e, i) => (sayB[i] = $('.copy').offsetTop + e.offsetTop + Math.max(...[...e.children].map(k => k.offsetTop + k.offsetHeight))));
  narrow();
  // phones: 1.5x is about half the pixels of 2x and clay still looks sharp; 2x made scrolling stutter (Dec 2026)
  const d3 = Math.min(devicePixelRatio || 1, isWide() ? 2 : 1.5);
  phone3?.size(W, H, d3);
  clay?.size(W, H, d3);
  line();
  $('.space').style.perspective = (phone3 ? phone3.dist : H / 2 / Math.tan((13 * Math.PI) / 180)) + 'px';
}

/* ---------- camera and light ---------- */
// zoom, sideways, down. At stop 1 the camera has flown into the table
const CAMW = [
    [1.05, 0, 0],
    [2.2, 0, 0.1],
    [1.62, 0.07, 0.1],
    [1.2, -0.04, 0],
    [1.34, -0.09, 0.02],
    [1.16, 0.05, 0],
    [1.3, -0.03, 0.03],
    [1.05, 0, 0],
  ],
  CAMP = [
    [1.03, 0, 0],
    [2, 0, 0.06],
    [1.12, 0.06, -0.07],
    [1.14, 0, -0.1],
    [1.2, 0, -0.1],
    [1.12, 0, -0.12],
    [1.18, 0, -0.1],
    [1.03, 0, 0],
  ];
let intro = 1,
  px = 0,
  py = 0,
  mx = 0,
  my = 0,
  flash = 0,
  dusk = 0;
const el = {
  bg: $('.bg'),
  fg: $('.fg'),
  word: $('.word'),
  bn: $('.bg .night'),
  fd: $('.fg .sunlit'),
  fn: $('.fg .night'),
  glow: $('.glow'),
  flames: $('.flames'),
  dusk: $('.dusk'),
  shade: $('.shade'),
  veil: $('.veil'),
  foot: $('.foot'),
  close: $('.close'),
  names: $('.names'),
};
const show = (e, v) => {
  e.style.opacity = v.toFixed(3);
  e.style.visibility = v < 0.004 ? 'hidden' : 'visible';
};
const seg = c => {
  const i = Math.min(LAST - 1, Math.floor(c));
  return [i, step(0, 1, c - i)];
};
const shot = { cx: 0, half: 0 };
function light(c, dt) {
  const [i, t] = seg(c),
    wide = isWide(),
    cam = wide ? CAMW : CAMP,
    a = cam[i],
    b = cam[i + 1];
  const z = mix(a[0], b[0], t) + intro * 0.22,
    x = mix(a[1], b[1], t) * FW,
    y = mix(a[2], b[2], t) * FH,
    sit = drop();
  mx += (px - mx) * (1 - Math.exp(-dt * 0.005));
  my += (py - my) * (1 - Math.exp(-dt * 0.005));
  const put = (e, d, dy = 0) =>
    (e.style.transform = `translate3d(${(x * d - mx * 16 * d).toFixed(2)}px,${(y * d - my * 5 * d + dy + sit).toFixed(2)}px,0) scale(${(
      1 +
      (z - 1) * d +
      (1 - d) * 0.04
    ).toFixed(4)})`);
  put(el.bg, 0.25);
  put(el.fg, 1);
  // the close-up of the table card: we push in, then pull back out to the chairs
  const near = step(0.42, 0.82, c) * (1 - step(1.18, 1.58, c)),
    tall = W / H <= 0.8,
    big = clamp((H * 0.86) / (FH * 0.583), 1.06, 1.24),
    nz = tall
      ? Math.max(0.8, W / (H * 0.8) + 0.015) * mix(1.1, 1, step(0.4, 1, c))
      : mix(1.02, big, step(0.35, 1, c)) - (c > 1 ? (big - 1.04) * 0.7 * step(1, 1.6, c) : 0),
    slack = (FW * nz) / 2 - W / 2,
    nx = tall ? 0 : Math.min(W * 0.13, Math.max(0, slack - 14));
  show(el.close, near);
  el.close.style.transform = `translate3d(${(nx - mx * 13).toFixed(1)}px,${(tall
    ? cardY
    : Math.min(FH * nz - H - 6, Math.max(0, 0.514 * nz * FH - 0.475 * H)) - Math.min(5, FH * nz - H - 6) * my
  ).toFixed(1)}px,0) scale(${nz.toFixed(4)})`;
  shot.cx = W / 2 + nx;
  shot.half = FW * nz * (tall ? 0.1 : 0.133);
  const covered = near > 0.996 && !tall;
  el.fg.style.visibility = covered ? 'hidden' : 'visible';
  // the name sinks behind the table and returns for the fireworks
  const sink = c < 2.5 ? step(0.08, 0.7, c) : 1 - step(LAST - 0.75, LAST - 0.12, c);
  put(el.word, 0.45, sink * FH * 0.5 - (c > 2.5 ? 1 - sink : 0) * FH * (tall ? 0.085 : 0.075));
  show(el.word, 1 - step(0.75, 1, sink));
  const n = (dusk = step(2.5, 3.6, c)),
    crowd = step(2.45, 2.95, c);
  show(el.bn, clamp(n - flash * 0.35));
  show(el.fn, crowd);
  el.fd.style.visibility = crowd > 0.996 ? 'hidden' : 'visible';
  show(el.names, 1 - step(2.3, 2.55, c));
  const lamp = step(2.2, 3.3, c);
  show(el.glow, lamp * 0.95);
  show(el.flames, 0.25 + 0.75 * lamp);
  show(el.dusk, Math.sin(Math.PI * step(1.9, 3.5, c)) * 0.7);
  show(el.shade, mix(0.5, 0.95, step(0.3, 1, c)) * (1 - 0.5 * step(LAST - 0.7, LAST, c)));
  show(el.veil, step(0.35, 0.9, c) * (1 - step(LAST - 0.7, LAST - 0.2, c)));
  show(el.foot, wide ? mix(0.35, 0.75, step(2, 3, c)) : mix(0.35, 0.9, step(1.6, 2.6, c)));
}

/* ---------- petals: one throw as the page opens, or wherever you tap ---------- */
const sprite = (r, g, b, blur) => {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const x = c.getContext('2d');
  x.filter = blur ? `blur(${blur}px)` : 'none';
  const q = x.createLinearGradient(20, 20, 76, 80);
  q.addColorStop(0, `rgb(${r},${g},${b})`);
  q.addColorStop(1, `rgb(${(r * 0.82) | 0},${(g * 0.66) | 0},${(b * 0.64) | 0})`);
  x.fillStyle = q;
  x.beginPath();
  x.moveTo(48, 82);
  x.bezierCurveTo(12, 62, 16, 20, 40, 16);
  x.quadraticCurveTo(48, 24, 56, 15);
  x.bezierCurveTo(82, 22, 84, 62, 48, 82);
  x.fill();
  return c;
};
const tint = [
    [255, 244, 232],
    [250, 205, 196],
    [255, 190, 150],
    [238, 150, 150],
    [255, 226, 205],
  ],
  near = tint.map(t => sprite(...t, 7)),
  sharp = tint.map(t => sprite(...t, 0));
let petals = [];
function toss(x, y, n, power = 1) {
  if (still.matches) return;
  const u = (Math.max(H, 620) / 900) * power;
  for (let i = 0; i < n; i++) {
    const big = i % 13 === 0,
      a = -Math.PI / 2 + (Math.random() - 0.5) * 2.3,
      v = (0.75 + Math.random() * 1.55) * u;
    petals.push({
      x: x + (Math.random() - 0.5) * W * 0.12,
      y,
      vx: Math.cos(a) * v * 1.5,
      vy: Math.sin(a) * v * 1.25,
      s: big ? 46 + Math.random() * 50 : 9 + Math.random() * 17,
      im: (big ? near : sharp)[i % 5],
      r: Math.random() * 6.3,
      vr: (Math.random() - 0.5) * 0.009,
      f: Math.random() * 6.3,
      vf: 0.003 + Math.random() * 0.007,
      q: Math.random() * 6.3,
    });
  }
  petals = petals.slice(-420);
}
let fxOn = false,
  bxOn = false;
function drawPetals(dt, now) {
  if (!petals.length && !fxOn) return; // empty and already clear: an untouched canvas costs the phone nothing
  fx.clearRect(0, 0, W, H);
  fxOn = petals.length > 0;
  if (!fxOn) return;
  const d = Math.min(devicePixelRatio || 1, 1.5);
  petals = petals.filter(p => p.y < H + 80);
  const drag = Math.exp(-dt * 0.0021);
  for (const p of petals) {
    p.vx *= drag;
    p.vy = p.vy * drag + 0.00042 * dt;
    p.x += (p.vx + Math.sin(now * 0.0016 + p.q) * 0.045) * dt;
    p.y += p.vy * dt;
    p.r += p.vr * dt;
    p.f += p.vf * dt;
    const co = ((Math.cos(p.r) * p.s) / 96) * d,
      si = ((Math.sin(p.r) * p.s) / 96) * d,
      fl = 0.18 + 0.82 * Math.abs(Math.cos(p.f));
    fx.setTransform(co, si, -si * fl, co * fl, p.x * d, p.y * d);
    fx.globalAlpha = p.s > 40 ? 0.8 : 1;
    fx.drawImage(p.im, -48, -48);
  }
  fx.setTransform(d, 0, 0, d, 0, 0);
  fx.globalAlpha = 1;
}

/* ---------- fireworks: rockets, shells with falling tails, a glow that lights the table ---------- */
const HUE = [
  ['#fff3cf', '#ffb765'],
  ['#ffe1ea', '#ff6f91'],
  ['#fff', '#8fb4ff'],
  ['#fff0d8', '#ff8a4c'],
  ['#f3e6ff', '#b48bff'],
];
let rockets = [],
  shells = [],
  next = 0,
  salvo = 0;
const launch = (x, y, r) => rockets.push({ x, y, r, t: 0, x0: x + (Math.random() - 0.5) * W * 0.08 });
function shell(x, y, r = Math.min(W * 0.42, H * 0.36) * (0.75 + Math.random() * 0.5)) {
  const willow = Math.random() < 0.3,
    n = isWide() ? 150 : 90,
    [core, hue] = HUE[Math.floor(Math.random() * 5)];
  flash = Math.min(1, flash + 0.75);
  shells.push({
    x,
    y,
    r,
    core,
    hue,
    t: 0,
    life: willow ? 3100 : 2100,
    g: willow ? 0.34 : 0.15,
    p: Array.from({ length: n }, () => {
      const u = Math.random() * 2 - 1,
        a = Math.random() * 6.283,
        s = Math.sqrt(1 - u * u),
        v = 0.86 + Math.random() * 0.2;
      return [Math.cos(a) * s * v, u * v, Math.random() * 6.3];
    }),
  });
}
function sky(c, dt, now) {
  if (!bxOn && !rockets.length && !shells.length && c <= LAST - 0.35) return; // same: nothing to draw, nothing to clear
  bx.clearRect(0, 0, W, H);
  bxOn = rockets.length + shells.length > 0 || c > LAST - 0.35;
  flash *= Math.exp(-dt * 0.0042);
  const live = c > LAST - 0.35;
  if (still.matches) {
    if (live && !shells.length)
      for (const [x, y] of [
        [0.22, 0.3],
        [0.52, 0.2],
        [0.8, 0.32],
      ]) {
        shell(x * W, y * H);
        shells.at(-1).t = 0.3;
      }
    if (!live) shells = [];
    flash = 0;
  } else if (live) {
    if (now > next) {
      const first = salvo < 5;
      launch(W * (first ? [0.5, 0.22, 0.78, 0.36, 0.64][salvo] : 0.1 + Math.random() * 0.8), H * (0.14 + Math.random() * 0.24));
      salvo++;
      next = now + (first ? 150 : 300 + Math.random() * 520);
    }
  } else salvo = 0;
  bx.globalCompositeOperation = 'lighter';
  bx.lineCap = 'round';
  rockets = rockets.filter(k => {
    k.t += dt / 780;
    if (k.t >= 1) {
      shell(k.x, k.y, k.r);
      return false;
    }
    const at = t => {
        const e = 1 - (1 - t) ** 2.2;
        return [mix(k.x0, k.x, e), mix(H * 0.74, k.y, e)];
      },
      [x, y] = at(k.t),
      [u, v] = at(Math.max(0, k.t - 0.12)),
      g = bx.createLinearGradient(u, v, x, y);
    g.addColorStop(0, '#ffb76500');
    g.addColorStop(1, '#fff3cf');
    bx.strokeStyle = g;
    bx.globalAlpha = 1 - k.t * 0.6;
    bx.lineWidth = 2.4;
    bx.beginPath();
    bx.moveTo(u, v);
    bx.lineTo(x, y);
    bx.stroke();
    return true;
  });
  shells = shells.filter(s => still.matches || (s.t += dt / s.life) < 1);
  for (const s of shells) {
    const pos = t => [1 - Math.exp(-5.2 * t), s.g * s.r * 4 * t * t],
      fade = (1 - s.t) ** 1.15 * step(LAST - 1, LAST - 0.6, c),
      q = Math.max(0, 1 - s.t * 4.5);
    if (q > 0) {
      const R = s.r * 1.7,
        g = bx.createRadialGradient(s.x, s.y, 0, s.x, s.y, R);
      g.addColorStop(0, s.core);
      g.addColorStop(0.12, s.hue);
      g.addColorStop(1, '#0000');
      bx.globalAlpha = q * q * 0.75;
      bx.fillStyle = g;
      bx.fillRect(s.x - R, s.y - R, 2 * R, 2 * R);
    }
    for (const [from, to, w, a, col] of [
      [0.17, 0.08, 1.6, 0.45, s.hue],
      [0.09, 0.03, 2.6, 0.85, s.hue],
      [0.04, 0, 3.4, 1, s.core],
    ]) {
      const [e0, g0] = pos(Math.max(0, s.t - from)),
        [e1, g1] = pos(Math.max(0, s.t - to));
      bx.strokeStyle = col;
      bx.globalAlpha = a * fade;
      bx.lineWidth = w;
      bx.beginPath();
      for (const [x, y] of s.p) {
        bx.moveTo(s.x + x * s.r * e0, s.y + y * s.r * e0 + g0);
        bx.lineTo(s.x + x * s.r * e1, s.y + y * s.r * e1 + g1);
      }
      bx.stroke();
    }
    if (s.t > 0.4) {
      const [e, g] = pos(s.t);
      bx.fillStyle = '#fff';
      bx.globalAlpha = Math.min(1, fade * 2.2);
      for (const [x, y, k] of s.p) if (Math.sin(now * 0.03 + k * 9) > 0.72) bx.fillRect(s.x + x * s.r * e - 1.2, s.y + y * s.r * e + g - 1.2, 2.4, 2.4);
    }
  }
  bx.globalAlpha = 1;
  bx.globalCompositeOperation = 'source-over';
}

const rolls = $$('.roll');
rolls.forEach(r => roll(r, clock(+r.dataset.t), true));

/* ---------- the people. x and feet are shares of the screen, h is their height ---------- */
const SUP = {
  luca: {
    n: 'Luca',
    r: 'DJ',
    l: 'Italiano',
    next: 'Prossimo',
    moved: 'spostato di +{n} min',
    rows: [
      [1200, 'Discorsi', 'Microfono 2, al tavolo 1'],
      [1245, 'Torta'],
      [1260, 'Primo ballo'],
      [1264, 'Pista aperta'],
    ],
    call: 'Chiama',
    w: 0.5,
  },
  elena: {
    n: 'Elena',
    r: 'Fotógrafa',
    l: 'Español',
    next: 'Siguiente',
    moved: 'movido +{n} min',
    rows: [
      [1200, 'Discursos', 'Ambas familias juntas'],
      [1245, 'Tarta'],
      [1260, 'Primer baile'],
      [1290, 'Bengalas'],
    ],
    call: 'Llamar',
    w: 0.4,
  },
  joao: {
    n: 'João',
    r: 'Catering',
    l: 'Português',
    next: 'A seguir',
    moved: 'alterado +{n} min',
    rows: [
      [1200, 'Discursos', 'Espumante servido antes'],
      [1245, 'Bolo'],
      [1260, 'Champanhe'],
      [1320, 'Ceia'],
    ],
    call: 'Ligar',
    w: 0.44,
  },
  claire: {
    n: 'Claire',
    r: 'Fleuriste',
    l: 'Français',
    next: 'Ensuite',
    moved: 'décalé de +{n} min',
    rows: [
      [1245, 'Gâteau', 'Fleurs fraîches autour'],
      [1260, 'Première danse'],
      [1290, 'Pétales'],
      [1320, 'Bouquet à emporter'],
    ],
    call: 'Appeler',
    w: 0.42,
  },
};
const ORDER = ['elena', 'luca', 'joao', 'claire'],
  people = {};
for (const [k, src, w] of [...ORDER.map(k => [k, k, SUP[k].w]), ['planner', '', 0.42], ['pair', '', 0.8], ['nonna', '', 0.42], ['watch', '', 0.8]]) {
  const d = document.createElement('div');
  d.className = 'who3';
  if (!SUP[k]) {
    d.setAttribute('role', 'img');
    d.setAttribute(
      'aria-label',
      {
        planner: 'Giulia, the wedding planner, tapping a phone',
        pair: 'The couple’s first dance',
        nonna: 'A grandmother leaving a voice note on a phone',
        watch: 'The couple watching fireworks with a sparkler',
      }[k]
    );
  }
  d.innerHTML = SUP[k]
    ? `<img fetchpriority="low" src="${IMG}${k}.webp" alt=""><button type="button" aria-label="See ${SUP[k].n}’s page. ${SUP[k].r}"></button>`
    : '';
  $('#cast').append(d);
  people[k] = { e: d, w, at: -1e9, x: 0, y: 0, h: 0, o: 0 };
  if (SUP[k]) {
    const l = document.createElement('div');
    l.className = 'dot';
    l.textContent = SUP[k].n;
    l.setAttribute('aria-hidden', 'true');
    $('#cast').append(l);
    people[k].l = l;
    $('button', d).onclick = () => pick(k);
  }
}
let PX = 0,
  PS = 1; // phone centre and scale on wide screens
// on a phone-sized window the whole handset stands on the right and the people share the column on its left
const M = {};
function narrow() {
  const side = W > H,
    words = Math.max(sayB[TEAM], sayB[LATE], sayB[DANCE], sayB[VOICE]),
    rail = $('.rail').offsetTop,
    top = side ? 70 : words + 14,
    bottom = side ? H - 12 : rail - 12,
    S = Math.max(0.3, Math.min((bottom - top) / 664, (W * 0.52) / 318)),
    h = 664 * S,
    y = (top + bottom) / 2;
  Object.assign(M, { S, side, x: W - 12 - 159 * S, y, l: 8, w: W - 12 - 318 * S - 16, t: y - h / 2, b: y + h / 2, h });
  if (side) Object.assign(M, { l: 20, w: M.w - 20, t: words + 8, b: rail - 8, h: Math.max(90, rail - words - 16) }); // sideways: words and people on the left, handset full height
  stage.classList.toggle('mini', h < 370);
  stage.classList.toggle('tiny', h < 325);
  stage.classList.toggle('micro', h < 230);
  screen.style.setProperty('--k', Math.max(1 / S, 1.45).toFixed(4) + 'px');
}
const pose = (k, s) => {
  const wide = isWide(),
    i = ORDER.indexOf(k),
    off = o => ({ x: 0.5, f: 1.06, h: 0.5, o: 0, ...o });
  if (wide) {
    const left = 20 / W,
      room = (PX - 150 * PS - 34) / W - left; // space to the left of the phone
    const hT = Math.min(0.565, (room * W) / H / 2.02, 0.965 - (sayB[TEAM] + 16) / H),
      hL = Math.min(0.47, (room * 0.66 * W) / H / 1.75, 0.95 - (sayB[LATE] + 88) / H);
    if (i >= 0) {
      if (s === TEAM) return { x: left + room * [0.125, 0.375, 0.635, 0.885][i], f: 0.965, h: hT, o: 1 };
      if (s === LATE) return { x: left + room * [0.075, 0.235, 0.415, 0.585][i], f: 0.95, h: hL, o: 1 };
      if (s === DANCE && k === 'luca') return { x: left + room * 0.36, f: 0.9, h: 0.36, o: 1 };
      if (s === DANCE && k === 'elena') return { x: left + room * 0.1, f: 1.03, h: 0.6, o: 1 };
      return off({ x: left + room * [0.125, 0.375, 0.635, 0.885][i] + (s === SEATS ? 0.0 : 0), h: hT, f: s === SEATS ? 1.62 : 1.1 });
    }
    if (k === 'planner')
      return s === LATE
        ? {
            x: left + room * 0.865,
            f: 1.14 - Math.max(0, 0.9 - ((room * W) / H) * 0.72) * 0.3,
            h: Math.min(0.9, 1.1 - 76 / H, ((room * W) / H) * 0.72),
            o: 1,
          }
        : off({ x: left + room * (s === TEAM ? 1.05 : 0.9), f: 1.2, h: 0.9 });
    if (k === 'pair')
      return s === DANCE
        ? { x: left + room * 0.76, f: 0.985, h: Math.min(0.78, 0.975 - (sayB[DANCE] + 14) / H), o: 1 }
        : off({ x: left + room * 0.76, f: 1.04, h: 0.72 });
    if (k === 'nonna')
      return s === VOICE
        ? { x: left + room * 0.7, f: 1.05, h: Math.min(0.86, 1.04 - 76 / H, ((room * W) / H) * 0.9), o: 1 }
        : off({ x: left + room * 0.7, f: 1.2, h: 0.8 });
    return s === SKY ? { x: 1 - (0.39 * 0.43 * H + 16) / W, f: 0.975, h: 0.43, o: 1 } : off({ x: 0.9, f: 1.1, h: 0.64 });
  }
  if (M.side) {
    const at = (f, h) => ({ x: (M.l + M.w * f) / W, f: M.b / H, h: h / H }),
      h = M.h;
    if (i >= 0) {
      const q = at([0.125, 0.375, 0.625, 0.875][i], h);
      return s === TEAM ? { ...q, o: 1 } : off(q);
    }
    if (k === 'planner') {
      const q = at(0.14, h);
      return s === LATE ? { ...q, o: 1 } : off(q);
    }
    if (k === 'pair') {
      const q = at(0.5, h);
      return s === DANCE ? { ...q, o: 1 } : off(q);
    }
    if (k === 'nonna') {
      const q = at(0.5, h);
      return s === VOICE ? { ...q, o: 1 } : off(q);
    }
  }
  if (i >= 0) {
    const h = Math.min(M.h * 0.56, M.w * 1.2),
      r = i >> 1,
      q = { x: (M.l + M.w * [0.26, 0.74][i % 2]) / W, f: (r ? M.b : Math.max(M.t + h + 4, M.b - M.h * 0.52)) / H, h: h / H };
    return s === TEAM ? { ...q, o: 1 } : off(q);
  }
  if (k === 'planner') {
    const h = Math.min(M.h, M.w * 2.15),
      q = { x: (M.l + M.w * 0.5) / W, f: (M.t + h) / H, h: h / H };
    return s === LATE ? { ...q, o: 1 } : off(q);
  }
  if (k === 'pair') {
    const h = Math.min(M.h * 0.9, M.w * 1.35),
      q = { x: (M.l + M.w * 0.5) / W, f: (M.y + h / 2) / H, h: h / H };
    return s === DANCE ? { ...q, o: 1 } : off(q);
  }
  if (k === 'nonna') {
    const h = Math.min(M.h * 0.94, M.w * 2),
      q = { x: (M.l + M.w * 0.46) / W, f: (M.y + h / 2) / H, h: h / H };
    return s === VOICE ? { ...q, o: 1 } : off(q);
  }
  return s === SKY ? { x: 1 - (0.39 * 0.25 * H + 8) / W, f: 0.735, h: 0.25, o: 1 } : off({ x: 0.765, f: 0.88, h: 0.36 });
};
let chosen = 'luca',
  picked = false;
function crowd(c, now) {
  const [i, t] = seg(c),
    list = {};
  for (const k in people) {
    const p = people[k],
      a = pose(k, i),
      b = pose(k, i + 1),
      o = a.o && b.o ? 1 : a.o ? 1 - step(0.12, 0.52, t) : b.o ? step(0.42, 0.86, t) : 0;
    // they walk up from below the picture rather than fading in
    const rise = 1 - (1 - o) ** 2,
      q = (now - p.at) / 1000,
      calm = still.matches;
    p.h = mix(a.h, b.h, t) * H;
    p.x = mix(a.x, b.x, t) * W - mx * 24 * (p.h / H);
    p.y = mix(a.f, b.f, t) * H + (1 - rise) * (H + p.h - mix(a.f, b.f, t) * H) * 1.02;
    p.o = o;
    p.e.style.visibility = o < 0.004 ? 'hidden' : 'visible';
    if (p.l) p.l.style.opacity = 0;
    if (o < 0.004) continue;
    p.e.style.height = '900px';
    p.e.style.width = 900 * p.w + 'px';
    const s = p.h / 900;
    p.e.style.transform = `translate3d(${(p.x - 450 * p.w * s).toFixed(1)}px,${(p.y - p.h).toFixed(1)}px,0) scale(${s.toFixed(4)})`;
    list[k === 'planner' ? 'giulia' : k] = {
      x: p.x,
      y: p.y,
      h: p.h,
      z: (k === 'planner' ? 0.16 : k === 'elena' && c > 4.5 ? 0.12 : k === 'pair' ? 0.06 : !isWide() && (k === 'joao' || k === 'claire') ? 0.1 : 0) * H,
      wave: calm ? 0 : step(0, 0.28, q) * (1 - step(1.5, 2.1, q)),
      hop: calm || q < 0 || q > 0.46 ? 0 : Math.sin((q / 0.46) * Math.PI),
    };
    if (p.l) {
      const v = 1 - Math.min(1, Math.abs(c - TEAM) * 2.6);
      p.l.style.opacity = v;
      if (v)
        p.l.style.transform = `translate(-50%,0) translate3d(${p.x.toFixed(1)}px,${(isWide()
          ? p.y - p.h * 0.36
          : !M.side && (k === 'elena' || k === 'luca')
          ? Math.min(p.y - 34, M.b - p.h - 26)
          : p.y - 34
        ).toFixed(1)}px,0)`;
    }
  }
  clay?.draw(list, still.matches ? 1.2 : now / 1000, dusk, still.matches ? 0 : mx, my);
}

/* ---------- the phone ---------- */
stage.classList.add('nogl');
function cast3() {
  build3('cast', $('#clay'), ['elena', 'luca', 'joao', 'claire', 'giulia', 'pair', 'nonna', 'watch'], () => {
    clay = null;
    stage.classList.remove('clay');
  })
    .then(o => {
      clay = o;
      stage.classList.add('clay');
      size();
    })
    .catch(() => {});
  build3('phone', $('#gl'), { w: 300, h: 640, r: 46 }, () => {
    phone3 = null;
    stage.classList.add('nogl');
    size();
  })
    .then(o => {
      phone3 = o;
      stage.classList.remove('nogl');
      size();
    })
    .catch(() => {});
}
const hand = s => {
  const wide = isWide();
  if (wide) {
    const S = Math.min(1.02, (H * 0.76) / 664);
    PS = S;
    PX = W - clamp(W * 0.055, 24, 90) - 158 * S;
    const y = H * 0.5 + 18;
    return [
      { x: PX + 60, y: H * 1.75, rx: 0.5, ry: -3.6, rz: 0.3, s: S, o: 0 },
      { x: PX + 60, y: H * 1.75, rx: 0.5, ry: -3.6, rz: 0.3, s: S, o: 0 },
      { x: PX + 60, y: H * 1.6, rx: 0.4, ry: -3.3, rz: 0.28, s: S, o: 0 },
      { x: PX, y, rx: 0.03, ry: -0.3, rz: 0.02, s: S, o: 1 },
      { x: PX - 8, y: y - 2, rx: 0.05, ry: -0.17, rz: 0.015, s: S * 1.04, o: 1 },
      { x: PX, y, rx: 0.03, ry: -0.34, rz: 0.03, s: S, o: 1 },
      { x: PX - 4, y, rx: 0.04, ry: -0.22, rz: 0.015, s: S * 1.02, o: 1 },
      { x: PX + 50, y: H * 1.7, rx: 0.5, ry: 2.9, rz: -0.2, s: S, o: 0 },
    ][s];
  }
  const { S, x, y } = M,
    up = { x, y: H * 1.8, rx: 0.4, ry: -3.3, rz: 0.2, s: S, o: 0 };
  return [
    up,
    up,
    up,
    { x, y, rx: 0.02, ry: -0.12, rz: 0, s: S, o: 1 },
    { x, y, rx: 0.02, ry: -0.08, rz: 0, s: S, o: 1 },
    { x, y, rx: 0.02, ry: -0.12, rz: 0, s: S, o: 1 },
    { x, y, rx: 0.02, ry: -0.08, rz: 0, s: S, o: 1 },
    { ...up, ry: 2.8, rz: -0.2 },
  ][s];
};
let press = 0,
  ph = { x: 0, y: 0, s: 1, o: 0 },
  glOn = false;
function holdPhone(c, dt, now) {
  const [i, t] = seg(c),
    a = hand(i),
    b = hand(i + 1),
    q = {};
  for (const k in a) q[k] = mix(a[k], b[k], t);
  const live = c > SEATS + 0.04 && c < SKY - 0.04;
  q.o = live ? 1 : 0;
  press *= Math.exp(-dt * 0.006);
  if (!still.matches) {
    q.ry += mx * 0.1 + Math.sin(now * 0.0007) * 0.022;
    q.rx += -my * 0.05 + Math.sin(now * 0.0009 + 1) * 0.014 + press * 0.05;
    q.y += Math.sin(now * 0.0011) * 5;
  }
  q.z = -press * 26;
  ph = q;
  const facing = Math.cos(q.ry) > 0.05;
  screen.style.visibility = live && facing ? 'visible' : 'hidden';
  if (live) {
    glOn = true;
    phone3?.draw(q, dusk);
    const z = phone3 ? phone3.z * q.s : 0; // same pose as the 3D body, nudged out to the glass
    screen.style.transform = `translate3d(${q.x.toFixed(2)}px,${q.y.toFixed(2)}px,${(q.z || 0).toFixed(2)}px) rotateX(${-q.rx}rad) rotateY(${
      q.ry
    }rad) rotateZ(${-q.rz}rad) scale(${q.s}) translateZ(${z.toFixed(2)}px)`;
    $('.space').style.perspectiveOrigin = '50% 50%';
    screen.style.setProperty('--gl', (50 + q.ry * 130).toFixed(1) + '%');
  } else if (glOn) {
    glOn = false;
    phone3?.clear();
  }
  $('.space').style.display = live ? 'block' : 'none';
  stage.style.setProperty('--pad', 0);
}
const views = { [TEAM]: $('#v-sup'), [LATE]: $('#v-late'), [DANCE]: $('#v-song'), [VOICE]: $('#v-voice') };
let view = null;
function face(n) {
  const v = views[n] || (n < TEAM ? views[TEAM] : views[VOICE]);
  if (v === view) return;
  const o = view;
  view = v;
  for (const e of Object.values(views)) e.inert = e !== v;
  for (const e of Object.values(views))
    if (e !== v && e !== o) {
      utils.remove(e);
      e.style.visibility = 'hidden';
    }
  utils.remove(v);
  v.style.visibility = 'visible';
  if (still.matches || !o) {
    v.style.opacity = 1;
    v.style.transform = 'none';
    if (o) o.style.visibility = 'hidden';
    return;
  }
  utils.remove(o);
  animate(o, {
    opacity: 0,
    translateX: -40,
    duration: 200,
    ease: out,
    onComplete: () => {
      if (view !== o) o.style.visibility = 'hidden';
    },
  });
  animate(v, { opacity: [0, 1], translateX: [60, 0], duration: 520, delay: 60, ease: out });
}

/* ---------- whose page is on the phone ---------- */
function page(k) {
  const s = SUP[k],
    [a, ...rest] = s.rows;
  $('#face').src = IMG + k + '.webp';
  $('#sname').textContent = s.n;
  $('#srole').textContent = s.r;
  $('#slang').textContent = s.l;
  $('#snext').textContent = s.next;
  $('#s0').dataset.t = a[0];
  roll($('#s0'), clock(a[0] + movedBy(a[0])), true);
  $('#s0t').textContent = a[1];
  $('#snote').textContent = a[2];
  $('#smoved').textContent = movedBy(a[0]) ? s.moved.replace('{n}', late) : '';
  $('#scall').textContent = s.call;
  $('#srows').innerHTML = rest.map(([t, n]) => `<p class="r"><span>${n}</span><b class="roll" data-t="${t}"></b></p>`).join('');
  $$('#srows .roll').forEach(r => roll(r, clock(+r.dataset.t + movedBy(+r.dataset.t)), true));
}
function pick(k, quiet) {
  if (!quiet) picked = true;
  chosen = k;
  if (!quiet || chapter === TEAM) people[k].at = performance.now();
  for (const n of ORDER) {
    people[n].l.classList.toggle('on', n === k);
    $('button', people[n].e).setAttribute('aria-pressed', n === k);
  }
  const v = $('#v-sup');
  if (quiet || still.matches) return page(k);
  press = 0.5;
  utils.remove(v);
  animate(v, {
    opacity: 0,
    translateY: -12,
    duration: 130,
    ease: out,
    onComplete: () => {
      page(chosen);
      animate(v, { opacity: [0, 1], translateY: [18, 0], duration: 420, ease: out });
    },
  });
}

/* ---------- running late: one tap, and it reaches everyone ---------- */
// minutes late, and the first moment that moves. The phone and the day planner share both
let late = 0,
  lateFrom = 1200,
  touched = false,
  auto,
  wave0 = -1e9;
const words = {
  0: 'Right on time.',
  5: 'Five minutes late. Nobody noticed.',
  10: 'Ten minutes late. Nobody noticed.',
  15: 'Fifteen minutes late. Nobody noticed.',
  30: 'Half an hour late. Nobody noticed.',
};
$('#notes').innerHTML = ORDER.map(
  k =>
    `<div class="alert" data-k="${k}"><img fetchpriority="low" src="${IMG}${k}.webp" alt=""><div><b>${SUP[k].n}</b><span class="l1">${SUP[k].rows[0][1]} <i class="roll" data-t="${SUP[k].rows[0][0]}"></i></span></div></div>`
).join('');
const movedBy = t => (late && t >= lateFrom ? late : 0),
  told = k => SUP[k].rows.find(r => movedBy(r[0]));
const alerts = $$('.alert'),
  shown = alerts.map(() => ({ v: 0 }));
const tell = on =>
  alerts.forEach((a, i) => {
    utils.remove(shown[i]);
    if (still.matches) {
      shown[i].v = on && told(ORDER[i]) ? 1 : 0;
      return;
    }
    animate(
      shown[i],
      on && told(ORDER[i])
        ? {
            v: 1,
            delay: 330 + [2, 3, 1, 0][i] * 120,
            onBegin: () => (people[ORDER[i]].at = performance.now()),
            ease: spring({ bounce: 0.34, duration: 620 }),
          }
        : { v: 0, duration: 170, ease: out }
    );
  });
let noteH = 47;
const noteY = i => (M.side ? (M.t + M.b) / 2 - noteH - 4 + (i >> 1) * (noteH + 8) : M.b - (4 - i) * (noteH + 5));
function alertsAt() {
  const wide = isWide();
  noteH = alerts[0].offsetHeight || noteH;
  let edge = 10;
  alerts.forEach((a, i) => {
    const v = shown[i].v,
      p = people[a.dataset.k],
      w = a.offsetWidth,
      h = a.offsetHeight,
      left = wide ? Math.max(edge, p.x - w / 2) : M.side ? M.l + M.w * (i % 2 ? 0.64 : 0.32) : M.l;
    edge = left + w + 8;
    a.style.opacity = clamp(v * 1.4);
    if (v < 0.01) {
      a.style.visibility = 'hidden';
      return;
    }
    a.style.visibility = 'visible';
    const top = wide ? (W < 1200 ? sayB[LATE] + 20 : Math.max(sayB[LATE] + 18, p.y - p.h * 1.02 - h - 12)) : noteY(i);
    a.style.transform = `translate3d(${left.toFixed(1)}px,${(top + (1 - v) * 26).toFixed(1)}px,0) scale(${(0.8 + 0.2 * v).toFixed(3)})`;
  });
}
// light runs from the phone to each person
function beams(now) {
  const t = (now - wave0) / 760;
  if (t > 1.25 || still.matches || chapter !== LATE) return;
  fxOn = true; // drawn on the petal canvas: next frame must clear it, or 'lighter' piles every frame into a burnt-in streak
  const d = Math.min(devicePixelRatio || 1, 1.5);
  fx.setTransform(d, 0, 0, d, 0, 0);
  fx.globalCompositeOperation = 'lighter';
  fx.lineCap = 'round';
  const sx = ph.x - 140 * ph.s,
    sy = ph.y - 160 * ph.s;
  [2, 3, 1, 0].forEach((ord, i) => {
    const p = people[ORDER[i]],
      a = alerts[i],
      ex = isWide() ? p.x : M.l + M.w * 0.7,
      ey = isWide() ? p.y - p.h - 30 : noteY(i) + 20,
      q = clamp((t - ord * 0.07) / 0.62);
    if (q <= 0 || q >= 1.0) return;
    const e = 1 - (1 - q) ** 2,
      kx = (sx + ex) / 2,
      ky = Math.min(sy, ey) - H * 0.16,
      B = u => [(1 - u) ** 2 * sx + 2 * (1 - u) * u * kx + u * u * ex, (1 - u) ** 2 * sy + 2 * (1 - u) * u * ky + u * u * ey];
    fx.beginPath();
    for (let s = 0; s <= 14; s++) {
      const [x, y] = B(Math.max(0, e - 0.3 + (0.3 * s) / 14));
      s ? fx.lineTo(x, y) : fx.moveTo(x, y);
    }
    const [x1, y1] = B(e),
      [x0, y0] = B(Math.max(0, e - 0.3)),
      g = fx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, '#ffb27d00');
    g.addColorStop(1, '#fff1d6');
    fx.strokeStyle = g;
    fx.lineWidth = 3.2;
    fx.globalAlpha = 1 - step(0.8, 1, q);
    fx.stroke();
    const r = fx.createRadialGradient(x1, y1, 0, x1, y1, 22);
    r.addColorStop(0, '#fff6e0');
    r.addColorStop(0.2, '#ffc98e');
    r.addColorStop(1, '#ff9d4a00');
    fx.fillStyle = r;
    fx.fillRect(x1 - 22, y1 - 22, 44, 44);
  });
  fx.globalCompositeOperation = 'source-over';
  fx.globalAlpha = 1;
}
const names3 = a => (a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a.at(-1) + ' have' : a[0] + ' has');
function setLate(m, from = lateFrom) {
  late = m;
  lateFrom = m ? from : 1200;
  press = 1;
  wave0 = performance.now();
  $$('.chips button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.m === m));
  $('#undo').classList.toggle('on', m > 0);
  $('#told').textContent = m ? names3(ORDER.filter(told).map(k => SUP[k].n)) + ' the new times.' : 'Back on time. Everyone has been told.';
  $$('#v-late .roll').forEach(r => roll(r, clock(+r.dataset.t + movedBy(+r.dataset.t))));
  alerts.forEach(a => {
    const r = told(a.dataset.k);
    if (r) {
      a.querySelector('.l1').firstChild.nodeValue = r[1] + ' ';
      $('.roll', a).dataset.t = r[0];
    }
  });
  setTimeout(() => $$('.alert .roll').forEach(r => roll(r, clock(+r.dataset.t + movedBy(+r.dataset.t)))), still.matches ? 0 : 520);
  page(chosen);
  people.planner.at = performance.now();
  if (!still.matches)
    animate('#v-late .t', { backgroundColor: [m ? '#ffb796' : '#ffb79600', '#ffb79600'], duration: 1200, delay: stagger(45), ease: 'out(2)' });
  tell(chapter === LATE && m > 0);
  $('#late').textContent = words[m];
  splitWords($('#late'));
}
$$('.chips button').forEach(
  b =>
    (b.onclick = () => {
      touched = true;
      clearTimeout(auto);
      setLate(+b.dataset.m === late ? 0 : +b.dataset.m);
    })
);
$('#undo').onclick = () => {
  touched = true;
  setLate(0);
  $('.chips button').focus({ preventScroll: true });
};

/* ---------- seats: names on the chairs, and the planner behind them ---------- */
const FIRST =
  'Rosa Theo Nonna Jack Mei Sam Elif Omar Ada Ben Chloe Dev Emma Finn Gia Hugo Iris Jonas Kira Leo Mara Nico Olga Paolo Quinn Ravi Sofia Tom Uma Vera Will Yara Zane Amy Bruno Cleo Dan Esme Frank Grace Harry Ines Jude Kate Liam Maya Noah Orla Petra Rhys Sara Tariq Ursula Vito Wren Yusuf Zoe Alba Boris Carla Dina Elio Flora Gus Hana Ivan June Kofi Lena Marco Nell Otto Pia Rory Stella Tess Umar Viola Walt Xenia Yann Zara Anton Bea Cora Duke Edie Fay Glen Hope Ian Jill Karl Lucy Milo Nina'.split(
    ' '
  );
// 96 seats in table order, then the two people still standing
const list = [...FIRST.slice(0, 94)],
  slots = Array(98).fill(null);
{
  let i = 0;
  for (let s = 0; s < 96; s++) slots[s] = s === 3 * 8 + 2 || s === 8 * 8 + 5 ? null : list[i++];
  slots[96] = 'Aunt Bea';
  slots[97] = 'Cousin Raj';
}
slots.forEach((n, i) => {
  if (n === 'Bea') slots[i] = 'Bette';
});
$('.names').innerHTML = CHAIRS.map((x, i) => `<button type="button" style="${pin(x, 1280)}" data-s="${i}"><span></span></button>`).join('');
const chairB = $$('.names button');
const writeNames = () =>
  chairB.forEach((b, i) => {
    $('span', b).textContent = slots[i] || 'Free';
    b.setAttribute('aria-label', `${slots[i] || 'Empty'} chair, table 1. Open the seat planner`);
  });
writeNames();
function seat(on) {
  el.names.classList.toggle('on', on);
  el.names.inert = !on;
  const s = $$('.names span');
  utils.remove(s);
  const a = 'inset(-40% 100% -40% -40%)',
    b = 'inset(-40% -40% -40% -40%)';
  if (still.matches) return s.forEach(e => (e.style.clipPath = on ? b : a));
  if (on) animate(s, { clipPath: [a, b], duration: 620, delay: (_, i) => 420 + [120, 0, 310, 60, 220, 20, 400, 170][i] * 1.6, ease: inout });
  else
    setTimeout(() => {
      if (chapter !== SEATS) s.forEach(e => (e.style.clipPath = a));
    }, 400);
}

// a full-screen planner over the page. Phones can move the page underneath, so closing puts it back
let pageY = 0;
const cover = d => {
    pageY = scrollY;
    d.showModal();
    document.documentElement.style.overflow = 'hidden';
  },
  uncover = () => {
    document.documentElement.style.overflow = '';
    scrollTo({ top: pageY, behavior: 'instant' });
  };
const plan = $('#plan');
let roomP = null,
  roomOff = false;
const room3 = () =>
  (roomP ||= build3('seating', $('#planner'), { still: calm }, () => {
    room = null;
    roomOff = true;
  })
    .then(o => {
      room = o;
      if (plan.open) {
        planSize();
        room.focus(table);
        room.empty(gaps().map(s => [s >> 3, s & 7]));
      }
    })
    .catch(() => {
      roomOff = true;
    }));
let room = null,
  table = -1,
  held = null,
  tags = [],
  run = false,
  planT = 0;
const standing = () => (slots[96] || slots[97] ? [96, 97].filter(i => slots[i]) : []),
  gaps = () =>
    slots
      .slice(0, 96)
      .map((n, i) => (n ? -1 : i))
      .filter(i => i >= 0);
function say(t) {
  $('#pnote').textContent = t;
}
function brief() {
  const n = standing().length;
  say(
    held !== null
      ? slots[held]
        ? `Where should ${slots[held]} sit? Tap a chair.`
        : 'Who sits here? Tap a guest.'
      : n
      ? `${96 - gaps().length} of 96 seated. ${n === 1 ? slots[standing()[0]] + ' needs' : 'Two people still need'} a chair.`
      : 'All 96 seated. Tap two people to swap them.'
  );
}
function setTable(t) {
  table = t;
  room?.focus(t);
  $('#pall').textContent = t < 0 ? 'All tables' : `Table ${t + 1}`;
  $('#pall').setAttribute('aria-label', t < 0 ? 'Showing all tables' : `Table ${t + 1}. Show all tables`);
  build();
}
function build() {
  const box = $('#tags');
  box.innerHTML = '';
  tags = [];
  const mk = (html, cls, fn, lab) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tag3 ' + cls;
    b.textContent = html;
    if (lab) b.setAttribute('aria-label', lab);
    b.onclick = fn;
    box.append(b);
    return b;
  };
  if (table < 0)
    for (let t = 0; t < 12; t++) {
      const free = slots.slice(t * 8, t * 8 + 8).filter(n => !n).length;
      tags.push({ b: mk(String(t + 1), 'num' + (free ? ' gap' : ''), () => setTable(t), `Table ${t + 1}${free ? ', has a free chair' : ''}`), t });
    }
  else
    for (let k = 0; k < 8; k++) {
      const s = table * 8 + k,
        b = mk(slots[s] || 'Free', slots[s] ? '' : 'empty', () => tap(s));
      b.setAttribute('aria-pressed', held === s);
      tags.push({ b, t: table, k, s });
    }
  const tr = $('#tray');
  tr.innerHTML = '';
  const st = standing();
  if (st.length) {
    tr.append('Standing');
    for (const s of st) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tag3';
      b.textContent = slots[s];
      b.setAttribute('aria-pressed', held === s);
      b.onclick = () => tap(s);
      tr.append(b);
    }
  }
  room?.empty(gaps().map(s => [s >> 3, s & 7]));
  brief();
}
function tap(s) {
  if (held === null) {
    held = s;
    build();
    if (s >= 96 && gaps().length && !gaps().some(g => g >> 3 === table)) {
      setTable(gaps()[0] >> 3);
    }
    focusSlot(s);
    return;
  }
  if (held === s) {
    held = null;
    build();
    focusSlot(s);
    return;
  }
  if (!slots[held] && !slots[s]) {
    held = s;
    build();
    focusSlot(s);
    return;
  }
  const a = slots[held],
    b = slots[s],
    wasOut = standing().length;
  [slots[held], slots[s]] = [b, a];
  held = null;
  build();
  writeNames();
  const who = a || b,
    seatN = a ? s : null;
  say(b && a ? `${a} and ${b} swapped.` : `${who} has a chair.`);
  if (wasOut && !standing().length) say('That’s all 96. Everyone has a chair.');
  const t = tags.find(x => x.s === s);
  if (t && !still.matches) {
    t.pop = performance.now();
  }
  focusSlot(s);
}
const focusSlot = s => {
  const t = tags.find(x => x.s === s);
  t?.b.focus({ preventScroll: true });
};
function planSize() {
  const r = devicePixelRatio || 1;
  room?.size(plan.clientWidth, plan.clientHeight, Math.min(r, innerWidth > 900 ? 1.75 : 1.5));
  if (table >= -1) room?.focus(table);
}
function placeTags(now) {
  $('#tags').style.opacity = room || roomOff ? 1 : 0;
  const w = plan.clientWidth,
    h = plan.clientHeight;
  for (const g of tags) {
    const p = room
      ? g.k === undefined
        ? room.table(g.t)
        : room.seat(g.t, g.k)
      : g.k === undefined
      ? [w * (0.15 + 0.23 * (g.t % 4)), h * (0.35 + 0.17 * (g.t >> 2))]
      : [w / 2 + Math.cos((g.k / 8) * 6.283 + 0.39) * w * 0.36, h / 2 + Math.sin((g.k / 8) * 6.283 + 0.39) * h * 0.26];
    const m = g.b.offsetWidth / 2 + 8,
      q = g.pop ? clamp((now - g.pop) / 420) : 1,
      s = 1 + Math.sin(q * Math.PI) * 0.16;
    g.b.style.transform = `translate3d(${clamp(p[0], m, w - m).toFixed(1)}px,${p[1].toFixed(1)}px,0) translate(-50%,-50%) scale(${s.toFixed(3)})`;
  }
}
function openPlan(t) {
  held = null;
  cover(plan);
  room3();
  planSize();
  setTable(t);
  run = true;
  planT = performance.now();
  requestAnimationFrame(function f(n) {
    if (!run) return;
    requestAnimationFrame(f);
    const dt = Math.min(60, n - planT);
    planT = n;
    room?.draw(dt, n);
    placeTags(n);
  });
  if (!still.matches) animate('#plan .phead, #plan .pfoot, #pdone', { opacity: [0, 1], duration: 420, delay: stagger(60, { start: 120 }), ease: out });
}
$('#pdone').onclick = () => plan.close();
plan.addEventListener('close', () => {
  run = false;
  uncover();
  if (chapter === SEATS && !standing().length) toss(W * 0.5, H * 0.75, 70, 0.8);
});
$('#openseats').onclick = () => openPlan(-1);
chairB.forEach(
  b =>
    (b.onclick = () => {
      openPlan(0);
      tap(+b.dataset.s);
    })
);
$('#pprev').onclick = () => {
  setTable(table < 0 ? 11 : (table + 11) % 12);
};
$('#pnext').onclick = () => {
  setTable((table + 1) % 12);
};
$('#pall').onclick = () => setTable(-1);
{
  const cv = $('#planner');
  let sx = 0,
    lx = 0,
    down = false;
  cv.addEventListener('pointerdown', e => {
    down = true;
    sx = lx = e.clientX;
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', e => {
    if (!down) return;
    room?.turn(-(e.clientX - lx) * 0.006);
    lx = e.clientX;
  });
  cv.addEventListener('pointerup', e => {
    down = false;
    if (Math.abs(e.clientX - sx) < 6 && room) {
      const t = room.pick(e.clientX, e.clientY);
      if (t >= 0) setTable(t);
    }
  });
  cv.addEventListener('pointercancel', () => (down = false));
}

/* ---------- guest photos slide out from behind the table card, pegged to a line ---------- */
const PH = [
  ['family', 'Rosa', 'Three guests waving in a garden'],
  ['dance', 'Theo', 'Guests dancing under a mirror ball'],
  ['sparklers', 'Mei', 'The couple holding sparklers'],
  ['toast', 'Sam', 'Two guests clinking glasses'],
  ['speech', 'Jack', 'A grandfather giving a speech'],
];
$('#pile').innerHTML =
  '<svg aria-hidden="true"><path/><path/></svg>' +
  PH.map(
    ([s, n, a]) =>
      `<div class="ph"><div><i></i><i></i><img fetchpriority="low" src="${IMG}p-${s}.webp" alt="${a}" draggable="false"><b>From ${n}</b></div></div>`
  ).join('');
const pics = $$('.ph'),
  wires = $$('.pile path');
let hang = [],
  PW = 0,
  cardY = 0; // how far down the table card stands on tall screens
// two ends of one line: [start x, y, end x, y, sag]. The middle passes behind the card
function line() {
  if (!W) return;
  const w = isWide(),
    tall = W / H <= 0.8;
  if (w) {
    cardY = H * 0.012;
    const nz = clamp((H * 0.86) / (FH * 0.583), 1.06, 1.24),
      slack = (FW * nz) / 2 - W / 2,
      cx = W / 2 + (tall ? 0 : Math.min(W * 0.13, Math.max(0, slack - 14))),
      hf = FW * nz * 0.133,
      L = cx - hf,
      R = W - cx - hf,
      y = sayB[TABLE] + 34;
    PW = clamp(Math.min((L - 50) / 3.3, (H - y - 128) / 1.28), 84, 230);
    const n = R > PW * 2.25 ? 2 : 1;
    hang = [
      ...(L < PW * 2.6
        ? [[0, 0.5], null, null]
        : [
            [0, 0.17],
            [0, 0.5],
            [0, 0.83],
          ]), // a narrow side holds one
      ...(n > 1
        ? [
            [1, 0.28],
            [1, 0.74],
          ]
        : [[1, 0.5], null]),
    ];
    line.w = [
      [-20, y - 26, L + 12, y - 6, PW * 0.16],
      [cx + hf - 12, y - 6, W + 20, y - 30, PW * 0.12],
    ];
  } else {
    const y = sayB[TABLE] + (H < 740 ? 16 : 26);
    PW = Math.min((W - 30) / 4.5, H * (H < 740 ? 0.105 : 0.15), 120);
    hang = [[0, 0.14], [0, 0.38], [0, 0.62], [0, 0.86], null];
    line.w = [
      [-10, y, W + 10, y, 16],
      [0, 0, 0, 0, 0],
    ];
    // the couple's names stay clear of the photos, and the last line clear of the slider
    const print = $('.print'),
      nz = Math.max(0.8, W / (H * 0.8) + 0.015),
      at = e => H - nz * (FH - (print.offsetTop - print.offsetHeight / 2 + e));
    cardY = H * (H < 740 ? 0.065 : 0.012);
    const small = $('.sm', print),
      room = $('.rail').offsetTop - 4 - at(small.offsetTop + small.offsetHeight);
    const low = y + 16 + PW * 1.3;
    cardY = Math.max(cardY, Math.min(low - at($('b', print).offsetTop), room));
    // no room for both: the code matters more than the photos
    if (low > at(small.offsetTop - $('svg', print).clientHeight) + cardY) {
      hang = [];
      line.w[0] = [0, 0, 0, 0, 0];
    }
  }
  wires.forEach((p, i) => {
    const [a, b, c, d, e] = line.w[i];
    p.setAttribute('d', `M${a} ${b}Q${(a + c) / 2} ${(b + d) / 2 + e * 2} ${c} ${d}`);
  });
  stage.style.setProperty('--w', PW + 'px');
}
function photos(c, now) {
  const q = step(0.6, 1, c) * (1 - step(1.12, 1.42, c));
  $('#pile').style.visibility = q < 0.01 ? 'hidden' : 'visible';
  if (q < 0.01) {
    pics.forEach(p => (p.style.visibility = 'hidden'));
    return;
  }
  $('.pile svg').style.opacity = clamp(q * 3);
  pics.forEach((p, i) => {
    const at = hang[i];
    p.style.visibility = at ? 'visible' : 'hidden';
    if (!at) return;
    const [s, u1] = at,
      [x0, y0, x1, y1, sag] = line.w[s],
      e = clamp((q - 0.06 * i) / (1 - 0.06 * 4)),
      k = 1 - (1 - e) ** 3,
      u0 = isWide() ? (s ? -0.25 : 1.25) : 1.3,
      u = mix(u0, u1, k),
      X = mix(x0, x1, u),
      Y = mix(y0, y1, u) + 4 * sag * u * (1 - u) * (u > 0 && u < 1 ? 1 : 0);
    const swing = still.matches ? 0 : Math.sin(now * 0.0013 + i * 1.7) * 1.5 + (1 - k) * (s ? 16 : -16) + [-2, 1.5, -1, 2, -1.5][i];
    p.style.transform = `translate3d(${(X - mx * 5).toFixed(1)}px,${Y.toFixed(1)}px,0) rotate(${swing.toFixed(2)}deg)`;
    p.style.opacity = clamp(e * 5);
  });
}

/* ---------- headlines ---------- */
let chapter = 0;
says.forEach(s => splitWords($('h1,h2', s)));
$('#wave').innerHTML = '<i></i>'.repeat(30);
const bars = $$('#wave i');
function go(n) {
  if (n === chapter) return;
  const dir = n > chapter ? 1 : -1,
    a = chapter;
  chapter = n;
  says.forEach((e, i) => {
    if (i !== a && i !== n) {
      utils.remove(e);
      e.style.visibility = 'hidden';
      e.style.opacity = 0;
    }
  });
  const os = says[a],
    ns = says[n],
    ws = $$('.w', ns),
    rest = $$('p,.cta', ns);
  for (const e of [ns, ...ws, ...rest]) utils.remove(e);
  ns.style.visibility = 'visible';
  os.inert = true;
  ns.inert = false;
  if (still.matches) {
    os.style.visibility = 'hidden';
    ns.style.opacity = 1;
  } else {
    animate(os, {
      opacity: 0,
      translateY: -14 * dir,
      duration: 170,
      ease: out,
      onComplete: () => {
        if (chapter !== a) os.style.visibility = 'hidden';
      },
    });
    utils.set(ns, { opacity: 1, translateY: 0 });
    animate(ws, {
      opacity: [0, 1],
      translateY: [46 * dir, 0],
      filter: ['blur(8px)', 'blur(0px)'],
      duration: 640,
      delay: (_, i) => 70 + i * 62 - i * i * 3,
      ease: out,
    });
    animate(rest, { opacity: [0, 1], translateY: [12 * dir, 0], duration: 480, delay: 260, ease: out });
  }
  if (n === TABLE || n === SEATS) room3();
  if (n === TEAM || n === LATE) world3('day');
  if (n === DANCE || n === VOICE) world3('voice');
  face(n);
  const onPhone = n >= TEAM && n <= VOICE;
  screen.classList.toggle('live', onPhone);
  screen.inert = !onPhone;
  seat(n === SEATS);
  for (const k of ORDER) {
    people[k].e.classList.toggle('tap', n === TEAM);
    $('button', people[k].e).tabIndex = n === TEAM ? 0 : -1;
  }
  pick(chosen, true);
  $('.close').inert = $('#pile').inert = n !== TABLE;
  clearTimeout(auto);
  if (n === LATE) {
    if (!touched && !late)
      auto = setTimeout(() => {
        animate('.chips [data-m="15"]', { scale: [1, 0.9, 1], duration: 340, ease: out });
        setLate(15);
      }, 1500);
    else if (late) {
      tell(true);
      wave0 = performance.now();
    }
  } else tell(false);
  if (n === DANCE && !still.matches) {
    animate(svg.createDrawable('#v-song .tick path'), { draw: ['0 0', '0 1'], duration: 380, delay: stagger(200, { start: 700 }), ease: inout });
    for (const t of [900, 2100])
      setTimeout(() => {
        if (chapter === DANCE) snap();
      }, t);
  }
  nav();
}
// Elena's flash
function snap() {
  const p = people.elena;
  if (p.o < 0.9 || !isWide()) return;
  const d = document.createElement('i');
  d.className = 'spark';
  d.style.cssText = 'left:60%;top:24%;width:150%;margin:-75% 0 0 -75%;animation:none';
  p.e.append(d);
  animate(d, { opacity: [1, 0], scale: [0.6, 1.2], duration: 420, ease: out, onComplete: () => d.remove() });
}
function nav() {
  const p = $('.price').getBoundingClientRect(),
    g = $('.groups').getBoundingClientRect(),
    n = $('.nav').classList;
  n.toggle('dark', g.top > 60);
  n.toggle('solid', p.top < 30);
  n.toggle('paper', p.bottom < 60);
}

/* ---------- drive ---------- */
const day = $('.day'),
  scrub = $('#scrub');
let cur = 0,
  lastMin = -1;
const target = () => clamp(-day.getBoundingClientRect().top / (day.offsetHeight - innerHeight)) * LAST;
// hold each stop for a moment, travel between them
const hold = c => {
  const i = Math.floor(c),
    t = c - i;
  return i + (t < 0.16 ? 0 : t > 0.84 ? 1 : (t - 0.16) / 0.68);
};
function draw(c, dt, now) {
  hand(TEAM);
  light(c, dt);
  go(Math.round(c));
  crowd(c, now);
  holdPhone(c, dt, now);
  photos(c, now);
  alertsAt();
  const i = Math.min(LAST - 1, Math.floor(c)),
    m = Math.round(mix(T[i], T[i + 1], c - i));
  if (m !== lastMin) {
    lastMin = m;
    $('#clock').textContent = clock(m);
    scrub.setAttribute('aria-valuetext', clock(m));
  }
  $('#cue').style.opacity = 1 - step(0.3, 0.9, c);
  sky(c, dt, now);
  drawPetals(dt, now);
  beams(now);
  voiceRings(now);
  if (!still.matches && chapter === VOICE)
    vbars.forEach(
      (b, k) =>
        (b.style.transform = `scaleY(${(vs === 'rec'
          ? 0.14 + 0.82 * Math.abs(Math.sin(now * 0.006 + k * 0.9) * Math.sin(now * 0.0031 + k * 1.3))
          : 0.16 + 0.5 * Math.abs(Math.sin(k * 1.7) * Math.cos(k * 0.6))
        ).toFixed(3)})`)
    );
  if (!still.matches && chapter === DANCE)
    bars.forEach(
      (b, k) => (b.style.transform = `scaleY(${(0.2 + 0.75 * Math.abs(Math.sin(now * 0.004 + k * 0.7) * Math.sin(now * 0.0023 + k * 1.9))).toFixed(3)})`)
    );
}
let prev = performance.now();
// own frame loop: changing anime.js animations from inside its own tick can drop this one
requestAnimationFrame(function frame() {
  requestAnimationFrame(frame);
  const now = performance.now(),
    dt = Math.min(60, now - prev);
  prev = now;
  if (run || day.getBoundingClientRect().bottom < -50) return;
  const t = still.matches ? Math.round(target()) : hold(target());
  cur = still.matches ? t : Math.abs(t - cur) < 0.0005 ? t : cur + (t - cur) * (1 - Math.exp(-dt * 0.0075));
  draw(cur, dt, now);
  if (document.activeElement !== scrub || !dragging) scrub.value = target();
});
let dragging = false;
scrub.addEventListener('pointerdown', () => (dragging = true));
addEventListener('pointerup', () => (dragging = false));
const jump = c => scrollTo({ top: day.offsetTop + (c / LAST) * (day.offsetHeight - innerHeight), behavior: 'instant' });
scrub.addEventListener('input', () => jump(scrub.value));
scrub.addEventListener('keydown', e => {
  const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
  if (d) {
    e.preventDefault();
    jump(clamp(Math.round(target()) + d, 0, LAST));
  }
});
stage.addEventListener('click', e => {
  if (e.target.closest('button,a,label,.screen,.ph')) return;
  const b = stage.getBoundingClientRect(),
    x = e.clientX - b.left,
    y = e.clientY - b.top;
  if (chapter === LAST && !still.matches) launch(x, y);
  else if (chapter === HERO) toss(x, y, 46, 0.6);
});
if (matchMedia('(pointer:fine)').matches && !still.matches) {
  stage.addEventListener('pointermove', e => {
    px = (e.clientX / innerWidth) * 2 - 1;
    py = (e.clientY / innerHeight) * 2 - 1;
  });
  $$('.ph div').forEach(d =>
    createDraggable(d, {
      releaseEase: spring({ bounce: 0.25, duration: 600 }),
      onGrab: () => {
        pics.forEach(x => (x.style.zIndex = 1));
        d.parentNode.style.zIndex = 3;
      },
    })
  );
}
addEventListener('scroll', nav, { passive: true });
// the stage changes size with the window, and when the cookie bar goes
new ResizeObserver(() => {
  if (stage.clientWidth !== W || stage.clientHeight !== H) size();
}).observe(stage);
addEventListener('resize', () => {
  if (run) planSize();
});
document.fonts?.ready.then(size);

/* ---------- the opening: the camera lands, the name comes up from behind the table, petals go everywhere ---------- */
// the first view's pictures, or two and a half seconds, whichever comes first; then the pictures for later in the day
const ready = Promise.race([
  Promise.all(
    ['.bg .sunlit img', '.fg .sunlit img'].map(s =>
      $(s)
        .decode()
        .catch(() => {})
    )
  ),
  new Promise(r => setTimeout(r, 2500)),
]);
ready.then(() => {
  $$('[data-srcset]').forEach(e => (e.srcset = e.dataset.srcset));
  $$('[data-src]').forEach(e => (e.src = e.dataset.src));
});
const letters = $$('.word .l');
if (still.matches) intro = 0;
else {
  utils.set(letters, { translateY: '190%', rotate: (_, i) => (i % 2 ? 7 : -7) });
  ready.then(() => {
    const o = { v: 1 };
    animate(o, { v: 0, duration: 2400, ease: 'out(4)', onUpdate: () => (intro = o.v) });
    animate(letters, { translateY: '0%', rotate: 0, delay: (_, i) => 150 + Math.abs(i - 4) * 65, ease: spring({ bounce: 0.3, duration: 820 }) });
    setTimeout(() => {
      if (chapter === 0) {
        const n = isWide() ? 1 : 0.55;
        toss(W * 0.5, H * 0.8, 130 * n);
        toss(W * 0.16, H * 0.8, 60 * n, 0.95);
        toss(W * 0.84, H * 0.8, 60 * n, 0.95);
      }
    }, 430);
  });
}

/* ---------- the day planner and the voice notes: full-screen worlds, like the seat planner ---------- */
const DAY = [
    [1020, 'Ceremony', 'Under the arch. Luca plays you in, Elena shoots the walk.'],
    [1065, 'Drinks', 'João’s trays go round. Elena takes the family photos.'],
    [1110, 'Dinner', 'Twelve tables, 96 chairs. Claire’s flowers are already out.'],
    [1200, 'Speeches', 'Microphone 2, at table 1. João pours before they start.'],
    [1245, 'Cake', 'Claire puts fresh flowers round it. Elena is ready.'],
    [1260, 'First dance', '“At Last”, when you reach the floor.'],
    [1290, 'Sparklers', 'Everyone outside. Elena wants two lines.'],
    [1410, 'Fireworks', 'Booked for 23:30, so it is bolted down. It never moves.'],
  ],
  FIX = 7;
const NOTES = [
  ['Nonna', 'Sparklers', 1320, 9, 'I kept his first shoes. Come on Sunday and I’ll give them to you.'],
  ['Theo', 'First dance', 1262, 7, 'I said I wouldn’t cry. I was gone by the second verse.'],
  ['Mei', 'Drinks', 1078, 7, 'You two still laugh at the same bad jokes. Don’t stop.'],
  ['Jack', 'Cake', 1249, 8, 'I’m hiding behind the cake. Nobody tell the photographer.'],
  ['Rosa', 'First dance', 1284, 6, 'My shoes are off and I’m not even sorry.'],
  ['Sam', 'Speeches', 1216, 7, 'Table one is the loud table. You’re welcome.'],
];
const world = $('#world'),
  wcv = $('#wcanvas'),
  wtags = $('#wtags');
let W3 = null,
  W3all = null,
  W3p = null,
  wwait = false,
  wrun = false,
  mode = '',
  pickd = -1,
  wt = [],
  wlast = 0,
  dFrom = 3,
  dLate = 0,
  playing = 0,
  ptimer;
const wsay = t => ($('#wnote').textContent = t),
  at24 = i => clock(DAY[i][0] + (i >= dFrom && i !== FIX ? dLate : 0));
function wbuild() {
  wtags.innerHTML = '';
  wt = (mode === 'day' ? DAY : NOTES).map((r, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tag3 ' + (mode === 'day' ? 'mo' : 'vo');
    b.innerHTML = mode === 'day' ? `<span>${r[1]}</span><b class="roll"></b>` : `<span>${r[0]}</span><b>0:0${r[3]}</b>`;
    if (mode === 'day') roll($('.roll', b), at24(i), true);
    b.onclick = () => wpick(pickd === i && mode === 'day' ? -1 : i);
    wtags.append(b);
    return b;
  });
  wbrief();
}
function wbrief() {
  const day = mode === 'day';
  wt.forEach((b, i) => {
    b.setAttribute('aria-pressed', i === pickd);
    b.classList.toggle('fix', day && i === FIX);
    b.tabIndex = 0;
  });
  $('#wall').textContent = pickd < 0 ? (day ? 'Whole day' : 'Everyone') : day ? DAY[pickd][1] : NOTES[pickd][0];
  $('#wall').setAttribute('aria-label', pickd < 0 ? (day ? 'Showing the whole day' : 'Showing everyone') : day ? 'Show the whole day' : 'Show everyone');
  $$('#wchips button').forEach(b => {
    b.setAttribute('aria-pressed', dLate === +b.dataset.l && (pickd < 0 || pickd === dFrom));
    b.disabled = pickd === FIX;
  });
  $('#wundo').classList.toggle('on', dLate > 0);
  if (day)
    wsay(
      pickd >= 0
        ? DAY[pickd][2]
        : dLate
        ? `${DAY[dFrom][1]} and everything after: ${dLate} minutes later. The fireworks stay at 23:30.`
        : 'Eight moments on one path. Tap one, or make the day run late.'
    );
  else if (!playing)
    wsay(
      pickd >= 0
        ? `Left during ${NOTES[pickd][1].toLowerCase()}, at ${clock(NOTES[pickd][2])}.`
        : 'Six messages from your guests. Tap someone to play theirs. This sample shows the words, without sound.'
    );
}
function wpick(i) {
  pickd = i;
  W3?.focus(i);
  if (mode === 'voice') {
    if (i >= 0) wplay();
    else {
      wstop();
      $('#wcap').innerHTML = '';
    }
  }
  wbrief();
  if (mode === 'day' && i === FIX) W3?.nudge(performance.now() + 350);
}
// the same minutes from the same moment takes the delay back; anything else sets a new one
function wlateBy(m) {
  if (m && pickd === FIX) return;
  const from = pickd >= 0 ? pickd : dLate ? dFrom : 3;
  dLate = m === dLate && from === dFrom ? 0 : m;
  dFrom = from;
  W3?.late(dFrom, dLate);
  if (dLate) W3?.nudge(performance.now() + 250);
  DAY.forEach((_, i) => roll($('.roll', wt[i]), at24(i)));
  const p = pickd;
  if (p >= 0 && dLate) {
    pickd = -1;
    W3?.focus(-1);
  }
  wbrief();
  if (!still.matches && dLate)
    wt.forEach((b, i) => {
      if (i >= dFrom && i !== FIX) animate(b, { backgroundColor: ['#ffb27d', '#fff6ea'], duration: 1100, delay: (i - dFrom) * 70, ease: 'out(2)' });
    });
}
function wstop() {
  clearInterval(ptimer);
  playing = 0;
  W3?.play(false);
  $('#wplay').setAttribute('aria-label', 'Play');
  $('#wplay').classList.remove('on');
}
function wplay() {
  wstop();
  const n = NOTES[pickd],
    t0 = performance.now(),
    cap = $('#wcap'),
    ws = n[4].split(' ');
  playing = 1;
  W3?.play(true, t0);
  $('#wplay').setAttribute('aria-label', 'Stop');
  $('#wplay').classList.add('on');
  wsay(`Left during ${n[1].toLowerCase()}, at ${clock(n[2])}.`);
  cap.setAttribute('aria-label', n[4]);
  cap.innerHTML = ws.map(w => `<span class="w" aria-hidden="true">${w}</span>`).join(' ');
  const el = $$('.w', cap);
  if (!still.matches)
    animate(el, {
      opacity: [0, 1],
      translateY: [18, 0],
      filter: ['blur(6px)', 'blur(0px)'],
      duration: 420,
      delay: stagger(((n[3] - 1.4) * 1000) / ws.length, { start: 350 }),
      ease: out,
    });
  const lab = $('b', wt[pickd]),
    k = pickd;
  lab.textContent = `0:00`;
  ptimer = setInterval(() => {
    const s = Math.min(n[3], Math.floor((performance.now() - t0) / 1000));
    lab.textContent = '0:0' + s;
    if (s >= n[3]) {
      wstop();
      wt[k] && ($('b', wt[k]).textContent = '0:0' + n[3]);
    }
  }, 100);
  wt.forEach((b, i) => {
    if (i !== k) $('b', b).textContent = '0:0' + NOTES[i][3];
  });
}
function wsize() {
  const w = world.clientWidth,
    h = world.clientHeight,
    r = devicePixelRatio || 1;
  W3?.size(w, h, Math.min(r, 1.5));
  W3?.focus(pickd);
}
function wdraw(dt, now) {
  W3?.draw(dt, now);
  const w = world.clientWidth,
    h = world.clientHeight,
    n = wt.length;
  wt.forEach((b, i) => {
    const p = W3 ? W3.at(i) : [w * (0.14 + 0.24 * (i % 4)), h * (0.4 + 0.2 * (i >> 2))],
      ok = W3 ? W3.ready(i) : !wwait,
      far = pickd >= 0 && pickd !== i,
      m = b.offsetWidth / 2 + 8,
      out = p[0] < -20 || p[0] > w + 20 || p[1] < 90 || p[1] > h - 130;
    if (b._o === undefined) b._o = 0;
    b._o += ((ok && !(far && (mode === 'day' || !isWide() || out)) ? 1 : 0) - b._o) * (still.matches ? 1 : 1 - Math.exp(-dt * 0.012));
    b.style.opacity = b._o.toFixed(2);
    b.style.visibility = b._o < 0.02 ? 'hidden' : 'visible';
    b.style.transform = `translate3d(${clamp(p[0], m, w - m).toFixed(1)}px,${p[1].toFixed(1)}px,0) translate(-50%,-50%) scale(${(0.7 + 0.3 * b._o).toFixed(
      3
    )})`;
  });
}
const made3 = new Set(),
  wait3 = {},
  world3 = m =>
    (wait3[m] ||= (W3p ||= build3('worlds', wcv, { still: calm }, () => {
      W3 = W3all = null;
      wwait = false;
    }).then(o => {
      W3all = o;
    }))
      .then(() => queue(() => pieces(W3all.prep(m))))
      .then(() => {
        made3.add(m);
      })
      .catch(() => {
        W3all = null;
      }));
function wopen(m) {
  mode = m;
  pickd = -1;
  world.dataset.m = m;
  $('#wtitle').textContent = m === 'day' ? 'Day planner' : 'Voice notes';
  $('#wcap').innerHTML = '';
  cover(world);
  if (m === 'day') {
    dFrom = DAY.findIndex(d => d[0] === lateFrom);
    dLate = late;
  }
  W3 = null;
  wwait = true;
  wbuild();
  const on = () => {
    if (!world.open || mode !== m) return;
    wwait = false;
    W3 = W3all;
    if (!W3) return;
    W3.open(m);
    if (m === 'day') W3.late(dFrom, dLate);
    wsize();
    W3.enter(performance.now());
    if (playing) W3.play(true, performance.now());
  };
  made3.has(m) ? on() : world3(m).then(on);
  wrun = run = true;
  wlast = performance.now();
  requestAnimationFrame(function f(n) {
    if (!wrun) return;
    requestAnimationFrame(f);
    const dt = Math.min(60, Math.max(0, n - wlast));
    wlast = n;
    wdraw(dt, n);
  });
  if (!still.matches) animate('#world .phead, #world .pfoot, #wdone', { opacity: [0, 1], duration: 420, delay: stagger(60, { start: 120 }), ease: out });
}
$('#wdone').onclick = () => world.close();
world.addEventListener('close', () => {
  wstop();
  wrun = run = false;
  uncover();
  // what you did in the planner is what the phone in the scene shows
  if (mode === 'day') {
    const f = DAY[dFrom][0];
    if (dLate !== late || (dLate && f !== lateFrom)) {
      touched = true;
      clearTimeout(auto);
      setLate(dLate, f);
    }
  }
});
$('#openday').onclick = () => wopen('day');
$('#openvoice').onclick = () => wopen('voice');
$$('#wchips button').forEach(b => (b.onclick = () => wlateBy(+b.dataset.l)));
$('#wundo').onclick = () => {
  wlateBy(0);
  $('#wchips button').focus({ preventScroll: true });
};
$('#wplay').onclick = () => (playing ? (wstop(), wbrief()) : wpick(pickd < 0 ? 0 : pickd));
const wstep = d => {
  const n = wt.length;
  wpick(pickd < 0 ? (d > 0 ? 0 : n - 1) : (pickd + d + n) % n);
};
$('#wprev').onclick = () => wstep(-1);
$('#wnext').onclick = () => wstep(1);
$('#wall').onclick = () => wpick(-1);
{
  let sx = 0,
    lx = 0,
    down = false;
  wcv.addEventListener('pointerdown', e => {
    down = true;
    sx = lx = e.clientX;
    wcv.setPointerCapture(e.pointerId);
  });
  wcv.addEventListener('pointermove', e => {
    if (!down) return;
    W3?.turn(-(e.clientX - lx) * 0.004);
    lx = e.clientX;
  });
  wcv.addEventListener('pointerup', e => {
    down = false;
    if (Math.abs(e.clientX - sx) < 6 && W3) {
      const i = W3.pick(e.clientX, e.clientY);
      if (i >= 0) wpick(i);
    }
  });
  wcv.addEventListener('pointercancel', () => (down = false));
}
addEventListener('resize', () => {
  if (wrun) wsize();
});

/* ---------- the guest's side: a voice note on the phone ---------- */
let vs = 'rec',
  vleft = 52,
  vt;
$('#vwave').innerHTML = '<i></i>'.repeat(30);
const vbars = $$('#vwave i');
function vset(s) {
  vs = s;
  clearInterval(vt);
  $('#vhead').textContent = { rec: 'Recording', done: 'Your message', sent: 'Sent' }[s];
  $('#vsub').textContent = {
    rec: `${vleft} s left`,
    done: `0:${String(60 - vleft).padStart(2, '0')}, ready to send`,
    sent: 'It’s waiting for Tim and Kylie',
  }[s];
  $('#vgo').textContent = { rec: 'Stop', done: 'Send', sent: 'Leave another' }[s];
  $('#vagain').classList.toggle('on', s === 'done');
  if (s === 'rec' && !still.matches)
    vt = setInterval(() => {
      if (chapter !== VOICE || run) return;
      vleft--;
      $('#vsub').textContent = `${vleft} s left`;
      if (vleft <= 0) vset('done');
    }, 1000);
}
$('#vgo').onclick = () => {
  press = 0.6;
  if (vs === 'sent') vleft = 60;
  vset({ rec: 'done', done: 'sent', sent: 'rec' }[vs]);
  if (vs === 'sent') people.nonna.at = performance.now();
};
$('#vagain').onclick = () => {
  vleft = 60;
  vset('rec');
};
vset('rec');
// her voice, as rings in the air
function voiceRings(now) {
  if (chapter !== VOICE || (!still.matches && vs !== 'rec')) return;
  const p = people.nonna;
  if (p.o < 0.9) return;
  fxOn = true; // same canvas as the petals: keep it cleared each frame
  const x = p.x + p.h * 0.1,
    y = p.y - p.h * 0.74,
    d = Math.min(devicePixelRatio || 1, 1.5);
  fx.setTransform(d, 0, 0, d, 0, 0);
  fx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const q = still.matches ? (i + 1) / 5 : (now * 0.00042 + i / 4) % 1,
      r = p.h * (0.14 + q * 0.42);
    fx.strokeStyle = '#ffd0a6';
    fx.globalAlpha = (1 - q) * Math.min(1, q * 5) * 0.8;
    fx.lineWidth = 3.5 - q * 2;
    fx.beginPath();
    fx.arc(x, y, r, -0.62, 0.42);
    fx.stroke();
  }
  fx.globalAlpha = 1;
}

price(() => run);
size();
says.forEach((p, i) => {
  if (i) p.inert = true;
});
seat(false);
$('.close').inert = $('#pile').inert = true;
for (const k of ORDER) $('button', people[k].e).tabIndex = -1;
face(HERO);
pick('luca', true);
draw(0, 16, prev);
nav();
// first the picture and the opening, then the people
const begin = () => cast3();
document.readyState === 'complete' ? setTimeout(begin, 300) : addEventListener('load', () => setTimeout(begin, 300));
