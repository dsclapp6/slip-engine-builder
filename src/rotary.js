// All section coordinates are [Y, Z] viewed from the +X timing end.
// Shaft angle zero places face 1 at the upper combustion minimum.
import * as T from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { turboCount } from './families.js';
import { oilFilter } from './castings.js';

const { cos, sin, sqrt, min, max, abs, PI: pi } = Math;
const tau = 2 * pi,
  rad = pi / 180,
  third = tau / 3,
  half = pi / 2;
const X = [0, 0, -half],
  O = [0, 0, 0],
  one = [1, 1, 1];
const iron = '#575450',
  dark = '#242324',
  silver = '#e1e0db',
  steel = '#bdbcb9',
  gold = '#c59355',
  red = '#b12012',
  bronze = '#9d6945',
  black = '#100f0e';
const rotate = ([y, z], a) => [y * cos(a) - z * sin(a), y * sin(a) + z * cos(a)];
const polar = (r, a) => [r * cos(a), r * sin(a)];
const vector = ([y, z]) => new T.Vector2(-z, y);
const scale = ([y, z], k) => [k * y, k * z];
const shaftFinish = {
  Cast: ['#67635e', 'cast'],
  Forged: ['#827f79', 'forged'],
  Billet: ['#b9b6ae', 'brushed'],
};
// Move the jacket, plate perimeter and external plumbing together as the
// liner grows. The working trochoid and swept volume stay fixed.
const jacketOffset = (c) => c.wall - 0.044 * c.rotorRadius;

// The outer curve is the locus of a rotor apex. After rotating the housing
// into the moving frame, each angular parameter t describes a circle with
// centre R(cos t,sin t) and radius rho=2e*cos(3t/2). The envelope tangent
// has tangential component -rho'/R, fixing the actual convex flank.
export function housingPoint(R, e, a) {
  return [R * cos(a) - e * cos(3 * a), R * sin(a) - e * sin(3 * a)];
}
export function rotorPoint(R, e, t) {
  const rho = 2 * e * cos(1.5 * t);
  const tangent = (3 * e * sin(1.5 * t)) / R;
  return rotate([R - rho * sqrt(1 - tangent * tangent), rho * tangent], t);
}
export function faceWorld(R, e, shaft, k, t) {
  const [y, z] = rotate(rotorPoint(R, e, t), shaft / 3 + k * third);
  return [e * cos(shaft) + y, e * sin(shaft) + z];
}

function contour(n, fn) {
  return Array.from({ length: n }, (_, i) => vector(fn((i * tau) / n)));
}
function plate(outline, holes = [], width = 1, edge = 0.35, steps = 1) {
  const shape = new T.Shape(outline);
  for (const path of holes) shape.holes.push(new T.Path(path));
  const bevel = min(width * 0.22, edge);
  const depth = width - 2 * bevel;
  const geom = new T.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: steps,
    curveSegments: 8,
  });
  geom.clearGroups();
  geom.translate(0, 0, -depth / 2).rotateY(half);
  return toCreasedNormals(geom, 0.39);
}

function gearPath(radius, toothCount, e, external) {
  const path = [];
  // Fixed 32-tooth pinion inside a 48-tooth ring. Matching circular pitch
  // and a narrow backlash keep the tooth rows in mesh throughout the orbit.
  for (let i = 0; i < toothCount; i++) {
    for (const [delta, h] of [
      [-0.49, -0.12],
      [-0.312, -0.12],
      [-0.185, 0.116],
      [0.185, 0.116],
      [0.312, -0.12],
      [0.49, -0.12],
    ]) {
      path.push(
        vector(polar(radius + e * (h + (external ? -0.016 : 0.016)), (tau * (i + delta)) / toothCount)),
      );
    }
  }
  return path;
}
function gearTrain(s, c, rotor, shell, shaft, x, compact) {
  const { node, emit, cyl, ring, bolt } = s;
  const R = c.rotorRadius,
    e = c.eccentricity;
  const width = min(0.091 * R, 0.19 * c.rotorWidth);
  const h = 3.265 * e;
  const outer = max(0.374 * R, h);
  const fixed = node(shell, 'crank');
  const rotorRing = node(rotor, 'piston');
  const count = compact ? 12 : 16;
  emit(
    rotorRing,
    'internal-ring',
    () =>
      plate(
        contour(76, (a) => polar(outer, a)),
        [gearPath(3 * e, count * 3, e, false)],
        width,
        e * 0.011,
      ),
    [x, 0, 0],
    one,
    '#bea271',
    'turned',
  );
  emit(
    fixed,
    'fixed-gear',
    () => plate(gearPath(2 * e, count * 2, e, true), [], width, e * 0.011),
    [x, 0, 0],
    one,
    '#82878b',
    'machined',
  );
  cyl(fixed, [x + width * 0.49, 0, 0], 1.58 * e, width * 0.27, dark, 'cast', X, 36);
  cyl(fixed, [x + width * 0.604, 0, 0], 1.48 * e, width * 0.12, steel, 'turned', X, 36);
  ring(fixed, [x + width * 0.644, 0, 0], e * 0.98, e * 0.085, iron, 'machined', X);
  // The drive nose steps down through the stationary pinion.
  const nose = min(0.89 * e, 0.265 * c.journal);
  cyl(shaft, [x, 0, 0], nose, width * 1.75, ...shaftFinish[c.crank], X);
  cyl(shaft, [x + width * 0.92, 0, 0], nose * 0.73, width * 0.44, iron, 'machined', X, 6);
  cyl(shaft, [x + width * 1.15, 0, 0], nose * 0.315, width * 0.1, black, 'machined', X, 6);
  cyl(shaft, [x + width * 0.84, nose * 0.88, 0], nose * 0.102, width * 0.11, red, 'enamel', X, 12);
  for (let i = 0; i < 6; ++i)
    bolt(fixed, [x + width * 0.665, ...polar(e * 1.29, (i * pi) / 3)], e * 0.135, X);
}

