// Moving parts in millimetres. Profiles are generated once per engine and
// instanced across the row. X follows the crank and Y follows each bore.
import * as T from 'three';
import { intakeDuration } from './families.js';
import { bigEyeRadius, counterRadius, crankpinDiameter } from './crankpin.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const { PI: pi, min, max, sin, cos, sqrt, abs } = Math;
const tau = 2 * pi,
  half = pi / 2,
  rad = pi / 180;
const origin = [0, 0, 0],
  unit = [1, 1, 1],
  axisX = [0, 0, -half];
const black = '#151515',
  steel = '#c4c3bf',
  silver = '#e4e5e1',
  iron = '#696764',
  brass = '#cb9255';

// At high cylinder counts each copy occupies fewer pixels. Keep the real
// profiles and apertures, spending fewer vertices on round surfaces.
function tessellation(shop, count) {
  const quality = count <= 8 ? 1 : count <= 16 ? 0.72 : count <= 32 ? 0.51 : 0.36;
  const steps = (n) => max(8, 2 * Math.round((n * quality) / 2));
  return {
    ...shop,
    steps,
    cyl(o, at, r, h, color, finish, rotation, segments = 32, taper) {
      shop.cyl(o, at, r, h, color, finish, rotation, segments <= 8 ? segments : steps(segments), taper);
    },
    ring(o, at, r, w, color, finish, rotation) {
      if (count <= 12) return shop.ring(o, at, r, w, color, finish, rotation);
      shop.emit(
        o,
        'rod-fillet' + r + ',' + w,
        () => new T.TorusGeometry(r, w, 5, steps(36)).rotateX(half),
        at,
        unit,
        color,
        finish,
        rotation,
      );
    },
  };
}

// Cylindrical profiles, ordered bottom to top along the outside. Keep
// shoulders hard, smooth the smaller changes of slope around rolled edges.
function lathe(rows, segments, arc = tau) {
  const geom = new T.LatheGeometry(
    rows.map(([x, y]) => new T.Vector2(x, y)),
    segments,
    -arc / 2,
    arc,
  );
  const n = geom.attributes.normal;
  for (let i = 0; i <= segments; ++i) {
    const a = arc * (i / segments - 0.5);
    for (let j = 0; j < rows.length; ++j) {
      const norm = rows[j][2];
      // The final normal of Three's LatheGeometry may not be unit length.
      if (norm) n.setXYZ(i * rows.length + j, sin(a) * norm[0], norm[1], cos(a) * norm[0]);
      else if (j === rows.length - 1) {
        const dx = rows[j][0] - rows[j - 1][0],
          dy = rows[j][1] - rows[j - 1][1];
        const d = Math.hypot(dx, dy) || 1;
        n.setXYZ(i * rows.length + j, (sin(a) * dy) / d, -dx / d, (cos(a) * dy) / d);
      }
    }
  }
  return geom;
}
const up = [0, 1],
  down = [0, -1],
  out = [1, 0],
  inside = [-1, 0];
function turned(
  s,
  parent,
  name,
  at,
  rows,
  tint,
  finish = 'turned',
  rot = origin,
  segments = 40,
  scale = unit,
  arc = tau,
) {
  s.emit(parent, 'lathe-' + name, () => lathe(rows, s.steps(segments), arc), at, scale, tint, finish, rot);
}
function hole(shape, x, y, r) {
  const path = new T.Path();
  path.absarc(x, y, r, 0, tau, false);
  shape.holes.push(path);
}
function blank(shape, depth, bevel = 0.55, segments = 18) {
  const z = max(0.05, depth - 2 * bevel);
  const result = new T.ExtrudeGeometry(shape, {
    depth: z,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 2,
    curveSegments: segments,
  }).translate(0, 0, -z / 2);
  result.clearGroups();
  return toCreasedNormals(result, 0.35);
}

