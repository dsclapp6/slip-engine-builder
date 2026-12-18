// Two synchronized slider cranks share a single two-stroke chamber. Lower
// windows are intake, upper windows are exhaust. +X is the gear-train end.
import * as T from 'three';
import { lowerHardware } from './forged.js';
import { bearingWebs, flywheel, sump } from './castings.js';
import { turboCount } from './families.js';
import { driveBlower } from './blower.js';
import { cutTeeth, halfFace } from './gear-geometry.js';

const { PI: pi, sin, cos, min, max, sqrt } = Math;
const tau = pi * 2,
  half = pi / 2,
  rad = pi / 180;
const X = [0, 0, -half],
  Z = [half, 0, 0],
  O = [0, 0, 0];
const iron = '#46474a',
  dark = '#242629',
  black = '#18191b',
  steel = '#b8bdbe',
  silver = '#e3dfd6',
  gold = '#d5a35c',
  bronze = '#965a36',
  red = '#bd2e1f',
  blue = '#215960';

function powerUnit(s, c, g, x, id, D, joint, mapColor) {
  const { node, cyl } = s;
  const R = c.bore * 0.5;
  const charge = node(s.root, 'piston', id, [x, 0, 0]);
  const gas = (charge.userData.dynamic = new T.Color());
  cyl(charge, O, R * 0.962, 1, 'white', 'gas', O, 48);
  const hot = new T.Color('#ff5c09'),
    burned = new T.Color('#ad6739'),
    fresh = new T.Color('#68c3e8'),
    flame = new T.Color('#fff4c0');
  const pressure = new T.Color();
  const pair = [-1, 1].map((side) => {
    const group = node(s.root, 'crank', id, [x, side * D, 0], side === 1 ? [pi, 0, 0] : O);
    const crank = node(group),
      rod = node(group, 'rods'),
      piston = node(group, 'piston');
    // A uniflow liner has no valve pockets. Keep the specified crown and
    // wrist-pin distance and budget round-surface detail for both banks.
    lowerHardware(s, { ...c, pocket: 0, cylinders: c.cylinders * 2 }, g, crank, rod, piston, g.pitch);
    return { group, side, crank, rod, piston };
  });
  return (angle, state, view) => {
    const q = joint(c.rod, c.stroke, angle),
      pull = (view.explode || 0) * R;
    if (view.map === 'pressure') pressure.set(mapColor('pressure', state.pressure));
    for (const { group, side, crank, rod, piston } of pair) {
      group.position.y = side * (D + pull * 1.32);
      crank.position.y = -pull * 1.52;
      crank.rotation.x = q.a;
      rod.position.set(0, q.y, q.z);
      rod.rotation.x = q.tilt;
      piston.position.y = g.deck - g.crownHeight - state.travel + pull * 1.32;
      piston.userData.dynamic = view.map === 'pressure' ? pressure : null;
    }
    charge.scale.y = g.clearance + 2 * state.travel;
    charge.visible =
      !view.isolate &&
      ((view.mode === 'cutaway' && view.map === 'none') ||
        (view.map === 'pressure' && view.mode !== 'assembled' && view.mode !== 'exploded'));
    if (view.map === 'pressure') gas.copy(pressure);
    else if (angle < 180)
      gas
        .copy(hot)
        .lerp(burned, angle / 180)
        .lerp(flame, state.flame)
        .lerp(fresh, state.intake * 0.82);
    else
      gas
        .copy(fresh)
        .lerp(hot, min(1, state.burned * 2))
        .lerp(flame, state.flame);
  };
}

// Annular sections are opened along their arc, including the radial end
// faces. Ports are true gaps between bridges, at the solver's travel limits.
function linerProfile(inner, outer, opening, ports) {
  const paths = [];
  const n = ports ? 14 : 1;
  for (let k = 0; k < n; ++k) {
    const a = max(opening, ((k + (ports ? 0.292 : 0)) * tau) / n);
    const b = min(tau - opening, ((k + 1 - (ports ? 0.292 : 0)) * tau) / n);
    if (b - a < 1e-5) continue;
    const shape = new T.Shape();
    // x=sin(a), z=cos(a) after the -90 degree rotation.
    shape.absarc(0, 0, outer, a - half, b - half, false);
    if (b - a > tau - 1e-6) {
      const hole = new T.Path();
      hole.absarc(0, 0, inner, 0, tau, true);
      shape.holes.push(hole);
    } else shape.absarc(0, 0, inner, b - half, a - half, true);
    shape.closePath();
    paths.push(shape);
  }
  if (!paths.length) return null;
  const geom = new T.ExtrudeGeometry(paths, { depth: 1, bevelEnabled: false, curveSegments: ports ? 4 : 36 });
  geom.clearGroups();
  return geom.rotateX(-half);
}