function rotorPack(s, c, unit, id, compact) {
  const { node, emit, box, cyl, ring } = s;
  const R = c.rotorRadius,
    e = c.eccentricity,
    w = c.rotorWidth;
  const body = node(unit, 'piston', id),
    shaft = node(unit, 'crank', id);
  const side = w * 0.474;
  const fsteps = compact ? 20 : 42;
  const profile = (radius) =>
    contour(fsteps * 3, (a) => {
      const k = Math.floor(a / third + 1e-6);
      const t = a - k * third - pi / 3;
      return rotate(scale(rotorPoint(R, e, t), radius), k * third);
    });
  const inner = min(0.517 * R, max(0.315 * R, 3.12 * e));
  emit(
    body,
    'rotor-web',
    () => plate(profile(0.981), [contour(64, (a) => polar(inner, a))], 2 * side, 0.005 * R, 2),
    O,
    one,
    '#86827a',
    'forged',
  );
  // Side seals track the machined perimeter. The small shoulder behind each
  // apex carries its spring-backed sealing strip and two corner buttons.
  const rails = [
    [0.979, 0.936, 0.0015, iron, 'machined'],
    [0.969, 0.951, 0.0041, silver, 'polish'],
    [0.91, 0.885, 0.0027, '#353636', 'turned'],
  ];
  for (const sign of [1, -1]) {
    for (const [outer, inside, lift, color, finish] of rails) {
      emit(
        body,
        'side-seal' + outer,
        () => plate(profile(outer), [profile(inside)], lift * R, 0),
        [sign * (side + lift * R * 0.44), 0, 0],
        one,
        color,
        finish,
      );
    }
  }
  const retainer = min(0.565 * R, max(0.412 * R, 3.42 * e));
  const clearance = R - 2 * e;
  if (retainer < clearance * 0.89) {
    emit(
      body,
      'rotor-back',
      () =>
        plate(
          contour(56, (a) => polar(retainer, a)),
          [contour(56, (a) => polar(inner - 0.006 * R, a))],
          R * 0.009,
          R * 0.001,
        ),
      [side, 0, 0],
      one,
      steel,
      'turned',
    );
  }
  const hub = min(0.57 * R, max(0.393 * R, 3.39 * e));
  ring(body, [side, 0, 0], hub, 0.008 * R, gold, 'polish', X);
  // Eccentric bearing and shaft. The ring rides on the eccentric while
  // the pinion shown in the cutaway is fixed to the stationary side plate.
  cyl(body, [-w * 0.023, 0, 0], inner + 0.005 * R, w * 0.87, dark, 'cast', X, 52);
  cyl(body, [-side, 0, 0], inner, w * 0.036, '#be9a68', 'turned', X, 48);
  cyl(shaft, [-0.2 * w, e, 0], 0.917 * inner, 0.61 * w, steel, 'polish', X, 48);
  // Leave space for the off-axis bearing and its oil gallery even on a
  // very small rotor. Only the drive nose passes through the pinion.
  const journal = min(0.915 * inner - e, 0.5 * c.journal);
  cyl(shaft, [-0.31 * w, 0, 0], journal, w * 0.81, ...shaftFinish[c.crank], X, 36);
  cyl(shaft, [-0.64 * w, 0, 0], journal * 1.007, w * 0.14, silver, 'turned', X, 36);
  gearTrain(s, c, body, unit, shaft, side + 0.005 * R, compact);
  const rim = 0.986 * R;
  const cutters = [];
  for (let k = 0; k < 3; ++k) {
    const radial = node(body, null, null, O, [pi / 3 + k * third, 0, 0]);
    const seal = node(radial, 'piston', id);
    cutters.push(seal);
    box(seal, [0, rim - 0.012 * R, 0], [0.973 * w, 0.051 * R, 0.043 * R], dark, 'machined', O, 0.006 * R);
    box(seal, [0, 0.992 * R, 0], [0.992 * w, 0.016 * R, 0.022 * R], silver, 'polish', O, 0.0025 * R);
    for (const sign of [-1, 1]) {
      cyl(seal, [side * sign, 0.939 * R, 0], 0.031 * R, 0.04 * w, gold, 'turned', X, 20);
      cyl(seal, [(side + 0.019 * w) * sign, 0.939 * R, 0], 0.018 * R, 0.006 * w, iron, 'honed', X, 16);
    }
    // Three reliefs in the casting, each with a recessed floor and a
    // cut lip. The radial ribs terminate before the spring pockets.
    const end = R * 0.853,
      begin = hub + 0.044 * R,
      span = 0.167 * R;
    const relief = (d) => {
      const p = new T.Shape();
      const b = begin + d;
      p.moveTo(-span * 0.78 + d, b);
      p.quadraticCurveTo(-span + d, b, -span + d, b + 0.042 * R);
      p.quadraticCurveTo(-span * 0.96 + d, b + 0.09 * R, -0.048 * R + d, end - d);
      p.quadraticCurveTo(0, end + 0.047 * R - d, 0.048 * R - d, end - d);
      p.quadraticCurveTo(span * 0.96 - d, b + 0.09 * R, span - d, b + 0.042 * R);
      p.quadraticCurveTo(span - d, b, span * 0.78 - d, b);
      p.closePath();
      return p.getPoints(compact ? 4 : 10);
    };
    emit(
      radial,
      'rotor-relief',
      () => plate(relief(0), [], 0.006 * R, 0.001 * R),
      [side, 0, 0],
      one,
      '#35312f',
      'cast',
    );
    emit(
      radial,
      'rotor-rim',
      () => plate(relief(0), [relief(0.014 * R)], 0.011 * R, 0.0015 * R),
      [side + 0.003 * R, 0, 0],
      one,
      '#afa69b',
      'machined',
    );
    const y = begin + 0.062 * R;
    cyl(radial, [side + 0.004 * R, y, 0], 0.043 * R, 0.012 * R, black, 'satin', X, 24);
    ring(radial, [side + 0.006 * R, y, 0], 0.045 * R, 0.005 * R, steel, 'machined', X);
    cyl(radial, [side + 0.004 * R, y, 0], 0.021 * R, 0.013 * R, iron, 'machined', X, 6);
    for (const sign of [-1, 1]) {
      const a = sign * 0.409;
      cyl(
        radial,
        [side + 0.003 * R, ...polar(hub + 0.046 * R, a)],
        0.029 * R,
        0.012 * R,
        dark,
        'cast',
        X,
        18,
      );
      cyl(
        radial,
        [side + 0.01 * R, ...polar(hub + 0.046 * R, a)],
        0.019 * R,
        0.009 * R,
        steel,
        'turned',
        X,
        16,
      );
    }
  }
  return (phi, explode) => {
    body.position.set(0, e * cos(phi), e * sin(phi));
    body.rotation.x = phi / 3;
    shaft.rotation.x = phi;
    for (const seal of cutters) seal.position.y = explode * 0.19 * R;
  };
}