function crankshaft(s, c, thrower, width, pin, main) {
  const { emit, cyl, ring } = s;
  const radius = c.stroke / 2;
  const tint = { Cast: '#67635e', Forged: '#827f79', Billet: '#b9b6ae' }[c.crank];
  const finish = { Cast: 'cast', Forged: 'forged', Billet: 'brushed' }[c.crank];
  const R = counterRadius(c, pin);
  // On a short throw the pin and main overlap in side elevation. Keep
  // the outer drilling in the exposed crescent above the thrust shoulder.
  const lip = 1.1 * main + 0.035 * pin;
  const bossR = min(0.77 * pin, (radius + 1.08 * pin - lip) / 2);
  const bossY = max(radius, lip + bossR);
  // The two cheek plates carry the displaced crankpin. The main journals
  // stop at the outer faces, leaving room for the connecting rod to swing.
  cyl(thrower, [0, radius, 0], pin, width * 0.53, silver, 'polish', axisX, 48);
  const thickness = width * 0.182;
  for (const side of [-1, 1]) {
    const u = side * width;
    const cheek = [u * 0.31, 0, 0];
    emit(
      thrower,
      'forged-cheek',
      () => {
        const p = new T.Shape();
        const neck = 1.16 * pin;
        const a = 0.76;
        // Three expands a bevel outwards. Offset the arc itself so the
        // rounded rim finishes at the swept radius used by clearance.js.
        const bevel = min(1.2, thickness * 0.1, 0.035 * R);
        const arc = R - bevel;
        p.moveTo(-neck, radius);
        p.absarc(0, radius, neck, pi, 0, true);
        p.bezierCurveTo(neck, radius * 0.56, main * 1.38, radius * 0.35, main * 1.29, radius * 0.16);
        p.bezierCurveTo(main * 1.33, -R * 0.18, R * 0.55, -R * 0.32, arc * sin(a), -arc * cos(a));
        p.absarc(0, 0, arc, a - half, -a - half, true);
        p.bezierCurveTo(-R * 0.55, -R * 0.32, -main * 1.33, -R * 0.18, -main * 1.29, radius * 0.16);
        p.bezierCurveTo(-main * 1.38, radius * 0.35, -neck, radius * 0.56, -neck, radius);
        p.closePath();
        for (const d of [-1, 1]) hole(p, d * R * 0.256, -R * 0.735, R * 0.088);
        return blank(p, thickness, bevel, s.steps(14)).rotateY(half);
      },
      cheek,
      unit,
      tint,
      finish,
    );
    // Finish-ground thrust faces, drillings, lubricating grooves and rolled
    // fillets. Adjacent main journal stubs meet at the middle of a bearing.
    cyl(thrower, [u * 0.445, 0, 0], main, width * 0.111, steel, 'polish', axisX, 48);
    cyl(thrower, [u * 0.406, 0, 0], main * 1.1, width * 0.025, steel, 'turned', axisX, 48);
    cyl(thrower, [u * 0.474, 0, 0], main * 1.002, width * 0.012, iron, 'machined', axisX, 48);
    cyl(thrower, [u * 0.418, 0, 0], main * 1.025, width * 0.013, brass, 'machined', axisX);
    const fillet = min(width * 0.023, pin * 0.07);
    ring(thrower, [u * 0.22, radius, 0], pin * 1.037, fillet, steel, 'polish', axisX);
    cyl(thrower, [u * 0.405, bossY, 0], bossR, width * 0.022, steel, 'turned', axisX, 40);
    cyl(thrower, [u * 0.418, bossY, 0], bossR * 0.62, width * 0.008, iron, 'forged', axisX, 32);
    cyl(thrower, [u * 0.423, bossY, 0], bossR * 0.27, width * 0.008, black, 'machined', axisX, 12);
    for (const sign of [-1, 1]) {
      const z = sign * R * 0.256;
      ring(thrower, [u * 0.399, -R * 0.735, z], R * 0.09, 0.69, steel, 'machined', axisX);
      cyl(thrower, [u * 0.31, -R * 0.735, z], R * 0.095, width * 0.127, iron, 'machined', axisX);
      cyl(thrower, [u * 0.374, -R * 0.735, z], R * 0.066, width * 0.004, black, 'machined', axisX);
    }
    cyl(thrower, [u * 0.448, main * 0.978, 0], main * 0.097, main * 0.066, black, 'machined', origin, 12);
  }
  // Wrap the oil feed around the journal so it clears the bearing bore.
  emit(
    thrower,
    'oil-port',
    () => {
      const port = new T.CircleGeometry(Math.min(0.1 * pin, 0.11 * width), s.steps(16));
      const p = port.attributes.position;
      for (let i = 0; i < p.count; ++i) p.setZ(i, sqrt((1.0008 * pin) ** 2 - p.getY(i) ** 2));
      return port;
    },
    [0, radius, 0],
    unit,
    black,
    'machined',
  );
}

