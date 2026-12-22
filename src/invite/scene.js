// The invitation's 3D part (docs/rsvp.md), from the approved prototype. Reuses the homepage's characters.
import { Scene, PerspectiveCamera, WebGLRenderer, Group, Mesh, Points, PointsMaterial, BufferGeometry, BufferAttribute, Shape, ShapeGeometry, ExtrudeGeometry, PlaneGeometry, CylinderGeometry, CircleGeometry, MeshStandardMaterial, MeshBasicMaterial, InstancedMesh, Object3D, Color, CanvasTexture, SRGBColorSpace, ACESFilmicToneMapping, PCFSoftShadowMap, Sprite, SpriteMaterial, AdditiveBlending } from '../home/vendor/three.module.min.js';
import { person, CAST, WEAR, lights, bouquet, box, mat, ball, add, tube, blink } from '../home/three/people.js';

const PI = Math.PI, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t,
  sm = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); },
  pop = t => (t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2);
const rest = () => new Promise(r => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 200 }) : setTimeout(r, 16)));
const canvas2 = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const tex = c => { const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t; };
const img = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

/* ---------- guests: everyone gets a look from their name, and can change it ---------- */
const SKIN = ['#f2c4a4', '#8a5536', '#d99a6c', '#f0bd9b', '#b9774c', '#e9b08c', '#6f4128'],
  HAIR = ['#17110f', '#3b2418', '#8a4f2c', '#b5552c', '#d9a441', '#9a9592', '#e7e1dc'],
  DRESS = ['#e98b9d', '#6aa28c', '#8c7bd0', '#e6b94f', '#4f86c6'], SUIT = ['#3f5f6b', '#6d4a63', '#4c5a3f', '#8a6a4a', '#44527f'];
const hash = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
export const lookFor = (name, turn = 0) => {
  const h = (hash(name) + turn * 2654435761) >>> 0, dress = ((h >>> 3) & 1) ^ (turn & 1);
  return { skin: h % 7, hair: (h >>> 5) % 7, style: (dress ? ['long', 'bob', 'bun', 'curly', 'topknot'] : ['crop', 'quiff', 'curly', 'bald', 'crop'])[(h >>> 9) % 5], dress, wear: (h >>> 12) % 5, extra: (h >>> 16) % 4 };
};
const dark = (c, k = 0.82) => '#' + new Color(c).multiplyScalar(k).getHexString();
const guest = l => {
  const c = (l.dress ? DRESS : SUIT)[l.wear], skin = SKIN[l.skin], common = { skin, hair: HAIR[l.hair], style: l.style, mouth: l.extra & 1 ? 'big' : 'smile' };
  return person(l.dress
    ? { ...common, lash: 1, wear: { m: WEAR.plain(c) }, sleeve: c, skirt: dark(c), legs: dark(skin, 0.94), shoes: '#fbf3e6', ...(l.extra === 2 ? { glasses: '#4a4450' } : {}) }
    : { ...common, wear: { m: WEAR.suit(c, dark(c), '#e8e9ff') }, sleeve: c, cuff: '#fff', legs: dark(c), ...(l.extra === 2 ? { beard: 1 } : l.extra === 3 ? { glasses: '#4a4450' } : {}) });
};

/* ---------- paper ---------- */
const PAPERS = { dusk: ['#8f99ea', '#7d87dc', '#6f1d3c'], olive: ['#8fa382', '#7d9170', '#f1ead8'], plum: ['#7d3b5c', '#6c2f4e', '#e9dfe6'], ivory: ['#f4f1ea', '#e6e2d8', '#2b3370'] };
const fit = (x, txt, font, size, max) => { do { x.font = font.replace('$', size); size -= 4; } while (x.measureText(txt).width > max && size > 20); };
const cover = (x, im, dx, dy, w, h, px = 0.5, py = 0.5) => { const k = Math.max(w / im.width, h / im.height), sw = w / k, sh = h / k; x.drawImage(im, (im.width - sw) * px, (im.height - sh) * py, sw, sh, dx, dy, w, h); };
const DISP = '"Funnel Display",sans-serif', SCRIPT = '"Petit Formal Script",cursive';