export function makeRotary(s, c, g, sample, turbo, mapColor) {
  const R = c.rotorRadius;
  const assemblies = g.phases.map((phase, i) => {
    const unit = s.node(s.root, 'block', i + 1);
    const step = rotorPack(s, c, unit, i + 1, c.cylinders > 8);
    const housing = casing(s, c, g, unit, i);
    const fill = chambers(s, c, unit, i + 1, sample, mapColor);
    return { phase, unit, step, housing, fill };
  });
  const fixtures = accessories(s, c, g, turbo);
  let first = 0;
  s.cuts.push((v) => {
    const pull = v.explode || 0;
    const cut = v.mode === 'cutaway' ? min(0.999, max(0, (v.cut - 0.13) / 0.87)) * c.cylinders : 0;
    first = Math.floor(cut);
    const open = cut - first;
    fixtures(v, pull);
    assemblies.forEach(({ unit, housing }, i) => {
      unit.position.x = ((c.cylinders - 1) * 0.5 - i) * (g.pitch + pull * 1.16 * R);
      unit.visible = i >= first;
      housing(v, pull, i === first, open);
    });
  });
  return (deg, config, point, view) => {
    assemblies.forEach(({ phase, step, fill }, i) => {
      if (i < first) return;
      step((deg - phase) * rad, view.explode || 0);
      fill(deg - phase, config, point, view, i === first || view.mode === 'internals');
    });
  };
}