// Stamped H-section with two tapered flanges. The end bores are real
// through-holes so an exploded view reveals the bearing shells.
function conrod(s, c, rod, width, pin, wrist, r) {
  const { emit, box, cyl, bolt } = s;
  const color = { Steel: '#a29b8f', 'Forged steel': '#ad9070', Titanium: '#b9b4b3', Aluminium: silver }[
    c.rods
  ];
  const material = c.rods === 'Titanium' ? 'titanium' : 'forged';
  const L = c.rod,
    big = bigEyeRadius(c, pin),
    small = wrist * 1.36;
  const stock = min(width * 0.32, r * 0.53, sqrt(c.rodArea) * 1.44);
  const web = min(big * 0.82, sqrt(c.rodArea) * 1.14);
  const depth = min(width * 0.374, stock * 1.58);
  const cheek = min(width * 0.324, stock * 1.29);
  const beam = min(stock, depth * 0.69, cheek * 0.8);
  // A polygon represents each bearing race. Fit its apothem around the
  // rotating pin at every relative angle, including reduced-detail meshes.
  const running = 1.0015 / cos(pi / s.steps(48));
  const liner = 1.068;
  // Common normalized profile with a recess and a chamfer on each side.
  for (const [y, radius, z, inner] of [
    [0, big, depth, pin],
    [L, small, cheek, wrist],
  ]) {
    const ratio = (inner * liner) / radius;
    turned(
      s,
      rod,
      y ? 'small-end' : 'big-end',
      [0, y, 0],
      [
        [ratio, -0.5, down],
        [0.94, -0.5, down],
        [0.98, -0.47],
        [1, -0.42, out],
        [1, 0.42, out],
        [0.98, 0.47],
        [0.94, 0.5, up],
        [ratio, 0.5, up],
        [ratio, 0.46, inside],
        [ratio, -0.46, inside],
        [ratio, -0.5, inside],
      ],
      color,
      material,
      axisX,
      48,
      [radius, z, radius],
    );
    // Split bronze bushing and the steel-backed bearing liner.
    turned(
      s,
      rod,
      'bush',
      [0, y, 0],
      [
        [running + 0.012, -0.5, down],
        [liner - 0.006, -0.5, down],
        [liner, -0.47, out],
        [liner, 0.47, out],
        [liner - 0.006, 0.5, up],
        [running + 0.012, 0.5, up],
        [running, 0.46, inside],
        [running, -0.46, inside],
        [running + 0.012, -0.5, down],
      ],
      y ? brass : steel,
      'turned',
      axisX,
      48,
      [inner, z * 1.024, inner],
    );
  }
  // A forged web under the two flanges tapers into both circular ends.
  // Its root and toe terminate in solid stock beyond the bearing seats.
  const a = 1.14 * pin,
    b = L - 1.18 * wrist,
    bevel = min(0.61, 0.045 * wrist, 0.038 * beam),
    span = b - a,
    shoulder = min(big * 1.24, a + 0.24 * span),
    waist = min(a + 0.7 * span, max(a + 0.47 * span, L * 0.68)),
    toe = max(a + 0.8 * span, b - small * 0.85);
  emit(
    rod,
    'shank-web',
    () => {
      const p = new T.Shape();
      p.moveTo(-beam * 0.64, a);
      p.lineTo(beam * 0.64, a);
      p.bezierCurveTo(beam * 0.42, shoulder, beam * 0.425, waist, beam * 0.39, toe);
      p.lineTo(0.54 * beam, b);
      p.lineTo(-0.54 * beam, b);
      p.lineTo(-beam * 0.39, toe);
      p.bezierCurveTo(-beam * 0.425, waist, -beam * 0.42, shoulder, -beam * 0.64, a);
      p.closePath();
      return blank(p, web * 0.39, bevel, s.steps(16));
    },
    origin,
    unit,
    color,
    material,
  );
  for (const side of [-1, 1]) {
    emit(
      rod,
      'shank-rails',
      () => {
        // The I-section blends into the big-end forging without square ends.
        const h = new T.Shape();
        h.moveTo(beam * 0.42, a);
        h.lineTo(beam * 0.666, a);
        h.bezierCurveTo(beam * 0.484, min(1.45 * big, waist), beam * 0.463, waist, beam * 0.444, toe);
        h.lineTo(0.535 * beam, b);
        h.lineTo(0.29 * beam, b);
        h.bezierCurveTo(beam * 0.252, waist, beam * 0.288, min(1.36 * big, waist), beam * 0.42, a);
        h.closePath();
        return blank(h, web * 1.08, bevel, s.steps(14));
      },
      origin,
      unit,
      color,
      'machined',
      [0, side < 0 ? pi : 0, 0],
    );
    // Rod cap bolt, mating seam and a dark steel fastener with a washer.
    const z = side * max(big * 1.019, liner * pin + big * 0.166);
    box(rod, [0, 0, z], [depth * 0.82, big * 0.88, big * 0.306], color, material, origin, 1.15);
    box(rod, [0, -0.047 * big, z], [depth * 0.839, 0.49, big * 0.312], iron, 'machined', origin, 0.16);
    const boltR = min(depth * 0.234, big * 0.166);
    cyl(rod, [0, 0.466 * big, z], boltR * 1.15, big * 0.105, steel, 'turned', origin, 16);
    cyl(rod, [0, 0.547 * big, z], boltR * 0.74, big * 0.082, iron, 'forged', origin, 16);
    bolt(rod, [0, -0.451 * big, z], boltR, [pi, 0, 0]);
    const seam = side * max(0.97 * big, liner * pin + 0.105 * big);
    box(rod, [0, -big * 0.049, seam], [depth * 0.984, 0.39, big * 0.19], black, 'machined');
  }
  cyl(rod, [0, -big * 0.994, 0], depth * 0.29, big * 0.085, color, 'turned', origin, 20);
}

