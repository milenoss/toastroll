import {
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  Group,
  Mesh,
  Shape,
  ExtrudeGeometry,
  ShapeGeometry,
  CylinderGeometry,
  BoxGeometry,
  SphereGeometry,
  IcosahedronGeometry,
  TorusGeometry,
  LatheGeometry,
  CircleGeometry,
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
  PMREMGenerator,
  EquirectangularReflectionMapping,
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

export { cast } from './people.js';
export { worlds, offer, founders } from './worlds.js';
// a small painted sky with softboxes, so metal and glass have something real to reflect
function studio(r, stops, boxes) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const x = c.getContext('2d'),
    g = x.createLinearGradient(0, 0, 0, 512);
  stops.forEach(([p, s]) => g.addColorStop(p, s));
  x.fillStyle = g;
  x.fillRect(0, 0, 1024, 512);
  for (const [bx, by, w, h, col, blur] of boxes) {
    x.filter = `blur(${blur}px)`;
    x.fillStyle = col;
    x.fillRect(bx, by, w, h);
  }
  const t = new CanvasTexture(c);
  t.mapping = EquirectangularReflectionMapping;
  t.colorSpace = SRGBColorSpace;
  const p = new PMREMGenerator(r),
    e = p.fromEquirectangular(t).texture;
  p.dispose();
  t.dispose();
  return e;
}
const rr = (w, h, r) => {
  const s = new Shape(),
    x = -w / 2,
    y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return s;
};

