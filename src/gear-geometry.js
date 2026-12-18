import * as T from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The transverse module is two millimetres, so a wheel with N teeth has pitch
// radius N mm. Both helices have the same transverse tooth form at every slice.
const pi = Math.PI;
const tau = 2 * pi;
const pressure = (22.5 * pi) / 180;
const slope = Math.tan((19 * pi) / 180);
const involute = (a) => Math.tan(a) - a;
export const halfFace = 8.5;

export function flankProfile(count) {
  const base = count * Math.cos(pressure);
  const tip = count + 1.94,
    root = count - 2.5;
  const halfWidth = (r) => (pi / 2 - 0.045) / count + involute(pressure) - involute(Math.acos(base / r));
  const start = Math.max(base, root + 0.42);
  const half = halfWidth(start);
  const side = [
    [root, -half - 0.3 / count],
    [root + 0.04, -half - 0.15 / count],
    [root + 0.16, -half - 0.05 / count],
    [root + 0.29, -half - 0.01 / count],
  ];
  for (let i = 0; i <= 8; ++i) {
    const r = start + ((tip - 0.09 - start) * i) / 8;
    side.push([r, -halfWidth(r)]);
  }
  side.push([tip - 0.023, -halfWidth(tip) - 0.002 / count], [tip, -halfWidth(tip) + 0.061 / count]);
  return [...side, ...side.map(([r, a]) => [r, -a]).reverse()];
}

// Fan each face down to a circular turned land. A narrow bevel wraps the
// entire tooth perimeter. Keep a common normal along adjacent helical slices.
function sweep(count, profile, halfDepth, twist, bevel, inner) {
  const verts = [],
    index = [];
  const sections = [
    [-halfDepth, bevel, inner],
    [-halfDepth, bevel],
    [-halfDepth + 0.03, bevel * 0.58],
    [-halfDepth + bevel, 0],
    [-halfDepth + bevel + 0.05, 0],
  ];
  for (let i = -3; i <= 3; ++i) sections.push([((halfDepth - 0.25) * i) / 4, 0]);
  sections.push(
    ...sections
      .slice(0, 5)
      .reverse()
      .map(([y, b, d]) => [-y, b, d]),
  );
  const stride = count * profile.length;
  const outline = [];
  for (let i = 0; i < count; i++) {
    for (const [r, a] of profile) {
      const theta = (tau * i) / count + a;
      outline.push(new T.Vector2(Math.cos(theta) * r, Math.sin(theta) * r));
    }
  }
  const offsets = outline.map((p, i) => {
    const before = outline[(i + stride - 1) % stride],
      after = outline[(i + 1) % stride];
    const a = p.clone().sub(before).normalize(),
      b = after.clone().sub(p).normalize();
    return new T.Vector2(-a.y - b.y, a.x + b.x).divideScalar(1 + a.dot(b));
  });
  for (let row = 0; row < sections.length; row++) {
    const [y, b, d] = sections[row];
    const C = Math.cos(y * twist),
      S = Math.sin(y * twist);
    for (let i = 0; i < stride; ++i) {
      const offset = offsets[i];
      let u = outline[i].x + offset.x * b;
      let v = outline[i].y + offset.y * b;
      if (d) {
        const m = d / Math.hypot(u, v);
        u *= m;
        v *= m;
      }
      verts.push(C * u - S * v, y, -S * u - C * v);
      if (row > 0) {
        const j = row * stride + i,
          k = row * stride + ((i + 1) % stride);
        index.push(j - stride, k - stride, j, j, k - stride, k);
      }
    }
  }
  const mesh = new T.BufferGeometry();
  mesh.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
  mesh.setIndex(index);
  mesh.computeVertexNormals();
  return mesh;
}

export function cutTeeth(n, hand) {
  return sweep(n, flankProfile(n), halfFace, (hand * slope) / n, 0.12, n - 3.2);
}

export function meshPose(inputDegrees, drive, driven) {
  const angle = (-inputDegrees * pi) / 180;
  // Take up most of the flank clearance on the driving side.
  return [angle, pi + (pi - 0.077) / driven - (angle * drive) / driven];
}

