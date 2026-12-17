import { still } from './kit.js';

/* ---------- 3D: loaded after the first picture, built one at a time and a piece at a time, so scrolling never waits for it ---------- */
const idle = window.requestIdleCallback ? f => requestIdleCallback(f, { timeout: 300 }) : f => setTimeout(f, 24);
export const calm = () => still.matches;
export const pieces = g =>
  new Promise((ok, no) => {
    const go = () => {
      try {
        const r = g.next();
        if (r.done) ok(r.value);
        else if (r.value?.then) r.value.then(() => idle(go), no);
        else idle(go);
      } catch (e) {
        no(e);
      }
    };
    go();
  });
let line3 = Promise.resolve();
export const queue = f => {
  const r = line3.then(f);
  line3 = r.catch(() => {});
  return r;
};
// gone() runs if the browser takes the graphics memory back: show the still version instead
export const build3 = (name, canvas, arg, gone) =>
  queue(async () => {
    const L = await import('./three/scene3d.js');
    let lost = false;
    canvas.addEventListener(
      'webglcontextlost',
      () => {
        lost = true;
        canvas.style.visibility = 'hidden';
        gone();
      },
      { once: true }
    );
    const o = await pieces(L[name](canvas, arg));
    if (lost) throw new Error('lost');
    return o;
  });