// Construct the three closed gas ribbons with a fixed index layout. Each
// spoke starts at a rotor flank, then meets the trochoid along its ray
// from the shaft centre. This avoids crossed ribbons near top dead centre.
function chambers(s, c, unit, id, sample, mapColor) {
  const R = c.rotorRadius,
    e = c.eccentricity;
  const count = c.cylinders > 8 ? 18 : 44;
  const extent = 2 * (R + e);
  const local = Array.from({ length: count + 1 }, (_, i) =>
    scale(rotorPoint(R, e, (i / count - 0.5) * third), 0.985),
  );
  const fresh = new T.Color('#36abe1'),
    burned = new T.Color('#bf6330'),
    hot = new T.Color('#ff590b'),
    flame = new T.Color('#ffeca2');
  const gases = [0, 1, 2].map((k) => {
    const parent = s.node(unit, 'piston', id);
    const color = (parent.userData.dynamic = new T.Color());
    const mesh = new T.BufferGeometry();
    const pos = new T.BufferAttribute(new Float32Array(3 * (count + 1) * 4), 3).setUsage(T.DynamicDrawUsage);
    const normal = new T.BufferAttribute(new Float32Array(pos.array.length), 3);
    const indices = [];
    for (let j = 0; j <= count; j++) {
      const p = j * 4;
      for (let k = 0; k < 4; k++) normal.setXYZ(p + k, k < 2 ? 1 : -1, 0, 0);
      if (j === count) continue;
      indices.push(p, p + 1, p + 4, p + 4, p + 1, p + 5, p + 2, p + 6, p + 3, p + 6, p + 7, p + 3);
    }
    mesh.setAttribute('position', pos);
    mesh.setAttribute('normal', normal);
    mesh.setAttribute('uv', new T.BufferAttribute(new Float32Array(2 * pos.count), 2));
    mesh.setIndex(indices);
    mesh.boundingBox = new T.Box3(new T.Vector3(-0.5, -0.5, -0.5), new T.Vector3(0.5, 0.5, 0.5));
    s.emit(
      parent,
      'chamber' + id + '-' + k,
      () => mesh,
      O,
      [c.rotorWidth * 0.932, extent, extent],
      'white',
      'gas',
    );
    return (a, config, point, view, visible) => {
      parent.visible = visible;
      if (!visible) return;
      const state = sample(config, point, a);
      if (view.map === 'pressure') color.set(mapColor('pressure', state.pressure));
      else if (a < 270)
        color
          .copy(hot)
          .lerp(burned, a / 270)
          .lerp(flame, state.flame);
      else if (a < 540) color.copy(burned).lerp(fresh, ((a - 270) / 270) * 0.5);
      else
        color
          .copy(fresh)
          .lerp(hot, min(1, state.burned * 2))
          .lerp(flame, state.flame);
      const angle = (rad * a) / 3,
        C = cos(angle),
        S = sin(angle);
      const y0 = e * cos(rad * a),
        z0 = e * sin(rad * a);
      for (let i = 0; i < local.length; i++) {
        const [u, v] = local[i],
          y = y0 + u * C - v * S,
          z = z0 + u * S + v * C;
        const axis = Math.atan2(z, y);
        let t = axis;
        for (let j = 0; j < 4; j++) {
          const a = t - axis,
            b = 3 * t - axis;
          t -= (R * sin(a) - e * sin(b)) / (R * cos(a) - 3 * e * cos(b));
        }
        const Y = R * cos(t) - e * cos(3 * t),
          Z = R * sin(t) - e * sin(3 * t);
        for (const j of [0, 2]) {
          pos.setXYZ(i * 4 + j, j ? -0.5 : 0.5, y / extent, z / extent);
          pos.setXYZ(i * 4 + j + 1, j ? -0.5 : 0.5, Y / extent, Z / extent);
        }
      }
      pos.needsUpdate = true;
    };
  });
  return (deg, config, point, view, front) => {
    const visible =
      front &&
      ((view.mode === 'cutaway' && view.map === 'none') ||
        (view.map === 'pressure' && view.mode !== 'assembled' && view.mode !== 'exploded'));
    for (let k = 0; k < 3; ++k)
      gases[k]((((deg + k * 360) % 1080) + 1080) % 1080, config, point, view, visible);
  };
}