// A closed radial section revolved around the rotating shaft. Duplicate the
// start point at a flat region to keep the outer chamfers uninterrupted.
function turned(profile) {
  return new T.LatheGeometry(
    profile.map(([r, y]) => new T.Vector2(r, y)),
    128,
  );
}

function plate(inner, outer, depth) {
  const shape = new T.Shape();
  shape.absarc(0, 0, outer, 0, tau, false);
  const bore = (x, y, r) => {
    const hole = new T.Path();
    hole.absarc(x, y, r, 0, tau, true);
    shape.holes.push(hole);
  };
  bore(0, 0, inner);
  const radius = (inner + outer) / 2;
  const holes = outer > 58 ? 10 : outer > 37 ? 8 : 6;
  if (outer - inner > 8) {
    const size = Math.min(0.35 * (outer - inner), 0.76 * radius * Math.sin(pi / holes));
    for (let i = 0; i < holes; ++i) {
      const a = (tau * (i + 0.5)) / holes;
      bore(Math.cos(a) * radius, Math.sin(a) * radius, size);
    }
  }
  return toCreasedNormals(
    new T.ExtrudeGeometry(shape, {
      depth: depth * 2,
      bevelThickness: 0.33,
      bevelSize: 0.34,
      bevelSegments: 2,
      curveSegments: 24,
    })
      .translate(0, 0, -depth)
      .rotateX(-pi / 2),
    0.31,
  );
}

