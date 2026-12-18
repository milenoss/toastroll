import {
  Matrix3,
  BufferGeometry,
  Float32BufferAttribute,
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  Group,
  Mesh,
  Shape,
  ShapeGeometry,
  CylinderGeometry,
  CapsuleGeometry,
  BoxGeometry,
  SphereGeometry,
  TorusGeometry,
  LatheGeometry,
  CircleGeometry,
  TubeGeometry,
  CatmullRomCurve3,
  MeshStandardMaterial,
  MeshPhysicalMaterial,
  MeshBasicMaterial,
  Color,
  Vector2,
  Vector3,
  Quaternion,
  CanvasTexture,
  PMREMGenerator,
  EquirectangularReflectionMapping,
  SRGBColorSpace,
  ACESFilmicToneMapping,
  PCFSoftShadowMap,
  DirectionalLight,
  HemisphereLight,
  Sprite,
  SpriteMaterial,
  AdditiveBlending,
} from '../vendor/three.module.min.js';
import { RoundedBoxGeometry } from '../vendor/rounded.js';
const V = (x, y, z) => new Vector3(x, y, z),
  mats = {};
const mat = (c, o = {}) => {
  const k = c + JSON.stringify(o);
  return (
    mats[k] ||
    (mats[k] = new MeshPhysicalMaterial({
      color: c,
      roughness: 0.56,
      sheen: 0.35,
      sheenRoughness: 0.5,
      sheenColor: new Color(c).lerp(new Color('#fff'), 0.5),
      ...o,
    }))
  );
};
const skinM = c => mat(c, { roughness: 0.5, emissive: new Color(c).multiplyScalar(0.5).getStyle(), emissiveIntensity: 0.14 });
const add = (p, g, m, x = 0, y = 0, z = 0) => {
  const o = new Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = o.receiveShadow = true;
  p.add(o);
  return o;
};
const ball = (p, m, x, y, z, sx, sy = sx, sz = sx, seg = 28) => {
  const o = add(p, new SphereGeometry(1, seg, (seg * 0.75) | 0), m, x, y, z);
  o.scale.set(sx, sy, sz);
  return o;
};
const tube = (p, m, pts, r, seg = 24) => add(p, new TubeGeometry(new CatmullRomCurve3(pts.map(q => V(...q))), seg, r, 10), m);
const sm = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function fuse(root, deep) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(),
    by = new Map(),
    take = [];
  const visit = o => {
    for (const c of o.children) {
      if (c.isMesh && !c.material.map && !c.children.length) take.push(c);
      else if (deep && !c.isSprite) visit(c);
    }
  };
  visit(root);
  for (const m of take) {
    const k = m.material.uuid + m.castShadow;
    (by.get(k) || by.set(k, []).get(k)).push(m);
  }
  for (const l of by.values()) {
    if (l.length < 2) continue;
    const P = [],
      N = [],
      I = [];
    let base = 0;
    const v = V(),
      nm = new Matrix3();
    for (const m of l) {
      const mx = inv.clone().multiply(m.matrixWorld),
        p = m.geometry.attributes.position,
        n = m.geometry.attributes.normal,
        ix = m.geometry.index;
      nm.getNormalMatrix(mx);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(mx);
        P.push(v.x, v.y, v.z);
        v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
        N.push(v.x, v.y, v.z);
      }
      for (let i = 0, e = ix ? ix.count : p.count; i < e; i++) I.push(base + (ix ? ix.getX(i) : i));
      base += p.count;
      m.removeFromParent();
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new Float32BufferAttribute(N, 3));
    g.setIndex(I);
    const o = new Mesh(g, l[0].material);
    o.castShadow = l[0].castShadow;
    o.receiveShadow = l[0].receiveShadow;
    root.add(o);
  }
  return root;
}
const R = 0.56;
// wrap a flat shape onto the face
function decal(head, shape, m, az, el, lift = 0.006) {
  const g = new ShapeGeometry(shape, 20),
    p = g.attributes.position,
    v = V();
  for (let i = 0; i < p.count; i++) {
    const a = az + p.getX(i) / R,
      e = el + p.getY(i) / R;
    v.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(R + lift);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const o = new Mesh(g, m);
  head.add(o);
  return o;
}
const on = (az, el, r = R) => [Math.sin(az) * Math.cos(el) * r, Math.sin(el) * r, Math.cos(az) * Math.cos(el) * r];
const oval = (a, b) => {
  const s = new Shape();
  s.absellipse(0, 0, a, b, 0, 7);
  return s;
};
// sculpted hair: a shell that swells where there is hair and sinks into the head where there is none
function shell(head, m, f) {
  const g = new SphereGeometry(1, 200, 150),
    p = g.attributes.position,
    v = V();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const t = f(v.x, v.y, v.z, Math.atan2(v.x, v.z));
    v.multiplyScalar(R * t);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const o = new Mesh(g, m);
  o.castShadow = o.receiveShadow = true;
  head.add(o);
  return o;
}
// hairline: y above which hair shows, by angle round the head (0 is the face)
const cap = (head, m, { front = 0.48, side = -0.05, back = -0.55, th = 1.1, part = 0, wave = 0.012, n = 15, top = 0 }) =>
  shell(head, m, (x, y, z, a) => {
    const q = Math.abs(a),
      line = q < 1.15 ? front + (side - front) * sm(0.55, 1.15, q) + part * Math.sin(a * 1.6) : side + (back - side) * sm(1.3, 2.3, q);
    const h = sm(line - 0.07, line + 0.09, y);
    return 0.9 + h * (th - 0.9 + top * Math.max(0, y) + wave * Math.sin(a * n + y * 5));
  });
const HAIR = {
  crop(h, m) {
    cap(h, m, { front: 0.56, side: 0.0, back: -0.45, th: 1.09, top: 0.05 });
    const f = [
      [-0.3, 0.5, 0.36, 0.2, 0.12, 0.16],
      [-0.1, 0.56, 0.36, 0.22, 0.13, 0.17],
      [0.12, 0.56, 0.33, 0.22, 0.13, 0.17],
      [0.3, 0.5, 0.28, 0.17, 0.12, 0.15],
    ];
    f.forEach(([x, y, z, a, b, c], i) => {
      const o = ball(h, m, x, y, z, a, b, c);
      o.rotation.z = -0.35 + i * 0.06;
    });
  },
  quiff(h, m) {
    cap(h, m, { front: 0.52, side: 0.02, back: -0.45, th: 1.08, top: 0.07 });
    [
      [-0.22, 0.55, 0.34, 0.17],
      [0, 0.62, 0.36, 0.21],
      [0.2, 0.58, 0.31, 0.17],
    ].forEach(([x, y, z, r]) => {
      const o = ball(h, m, x, y, z, r * 1.15, r * 0.8, r);
      o.rotation.z = 0.4;
    });
  },
  bun(h, m) {
    cap(h, m, { front: 0.5, side: -0.02, back: -0.6, th: 1.07, part: 0.16, n: 22, wave: 0.009 });
    ball(h, m, 0, 0.42, -0.56, 0.24, 0.22, 0.22);
    const t = add(h, new TorusGeometry(0.14, 0.045, 10, 24), m, 0, 0.4, -0.42);
    t.rotation.x = 0.6;
  },
  topknot(h, m) {
    cap(h, m, { front: 0.46, side: 0.0, back: -0.5, th: 1.06, n: 24, wave: 0.009 });
    ball(h, m, 0, 0.74, -0.1, 0.22, 0.2, 0.22);
  },
  bob(h, m) {
    cap(h, m, { front: 0.5, side: -0.5, back: -0.85, th: 1.16, part: 0.2, n: 13, wave: 0.016 });
    for (const s of [-1, 1]) {
      ball(h, m, s * 0.5, -0.28, 0.08, 0.16, 0.28, 0.2);
      ball(h, m, s * 0.42, -0.42, -0.16, 0.2, 0.2, 0.22);
    }
  },
  long(h, m) {
    cap(h, m, { front: 0.5, side: -0.4, back: -0.9, th: 1.12, part: 0.18, n: 17, wave: 0.012 });
    for (const s of [-1, 1]) {
      const o = ball(h, m, s * 0.46, -0.45, -0.02, 0.17, 0.5, 0.2);
      o.rotation.z = s * 0.1;
    }
    ball(h, m, 0, -0.5, -0.36, 0.44, 0.55, 0.2);
  },
  curly(h, m) {
    let s = 3;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    cap(h, m, { front: 0.5, side: -0.1, back: -0.6, th: 1.05 });
    for (let i = 0; i < 150; i++) {
      const u = 1 - (i / 150) * 1.62,
        a = i * 2.39996,
        q = Math.sqrt(1 - u * u),
        x = Math.sin(a) * q,
        z = Math.cos(a) * q;
      if (z > 0.1 && u < 0.42 + Math.abs(x) * -0.25) continue;
      const b = 0.1 + r() * 0.035;
      ball(h, m, x * R * 1.09, u * R * 1.09, z * R * 1.07, b, b, b, 12);
    }
  },
  bald(h, m) {
    cap(h, m, { front: 1.4, side: 0.0, back: -0.45, th: 1.07 });
    shell(h, m, (x, y, z, a) => 0.9 + sm(1.2, 1.5, Math.abs(a)) * sm(-0.5, -0.36, y) * (1 - sm(0.12, 0.26, y)) * 0.19);
  },
};
// clothes are painted once on a canvas and wrapped round the body; u=.5 is the front, v=0 the hem
function cloth(base, draw) {
  const c = document.createElement('canvas');
  c.width = 1536;
  c.height = 768;
  const x = c.getContext('2d');
  x.scale(0.75, 0.75);
  x.fillStyle = base;
  x.fillRect(0, 0, 2048, 1024);
  draw && draw(x, 2048, 1024);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return new MeshPhysicalMaterial({ map: t, roughness: 0.68, sheen: 0.3, sheenRoughness: 0.6 });
}
const poly = (x, c, p) => {
    x.fillStyle = c;
    x.beginPath();
    p.forEach(([a, b], i) => (i ? x.lineTo(1024 + a, b) : x.moveTo(1024 + a, b)));
    x.fill();
  },
  dots = (x, c, ys, r = 9, dx = 0) => {
    x.fillStyle = c;
    for (const y of ys) {
      x.beginPath();
      x.arc(1024 + dx, y, r, 0, 7);
      x.fill();
    }
  };
const WEAR = {
  shirt: (c, k = '#0002') =>
    cloth(c, x => {
      x.strokeStyle = k;
      x.lineWidth = 5;
      x.beginPath();
      x.moveTo(1024, 150);
      x.lineTo(1024, 1024);
      x.stroke();
      dots(x, k, [330, 480, 630, 780, 930]);
    }),
  stripe: (c, s) =>
    cloth(c, (x, w) => {
      x.fillStyle = s;
      for (let y = 260; y < 1024; y += 120) x.fillRect(0, y, w, 46);
    }),
  plain: c => cloth(c),
  suit: (c, l, tie) =>
    cloth(c, x => {
      poly(x, '#fbf6ee', [
        [-150, 60],
        [150, 60],
        [0, 620],
      ]);
      if (tie) {
        poly(x, tie, [
          [-26, 200],
          [26, 200],
          [34, 470],
          [0, 540],
          [-34, 470],
        ]);
        poly(x, tie, [
          [-70, 170],
          [70, 240],
          [70, 170],
          [-70, 240],
        ]);
      }
      poly(x, l, [
        [-150, 60],
        [-235, 60],
        [-250, 330],
        [-190, 360],
        [-10, 650],
        [0, 620],
      ]);
      poly(x, l, [
        [150, 60],
        [235, 60],
        [250, 330],
        [190, 360],
        [10, 650],
        [0, 620],
      ]);
      x.strokeStyle = '#0003';
      x.lineWidth = 5;
      x.beginPath();
      x.moveTo(1024, 630);
      x.lineTo(1024, 1024);
      x.stroke();
      dots(x, '#0005', [720, 850], 13, 28);
    }),
  apron: (c, a) =>
    cloth(c, x => {
      poly(x, a, [
        [-190, 330],
        [190, 330],
        [330, 620],
        [420, 1024],
        [-420, 1024],
        [-330, 620],
      ]);
      x.strokeStyle = a;
      x.lineWidth = 34;
      x.beginPath();
      x.moveTo(1024 - 180, 340);
      x.lineTo(1024 - 300, 60);
      x.moveTo(1024 + 180, 340);
      x.lineTo(1024 + 300, 60);
      x.stroke();
      x.strokeStyle = '#0002';
      x.lineWidth = 6;
      x.strokeRect(1024 - 120, 700, 240, 190);
    }),
  gown: c =>
    cloth(c, x => {
      x.strokeStyle = '#00000010';
      x.lineWidth = 12;
      for (let i = 0; i < 2048; i += 88) {
        x.beginPath();
        x.moveTo(i, 330);
        x.bezierCurveTo(i + 20, 600, i - 20, 800, i + 14, 1024);
        x.stroke();
      }
    }),
};
const BODY = [
    [0.0, 0.78],
    [0.3, 0.79],
    [0.395, 0.86],
    [0.425, 1.02],
    [0.42, 1.25],
    [0.395, 1.5],
    [0.35, 1.68],
    [0.27, 1.82],
    [0.17, 1.91],
    [0, 1.95],
  ].map(p => new Vector2(...p)),
  GOWN = [
    [0, 0.05],
    [0.74, 0.05],
    [0.77, 0.09],
    [0.7, 0.3],
    [0.56, 0.65],
    [0.43, 0.98],
    [0.36, 1.18],
    [0.34, 1.32],
    [0.36, 1.48],
    [0.335, 1.66],
    [0.26, 1.81],
    [0.16, 1.9],
    [0, 1.94],
  ].map(p => new Vector2(...p));
const smooth = (pts, n = 60) => {
  const c = new CatmullRomCurve3(
    pts.map(p => V(p.x, p.y, 0)),
    false,
    'centripetal'
  );
  return c.getPoints(n).map(p => new Vector2(Math.max(0, p.x), p.y));
};
const L1 = 0.43,
  L2 = 0.43;
export function person(o) {
  const g = new Group(),
    body = new Group(),
    head = new Group(),
    sk = skinM(o.skin),
    gown = o.wear?.gown;
  g.add(body);
  // body
  const torso = new Mesh(new LatheGeometry(smooth(gown ? GOWN : BODY), 72, Math.PI, Math.PI * 2), o.wear.m);
  torso.castShadow = torso.receiveShadow = true;
  if (gown) {
    const p = torso.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i),
        a = Math.atan2(p.getZ(i), p.getX(i)),
        k = sm(1, 0.1, y),
        f = 1 + k * 0.06 * Math.sin(a * 9);
      p.setX(i, p.getX(i) * f);
      p.setZ(i, p.getZ(i) * f - k * (o.train || 0) * sm(0.2, -1, Math.sin(a)));
    }
    torso.geometry.computeVertexNormals();
  }
  torso.scale.z = gown ? 0.92 : 0.82;
  body.add(torso);
  if (!gown) {
    const tm = mat(o.legs || '#2a2c3c', { roughness: 0.7 }),
      sh = mat(o.shoes || '#4a2f22', { roughness: 0.35 });
    ball(body, tm, 0, 0.86, 0, 0.37, 0.2, 0.31);
    for (const s of [-1, 1]) {
      add(body, new CapsuleGeometry(0.165, 0.5, 8, 24), tm, s * 0.19, 0.5, 0);
      const f = ball(body, sh, s * 0.2, 0.11, 0.08, 0.175, 0.125, 0.27);
      f.rotation.y = s * 0.15;
      add(body, new CylinderGeometry(0.18, 0.18, 0.03, 24), mat('#1c1512'), s * 0.2, 0.02, 0.08).scale.z = 1.45;
    }
    if (o.skirt) {
      const a = new Mesh(
        new LatheGeometry(
          smooth(
            [
              [0.43, 1.0],
              [0.45, 0.8],
              [0.46, 0.6],
              [0.47, 0.42],
            ].map(p => new Vector2(...p)),
            12
          ),
          40,
          -1.15,
          2.3
        ),
        mat(o.skirt, { roughness: 0.75, side: 2 })
      );
      a.scale.z = 0.86;
      a.castShadow = true;
      body.add(a);
    }
  }
  if (o.collar) {
    for (const s of [-1, 1]) {
      const c = ball(body, mat(o.collar), s * 0.12, 1.83, 0.17, 0.12, 0.05, 0.07);
      c.rotation.set(0.5, 0, s * -0.55);
    }
  }
  ball(body, sk, 0, 1.9, 0, 0.15, 0.14, 0.14);
  // head
  head.position.y = 2.42;
  body.add(head);
  const sc = ball(head, sk, 0, 0, 0, R, R * 0.97, R * 0.96, 56);
  sc.receiveShadow = true;
  for (const s of [-1, 1]) {
    const e = ball(head, sk, s * 0.555, -0.04, -0.02, 0.07, 0.11, 0.09);
    e.rotation.z = s * -0.15;
  }
  const black = mat('#17131c', { roughness: 0.12, clearcoat: 1 }),
    white = new MeshBasicMaterial({ color: '#fff' }),
    eyes = [];
  if (!o.back) {
    for (const s of [-1, 1]) {
      const az = s * 0.34,
        e = new Group();
      e.position.set(...on(az, 0.03, R * 0.965));
      e.rotation.y = az;
      head.add(e);
      if (o.wink) {
        const t = add(e, new TorusGeometry(0.058, 0.013, 8, 20, Math.PI), black, 0, -0.015, 0.03);
      } else {
        ball(e, black, 0, 0, 0, 0.05, 0.07, 0.035);
        const h = new Mesh(new SphereGeometry(0.015, 10, 8), white);
        h.position.set(0.017, 0.028, 0.034);
        e.add(h);
        eyes.push(e);
      }
      const br = add(head, new CapsuleGeometry(0.017, 0.1, 4, 10), mat(o.brow || o.hair), ...on(az * 1.02, 0.335, R * 1.0));
      br.rotation.set(-0.25, az, Math.PI / 2 + s * (o.browTilt ?? 0.07));
      if (o.lash && !o.wink)
        for (const k of [0, 1]) {
          const l = add(e, new CapsuleGeometry(0.007, 0.04, 3, 6), black, s * (0.048 + k * 0.006), 0.045 - k * 0.035, 0.012);
          l.rotation.z = s * (-0.75 - k * 0.45);
        }
      decal(
        head,
        oval(0.085, 0.06),
        new MeshBasicMaterial({ color: o.blush || '#ff7a6b', transparent: true, opacity: o.blushA ?? 0.34, depthWrite: false }),
        s * 0.63,
        -0.2
      );
    }
    ball(head, skinM(new Color(o.skin).lerp(new Color('#ff7a5c'), 0.14).getStyle()), ...on(0, -0.1, R * 1.0), 0.062, 0.055, 0.06);
    if (o.mouth === 'smile') {
      const c = [];
      for (let i = 0; i <= 12; i++) {
        const t = -1 + i / 6;
        c.push(on(t * 0.24, -0.36 - 0.085 * (1 - t * t) + 0.0, R * 1.0));
      }
      tube(head, mat('#8c3a34', { roughness: 0.5 }), c, 0.014);
    } else {
      const s = new Shape(),
        w = o.mouth === 'big' ? 0.185 : 0.15,
        d = o.mouth === 'big' ? 0.17 : 0.125;
      s.moveTo(-w, 0.03);
      s.quadraticCurveTo(0, -0.02, w, 0.03);
      s.bezierCurveTo(w * 0.95, -d, -w * 0.95, -d, -w, 0.03);
      decal(head, s, mat('#6d1f26', { roughness: 0.5, side: 2 }), 0, -0.36, 0.004);
      const t = new Shape();
      t.moveTo(-w * 0.82, 0.02);
      t.quadraticCurveTo(0, -0.025, w * 0.82, 0.02);
      t.quadraticCurveTo(w * 0.74, -0.03, w * 0.6, -0.034);
      t.quadraticCurveTo(0, -0.068, -w * 0.6, -0.034);
      t.quadraticCurveTo(-w * 0.74, -0.03, -w * 0.82, 0.02);
      decal(head, t, new MeshStandardMaterial({ color: '#fff', roughness: 0.3, side: 2 }), 0, -0.36, 0.008);
    }
  }
  const hm = mat(o.hair, { roughness: o.style === 'curly' ? 0.82 : 0.5, sheen: 0.6, ...(o.hairM || {}) });
  HAIR[o.style](head, hm);
  if (o.beard)
    shell(head, hm, (x, y, z, a) => {
      const q = Math.abs(a),
        m = 1 - sm(0.17, 0.24, Math.hypot(x * 1.0, (y + 0.36) * 1.7));
      return 0.9 + sm(0.02, -0.12, y - (q > 0.55 ? 0.16 * sm(0.55, 1.1, q) : 0) + 0.12) * (1 - sm(1.25, 1.5, q)) * (1 - m) * (0.16 + 0.012 * Math.sin(a * 26));
    });
  if (o.tache)
    for (const s of [-1, 1]) {
      const t = ball(head, hm, ...on(s * 0.12, -0.235, R * 1.03), 0.1, 0.04, 0.04);
      t.rotation.set(0, s * 0.15, s * -0.22);
    }
  if (o.glasses) {
    const m = mat(o.glasses, { roughness: 0.25, metalness: 0.2 });
    for (const s of [-1, 1]) {
      const t = add(head, new TorusGeometry(0.125, 0.014, 10, 36), m, ...on(s * 0.35, 0.02, R * 1.05));
      t.rotation.y = s * 0.33;
    }
    tube(head, m, [on(-0.14, 0.04, R * 1.07), on(0, 0.06, R * 1.09), on(0.14, 0.04, R * 1.07)], 0.012, 8);
  }
  if (o.flowers)
    for (let i = 0; i < 9; i++) {
      const a = 2.2 + i * 0.23;
      const f = ball(
        head,
        mat(['#fff3e6', '#f6b9a4', '#f9d9cb'][i % 3]),
        Math.sin(a) * 0.5,
        0.36 + 0.05 * Math.sin(i * 2),
        Math.cos(a) * 0.5,
        0.07,
        0.06,
        0.07,
        10
      );
    }
  if (o.head) o.head(head, { mat, ball, add, tube, on });
  // arms: two bones, aimed at wherever the hand needs to be
  const am = o.sleeve ? mat(o.sleeve, { roughness: 0.68 }) : sk,
    arms = [-1, 1].map(s => {
      const up = new Group(),
        lo = new Group(),
        r = 0.108;
      body.add(up, lo);
      const a = add(up, new CapsuleGeometry(r * 1.04, L1, 8, 20), am, 0, 0, L1 / 2);
      a.rotation.x = Math.PI / 2;
      const b = add(lo, new CapsuleGeometry(r, L2 * (o.short ? 1 : 0.82), 8, 20), o.short ? sk : am, 0, 0, L2 * (o.short ? 0.5 : 0.41));
      b.rotation.x = Math.PI / 2;
      const h = new Group();
      lo.add(h);
      h.position.z = L2 + 0.05;
      ball(h, sk, 0, 0, 0, 0.115, 0.1, 0.125);
      ball(h, sk, -s * 0.07, 0.06, 0.0, 0.045, 0.05, 0.07, 12);
      if (o.cuff) add(lo, new CylinderGeometry(0.118, 0.118, 0.07, 24), mat(o.cuff), 0, 0, L2 * 0.86).rotation.x = Math.PI / 2;
      const S = V(s * (gown ? 0.3 : 0.335), 1.66, 0),
        T = V(),
        E = V(),
        pole = V();
      return {
        up,
        lo,
        h,
        to(x, y, z, px = s * 0.9, py = -0.7, pz = -0.35) {
          T.set(x, y, z);
          const d = T.clone().sub(S);
          let l = Math.min(d.length(), L1 + L2 - 0.01);
          d.normalize();
          T.copy(S).addScaledVector(d, l);
          const c = (L1 * L1 + l * l - L2 * L2) / (2 * L1 * l),
            q = Math.sqrt(Math.max(0, 1 - c * c));
          pole.set(px, py, pz);
          pole.addScaledVector(d, -pole.dot(d)).normalize();
          E.copy(S)
            .addScaledVector(d, L1 * c)
            .addScaledVector(pole, L1 * q);
          aim(up, S, E);
          aim(lo, E, T);
        },
      };
    });
  arms[0].to(-0.5, 0.95, 0.12);
  arms[1].to(0.5, 0.95, 0.12);
  if (o.prop) o.prop({ g, body, head, arms, mat, ball, add, tube });
  fuse(head);
  fuse(body);
  for (const k of ['cam', 'tray', 'flow']) if (g[k]) fuse(g[k], true);
  return Object.assign(g, { body, head, arms, eyes, o });
}
const fw = V(0, 0, 1),
  qq = new Quaternion(),
  dir = V();
