// Full-screen worlds in the seat planner's language (day planner, voice notes), plus the price stage and the founders' picture
import {
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  Group,
  Mesh,
  Points,
  PointsMaterial,
  BufferGeometry,
  BufferAttribute,
  CylinderGeometry,
  SphereGeometry,
  TorusGeometry,
  LatheGeometry,
  CircleGeometry,
  RingGeometry,
  CapsuleGeometry,
  TubeGeometry,
  CatmullRomCurve3,
  PlaneGeometry,
  MeshStandardMaterial,
  MeshPhysicalMaterial,
  MeshBasicMaterial,
  InstancedMesh,
  Object3D,
  Color,
  Vector2,
  Vector3,
  CanvasTexture,
  TextureLoader,
  SRGBColorSpace,
  ACESFilmicToneMapping,
  PCFSoftShadowMap,
  DirectionalLight,
  HemisphereLight,
  PointLight,
  Raycaster,
  Sprite,
  SpriteMaterial,
  AdditiveBlending,
  Fog,
} from '../vendor/three.module.min.js';
import { person, CAST, MOVES, WEAR, pairOf, studio, lights, flute, bouquet, sparkler, box, mat, ball, add, tube, fuse, blink, V } from './people.js';
const PI = Math.PI,
  clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)),
  mix = (a, b, t) => a + (b - a) * t,
  sm = (a, b, v) => {
    const t = clamp((v - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
const pop = t => (t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2); // lands with a little overshoot
const lathe = (p, n = 48) =>
  new LatheGeometry(
    (p[0][1] > p.at(-1)[1] ? [...p].reverse() : p).map(q => new Vector2(...q)),
    n
  );
const SK = ['#f2c4a4', '#8a5536', '#d99a6c', '#f0bd9b', '#b9774c', '#e9b08c', '#6f4128'];
let gt;
const glowT = () => {
  if (gt) return gt;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d'),
    g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, '#fff6dd');
  g.addColorStop(0.1, '#ffd28a');
  g.addColorStop(0.28, '#ff9d4a55');
  g.addColorStop(1, '#ff9d4a00');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  gt = new CanvasTexture(c);
  gt.colorSpace = SRGBColorSpace;
  return gt;
};
const glow = (p, x, y, z, s = 0.34, col) => {
  const o = new Sprite(new SpriteMaterial({ map: glowT(), blending: AdditiveBlending, depthWrite: false, fog: false, ...(col ? { color: col } : {}) }));
  o.position.set(x, y, z);
  o.scale.setScalar(s);
  o.userData.s = s;
  p.add(o);
  return o;
};
const PETAL = ['#f6d8cc', '#f0b7a4', '#fbeee0', '#f2a987', '#e79c95'];
const rose = (p, i, x, y, z, r = 0.07) => {
  const o = ball(p, mat(PETAL[i % 5], { roughness: 0.85 }), x, y, z, r, r * 0.85, r, 12);
  o.rotation.set(i, i * 2, 0);
  return o;
};
const GUEST = {
  nonna: () => CAST.nonna(),
  theo: () =>
    person({
      skin: SK[1],
      hair: '#17110f',
      style: 'crop',
      mouth: 'big',
      wear: { m: WEAR.suit('#3f5f6b', '#2f4a55', '#ffd08a') },
      sleeve: '#3f5f6b',
      cuff: '#fff',
      legs: '#33505b',
    }),
  mei: () =>
    person({
      skin: SK[4],
      hair: '#1d1514',
      style: 'long',
      mouth: 'smile',
      lash: 1,
      wear: { m: WEAR.plain('#f2c46b') },
      sleeve: '#f2c46b',
      skirt: '#e0ac4e',
      legs: '#8d5a3a',
      shoes: '#fbf3e6',
    }),
  jack: () =>
    person({
      skin: SK[3],
      hair: '#d8d4d2',
      style: 'bald',
      mouth: 'big',
      tache: 1,
      glasses: '#4a4450',
      wear: { m: WEAR.suit('#8c7b9c', '#75658a', '#fff') },
      sleeve: '#8c7b9c',
      cuff: '#fff',
      legs: '#75658a',
    }),
  rosa: () =>
    person({
      skin: SK[0],
      hair: '#d9a441',
      style: 'topknot',
      mouth: 'big',
      lash: 1,
      wear: { m: WEAR.plain('#e98b74') },
      sleeve: '#e98b74',
      skirt: '#d8755d',
      legs: '#d9a98a',
      shoes: '#f2c4a4',
    }),
  sam: () =>
    person({ skin: SK[5], hair: '#b5552c', style: 'quiff', beard: 1, mouth: 'big', wear: { m: WEAR.shirt('#cfe0ea') }, sleeve: '#cfe0ea', legs: '#3a4560' }),
};

/* ---------- one renderer, two worlds ---------- */
export function* worlds(canvas, { still, spare = 0, strip = false, solo = false }) {
  const gl = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  gl.toneMapping = ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.12;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = PCFSoftShadowMap;
  const env = studio(
    gl,
    [
      [0, '#141b4a'],
      [0.45, '#6a4a78'],
      [0.53, '#ffb27a'],
      [0.57, '#3a2a22'],
      [1, '#15110f'],
    ],
    [
      [90, 45, 110, 30, '#ffd9a8', 8],
      [320, 55, 130, 20, '#ffc88e', 7],
    ]
  );
  yield;
  // the same gravel court as the seat planner
  const fc = document.createElement('canvas');
  fc.width = fc.height = 512;
  const fx = fc.getContext('2d');
  fx.fillStyle = '#34363f';
  fx.fillRect(0, 0, 512, 512);
  let sd = 7;
  const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 9000; i++) {
    const v = (60 + rnd() * 70) | 0;
    fx.fillStyle = `rgba(${(v * 0.72 + 4) | 0},${(v * 0.72 + 6) | 0},${(v * 0.72 + 16) | 0},.5)`;
    fx.beginPath();
    fx.ellipse(rnd() * 512, rnd() * 512, 1 + rnd() * 2.4, 1 + rnd() * 1.6, rnd() * 3, 0, 7);
    fx.fill();
  }
  const ft = new CanvasTexture(fc);
  ft.colorSpace = SRGBColorSpace;
  ft.wrapS = ft.wrapT = 1000;
  ft.repeat.set(22, 22);
  let VW = 1,
    VH = 1,
    tall = false,
    world = null;
  const ray = new Raycaster(),
    v = new Vector3(),
    d = new Object3D();
  const xy = p => {
    v.copy(p).project(world.cam);
    return [((v.x + 1) / 2) * VW, ((1 - v.y) / 2) * VH];
  };
  function court() {
    const scene = new Scene();
    scene.background = new Color('#12132c');
    scene.fog = new Fog('#12132c', 30, 66);
    scene.environment = env;
    scene.environmentIntensity = 0.55;
    const hemi = new HemisphereLight('#8f9af0', '#2b2a3a', 1.25),
      sun = new DirectionalLight('#ffd9b4', 2.1);
    sun.position.set(-9, 12, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 2, far: 40 });
    sun.shadow.radius = 5;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.02;
    scene.add(hemi, sun);
    const floor = new Mesh(new CircleGeometry(44, 64), new MeshStandardMaterial({ map: ft, roughness: 1 }));
    floor.rotation.x = -PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    return {
      scene,
      hemi,
      sun,
      cam: new PerspectiveCamera(34, 1, 0.1, 90),
      yaw: 0,
      goal: { x: 0, y: 0, z: 0, d: 18, p: 0.9, w: 0 },
      now: { x: 0, y: 0, z: 0, d: 26, p: 1.2, w: 0 },
    };
  }
  function fly(w, dt, ms) {
    for (const k in w.goal) w.now[k] = still() ? w.goal[k] : w.now[k] + (w.goal[k] - w.now[k]) * (1 - Math.exp(-dt * 0.0046));
    const n = w.now,
      a = w.yaw + n.w + (still() ? 0 : Math.sin(ms * 0.00018) * 0.05);
    w.cam.position.set(n.x + Math.sin(a) * Math.cos(n.p) * n.d, n.y + Math.sin(n.p) * n.d, n.z + Math.cos(a) * Math.cos(n.p) * n.d);
    w.cam.lookAt(n.x, n.y, n.z);
    w.cam.updateMatrixWorld();
  }
  const stone = new MeshStandardMaterial({ color: '#cdbcb2', roughness: 0.85 }),
    brass = new MeshStandardMaterial({ color: '#c9974f', metalness: 1, roughness: 0.28 }),
    wood = new MeshStandardMaterial({ color: '#7b4a29', roughness: 0.55 });

  /* ---------- the day: eight moments on a path, in order ---------- */
  const N = 8,
    FIXED = 7;
  function* makeDay() {
    const w = court(),
      S = w.scene,
      items = [];
    w.now = { ...w.now };
    const peg = lathe(
      [
        [0, 0.2],
        [0.74, 0.2],
        [0.8, 0.185],
        [0.83, 0.14],
        [0.85, 0.02],
        [0.87, 0],
      ],
      72
    );
    // little scenes. Each returns what moves
    const small = (g, p, s, x = 0, z = 0, ry = 0) => {
      const h = new Group();
      h.add(p);
      h.scale.setScalar(s);
      h.position.set(x, 0.2, z);
      h.rotation.y = ry;
      g.add(h);
      return h;
    };
    const scenes = [
      g => {
        const a = new Group();
        g.add(a);
        add(a, new TorusGeometry(0.6, 0.03, 10, 48, PI), wood, 0, 0.78, -0.28);
        for (const s of [-1, 1]) add(a, new CylinderGeometry(0.03, 0.03, 0.6, 10), wood, s * 0.6, 0.48, -0.28);
        for (let i = 0; i < 46; i++) {
          const t = (i / 45) * PI,
            j = (i * 7) % 5;
          rose(
            a,
            i,
            Math.cos(t) * (0.6 + (j - 2) * 0.018),
            0.78 + Math.sin(t) * (0.6 + (j - 2) * 0.018),
            -0.28 + (((i * 3) % 4) - 1.5) * 0.04,
            0.062 + j * 0.006
          );
        }
        for (let i = 0; i < 26; i++) {
          const t = ((i + 0.5) / 26) * PI,
            l = ball(a, mat('#58704a', { roughness: 0.9 }), Math.cos(t) * 0.64, 0.78 + Math.sin(t) * 0.64, -0.3, 0.075, 0.03, 0.04, 8);
          l.rotation.z = t;
        }
        fuse(a);
        const b = CAST.bride(),
          m = CAST.groom(),
          f = bouquet(16, 0.8);
        b.body.add(f);
        f.position.set(0.1, 1.25, 0.6);
        b.arms[0].to(-0.15, 1.15, 0.5);
        b.arms[1].to(0.3, 1.15, 0.5);
        small(g, b, 0.33, -0.23, 0.12, 0.45);
        small(g, m, 0.33, 0.24, 0.12, -0.45);
        return t => {
          b.head.rotation.set(0, 0.25 + Math.sin(t * 0.8) * 0.08, -0.06);
          m.head.rotation.set(0, -0.25 + Math.sin(t * 0.7 + 1) * 0.08, 0.06);
          blink(b, t, 1);
          blink(m, t, 2);
        };
      },
      g => {
        const p = CAST.joao();
        small(g, p, 0.37, -0.1, 0.02, 0.1);
        return (t, k) => {
          MOVES.joao(p, t, k);
          blink(p, t, 3);
        };
      },
      g => {
        const a = new Group();
        g.add(a);
        add(
          a,
          lathe(
            [
              [0, 0.62],
              [0.4, 0.62],
              [0.45, 0.61],
              [0.465, 0.56],
              [0.48, 0.4],
              [0.5, 0.22],
              [0.52, 0.2],
            ],
            80
          ),
          mat('#efe4d6', { roughness: 0.9 })
        );
        for (let i = 0; i < 5; i++) {
          const t = (i / 5) * PI * 2 + 0.3,
            x = Math.cos(t),
            z = Math.sin(t);
          add(a, new CylinderGeometry(0.1, 0.1, 0.012, 28), mat('#fffaf2', { roughness: 0.25 }), x * 0.31, 0.628, z * 0.31);
          const c = new Group();
          a.add(c);
          c.position.set(x * 0.66, 0.2, z * 0.66);
          c.rotation.y = -t - PI / 2;
          add(c, new CylinderGeometry(0.11, 0.11, 0.03, 20), mat('#c69a68'), 0, 0.28, 0);
          add(c, new TorusGeometry(0.1, 0.013, 8, 20, PI), wood, 0, 0.42, 0.1);
          for (const q of [-1, 1]) {
            add(c, new CylinderGeometry(0.011, 0.011, 0.28, 8), wood, q * 0.08, 0.14, 0.07);
            add(c, new CylinderGeometry(0.011, 0.011, 0.28, 8), wood, q * 0.08, 0.14, -0.07);
            add(c, new CylinderGeometry(0.011, 0.011, 0.15, 8), wood, q * 0.1, 0.35, 0.1);
          }
        }
        for (let i = 0; i < 12; i++) {
          const t = i * 2.4,
            q = Math.sqrt(i / 12) * 0.12;
          rose(a, i, Math.cos(t) * q, 0.7 - q * 0.3, Math.sin(t) * q, 0.05);
        }
        for (let i = 0; i < 3; i++) {
          const t = i * 2.1 + 0.8;
          add(a, new CylinderGeometry(0.012, 0.013, 0.17, 10), mat('#f0c7ae'), Math.cos(t) * 0.2, 0.7, Math.sin(t) * 0.2);
        }
        fuse(a, true);
        const f = [0, 1, 2].map(i => glow(g, Math.cos(i * 2.1 + 0.8) * 0.2, 0.81, Math.sin(i * 2.1 + 0.8) * 0.2, 0.3));
        return t => f.forEach((s, i) => s.scale.setScalar(0.28 + 0.05 * Math.sin(t * 9 + i * 2)));
      },
      g => {
        const p = GUEST.jack();
        small(g, p, 0.37, 0.06, -0.12, -0.12);
        const f = flute();
        p.arms[1].h.add(f);
        f.position.set(0, -0.1, 0.08);
        const m = new Group();
        g.add(m);
        add(m, new CylinderGeometry(0.14, 0.16, 0.03, 28), mat('#24222c'), -0.1, 0.215, 0.36);
        add(m, new CylinderGeometry(0.013, 0.013, 0.5, 10), mat('#8d90a0', { metalness: 0.8, roughness: 0.3 }), -0.1, 0.46, 0.36);
        const h = ball(m, mat('#8d90a0', { metalness: 0.6, roughness: 0.4 }), -0.1, 0.76, 0.33, 0.062);
        add(m, new CylinderGeometry(0.04, 0.028, 0.14, 16), mat('#24222c'), -0.1, 0.69, 0.35).rotation.x = -0.3;
        const r = [0, 1, 2].map(() => {
          const o = new Mesh(new TorusGeometry(0.12, 0.008, 8, 40), new MeshBasicMaterial({ color: '#ffcfa0', transparent: true, depthWrite: false }));
          o.position.copy(h.position);
          g.add(o);
          return o;
        });
        return t => {
          p.arms[0].to(-0.5, 1.2 + Math.sin(t * 2) * 0.12, 0.4);
          p.arms[1].to(0.66, 1.85 + Math.sin(t * 1.1) * 0.05, 0.42);
          p.head.rotation.set(0.05 + Math.sin(t * 4) * 0.03, Math.sin(t * 0.7) * 0.2, 0);
          blink(p, t, 4);
          r.forEach((o, i) => {
            const q = (t * 0.5 + i / 3) % 1;
            o.scale.setScalar(1 + q * 2.6);
            o.material.opacity = (1 - q) * 0.65;
          });
        };
      },
      g => {
        const a = new Group();
        g.add(a);
        add(a, new CylinderGeometry(0.5, 0.47, 0.05, 56), mat('#fffaf2', { roughness: 0.2, clearcoat: 0.8 }), 0, 0.42, 0);
        add(
          a,
          lathe(
            [
              [0, 0.2],
              [0.28, 0.2],
              [0.24, 0.24],
              [0.08, 0.28],
              [0.07, 0.36],
              [0.16, 0.4],
            ],
            40
          ),
          mat('#fffaf2', { roughness: 0.2, clearcoat: 0.8 })
        );
        [
          [0.39, 0.3],
          [0.28, 0.26],
          [0.17, 0.22],
        ].reduce((y, [r, h], i) => {
          add(
            a,
            lathe(
              [
                [0, 0],
                [r - 0.02, 0],
                [r, 0.02],
                [r, h - 0.04],
                [r - 0.03, h],
                [0, h],
              ],
              56
            ),
            mat(['#fff4e8', '#ffd9c6', '#fff4e8'][i], { roughness: 0.55 }),
            0,
            y,
            0
          );
          for (let k = 0; k < 22 - i * 5; k++) {
            const t = (k / (22 - i * 5)) * PI * 2;
            ball(a, mat('#f2a987'), Math.cos(t) * r, y + 0.02, Math.sin(t) * r, 0.026, 0.026, 0.026, 8);
          }
          for (let k = 0; k < 6; k++)
            rose(a, k + i, Math.cos(k * 0.42 + i * 1.8) * r * 0.92, y + h - 0.01 + (k % 2) * 0.03, Math.sin(k * 0.42 + i * 1.8) * r * 0.92, 0.055);
          return y + h;
        }, 0.445);
        for (let k = 0; k < 7; k++) {
          const t = k * 2.4,
            q = Math.sqrt(k / 7) * 0.1;
          rose(a, k, Math.cos(t) * q, 1.28 - q * 0.3, Math.sin(t) * q, 0.06);
        }
        fuse(a);
        const f = [-1, 0, 1].map(i => glow(g, i * 0.36, 0.62 + Math.abs(i) * -0.0, 0.46, 0.22));
        return t => {
          a.rotation.y = t * 0.25;
          f.forEach((s, i) => s.scale.setScalar(0.2 + 0.05 * Math.sin(t * 7 + i * 2)));
        };
      },
      g => {
        const a = new Group();
        g.add(a);
        for (let x = -3; x <= 3; x++)
          for (let z = -3; z <= 3; z++)
            if (x * x + z * z < 11)
              add(a, box(0.2, 0.03, 0.2, 0.01), mat((x + z) & 1 ? '#f7cdbd' : '#7a5590', { roughness: 0.3, clearcoat: 0.6 }), x * 0.205, 0.212, z * 0.205);
        fuse(a);
        const p = pairOf('pair');
        small(g, p, 0.34);
        const b = new Mesh(new SphereGeometry(0.15, 16, 11), mat('#e6e9ff', { metalness: 1, roughness: 0.1, flatShading: true }));
        b.position.set(0, 1.62, 0);
        g.add(b);
        add(g, new CylinderGeometry(0.006, 0.006, 1.2, 6), mat('#777'), 0, 2.3, 0).visible = false;
        const dots = Array.from({ length: 12 }, (_, i) => glow(g, 0, 0.25, 0, 0.16, ['#ffd28a', '#ff9dbb', '#9fb2ff'][i % 3]));
        return t => {
          MOVES.pair(p, t);
          p.rotation.y = t * 0.5;
          b.rotation.y = t * 0.8;
          blink(p.b, t, 1);
          blink(p.m, t, 2);
          dots.forEach((s, i) => {
            const q = t * 0.5 + i * 0.524,
              r = 0.35 + (0.34 * ((i * 5) % 7)) / 7;
            s.position.set(Math.cos(q) * r, 0.26, Math.sin(q) * r);
          });
        };
      },
      g => {
        const p = pairOf('watch');
        p.rotation.y = 0;
        small(g, p, 0.35);
        const b = p.b,
          m = p.m,
          q = sparkler();
        b.arms[0].to(-0.75, 2.15, 0.4);
        b.arms[1].to(0.45, 1.2, 0.5);
        m.arms[0].to(-0.45, 1.2, 0.5);
        m.arms[1].to(0.75, 2.15, 0.4);
        m.arms[1].h.add(q);
        q.quaternion.setFromUnitVectors(V(0, 1, 0), V(0, 0.6, 0.8).normalize());
        return t => {
          for (const s of [p.sp, q]) {
            s.star.material.rotation = t * 9;
            s.star.scale.setScalar(1.15 + 0.25 * Math.sin(t * 31) * Math.sin(t * 17));
          }
          b.head.rotation.set(-0.1, -0.2, 0.08);
          m.head.rotation.set(-0.1, 0.2, -0.08);
          blink(b, t, 1);
          blink(m, t, 2);
        };
      },
      g => {
        const a = new Group();
        g.add(a);
        add(a, box(0.95, 0.12, 0.5, 0.03), wood, 0, 0.27, 0);
        for (let i = 0; i < 3; i++) {
          const h = [0.5, 0.66, 0.5][i],
            c = ['#e0765c', '#f2c46b', '#5f74b8'][i];
          const t = add(a, new CylinderGeometry(0.11, 0.11, h, 28), mat(c, { roughness: 0.5 }), (i - 1) * 0.29, 0.33 + h / 2, 0);
          add(a, new TorusGeometry(0.11, 0.016, 8, 28), mat('#fbf3e6'), (i - 1) * 0.29, 0.33 + h, 0).rotation.x = PI / 2;
          add(a, new CylinderGeometry(0.092, 0.092, 0.02, 28), mat('#15121a'), (i - 1) * 0.29, 0.33 + h, 0);
          add(a, new CylinderGeometry(0.113, 0.113, 0.06, 28), mat('#fbf3e6'), (i - 1) * 0.29, 0.33 + h * 0.5, 0);
        } // bolted to the court: this one never moves
        const r = add(a, new TorusGeometry(0.9, 0.045, 12, 72), brass, 0, 0.03, 0);
        r.rotation.x = PI / 2;
        for (let i = 0; i < 8; i++) {
          const q = (i / 8) * PI * 2;
          add(a, new CylinderGeometry(0.065, 0.065, 0.06, 6), brass, Math.cos(q) * 0.9, 0.08, Math.sin(q) * 0.9);
        }
        fuse(a);
        const M = 70,
          bs = [0, 1, 2].map(i => {
            const geo = new BufferGeometry(),
              pos = new Float32Array(M * 3),
              dir = [];
            for (let k = 0; k < M; k++) {
              const u = rnd() * 2 - 1,
                q = rnd() * 6.283,
                s = Math.sqrt(1 - u * u);
              dir.push([Math.cos(q) * s, u, Math.sin(q) * s]);
            }
            geo.setAttribute('position', new BufferAttribute(pos, 3));
            const m = new PointsMaterial({
                map: glowT(),
                color: ['#ffc98e', '#ff8fae', '#9fb8ff'][i],
                size: 0.26,
                transparent: true,
                depthWrite: false,
                blending: AdditiveBlending,
                fog: false,
              }),
              p = new Points(geo, m);
            p.frustumCulled = false;
            g.add(p);
            return { geo, pos, dir, m, x: (i - 1) * 0.5, o: i * 0.37, n: -1 };
          });
        return t =>
          bs.forEach((b, i) => {
            const c = t * 0.42 + b.o,
              n = Math.floor(c),
              q = c - n;
            const up = clamp(q / 0.22),
              e = q < 0.22 ? 0 : 1 - Math.exp(-5 * (q - 0.22)),
              y = mix(1, 2.5 + (i === 1 ? 0.5 : 0), 1 - (1 - up) ** 2);
            for (let k = 0; k < M; k++) {
              const [a, u, z] = b.dir[k];
              b.pos[k * 3] = mix((i - 1) * 0.29, b.x, up) + a * e * 0.85;
              b.pos[k * 3 + 1] = y + u * e * 0.85 - (q > 0.22 ? (q - 0.22) ** 2 * 0.9 : 0);
              b.pos[k * 3 + 2] = z * e * 0.85;
            }
            b.geo.attributes.position.needsUpdate = true;
            b.m.opacity = q < 0.22 ? 0.05 : (1 - (q - 0.22) / 0.78) ** 1.4;
            b.m.size = q < 0.22 ? 0.2 : 0.26;
          });
      },
    ];
    // dashboard only (spare > 0): getting ready, couple portraits, then little guest pairs for any other moment
    const extra = [
      g => {
        const a = new Group();
        g.add(a);
        add(a, box(0.5, 0.05, 0.22, 0.02), wood, 0.05, 0.62, -0.42);
        for (const x of [-0.17, 0.27]) add(a, new CylinderGeometry(0.02, 0.02, 0.42, 8), wood, x, 0.41, -0.42);
        const mirror = add(a, new CylinderGeometry(0.2, 0.2, 0.02, 32), mat('#dfe6ff', { metalness: 1, roughness: 0.08 }), 0.05, 0.98, -0.5);
        mirror.rotation.x = PI / 2;
        mirror.scale.set(1, 1, 1.35);
        add(a, new TorusGeometry(0.2, 0.02, 8, 32), brass, 0.05, 0.98, -0.49).scale.set(1, 1.35, 1);
        for (let i = 0; i < 5; i++) rose(a, i, -0.12 + i * 0.03, 0.67, -0.4 + (i % 2) * 0.04, 0.035);
        fuse(a);
        const b = CAST.bride(),
          f = GUEST.rosa();
        small(g, b, 0.33, -0.05, 0.08, PI * 0.85);
        small(g, f, 0.31, 0.3, 0.22, -0.7);
        f.arms[0].to(-0.25, 1.5, 0.35);
        return t => {
          b.head.rotation.set(0, Math.sin(t * 0.6) * 0.12, 0);
          f.arms[0].to(-0.25, 1.5 + Math.sin(t * 4) * 0.05, 0.35);
          blink(b, t, 1);
          blink(f, t, 4);
        };
      },
      g => {
        const p = pairOf('pair');
        small(g, p, 0.33, -0.2, -0.05, 0.5);
        const c = GUEST.sam();
        small(g, c, 0.32, 0.4, 0.2, -1.1);
        const cam = new Group();
        g.add(cam);
        cam.position.set(0.2, 0, 0.1);
        cam.rotation.y = -1.1;
        for (let i = 0; i < 3; i++) {
          const l = add(cam, new CylinderGeometry(0.008, 0.008, 0.5, 6), mat('#2a2430'), Math.cos(i * 2.1) * 0.06, 0.44, Math.sin(i * 2.1) * 0.06);
          l.rotation.set(Math.sin(i * 2.1) * 0.2, 0, -Math.cos(i * 2.1) * 0.2);
        }
        add(cam, box(0.16, 0.11, 0.08, 0.02), mat('#24222c'), 0, 0.72, 0);
        add(cam, new CylinderGeometry(0.035, 0.04, 0.08, 16), mat('#8d90a0', { metalness: 0.7, roughness: 0.3 }), 0, 0.72, -0.07).rotation.x = PI / 2;
        const fl = glow(g, 0.2 + Math.sin(-1.1) * -0.12, 0.74, 0.1 - Math.cos(-1.1) * 0.12, 0.5, '#e6ecff');
        return t => {
          MOVES.pair(p, t);
          p.rotation.y = Math.sin(t * 0.55) * 0.15;
          blink(p.b, t, 1);
          blink(p.m, t, 2);
          blink(c, t, 3);
          fl.scale.setScalar((t * 0.4) % 1 < 0.04 ? 0.9 : 0.001);
        };
      },
    ];
    const PAIRS = [['theo', 'mei'], ['jack', 'rosa'], ['sam', 'nonna']];
    for (let k = 0; k < spare; k++)
      scenes.push(
        extra[k] ||
          (g => {
            const [x, y] = PAIRS[k % 3],
              l = GUEST[x](),
              r = GUEST[y]();
            small(g, l, 0.32, -0.18, 0, 0.45);
            small(g, r, 0.32, 0.18, 0, -0.45);
            return t => {
              l.head.rotation.set(0, 0.3 + Math.sin(t * 0.9 + k) * 0.1, 0);
              r.head.rotation.set(0, -0.3 + Math.sin(t * 0.8 + k + 1) * 0.1, 0);
              blink(l, t, k);
              blink(r, t, k + 2);
            };
          })
      );
    for (let i = 0; i < N + spare; i++) {
      const g = new Group(),
        p = add(g, peg, stone);
      p.castShadow = true;
      const move = scenes[i](g);
      S.add(g);
      items.push({ g, move, on: i < N, pos: i, u: i === FIXED ? 7.6 : i, shift: 0, vel: 0, want: 0, wait: 0, t0: 0, k: 0, hop: -1e9, w: V() });
      yield;
    }
    // the path: pale stepping stones and lanterns
    const M = 96,
      step = new InstancedMesh(new CylinderGeometry(0.16, 0.17, 0.05, 9), new MeshStandardMaterial({ color: '#8d87a0', roughness: 0.95 }), M);
    step.receiveShadow = true;
    S.add(step);
    const L = 7,
      posts = Array.from({ length: L }, () => {
        const g = new Group();
        add(g, new CylinderGeometry(0.02, 0.03, 0.8, 8), mat('#2a2430'), 0, 0.4, 0);
        add(g, box(0.16, 0.2, 0.16, 0.03), new MeshStandardMaterial({ color: '#ffd9a8', emissive: '#ffab5e', emissiveIntensity: 1.2 }), 0, 0.88, 0);
        add(g, new CylinderGeometry(0.03, 0.13, 0.08, 4), mat('#2a2430'), 0, 1.02, 0).rotation.y = PI / 4;
        const s = glow(g, 0, 0.88, 0, 1.3);
        g.s = s;
        g.visible = !spare; // the dashboard path has no lanterns
        S.add(g);
        return g;
      });
    let span = 7.6,
      count = N;
    const wideBy = () => (strip ? span / 7.6 : 1),
      at = u =>
        tall ? [mix(-7.6, 7.4, u / span), 1.9 * Math.cos(u * PI)] : [mix(-6.35, 6.35, u / span) * wideBy(), (strip ? 0.62 : 1.75) * Math.cos(u * PI) + 0.35];
    let sel = -1,
      tod = 0.2,
      born = 0;
    const lamp = new PointLight('#ffae66', 5, 5, 1.7);
    S.add(lamp);
    const A = [new Color('#ffbe86'), new Color('#93a6ff')],
      B = [new Color('#3b2848'), new Color('#0d1030')],
      H = [new Color('#c79ac0'), new Color('#7f8ce8')];
    Object.assign(w, {
      items,
      layout() {
        for (let i = 0; i < M; i++) {
          const u = mix(-0.9, span + 0.8, i / (M - 1)),
            [x, z] = at(u);
          d.position.set(x, 0.012, z + (((i * 37) % 7) - 3) * 0.02);
          d.rotation.set(0, i, 0);
          d.scale.setScalar(0.8 + ((i * 13) % 5) * 0.08);
          d.updateMatrix();
          step.setMatrixAt(i, d.matrix);
        }
        step.instanceMatrix.needsUpdate = true;
        posts.forEach((p, i) => {
          const [x, z] = at(((i + 0.5) * span) / 7.6);
          p.position.set(x, 0, strip ? -1.5 : z + (i % 2 ? -1 : 1) * (tall ? 0.4 : 2.1));
        });
      },
      // which moments are on the path, in what order, and how many minutes each has slipped
      order(ids, mins) {
        items.forEach(it => {
          it.was = it.on;
          it.on = false;
        });
        const last = items[ids.at(-1)];
        count = ids.length;
        span = count - 1 + (last === items[FIXED] ? 0.6 : 0) || 1;
        ids.forEach((id, p) => {
          const it = items[id],
            u = it === last && id === FIXED ? p + 0.6 : p;
          it.on = true;
          if (it.was) it.shift += it.u - u;
          else {
            it.t0 = performance.now();
            it.k = 0;
            it.shift = 0;
          }
          it.u = u;
          it.pos = p;
          it.want = Math.min(0.8, ((mins[p] || 0) / 30) * 0.6);
          it.wait = p * 50;
        });
        w.layout();
        w.focus(sel);
      },
      focus(i) {
        sel = i;
        if (strip) {
          const asp = VW / VH;
          if (i < 0) w.goal = { x: 0, y: 0.75, z: 0, d: Math.max((14.6 * wideBy()) / (0.611 * asp), 9.6), p: 0.5, w: 0 };
          else {
            const it = items[i],
              [x, z] = at(it.u + it.want);
            w.goal = { x, y: 0.95, z, d: asp < 1.5 ? 6.6 : 6.2, p: 0.34, w: 0 };
          }
          return;
        }
        if (i < 0)
          w.goal = {
            x: tall ? -0.45 : 0,
            y: tall ? 0 : 0.15,
            z: tall ? 0 : 0.1,
            d: tall ? (VW / VH > 0.5 ? 42 : 38) : 17.6,
            p: tall ? 1.02 : 0.8,
            w: tall ? PI / 2 : 0,
          };
        else {
          const it = items[i],
            [x, z] = at(it.u + it.want);
          w.goal = { x, y: tall ? 0.9 : 0.85, z, d: tall ? 10 : 7.4, p: tall ? 0.78 : 0.42, w: tall ? PI / 2 : 0 };
        }
      },
      late(from, m) {
        const s = (m / 30) * 0.6;
        items.forEach((it, i) => {
          if (i === FIXED) return;
          it.want = i >= from ? s : 0;
          it.wait = i >= from ? (i - from) * 70 : 0;
        });
        if (sel >= 0) w.focus(sel);
      },
      nudge(ms) {
        items[FIXED].hop = ms;
      },
      enter(ms) {
        born = ms;
        items.forEach((it, i) => {
          it.t0 = ms + 260 + i * 150;
          it.k = 0;
        });
        tod = 0;
        w.now = { x: 0, y: 1, z: 0, d: tall ? 26 : 12, p: 0.5, w: w.goal.w - 0.5 };
        w.yaw = 0;
      },
      anchor(i) {
        const it = items[i];
        if (strip && sel >= 0) return v.set(it.g.position.x, 2.15, it.g.position.z);
        if (tall && sel < 0) {
          const s = clamp(it.g.position.z / 0.3, -1, 1);
          return v.set(it.g.position.x - 0.1, 0.5, it.g.position.z - s * (VW < 500 && VW / VH > 0.5 ? 4.1 : 3.2));
        }
        if (tall) return v.set(it.g.position.x + 1.5, 0, it.g.position.z);
        return v.set(it.g.position.x, sel >= 0 ? 0.0 : [2.1, 2.0, 1.45, 1.95, 2.1, 2.3, 2.05, 1.5][i] ?? 1.9, it.g.position.z + (sel >= 0 ? 1 : 0));
      },
      ready: i => items[i].on && items[i].k > 0.92,
      hit() {
        let best = -1,
          bd = 1.1;
        const o = ray.ray;
        items.forEach((it, i) => {
          if (!it.on) return;
          const q = o.distanceToPoint(v.set(it.g.position.x, 0.6, it.g.position.z));
          if (q < bd) {
            bd = q;
            best = i;
          }
        });
        return best;
      },
      draw(dt, ms) {
        const t = still() ? 1.2 : ms / 1000,
          q = still() ? 1 : clamp((ms - born) / 3200);
        const want = sel >= 0 ? items[sel].pos / Math.max(1, count - 1) : mix(0.05, 0.62, sm(0, 1, q));
        tod = still() ? want : tod + (want - tod) * (1 - Math.exp(-dt * 0.0022));
        w.sun.color.copy(A[0]).lerp(A[1], sm(0.45, 0.95, tod));
        w.sun.intensity = mix(3.9, 1.6, sm(0.25, 0.9, tod));
        w.sun.position.set(mix(-12, 6, tod), mix(6.5, 13, tod), mix(8, 5, tod));
        if (tall) {
          const p = w.sun.position;
          p.set(p.z, p.y, -p.x);
        }
        w.hemi.color.copy(H[0]).lerp(H[1], tod);
        w.hemi.intensity = mix(2.1, 1.35, sm(0, 0.7, tod));
        S.background.copy(B[0]).lerp(B[1], sm(0, 0.8, tod));
        S.fog.color.copy(S.background);
        posts.forEach((p, i) => {
          const o = sm(i * 0.06, i * 0.06 + 0.22, tod);
          p.s.material.opacity = o;
          p.s.scale.setScalar(1.25 + 0.1 * Math.sin(t * 6 + i * 2));
          p.children[1].material.emissiveIntensity = 0.15 + o * 1.4;
        });
        items.forEach((it, i) => {
          if (!it.on) {
            it.g.visible = false;
            return;
          }
          it.k = still() ? 1 : clamp((ms - it.t0) / 900);
          const e = pop(it.k),
            rise = 1 - (1 - it.k) ** 3;
          if (still()) {
            it.shift = it.want;
          } else if (it.wait > 0) it.wait -= dt;
          else {
            const h = Math.min(dt, 34) / 1000;
            it.vel += ((it.want - it.shift) * 90 - it.vel * 15) * h;
            it.shift += it.vel * h;
          }
          const [x, z] = at(it.u + it.shift),
            sx = tall ? 3.5 : (((i * 3) % 8) - 3.5) * 0.5,
            sz = tall ? (((i * 3) % 8) - 3.5) * 0.4 : 4.5 + ((i * 5) % 3) * 0.5,
            hop = ms - it.hop < 520 && !still() ? Math.sin((ms - it.hop) * 0.05) * 0.05 * (1 - (ms - it.hop) / 520) : 0;
          it.g.visible = it.k > 0;
          it.g.position.set(mix(sx, x, rise) + hop, Math.sin(clamp(it.k * 1.15) * PI) * 2.4 * (1 - it.k * 0.3), mix(sz, z, rise));
          it.g.scale.setScalar(Math.max(0.001, (0.35 + 0.65 * e) * (tall ? 1.3 : 1.12)));
          it.g.rotation.set(0, (tall ? PI / 2 : 0) + (1 - rise) * 3 + (i === FIXED ? 0 : it.vel * -0.06), tall ? 0 : it.vel * -0.05);
          if (sel < 0 || Math.abs(sel - i) < 3) it.move(t + i * 1.3, 0);
        });
        const f = w.now;
        lamp.position.set(f.x, 1.7, f.z + 1.2);
        lamp.intensity = sel >= 0 ? 6 * sm(0.3, 0.8, tod) : 0;
        fly(w, dt, ms);
        gl.render(S, w.cam);
      },
    });
    return w;
  }

  /* ---------- voice notes: guests round a tape recorder, sound running over the gravel ---------- */
  const WHO = ['nonna', 'theo', 'mei', 'jack', 'rosa', 'sam'];
  // a record player: wooden plinth, spinning vinyl with a printed label, a tonearm that swings on when a song plays
  function turntable(T) {
    const vinyl = mat('#17161d', { roughness: 0.22, clearcoat: 0.8 }),
      groove = mat('#2c2a36', { roughness: 0.3 }),
      cream = mat('#fff4e8', { roughness: 0.6 });
    add(T, box(3.4, 0.42, 2.7, 0.14), wood, 0, 0.21, 0);
    add(T, box(3.3, 0.04, 2.6, 0.02), cream, 0, 0.44, 0);
    const plat = new Group();
    T.add(plat);
    plat.position.set(-0.32, 0.47, 0);
    add(plat, new CylinderGeometry(1.12, 1.12, 0.06, 64), brass, 0, 0, 0);
    add(plat, new CylinderGeometry(1.06, 1.06, 0.04, 64), vinyl, 0, 0.05, 0);
    for (let r = 0.5; r < 1.02; r += 0.075) add(plat, new TorusGeometry(r, 0.006, 4, 72), groove, 0, 0.072, 0).rotation.x = PI / 2;
    // the label: a canvas so it can carry the song's name
    const lc = document.createElement('canvas');
    lc.width = lc.height = 512;
    const lt = new CanvasTexture(lc);
    lt.colorSpace = SRGBColorSpace;
    const face = add(plat, new CircleGeometry(0.4, 48), new MeshStandardMaterial({ map: lt, roughness: 0.6 }), 0, 0.074, 0);
    face.rotation.x = -PI / 2;
    add(plat, new CylinderGeometry(0.03, 0.03, 0.16, 12), brass, 0, 0.1, 0);
    const label = (a = 'Toast Roll', b = 'Your songs') => {
      const x = lc.getContext('2d');
      x.fillStyle = '#c9ccff';
      x.beginPath();
      x.arc(256, 256, 256, 0, 7);
      x.fill();
      x.strokeStyle = '#14163c33';
      x.lineWidth = 6;
      x.beginPath();
      x.arc(256, 256, 236, 0, 7);
      x.stroke();
      x.fillStyle = '#14163c';
      x.textAlign = 'center';
      const fit = (t, size, y, w) => {
        let f = size;
        do x.font = `600 ${f}px system-ui, sans-serif`;
        while (x.measureText(t).width > w && (f -= 2) > 18);
        x.fillText(t, 256, y);
      };
      fit(a.slice(0, 40), 52, 200, 400);
      fit(b.slice(0, 40), 34, 342, 380);
      x.fillStyle = '#14163c';
      x.beginPath();
      x.arc(256, 256, 18, 0, 7);
      x.fill();
      lt.needsUpdate = true;
    };
    label();
    // the tonearm
    const arm = new Group();
    T.add(arm);
    arm.position.set(1.15, 0.5, -0.95);
    add(arm, new CylinderGeometry(0.16, 0.2, 0.14, 24), brass, 0, 0, 0);
    tube(
      arm,
      mat('#d8dbe6', { metalness: 0.9, roughness: 0.25 }),
      [
        [0, 0.12, 0],
        [-0.5, 0.14, 0.12],
        [-1.15, 0.12, 0.42],
        [-1.4, 0.1, 0.6],
      ],
      0.028
    );
    add(arm, box(0.16, 0.06, 0.26, 0.02), mat('#14163c'), -1.42, 0.08, 0.62);
    add(arm, new CylinderGeometry(0.09, 0.09, 0.18, 16), mat('#14163c'), 0.2, 0.12, -0.1).rotation.z = PI / 2;
    // knobs
    for (let i = 0; i < 2; i++) add(T, new CylinderGeometry(0.12, 0.12, 0.08, 20), brass, 1.2 + i * 0.32, 0.48, 0.95);
    T.position.y = 0.22;
    let swing = 1; // resting beside the record; 0.65 puts the needle on the grooves
    return {
      label,
      draw(spin, playing, dt) {
        plat.rotation.y = -spin * 2.2;
        swing += ((playing ? 0.65 : 1) - swing) * (1 - Math.exp(-dt * 0.004));
        arm.rotation.y = swing;
      },
    };
  }

  // music: the same court with a record player instead of the recorder; its guests dance
  function* makeVoice(music = false) {
    const w = court(),
      S = w.scene;
    S.fog.near = 24;
    S.fog.far = 52;
    w.sun.position.set(-8, 11, 9);
    w.sun.intensity = 1.7;
    w.hemi.intensity = 1.05;
    // the recorder
    const R = new Group(),
      T = new Group();
    S.add(R);
    R.add(T);
    let needle = null,
      reels = [],
      deck = null;
    if (music) deck = turntable(T);
    else {
    const shell = mat('#ff9d78', { roughness: 0.42, clearcoat: 0.5 }),
      cream = mat('#fff4e8', { roughness: 0.6 }),
      dark = mat('#22222b', { roughness: 0.35 });
    add(T, box(3, 2.05, 0.62, 0.2), shell);
    add(T, box(2.7, 1.05, 0.06, 0.04), dark, 0, 0.38, 0.3);
    add(T, box(2.7, 0.62, 0.06, 0.04), cream, 0, -0.58, 0.3);
    tube(
      T,
      mat('#c9974f', { metalness: 0.9, roughness: 0.3 }),
      [
        [-1.15, 0.95, 0],
        [-1.1, 1.4, 0],
        [0, 1.5, 0],
        [1.1, 1.4, 0],
        [1.15, 0.95, 0],
      ],
      0.06
    );
    for (let x = 0; x < 9; x++) for (let y = 0; y < 4; y++) ball(T, dark, -1.16 + x * 0.105, -0.42 - y * 0.105, 0.335, 0.032, 0.032, 0.014, 10);
    const face = add(T, box(0.62, 0.4, 0.03, 0.03), mat('#ffe7b8', { emissive: '#ffc06a', emissiveIntensity: 0.55, roughness: 0.4 }), 0.12, -0.58, 0.335);
    for (let i = 0; i < 7; i++) {
      const a = -0.9 + i * 0.3;
      add(T, box(0.012, 0.05, 0.01, 0.004), mat(i > 4 ? '#e0473b' : '#3a2a22'), 0.12 + Math.sin(a) * 0.24, -0.72 + Math.cos(a) * 0.24, 0.354).rotation.z = -a;
    }
    for (let i = 0; i < 4; i++)
      add(
        T,
        box(0.16, 0.26, 0.1, 0.03),
        i === 0 ? mat('#e0473b', { roughness: 0.35, clearcoat: 0.6 }) : mat('#d8cabb', { roughness: 0.5 }),
        0.62 + i * 0.2,
        -0.58,
        0.35
      );
    fuse(T);
    needle = new Group();
    T.add(needle);
    needle.position.set(0.12, -0.74, 0.362);
    add(needle, box(0.014, 0.27, 0.008, 0.003), mat('#b03a2c'), 0, 0.135, 0);
    reels = [-1, 1].map(s => {
      const g = new Group();
      T.add(g);
      g.position.set(s * 0.66, 0.38, 0.36);
      const tape = add(g, new CylinderGeometry(0.36, 0.36, 0.035, 48), mat('#5a3426', { roughness: 0.35 }));
      tape.rotation.x = PI / 2;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * PI * 2,
          q = add(g, box(0.13, 0.4, 0.03, 0.02), cream, Math.sin(a) * 0.2, Math.cos(a) * 0.2, 0.03);
        q.rotation.z = -a;
      }
      add(g, new TorusGeometry(0.42, 0.025, 10, 48), cream, 0, 0, 0.02);
      add(g, new CylinderGeometry(0.11, 0.11, 0.07, 24), cream, 0, 0, 0.03).rotation.x = PI / 2;
      add(g, new CylinderGeometry(0.045, 0.045, 0.08, 6), brass, 0, 0, 0.04).rotation.x = PI / 2;
      return { g, tape };
    });
    tube(
      T,
      mat('#5a3426'),
      [
        [-0.66, -0.04, 0.37],
        [-0.2, -0.1, 0.37],
        [0.2, -0.1, 0.37],
        [0.66, -0.04, 0.37],
      ],
      0.012
    );
    T.rotation.x = -0.5;
    T.position.y = 1.18;
    }
    add(
      R,
      lathe(
        [
          [0, 0.22],
          [1.85, 0.22],
          [1.94, 0.2],
          [1.98, 0.14],
          [2.0, 0],
        ],
        90
      ),
      stone
    );
    yield;
    // sound: rings of little posts that rise as it travels outwards
    const RN = 7,
      PN = 76,
      C = RN * PN,
      bars = new InstancedMesh(
        new CapsuleGeometry(0.052, 0.5, 4, 10),
        new MeshStandardMaterial({ color: '#fff', roughness: 0.5, emissive: '#ff8a52', emissiveIntensity: 0.16 }),
        C
      );
    bars.castShadow = true;
    bars.receiveShadow = true;
    bars.frustumCulled = false;
    S.add(bars);
    const c0 = new Color('#ffb27d'),
      c1 = new Color('#e0708c'),
      c2 = new Color('#6f6bd0'),
      cc = new Color();
    for (let r = 0; r < RN; r++)
      for (let k = 0; k < PN; k++) {
        const q = r / (RN - 1);
        cc.copy(q < 0.5 ? c0 : c1).lerp(q < 0.5 ? c1 : c2, (q * 2) % 1.0001);
        bars.setColorAt(r * PN + k, cc);
      }
    const hist = new Float32Array(240);
    let head = 0,
      acc = 0;
    // the guests (crowd: how many stand there; the homepage and sample show all)
    const G = [];
    let crowd = 99,
      danced = [];
    for (const [i, n] of (solo ? [] : WHO).entries()) {
      yield;
      const p = GUEST[n](),
        g = new Group(),
        h = new Group();
      h.add(p);
      g.add(h);
      S.add(g);
      add(
        g,
        lathe(
          [
            [0, 0.1],
            [0.5, 0.1],
            [0.54, 0.08],
            [0.56, 0],
          ],
          40
        ),
        stone
      );
      h.position.y = 0.1;
      const ri = add(g, new CylinderGeometry(0.5, 0.56, 1.2, 40), stone, 0, -0.6, 0);
      G.push({ g, h, p, i, n, ri, t0: 0, k: 0, talk: 0, hop: -1e9 });
    }
    const orbs = Array.from({ length: 14 }, () => glow(S, 0, 0, 0, 0.5));
    orbs.forEach(o => (o.material.opacity = 0));
    const spot = new PointLight('#ffb878', 0, 6, 1.6);
    S.add(spot);
    const lamp = new PointLight('#ffae66', 9, 7, 1.5);
    lamp.position.set(0, 3, 2.6);
    S.add(lamp);
    let sel = -1,
      born = 0,
      play = 0,
      spin = 0,
      amp = 0;
    const mouth = V(),
      slot = V(0, 1.7, 0.2),
      B = (a, b, u, o) => {
        const k = 1 - u;
        return o.set(
          k * k * a.x + (2 * k * u * (a.x + b.x)) / 2 + u * u * b.x,
          k * k * a.y + 2 * k * u * (Math.max(a.y, b.y) + 2.2) + u * u * b.y,
          k * k * a.z + (2 * k * u * (a.z + b.z)) / 2 + u * u * b.z
        );
      };
    Object.assign(w, {
      WHO,
      // the dashboard: one guest per voice note, up to six (they arrive as notes do)
      crowd(n) {
        if (crowd !== n) (crowd = n), w.layout();
      },
      // music: how many songs have played (their guests dance), and the song on the record's label
      dance(flags) {
        danced = flags;
      },
      label(a, b) {
        deck?.label(a, b);
      },
      layout() {
        R.scale.setScalar((tall ? 0.62 : 0.86) * (music ? 1.3 : 1));
        R.position.set(0, 0, tall ? 1.5 : 2);
        slot.set(0, tall ? 1.3 : 1.75, R.position.z);
        G.forEach((q, i) => {
          const s = (q.s = tall ? 0.46 : 0.6);
          q.ri.visible = tall && i > 2;
          if (tall) q.g.position.set([-1.5, 0, 1.5][i % 3], i < 3 ? 0 : 1.2, i < 3 ? -1.5 : -3.1), (q.g.rotation.y = -q.g.position.x * 0.12);
          else {
            // fewer guests stand closer together, so a narrow screen still shows them all (six: the full arc)
            const m = Math.min(crowd, G.length),
              span = 1.2 * ((Math.max(1, m) - 1) / 5 * 0.8 + 0.2),
              a = m < 2 ? 0 : mix(-span, span, i / (m - 1));
            q.g.position.set(Math.sin(a) * 6.1, 0, 1.5 - Math.cos(a) * 5);
            q.g.rotation.y = -a * 0.62;
          }
        });
      },
      level: null,
      focus(i) {
        sel = i;
        if (solo) {
          const a = VW / VH;
          w.goal = { x: 0, y: 1.05, z: 1.5, d: (i < 0 ? 9.6 : 7.6) * Math.max(1, 1.5 / a), p: i < 0 ? 0.42 : 0.34, w: 0 };
          return;
        }
        // music: the record player stays in frame; a song on brings the camera in over the record, with the dancers behind
        if (music) w.goal = { x: 0, y: 0.6, z: tall ? 0.6 : 0.4, d: (i < 0 ? 11.5 : 9) * (tall ? 1.35 : 1), p: i < 0 ? 0.62 : 0.5, w: i < 0 ? 0 : 0.12 };
        else if (i < 0) w.goal = { x: 0, y: tall ? 0.5 : 0.9, z: tall ? -1 : -0.55, d: tall ? 18.5 : 13.6, p: tall ? 0.72 : 0.52, w: 0 };
        else {
          const q = G[i].g.position;
          w.goal = {
            x: q.x * (tall ? 0.7 : 0.74),
            y: tall ? q.y + 1.35 : 1.45,
            z: mix(q.z, R.position.z, tall ? 0.3 : 0.16),
            d: tall ? 12.5 : 8.8,
            p: tall ? 0.5 : 0.3,
            w: tall ? q.x * -0.06 : q.x * -0.035,
          };
        }
      },
      enter(ms) {
        born = ms;
        G.forEach((q, i) => {
          q.t0 = ms + 200 + i * 170;
        });
        w.now = { x: 0, y: 1.4, z: 1.5, d: 5.5, p: 0.3, w: -0.5 };
        w.yaw = 0;
      },
      play(on, ms) {
        play = on ? ms : 0;
        if (on && sel >= 0 && !solo) G[sel].hop = ms;
      },
      anchor(i) {
        const q = G[i].g.position;
        return v.set(q.x, q.y - 0.1, q.z + 0.62);
      },
      ready: i => G[i].k > 0.9,
      hit() {
        let best = -1,
          bd = 0.95;
        G.forEach((q, i) => {
          const e = ray.ray.distanceToPoint(v.set(q.g.position.x, q.g.position.y + 1, q.g.position.z));
          if (e < bd) {
            bd = e;
            best = i;
          }
        });
        return best;
      },
      draw(dt, ms) {
        const t = still() ? 1.2 : ms / 1000,
          talking = play > 0 && !still();
        const arrive = still()
          ? 0
          : Math.max(
              0,
              ...G.map((q, i) => {
                const e = (ms - q.t0 - 900 - i * 40) / 260;
                return e > 0 && e < 1 ? Math.sin(e * PI) * 0.9 : 0;
              })
            );
        const voice =
            talking && w.level ? w.level() : talking ? clamp(Math.abs(Math.sin(t * 7.1) * Math.sin(t * 3.3 + 1) * Math.sin(t * 1.7)) * 1.5 + 0.12) : 0,
          idle = 0.07 + 0.06 * Math.sin(t * 1.1);
        amp += ((talking ? voice : Math.max(arrive, idle)) - amp) * (1 - Math.exp(-dt * 0.02));
        acc += dt;
        while (acc > 16) {
          acc -= 16;
          head = (head + 1) % 240;
          hist[head] = amp;
        }
        spin += dt * 0.001 * (talking ? 2.6 : arrive > 0 ? 3 : 0.35);
        if (deck) deck.draw(spin, talking, dt);
        else {
          reels.forEach(r => {
            r.g.rotation.z = -spin;
          });
          const done = talking ? clamp((ms - play) / 9000) : 0.35;
          reels[0].tape.scale.set(mix(1, 0.62, done), 1, mix(1, 0.62, done));
          reels[1].tape.scale.set(mix(0.62, 1, done), 1, mix(0.62, 1, done));
          needle.rotation.z = 0.85 - amp * 1.6;
        }
        const r0 = (tall ? 1.75 : 2.3) * (music ? 1.35 : 1),
          dr = tall ? 0.42 : 0.56;
        for (let r = 0; r < RN; r++) {
          const a = hist[(head - r * 9 + 240) % 240],
            rad = r0 + r * dr,
            fade = 1 - r / (RN + 2);
          for (let k = 0; k < PN; k++) {
            const an = (k / PN) * PI * 2 + r * 0.041,
              h = still()
                ? 0.2 + 0.25 * Math.abs(Math.sin(k * 0.9 + r))
                : 0.06 + a * fade * (0.35 + 1.1 * Math.abs(Math.sin(k * 1.7 + r * 2.1) * Math.cos(k * 0.37 - t * 0.8)));
            d.position.set(R.position.x + Math.cos(an) * rad, h * 0.3 * (tall ? 0.8 : 1), R.position.z + Math.sin(an) * rad * 0.92);
            d.rotation.set(0, 0, 0);
            d.scale.set(1, Math.max(0.12, h), 1);
            d.updateMatrix();
            bars.setMatrixAt(r * PN + k, d.matrix);
          }
        }
        bars.instanceMatrix.needsUpdate = true;
        G.forEach((q, i) => {
          q.k = still() ? 1 : clamp((ms - q.t0) / 620);
          q.g.visible = q.k > 0 && i < crowd;
          const on = i === sel && talking;
          q.talk += ((on ? 1 : 0) - q.talk) * (1 - Math.exp(-dt * 0.008));
          const e = Math.max(0.001, pop(q.k)),
            h = ms - q.hop,
            hop = h > 0 && h < 460 && !still() ? Math.sin((h / 460) * PI) * 0.3 : 0;
          q.h.scale.setScalar(q.s * e);
          q.h.position.y = 0.1 + hop;
          const p = q.p;
          // music: a played song's guest dances, the playing one most of all; the rest sway
          const dance = music && !still() && (danced[i] || on) ? (on ? 1 : 0.6) : 0;
          q.dance = (q.dance ?? 0) + (dance - (q.dance ?? 0)) * (1 - Math.exp(-dt * 0.006));
          if (music) {
            const b = t * (on ? 7.2 : 5.4) + i * 1.7, d = q.dance;
            q.h.position.y += Math.abs(Math.sin(b)) * 0.22 * d;
            q.h.rotation.y = Math.sin(b * 0.5) * 0.5 * d + Math.sin(t * 0.7 + i) * 0.12;
            p.arms[0].to(-0.55 - d * 0.1, 0.98 + d * (0.75 + Math.sin(b) * 0.25), 0.2 + d * 0.15);
            p.arms[1].to(0.55 + d * 0.1, 0.98 + d * (0.75 - Math.sin(b) * 0.25), 0.2 + d * 0.15);
            p.body.rotation.y = Math.sin(b * 0.5) * 0.25 * d;
            p.head.rotation.set(Math.sin(b) * 0.1 * d, Math.sin(t * 0.5 + i * 1.3) * 0.14, Math.sin(b) * 0.08 * d);
          } else if (q.n === 'nonna') MOVES.nonna(p, on ? t * 1.4 : t * 0.5, 0);
          else {
            const y = on ? voice * 0.3 : 0;
            p.arms[0].to(-0.5, 0.98 + q.talk * (0.35 + y), 0.2 + q.talk * 0.3);
            p.arms[1].to(0.5, 0.98 + q.talk * (0.3 + voice * 0.2 * (i % 2)), 0.2 + q.talk * 0.3);
            p.body.rotation.y = Math.sin(t * 0.6 + i) * 0.06;
            p.head.rotation.set(on ? voice * 0.12 - 0.03 : 0, Math.sin(t * 0.5 + i * 1.3) * 0.14 * (1 - q.talk), Math.sin(t * 0.9 + i) * 0.05);
          }
          if (!music) p.body.scale.y = 1 + (on ? voice * 0.025 : Math.sin(t * 1.6 + i) * 0.006);
          blink(p, t, i);
          const o = orbs[i],
            f = still() ? 1 : (ms - q.t0 - 380) / 620;
          if (f > 0 && f < 1) {
            mouth.set(q.g.position.x, q.g.position.y + q.s * 2.4, q.g.position.z + 0.3);
            B(mouth, slot, f, o.position);
            o.material.opacity = Math.sin(f * PI) ** 0.5;
            o.scale.setScalar(0.75);
          } else o.material.opacity = 0;
        });
        for (let k = 6; k < 14; k++) {
          const o = orbs[k];
          if (solo || music || !talking || sel < 0) {
            o.material.opacity *= 0.85;
            continue;
          }
          const q = G[sel],
            f = (t * 0.55 + (k - 6) / 8) % 1;
          mouth.set(q.g.position.x, q.g.position.y + q.s * 2.3, q.g.position.z + 0.35);
          B(mouth, slot, f, o.position);
          o.material.opacity = Math.sin(f * PI) * (0.35 + amp * 0.65);
          o.scale.setScalar(0.28 + amp * 0.5);
        }
        if (sel >= 0 && !solo) {
          const q = G[sel].g.position;
          spot.position.set(q.x, 2.1, q.z + 1.8);
        }
        spot.intensity += ((sel >= 0 && !solo ? 9 : 0) - spot.intensity) * 0.08;
        lamp.intensity = 8 + amp * 9;
        fly(w, dt, ms);
        gl.render(S, w.cam);
      },
    });
    return w;
  }

  // dashboard (docs/dashboard-screens.md): Suppliers' crew, one homepage figure per supplier; Must-take's shoot, the couple and their photographers
  const ROLE = { photographer: 'elena', videographer: 'elena', dj: 'luca', band: 'luca', mc: 'luca', caterer: 'joao', florist: 'claire' };
  const ARMS = [
    // the couple's poses: [bride left, bride right, groom left, groom right], bride and groom turn
    [[-0.62, 1.72, 0.62, -0.6, -0.8, 0], [0.3, 1.62, 0.8, 0.9, -0.5, 0], [-0.3, 1.2, 0.74], [0.6, 1.5, 0.62, 0.6, -0.8, 0], 0.5],
    [[-0.55, 2.5, 0.4], [0.3, 1.2, 0.5], [-0.5, 0.98, 0.2], [0.6, 1.5, 0.62, 0.6, -0.8, 0], 0.3],
    [[-0.5, 0.98, 0.2], [0.5, 0.98, 0.2], [-0.5, 0.98, 0.2], [0.5, 0.98, 0.2], 0.05],
    [[-0.8, 3, 0.2], [0.8, 3, 0.2], [-0.8, 3, 0.2], [0.8, 3, 0.2], 0.15], // cheer
  ];
  function videographer() {
    const p = GUEST.sam(),
      g = new Group(),
      dark = mat('#2a2430');
    g.add(p);
    for (let i = 0; i < 3; i++) {
      const l = add(g, new CylinderGeometry(0.025, 0.025, 1.55, 6), dark, Math.cos(i * 2.1) * 0.19, 1.36 * 0.5 + 0.0, 0.85 + Math.sin(i * 2.1) * 0.19);
      l.rotation.set(Math.sin(i * 2.1) * 0.2, 0, -Math.cos(i * 2.1) * 0.2);
    }
    add(g, box(0.4, 0.34, 0.6, 0.05), mat('#24222c'), 0, 1.6, 0.85);
    add(g, new CylinderGeometry(0.11, 0.13, 0.25, 16), mat('#8d90a0', { metalness: 0.7, roughness: 0.3 }), 0, 1.6, 1.25).rotation.x = PI / 2;
    ball(g, mat('#e4473b', { emissive: '#ff2a1a', emissiveIntensity: 1.5 }), 0.14, 1.72, 1.05, 0.03);
    p.arms[0].to(-0.3, 1.55, 0.7);
    p.arms[1].to(0.3, 1.55, 0.7);
    g.arms = p.arms;
    g.head = p.head;
    g.eyes = p.eyes;
    g.body = p.body;
    g.vid = true;
    return g;
  }
  function* makeCrew(shoot) {
    const w = court(),
      S = w.scene;
    S.fog.near = 24;
    S.fog.far = 52;
    w.sun.position.set(-8, 11, 9);
    w.sun.intensity = 1.7;
    w.hemi.intensity = 1.05;
    const lamp = new PointLight('#ffae66', 8, 9, 1.5);
    lamp.position.set(0, 3.5, 3);
    S.add(lamp);
    // figures are made once per look and kept, so a list change only moves them
    const pool = {},
      make = who => (who === 'video' ? videographer() : (CAST[who] || GUEST[who])()),
      fig = (who, n) => {
        const k = who + n;
        if (!pool[k]) {
          const p = make(who),
            g = new Group(),
            h = new Group();
          h.add(p);
          g.add(h);
          S.add(g);
          pool[k] = { g, h, p, who, t0: 0, k: 0 };
        }
        return pool[k];
      };
    for (const who of shoot ? ['elena', 'video'] : ['elena', 'luca', 'joao', 'claire', 'giulia']) {
      yield;
      fig(who, 0).g.visible = false;
    }
    // phones: two rows of three (a narrow window, whatever its shape)
    const rows = () => !shoot && G.length > 3 && VW < 560;
    let G = [],
      sel = -1,
      born = 0,
      pose = 0,
      cheer = false,
      shot = -1e9;
    const ring = new Mesh(new RingGeometry(0.62, 0.86, 48), new MeshBasicMaterial({ color: '#ffd29a', transparent: true, opacity: 0, depthWrite: false }));
    ring.rotation.x = -PI / 2;
    ring.position.y = 0.02;
    S.add(ring);
    const spot = new PointLight('#ffb878', 0, 6, 1.6);
    S.add(spot);
    let pair = null,
      flash = null,
      flashes = [];
    if (shoot) {
      yield;
      pair = pairOf('pair');
      S.add(pair);
      flash = new PointLight('#e6ecff', 0, 9, 1.4);
      flash.position.set(0, 2.2, 2.5);
      S.add(flash);
      flashes = [0, 1].map(() => glow(S, 0, 0, 0, 0.6, '#e6ecff'));
    }
    const setPose = i => {
      const [b0, b1, m0, m1, r] = ARMS[i];
      pair.b.arms[0].to(...b0);
      pair.b.arms[1].to(...b1);
      pair.m.arms[0].to(...m0);
      pair.m.arms[1].to(...m1);
      pair.b.rotation.y = PI / 2 - 0.5 - (0.5 - r) * 2;
      pair.m.rotation.y = -PI / 2 + 0.5 + (0.5 - r) * 2;
    };
    Object.assign(w, {
      // list: [{ who }] in row order (crew: up to six; shoot: up to two photographers)
      crew(list) {
        const key = list.map(x => x.who).join();
        if (key === w.key) return;
        w.key = key;
        const seen = {};
        Object.values(pool).forEach(q => (q.g.visible = false));
        G = list.map(x => {
          const n = (seen[x.who] = (seen[x.who] ?? -1) + 1),
            q = fig(x.who, n);
          if (!q.k) q.t0 = performance.now();
          return q;
        });
        w.layout();
      },
      snap(ms) {
        shot = ms;
        if (!cheer) pose = (pose + 1) % 3;
      },
      cheer(on) {
        if (on === cheer) return;
        cheer = on;
        if (!on) pose = 0;
      },
      layout() {
        const n = G.length;
        G.forEach((q, i) => {
          q.s = tall ? 0.5 : 0.62;
          if (shoot) {
            // around the couple, cameras on them
            const x = (n < 2 ? 1 : i ? 1 : -1) * (tall ? 1.7 : 2.6),
              z = tall ? 3 : 2.4;
            q.g.position.set(x, 0, z);
            q.g.rotation.y = Math.atan2(-x, -z);
          } else if (rows()) {
            // phones: two rows of three
            const r = i < 3 ? 0 : 1,
              m = r ? n - 3 : 3;
            q.g.position.set((i - r * 3 - (m - 1) / 2) * 2.3, 0, r ? -1.9 : 0);
            q.g.rotation.y = 0;
          } else {
            const x = (i - (n - 1) / 2) * (tall ? 1.75 : 3);
            q.g.position.set(x, 0, -Math.abs(x) * 0.22);
            q.g.rotation.y = -x * 0.08;
          }
        });
        if (pair) pair.scale.setScalar(tall ? 0.55 : 0.62);
        w.focus(sel);
      },
      focus(i) {
        sel = i;
        // fit the row (or the shoot) across the window, and a figure with its label top to bottom
        const n = Math.max(G.length, 1),
          wide = shoot ? (tall ? 5 : 7) : (Math.min(n, rows() ? 3 : 6) - 1) * (rows() ? 2.3 : 3) + 2.6,
          h = Math.tan((17 * PI) / 180),
          d = Math.max(wide / (2 * h * (VW / VH)), (shoot ? 4.6 : 4.2) / (2 * h)) + (rows() ? 3 : 0);
        w.goal = { x: 0, y: shoot ? 0.8 : rows() ? 0.5 : 1, z: shoot ? 1.2 : rows() ? -0.95 : 0, d, p: shoot ? 0.38 : rows() ? 0.62 : 0.3, w: 0 };
      },
      enter(ms) {
        born = ms;
        G.forEach((q, i) => (q.t0 = ms + 150 + i * 150));
        w.now = { ...w.goal, d: w.goal.d * 0.7 };
        w.yaw = 0;
      },
      anchor(i) {
        // two rows: the front row's labels go under their feet, so they don't sit on the back row's
        const q = G[i].g.position;
        return rows() && i < 3 ? v.set(q.x, q.y, q.z + 0.75) : v.set(q.x, q.y + G[i].s * 3.6, q.z);
      },
      ready: i => !!G[i] && G[i].k > 0.9,
      hit() {
        let best = -1,
          bd = 0.8;
        G.forEach((q, i) => {
          const e = ray.ray.distanceToPoint(v.set(q.g.position.x, q.g.position.y + q.s * 1.6, q.g.position.z));
          if (e < bd) {
            bd = e;
            best = i;
          }
        });
        return best;
      },
      draw(dt, ms) {
        const calm = still(),
          t = calm ? 1.2 : ms / 1000;
        G.forEach((q, i) => {
          q.k = calm ? 1 : clamp((ms - q.t0) / 620);
          q.g.visible = q.k > 0;
          q.h.scale.setScalar(q.s * Math.max(0.001, pop(q.k)));
          const p = q.p;
          if (p.vid) p.head.rotation.set(0.1, Math.sin(t * 0.5 + i) * 0.08, 0);
          else MOVES[q.who](p, t + i * 1.3, !shoot && i === sel && !calm ? 0.5 + 0.5 * Math.sin(t * 3) : 0);
          blink(p, t, i);
        });
        const q = G[sel];
        ring.material.opacity += ((q ? 0.8 : 0) - ring.material.opacity) * 0.15;
        if (q) ring.position.set(q.g.position.x, 0.02, q.g.position.z), spot.position.set(q.g.position.x, 2.4, q.g.position.z + 1.8);
        spot.intensity += ((q ? 9 : 0) - spot.intensity) * 0.08;
        if (pair) {
          setPose(cheer ? 3 : pose);
          if (!calm) MOVES.pair(pair, t);
          pair.rotation.y = calm ? 0 : Math.sin(t * 0.55) * 0.12;
          pair.position.y = cheer && !calm ? Math.abs(Math.sin(t * 6)) * 0.12 : 0;
          blink(pair.b, t, 1);
          blink(pair.m, t, 2);
          // the flash: every few seconds, and at once when a shot is ticked
          const f = calm ? 1 : Math.min(ms - shot, (t * 1000) % 4200);
          const on = !calm && f < 140 ? 1 - f / 140 : 0;
          flash.intensity = on * 30;
          flashes.forEach((o, i) => {
            const r = G[i];
            o.material.opacity = r ? on : 0;
            if (r) o.position.set(r.g.position.x * 0.85, (r.p.vid ? 1.6 : 2.4) * r.s, r.g.position.z * 0.85);
          });
        }
        fly(w, dt, ms);
        gl.render(S, w.cam);
      },
    });
    return w;
  }

  const made = {};
  return {
    get name() {
      return world && Object.keys(made).find(k => made[k] === world);
    },
    *prep(n) {
      const w = n === 'day' ? yield* makeDay() : n === 'crew' || n === 'shoot' ? yield* makeCrew(n === 'shoot') : yield* makeVoice(n === 'music');
      yield gl.compileAsync(w.scene, w.cam);
      made[n] = w;
    },
    open(n) {
      world = made[n];
    },
    size(vw, vh, dpr) {
      VW = vw;
      VH = vh;
      tall = vw / vh < 0.8;
      gl.setPixelRatio(dpr);
      gl.setSize(vw, vh, false);
      world.cam.aspect = vw / vh;
      world.cam.updateProjectionMatrix();
      world.layout();
    },
    order(ids, m) {
      world.order(ids, m);
    },
    level(f) {
      made.voice.level = f;
    },
    crowd(n) {
      world?.crowd?.(n);
    },
    dance(flags) {
      world?.dance?.(flags);
    },
    crew(list) {
      world?.crew?.(list);
    },
    snap(ms) {
      world?.snap?.(ms);
    },
    cheer(on) {
      world?.cheer?.(on);
    },
    label(a, b) {
      world?.label?.(a, b);
    },
    focus(i) {
      world.focus(i);
    },
    enter(ms) {
      world.enter(ms);
    },
    late(f, m) {
      world.late(f, m);
    },
    play(on, ms) {
      world.play?.(on, ms);
    },
    nudge(ms) {
      world.nudge?.(ms);
    },
    turn(a) {
      world.yaw += a;
    },
    at(i) {
      return xy(world.anchor(i));
    },
    ready: i => still() || world.ready(i),
    pick(x, y) {
      ray.setFromCamera(new Vector2((x / VW) * 2 - 1, 1 - (y / VH) * 2), world.cam);
      return world.hit();
    },
    draw(dt, ms) {
      world.draw(dt, ms);
    },
  };
}