// All detail is solid geometry. Grooves, drilled windows, seals and counterbores
// keep their silhouettes when the user rotates all the way round the shaft.
export function gearWheel(n, hand, finish) {
  const wheel = new T.Group();
  const add = (geometry, material, y = 0) => {
    if (material.anisotropy > 0) {
      const { position, normal } = geometry.attributes;
      const tangent = new T.BufferAttribute(new Float32Array(position.count * 4), 4);
      const v = new T.Vector3(),
        n = new T.Vector3();
      for (let i = 0; i < position.count; i++) {
        n.fromBufferAttribute(normal, i);
        v.set(-position.getZ(i), 0, position.getX(i)).projectOnPlane(n);
        if (v.lengthSq() < 0.0001) v.set(0, 1, 0).projectOnPlane(n);
        v.normalize();
        tangent.setXYZW(i, v.x, v.y, v.z, 1);
      }
      geometry.setAttribute('tangent', tangent);
    }
    const mesh = new T.Mesh(geometry, material);
    mesh.position.y = y;
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    wheel.add(mesh);
    return mesh;
  };
  const lathe = (points, mat) => add(turned(points), mat);
  const collar = (r, inner, y0, y1, mat, b = 0.16) =>
    lathe(
      [
        [r, y0 + b],
        [r, y1 - b],
        [r - b, y1],
        [inner + b, y1],
        [inner, y1 - b],
        [inner, y0 + b],
        [inner + b, y0],
        [r - b, y0],
        [r, y0 + b],
      ],
      mat,
    );
  const metal = finish('turned', '#bec5cb'),
    flank = finish('machined', '#b0b4b7'),
    web = finish('turned', '#737d88'),
    shoulder = finish('brushed', '#899097'),
    spline = finish('machined', '#59616a'),
    dark = finish('satin', '#252b30'),
    bronze = finish('polish', '#bb8443'),
    marker = finish('enamel', hand === 1 ? '#f45426' : '#18bfc9');

  const neck = Math.min(n * 0.36, 11);
  const boss = neck * 1.48;
  const face = n - 3.2;
  const ledge = n - 4.8 - Math.max(0, n - 28) * 0.079;
  const depth = 3.1;
  add(cutTeeth(n, hand), flank);
  // Mirror the recessed web transition across the gear's midplane.
  const upper = [
    [face, halfFace],
    [ledge + 0.51, halfFace],
    [ledge + 0.42, halfFace],
    [ledge + 0.1, halfFace - 0.17],
    [ledge, halfFace - 0.4],
    [ledge - 0.13, depth + 1.54],
    [ledge - 0.25, depth + 0.97],
    [ledge - 0.57, depth + 0.6],
    [ledge - 1.14, depth + 0.33],
  ];
  const reflected = (points) =>
    points
      .slice()
      .reverse()
      .map(([x, y]) => [x, -y]);
  lathe([...upper, ...reflected(upper)], metal);
  const hubProfile = [
    [boss + 0.88, depth + 0.33],
    [boss + 0.38, depth + 0.48],
    [boss + 0.1, depth + 0.84],
    [boss, depth + 1.3],
    [boss, halfFace - 0.38],
    [boss, halfFace - 0.24],
    [boss - 0.22, halfFace + 0.13],
    [boss - 0.6, halfFace + 0.28],
    [neck + 0.15, halfFace + 0.28],
    [neck, halfFace - 0.04],
  ];
  lathe([...reflected(hubProfile), ...hubProfile], shoulder);
  add(plate(boss + 0.27, ledge - 0.52, depth), web);

  // Narrow circumferential turning marks, a keeper circlip, a thrust washer
  // and a dark metal spline running out of the case-hardened hub.
  const gap = face - ledge;
  for (const s of [1, -1]) {
    const y = s * (halfFace + 0.012);
    collar(ledge + gap * 0.64, ledge + gap * 0.64 - 0.105, y - 0.01, y + 0.01, dark, 0.004);
    collar(ledge + gap * 0.75, ledge + gap * 0.75 - 0.062, y - 0.01, y + 0.01, shoulder, 0.004);
    collar(boss - 0.68, boss - 1.01, s * 8.79 - 0.025, s * 8.79 + 0.025, dark, 0.01);
  }
  collar(neck * 1.3, neck * 0.87, 8.73, 9.46, metal);
  collar(neck * 1.25, neck * 0.87, 9.46, 10.12, marker);
  collar(neck * 1.15, neck * 0.87, 10.12, 10.75, bronze);
  collar(neck * 1.24, neck * 0.87, -11.62, -8.74, metal);
  collar(neck * 1.06, neck * 0.87, -13.3, -11.62, dark);
  const height = hand === 1 ? 21 : 18;
  const ribs = Math.round(neck * 2);
  const p = tau / ribs;
  const profile = [
    [-0.35, 0.88],
    [-0.29, 0.89],
    [-0.21, 0.99],
    [-0.18, 1],
    [0.18, 1],
    [0.21, 0.99],
    [0.29, 0.89],
    [0.35, 0.88],
  ].map(([a, r]) => [r * neck, p * a]);
  const splines = add(
    sweep(ribs, profile, (height - 10.65) * 0.5, 0, 0.065, neck * 0.8),
    spline,
    (height + 10.65) * 0.5,
  );
  splines.castShadow = false;
  const b = neck * 0.28;
  lathe(
    [
      [neck * 0.85, -22.6],
      [neck * 0.85, height - 0.03],
      [neck * 0.8, height + 0.04],
      [b + 0.74, height + 0.04],
      [b + 0.25, height - 0.34],
      [b, height - 0.67],
      [b, -22.6],
      [b + 0.55, -23.1],
      [neck * 0.8, -23.1],
      [neck * 0.85, -22.6],
    ],
    metal,
  );
  collar(neck * 0.94, neck * 0.82, -22.4, -13.28, spline);
  collar(neck * 0.988, neck * 0.82, -20.9, -17.28, metal);
  collar(neck * 0.85, neck * 0.71, height + 0.02, height + 0.24, spline, 0.08);
  collar(neck * 0.69, neck * 0.64, height + 0.036, height + 0.054, dark, 0.008);
  collar(b + 0.15, b - 0.18, height - 4, height - 0.62, dark);
  // An enamel witness stripe on the land and one across the shaft face.
  const mark = (x, y, width, length) => {
    const stripe = add(new T.BoxGeometry(length, 0.044, width), marker, y);
    stripe.position.x = x;
    stripe.castShadow = false;
  };
  mark(ledge + gap * 0.55, halfFace + 0.048, 1.9, gap * 0.85);
  mark(neck * 0.57, height + 0.07, 1.1, neck * 0.37);
  return wheel;
}