function liners(s, c, g, xs, height, plenum) {
  const { node, emit, box, cyl, ring, bolt, cuts } = s;
  const R = c.bore / 2,
    w = g.pitch * xs.length,
    wall = c.wall;
  const tint =
    { Aluminium: '#939994', Iron: '#5e5b58', Magnesium: '#aaa69a', CGI: '#696666' }[c.block] || iron;
  const core = node(s.root, 'block');
  const front = node(core);
  const back = node(core);
  const rows = xs.map((x, i) => node(core, 'block', i + 1, [x, 0, 0]));
  const shapes = new Map();
  function band(name, part, lo, hi, inner, outer, tint, finish, ports = false) {
    const key = 'opp-' + name;
    shapes.set(key, { inner, outer, ports, geometry: new T.BufferGeometry(), items: [] });
    for (const row of rows) {
      const section = node(row, part);
      shapes.get(key).items.push(section);
      emit(section, key, () => shapes.get(key).geometry, [0, lo, 0], [1, hi - lo, 1], tint, finish);
    }
  }
  const startIn = g.clearance * 0.5 + g.intakeTravel,
    startEx = g.clearance * 0.5 + g.exhaustTravel;
  const end = g.clearance * 0.5 + c.stroke;
  const a = R + wall;
  band('chamber', 'block', -startIn, startEx, R, a, tint, 'honed');
  for (const side of [-1, 1]) {
    const intake = side < 0,
      start = intake ? startIn : startEx;
    const key = intake ? 'intake' : 'exhaust';
    band(
      key + '-bridges',
      'valves',
      intake ? -end : start,
      intake ? -start : end,
      R,
      a,
      steel,
      'machined',
      true,
    );
    band(key + '-sleeve', 'block', intake ? -height : end, intake ? -end : height, R, a, tint, 'honed');
    for (const [i, y] of [start - 0.7, end + 0.7, height - 1].entries()) {
      band(
        key + '-seat' + i,
        'block',
        side * y - 0.6,
        side * y + 0.6,
        a - 0.18,
        a + 1.38,
        i === 1 ? gold : steel,
        'turned',
      );
    }
    // Coolant jacket tie bars register the neighbouring cylinders.
    for (const sidewall of [front, back]) {
      const sign = sidewall === front ? 1 : -1;
      const z = sign * (a + 0.13 * R),
        y = side * (end + start) * 0.5;
      const collar = node(sidewall, intake ? 'induction' : 'exhaust');
      box(
        collar,
        [0, y, z],
        [w + 0.08 * R, end - start + 0.28 * R, 0.328 * R],
        intake ? blue : bronze,
        'cast',
        O,
        0.048 * R,
      );
      for (const dir of [-1, 1]) {
        box(
          collar,
          [0, y + dir * ((end - start) * 0.5 + 0.104 * R), z + sign * 0.147 * R],
          [w + 0.071 * R, 0.04 * R, 0.06 * R],
          steel,
          'brushed',
        );
      }
      for (let i = 0; i <= xs.length; i++) {
        const x = (i / xs.length - 0.5) * (w - 0.239 * R);
        box(
          sidewall,
          [x, 0, sign * (R + 0.14 * R)],
          [0.16 * R, 2 * height, 0.22 * R],
          tint,
          'cast',
          O,
          0.037 * R,
        );
        cyl(collar, [x, y, z + sign * 0.196 * R], R * 0.094, R * 0.118, iron, 'cast', Z, 16);
        bolt(collar, [x, y, z + sign * 0.275 * R], 0.067 * R, sign === 1 ? Z : [-half, 0, 0]);
        cyl(sidewall, [x, side * (height - 0.112 * R), z], 0.138 * R, 0.229 * R, iron, 'forged', O, 16);
        bolt(sidewall, [x, side * (height + 0.034 * R), z], 0.088 * R, side === 1 ? O : [pi, 0, 0]);
      }
      for (let k = 0; k < 3; k++) {
        box(
          sidewall,
          [0, side * (height - 0.12 * R - 0.164 * k * R), z],
          [w, 0.092 * R, 0.38 * R],
          k === 1 ? dark : tint,
          'cast',
          O,
          0.029 * R,
        );
      }
    }
    for (const x of xs) {
      const collar = node(back, intake ? 'induction' : 'exhaust');
      const y = (side * (start + end)) / 2;
      cyl(
        collar,
        [x, y, -plenum * 0.65],
        min(0.327 * R, 0.44 * (end - start) + 0.14 * R),
        0.71 * plenum,
        tint,
        'cast',
        Z,
        22,
      );
      ring(collar, [x, y, -plenum * 0.839], 0.298 * R, 0.032 * R, steel, 'machined', Z);
    }
  }
  // A pair of radial injectors replaces the cylinder head and spark-plug well.
  for (const [i, x] of xs.entries()) {
    for (const sign of [-1, 1]) {
      const side = node(back, 'induction', i + 1, [x, 0, 0], [0, sign * 0.434, 0]);
      side.userData.kit = 'fuel';
      cyl(side, [0, 0, -R * 1.367], 0.155 * R, R * 0.571, iron, 'cast', Z, 20);
      cyl(side, [0, 0, -R * 1.504], 0.111 * R, R * 0.33, gold, 'turned', Z, 6);
      cyl(side, [0, 0, -R * 1.235], 0.06 * R, R * 0.512, steel, 'turned', Z, 16);
      cyl(side, [0, 0, -R * 1.723], 0.096 * R, R * 0.172, black, 'rubber', Z, 16);
    }
    const cover = node(front, 'block', i + 1, [x, 0, a + 0.05 * R]);
    box(cover, O, [0.81 * g.pitch, min(startIn, startEx) * 1.36, 0.224 * R], tint, 'cast', O, 0.106 * R);
    cyl(cover, [0, 0, 0.147 * R], 0.326 * R, 0.164 * R, iron, 'cast', Z);
    cyl(cover, [0, 0, 0.212 * R], 0.239 * R, 0.062 * R, gold, 'turned', Z);
    for (const dir of [-1, 1]) bolt(cover, [dir * 0.301 * g.pitch, 0, 0.132 * R], 0.097 * R, Z);
  }
  cyl(back, [0, 0, -R * 1.671], 0.108 * R, w + R * 0.5, steel, 'brushed', X, 20);
  let last;
  cuts.push((v) => {
    const cut = v.mode === 'cutaway' ? v.cut : 0;
    core.visible = v.mode !== 'internals';
    front.visible = cut < 0.03;
    back.visible = cut < 0.952;
    core.position.z = -v.explode * 5.36 * R;
    if (cut === last) return;
    last = cut;
    const opening = pi * min(0.992, cut);
    for (const { geometry, items, inner, outer, ports } of shapes.values()) {
      const generated = linerProfile(inner, outer, opening, ports);
      for (const section of items) section.visible = !!generated;
      if (!generated) continue;
      geometry.dispose();
      geometry.copy(generated);
      generated.dispose();
    }
  });
}