function casing(s, c, g, unit, index) {
  const { node, emit, cyl, bolt, box, ring } = s;
  const R = c.rotorRadius,
    e = c.eccentricity,
    w = c.rotorWidth;
  const count = c.cylinders > 12 ? 72 : 148,
    slots = c.cylinders > 12 ? 10 : 14;
  const block = node(unit, 'block');
  const barrel = node(block);
  const trim = node(block);
  const underside = node(block, 'head', null, [-(w + 22) / 2, 0, 0]);
  const cap = node(unit, 'head', null, [(w + 22) / 2, 0, 0]);
  const growth = jacketOffset(c);
  if (index === 0) {
    const filter = node(trim, null, null, [0, e - 1.217 * R - growth, 0], [half, 0, 0]);
    oilFilter(s, filter, 0.32 * R, min(0.183 * R, w * 0.42), steel);
  }
  const p = (a, d, extra = growth) => {
    const [y, z] = housingPoint(R, e, a);
    return [y + (d * R + extra) * cos(a), z + (d * R + extra) * sin(a)];
  };
  const perimeter = (d, flare = 0, extra = growth) =>
    contour(count, (a) => p(a, d + flare * cos(slots * a), extra));
  function jacket() {
    const cutouts = [perimeter(0.0493)];
    for (let i = 0; i < slots; ++i) {
      const mid = ((i + 0.5) * tau) / slots,
        angle = tau / slots;
      const opening = [];
      for (const sign of [1, -1])
        for (let k = 0; k < 8; ++k) {
          const a = mid + angle * 0.282 * sign * (k / 3.5 - 1);
          const d = sign === 1 ? 0.061 + 0.012 * abs(k / 3.5 - 1) ** 6 : 0.16 - 0.012 * abs(k / 3.5 - 1) ** 6;
          opening.push(vector(p(a, d)));
        }
      cutouts.push(opening);
    }
    return plate(perimeter(0.222, 0.024), cutouts, w, 0.0023 * R);
  }
  const metal =
    { Aluminium: '#90948f', Iron: '#655f57', CGI: '#777069', Magnesium: '#c3bead' }[c.block] || steel;
  emit(barrel, 'jacket', jacket, O, one, metal, 'cast');
  emit(
    barrel,
    'trochoid-liner',
    () => plate(perimeter(0.046), [perimeter(0.002, 0, 0)], w, 0.001 * R),
    O,
    one,
    silver,
    'honed',
  );
  // A thin machined perimeter highlights the cooling slots and bore edge.
  emit(
    barrel,
    'jacket-lip',
    () => plate(perimeter(0.221, 0.024), [perimeter(0.195, 0.018)], 0.5, 0),
    [w * 0.5, 0, 0],
    one,
    silver,
    'turned',
  );
  for (let i = 0; i < slots; ++i) {
    const a = (i * tau) / slots;
    const loc = p(a, 0.153);
    const r = 0.046 * R;
    cyl(barrel, [0, ...loc], r * 1.39, w + 0.64, iron, 'cast', X, 18);
    cyl(barrel, [(w + 0.82) * 0.5, ...loc], r * 0.944, 0.76, black, 'machined', X, 16);
    ring(barrel, [(w + 0.75) * 0.5, ...loc], r, 0.006 * R, steel, 'turned', X);
    const loc2 = p(a, 0.227);
    cyl(barrel, [0, ...loc2], r * 0.765, w - 0.8, metal, 'cast', X, 12);
    const boltAt = p(a, 0.142);
    bolt(cap, [11, ...boltAt], r, X);
    if (c.cylinders < 10) bolt(underside, [-11, ...boltAt], r, [0, 0, half]);
  }
  const sideMetal = c.head === 'Iron' ? iron : '#b4b9b8';
  for (const side of [underside, cap])
    emit(side, 'end-plate', () => plate(perimeter(0.223, 0.023), [], 20, 0.65), O, one, sideMetal, 'cast');
  for (const side of [-1, 1]) {
    emit(
      barrel,
      'layer-gasket',
      () => plate(perimeter(0.212, 0.02), [perimeter(0.193, 0.018)], 0.89, 0.089),
      [(side * (w + 0.94)) / 2, 0, 0],
      one,
      '#8e643e',
      'gasket',
    );
  }
  // The front reduction cover is removed for a cutaway. Under it are
  // the index gears and fixed eccentric-shaft bearing.
  emit(
    cap,
    'timing-cover',
    () => plate(perimeter(0.052, 0.02, 0), [], 0.115 * R, 0.011 * R, 2),
    [10 + 0.053 * R, 0, 0],
    one,
    red,
    'enamel',
  );
  emit(
    cap,
    'timing-rim',
    () => plate(perimeter(0.058, 0.02, 0), [perimeter(0.02, 0.014, 0)], 0.026 * R, 0.002 * R),
    [10 + 0.109 * R, 0, 0],
    one,
    steel,
    'machined',
  );
  const cover = node(cap, 'head', null, [10 + 0.123 * R, 0, 0]);
  for (let i = 0; i < 12; ++i) {
    const a = (i * tau) / 12;
    const rib = node(cover, null, null, O, [a, 0, 0]);
    const span = R * (0.89 - 0.15 * cos(2 * a));
    box(rib, [0, span * 0.5, 0], [R * 0.065, span, 0.045 * R], red, 'enamel', O, 0.015 * R);
    bolt(rib, [0.027 * R, span * 0.94, 0], R * 0.032, X);
  }
  cyl(cover, O, R * 0.435, R * 0.195, red, 'enamel', X, 56);
  cyl(cover, [0.11 * R, 0, 0], R * 0.398, R * 0.051, steel, 'turned', X, 56);
  ring(cover, [0.122 * R, 0, 0], R * 0.37, 0.013 * R, gold, 'turned', X);
  const pulley = node(cover, 'crank');
  cyl(pulley, [0.24 * R, 0, 0], R * 0.236, 0.245 * R, iron, 'turned', X, 48);
  for (const side of [-1, 1])
    cyl(pulley, [(0.244 + 0.096 * side) * R, 0, 0], 0.314 * R, 0.025 * R, steel, 'turned', X, 52);
  for (let i = 0; i < 4; ++i)
    ring(pulley, [(0.176 + i * 0.045) * R, 0, 0], R * 0.269, R * 0.017, dark, 'machined', X);
  cyl(pulley, [0.318 * R, 0, 0], R * 0.281, 0.048 * R, iron, 'cast', X, 44);
  bolt(pulley, [0.353 * R, 0, 0], R * 0.089, X);
  s.poses.push((deg) => {
    pulley.rotation.x = deg * rad;
  });
  // Leading and trailing plug bosses sit at the two sides of the waist.
  for (const sign of [-1, 1]) {
    const z = sign * 0.132 * R;
    const plug = node(trim, 'head', null, [0, R - e + 0.11 * R + growth, z], [sign * 0.12, 0, 0]);
    plug.userData.kit = 'fuel';
    const rr = min(0.077 * R, w * 0.19);
    cyl(plug, [0, 0.114 * R, 0], rr * 1.38, 0.214 * R, metal, 'cast', O, 22);
    cyl(plug, [0, 0.241 * R, 0], rr, 0.102 * R, steel, 'turned', O, 6);
    cyl(plug, [0, 0.356 * R, 0], rr * 0.672, 0.183 * R, '#f4ecdc', 'ceramic', O, 18);
    for (let i = 0; i < 4; i++)
      cyl(plug, [0, (0.298 + 0.028 * i) * R, 0], rr * 0.736, 0.015 * R, '#efe3d4', 'ceramic', O, 18);
    cyl(plug, [0, 0.452 * R, 0], rr * 0.945, 0.133 * R, '#2b2525', 'rubber', O, 18);
    s.tube(
      plug,
      [
        [0, 0.474 * R, 0],
        [0, 0.564 * R, 0],
        [0, 0.598 * R, sign * 0.133 * R],
        [0, 0.55 * R, sign * 0.33 * R],
        [0, 0.33 * R, sign * 0.619 * R],
        [0, 0.221 * R, sign * 0.628 * R],
      ],
      0.38 * rr,
      '#372728',
      'rubber',
      14,
      8,
    );
    const socket = node(plug, null, null, [0, 0.11 * R, sign * 0.628 * R]);
    cyl(socket, [0, 0.093 * R, 0], 0.868 * rr, 0.108 * R, dark, 'rubber', O, 16);
    box(socket, [0, -0.068 * R, 0], [0.72 * w, 0.276 * R, 0.229 * R], iron, 'cast', O, 0.028 * R);
    box(socket, [0, 0.048 * R, 0], [0.78 * w, 0.079 * R, 0.261 * R], red, 'enamel', O, 0.019 * R);
    for (const edge of [1, -1]) bolt(socket, [edge * 0.294 * w, 0.083 * R, 0], 0.321 * rr, O);
  }
  // Side port in the stationary rear plate. Gold rim and ceramic coating
  // make the two passages distinguishable when their faces are exposed.
  for (const sign of [-1, 1]) {
    const a = sign * 2.27;
    const z = sign * 0.805 * R,
      y = -0.591 * R;
    const port = node(underside, sign === 1 ? 'exhaust' : 'induction', null, [10.4, y, z], [a, 0, 0]);
    const dims = [1, 1, 1.73];
    emit(
      port,
      'port-rim',
      () => new T.CylinderGeometry(0.133 * R, 0.151 * R, 0.68, 32).rotateZ(half),
      O,
      dims,
      sign === 1 ? bronze : steel,
      'turned',
    );
    emit(
      port,
      'port',
      () => new T.CylinderGeometry(0.114 * R, 0.119 * R, 0.68, 32).rotateZ(half),
      [0.46, 0, 0],
      dims,
      black,
      'cast',
    );
  }
  // Axial section travels from the timing cover to the last rotor. Shift
  // and scale the barrel together so the backing plate stays registered.
  return (v, pull, selected, localCut) => {
    const cut = v.mode === 'cutaway';
    block.visible = v.mode !== 'internals';
    cap.visible = index === 0 && (v.mode === 'assembled' || pull > 0 || (cut && v.cut < 0.018));
    const opening = cut && selected ? min(0.9, localCut) : 0;
    unit.scale.x = 1 - opening;
    unit.position.x -= opening * w * 0.5;
    block.position.y = pull * 2.53 * R;
    underside.position.set(-0.5 * (w + 22) - pull * R * 0.32, -pull * 2.53 * R, 0);
    cap.position.set(0.5 * (w + 22) + pull * R * 0.58, -pull * 2.94 * R, 0);
  };
}