function address(to, paper, ink, photo, stamp) {
  const [c, x] = canvas2(1280, 880);
  x.fillStyle = paper; x.fillRect(0, 0, 1280, 880);
  x.fillStyle = ink; x.textAlign = 'center';
  fit(x, to, `$px ${SCRIPT}`, 150, 1000); x.fillText(to, 640, 520);
  // the stamp, with its teeth, and the postmark over it
  const sx = 1010, sy = 70, sw = 196, sh = 236;
  x.fillStyle = '#fff'; x.fillRect(sx, sy, sw, sh);
  x.fillStyle = paper;
  for (let i = 0; i <= 9; i++) for (const y of [sy, sy + sh]) { x.beginPath(); x.arc(sx + (i * sw) / 9, y, 6.5, 0, 7); x.fill(); }
  for (let i = 0; i <= 11; i++) for (const q of [sx, sx + sw]) { x.beginPath(); x.arc(q, sy + (i * sh) / 11, 6.5, 0, 7); x.fill(); }
  if (photo) cover(x, photo, sx + 18, sy + 18, sw - 36, sh - 36, 0.12, 0.62);
  x.strokeStyle = ink; x.globalAlpha = 0.6; x.lineWidth = 5;
  for (const r of [78, 58]) { x.beginPath(); x.arc(950, 220, r, 0, 7); x.stroke(); }
  for (let i = 0; i < 4; i++) { x.beginPath(); for (let k = 0; k <= 40; k++) x.lineTo(1030 + k * 4.6, 180 + i * 26 + Math.sin(k * 0.5) * 8); x.stroke(); }
  x.font = `600 30px ${DISP}`; x.fillStyle = ink; x.fillText(stamp[0], 950, 218); x.fillText(stamp[1], 950, 250);
  return tex(c);
}
function liner() {
  const [c, x] = canvas2(512, 384), g = x.createLinearGradient(0, 0, 0, 384);
  g.addColorStop(0, '#0d1240'); g.addColorStop(1, '#39397e'); x.fillStyle = g; x.fillRect(0, 0, 512, 384);
  for (let i = 0; i < 150; i++) { x.globalAlpha = 0.35 + ((i * 7) % 10) / 15; x.fillStyle = '#fff4d8'; x.beginPath(); x.arc((i * 197.3) % 512, (i * 91.7) % 384, i % 11 ? 1.2 : 2.8, 0, 7); x.fill(); }
  return tex(c);
}
const PW = 1240, PH = 834; // one panel of the card
function inside(w, photo) {
  const [c, x] = canvas2(PW, PH * 2);
  x.fillStyle = '#fff'; x.fillRect(0, 0, PW, PH * 2);
  if (photo) cover(x, photo, 0, 0, PW, PH, 0.62, 0.72); else { x.fillStyle = '#57609f'; x.fillRect(0, 0, PW, PH); }
  const g = x.createLinearGradient(0, 0, 0, PH); g.addColorStop(0, '#1a2158b8'); g.addColorStop(0.75, '#1a215826'); g.addColorStop(1, '#1a215800'); x.fillStyle = g; x.fillRect(0, 0, PW, PH);
  x.textAlign = 'center'; x.fillStyle = '#fff';
  x.font = `500 44px ${DISP}`; x.fillText('We’re getting married', PW / 2, 150);
  const two = w.b ? `${w.a} & ${w.b}` : w.a;
  fit(x, two, `$px ${SCRIPT}`, 168, PW - 160); x.fillText(two, PW / 2, 370);
  x.fillStyle = '#14183a';
  fit(x, w.day, `600 $px ${DISP}`, 92, PW - 160); x.fillText(w.day, PW / 2, PH + 196);
  x.font = `500 56px ${DISP}`; x.fillText([w.time, w.venue].filter(Boolean).join(' at '), PW / 2, PH + 292, PW - 140);
  x.fillStyle = '#5c607c'; x.font = `500 46px ${DISP}`; x.fillText(w.town, PW / 2, PH + 364, PW - 140);
  x.fillStyle = '#14183a'; fit(x, w.line, `$px ${SCRIPT}`, 58, PW - 180); x.fillText(w.line, PW / 2, PH + 530);
  x.fillStyle = '#5c607c'; x.font = `500 42px ${DISP}`; x.fillText(`Please reply by ${w.by}`, PW / 2, PH + 690);
  return tex(c);
}
function coverSide(w) {
  const [c, x] = canvas2(PW, PH), g = x.createLinearGradient(0, 0, 0, PH); g.addColorStop(0, '#1b2260'); g.addColorStop(1, '#2d3480'); x.fillStyle = g; x.fillRect(0, 0, PW, PH);
  x.translate(PW, PH); x.rotate(PI); // it hangs upside down until the card is opened
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = `330px ${SCRIPT}`; x.fillText(`${w.a[0] || ''}&${w.b[0] || ''}`, PW / 2, PH / 2 + 110, PW - 160);
  return tex(c);
}
function sealFace(w, wax, ink) {
  const [c, x] = canvas2(256, 256); x.fillStyle = wax; x.fillRect(0, 0, 256, 256); x.strokeStyle = ink; x.globalAlpha = 0.75; x.lineWidth = 6; x.beginPath(); x.arc(128, 128, 98, 0, 7); x.stroke();
  x.globalAlpha = 1; x.fillStyle = ink; x.textAlign = 'center'; x.font = `84px ${SCRIPT}`; x.fillText(`${w.a[0] || ''}&${w.b[0] || ''}`, 128, 156, 170); return tex(c);
}
let gt; const glowT = () => { if (gt) return gt; const [c, x] = canvas2(128, 128), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, '#fff6dd'); g.addColorStop(0.1, '#ffd28a'); g.addColorStop(0.28, '#ff9d4a55'); g.addColorStop(1, '#ff9d4a00'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return (gt = tex(c)); };