// Skirt profile unrolled in arc-length and height, then wrapped around the
// bore. Corners ease into the pin windows rather than forming a full tube.
function skirtPatch(r, bottom, top, outer, inner, span, segments) {
  const pos = [],
    norm = [],
    indices = [],
    uv = [];
  const row = (y, w, R, ny = 0) => {
    const start = pos.length / 3;
    for (let k = 0; k <= segments; ++k) {
      const a = ((2 * k) / segments - 1) * w;
      const x = sin(a),
        z = cos(a),
        n = R === outer ? 1 : -1;
      pos.push(R * x, y, R * z);
      norm.push(ny ? 0 : x * n, ny, ny ? 0 : z * n);
      uv.push(k / segments, (y - bottom) / (top - bottom));
    }
    return start;
  };
  const stretch = (a, b, reverse = false) => {
    if (reverse) [a, b] = [b, a];
    for (let i = 0; i < segments; ++i) indices.push(a + i, a + i + 1, b + i, b + i, a + i + 1, b + i + 1);
  };
  const h = top - bottom;
  const levels = [
    [bottom, span * 0.81],
    [bottom + h * 0.026, span * 0.877],
    [bottom + h * 0.08, span * 0.9],
    [top - h * 0.34, span * 0.9],
    [top - h * 0.22, span * 0.921],
    [top - h * 0.116, span * 0.98],
    [top - h * 0.044, span * 1.095],
    [top, span * 1.18],
  ];
  let prev;
  for (const [y, w] of levels) {
    const a = row(y, w, outer),
      b = row(y, w, inner);
    if (prev) {
      const [A, B] = prev;
      stretch(A, a);
      stretch(B, b, true);
      for (const k of [0, segments]) {
        const edge = pos.length / 3;
        for (const index of [A + k, a + k, B + k, b + k]) {
          const i = index * 3;
          pos.push(pos[i], pos[i + 1], pos[i + 2]);
          const sign = k ? 1 : -1;
          norm.push((sign * pos[i + 2]) / r, 0, (-sign * pos[i]) / r);
          uv.push(index === A + k || index === a + k ? 1 : 0, index === A + k || index === B + k ? 0 : 1);
        }
        const v = [edge, edge + 2, edge + 1, edge + 1, edge + 2, edge + 3];
        indices.push(...(k ? v : v.reverse()));
      }
    } else stretch(row(y, w, inner, -1), row(y, w, outer, -1));
    prev = [a, b];
  }
  stretch(row(top, span * 1.18, outer, 1), row(top, span * 1.18, inner, 1));
  const mesh = new T.BufferGeometry();
  mesh.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  mesh.setAttribute('normal', new T.Float32BufferAttribute(norm, 3));
  mesh.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  mesh.setIndex(indices);
  return mesh;
}

function valveRadius(c, r, side) {
  return min(r * (c.valves === 4 ? 0.349 : 0.395), c.port * (side < 0 ? 0.51 : 0.45));
}

