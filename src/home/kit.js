// Small helpers shared by the homepage scripts
import { animate, spring, utils, cubicBezier } from './vendor/anime.js';

export const $ = (s, r = document) => r.querySelector(s),
  $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const still = matchMedia('(prefers-reduced-motion: reduce)'),
  out = cubicBezier(0.23, 1, 0.32, 1),
  inout = cubicBezier(0.77, 0, 0.175, 1);
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)),
  mix = (a, b, t) => a + (b - a) * t,
  step = (a, b, v) => {
    const t = clamp((v - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
export const isWide = () => innerWidth > 900;
export const IMG = '/home/';

/* ---------- times that roll like a departures board ---------- */
export const clock = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(Math.round(m) % 60).padStart(2, '0');
export const digits = '0123456789'
  .split('')
  .map(d => `<span>${d}</span>`)
  .join('');
export function roll(el, txt, jump) {
  if (!el.firstChild) {
    el.innerHTML =
      '<span class="sr"></span>' +
      txt
        .split('')
        .map(ch => (ch === ':' ? '<span aria-hidden="true">:</span>' : `<span class="d" aria-hidden="true">${digits}</span>`))
        .join('');
  }
  if (el.dataset.v === txt) return;
  el.dataset.v = txt;
  el.firstChild.textContent = txt;
  const n = txt.replace(':', '');
  $$('.d', el).forEach((d, i) => {
    const y = -n[i] * 1.3 + 'em';
    if (jump || still.matches) utils.set(d, { translateY: y });
    else animate(d, { translateY: y, delay: (3 - i) * 35, ease: spring({ bounce: 0.12, duration: 520 }) });
  });
}

/* ---------- headlines, word by word; a screen reader still gets one sentence ---------- */
export function splitWords(h) {
  const t = h.textContent;
  h.setAttribute('aria-label', t);
  h.innerHTML = t
    .split(' ')
    .map(w => `<span class="w" aria-hidden="true">${w}</span>`)
    .join(' ');
}