function envelope(w, to, look, photo) {
  const [paper, shade, wax] = PAPERS[look] || PAPERS.dusk, lightInk = look !== 'ivory', ink = lightInk ? '#ffffff' : '#14183a';
  const W = 3.2, H = 2.2, root = new Group(), P = (c, o = {}) => new MeshStandardMaterial({ color: c, roughness: 0.92, side: 2, ...o });
  const tri = pts => { const s = new Shape(); s.moveTo(...pts[0]); pts.slice(1).forEach(p => s.lineTo(...p)); return s; };
  const put = (g, m, z, p = root) => { const o = new Mesh(g, m); o.position.z = z; o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  const front = put(new PlaneGeometry(W, H), new MeshStandardMaterial({ map: address(to, paper, ink, photo, [w.stampDay, w.stampYear]), roughness: 0.92 }), -0.06); front.rotation.y = PI;
  const lt = liner(), lm = new MeshStandardMaterial({ map: lt, roughness: 0.8, side: 2 });
  put(new PlaneGeometry(W - 0.02, H - 0.02), lm, -0.05);
  const thin = { depth: 0.008, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 2 };
  for (const s of [-1, 1]) put(new ExtrudeGeometry(tri([[s * W / 2, H / 2], [s * W / 2, -H / 2], [s * 0.02, -0.06]]), thin), P(shade), 0.05);
  put(new ExtrudeGeometry(tri([[-W / 2, -H / 2], [W / 2, -H / 2], [0.16, 0.12], [0, 0.2], [-0.16, 0.12]]), thin), P(paper), 0.07);
  const flap = new Group(); flap.position.y = H / 2; root.add(flap);
  const fs = tri([[-W / 2, 0], [W / 2, 0], [0.2, -1.28], [0.1, -1.36], [0, -1.39], [-0.1, -1.36], [-0.2, -1.28]]);
  put(new ExtrudeGeometry(fs, thin), P(paper), 0, flap);
  const inn = new ShapeGeometry(tri([[-W / 2 + 0.14, -0.03], [W / 2 - 0.14, -0.03], [0.14, -1.21], [0, -1.28], [-0.14, -1.21]])), uv = inn.attributes.uv, ps = inn.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) / W + 0.5, -ps.getY(i) / 1.4);
  put(inn, lm, -0.009, flap);
  const s = new Group(), rim = new Shape(); s.position.set(0, -1.2, 0.02); flap.add(s);
  for (let i = 0; i <= 60; i++) { const a = (i / 60) * PI * 2, r = 0.27 + 0.016 * Math.sin(a * 5 + 1) + 0.012 * Math.sin(a * 9); rim[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  const sealMesh = new Mesh(new ExtrudeGeometry(rim, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 5 }), new MeshStandardMaterial({ color: wax, roughness: 0.34 })); sealMesh.castShadow = true; s.add(sealMesh);
  const face = new Mesh(new CircleGeometry(0.215, 48), new MeshStandardMaterial({ map: sealFace(w, wax, look === 'olive' || look === 'plum' ? '#4a2740' : '#ffe9ee'), roughness: 0.4 })); face.position.z = 0.053; s.add(face);
  // the card: two panels, hinged across the middle
  const CW = 2.9, CH = 1.95, card = new Group(), it = inside(w, photo), half = top => { const g = new PlaneGeometry(CW, CH), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setY(i, u.getY(i) / 2 + (top ? 0.5 : 0)); return g; };
  const im = new MeshStandardMaterial({ map: it, roughness: 0.8, emissive: '#fff', emissiveMap: it, emissiveIntensity: 0.42 }), white = P('#ffffff', { side: 0 });
  const low = new Mesh(half(0), im), lowB = new Mesh(new PlaneGeometry(CW, CH), white); lowB.rotation.y = PI; lowB.position.z = -0.006;
  const up = new Group(), hi = new Mesh(half(1), im), hiB = new Mesh(new PlaneGeometry(CW, CH), new MeshStandardMaterial({ map: coverSide(w), roughness: 0.7 })); hiB.rotation.y = PI; hiB.position.set(0, CH / 2, -0.006); hi.position.y = CH / 2; up.position.y = CH / 2; up.add(hi, hiB);
  for (const m of [low, lowB, hi, hiB]) m.castShadow = m.receiveShadow = true;
  card.add(low, lowB, up);
  return { root, flap, card, up, CH, front,
    set({ flip, flap: f, open }) { root.rotation.y = mix(PI, 0, flip); flap.rotation.x = -PI * 1.025 * f; flap.position.z = mix(0.1, -0.045, sm(0.45, 0.9, f)); up.rotation.x = mix(PI * 0.994, 0, open); },
    drop() { const seen = new Set(); for (const g of [root, card]) g.traverse(o => { o.geometry?.dispose(); if (o.material && !seen.has(o.material)) { seen.add(o.material); o.material.map?.dispose(); o.material.dispose(); } }); } };
}

