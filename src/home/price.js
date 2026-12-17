// The price section and the founder's picture
import { animate, spring, utils } from './vendor/anime.js';
import { $, $$, clamp, digits, IMG, out, splitWords, still } from './kit.js';
import { build3, calm } from './load3d.js';

// busy(): a full-screen planner is open, so nothing behind it needs drawing
export function price(busy) {
  /* ---------- price: the stage fills as the plan grows ---------- */
  const PLAN = [
    ['00', 'Free, for as long as you like.', 'Start planning', 'Plan it all for'],
    ['39', 'Once. Every guest’s photos, full size.', 'Get the photos', 'Every photo for'],
    ['79', 'Once. Not per month, not per guest.', 'Create your wedding', 'The whole day for'],
  ];
  let tier = 2,
    chose = false,
    seenP = false,
    seenF = false,
    O3 = null,
    F3 = null,
    offOn = false,
    fouOn = false;
  const stageP = $('#pstage'),
    amt = $('#amt');
  amt.innerHTML =
    '<span class="sr"></span><span aria-hidden="true">$</span><span class="d" aria-hidden="true">' +
    digits +
    '</span><span class="d" aria-hidden="true">' +
    digits +
    '</span>';
  function setTier(t, jump) {
    tier = t;
    const v = PLAN[t][0];
    $('.sr', amt).textContent = '$' + +v;
    $$('.d', amt).forEach((d, i) => {
      const y = -v[i] * 1.3 + 'em';
      if (jump || still.matches) utils.set(d, { translateY: y });
      else animate(d, { translateY: y, delay: i * 60, ease: spring({ bounce: 0.16, duration: 720 }) });
    });
    amt.classList.toggle('one', t === 0);
    $('#pline').textContent = PLAN[t][1];
    const ph = $('#phead');
    if (ph.textContent !== PLAN[t][3]) {
      ph.textContent = PLAN[t][3];
      if (!jump && !still.matches) animate(ph, { opacity: [0, 1], duration: 420, ease: out });
    }
    $('#pcta').textContent = PLAN[t][2];
    $$('#plans button').forEach((b, i) => b.setAttribute('aria-pressed', i === t));
    $$('.grp').forEach((g, i) => g.classList.toggle('off', i > t));
    O3?.set(t, performance.now());
    if (!O3) $('#pst img').src = `${IMG}stage-${t}.webp`;
  }
  $$('#plans button').forEach(
    (b, i) =>
      (b.onclick = () => {
        chose = true;
        setTier(i);
      })
  );
  setTier(2, true);
  const boxOf = (c, o) => {
    const r = c.getBoundingClientRect();
    o?.size(r.width, r.height, Math.min(devicePixelRatio || 1, 1.75));
  };
  {
    new IntersectionObserver(
      (e, o) => {
        if (!e.at(-1).isIntersecting) return;
        o.disconnect();
        build3('offer', stageP, { still: calm }, () => {
          O3 = null;
          $('#pst img').src = `${IMG}stage-${tier}.webp`;
          $('#pst').classList.remove('live');
        })
          .then(o => {
            O3 = o;
            boxOf(stageP, O3);
            if (seenP) O3.set(tier, performance.now());
            $('#pst').classList.add('live');
          })
          .catch(() => {});
      },
      { rootMargin: '90% 0px' }
    ).observe(stageP);
    new IntersectionObserver(
      (e, o) => {
        if (!e.at(-1).isIntersecting) return;
        o.disconnect();
        build3('founders', $('#fcanvas'), { still: calm }, () => {
          F3 = null;
          $('.why .shot2').classList.remove('live');
        })
          .then(o => {
            F3 = o;
            boxOf($('#fcanvas'), F3);
            if (seenF) F3.enter(performance.now());
            $('.why .shot2').classList.add('live');
          })
          .catch(() => {});
      },
      { rootMargin: '90% 0px' }
    ).observe($('#fcanvas'));
  }
  // the first time it comes into view it builds itself: free, then photos, then everyone
  new IntersectionObserver(
    (e, o) => {
      offOn = e.at(-1).isIntersecting;
      if (!offOn || o.did || e.at(-1).intersectionRatio < 0.35) return;
      o.did = seenP = true;
      if (still.matches) {
        setTier(2);
        return;
      }
      setTier(0);
      setTimeout(() => {
        if (!chose) setTier(1);
      }, 1150);
      setTimeout(() => {
        if (!chose) setTier(2);
      }, 2500);
    },
    { threshold: [0, 0.35] }
  ).observe(stageP);

  /* ---------- founder: lights come on, a toast, and the words arrive as you read ---------- */
  new IntersectionObserver(
    (e, o) => {
      fouOn = e.at(-1).isIntersecting;
      if (fouOn && !o.did && e.at(-1).intersectionRatio > 0.35) {
        o.did = seenF = true;
        F3?.enter(performance.now());
      }
    },
    { threshold: [0, 0.35] }
  ).observe($('#fcanvas'));
  splitWords($('blockquote'));
  const qw = $$('blockquote .w');
  function read() {
    if (still.matches) return;
    const r = $('blockquote').getBoundingClientRect();
    if (r.bottom < -50 || r.top > innerHeight + 50) return;
    const p = clamp((innerHeight * 0.92 - r.top) / (innerHeight * 0.42 + r.height * 0.45));
    qw.forEach((w, i) => {
      const k = clamp(p * (qw.length + 6) - i, 0, 6) / 6;
      w.style.opacity = (0.16 + 0.84 * k).toFixed(3);
    });
  }
  $('#fcanvas').addEventListener('click', e => {
    const r = e.target.getBoundingClientRect();
    if (!still.matches) F3?.tap((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, performance.now());
  });
  addEventListener('scroll', read, { passive: true });
  read();
  addEventListener('resize', () => {
    boxOf(stageP, O3);
    boxOf($('#fcanvas'), F3);
    read();
  });
  let ox = 0,
    oy = 0;
  if (matchMedia('(pointer:fine)').matches)
    addEventListener(
      'pointermove',
      e => {
        ox = (e.clientX / innerWidth) * 2 - 1;
        oy = (e.clientY / innerHeight) * 2 - 1;
      },
      { passive: true }
    );
  requestAnimationFrame(function f() {
    requestAnimationFrame(f);
    if (busy()) return;
    const n = performance.now();
    if (offOn) O3?.draw(n, ox);
    if (fouOn) F3?.draw(n, ox, oy);
  });
}