// Four equal centre distances bridge the two crank axes. Even tooth count
// puts an idler valley opposite every driven peak at shaft angle zero.
function synchronizer(s, w, D, R) {
  const { node, cyl, emit, ring, bolt, box } = s;
  const pitch = D * 0.25,
    n = 24,
    scale = pitch / n;
  const halfDepth = min(0.18 * R, pitch * 0.18);
  const x = w / 2 + R * 0.46 + halfDepth;
  const carrier = node(s.root, 'crank', null, [x, 0, 0]);
  const backing = node(carrier);
  box(backing, [-halfDepth - 0.165 * R, 0, 0], [0.283 * R, 2 * D, 1.246 * R], iron, 'cast', O, 0.118 * R);
  for (let i = -2; i <= 2; i++) {
    const idler = i % 2 !== 0;
    const y = i * D * 0.5;
    const wheel = node(carrier, 'crank', null, [0, y, 0]);
    const color = idler ? '#bf965c' : steel;
    emit(
      wheel,
      'opposed-drive',
      () => cutTeeth(n, 0),
      O,
      [scale, halfDepth / halfFace, scale],
      color,
      'machined',
      X,
    );
    emit(
      wheel,
      'opposed-web',
      () => {
        const p = new T.Shape();
        p.absarc(0, 0, pitch * 0.877, 0, tau, false);
        for (let k = 0; k < 6; k++) {
          const t = (k * tau) / 6;
          const hole = new T.Path();
          hole.absarc(pitch * 0.585 * cos(t), pitch * 0.585 * sin(t), pitch * 0.163, 0, tau, true);
          p.holes.push(hole);
        }
        return new T.ExtrudeGeometry(p, {
          depth: halfDepth * 1.32,
          bevelEnabled: true,
          bevelSegments: 2,
          bevelSize: 0.61,
          bevelThickness: 0.61,
          curveSegments: 12,
        })
          .translate(0, 0, -0.66 * halfDepth)
          .rotateY(half);
      },
      O,
      [1, 1, 1],
      idler ? '#946c3a' : iron,
      'forged',
    );
    ring(wheel, [0.71 * halfDepth, 0, 0], 0.823 * pitch, pitch * 0.023, color, 'polish', X);
    ring(wheel, [0.71 * halfDepth, 0, 0], 0.366 * pitch, pitch * 0.022, steel, 'polish', X);
    cyl(wheel, O, 0.322 * pitch, halfDepth * 2.14, color, 'turned', X, 36);
    cyl(wheel, [halfDepth * 1.037, 0, 0], pitch * 0.232, halfDepth * 0.267, dark, 'turned', X, 28);
    bolt(wheel, [halfDepth * 1.1, 0, 0], pitch * 0.153, X);
    cyl(
      wheel,
      [halfDepth * 0.733, pitch * 0.802, 0],
      pitch * 0.051,
      0.72,
      i === 2 ? red : gold,
      'enamel',
      X,
      14,
    );
    cyl(backing, [-0.32 * R - halfDepth, y, 0], pitch * 0.27, 0.53 * R, steel, 'machined', X, 32);
    s.poses.push((deg) => {
      wheel.rotation.x = idler ? pi / n - deg * rad : deg * rad;
    });
  }
  s.cuts.push((v) => {
    carrier.position.x = x + v.explode * R * 4.1;
    backing.visible = v.mode !== 'internals';
  });
  return x;
}