/* ---------- the stage ---------- */
export async function stage(canvas, { still = () => false, wedding, to = '', look = 'dusk', photo, mail = true } = {}) {
  const gl = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  gl.toneMapping = ACESFilmicToneMapping; gl.toneMappingExposure = 1.04; gl.shadowMap.enabled = true; gl.shadowMap.type = PCFSoftShadowMap;
  const S = new Scene(), FOV = 18, cam = new PerspectiveCamera(FOV, 1, 1, 140), L = lights(S, gl, 1, innerWidth > 900 ? 2048 : 1024);
  Object.assign(L.key.shadow.camera, { left: -6, right: 6, top: 7, bottom: -3, near: 1, far: 40 }); L.key.shadow.camera.updateProjectionMatrix();
  const pic = photo ? await img(photo).catch(() => null) : null;
  await Promise.all([document.fonts.load(`100px ${SCRIPT}`, 'Tim & Kylie'), document.fonts.load(`500 40px ${DISP}`, 'Sat'), document.fonts.load(`600 40px ${DISP}`, 'Sat')]).catch(() => {});
  let env = null;
  if (mail) { env = envelope(wedding, to, look, pic); S.add(env.root, env.card); await rest(); }
  // the dance floor
  const people = new Group(); S.add(people);
  const disc = new Group(); people.add(disc);
  { const rim = add(disc, new CylinderGeometry(1, 1.01, 0.3, 96), mat('#e6dcec', { roughness: 0.8 }), 0, -0.17, 0); rim.receiveShadow = true;
    const top = add(disc, new CircleGeometry(0.985, 96), (() => { const [c, x] = canvas2(512, 512); for (let i = 0; i < 16; i++) for (let k = 0; k < 16; k++) { x.fillStyle = (i + k) & 1 ? '#f3d9e0' : '#5f5597'; x.fillRect(i * 32, k * 32, 32, 32); } return new MeshStandardMaterial({ map: tex(c), roughness: 0.35 }); })(), 0, -0.015, 0); top.rotation.x = -PI / 2; top.receiveShadow = true; }
  const bulbs = [], strings = new Group(); people.add(strings);
  for (const [y, z, n, w] of [[4.15, -1.6, 9, 9], [3.75, -2.4, 11, 11]]) {
    const at = u => [(u - 0.5) * w, y - Math.sin(u * PI) * 0.55, z];
    tube(strings, mat('#3a2f4a'), Array.from({ length: 9 }, (_, i) => at(i / 8)), 0.014, 48);
    for (let i = 0; i < n; i++) { const [x, q, k] = at((i + 0.5) / n), m = new MeshStandardMaterial({ color: '#f5ead0', emissive: '#ffcf80', emissiveIntensity: 0, roughness: 0.4 }); ball(strings, m, x, q - 0.14, k, 0.07, 0.095, 0.07, 14); const g = new Sprite(new SpriteMaterial({ map: glowT(), blending: AdditiveBlending, depthWrite: false, opacity: 0 })); g.position.set(x, q - 0.14, k + 0.1); g.scale.setScalar(0.9); strings.add(g); bulbs.push({ m, g }); }
  }
  await rest(); const b = CAST.bride(); await rest(); const m = CAST.groom(); await rest();
  const two = new Group(), fl = bouquet(22, 0.8); two.add(b, m); people.add(two); b.body.add(fl);
  const REST = { b: [[-0.3, 1.18, 0.56], [0.24, 1.18, 0.58]], m: [[-0.36, 1.06, 0.4], [0.5, 0.95, 0.14]] }, HOLD = { b: [[-0.62, 1.72, 0.62], [0.3, 1.62, 0.8]], m: [[-0.3, 1.2, 0.74], [0.6, 1.5, 0.62]] }, CHEER = { b: [[-0.3, 1.18, 0.56], [0.72, 2.45, 0.25]], m: [[-0.72, 2.45, 0.25], [0.5, 0.95, 0.14]] };
  const arm = (a, c, u) => a.map((v, i) => mix(v, c[i], u));
  // fireworks, petals
  const K = 80, shots = Array.from({ length: 7 }, (_, i) => { const geo = new BufferGeometry(), pos = new Float32Array(K * 3), dir = []; for (let k = 0; k < K; k++) { const u = 1 - ((k + 0.5) / K) * 2, q = k * 2.39996, s = Math.sqrt(1 - u * u), j = 0.8 + ((k * 7) % 5) * 0.07; dir.push([Math.cos(q) * s * j, u * j, Math.sin(q) * s * j]); } geo.setAttribute('position', new BufferAttribute(pos, 3)); const mt = new PointsMaterial({ size: 0.2, map: glowT(), transparent: true, depthWrite: false, blending: AdditiveBlending, color: ['#ffd35c', '#ff6f9f', '#7f9fff', '#fff0c8', '#ff8f7c', '#b79bff', '#8fe0c8'][i], toneMapped: false }), p = new Points(geo, mt); p.frustumCulled = false; p.visible = false; S.add(p); return { p, geo, pos, dir, mt, t: -9, x: 0, y: 0 }; });
  let next = 0; const fire = (x, y, t) => Object.assign(shots[next++ % 7], { t, x, y });
  const PN = 90, petals = new InstancedMesh(new CircleGeometry(0.055, 7), new MeshStandardMaterial({ color: '#fff', roughness: 0.8, side: 2 }), PN), d = new Object3D(); for (let i = 0; i < PN; i++) petals.setColorAt(i, new Color(['#f6d8cc', '#f0b7b4', '#fbeee8', '#eaa5ac', '#e7c6dc'][i % 5])); petals.frustumCulled = false; S.add(petals);
  const guests = new Map(); // key -> {g, at, slot}
  let VW = 1, VH = 1, asp = 1, lx = 0, ly = 0, sent = null, last = 0; const eye = { v: 0, ox: 0, oy: 0 };
  const order = () => [...guests.values()].filter(o => !o.out);
  const slot = (i, n, narrow) => { // front row out from the couple, then a raised row behind
    const front = narrow ? 2 : n <= 8 ? 8 : 6, side = i % 2 ? 1 : -1;
    if (i < front) return [side * (1.72 + (i >> 1) * 1.08), 0, 0.12 + (i >> 1) * 0.14];
    const k = i - front, q = ((k + 1) >> 1) * (k % 2 ? 1 : -1); return [q * 1.12, 0.95, -1.25]; };
  await gl.compileAsync(S, cam);
  const api = {
    size(w, h, dpr) { if (!w || !h) return; gl.setPixelRatio(dpr); gl.setSize(w, h, false); VW = w; VH = h; asp = cam.aspect = w / h; eye.v = 0; },
    // the list of who is on the dance floor with the couple: [{key, look}]
    guests(list) {
      const now = performance.now() / 1000, keep = new Set(list.map(o => o.key));
      for (const [k, o] of guests) if (!keep.has(k) && !o.out) o.out = now;
      for (const { key, look } of list) { const sig = JSON.stringify(look), o = guests.get(key); if (o && !o.out && o.sig === sig) continue; const g = guest(look); if (o) people.remove(o.g); people.add(g); guests.set(key, { g, sig, at: now + (o ? 0 : 0.05 * guests.size), x: o && !o.out ? o.x : undefined, y: o?.y, z: o?.z, quick: !!o && !o.out }); }
    },
    paper(w, t, l) { if (!env) return; S.remove(env.root, env.card); env.drop(); env = envelope(w, t, l, pic); S.add(env.root, env.card); },
    send(yes) { sent = { t: performance.now() / 1000, yes, n: 0 }; },
    unsend() { sent = null; },
    cheer() { const t = performance.now() / 1000; [-1.5, 1.4, 0].forEach((x, i) => fire(x, 3.9 + (i % 2) * 0.35, t + i * 0.35)); },
    draw(ms, s, px = 0, py = 0) {
      const calm = still(), t = ms / 1000, dt = Math.min(0.06, t - last || 0.016), T = calm ? 1 : t; last = t;
      const ease = (a, c, k = 5) => (calm ? c : a + (c - a) * (1 - Math.exp(-dt * k)));
      lx = ease(lx, px); ly = ease(ly, py);
      const R = s.reply || 0, crowd = !!s.crowd, tall = asp < 0.8, list = order(), n = list.length;
      // camera: how much of the world to show, and where on the screen the feet go
      const narrow = crowd ? asp < 1.3 : false, xs = list.map((_, i) => Math.abs(slot(i, n, narrow)[0])), half = Math.max(1.5, ...xs) + (crowd ? 1.05 : 0.78);
      const v0 = Math.max(5.7, 3.4 / asp), v1 = crowd ? Math.max(n > (narrow ? 2 : 8) ? 5.9 : 4.9, (half * 2) / asp) : tall ? Math.max((half * 2) / asp, 3.75 / 0.32) : Math.max(5.6, (half * 2) / (asp * 0.54));
      const v = eye.v = eye.v ? ease(eye.v, mix(v0, v1, crowd ? 1 : R), 4) : mix(v0, v1, crowd ? 1 : R), cy = mix(tall ? 2.7 : 2.05, crowd ? v / 2 - 0.72 : 2.2, crowd ? 1 : R);
      const D = v / 2 / Math.tan((FOV * PI) / 360), an = lx * 0.1 + (calm ? 0 : Math.sin(t * 0.25) * 0.03);
      cam.position.set(Math.sin(an) * D, cy + D * 0.075 - ly * 0.3, Math.cos(an) * D); cam.lookAt(0, cy, 0); cam.near = D * 0.3; cam.far = D * 3;
      const feet = tall ? 0.435 : 0.87, oy = ((cy / v + 0.5) - feet) * VH * R, ox = tall || crowd ? 0 : VW * (0.2 * R - 0.15 * (s.side || 0)); cam.setViewOffset(VW, VH, ox, crowd ? 0 : oy, VW, VH);
      const N = s.night || 0; L.key.intensity = 2.4 - N * 0.6; L.key.color.setStyle(N > 0.5 ? '#ffd3a2' : '#ffe6cb'); L.rim.intensity = 1.4 + N * 1.1; L.hemi.intensity = 0.75 - N * 0.28; S.environmentIntensity = 0.64 - N * 0.16;
      /* the envelope and its card */
      let q = { flip: s.flip || 0, flap: s.flap || 0, rise: s.rise || 0, open: s.open || 0, out: s.out || 0, fall: s.fall || 0 }, show = env && s.mail !== false, k = tall ? 0.9 : 1, ex = 0, ey = cy + 0.05, ez = 1, fly = 0, sc = k, spin = 0;
      if (env && sent) { const u = t - sent.t, f = sm(1.75, 3.1, u); show = u < 3.15; fly = f; sc = k * (tall ? 1.15 : 0.62) * pop(clamp(u / 0.35)) * mix(1, 0.1, f); q = { flip: 1, flap: 1 - sm(0.95, 1.55, u), rise: 1 - sm(0.35, 0.95, u), open: 0, out: 0, fall: 0 };
        ex = mix(0, v * asp * (tall ? 0.3 : 0.2), f); ey = mix(1.5, 1.5 + v * 0.42, f) + Math.sin(f * PI) * 0.4; ez = 2.2; spin = -f * 0.6;
        if (f > 0 && f < 1 && !calm) sent.trail = [ex, ey];
        if (sent.yes && !calm) for (const [i, [at, x, y]] of [[3.0, -1.2, 3.9], [3.35, 1.3, 4.1], [3.8, 0.1, 4.4], [4.4, 1.7, 3.8], [4.8, -1.6, 4.2], [5.5, 0, 4.1]].entries()) if (sent.n === i && u > at) { fire(x, y, t); sent.n++; } }
      if (env) { env.root.visible = show && q.fall < 0.99; env.card.visible = show && (q.rise > 0 || q.flap > 0.02) && q.out < 0.99; if (show) {
        env.set(q); const bob = calm || sent ? 0 : Math.sin(t * 1.1) * 0.05 * (1 - q.rise), tilt = (1 - q.rise) * (1 - fly);
        env.root.position.set(ex, ey + bob - q.rise * 0.62 * sc - q.fall * (v * 0.5 + 2), ez); env.root.rotation.x = (ly * 0.12 + 0.04) * tilt; env.root.rotation.y += lx * 0.22 * tilt + (calm ? 0 : Math.sin(t * 0.7) * 0.05 * tilt); env.root.rotation.z = -0.03 * tilt + spin; env.root.scale.setScalar(sc);
        // in the pocket the card follows the envelope; once clear it comes to the middle of the screen
        const free = q.fall, cs = mix(sc, sc * (tall ? 1.04 : 0.98), free), my = env.root.position.y + q.rise * 1.62 * sc, cyc = cy - (tall ? 0 : 0.02) - (env.CH / 2) * cs * q.open;
        env.card.scale.setScalar(cs); env.card.position.set(ex, mix(my, cyc, free) + q.out * (v * 0.5 + 3.2), ez + mix(0, 0.5, free)); env.card.rotation.set(mix(env.root.rotation.x, -0.03 + ly * 0.1, free) - q.out * 0.5, mix(env.root.rotation.y, lx * 0.16, free), mix(env.root.rotation.z, 0, free) + q.out * 0.12); if (q.rise < 0.02 && q.flip < 0.5) env.card.visible = false;
      } }
      /* the couple and whoever is coming */
      const C = s.couple ?? 1, dance = calm ? 0 : s.dance || 0, beat = Math.abs(Math.sin(t * 3.3)); people.visible = C > 0.001 && !s.hide;
      const wide = Math.max(2.1, half + 0.25); disc.scale.set(ease(disc.scale.x, wide, 6), 1, crowd || n > 2 ? 2 : 1.7); disc.visible = !s.table; strings.position.y = (1 - sm(0, 0.8, C)) * 2; strings.visible = (crowd || (tall ? N : R) > 0.05) && !s.table;
      bulbs.forEach((o, i) => { const g = N * (calm ? 1 : 0.88 + 0.12 * Math.sin(t * 3 + i * 1.9)); o.m.emissiveIntensity = g * 0.85; o.g.material.opacity = g * 0.7; });
      disc.position.y = (1 - C) * -2.5; people.position.y = s.lift || 0; const cheer = clamp((s.cheer || 0) + (sent?.yes ? sm(3, 3.4, t - sent.t) : 0)); two.rotation.y = dance * Math.sin(T * 0.8) * 0.6;
      for (const [g, o, at] of [[b, 0, 0], [m, 1, 0.22]]) { const c = calm ? (C > 0.4 ? 1 : 0) : clamp((C - at) / 0.7), side = o ? 1 : -1, key = o ? 'm' : 'b', hop = cheer * Math.abs(Math.sin(T * 4.2 + o)) * 0.16 * (calm ? 0 : 1); g.visible = c > 0; g.scale.setScalar(Math.max(0.001, pop(c)));
        g.position.set(side * mix(0.62, 0.6, dance), Math.sin(c * PI) * 0.7 * (1 - c) + dance * beat * 0.05 + hop, 0); g.rotation.y = -side * mix(0.2, PI / 2 - 0.5, dance); g.rotation.z = calm ? 0 : Math.sin(T * 1.5 + o * 0.5) * 0.018;
        for (const i of [0, 1]) g.arms[i].to(...arm(arm(REST[key][i], HOLD[key][i], dance), CHEER[key][i], cheer * (1 - dance)));
        g.head.rotation.set(ly * 0.1, (lx * 0.35 + (o ? -0.1 : 0.1)) * (1 - dance) + (calm ? 0 : Math.sin(T * 0.7 + o) * 0.05), calm ? 0 : Math.sin(T * 0.8 + o * 2) * 0.03); blink(g, T, o + 1); }
      fl.visible = dance < 0.3 && cheer < 0.9; fl.position.set(-0.03, 1.3, 0.72); fl.rotation.set(-0.2, 0, 0);
      let i = 0; for (const [key, o] of guests) { const a = o.out ? 1 - clamp((t - o.out) / 0.3) : calm || o.quick ? 1 : clamp((t - o.at) / 0.6); if (o.out && a <= 0) { people.remove(o.g); guests.delete(key); continue; }
        const j = o.out ? -1 : i++; if (j >= 0) { const [x, y, z] = slot(j, n, narrow); o.x = o.x === undefined ? x : ease(o.x, x, 6); o.y = o.y === undefined ? y : ease(o.y, y, 6); o.z = o.z === undefined ? z : ease(o.z, z, 6); }
        const h = hash(key) % 10, g = o.g, hi = o.out ? 0 : sm(0.1, 0.5, t - o.at) * (1 - sm(2.2, 2.8, t - o.at)), up = Math.max(calm ? 0 : hi, cheer * 0.95), vis = Math.min(a, crowd ? 1 : sm(0.2, 0.7, R)); g.visible = vis > 0.01; g.scale.setScalar(Math.max(0.001, pop(vis) * 0.95));
        g.position.set(o.x, o.y + (1 - a) * 0.5 + (calm ? 0 : Math.abs(Math.sin(T * 4 + h)) * 0.12 * up), o.z); g.rotation.y = -o.x * 0.09; g.rotation.z = calm ? 0 : Math.sin(T * 1.3 + h) * 0.02;
        const out = o.x < 0 ? 0 : 1, sd = out ? 1 : -1; g.arms[out].to(...arm([sd * 0.48, 0.98, 0.16], [sd * (0.72 + (calm ? 0 : Math.sin(T * 9 + h) * 0.12)), 2.45, 0.25], up)); g.arms[1 - out].to(-sd * 0.46, 1.0, 0.18);
        g.head.rotation.set(ly * 0.1, lx * 0.3 + (calm ? 0 : Math.sin(T * 0.6 + h) * 0.14), calm ? 0 : Math.sin(T * 0.9 + h) * 0.04); blink(g, T, h); }
      /* sky */
      for (const f of shots) { const e = (t - f.t) / 1.8; f.p.visible = e >= 0 && e < 1; if (!f.p.visible) continue; const g = 1 - Math.exp(-5 * e), r = 1.15 * (v > 9 ? 1.3 : 1); for (let j = 0; j < K; j++) { const [x, y, z] = f.dir[j]; f.pos[j * 3] = f.x + x * g * r; f.pos[j * 3 + 1] = f.y + y * g * r - e * e * 0.8; f.pos[j * 3 + 2] = -2 + z * g * 0.5; } f.geo.attributes.position.needsUpdate = true; f.mt.opacity = (1 - e) ** 0.9; f.mt.size = 0.42 * (1 - e * 0.4) * (v > 9 ? 1.4 : 1); }
      const fall = calm ? 0 : s.petals || 0, burst = s.burst || 0, wv = v * asp; petals.visible = fall > 0.01 || (burst > 0 && burst < 1);
      if (petals.visible) { for (let i = 0; i < PN; i++) { const a = i * 2.4; if (burst > 0 && burst < 1 && i % 2) { const r = burst * (1.2 + ((i * 7) % 10) * 0.28); d.position.set(Math.cos(a) * r * 0.9, cy + 0.6 + Math.sin(burst * PI * 0.9) * (1 + ((i * 3) % 7) * 0.22) - burst * burst * 3.4, 1.4 + Math.sin(a) * r * 0.5); d.scale.setScalar(Math.sin(burst * PI) * 1.3 * sm(0.06, 0.2, burst) + 0.0001); } else { const c = (t * (0.07 + (i % 7) * 0.009) + i * 0.618) % 1; d.position.set((((i * 0.377) % 1) - 0.5) * Math.min(14, wv * 1.1) + Math.sin(t * 0.9 + a) * 0.25, cy + v / 2 - c * (v + 0.6), -0.9 + ((i * 0.71) % 1) * 3); d.scale.setScalar(i / PN < fall * 0.6 ? 1 : 0.0001); } d.rotation.set(t * 1.6 + a, t * 1.1 + a * 2, a); d.updateMatrix(); petals.setMatrixAt(i, d.matrix); } petals.instanceMatrix.needsUpdate = true; }
      gl.render(S, cam);
    },
  };
  return api;
}