/* ---------- the price stage: it fills up as the plan grows ---------- */
export function* offer(canvas, { still }) {
  const gl = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  gl.toneMapping = ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.05;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = PCFSoftShadowMap;
  const S = new Scene(),
    cam = new PerspectiveCamera(22, 1, 1, 80),
    L = lights(S, gl, 1, 2048);
  Object.assign(L.key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -5, near: 1, far: 40 });
  L.key.shadow.camera.updateProjectionMatrix();
  L.key.position.set(7, 7, 11);
  L.rim.color.setStyle('#ff9d6b');
  L.rim.intensity = 2.6;
  L.hemi.intensity = 0.6;
  const stage = add(
    S,
    lathe(
      [
        [0, 0],
        [4.1, 0],
        [4.22, -0.04],
        [4.27, -0.12],
        [4.28, -0.42],
        [0, -0.42],
      ],
      120
    ),
    mat('#f3dccb', { roughness: 0.8 })
  );
  stage.castShadow = false;
  stage.scale.z = 0.62;
  const things = [],
    put = (tier, x, z, s, o, move, y = 0) => {
      const g = new Group();
      g.add(o);
      g.position.set(x, y, z);
      S.add(g);
      things.push({ g, tier, s, move, k: 0, on: false, t0: -1e9, n: things.length });
      return g;
    };
  const who = (tier, n, x, z, ry = 0, s = 0.62) => {
    const p = CAST[n]();
    put(tier, x, z, s, p, t => {
      MOVES[n]?.(p, t, 0);
      blink(p, t, things.length + x);
    }).rotation.y = ry;
    return p;
  };
  // free: the two of you, and a plan
  const b = CAST.bride(),
    m = CAST.groom(),
    bf = bouquet(16, 0.8);
  b.body.add(bf);
  bf.position.set(0.1, 1.25, 0.6);
  b.arms[0].to(-0.15, 1.15, 0.5);
  b.arms[1].to(0.3, 1.15, 0.5);
  m.arms[0].to(-0.45, 1.1, 0.3);
  m.arms[1].to(0.6, 2.2, 0.35);
  put(0, -0.48, 0.35, 0.66, b, t => {
    b.head.rotation.set(0, 0.1 + Math.sin(t * 0.7) * 0.1, -0.07);
    blink(b, t, 1);
  });
  put(0, 0.5, 0.35, 0.66, m, t => {
    m.head.rotation.set(0, -0.1 + Math.sin(t * 0.6 + 1) * 0.1, 0.07);
    m.arms[1].to(0.62 + Math.sin(t * 5) * 0.08 * Math.max(0, Math.sin(t * 0.6)), 2.15, 0.35);
    blink(m, t, 2);
  });
  {
    const g = new Group(),
      c = document.createElement('canvas');
    c.width = 512;
    c.height = 640;
    const x = c.getContext('2d');
    x.fillStyle = '#fffaf1';
    x.fillRect(0, 0, 512, 640);
    x.fillStyle = '#14183a';
    x.font = '600 58px "Funnel Display",system-ui';
    x.fillText('Our day', 44, 92);
    x.font = '500 36px system-ui';
    ['Ceremony', 'Dinner', 'Speeches', 'First dance'].forEach((w, i) => {
      const y = 190 + i * 104;
      x.fillStyle = ['#ffb27d', '#e98b74', '#8c7b9c', '#5f74b8'][i];
      x.beginPath();
      x.arc(66, y - 12, 20, 0, 7);
      x.fill();
      x.fillStyle = '#14183a';
      x.fillText(w, 112, y);
      x.fillStyle = '#14183a22';
      x.fillRect(44, y + 34, 424, 3);
    });
    const tx = new CanvasTexture(c);
    tx.colorSpace = SRGBColorSpace;
    tx.anisotropy = 8;
    add(g, box(1.06, 1.32, 0.07, 0.03), mat('#7b4a29'), 0, 1.02, 0);
    add(g, new PlaneGeometry(0.96, 1.2), new MeshStandardMaterial({ map: tx, roughness: 0.8 }), 0, 1.02, 0.04);
    for (const s of [-1, 1]) add(g, new CylinderGeometry(0.03, 0.03, 1.5, 10), mat('#6e4025'), s * 0.4, 0.5, -0.1).rotation.x = 0.12;
    g.rotation.x = -0.06;
    put(0, -1.5, 0.15, 0.88, g).rotation.y = 0.22;
  }
  yield;
  // $39: photos on a line and the table card
  {
    const g = new Group(),
      ld = new TextureLoader();
    for (const s of [-1, 1]) add(g, new CylinderGeometry(0.035, 0.045, 3.1, 12), mat('#6e4025'), s * 3.1, 1.55, 0);
    tube(
      g,
      mat('#f4ead9'),
      [
        [-3.1, 3, 0],
        [-1.5, 2.72, 0],
        [0, 2.62, 0],
        [1.5, 2.72, 0],
        [3.1, 3, 0],
      ],
      0.014,
      40
    );
    const pics = ['family', 'dance', 'sparklers', 'toast', 'speech'].map((n, i) => {
      const h = new Group(),
        x = (i - 2) * 1.12;
      h.position.set(x, 2.63 + x * x * 0.042, 0.02);
      g.add(h);
      add(h, box(0.8, 0.94, 0.02, 0.006), mat('#fdfaf4'), 0, -0.5, 0);
      const tx = ld.load('/home/p-' + n + '.webp');
      tx.colorSpace = SRGBColorSpace;
      add(h, new PlaneGeometry(0.7, 0.7), new MeshBasicMaterial({ map: tx, toneMapped: false }), 0, -0.43, 0.014);
      for (const s of [-1, 1]) add(h, box(0.04, 0.13, 0.04, 0.01), mat('#d79c58'), s * 0.26, -0.02, 0.01);
      return h;
    });
    put(1, 0, -1.15, 1, g, t =>
      pics.forEach((h, i) => {
        h.rotation.z = Math.sin(t * 1.2 + i * 1.6) * 0.045;
        h.rotation.x = Math.sin(t * 0.9 + i) * 0.06;
      })
    );
  }
  {
    const g = new Group(),
      c = document.createElement('canvas');
    c.width = c.height = 290;
    const x = c.getContext('2d');
    x.fillStyle = '#fffaf1';
    x.fillRect(0, 0, 290, 290);
    const img = new Image(),
      q = document.querySelector('.print svg path'),
      tx = new CanvasTexture(c);
    tx.colorSpace = SRGBColorSpace;
    if (q) {
      x.save();
      x.translate(29, 29);
      x.scale(8, 8);
      x.fillStyle = '#1d1830';
      x.fill(new Path2D(q.getAttribute('d')));
      x.restore();
    }
    add(g, box(0.8, 1.0, 0.05, 0.03), mat('#fffaf1'), 0, 0.52, 0);
    add(g, new PlaneGeometry(0.66, 0.66), new MeshStandardMaterial({ map: tx, roughness: 0.9 }), 0, 0.5, 0.03);
    add(g, box(0.9, 0.06, 0.3, 0.02), mat('#7b4a29'), 0, 0.03, 0);
    put(1, 1.32, 1.35, 0.66, g).rotation.y = -0.25;
  }
  // $79: the people who make the day work
  for (const a of [
    ['elena', -3.4, -0.1, 0.3],
    ['claire', -2.45, 0.2, 0.2, 0.6],
    ['giulia', 1.5, -0.5, -0.2, 0.64],
    ['joao', 2.6, -0.5, -0.3, 0.6],
    ['luca', 3.3, 0.45, -0.42, 0.56],
  ]) {
    yield;
    who(2, ...a);
  }
  yield gl.compileAsync(S, cam);
  let tier = 0,
    W = 1,
    H = 1,
    tall = false,
    yaw = 0;
  return {
    size(w, h, dpr) {
      W = w;
      H = h;
      tall = w / h < 1.05;
      gl.setPixelRatio(dpr);
      gl.setSize(w, h, false);
      cam.aspect = w / h;
      const need = 9 / 2 / Math.tan((11 * PI) / 180) / cam.aspect,
        dd = Math.max(need, 4.4 / 2 / Math.tan((11 * PI) / 180));
      cam.position.set(0, 2.9, dd);
      cam.lookAt(0, 1.32, 0);
      cam.updateProjectionMatrix();
    },
    set(t, ms) {
      tier = t;
      let i = 0;
      for (const o of things) {
        const on = o.tier <= t;
        if (on !== o.on) {
          o.on = on;
          o.t0 = ms + (on ? i++ * 95 : 0);
        }
      }
    },
    draw(ms, mx = 0) {
      const t = still() ? 1.2 : ms / 1000;
      yaw += (mx * 0.07 - yaw) * 0.06;
      S.rotation.y = yaw;
      for (const o of things) {
        const q = still() ? 1 : clamp((ms - o.t0) / (o.on ? 640 : 240)),
          k = o.on ? pop(q) : 1 - q;
        o.g.visible = k > 0.004;
        if (!o.g.visible) continue;
        o.g.scale.setScalar(o.s * Math.max(0.001, k));
        o.g.position.y = o.on && !still() ? Math.sin(q * PI) * 0.5 : 0;
        o.move?.(t + o.n * 1.7);
      }
      gl.render(S, cam);
    },
  };
}