function crankHousings(s, c, g, xs, D, height) {
  const { root, node, box, cyl, ring, bolt } = s;
  const R = c.bore * 0.5,
    w = xs.length * g.pitch;
  const sweep = c.stroke * 0.5 + 1.32 * min(0.31 * c.stroke, 0.62 * R, 0.5 * c.journal) + 0.32 * R;
  const depth = max(1.35 * R, sweep + 0.16 * R);
  for (const side of [-1, 1]) {
    const base = node(root, 'block', null, [0, D * side, 0], [side === 1 ? pi : 0, 0, 0]);
    const shell = node(base),
      cap = node(base);
    const support = D - height;
    for (const direction of [-1, 1]) {
      const cheek = node(shell);
      const wall = direction * depth;
      bearingWebs(s, cheek, c, w, depth, -sweep, support, xs.length, direction);
      for (const end of [-1, 1]) {
        const centre = node(cheek, null, null, [end * (w / 2 + 0.079 * R), 0, wall * 0.5]);
        box(
          centre,
          [0, (support - sweep) / 2, 0],
          [0.162 * R, support + sweep, depth],
          iron,
          'cast',
          O,
          0.044 * R,
        );
        for (const y of [support * 0.81, 0, -sweep * 0.82])
          bolt(centre, [end * 0.101 * R, y, 0.302 * wall], 0.087 * R, end > 0 ? X : [0, 0, half]);
      }
      box(cheek, [0, support, wall * 0.739], [w, 0.14 * R, 0.644 * depth], iron, 'cast', O, 0.045 * R);
      s.cuts.push((v) => {
        cheek.visible = !(v.mode === 'cutaway' && v.cut > 0.036 && direction * side < 0);
        cheek.position.z = direction * v.explode * R * 3.482;
      });
    }
    if (side < 0) {
      sump(s, cap, R, -sweep, w, depth, xs.length);
      const fly = node(base, 'crank');
      flywheel(s, fly, sweep + R * 0.39, c.flywheel);
      s.cuts.push((v) => fly.position.set(-w * 0.5 - R * (0.48 + 3 * v.explode), -R * 2.84 * v.explode, 0));
    } else {
      // The upper crank has a ribbed service cover, not a second oil pan.
      box(
        cap,
        [0, -sweep - 0.087 * R, 0],
        [w + 0.354 * R, 0.193 * R, 2.046 * depth],
        dark,
        'gasket',
        O,
        0.048 * R,
      );
      box(
        cap,
        [0, -sweep - 0.164 * R, 0],
        [w + 0.325 * R, 0.175 * R, 2.04 * depth],
        red,
        'enamel',
        O,
        0.073 * R,
      );
      box(
        cap,
        [0, -sweep - 0.283 * R, 0],
        [w + 0.12 * R, 0.407 * R, 1.735 * depth],
        red,
        'enamel',
        O,
        0.175 * R,
      );
      for (let k = -3; k <= 3; k++)
        box(
          cap,
          [0, -sweep - 0.492 * R, k * 0.173 * depth],
          [w - 0.242 * R, R * 0.075, 0.072 * R],
          k === 0 ? iron : steel,
          'turned',
          O,
          R * 0.022,
        );
      for (const x of xs)
        for (const j of [-1, 1]) bolt(cap, [x, -sweep - 0.249 * R, j * 0.921 * depth], 0.084 * R, [pi, 0, 0]);
      const x = -w * 0.5 + 0.61 * R,
        z = -0.537 * depth;
      cyl(cap, [x, -sweep - 0.572 * R, z], 0.331 * R, 0.23 * R, dark, 'rubber', O, 14);
      ring(cap, [x, -sweep - 0.672 * R, z], 0.236 * R, 0.026 * R, gold, 'polish');
    }
    const stub = node(base, 'crank');
    for (const sign of [-1, 1]) {
      cyl(stub, [sign * (w * 0.5 + 0.174 * R), 0, 0], R * 0.415, 0.493 * R, steel, 'turned', X);
      ring(stub, [sign * (w * 0.5 + 0.214 * R), 0, 0], R * 0.386, 0.052 * R, gold, 'polish', X);
    }
    s.cuts.push((v) => {
      shell.visible = cap.visible = v.mode !== 'internals';
      cap.position.y = -v.explode * R * 5.19;
      stub.position.y = -v.explode * R * 2.84;
    });
  }
}