function pistonPack(s, c, g, piston, r, wrist, width) {
  const { emit, cyl, box } = s;
  const top = g.crownHeight,
    bottom = -min(0.575 * r, 0.745 * top),
    land = top * 0.49;
  const tint = { Cast: '#b8b6ae', Forged: '#e5e3de', Hypereutectic: '#dfd1b8' }[c.piston];
  const chamfer = min(0.48, top * 0.012);
  const capHeight = max(c.crown, 0.18 * r),
    capBase = top - capHeight;
  // A real recessed crown. Each blind pocket has a turned floor and an
  // edge relief. Cutting through a very thin crown removes the floor.
  const seats = [];
  if (c.pocket > 0)
    for (const side of [-1, 1]) {
      const n = c.valves / 2;
      for (let j = 0; j < n; ++j)
        seats.push([(j - (n - 1) / 2) * r * 0.77, side * r * 0.422, valveRadius(c, r, side) + 0.012 * r]);
    }
  emit(
    piston,
    'deck-face',
    () => {
      const p = new T.Shape();
      p.absarc(0, 0, r * 0.966, 0, tau, false);
      for (const [x, z, R] of seats) hole(p, x, -z, R);
      return blank(p, capHeight, chamfer, s.steps(26)).rotateX(-half);
    },
    [0, top - capHeight / 2, 0],
    unit,
    tint,
    'turned',
  );
  if (c.crown > c.pocket)
    for (const [x, z, R] of seats) {
      const d = capHeight - c.pocket;
      cyl(piston, [x, capBase + d / 2, z], R, d, '#b5b3ab', 'turned', origin, 48);
    }
  // Piston ring lands are separate annuli, leaving grooves for the split
  // compression rings and the vented twin-rail oil-control ring.
  const H = top - land,
    recess = r * 0.93;
  const coreR = min(r * 0.84, r - wrist * 0.48);
  turned(
    s,
    piston,
    'ring-core',
    origin,
    [
      [coreR, land, down],
      [recess, land, down],
      [recess, top - chamfer, out],
      [coreR, top - chamfer, up],
      [coreR, land, inside],
    ],
    '#34332f',
    'machined',
    origin,
    64,
  );
  let floor = land;
  const ringBand = (lo, hi, name) => {
    const edge = min((hi - lo) * 0.16, 0.24),
      R = top === hi ? 0.983 * r : 0.988 * r;
    turned(
      s,
      piston,
      name,
      origin,
      [
        [recess - 0.45, lo, down],
        [R - edge, lo, down],
        [R, lo + edge, out],
        [R, hi - edge, out],
        [R - edge, hi, up],
        [recess - 0.45, hi, up],
      ],
      tint,
      'turned',
      origin,
      72,
    );
  };
  for (let i = 0; i < 3; ++i) {
    const center = land + H * (0.17 + 0.271 * i);
    const h = H * (i ? 0.096 : 0.185);
    ringBand(floor, center - h * 0.5, 'compression-land' + i);
    const ringYs = i ? [center] : [center - h * 0.309, center + h * 0.309];
    const h2 = i ? 0.37 * h : 0.105 * h;
    for (const y of ringYs) {
      turned(
        s,
        piston,
        'ring-' + (i ? 'compression' : 'oil'),
        [0, y, 0],
        [
          [0.936 * r, -h2, down],
          [0.993 * r, -h2],
          [0.998 * r, -h2 * 0.6, out],
          [0.998 * r, h2 * 0.6, out],
          [0.993 * r, h2],
          [0.936 * r, h2, up],
        ],
        i === 2 ? steel : '#746c60',
        'polish',
        [0, pi + 0.65 + 2.1 * i + (y < center ? 0.63 : 0), 0],
        72,
        unit,
        tau - 0.029,
      );
    }
    if (!i) {
      // Drain windows between the rails of the oil scraper.
      emit(
        piston,
        'oil-scraper',
        () => {
          const mesh = new T.CylinderGeometry(r * 0.975, r * 0.975, h * 0.47, 128, 1, true);
          const indices = Array.from(mesh.index.array).filter((_, i) => Math.floor(i / 6) % 2 === 1);
          mesh.setIndex(indices);
          return mesh;
        },
        [0, center, 0],
        unit,
        '#ae8657',
        'machined',
      );
    }
    floor = center + h * 0.5;
  }
  ringBand(floor, top, 'top-land');

  const pinEnd = 0.748 * r;
  const bossInner = min(pinEnd * 0.76, width * 0.193);
  const bossDepth = pinEnd - bossInner;
  for (const sign of [-1, 1]) {
    const rot = [0, sign > 0 ? 0 : pi, 0];
    emit(
      piston,
      'thrust-face',
      () => skirtPatch(r, bottom, land + 0.52, 0.99 * r, 0.897 * r, 0.83, s.steps(32)),
      origin,
      unit,
      tint,
      'turned',
      rot,
    );
    emit(
      piston,
      'graphite-pad',
      () => skirtPatch(r, bottom + 0.07 * r, land - 0.068 * r, 0.993 * r, 0.982 * r, 0.68, s.steps(32)),
      origin,
      unit,
      '#65625e',
      'honed',
      rot,
    );
    // Cast wrist-pin bosses with a through hole, oiling relief and internal struts.
    emit(
      piston,
      'pin-boss',
      () => {
        const p = new T.Shape();
        const R = 1.43 * wrist;
        p.moveTo(-R, 0);
        p.absarc(0, 0, R, pi, tau, false);
        p.lineTo(r * 0.48, land * 0.93);
        p.lineTo(r * 0.48, land + 0.8);
        p.lineTo(-r * 0.48, land + 0.8);
        p.lineTo(-r * 0.48, land * 0.93);
        p.closePath();
        hole(p, 0, 0, wrist * 1.085);
        return blank(p, bossDepth, min(0.63, wrist * 0.064), s.steps(20)).rotateY(half);
      },
      [sign * (bossInner + bossDepth * 0.5), 0, 0],
      unit,
      tint,
      'cast',
    );
    for (const side of [-1, 1]) {
      box(
        piston,
        [sign * r * 0.435, land * 0.214, side * r * 0.552],
        [r * 0.108, land * 1.565, r * 0.519],
        tint,
        'cast',
        [side * 0.054, sign * side * 0.087, 0],
        r * 0.035,
      );
    }
    turned(
      s,
      piston,
      'pin-bezel',
      [sign * pinEnd, 0, 0],
      [
        [1.017, -0.08, down],
        [1.33, -0.08, out],
        [1.33, 0.048],
        [1.29, 0.088, up],
        [1.133, 0.088, up],
        [1.048, 0.03, inside],
        [1.017, -0.08, inside],
      ],
      tint,
      'turned',
      [0, 0, -sign * half],
      44,
      [wrist, wrist, wrist],
    );
    emit(
      piston,
      'clip',
      () => new T.TorusGeometry(wrist, 0.051 * wrist, 6, s.steps(32), tau - 0.59),
      [sign * (pinEnd + 0.054 * wrist), 0, 0],
      unit,
      iron,
      'polish',
      [sign * 0.87, half, 0],
    );
    cyl(
      piston,
      [sign * (pinEnd + 0.077 * wrist), 0, wrist * 1.18],
      wrist * 0.112,
      0.46,
      iron,
      'machined',
      axisX,
      12,
    );
  }
  // The hollow gudgeon pin stays with the piston during disassembly.
  turned(
    s,
    piston,
    'pin',
    origin,
    [
      [wrist * 0.61, -pinEnd, down],
      [wrist * 0.96, -pinEnd, down],
      [wrist, -pinEnd + 0.45, out],
      [wrist, pinEnd - 0.45, out],
      [wrist * 0.96, pinEnd, up],
      [wrist * 0.61, pinEnd, up],
      [wrist * 0.54, pinEnd - 0.6, inside],
      [wrist * 0.54, -pinEnd + 0.6, inside],
      [wrist * 0.61, -pinEnd, down],
    ],
    steel,
    'polish',
    axisX,
    48,
  );
}