/* ---------- the founders, alive: a toast, the bouquet goes up, a dance, fireworks, and she catches it ---------- */
const LOOP = 17,
  POSE = {
    // where each stands, which way they face, both hands [x,y,z] and the head
    toast: {
      b: [-0.62, 0, 0.1, [-0.15, 1.2, 0.5], [0.3, 1.2, 0.5], [0, 0.08, -0.1]],
      m: [0.62, 0, -0.1, [-0.6, 1.2, 0.2], [0.58, 1.98, 0.5], [0, -0.08, 0.1]],
    },
    dip: { b: [-0.66, 0, 0.05, [-0.2, 0.95, 0.55], [0.34, 0.95, 0.55], [0.18, 0, 0]], m: [0.66, 0, -0.2, [-0.5, 0.98, 0.2], [0.5, 0.98, 0.2], [0, -0.35, 0]] },
    toss: {
      b: [-0.66, 0, 0.05, [-0.72, 2.25, 0.6], [0.72, 2.25, 0.6], [-0.35, 0, 0]],
      m: [0.66, 0, -0.2, [-0.5, 0.98, 0.2], [0.5, 1.1, 0.3], [-0.3, -0.3, 0]],
    },
    hold: {
      b: [-0.6, 0, 1.07, [-0.62, 1.72, 0.62], [0.3, 1.62, 0.8], [-0.14, 0, 0.1]],
      m: [0.6, 0, -1.07, [-0.3, 1.2, 0.74], [0.6, 1.5, 0.62], [0.14, 0, -0.08]],
    },
    twirl: {
      b: [-0.66, 0.1, 1.07, [-0.2, 1.3, 0.5], [0.16, 2.5, 0.2], [0, 0, 0.08]],
      m: [0.66, 0, -1.0, [-0.3, 2.4, 0.55], [0.5, 1.0, 0.25], [-0.05, 0, -0.08]],
    },
    cheer: {
      b: [-0.6, 0, 0.1, [-0.98, 2.32, 0.25], [0.52, 1.5, 0.62], [-0.24, 0.12, -0.1]],
      m: [0.6, 0, -0.1, [-0.52, 1.5, 0.62], [0.98, 2.32, 0.25], [-0.24, -0.12, 0.1]],
    },
    reach: { b: [-0.62, 0, 0.05, [-0.2, 1.62, 0.8], [0.36, 1.62, 0.8], [-0.3, 0, 0]], m: [0.62, 0, -0.3, [-0.5, 1.3, 0.4], [0.55, 1.2, 0.4], [-0.2, -0.3, 0]] },
  },
  STEPS = [
    [0, 'toast'],
    [3.5, 'dip'],
    [4.0, 'toss'],
    [5.0, 'hold'],
    [8.9, 'twirl'],
    [10.5, 'hold'],
    [11.3, 'cheer'],
    [14.5, 'reach'],
    [15.4, 'toast'],
    [LOOP, 'toast'],
  ];