function accessories(s, c, g, turbo) {
  const { node, cyl, ring, bolt, box, tube } = s;
  const R = c.rotorRadius,
    w = c.rotorWidth,
    L = g.pitch * c.cylinders;
  const frame = node(s.root, 'block');
  const growth = jacketOffset(c);
  const air = node(frame, 'induction'),
    exhaust = node(frame, 'exhaust');
  const wheel = node(s.root, 'crank');
  const diameter = 1.96 * R;
  const fly = 0.5 * diameter;
  const thickness = 0.145 * R;
  cyl(wheel, O, fly, thickness, iron, 'cast', X, 72);
  cyl(wheel, [0.065 * R, 0, 0], fly * 0.915, 0.041 * R, dark, 'forged', X, 72);
  cyl(wheel, [-0.057 * R, 0, 0], fly * 0.912, 0.065 * R, silver, 'turned', X, 72);
  ring(wheel, [-0.086 * R, 0, 0], fly * 0.587, 0.013 * R, iron, 'turned', X);
  for (let i = 0; i < 12; ++i)
    bolt(wheel, [-0.093 * R, ...polar(0.4 * fly, (i * pi) / 6)], 0.043 * R, [0, 0, half]);
  // An indexed starter ring keeps the flywheel teeth in the same draw.
  const count = 96;
  const shape = [];
  for (let i = 0; i < count; ++i) {
    for (const [p, h] of [
      [-0.49, 0],
      [-0.3, 0],
      [-0.218, 0.037],
      [0.218, 0.037],
      [0.3, 0],
      [0.49, 0],
    ]) {
      shape.push(vector(polar(fly * (1 + h), (tau * (i + p)) / count)));
    }
  }
  s.emit(
    wheel,
    'starter-ring',
    () => plate(shape, [contour(92, (a) => polar(0.97 * fly, a))], 0.098 * R, 0.002 * R),
    O,
    one,
    steel,
    'turned',
  );
  s.poses.push((deg) => (wheel.rotation.x = deg * rad));
  for (const sign of [-1, 1]) {
    const line = sign > 0 ? exhaust : air;
    const radius = min(0.156 * R, 0.285 * w);
    const y = -R * 0.51,
      z = sign * (1.515 * R + c.eccentricity + growth);
    for (let i = 0; i < c.cylinders; ++i) {
      const x = g.pitch * ((c.cylinders - 1) / 2 - i) - 0.5 * w - 9;
      tube(
        line,
        [
          [x, -0.591 * R, sign * 0.805 * R],
          [x, -0.727 * R, sign * (1.183 * R + growth)],
          [x, -0.713 * R, z - sign * 0.15 * R],
          [x, y, z],
        ],
        radius,
        sign > 0 ? '#a77b61' : steel,
        sign > 0 ? 'brushed' : 'cast',
        16,
        14,
      );
      for (const d of [-1, 1])
        ring(line, [x + d * radius * 1.04, y, z], R * 0.216, 0.011 * R, sign > 0 ? bronze : dark, 'weld', X);
    }
    const margin = 0.22 * R;
    const tubeLength = L + 2 * margin;
    cyl(
      line,
      [0, y, z],
      0.216 * R,
      tubeLength,
      sign > 0 ? '#99674b' : '#444448',
      sign > 0 ? 'brushed' : 'cast',
      X,
      40,
    );
    for (let j = 0; j < 3; j++) {
      const x = tubeLength / 2 + j * 0.04 * R;
      cyl(line, [x, y, z], R * (j === 1 ? 0.235 : 0.21), 0.05 * R, j === 1 ? iron : steel, 'turned', X, 44);
    }
    cyl(line, [tubeLength / 2 + 0.111 * R, y, z], 0.189 * R, 0.041 * R, black, 'satin', X, 48);
    ring(line, [tubeLength / 2 + 0.122 * R, y, z], 0.188 * R, 0.017 * R, steel, 'polish', X);
    if (sign < 0) {
      cyl(
        air,
        [tubeLength / 2 + 0.137 * R, y, z],
        0.181 * R,
        0.011 * R,
        gold,
        'turned',
        [0, 0, half + 0.588],
        40,
      );
      cyl(air, [tubeLength / 2 + 0.152 * R, y, z], 0.017 * R, 0.483 * R, steel, 'polish', [half, 0, 0], 14);
    }
  }
  const countTurbo = turboCount(c);
  if (turbo && countTurbo > 0) {
    const totalSpacing = max(c.compressor * 2.31, 0.61 * R);
    const unitSpacing = max(totalSpacing, L / countTurbo);
    for (let i = 0; i < countTurbo; i++) {
      const x = (i - (countTurbo - 1) * 0.5) * unitSpacing;
      const z = 1.47 * R + c.eccentricity + growth;
      turbo(s, c, exhaust, [x, 0.317 * R, z], [0, half, 0]);
      tube(
        exhaust,
        [
          [max(-L * 0.5, min(L * 0.5, x)), -0.51 * R, z],
          [x - 0.36 * R, -0.19 * R, z],
          [x - 0.41 * R, 0.314 * R, z],
        ],
        0.109 * R,
        bronze,
        'brushed',
        12,
        12,
      );
    }
  } else if (c.aspiration === 'Supercharger') {
    const z = -1.495 * R - c.eccentricity - growth;
    box(air, [0, 0.16 * R, z], [L + 0.24 * R, 0.63 * R, 0.514 * R], steel, 'cast', O, 0.096 * R);
    box(air, [0, 0.484 * R, z], [L + 0.16 * R, 0.061 * R, 0.482 * R], red, 'enamel', O, 0.028 * R);
    for (let i = 0; i < 6; ++i)
      box(air, [0, (-0.077 + i * 0.087) * R, z + 0.263 * R], [L, 0.033 * R, 0.065 * R], silver, 'machined');
    cyl(air, [L / 2 + 0.17 * R, 0.17 * R, z], 0.183 * R, 0.17 * R, dark, 'turned', X, 32);
    bolt(air, [L / 2 + 0.258 * R, 0.17 * R, z], 0.059 * R, X);
  }
  const guide = node(s.root, 'crank');
  for (let i = 0; i < 48; ++i)
    cyl(guide, [(i / 47 - 0.5) * L, 0, 0], max(0.7, 0.006 * R), L / 80, 'white', 'guide', X, 6);
  return (v, pull) => {
    frame.visible = v.mode !== 'internals';
    frame.position.y = pull * 2.53 * R;
    wheel.position.x = -(L * 0.5 + 0.118 * R + 11) - pull * R * (0.58 * c.cylinders + 0.93);
    guide.visible = pull > 0.01;
    guide.scale.x = 1 + (pull * R * (1.16 * c.cylinders + 1.82)) / L;
  };
}