function induction(s, c, g, D, plenum, w, timingX, turbo, belt) {
  const { node, cyl, ring, tube, box, bolt } = s;
  const R = c.bore * 0.5;
  const end = c.stroke + g.clearance * 0.5;
  const inY = -(end + g.clearance * 0.5 + g.intakeTravel) / 2;
  const outY = (end + g.clearance * 0.5 + g.exhaustTravel) / 2;
  const throttle = min(c.throttle * 0.5, R * 0.784),
    header = min(0.67 * R, c.pipe * 0.5);
  const hot = node(s.root, 'exhaust');
  const cold = node(s.root, 'induction');
  for (const [part, y, r, color] of [
    [cold, inY, throttle, blue],
    [hot, outY, header, bronze],
  ]) {
    const width = w + R * 0.795;
    cyl(part, [0, y, -plenum], r, width, color, 'cast', X, 36);
    for (const side of [-1, 1]) {
      const x = side * (width / 2);
      cyl(part, [x, y, -plenum], 0.94 * r, 0.24 * r, iron, 'forged', X, 24);
      ring(part, [x, y, -plenum], r, 0.081 * r, steel, 'polish', X);
      cyl(part, [x + side * 0.129 * r, y, -plenum], 0.81 * r, 0.02 * r, black, 'satin', X, 24);
      for (let i = 0; i < 6; i++) {
        const a = (i * pi) / 3;
        bolt(
          part,
          [x + side * 0.091 * r, y + 0.912 * r * sin(a), -plenum + 0.912 * r * cos(a)],
          r * 0.101,
          side > 0 ? X : [0, 0, half],
        );
      }
    }
  }
  // Fuel and air hardware live behind the ports so the running liner
  // section remains readable even during the scavenging interval.
  const count = turboCount(c);
  if (count) {
    const span = max(w / count, c.compressor * 2.42);
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) * 0.5) * span;
      const y = outY + R * 1.205;
      const z = -plenum - 0.68 * R - c.compressor;
      turbo(s, c, hot, [x, y, z], [0, pi, 0]);
      const x0 = min(w * 0.45, max(-w * 0.45, x));
      tube(
        hot,
        [
          [x0, outY, -plenum],
          [x, outY, -plenum - 0.53 * R],
          [x, y - 0.51 * R, z + 55],
          [x, y, z + 55],
        ],
        0.43 * header,
        bronze,
        'brushed',
      );
      tube(
        cold,
        [
          [x0, inY, -plenum],
          [x, inY, z],
          [x - c.compressor, y - 0.995 * R, z],
          [x - c.compressor, y - 0.53 * c.compressor, z],
        ],
        0.398 * throttle,
        steel,
        'machined',
      );
    }
  } else if (c.aspiration === 'Supercharger') {
    // Reuse the accessory drive at the lower shaft. The belt input is
    // measured from that shaft while the plenum remains at the intake.
    const driveLength = min(0.861 * w, max(0.546 * w, 260 * Math.cbrt(c.blowerSize / 1.35)));
    const size =
      c.blower === 'Centrifugal' ? c.compressor / 2 : sqrt((c.blowerSize * 1e6) / (driveLength * 3.43));
    const stack = max(plenum + R, (1.68 * R + 2.19 * size) / 0.729);
    cyl(cold, [0, inY, -(stack + plenum) / 2], throttle * 0.64, stack - plenum, steel, 'cast', Z, 28);
    ring(cold, [0, inY, -stack], throttle * 0.622, throttle * 0.082, gold, 'turned', Z);
    driveBlower(
      s,
      c,
      {
        ...g,
        deck: inY + D - R * 1.194,
        clearance: 0,
        positions: [{ x: 0, y: -D, z: 0, shaft: 0, tilt: 0 }],
      },
      w,
      stack,
      throttle,
      timingX,
      belt,
    );
  } else {
    const x = -w / 2 - 0.48 * R;
    const pump = node(cold, null, null, [x, inY, -plenum]);
    cyl(pump, O, throttle * 1.49, throttle, iron, 'cast', X);
    for (let j = 0; j < 7; j++)
      ring(pump, [(j - 3) * 0.113 * throttle, 0, 0], 1.48 * throttle, 0.047 * throttle, steel, 'turned', X);
    cyl(pump, [-0.667 * throttle, 0, 0], 0.849 * throttle, 0.574 * throttle, steel, 'turned', X);
    cyl(pump, [-0.973 * throttle, 0, 0], 0.699 * throttle, 0.06 * throttle, black, 'satin', X);
    box(
      pump,
      [0, throttle * 1.28, 0],
      [throttle * 0.62, throttle * 0.637, throttle * 0.981],
      dark,
      'rubber',
      O,
      2,
    );
  }
  s.cuts.push((v) => {
    hot.visible = cold.visible = v.mode !== 'internals';
    hot.position.z = cold.position.z = -v.explode * R * 6.07;
    hot.position.x = -v.explode * R * 2.25;
    cold.position.x = v.explode * R * 2.25;
  });
}