const dressUp = ({ skin, hair, style, outfit }) => {
  const light = outfit === 'light',
    c = light ? '#cfd2de' : '#26325c',
    d = light ? '#aeb2c4' : '#1c2648';
  return person(
    outfit === 'gown'
      ? { skin, hair, style, lash: 1, flowers: 1, mouth: 'smile', wear: { gown: 1, m: WEAR.gown('#fff6ea') }, train: 0.55 }
      : {
          skin,
          hair,
          style,
          mouth: 'smile',
          wear: { m: WEAR.suit(c, d, '#8d93e8') },
          sleeve: c,
          legs: light ? '#aeb2c4' : '#222d54',
          shoes: '#17131a',
          cuff: '#fff',
        }
  );
};
export function* founders(canvas, { still }) {
  const gl = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  gl.toneMapping = ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.04;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = PCFSoftShadowMap;
  const S = new Scene(),
    cam = new PerspectiveCamera(18, 1, 1, 60),
    L = lights(S, gl, 1, 2048);
  Object.assign(L.key.shadow.camera, { left: -4, right: 4, top: 5, bottom: -2, near: 1, far: 40 });
  L.key.shadow.camera.updateProjectionMatrix();
  L.key.color.setStyle('#ffd9b0');
  L.key.intensity = 2;
  L.hemi.intensity = 0.6;
  const hill = (x, y, z, r, c) => ball(S, mat(c, { roughness: 0.95 }), x, y, z, r * 1.3, r * 0.55, r * 0.6, 40);
  hill(-2, -0.2, -3, 2.6, '#2c3566');
  hill(2.2, -0.3, -3.4, 2.8, '#3a437c');
  for (const [x, z, s, c] of [
    [-2.1, -2, 1.2, '#3b5a62'],
    [2.15, -2.2, 1.1, '#3f6068'],
  ])
    for (const [a, h, r] of [
      [0, 0.7, 0.75],
      [0, 1.45, 0.62],
      [0, 2.1, 0.42],
    ])
      ball(S, mat(c, { roughness: 0.9 }), x + a, h * s, z, r * s, r * s * 0.85, r * s * 0.7, 32);
  yield;
  // a round dance floor with lights in its rim, like the planner's little stages
  const disc = new Group();
  S.add(disc);
  add(
    disc,
    lathe(
      [
        [0, -0.02],
        [1.82, -0.02],
        [1.9, -0.05],
        [1.94, -0.14],
        [1.96, -0.45],
        [0, -0.45],
      ],
      96
    ),
    mat('#efdccd', { roughness: 0.8 })
  );
  for (let x = -5; x <= 5; x++)
    for (let z = -5; z <= 5; z++)
      if (x * x + z * z < 27)
        add(disc, box(0.29, 0.03, 0.29, 0.01), mat((x + z) & 1 ? '#f7cdbd' : '#7a5590', { roughness: 0.3, clearcoat: 0.6 }), x * 0.3, -0.012, z * 0.3);
  fuse(disc);
  const rim = Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * PI * 2,
      m = new MeshStandardMaterial({ color: '#f5ead0', emissive: '#ffcf80', emissiveIntensity: 0, roughness: 0.4 });
    ball(S, m, Math.cos(a) * 1.95, -0.2, Math.sin(a) * 1.95, 0.045, 0.045, 0.045, 12);
    return { m, a };
  });
  const bulbs = [];
  for (const [y, z, n] of [
    [4.6, -1.4, 7],
    [4.15, -2.2, 9],
  ]) {
    const at = u => [(u - 0.5) * 6, y - Math.sin(u * PI) * 0.5, z];
    tube(
      S,
      mat('#3a2430'),
      Array.from({ length: 9 }, (_, i) => at(i / 8)),
      0.014,
      48
    );
    for (let i = 0; i < n; i++) {
      const [x, q, k] = at((i + 0.5) / n),
        m = new MeshStandardMaterial({ color: '#f5ead0', emissive: '#ffcf80', emissiveIntensity: 0, roughness: 0.4 });
      ball(S, m, x, q - 0.14, k, 0.075, 0.1, 0.075, 16);
      bulbs.push({ m, g: glow(S, x, q - 0.14, k + 0.1, 0.9), o: bulbs.length });
    }
  }
  yield;
  let b = CAST.bride();
  yield;
  let m = CAST.groom();
  yield;
  const two = new Group(),
    f = bouquet(22, 0.85),
    fl = flute(),
    h = new Group();
  S.add(two, f);
  two.add(b, m);
  m.body.add(h);
  h.add(fl);
  fl.position.y = -0.12;
  // fireworks and petals
  const K = 80,
    shots = Array.from({ length: 6 }, (_, i) => {
      const geo = new BufferGeometry(),
        pos = new Float32Array(K * 3),
        dir = [];
      for (let k = 0; k < K; k++) {
        const u = 1 - ((k + 0.5) / K) * 2,
          q = k * 2.39996,
          s = Math.sqrt(1 - u * u),
          j = 0.8 + ((k * 7) % 5) * 0.07;
        dir.push([Math.cos(q) * s * j, u * j, Math.sin(q) * s * j]);
      }
      geo.setAttribute('position', new BufferAttribute(pos, 3));
      const mt = new PointsMaterial({ size: 0.2, transparent: true, depthWrite: false, blending: AdditiveBlending }),
        p = new Points(geo, mt);
      p.frustumCulled = false;
      p.visible = false;
      S.add(p);
      return { p, geo, pos, dir, mt, t: -9, x: 0, y: 0 };
    });
  {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d'),
      g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, '#fff');
    g.addColorStop(0.25, '#fffc');
    g.addColorStop(1, '#fff0');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    const w = new CanvasTexture(c);
    shots.forEach((s, i) => {
      s.mt.map = w;
      s.mt.color.set(['#ff9a4d', '#ff5f8f', '#6f93ff', '#ffd35c', '#ff7a5c', '#a98bff'][i]);
      s.mt.toneMapped = false;
    });
  }
  let next = 0;
  const fire = (x, y, t) => {
    const s = shots[next++ % 6];
    s.t = t;
    s.x = x;
    s.y = y;
  };
  const PN = 70,
    petals = new InstancedMesh(new CircleGeometry(0.055, 7), new MeshStandardMaterial({ color: '#fff', roughness: 0.8, side: 2 }), PN),
    d = new Object3D();
  for (let i = 0; i < PN; i++) petals.setColorAt(i, new Color(PETAL[i % 5]));
  petals.frustumCulled = false;
  S.add(petals);
  yield gl.compileAsync(S, cam);
  const A = V(),
    q0 = (a, c, u) => a.map((v, i) => (Array.isArray(v) ? q0(v, c[i], u) : mix(v, c[i], u)));
  const pose = T => {
    let i = STEPS.findLastIndex(s => s[0] <= T);
    if (i < 1) return POSE.toast;
    const a = POSE[STEPS[i - 1][1]],
      c = POSE[STEPS[i][1]],
      len = /dip|toss/.test(STEPS[i][1]) ? 0.38 : 0.75,
      u = sm(0, len, T - STEPS[i][0]);
    return { b: q0(a.b, c.b, u), m: q0(a.m, c.m, u) };
  };
  const bump = (T, a, w) => {
    const u = (T - a) / w;
    return u > 0 && u < 1 ? Math.sin(u * PI) : 0;
  };
  let t0 = 0,
    lx = 0,
    ly = 0,
    lastT = -1,
    round = -1,
    asp = 1,
    zoom = 1.0;
  return {
    size(w, h2, dpr) {
      gl.setPixelRatio(dpr);
      gl.setSize(w, h2, false);
      asp = cam.aspect = w / h2;
      cam.updateProjectionMatrix();
    },
    // the couple's own characters (dashboard picker): {skin, hair, style, outfit: 'gown' | 'navy' | 'light'}; nothing = leave that one as they are
    recast(A, B) {
      const swap = (old, o) => {
        const n = dressUp(o);
        n.position.copy(old.position);
        n.rotation.copy(old.rotation);
        n.scale.copy(old.scale);
        n.visible = old.visible;
        two.remove(old);
        old.traverse(x => {
          x.geometry?.dispose();
          x.material?.dispose?.();
        });
        two.add(n);
        return n;
      };
      if (A) b = swap(b, A);
      if (B) m = swap(m, B);
      m.body.add(h);
    },
    enter(ms) {
      t0 = ms;
    },
    // a tap anywhere in the picture sets off a firework there
    tap(u, v, ms) {
      fire((u - 0.5) * 4.6 * asp, 4.75 - v * 4.9, ms / 1000);
    },
    draw(ms, px = 0, py = 0) {
      const calm = still(),
        t = calm ? 1.2 : ms / 1000,
        q = calm ? 9e9 : t0 ? ms - t0 : 0,
        run = calm ? 1.5 : Math.max(0, q / 1000 - 1.1),
        look0 = calm ? 0 : 1,
        T = run % LOOP,
        n = Math.floor(run / LOOP);
      lx += (px * look0 - lx) * 0.07;
      ly += (py * look0 - ly) * 0.07;
      bulbs.forEach((o, i) => {
        const on = calm ? 1 : clamp((q - 100 - o.o * 70) / 160),
          g = on * (0.88 + 0.12 * Math.sin(t * 3 + i * 1.9));
        o.m.emissiveIntensity = g * 0.85;
        o.g.material.opacity = g * 0.75;
      });
      const dancing = calm ? 0 : sm(5, 5.8, T) * (1 - sm(11.1, 11.7, T)),
        party = calm ? 0 : sm(11, 11.6, T) * (1 - sm(15.2, 16.2, T));
      rim.forEach((o, i) => {
        o.m.emissiveIntensity =
          (calm ? 1 : clamp((q - 500 - i * 40) / 200)) * mix(0.8, 0.25 + 1.5 * Math.max(0, Math.cos(o.a * 2 - t * 4)), Math.max(dancing, party));
      });
      // they drop in, one after the other
      const inn = (g, at) => {
        const k = calm ? 1 : clamp((q - at) / 620);
        g.visible = k > 0;
        g.scale.setScalar(Math.max(0.001, pop(k)));
        return Math.sin(k * PI) * 0.7 * (1 - k);
      };
      const ib = inn(b, 350),
        im = inn(m, 560),
        P = pose(T),
        turn = calm ? 0 : sm(5.1, 9.1, T) * PI * 2,
        twirl = calm ? 0 : sm(9.2, 10.6, T) * PI * 2,
        beat = Math.abs(Math.sin(t * 3.3)),
        hop = party * Math.abs(Math.sin((T - 11.3) * 4.2)) * 0.3 * (1 - sm(14.2, 14.5, T));
      two.rotation.y = turn;
      const squash = bump(T, 3.5, 0.5) * 0.07 + bump(T, 15.15, 0.45) * 0.07;
      for (const [g, s, o, drop] of [
        [b, P.b, 0, ib],
        [m, P.m, 1, im],
      ]) {
        const [x, z, ry, l, r, hd] = s,
          w = Math.sin(t * 1.5 + o * 0.5),
          jump = hop * (o ? 0.85 : 1) + dancing * beat * 0.045 + (o ? 0 : bump(T, 4.0, 0.5) * 0.22);
        g.position.set(x, drop + jump, z);
        g.rotation.y = ry + (o ? 0 : twirl);
        g.rotation.z = calm ? 0 : w * (0.018 + dancing * 0.03);
        g.body.scale.y = 1 + Math.sin(t * 2 + o) * 0.006 - (o ? 0 : squash);
        const lift = party * Math.sin(t * 9 + o * 1.4) * 0.1;
        g.arms[0].to(l[0], l[1] + lift, l[2]);
        g.arms[1].to(r[0], r[1] - lift + (o && T < 3.4 ? Math.sin(t * 1.3) * 0.02 + bump(T, 1.3, 0.5) * 0.16 : 0), r[2]);
        const look = 1 - dancing;
        g.head.rotation.set(hd[0] + ly * 0.12 * look, hd[1] + lx * 0.35 * look + Math.sin(t * 0.7 + o) * 0.05, hd[2] + Math.sin(t * 0.8 + o * 2) * 0.03);
        blink(g, t, o + 1);
      }
      // his glass is put away while they dance
      const gk = calm ? 1 : Math.max(1 - sm(3.1, 3.5, T), sm(15.7, 16.3, T)),
        mr = P.m[4];
      h.visible = gk > 0.01;
      h.scale.setScalar(Math.max(0.001, gk));
      h.position.set(mr[0], mr[1] + (T < 3.4 ? Math.sin(t * 1.3) * 0.02 + bump(T, 1.3, 0.5) * 0.16 : 0), mr[2] + 0.06);
      h.rotation.z = bump(T, 1.3, 0.5) * 0.3;
      // the bouquet: in her hands, up out of the picture, and back
      S.updateMatrixWorld();
      const mid = A.set((P.b[3][0] + P.b[4][0]) / 2, (P.b[3][1] + P.b[4][1]) / 2 + 0.1, (P.b[3][2] + P.b[4][2]) / 2 + 0.12);
      b.body.localToWorld(mid);
      const up = calm ? 0 : T > 4.12 && T < 9 ? T - 4.12 : 0,
        down = !calm && T >= 9 && T < 15.15 ? 15.15 - T : 0;
      f.visible = b.visible && !(up > 1.2 || down > 1.1);
      f.scale.setScalar((0.85 * b.scale.x) / 0.85);
      if (up) {
        f.position.set(-0.6 + up * 0.3, 1.75 + up * 5.8 - up * up * 2.1, 0.95);
        f.rotation.set(up * 7, 0, up * 3);
      } else if (down) {
        f.position.set(-0.55 + down * 0.25, 1.74 + down * 3.4, 0.95);
        f.rotation.set(-down * 6, 0, down * 3);
      } else {
        f.position.copy(mid);
        f.rotation.set(-0.1, b.rotation.y, 0);
      }
      // sky
      if (!calm && q > 0) {
        for (const [at, x, y] of [
          [11.5, -1.1, 3.75],
          [12.1, 1.15, 3.95],
          [12.8, -0.1, 4.1],
          [13.5, 1.0, 3.6],
          [14.0, -1.15, 4.0],
          [15.2, 0, 3.9],
        ])
          if (lastT < at && T >= at && n === round) fire(x * Math.max(0.8, asp / 0.8), y, t);
        lastT = T;
        round = n;
      }
      let flash = 0;
      for (const s of shots) {
        const e = (t - s.t) / 1.7;
        s.p.visible = e >= 0 && e < 1;
        if (!s.p.visible) continue;
        const g = 1 - Math.exp(-5 * e);
        for (let k = 0; k < K; k++) {
          const [x, y, z] = s.dir[k];
          s.pos[k * 3] = s.x + x * g * 1.3;
          s.pos[k * 3 + 1] = s.y + y * g * 1.3 - e * e * 0.8;
          s.pos[k * 3 + 2] = -1.1 + z * g * 0.5;
        }
        s.geo.attributes.position.needsUpdate = true;
        s.mt.opacity = (1 - e) ** 0.9;
        s.mt.size = 0.4 * (1 - e * 0.4);
        flash = Math.max(flash, (1 - e) ** 4);
      }
      L.rim.intensity = 1.5 + flash * 4;
      L.key.intensity = 2 + flash * 0.5;
      const fall = calm ? 0 : 0.28 + 0.72 * Math.max(party, bump(T, 4, 2.4));
      for (let i = 0; i < PN; i++) {
        const c = (t * (0.11 + (i % 7) * 0.012) + i * 0.618) % 1,
          a = i * 2.4;
        d.position.set((((i * 0.377) % 1) - 0.5) * 4.4 + Math.sin(t * 0.9 + a) * 0.25, 5 - c * 5.2, -0.9 + ((i * 0.71) % 1) * 2.4);
        d.rotation.set(t * 1.6 + a, t * 1.1 + a * 2, a);
        d.scale.setScalar(i / PN < fall ? Math.min(1, (fall - i / PN) * 8) : 0.0001);
        d.updateMatrix();
        petals.setMatrixAt(i, d.matrix);
      }
      petals.instanceMatrix.needsUpdate = true;
      // the camera lands with them, leans in for the toast and steps back for the dance and the sky
      const near = calm ? 0.25 : 1 - sm(3.2, 5.4, T) + sm(15.4, 16.9, T),
        from = calm ? 0 : 1 - sm(0, 1500, q);
      zoom = mix(5.0, 4.35, near) - from * 1.3;
      const need = Math.max(zoom, mix(4.05, 3.5, near) / asp),
        dist = need / 2 / Math.tan((9 * PI) / 180),
        an = (calm ? 0 : Math.sin(t * 0.25) * 0.1) + lx * 0.12 - from * 0.5,
        cy = mix(2.12, 2.3, near);
      cam.position.set(Math.sin(an) * dist, cy + 0.55 + from * 0.8, Math.cos(an) * dist);
      cam.lookAt(0, cy, 0);
      gl.render(S, cam);
    },
  };
}