/* ---------- the phone. One world unit is one CSS pixel, so the live screen sits exactly on the glass ---------- */
export function* phone(canvas, { w, h, r }) {
  const gl = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  gl.toneMapping = ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.15;
  const scene = new Scene(),
    cam = new PerspectiveCamera(26, 1, 10, 9000);
  const gold = studio(
    gl,
    [
      [0, '#28355f'],
      [0.42, '#f2a56b'],
      [0.52, '#ffd9a0'],
      [0.56, '#4a3325'],
      [1, '#17120f'],
    ],
    [
      [120, 60, 90, 300, '#ffffff', 10],
      [620, 40, 160, 190, '#fff0d8', 18],
      [880, 180, 60, 120, '#ffb070', 8],
    ]
  );
  yield;
  const night = studio(
    gl,
    [
      [0, '#0a1030'],
      [0.45, '#2a2f63'],
      [0.53, '#7a4b3c'],
      [0.58, '#2a1a14'],
      [1, '#0b0908'],
    ],
    [
      [130, 70, 70, 280, '#cfd8ff', 9],
      [560, 150, 320, 26, '#ffc887', 6],
      [700, 60, 90, 120, '#8fa2ff', 16],
    ]
  );
  scene.environment = gold;
  yield;
  const key = new DirectionalLight('#ffd7a6', 1.5);
  key.position.set(500, 700, 900);
  scene.add(key);
  const body = new Group();
  scene.add(body);
  const T = 26,
    B = 9; // thickness, bezel
  const W = w + B * 2,
    H = h + B * 2,
    R = r + B;
  const bev = 4,
    frame = new ExtrudeGeometry(rr(W - bev * 2 + 4, H - bev * 2 + 4, R - bev + 2), {
      depth: T - bev * 2,
      bevelEnabled: true,
      bevelThickness: bev,
      bevelSize: bev - 2,
      bevelSegments: 6,
      curveSegments: 26,
    });
  frame.translate(0, 0, -T / 2 + bev);
  const metal = new MeshPhysicalMaterial({ color: '#b9aea2', metalness: 1, roughness: 0.24, clearcoat: 0.35, clearcoatRoughness: 0.2 });
  body.add(new Mesh(frame, metal));
  const glass = new MeshPhysicalMaterial({ color: '#050508', metalness: 0.1, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 });
  const front = new Mesh(new ShapeGeometry(rr(W - 2.5, H - 2.5, R - 1), 26), glass);
  front.position.z = T / 2 + 0.25;
  body.add(front);
  const backM = new MeshPhysicalMaterial({ color: '#e8d9c9', metalness: 0.15, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
    back = new Mesh(new ShapeGeometry(rr(W - 3, H - 3, R - 1), 26), backM);
  back.rotation.y = Math.PI;
  back.position.z = -T / 2 - 0.25;
  body.add(back);
  const bump = new Mesh(
    new ExtrudeGeometry(rr(112, 112, 30), { depth: 5, bevelEnabled: true, bevelThickness: 2, bevelSize: 2, bevelSegments: 4, curveSegments: 18 }),
    backM
  );
  bump.rotation.y = Math.PI;
  bump.position.set(W / 2 - 74, H / 2 - 76, -T / 2);
  body.add(bump);
  const lensM = new MeshPhysicalMaterial({ color: '#0b0d18', metalness: 0.3, roughness: 0.05, clearcoat: 1 });
  for (const [x, y] of [
    [-24, 24],
    [-24, -24],
    [24, 0],
  ]) {
    const a = new Mesh(new CylinderGeometry(21, 21, 7, 40), metal),
      b = new Mesh(new CylinderGeometry(17, 17, 8.4, 40), lensM);
    for (const m of [a, b]) {
      m.rotation.x = Math.PI / 2;
      m.position.set(bump.position.x + x, bump.position.y + y, -T / 2 - 9);
      body.add(m);
    }
  }
  for (const [x, y, l] of [
    [W / 2 + 0.4, 90, 84],
    [-W / 2 - 0.4, 120, 48],
    [-W / 2 - 0.4, 58, 48],
    [-W / 2 - 0.4, 176, 24],
  ]) {
    const b = new Mesh(new BoxGeometry(4, l, 9), metal);
    b.position.set(x, y, 0);
    body.add(b);
  }
  yield gl.compileAsync(scene, cam);
  let VW = 1,
    VH = 1,
    D = 1;
  return {
    z: T / 2 + 0.6,
    get dist() {
      return D;
    },
    size(vw, vh, dpr) {
      VW = vw;
      VH = vh;
      gl.setPixelRatio(dpr);
      gl.setSize(vw, vh, false);
      D = vh / 2 / Math.tan((cam.fov * Math.PI) / 360);
      cam.aspect = vw / vh;
      cam.position.z = D;
      cam.far = D * 4;
      cam.updateProjectionMatrix();
    },
    draw(p, n) {
      body.visible = p.o > 0.01;
      body.position.set(p.x - VW / 2, VH / 2 - p.y, p.z || 0);
      body.rotation.set(p.rx, p.ry, p.rz);
      body.scale.setScalar(p.s);
      scene.environment = n > 0.5 ? night : gold;
      scene.environmentIntensity = n > 0.5 ? 1.5 : 1.15;
      key.intensity = 1.5 - n * 0.9;
      gl.render(scene, cam);
    },
    clear() {
      body.visible = false;
      gl.render(scene, cam);
    },
  };
}

/* ---------- the seat planner: twelve round tables, ninety-six chairs ---------- */
// tables: seats per table, the couple's own room (dashboard); none gives the 12 tables of 8 of the homepage and sample.
// rebuild(tables) swaps the room on the same renderer, disposing the old one.
export function* seating(canvas, { still, fit = false, tables = null }) {
  const gl = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  gl.toneMapping = ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.12;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = PCFSoftShadowMap;
  const scene = new Scene();
  scene.background = new Color('#12132c');
  scene.fog = new Fog('#12132c', 30, 66);
  scene.environment = studio(
    gl,
    [
      [0, '#141b4a'],
      [0.45, '#6a4a78'],
      [0.53, '#ffb27a'],
      [0.57, '#3a2a22'],
      [1, '#15110f'],
    ],
    [
      [180, 90, 220, 60, '#ffd9a8', 14],
      [640, 110, 260, 40, '#ffc88e', 12],
    ]
  );
  scene.environmentIntensity = 0.55;
  const cam = new PerspectiveCamera(34, 1, 0.1, 80),
    ray = new Raycaster();
  scene.add(new HemisphereLight('#8f9af0', '#2b2a3a', 1.25));
  const sun = new DirectionalLight('#ffd9b4', 2.1);
  sun.position.set(-9, 12, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 2, far: 34 });
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  // gravel court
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
  const floor = new Mesh(new CircleGeometry(40, 64), new MeshStandardMaterial({ map: ft, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const lamp = new PointLight('#ffae66', 5, 4.2, 1.8);
  lamp.position.set(0, 1.75, 0);
  scene.add(lamp);
  const d = new Object3D(),
    v3 = new Vector3(),
    seatA = (k, n = 8) => (k / n) * Math.PI * 2 + Math.PI / n,
    CR = 1.28;
  let spots = [],
    seats = [],
    K = 1,
    room = null,
    cloths = null,
    ring = null,
    flames = [];
  function* build(ts) {
    if (room) {
      scene.remove(room);
      const gone = new Set();
      room.traverse(o => {
        o.geometry && gone.add(o.geometry);
        for (const m of [o.material].flat()) if (m) gone.add(m), m.map && gone.add(m.map);
        o.dispose?.();
      });
      gone.forEach(x => x.dispose());
    }
    room = new Group();
    scene.add(room);
    seats = ts;
    const n = ts.length,
      cols = Math.max(1, Math.ceil(Math.sqrt((n * 4) / 3))),
      rows = Math.ceil(n / cols);
    spots = ts.map((_, i) => {
      const r = (i / cols) | 0,
        c = i % cols;
      return [(c - (cols - 1) / 2) * 4.1 + (r % 2 ? 0.55 : -0.3), (r - (rows - 1) / 2) * 4.15];
    });
    // camera, shadow and fog distances grow with the room; 12 tables of 8 is 1
    K = Math.max(0.4, cols / 4, rows / 3);
    const k1 = Math.max(1, K);
    scene.fog.near = 30 * k1;
    scene.fog.far = 66 * k1;
    cam.far = 80 * k1;
    cam.updateProjectionMatrix();
    Object.assign(sun.shadow.camera, { left: -11 * k1, right: 11 * k1, top: 11 * k1, bottom: -11 * k1, far: 34 * k1 });
    sun.shadow.camera.updateProjectionMatrix();
    yield;
    yield* furnish();
  }
  function* furnish() {
  // linen: a lathe with folds that deepen towards the hem
  const prof = [
      [0, 0.76],
      [0.5, 0.76],
      [0.86, 0.76],
      [0.9, 0.75],
      [0.925, 0.715],
      [0.94, 0.6],
      [0.96, 0.4],
      [0.985, 0.2],
      [1.01, 0.03],
    ].map(([x, y]) => new Vector2(x, y)),
    cloth = new LatheGeometry(prof, 120),
    pa = cloth.attributes.position;
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i),
      y = pa.getY(i),
      z = pa.getZ(i),
      a = Math.atan2(z, x),
      k = Math.max(0, 0.72 - y) / 0.72,
      f = 1 + k * (0.055 * Math.sin(a * 14) + 0.03 * Math.sin(a * 23 + 1));
    pa.setX(i, x * f);
    pa.setZ(i, z * f);
  }
  cloth.computeVertexNormals();
  const linen = new MeshStandardMaterial({ color: '#efe4d6', roughness: 0.92, side: 2 }),
    wood = new MeshStandardMaterial({ color: '#7b4a29', roughness: 0.55 }),
    cane = new MeshStandardMaterial({ color: '#c69a68', roughness: 0.8 }),
    china = new MeshPhysicalMaterial({ color: '#fffaf2', roughness: 0.22, clearcoat: 0.6 }),
    brass = new MeshStandardMaterial({ color: '#c9974f', metalness: 1, roughness: 0.28 }),
    wax = new MeshStandardMaterial({ color: '#f0c7ae', roughness: 0.6, emissive: '#ff9d5c', emissiveIntensity: 0.12 });
  const many = (geo, mat, list, cast = true) => {
    const m = new InstancedMesh(geo, mat, list.length);
    list.forEach((f, i) => {
      d.position.set(0, 0, 0);
      d.rotation.set(0, 0, 0);
      d.scale.set(1, 1, 1);
      f(d);
      d.updateMatrix();
      m.setMatrixAt(i, d.matrix);
    });
    m.castShadow = cast;
    m.receiveShadow = true;
    room.add(m);
    return m;
  };
  const each = f => spots.flatMap(([x, z], t) => Array.from({ length: seats[t] }, (_, k) => f(x, z, seatA(k, seats[t]), t, k)));
  const at =
    (x, z, a, rad, y, side = 0) =>
    o => {
      o.position.set(x + Math.cos(a) * rad - Math.sin(a) * side, y, z + Math.sin(a) * rad + Math.cos(a) * side);
      o.rotation.y = -a - Math.PI / 2;
    };
  cloths = many(
    cloth,
    linen,
    spots.map(
      ([x, z]) =>
        o =>
          o.position.set(x, 0, z)
    )
  );
  many(
    new LatheGeometry(
      [
        [0, 0],
        [0.1, 0],
        [0.135, 0.012],
        [0.142, 0.016],
        [0.1, 0.006],
        [0, 0.006],
      ].map(p => new Vector2(...p)),
      36
    ),
    china,
    each((x, z, a) => at(x, z, a, 0.66, 0.765)),
    false
  );
  many(
    new BoxGeometry(0.085, 0.012, 0.15),
    new MeshStandardMaterial({ color: '#e9b9a4', roughness: 0.95 }),
    each((x, z, a) => at(x, z, a, 0.66, 0.782)),
    false
  );
  const gp = [
    [0, 0],
    [0.032, 0],
    [0.034, 0.003],
    [0.005, 0.008],
    [0.004, 0.08],
    [0.012, 0.09],
    [0.036, 0.12],
    [0.038, 0.15],
    [0.031, 0.19],
  ].map(p => new Vector2(...p));
  many(
    new LatheGeometry(gp, 20),
    new MeshPhysicalMaterial({ color: '#fff', roughness: 0.03, transparent: true, opacity: 0.34, clearcoat: 1, side: 2, depthWrite: false }),
    each((x, z, a) => at(x, z, a, 0.47, 0.762, 0.1)),
    false
  );
  yield;
  // bentwood chairs
  many(
    new CylinderGeometry(0.205, 0.2, 0.035, 28),
    cane,
    each((x, z, a) => at(x, z, a, CR, 0.46))
  );
  many(
    new TorusGeometry(0.205, 0.017, 8, 32),
    wood,
    each((x, z, a) => o => {
      at(x, z, a, CR, 0.462)(o);
      o.rotation.set(Math.PI / 2, 0, 0);
    })
  );
  many(
    new TorusGeometry(0.19, 0.017, 8, 28, Math.PI),
    wood,
    each((x, z, a) => at(x, z, a, CR + 0.19, 0.74))
  );
  many(
    new CylinderGeometry(0.016, 0.013, 0.3, 8),
    wood,
    each((x, z, a) => at(x, z, a, CR + 0.19, 0.6, 0.19)).concat(each((x, z, a) => at(x, z, a, CR + 0.19, 0.6, -0.19)))
  );
  const cb = new CircleGeometry(0.165, 28, 0, Math.PI);
  many(
    cb,
    new MeshStandardMaterial({ color: '#b98b5a', roughness: 0.85, side: 2 }),
    each((x, z, a) => at(x, z, a, CR + 0.19, 0.7))
  );
  many(
    new CylinderGeometry(0.017, 0.012, 0.46, 8),
    wood,
    [
      [-0.13, 0.14],
      [-0.13, -0.14],
      [0.17, 0.15],
      [0.17, -0.15],
    ].flatMap(([dr, s]) => each((x, z, a) => at(x, z, a, CR + dr, 0.23, s)))
  );
  yield;
  // roses and leaves: a ball cut by a spiral, so each reads as folded petals
  const roseG = new SphereGeometry(0.068, 40, 30),
    rp = roseG.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    v3.fromBufferAttribute(rp, i);
    const r = v3.length(),
      th = Math.acos(v3.y / r),
      ph = Math.atan2(v3.z, v3.x),
      w = (((ph / 6.2832 + th * 1.5) % 1) + 1) % 1,
      k = (0.74 + 0.3 * w ** 0.7) * (1 - 0.22 * Math.exp(-th * th * 7));
    v3.multiplyScalar(k);
    rp.setXYZ(i, v3.x, v3.y, v3.z);
  }
  roseG.computeVertexNormals();
  const petal = ['#f6d8cc', '#f0b7a4', '#fbeee0', '#f2a987', '#e79c95'].map(c => new Color(c)),
    roses = many(
      roseG,
      new MeshStandardMaterial({ color: '#fff', roughness: 0.85 }),
      spots.flatMap(([x, z]) =>
        Array.from({ length: 26 }, (_, i) => {
          const a = i * 2.4,
            q = Math.sqrt(i / 26);
          return o => {
            o.position.set(x + Math.cos(a) * q * 0.25, 0.86 + (1 - q * q) * 0.13, z + Math.sin(a) * q * 0.25);
            const s = 0.8 + ((i * 7) % 5) * 0.12;
            o.rotation.set(Math.sin(a) * q * 0.8, a, -Math.cos(a) * q * 0.8);
            o.scale.set(s, s * 0.82, s);
          };
        })
      )
    );
  for (let i = 0; i < roses.count; i++) roses.setColorAt(i, petal[(i * 3 + (i >> 2)) % 5]);
  yield;
  many(
    new SphereGeometry(0.07, 8, 6),
    new MeshStandardMaterial({ color: '#46583a', roughness: 0.9 }),
    spots.flatMap(([x, z]) =>
      Array.from({ length: 18 }, (_, i) => {
        const a = i * 0.35;
        return o => {
          o.position.set(x + Math.cos(a) * (0.27 + (i % 3) * 0.03), 0.81, z + Math.sin(a) * (0.27 + (i % 3) * 0.03));
          o.rotation.set(0, -a, 0.3);
          o.scale.set(1.25, 0.22, 0.5);
        };
      })
    )
  );
  const cand = spots.flatMap(([x, z]) =>
    [0, 1, 2].map(i => {
      const a = i * 2.094 + 0.5;
      return [x + Math.cos(a) * 0.4, z + Math.sin(a) * 0.4, 0.2 + i * 0.05];
    })
  );
  many(
    new CylinderGeometry(0.045, 0.05, 0.02, 18),
    brass,
    cand.map(
      ([x, z]) =>
        o =>
          o.position.set(x, 0.772, z)
    )
  );
  many(
    new CylinderGeometry(0.014, 0.016, 1, 12),
    wax,
    cand.map(([x, z, h]) => o => {
      o.position.set(x, 0.78 + h / 2, z);
      o.scale.y = h;
    })
  );
  const gc = document.createElement('canvas');
  gc.width = gc.height = 128;
  const gx = gc.getContext('2d'),
    gg = gx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gg.addColorStop(0, '#fff6dd');
  gg.addColorStop(0.1, '#ffd28a');
  gg.addColorStop(0.28, '#ff9d4a55');
  gg.addColorStop(1, '#ff9d4a00');
  gx.fillStyle = gg;
  gx.fillRect(0, 0, 128, 128);
  const gt = new CanvasTexture(gc);
  gt.colorSpace = SRGBColorSpace;
  flames = cand.map(([x, z, h]) => {
    const s = new Sprite(new SpriteMaterial({ map: gt, blending: AdditiveBlending, depthWrite: false, fog: false }));
    s.position.set(x, 0.8 + h + 0.02, z);
    s.scale.setScalar(0.34);
    room.add(s);
    return s;
  });
  // an empty chair glows: one ring per seat in the room
  const total = seats.reduce((a, b) => a + b, 0);
  ring = new InstancedMesh(new TorusGeometry(0.27, 0.022, 10, 40), new MeshBasicMaterial({ color: '#ffb27d', toneMapped: false }), Math.max(1, total));
  ring.count = 0;
  ring.frustumCulled = false;
  room.add(ring);
  }
  yield* build(tables?.length ? tables : Array(12).fill(8));
  yield gl.compileAsync(scene, cam);
  let VW = 1,
    VH = 1,
    yaw = 0,
    goal = { x: 0, z: 0, d: 13, p: 0.95, y: 0.4, w: 0 },
    now = { ...goal, d: 18 },
    wide = true;
  const v = new Vector3();
  const chair = (t, k, y = 0.95, r = CR + 0.06) => {
    const [x, z] = spots[t],
      a = seatA(k, seats[t]);
    return v.set(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
  };
  const ease = (a, b, dt) => (still() ? b : a + (b - a) * (1 - Math.exp(-dt * 0.0052)));
  return {
    size(vw, vh, dpr) {
      VW = vw;
      VH = vh;
      gl.setPixelRatio(dpr);
      gl.setSize(vw, vh, false);
      cam.aspect = vw / vh;
      cam.updateProjectionMatrix();
      wide = vw > 900;
    },
    focus(t) {
      const [x, z] = t < 0 ? [0, 0] : spots[t],
        tall = VW / VH < 0.8;
      goal =
        t < 0
          ? { x: tall ? 0.1 : 0, z: tall ? 0 : -0.35, d: (tall ? 39 : 19.5) * K, p: tall ? 1.1 : 0.98, y: 0, w: tall ? Math.PI / 2 : 0 }
          : { x, z, d: tall ? 9.4 : 6.3, p: 0.98, y: tall ? 0.35 : 0.6, w: tall ? Math.PI / 2 : 0 };
      if (fit) {
        const a = VW / VH;
        goal.w = 0;
        goal.x = t < 0 ? -0.05 : x;
        goal.z = t < 0 ? 0.1 : z;
        goal.p = 1.02;
        goal.d = t < 0 ? Math.max(18.6 / (0.611 * a), 18.5) * K : Math.max(6.2, 4.9 / (0.611 * a));
        goal.y = t < 0 ? 0 : 0.4;
      }
    },
    turn(a) {
      yaw += a;
    },
    get tables() {
      return seats;
    },
    rebuild(ts) {
      for (const _ of build(ts));
    },
    empty(list) {
      const max = ring.instanceMatrix.count;
      ring.count = Math.min(max, list.length);
      list.slice(0, max).forEach(([t, k], i) => {
        const c = chair(t, k, 0.5, CR);
        d.position.copy(c);
        d.rotation.set(Math.PI / 2, 0, 0);
        d.scale.set(1, 1, 1);
        d.updateMatrix();
        ring.setMatrixAt(i, d.matrix);
      });
      ring.instanceMatrix.needsUpdate = true;
    },
    pick(x, y) {
      ray.setFromCamera(new Vector2((x / VW) * 2 - 1, 1 - (y / VH) * 2), cam);
      const h = ray.intersectObject(cloths)[0];
      return h ? h.instanceId : -1;
    },
    seat(t, k) {
      const c = chair(t, k).clone().project(cam);
      return [((c.x + 1) / 2) * VW, ((1 - c.y) / 2) * VH, c.z];
    },
    table(t) {
      const [x, z] = spots[t];
      const c = v.set(x, 1.35, z).clone().project(cam);
      return [((c.x + 1) / 2) * VW, ((1 - c.y) / 2) * VH];
    },
    draw(dt, ms) {
      for (const k in goal) now[k] = ease(now[k], goal[k], dt);
      const a = yaw + now.w + (still() ? 0 : Math.sin(ms * 0.00018) * 0.05);
      const off = wide ? 0 : 0;
      cam.position.set(now.x + Math.sin(a) * Math.cos(now.p) * now.d, now.y + Math.sin(now.p) * now.d, now.z + Math.cos(a) * Math.cos(now.p) * now.d);
      cam.lookAt(now.x + off, now.y, now.z);
      cam.updateMatrixWorld();
      lamp.position.set(now.x, 1.75, now.z);
      if (!still()) {
        flames.forEach((s, i) => s.scale.setScalar(0.31 + 0.05 * Math.sin(ms * 0.009 + i * 2.3) * Math.sin(ms * 0.0047 + i)));
        ring.material.color.setStyle('#ffb27d').multiplyScalar(0.85 + 0.35 * Math.sin(ms * 0.004));
      }
      gl.render(scene, cam);
    },
  };
}
