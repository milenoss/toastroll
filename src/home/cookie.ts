// The cookie choice on the homepage. Same storage, events and wording as the app's bar (src/app/main.tsx).
import { visit, visitSrc } from '../app/api';
import { choose, consent, dropCookies, pageView, resetConsent } from '../app/consent';

const path = location.pathname; // '/' on the homepage, '/sample-dashboard' on the sample
visit.start(visitSrc(path, document.referrer, [path]));
if (consent() !== 'yes') dropCookies();
pageView(path);

// While the bar shows, the scene is shorter by its height, so it never covers the slider or a button
const bar = document.getElementById('cookie')!, root = document.documentElement.style;
const fit = () => root.setProperty('--bar', `${bar.offsetHeight}px`);
const watch = new ResizeObserver(fit);
if (consent() === null) { bar.hidden = false; fit(); watch.observe(bar); }
for (const b of bar.querySelectorAll('button')) b.onclick = () => {
  const v = b.dataset.v as 'yes' | 'no';
  watch.disconnect(); bar.hidden = true; root.setProperty('--bar', '0px');
  choose(v); if (v === 'yes') pageView(path);
};
document.getElementById('cookies')!.onclick = resetConsent;