export function lowerHardware(shop, c, g, thrower, rod, piston, width) {
  const s = tessellation(shop, c.cylinders);
  const r = c.bore / 2,
    pin = crankpinDiameter(c) / 2;
  const main = pin * 1.061,
    wrist = min(r * 0.244, pin * 0.689);
  crankshaft(s, c, thrower, width, pin, main);
  conrod(s, c, rod, width, pin, wrist, r);
  pistonPack(s, c, g, piston, r, wrist, width);
}

function sparkPlug(s, c, r, plug) {
  plug.userData.kit = 'fuel';
  const { cyl, box } = s;
  cyl(plug, [0, 0.19 * r, 0], r * 0.109, 0.406 * r, '#bfad8e', 'turned', origin, 20);
  const detail = c.cylinders <= 12;
  if (detail)
    for (let i = 0; i < 7; ++i)
      cyl(plug, [0, r * (0.061 + i * 0.044), 0], r * 0.122, 0.021 * r, steel, 'turned', origin, 18);
  cyl(plug, [0, 0.367 * r, 0], r * 0.159, 0.058 * r, '#a88655', 'machined', origin, 20);
  cyl(plug, [0, 0.491 * r, 0], r * 0.14, 0.194 * r, steel, 'turned', origin, 6);
  cyl(plug, [0, 0.615 * r, 0], r * 0.102, 0.114 * r, '#f8f4e5', 'ceramic', origin, 16);
  cyl(plug, [0, -r * 0.022, 0], r * 0.041, r * 0.072, '#e9e2cc', 'ceramic', origin, 12);
  cyl(plug, [0, -r * 0.063, 0], r * 0.015, r * 0.028, iron, 'polish', origin, 10);
  box(plug, [0, -r * 0.041, r * 0.082], [r * 0.058, r * 0.101, r * 0.03], steel, 'machined');
  box(plug, [0, -r * 0.093, r * 0.033], [r * 0.058, r * 0.027, r * 0.126], steel, 'machined');
  if (c.cam !== 'SOHC') {
    const rows = [[0.096, 0.65, out]];
    for (let i = 0; i < 5; ++i) {
      const y = 0.66 + i * 0.062;
      rows.push([0.097, y], [0.106, y + 0.017], [0.106, y + 0.031], [0.096, y + 0.048]);
    }
    rows.push([0.087, 1.024, out]);
    turned(s, plug, 'insulator', origin, rows, '#f8f6ee', 'ceramic', origin, detail ? 22 : 12, [r, r, r]);
    cyl(plug, [0, 1.207 * r, 0], 0.168 * r, 0.478 * r, '#422f2c', 'rubber', origin, 18);
    cyl(plug, [0, 1.384 * r, 0], 0.173 * r, 0.134 * r, '#a32e1a', 'enamel', origin, 20);
    cyl(plug, [0, 1.534 * r, 0], 0.124 * r, 0.183 * r, '#2d2623', 'rubber', origin, 18);
  }
}

