// What app.js, vibe.js and picker.js share. The prototype used window.duo3, window.want3 and a global Scene3D; these are imports now.
export const small = () => innerWidth <= 820 || innerHeight <= 500;
// 3D pixel density: phones draw at most 1.5x (the homepage fix of 18 Dec), bigger screens keep the cap they had
export const dpr = max => Math.min(devicePixelRatio || 1, small() ? 1.5 : max);

// want3: 3D windows on or off (remembered). duo: the dancing couple on Home, once it is built.
export const S = { want3: true, duo: null };
try {
  S.want3 = localStorage.getItem('dash3d') !== 'off';
} catch {}
const ears = [];
export const onDuo = f => ears.push(f);
export const setDuo = o => {
  S.duo = o;
  if (o) for (const f of ears) f();
};

// The views. #more is the phones' menu, so on a wide screen it shows Home; anything unknown shows Home.
export const VIEWS = ['home', 'day', 'seating', 'photos', 'voice', 'suppliers', 'budget', 'invites', 'guest', 'claude', 'dj', 'more'];
export const route = () => {
  const h = location.hash.slice(1);
  return VIEWS.includes(h) && (h !== 'more' || small()) ? h : 'home';
};