function aim(g, a, b) {
  g.position.copy(a);
  dir.copy(b).sub(a).normalize();
  g.quaternion.copy(qq.setFromUnitVectors(fw, dir));
}
export const box = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 4, r);
const GM = new MeshPhysicalMaterial({ color: '#fff', roughness: 0.05, transparent: true, opacity: 0.34, clearcoat: 1, side: 2, depthWrite: false }),
  FZ = new MeshPhysicalMaterial({ color: '#ffd27a', roughness: 0.15, transparent: true, opacity: 0.88, clearcoat: 1 });
export function flute() {
  const g = new Group(),
    f = add(
      g,
      new LatheGeometry(
        [
          [0, 0],
          [0.085, 0],
          [0.085, 0.008],
          [0.012, 0.02],
          [0.011, 0.17],
          [0.045, 0.22],
          [0.062, 0.34],
          [0.056, 0.5],
        ].map(p => new Vector2(...p)),
        24
      ),
      GM
    );
  f.castShadow = false;
  add(
    g,
    new LatheGeometry(
      [
        [0, 0.2],
        [0.04, 0.225],
        [0.056, 0.34],
        [0.054, 0.42],
        [0, 0.42],
      ].map(p => new Vector2(...p)),
      20
    ),
    FZ
  );
  return g;
}
export function bouquet(n = 22, s = 1) {
  const g = new Group(),
    c = ['#f7cdbd', '#f3a98e', '#fff1e2', '#ee9a86', '#fbe0d2'];
  for (let i = 0; i < n; i++) {
    const a = i * 2.4,
      q = Math.sqrt(i / n),
      x = Math.cos(a) * q * 0.34,
      y = Math.sin(a) * q * 0.3,
      z = 0.2 * (1 - q * q);
    const r = new Group();
    r.position.set(x, y, z);
    g.add(r);
    const m = mat(c[i % 5], { roughness: 0.75 });
    ball(r, m, 0, 0, 0, 0.1, 0.1, 0.08, 16);
    for (let k = 0; k < 3; k++) {
      const t = add(r, new TorusGeometry(0.03 + k * 0.026, 0.017, 6, 18, 4.4), m, 0, 0, 0.075 - k * 0.022);
      t.rotation.z = k * 2.1 + i;
    }
  }
  for (let i = 0; i < 14; i++) {
    const a = i * 0.449,
      l = ball(g, mat('#6f8a5d', { roughness: 0.8 }), Math.cos(a) * 0.4, Math.sin(a) * 0.36, -0.05, 0.15, 0.05, 0.035, 10);
    l.rotation.z = a;
  }
  g.scale.setScalar(s);
  return g;
}
export function sparkler() {
  const g = new Group();
  add(g, new CylinderGeometry(0.009, 0.009, 0.55, 8), mat('#777', { metalness: 0.8 }), 0, 0.27, 0);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  x.translate(128, 128);
  const r = x.createRadialGradient(0, 0, 0, 0, 0, 128);
  r.addColorStop(0, '#fffbe8');
  r.addColorStop(0.08, '#ffe3a0');
  r.addColorStop(0.25, '#ff9d4a66');
  r.addColorStop(1, '#ff9d4a00');
  x.fillStyle = r;
  x.fillRect(-128, -128, 256, 256);
  x.strokeStyle = '#fff3c8';
  for (let i = 0; i < 46; i++) {
    const a = i * 2.4,
      l = 40 + ((i * 37) % 70);
    x.lineWidth = 1 + (i % 3) * 0.7;
    x.globalAlpha = 0.85;
    x.beginPath();
    x.moveTo(Math.cos(a) * 10, Math.sin(a) * 10);
    x.lineTo(Math.cos(a) * l, Math.sin(a) * l);
    x.stroke();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  const s = new Sprite(new SpriteMaterial({ map: t, blending: AdditiveBlending, depthWrite: false }));
  s.position.y = 0.56;
  s.scale.setScalar(1.1);
  g.add(s);
  g.star = s;
  return g;
}
export const CAST = {
  elena: () =>
    person({
      skin: '#e9b08c',
      hair: '#6b3a22',
      style: 'long',
      lash: 1,
      mouth: 'smile',
      wear: { m: WEAR.shirt('#26262f', '#0006') },
      sleeve: '#26262f',
      collar: '#2f2f3a',
      legs: '#1d1d25',
      shoes: '#8a5534',
      prop({ g, body, add, ball, mat, tube }) {
        const c = new Group(),
          b = mat('#1b1b22', { roughness: 0.35 });
        add(c, box(0.5, 0.3, 0.2, 0.05), b);
        add(c, box(0.2, 0.1, 0.16, 0.03), b, 0, 0.18, 0);
        const l = add(c, new CylinderGeometry(0.125, 0.135, 0.2, 32), mat('#2a2a33', { roughness: 0.3 }), 0, -0.01, 0.18);
        l.rotation.x = Math.PI / 2;
        const q = add(c, new CylinderGeometry(0.1, 0.1, 0.205, 32), mat('#34406b', { roughness: 0.04, clearcoat: 1 }), 0, -0.01, 0.184);
        q.rotation.x = Math.PI / 2;
        add(c, new TorusGeometry(0.128, 0.012, 8, 32), mat('#e9a24c', { metalness: 0.6, roughness: 0.3 }), 0, -0.01, 0.275);
        ball(c, mat('#e4473b'), 0.18, 0.17, 0.02, 0.03, 0.02, 0.03, 10);
        body.add(c);
        g.cam = c;
        tube(
          body,
          mat('#9a5c33'),
          [
            [-0.3, 1.72, 0.1],
            [-0.36, 1.4, 0.28],
            [0, 1.2, 0.4],
            [0.36, 1.4, 0.28],
            [0.3, 1.72, 0.1],
          ],
          0.02
        );
      },
    }),
  luca: () =>
    person({
      skin: '#d99a6c',
      hair: '#231a18',
      style: 'quiff',
      beard: 1,
      mouth: 'big',
      wear: { m: WEAR.shirt('#fbf7f0', '#0002') },
      sleeve: '#fbf7f0',
      collar: '#fff',
      legs: '#3a3440',
      shoes: '#7b4426',
      prop({ g, body, add, ball, mat }) {
        const h = mat('#1f1f27', { roughness: 0.3 });
        const t = add(body, new TorusGeometry(0.25, 0.036, 10, 40, Math.PI * 1.5), h, 0, 1.87, 0.02);
        t.rotation.set(Math.PI / 2, 0, -Math.PI / 4 + Math.PI / 2 + Math.PI / 2);
        for (const s of [-1, 1]) {
          const c = add(body, new CylinderGeometry(0.12, 0.12, 0.09, 28), mat('#ff9d78'), s * 0.23, 1.72, 0.29);
          c.rotation.set(1.35, 0, s * -0.4);
        }
        const b = new Group(),
          w = mat('#8a5431', { roughness: 0.6 }),
          d = mat('#6e4025', { roughness: 0.65 });
        add(b, box(1.75, 0.2, 0.72, 0.04), w, 0, 1.06, 0);
        for (const s of [-1, 1]) for (const q of [-1, 1]) add(b, box(0.12, 0.98, 0.12, 0.03), d, s * 0.78, 0.49, q * 0.28);
        add(b, box(1.5, 0.12, 0.07, 0.02), d, 0, 0.26, 0.28);
        add(b, box(1.55, 0.07, 0.56, 0.03), mat('#23232c', { roughness: 0.35 }), 0, 1.19, 0);
        g.disc = [];
        for (const s of [-1, 1]) {
          const p = new Group();
          p.position.set(s * 0.48, 1.24, 0);
          b.add(p);
          add(p, new CylinderGeometry(0.22, 0.23, 0.035, 40), mat('#0f0f15', { roughness: 0.2, clearcoat: 1 }));
          add(p, new CylinderGeometry(0.075, 0.075, 0.04, 24), mat('#ff9d78'));
          ball(p, mat('#fff'), 0.16, 0.02, 0, 0.018, 0.012, 0.018, 8);
          g.disc.push(p);
        }
        for (let i = 0; i < 3; i++)
          for (let k = 0; k < 2; k++) ball(b, mat(['#ff9d78', '#ffe0a8', '#8fb4ff'][i]), -0.1 + i * 0.1, 1.24, -0.1 + k * 0.13, 0.027, 0.027, 0.027, 12);
        b.position.z = 0.72;
        g.add(b);
      },
    }),
  joao: () =>
    person({
      skin: '#8a5536',
      hair: '#17110f',
      style: 'curly',
      tache: 1,
      mouth: 'big',
      blush: '#ff5a3c',
      wear: { m: WEAR.apron('#fdfaf4', '#4d5568') },
      skirt: '#4d5568',
      sleeve: '#fdfaf4',
      collar: '#fff',
      legs: '#24252f',
      shoes: '#15151b',
      prop({ g, body, add, mat }) {
        const t = new Group();
        add(t, new CylinderGeometry(0.46, 0.44, 0.035, 48), mat('#d9dce4', { metalness: 0.95, roughness: 0.2 }));
        for (const [x, z] of [
          [-0.24, 0.08],
          [0, 0.2],
          [0.24, 0.08],
          [-0.13, -0.18],
          [0.13, -0.18],
        ]) {
          const f = flute();
          f.position.set(x, 0.02, z);
          f.scale.setScalar(1.05);
          t.add(f);
        }
        body.add(t);
        g.tray = t;
      },
    }),
  claire: () =>
    person({
      skin: '#f2c4a4',
      hair: '#c9c4c4',
      style: 'curly',
      brow: '#9c9292',
      glasses: '#c4713f',
      mouth: 'smile',
      wear: { m: WEAR.apron('#f3e4d0', '#8ea584') },
      skirt: '#8ea584',
      sleeve: '#f3e4d0',
      legs: '#b79b78',
      shoes: '#7b4a2e',
      prop({ g, body }) {
        const b = bouquet(24, 0.95);
        body.add(b);
        g.flow = b;
      },
    }),
  giulia: () =>
    person({
      skin: '#c98a60',
      hair: '#2c1b18',
      style: 'bun',
      lash: 1,
      mouth: 'smile',
      wear: { m: WEAR.suit('#e6c9a2', '#f0d8b6') },
      sleeve: '#e6c9a2',
      legs: '#dfc098',
      shoes: '#b66e47',
      head(h, { mat, ball, tube, on }) {
        ball(h, mat('#22222b'), 0.575, -0.02, 0.05, 0.05, 0.07, 0.06);
        tube(
          h,
          mat('#22222b'),
          [
            [0.58, -0.06, 0.08],
            [0.52, -0.24, 0.3],
            [0.36, -0.33, 0.44],
          ],
          0.013
        );
        ball(h, mat('#22222b'), 0.35, -0.335, 0.45, 0.032);
      },
      prop({ g, body, add, mat }) {
        const p = new Group();
        add(p, box(0.23, 0.43, 0.045, 0.04), mat('#ff9d78', { roughness: 0.35, clearcoat: 0.6 }));
        add(p, box(0.085, 0.085, 0.02, 0.02), mat('#23232d', { roughness: 0.2, clearcoat: 1 }), 0.05, 0.14, -0.03);
        const s = add(p, box(0.175, 0.36, 0.01, 0.004), new MeshBasicMaterial({ color: '#ffd9bd' }), 0, 0, 0.016);
        g.scr = s;
        body.add(p);
        g.cell = p;
      },
    }),
  nonna: () =>
    person({
      skin: '#f2c4a4',
      hair: '#e7e1dc',
      style: 'curly',
      mouth: 'big',
      brow: '#a79e9a',
      glasses: '#c4713f',
      lash: 1,
      wear: { m: WEAR.plain('#7f95c9') },
      sleeve: '#7f95c9',
      skirt: '#6b80b6',
      legs: '#c79d80',
      shoes: '#5a3a5c',
      prop({ g, body, add, mat, ball }) {
        const p = new Group();
        add(p, box(0.23, 0.43, 0.045, 0.04), mat('#2a2c3c', { roughness: 0.3, clearcoat: 0.6 }));
        g.cell = p;
        body.add(p);
        for (let i = 0; i < 9; i++) {
          const a = -1.1 + i * 0.275;
          ball(body, mat('#fff3e6', { roughness: 0.25 }), Math.sin(a) * 0.3, 1.72 - Math.cos(a) * 0.1, Math.cos(a) * 0.24 + 0.03, 0.036, 0.036, 0.036, 10);
        }
      },
    }),
  bride: () =>
    person({ skin: '#f0bd9b', hair: '#8a4f2c', style: 'bun', lash: 1, flowers: 1, mouth: 'smile', wear: { gown: 1, m: WEAR.gown('#fff6ea') }, train: 0.55 }),
  groom: () =>
    person({
      skin: '#b9774c',
      hair: '#1d1514',
      style: 'crop',
      mouth: 'smile',
      wear: { m: WEAR.suit('#26325c', '#1c2648', '#ffa57d') },
      sleeve: '#26325c',
      legs: '#222d54',
      shoes: '#17131a',
      cuff: '#fff',
    }),
};
export { V, mat, ball, add, tube, WEAR, HAIR, fuse, blink };
export function studio(r, stops, boxes) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const x = c.getContext('2d'),
    g = x.createLinearGradient(0, 0, 0, 256);
  stops.forEach(([p, s]) => g.addColorStop(p, s));
  x.fillStyle = g;
  x.fillRect(0, 0, 512, 256);
  for (const [a, b, w, h, k, f] of boxes) {
    x.filter = `blur(${f}px)`;
    x.fillStyle = k;
    x.fillRect(a, b, w, h);
  }
  const t = new CanvasTexture(c);
  t.mapping = EquirectangularReflectionMapping;
  t.colorSpace = SRGBColorSpace;
  const p = new PMREMGenerator(r),
    e = p.fromEquirectangular(t).texture;
  p.dispose();
  return e;
}
export function lights(scene, gl, size = 1, res = 2048) {
  scene.environment = studio(
    gl,
    [
      [0, '#8fa0e0'],
      [0.45, '#ffd9b8'],
      [0.55, '#e8b68e'],
      [1, '#5a4038'],
    ],
    [
      [60, 30, 90, 90, '#ffffff', 14],
      [330, 50, 120, 60, '#fff1dc', 16],
    ]
  );
  scene.environmentIntensity = 0.62;
  const hemi = new HemisphereLight('#cdd5ff', '#c48a68', 0.75),
    key = new DirectionalLight('#ffe6cb', 2.5),
    rim = new DirectionalLight('#9fb2ff', 1.5);
  key.position.set(-0.55, 1.0, 1.15).multiplyScalar(10 * size);
  rim.position.set(0.9, 0.7, -1).multiplyScalar(10 * size);
  key.castShadow = true;
  key.shadow.mapSize.set(res, res);
  key.shadow.radius = 6;
  key.shadow.bias = -0.0008;
  key.shadow.normalBias = 0.02 * size;
  scene.add(hemi, key, rim, key.target, rim.target);
  return { hemi, key, rim };
}
/* ---------- how each of them moves ---------- */
export const MOVES = {
  elena(p, t, k) {
    p.body.rotation.y = 0.32 + Math.sin(t * 0.7) * 0.06;
    p.head.rotation.set(0.05, 0.05, -0.1);
    const y = 2.4 + Math.sin(t * 1.3) * 0.012;
    p.cam.position.set(0.1, y, 0.74);
    p.cam.rotation.set(0, 0.0, -0.04);
    p.arms[0].to(-0.16, y - 0.14, 0.72, -0.9, -0.9, 0.1);
    p.arms[1].to(0.36, y - 0.08, 0.7, 0.9, -0.9, 0.1);
  },
  luca(p, t, k) {
    const b = Math.abs(Math.sin(t * 3.1));
    p.body.position.y = b * 0.03;
    p.head.rotation.set(0.1 + b * 0.09, Math.sin(t * 0.8) * 0.18, Math.sin(t * 1.55) * 0.06);
    p.arms[0].to(-0.47 + Math.sin(t * 3.1) * 0.05, 1.33, 0.68);
    const w = k;
    p.arms[1].to(0.47 + w * 0.28, 1.33 + w * 1.25 + b * 0.1, 0.66 - w * 0.4, 0.9, -0.5, -0.3);
    p.disc.forEach((d, i) => (d.rotation.y = -t * 3));
  },
  joao(p, t, k) {
    p.body.rotation.y = -0.1 + Math.sin(t * 0.8) * 0.06;
    p.head.rotation.set(-0.02, Math.sin(t * 0.6) * 0.16, 0.05);
    const y = 1.72 + Math.sin(t * 1.6) * 0.03;
    p.arms[1].to(0.66, y, 0.52, 0.6, -1, -0.2);
    p.tray.position.set(0.72, y + 0.13, 0.58);
    p.tray.rotation.z = Math.sin(t * 1.6) * 0.02;
    p.arms[0].to(-0.5 - k * 0.2, 1.05 + k * 1.5, 0.2 + k * 0.1);
  },
  claire(p, t, k) {
    p.body.rotation.y = -0.18 + Math.sin(t * 0.65 + 1) * 0.05;
    p.head.rotation.set(0.04, 0.12 + Math.sin(t * 0.5) * 0.1, -0.07);
    const y = 1.42 + Math.sin(t * 1.2) * 0.015;
    p.flow.position.set(0.06, y, 0.62);
    p.flow.rotation.set(-0.35, 0, 0.1);
    p.arms[0].to(-0.16 - k * 0.5, y - 0.12 + k * 1.35, 0.5);
    p.arms[1].to(0.2, y - 0.2, 0.5);
  },
  giulia(p, t, k) {
    p.body.rotation.y = 0.28 + Math.sin(t * 0.6) * 0.04;
    p.head.rotation.set(0.2 - k * 0.2, 0.18 - k * 0.35, 0.05);
    p.cell.position.set(0.16, 1.64, 0.74);
    p.cell.rotation.set(0.3, Math.PI - 0.2, -0.06);
    p.arms[1].to(0.24, 1.46, 0.72, 0.9, -0.9, 0.1);
    const a = k > 0.01 ? k : Math.max(0, Math.sin(t * 2.2)) ** 8 * 0.5;
    p.arms[0].to(-0.06 + 0.08 * a, 1.62 + 0.03 * a, 0.6 + 0.05 * a, -0.9, -0.9, 0.2);
  },
  nonna(p, t, k) {
    const say = 0.5 + 0.5 * Math.sin(t * 5.2) * Math.sin(t * 2.3);
    p.body.rotation.y = 0.3 + Math.sin(t * 0.7) * 0.05;
    p.body.position.y = say * 0.016;
    p.head.rotation.set(0.06 + say * 0.06, 0.1 + Math.sin(t * 0.9) * 0.1, -0.05 + Math.sin(t * 1.4) * 0.04);
    p.cell.position.set(0.2, 1.78, 0.78);
    p.cell.rotation.set(-0.95, Math.PI - 0.15, 0);
    p.arms[1].to(0.26, 1.62, 0.74, 0.9, -0.9, 0.1);
    p.arms[0].to(-0.42 - k * 0.15, 1.38 + say * 0.14 + k * 1, 0.52);
  },
  pair(p, t) {
    p.rotation.y = Math.sin(t * 0.55) * 0.3;
    p.position.y = 0;
    const s = Math.sin(t * 1.0) * 0.035;
    p.b.rotation.z = s;
    p.m.rotation.z = s;
    p.b.head.rotation.set(-0.16, 0, 0.1);
    p.m.head.rotation.set(0.16, 0, -0.08);
  },
  watch(p, t) {
    p.b.head.rotation.set(-0.3, 0.0, 0.0);
    p.b.rotation.z = 0.04 + Math.sin(t * 0.9) * 0.015;
    p.m.rotation.z = -0.03;
    p.m.head.rotation.set(-0.3, 0, 0.0);
    p.sp.star.material.rotation = t * 9;
    p.sp.star.scale.setScalar(1.05 + 0.2 * Math.sin(t * 31) * Math.sin(t * 17));
  },
};
const blink = (p, t, i) => {
  const b = (t * 0.27 + i * 0.37) % 1 < 0.03 ? 0.12 : 1;
  p.eyes.forEach(e => (e.scale.y = b));
};
export function pairOf(kind) {
  const g = new Group(),
    b = CAST.bride(),
    m = CAST.groom();
  g.add(b, m);
  g.b = b;
  g.m = m;
  if (kind === 'pair') {
    b.position.set(-0.63, 0, 0);
    m.position.set(0.63, 0, 0);
    b.rotation.y = Math.PI / 2 - 0.5;
    m.rotation.y = -Math.PI / 2 + 0.5;
    b.arms[0].to(-0.62, 1.72, 0.62, -0.6, -0.8, 0);
    b.arms[1].to(0.3, 1.62, 0.8, 0.9, -0.5, 0);
    m.arms[0].to(-0.3, 1.2, 0.74);
    m.arms[1].to(0.6, 1.5, 0.62, 0.6, -0.8, 0);
  } else {
    m.position.set(0.6, 0, 0);
    b.position.set(-0.6, 0, 0);
    g.rotation.y = Math.PI;
    m.arms[0].to(-0.95, 1.28, -0.3, -0.3, -0.8, -0.9);
    m.arms[1].to(0.5, 0.95, 0.12);
    b.arms[1].to(0.3, 1.2, 0.5);
    b.arms[0].to(-0.62, 2.1, 0.35, -0.8, -0.7, 0);
    const s = sparkler();
    b.arms[0].h.add(s);
    s.quaternion.setFromUnitVectors(V(0, 1, 0), V(0, 0.2, 0.98).normalize());
    g.sp = s;
  }
  return g;
}
/* ---------- the live cast, in screen pixels ---------- */
export const TALL = 3.1;
export function* cast(canvas, names) {
  const gl = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  gl.toneMapping = ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.02;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = PCFSoftShadowMap;
  const scene = new Scene(),
    cam = new PerspectiveCamera(16, 1, 10, 20000),
    L = lights(scene, gl, 200, innerWidth > 900 ? 2048 : 1024); // a quarter of the shadow work on phones
  Object.assign(L.key.shadow.camera, { near: 10, far: 6000 });
  let VW = 1,
    VH = 1,
    D = 1;
  const sc = document.createElement('canvas');
  sc.width = sc.height = 128;
  const sx = sc.getContext('2d'),
    sg = sx.createRadialGradient(64, 64, 0, 64, 64, 64);
  sg.addColorStop(0, '#0a0710d0');
  sg.addColorStop(0.5, '#0a071070');
  sg.addColorStop(1, '#0a071000');
  sx.fillStyle = sg;
  sx.fillRect(0, 0, 128, 128);
  const blobM = new MeshBasicMaterial({ map: new CanvasTexture(sc), transparent: true, depthWrite: false }),
    blobG = new CircleGeometry(1, 32);
  const P = {};
  for (const [i, n] of names.entries()) {
    yield;
    const p = n === 'pair' || n === 'watch' ? pairOf(n) : CAST[n]();
    const g = new Group();
    g.add(p);
    const bl = new Mesh(blobG, blobM),
      wd = n === 'pair' || n === 'watch' ? 1.7 : n === 'luca' ? 1.3 : 0.75;
    bl.scale.set(wd, 0.17, 1);
    bl.position.set(0, 0.03, -0.6);
    bl.renderOrder = -1;
    g.add(bl);
    g.visible = false;
    scene.add(g);
    P[n] = { g, p, i, wave: 0 };
  }
  yield;
  yield gl.compileAsync(scene, cam);
  return {
    size(w, h, dpr) {
      VW = w;
      VH = h;
      gl.setPixelRatio(dpr);
      gl.setSize(w, h, false);
      D = h / 2 / Math.tan((cam.fov * Math.PI) / 360);
      cam.aspect = w / h;
      cam.position.z = D;
      cam.near = D * 0.4;
      cam.far = D * 2;
      cam.updateProjectionMatrix();
      const c = L.key.shadow.camera;
      c.left = -w / 2 - 80;
      c.right = w / 2 + 80;
      c.top = h * 0.75;
      c.bottom = -h * 0.75;
      c.updateProjectionMatrix();
    },
    // list: {name:{x,y,h,wave}}, y is where the feet stand
    draw(list, t, night, mx, my) {
      let any = false;
      for (const n in P) {
        const q = P[n],
          s = list[n];
        q.g.visible = !!s;
        if (!s) continue;
        any = true;
        const z = s.z || 0,
          f = 1 - z / D,
          k = (s.h / TALL) * f;
        q.g.scale.setScalar(k);
        q.g.position.set((s.x - VW / 2) * f, (VH / 2 - s.y) * f, z);
        q.g.rotation.y = (-(s.x - VW / 2) / D) * 0.6;
        q.wave = s.wave || 0;
        MOVES[n](q.p, t + q.i * 1.7, q.wave);
        if (q.p.eyes) blink(q.p, t, q.i);
        else {
          blink(q.p.b, t, 1);
          blink(q.p.m, t, 2);
        }
        if (q.p.head && n !== 'elena') q.p.head.rotation.y += mx * 0.16;
        q.p.position.y = (s.hop || 0) * 0.35;
      }
      L.key.intensity = 2.5 - night * 0.55;
      L.key.color.setStyle(night > 0.5 ? '#ffd3a2' : '#ffe6cb');
      L.rim.intensity = 1.4 + night * 0.9;
      L.hemi.intensity = 0.75 - night * 0.3;
      scene.environmentIntensity = 0.62 - night * 0.16;
      if (any || cast.was) gl.render(scene, cam);
      cast.was = any;
    },
  };
}
export {
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  Group,
  Mesh,
  ACESFilmicToneMapping,
  PCFSoftShadowMap,
  CanvasTexture,
  SRGBColorSpace,
  MeshBasicMaterial,
  Color,
  CylinderGeometry,
  SphereGeometry,
  TorusGeometry,
  CapsuleGeometry,
};