function camGeometry(c, r, baseR, ratio, detail, intake) {
  const p = new T.Shape();
  const count = detail ? 96 : 48;
  const cycle = tau / ratio;
  const duration = c.strokes === 2 ? c.duration * 0.42 : intake ? intakeDuration(c) : c.duration;
  const lift = (a) => {
    const delta = Math.atan2(sin(a), cos(a));
    const phase = (abs(delta) * cycle) / (tau * rad * duration);
    return phase < 0.5 ? c.lift * (0.5 + 0.5 * cos(phase * tau)) : 0;
  };
  for (let k = 0; k < count; k++) {
    const a = (tau * k) / count - pi;
    const height = baseR + max(lift(a), c.strokes === 6 ? lift(a - tau * ratio) : 0);
    const x = -height * sin(a),
      y = -height * cos(a);
    if (k === 0) p.moveTo(x, y);
    else p.lineTo(x, y);
  }
  p.closePath();
  return blank(p, 0.231 * r, 0.375, 10).rotateY(half);
}

export function valveParts(shop, c, g, head, x, id) {
  const s = tessellation(shop, c.cylinders);
  const { node, box, cyl, emit } = s;
  const r = c.bore * 0.5,
    n = c.valves * 0.5;
  const camY = 1.43 * r,
    baseR = 0.19 * r,
    ratio = 2 / (c.strokes || 4);
  const frames = [];
  const single = c.cam === 'SOHC',
    detail = c.cylinders <= 12;
  const seatY = camY - baseR - (single ? 0.13 * r : 0);
  const alloy = { Steel: steel, Titanium: '#c1bbc1', Inconel: '#ccba9f' }[c.valveMaterial];
  const gap = baseR + c.lift + 0.23 * r;
  const start = max(r * 0.162, seatY - gap - r * 0.184);
  sparkPlug(s, c, r, node(head, 'head', id, [x, 0, 0]));
  for (const side of [-1, 1]) {
    const intake = side < 0,
      z = side * r * 0.422;
    const R = valveRadius(c, r, side);
    for (let j = 0; j < n; ++j) {
      const a = x + (j - (n - 1) / 2) * r * 0.77;
      const root = node(head, 'valves', id, [a, 0, z]);
      const stem = node(root),
        spring = node(root);
      // Machined seat margin, ground face, tulip and slender stem form a
      // single turned poppet. Lower edges register with the crown pockets.
      turned(
        s,
        stem,
        'poppet-' + side,
        origin,
        [
          [0, 0, down],
          [R * 0.62, 0, down],
          [R * 0.77, -0.011 * r],
          [R * 0.942, -0.011 * r, down],
          [R, 0, out],
          [R, 0.034 * r, out],
          [R * 0.918, 0.063 * r],
          [R * 0.669, 0.084 * r],
          [R * 0.493, 0.111 * r],
          [R * 0.331, 0.157 * r],
          [0.07 * r, 0.204 * r],
          [0.064 * r, 0.24 * r, out],
          [0.064 * r, seatY, out],
          [0, seatY, up],
        ],
        alloy,
        c.valveMaterial === 'Titanium' ? 'titanium' : 'polish',
        origin,
        detail ? 28 : 14,
      );
      turned(
        s,
        root,
        'guide',
        origin,
        [
          [0.079 * r, 0.206 * r, down],
          [0.118 * r, 0.206 * r, out],
          [0.118 * r, start - 0.028 * r, out],
          [0.231 * r, start - 0.023 * r, down],
          [0.231 * r, start + 0.02 * r, out],
          [0.114 * r, start + 0.024 * r, up],
          [0.1 * r, start + 0.108 * r, out],
          [0.075 * r, start + 0.108 * r, up],
        ],
        '#ab8b5d',
        'turned',
        origin,
        detail ? 22 : 12,
      );
      cyl(root, [0, start + 0.095 * r, 0], 0.109 * r, 0.068 * r, '#312d2b', 'rubber', origin, 16);
      cyl(root, [0, start + 0.13 * r, 0], 0.106 * r, 0.025 * r, steel, 'polish', origin, 16);
      turned(
        s,
        stem,
        'valve-retainer',
        [0, seatY, 0],
        [
          [0.076, -0.204, down],
          [0.117, -0.204, out],
          [0.137, -0.165],
          [0.22, -0.157, down],
          [0.231, -0.132, out],
          [0.231, -0.104],
          [0.201, -0.084, up],
          [0.112, -0.082, up],
        ],
        '#85776a',
        'turned',
        origin,
        detail ? 22 : 12,
        [r, r, r],
      );
      cyl(
        stem,
        [0, seatY - 0.109 * r, 0],
        0.233 * r,
        0.025 * r,
        '#d4ab71',
        'turned',
        origin,
        detail ? 22 : 12,
      );
      cyl(stem, [0, seatY - 0.061 * r, 0], 0.11 * r, 0.121 * r, iron, 'turned', origin, 16);
      cyl(stem, [0, seatY - 0.03 * r, 0], 0.183 * r, 0.061 * r, steel, 'polish', origin, detail ? 24 : 14);
      spring.position.y = start + 0.03 * r;
      emit(
        spring,
        'wound-spring',
        () => {
          const path = [];
          const steps = detail ? 108 : 56;
          for (let k = 0; k <= steps; k++) {
            // Reduced pitch at each end seats the coil squarely on the retainer.
            const t = k / steps,
              u = t * 5.67 * tau;
            path.push(
              new T.Vector3(r * 0.167 * cos(u), r * (t - (0.52 * sin(tau * t)) / tau), r * 0.167 * sin(u)),
            );
          }
          return new T.TubeGeometry(new T.CatmullRomCurve3(path), steps, r * 0.028, detail ? 7 : 5, false);
        },
        origin,
        unit,
        '#adafad',
        'polish',
      );
      const lobe = node(root, null, null, [single ? side * 0.15 * r : 0, camY, single ? -z : 0]);
      emit(
        lobe,
        intake ? 'ground-inlet' : 'ground-exhaust',
        () => camGeometry(c, r, baseR, ratio, detail, intake),
        origin,
        unit,
        intake ? '#b2b3b1' : '#ae9982',
        'machined',
      );
      cyl(lobe, origin, 0.149 * r, 0.258 * r, iron, 'turned', axisX, detail ? 24 : 14);
      const rocker = single ? node(root, null, null, [side * 0.137 * r, seatY + 0.05 * r, -z / 2]) : null;
      if (rocker) {
        box(rocker, origin, [0.16 * r, 0.126 * r, abs(z) + 0.186 * r], steel, 'forged', origin, 1.12);
        cyl(rocker, [0, 0, -z * 0.5], 0.083 * r, 0.193 * r, iron, 'turned', axisX, 18);
      }
      const peak = 360 + (intake ? 1 : -1) * c.lsa - c.advance;
      frames.push((deg, state) => {
        const lift = c.lift * (intake ? state.intake : state.exhaust);
        stem.position.y = -lift;
        spring.scale.y = max(0.074, (seatY - start - 0.19 * r - lift) / r);
        const phasing = (intake ? state.intakePeak : state.exhaustPeak) ?? peak;
        lobe.rotation.x = (deg - phasing) * rad * ratio;
        if (rocker) rocker.position.y = seatY + 0.05 * r - lift;
      });
    }
  }
  return (deg, state) => {
    for (const frame of frames) frame(deg, state);
  };
}