export function makeOpposed(s, c, g, sample, joint, mapColor, turbo, belt) {
  const D = g.deck + g.clearance * 0.5;
  const R = c.bore * 0.5,
    w = g.pitch * c.cylinders;
  const height = g.clearance * 0.5 + c.stroke + g.crownHeight + 0.356 * R;
  const plenum = 2.69 * R;
  const xs = g.phases.map((_, i) => g.pitch * ((c.cylinders - 1) * 0.5 - i));
  const units = xs.map((x, i) => powerUnit(s, c, g, x, i + 1, D, joint, mapColor));
  liners(s, c, g, xs, height, plenum);
  crankHousings(s, c, g, xs, D, height);
  const timingX = synchronizer(s, w, D, R);
  induction(s, c, g, D, plenum, w, timingX, turbo, belt);
  const guides = s.node(s.root, 'crank');
  for (const x of xs)
    for (let k = -15; k <= 15; k++)
      s.cyl(guides, [x, k * D * 0.086, 0], 0.693, D * 0.041, 'white', 'guide', O, 6);
  s.cuts.push((v) => (guides.visible = v.explode > 0.03));
  return (deg, cfg, point, view) => {
    for (let i = 0; i < units.length; i++) {
      const angle = (((deg - g.phases[i]) % 360) + 360) % 360;
      units[i](angle, sample(cfg, point, angle), view);
    }
  };
}
