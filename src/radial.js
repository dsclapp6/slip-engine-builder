// Axis +X follows the common output shaft. The spoke and offset of each bank
// come from the same family geometry as the throws and balance calculations.
import * as T from 'three';
import { oilFilter } from './castings.js';

const { PI: pi, sin, cos, min, max } = Math;
const half = pi / 2,
  tau = 2 * pi;
const X = [0, 0, -half],
  AX = [0, 0, half],
  zero = [0, 0, 0];
const alloy = '#a4a8ab',
  iron = '#63676b',
  dark = '#343940',
  jet = '#15181b',
  bright = '#e6e4dd',
  amber = '#c58945';

function lathe(s, parent, name, contour, color, finish, segments = 84) {
  s.emit(
    parent,
    'radial-' + name + '-' + contour,
    () => {
      const path = contour.map(([radius, axis]) => new T.Vector2(radius, axis));
      path.push(path[0]);
      return new T.LatheGeometry(path, segments);
    },
    zero,
    [1, 1, 1],
    color,
    finish,
    X,
  );
}

export function radialCase(s, c, g, w, base, timingX) {
  const { node, root, box, cyl, ring, bolt, cuts, poses } = s;
  const boreRadius = c.bore / 2;
  const r = max(base, c.stroke / 2 + min(c.stroke * 0.375, boreRadius * 0.73, c.journal * 0.6) * 1.26 + 4);
  const span = w * 0.5 + Math.abs(g.positions[0].x);
  const outer = node(root, 'block');
  const front = node(root, 'block', null, [span, 0, 0]);
  const rear = node(root, 'block', null, [-span, 0, 0], [0, pi, 0]);
  const shaft = node(root, 'crank');
  const paint =
    { Aluminium: '#868c8e', Iron: '#45474a', Magnesium: '#acaea7', CGI: '#575b55' }[c.block] || iron;
  // Hollow ring with drafted end lands and a flange at each axial split line.
  lathe(
    s,
    outer,
    'body',
    [
      [r * 0.904, -span],
      [r * 0.984, -span],
      [r * 0.997, -span + 0.023 * r],
      [r, span - 0.023 * r],
      [r * 0.984, span],
      [r * 0.904, span],
    ],
    paint,
    'cast',
  );
  for (let row = 0; row <= c.cylinders / g.banks; row++) {
    const x = (row - c.cylinders / g.banks / 2) * g.pitch;
    lathe(
      s,
      outer,
      'web',
      [
        [0.902 * r, x - 0.035 * r],
        [1.026 * r, x - 0.035 * r],
        [1.026 * r, x + 0.035 * r],
        [0.902 * r, x + 0.035 * r],
      ],
      paint,
      'cast',
      64,
    );
    ring(outer, [x, 0, 0], 1.025 * r, 0.014 * r, iron, 'satin', X);
  }
  for (let i = 0; i < g.positions.length; i++) {
    const axis = g.positions[i];
    const root = node(outer, null, null, [axis.x, 0, 0], [axis.tilt, 0, 0]);
    const pitchAngle = c.layout === 'Fan' ? (c.angle * pi) / (180 * (g.banks - 1)) : tau / g.banks;
    const pad = min(boreRadius * 1.147, max(0.18 * boreRadius, r * sin(0.5 * pitchAngle) * 0.938));
    for (let row = 0; row < c.cylinders / g.banks; row++) {
      const x = (row - (c.cylinders / g.banks - 1) / 2) * g.pitch;
      const id = (c.cylinders / g.banks - 1 - row) * g.banks + i + 1;
      const foot = node(root, 'block', id, [x, 0, 0]);
      const width = min(g.pitch * 0.967, c.bore + 2 * c.wall + 2);
      box(
        foot,
        [0, 0.889 * r, 0],
        [width, 0.296 * r, 2 * pad],
        paint,
        'cast',
        zero,
        min(0.118 * r, 0.27 * pad),
      );
      box(
        foot,
        [0, 1.022 * r, 0],
        [width, 0.072 * r, 1.996 * pad],
        dark,
        'gasket',
        zero,
        min(0.026 * r, 0.135 * pad),
      );
      for (const sign of [-1, 1]) {
        for (const end of [-1, 1])
          bolt(foot, [end * width * 0.396, r * 1.069, sign * 0.764 * pad], min(r * 0.043, pad * 0.124), zero);
      }
    }
  }
  // Cast nose and rear gear case split on their machined sealing flanges.
  const studCount = max(10, g.banks * 2);
  for (const face of [front, rear]) {
    const nose = face === front;
    lathe(
      s,
      face,
      'flange',
      [
        [0.27 * r, -0.016 * r],
        [1.03 * r, -0.016 * r],
        [1.054 * r, 0.018 * r],
        [1.054 * r, 0.067 * r],
        [1.027 * r, 0.082 * r],
        [0.27 * r, 0.082 * r],
      ],
      paint,
      'cast',
    );
    ring(face, [0.009 * r, 0, 0], r * 1.047, 0.014 * r, dark, 'gasket', X);
    lathe(
      s,
      face,
      nose ? 'nose' : 'rear',
      [
        [0.218 * r, 0.062 * r],
        [0.917 * r, 0.062 * r],
        [0.886 * r, 0.122 * r],
        [0.849 * r, 0.142 * r],
        [0.805 * r, 0.161 * r],
        [0.696 * r, 0.256 * r],
        [0.59 * r, 0.303 * r],
        [0.44 * r, 0.337 * r],
        [0.378 * r, 0.366 * r],
        [0.343 * r, 0.42 * r],
        [0.224 * r, 0.42 * r],
      ],
      nose ? '#858b8b' : iron,
      'cast',
    );
    for (let i = 0; i < studCount; i++) {
      const a = (tau * (i + 0.5)) / studCount;
      const o = node(face, null, null, zero, [a, 0, 0]);
      cyl(o, [0.089 * r, 0.963 * r, 0], 0.067 * r, 0.064 * r, alloy, 'turned', X, 16);
      bolt(o, [0.13 * r, 0.963 * r, 0], 0.039 * r, X);
      if (i % 2 === 0) {
        box(
          o,
          [0.247 * r, 0.634 * r, 0],
          [0.105 * r, 0.561 * r, 0.058 * r],
          paint,
          'cast',
          [0, 0, 0.432],
          0.021 * r,
        );
        cyl(o, [0.339 * r, 0.556 * r, 0], 0.092 * r, 0.109 * r, paint, 'cast', X, 24, 0.831);
        bolt(o, [0.404 * r, 0.556 * r, 0], 0.051 * r, X);
      }
    }
    ring(face, [0.142 * r, 0, 0], 0.848 * r, 0.019 * r, alloy, 'turned', X);
    ring(face, [0.411 * r, 0, 0], 0.324 * r, 0.027 * r, bright, 'turned', X);
    cyl(face, [0.428 * r, 0, 0], 0.296 * r, 0.052 * r, jet, 'gasket', X, 48);
    ring(face, [0.449 * r, 0, 0], 0.253 * r, 0.013 * r, amber, 'turned', X);
  }
  const filter = node(front, null, null, [0.25 * r, -0.718 * r, 0], [0, pi / 2, 0]);
  oilFilter(s, filter, 0.243 * r, 0.144 * r, paint);
  const neck = span + 0.492 * r;
  cyl(shaft, zero, 0.229 * r, neck * 2, alloy, 'turned', X, 48);
  const plate = node(shaft, null, null, [neck, 0, 0]);
  lathe(
    s,
    plate,
    'plate',
    [
      [0.143 * r, -0.046 * r],
      [0.383 * r, -0.046 * r],
      [0.418 * r, -0.016 * r],
      [0.418 * r, 0.032 * r],
      [0.393 * r, 0.055 * r],
      [0.143 * r, 0.055 * r],
    ],
    alloy,
    'turned',
  );
  cyl(plate, [0.053 * r, 0, 0], 0.181 * r, 0.175 * r, iron, 'turned', X, 48);
  cyl(plate, [0.153 * r, 0, 0], 0.154 * r, 0.119 * r, alloy, 'machined', X, 12);
  cyl(plate, [0.214 * r, 0, 0], 0.118 * r, 0.043 * r, jet, 'rubber', X, 36);
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8;
    cyl(
      plate,
      [0.056 * r, 0.318 * r * cos(a), 0.318 * r * sin(a)],
      0.047 * r,
      0.004 * r,
      jet,
      'gasket',
      X,
      16,
    );
    ring(
      plate,
      [0.058 * r, 0.318 * r * cos(a), 0.318 * r * sin(a)],
      0.054 * r,
      0.009 * r,
      bright,
      'turned',
      X,
    );
  }
  const rearDisc = node(shaft, null, null, [-neck, 0, 0]);
  const thick = 0.066 * r + 0.425 * c.flywheel;
  cyl(rearDisc, zero, 0.815 * r, thick, iron, 'turned', X, 64);
  ring(rearDisc, [-thick * 0.5, 0, 0], 0.752 * r, 0.026 * r, bright, 'turned', X);
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8;
    bolt(rearDisc, [-thick * 0.56, 0.315 * r * cos(a), 0.315 * r * sin(a)], 0.057 * r, AX);
  }
  poses.push((deg) => {
    shaft.rotation.x = (deg * pi) / 180;
  });
  cuts.push((v) => {
    outer.visible = front.visible = rear.visible = v.mode !== 'internals';
    const cut = v.mode === 'cutaway' && v.cut > 0.055;
    if (cut) outer.visible = front.visible = false;
    front.position.x = span + v.explode * r * 1.243;
    rear.position.x = -span - v.explode * r * 1.243;
    plate.position.x = neck + v.explode * r * 1.78;
    rearDisc.position.x = -neck - v.explode * r * 1.78;
    outer.position.x = -r * 0.581 * v.explode;
  });
}

// Each overhead bank is driven through an enclosed bevel tower. An idler
// between the two DOHC gears keeps their shafts rotating in the same direction.
export function towerDrive(s, c, g, bank, wheels, w, x, height, camRate) {
  const { node, cyl, ring, bolt, box, cuts, poses } = s;
  const r = c.bore / 2,
    dual = c.cam === 'DOHC';
  const base = max(g.deck - c.stroke - g.crownHeight - r * 0.77, 0.5 * r);
  const foot = max(base, c.stroke / 2 + min(c.stroke * 0.375, r * 0.73, c.journal * 0.6) * 1.26 + 4);
  const low = 0.748 * foot,
    high = height - r * 0.216;
  const column = node(bank, 'valves', null, [x, 0, 0]);
  const casework = node(column);
  const drive = node(column);
  cyl(drive, [0, (high + low) * 0.5, 0], r * 0.096, high - low, bright, 'turned', zero, 20);
  box(drive, [0, high - r * 0.392, r * 0.093], [r * 0.039, r * 0.45, r * 0.016], amber, 'anodized');
  cyl(casework, [0, (high + low) * 0.5, 0], r * 0.127, high - low, alloy, 'polish', zero, 24);
  const end = node(wheels, null, null, [x, height, 0]);
  const cap = node(end);
  for (const sign of [-1, 1]) {
    const y = sign < 0 ? low : high;
    cyl(casework, [0, y, 0], r * 0.199, 0.342 * r, iron, 'cast', zero, 24);
    ring(casework, [0, y - sign * 0.166 * r, 0], 0.17 * r, 0.036 * r, jet, 'gasket');
    cyl(casework, [0, y - sign * 0.14 * r, 0], 0.17 * r, 0.12 * r, amber, 'anodized', zero, 6);
    const run = max(0.01, x - w / 2);
    cyl(casework, [-min(run * 0.5, foot * 0.088), y, 0], 0.187 * r, min(run, foot * 0.174), dark, 'cast', X);
  }
  const radius = dual ? 0.211 * r : 0.372 * r;
  const front = max(0.099 * r, x - w * 0.5);
  for (const k of dual ? [-1, 0, 1] : [0]) {
    const z = k * r * 0.422;
    const actual = k !== 0 || !dual;
    const gear = node(end, null, null, [0, 0, z]);
    const ratio = actual ? camRate : -camRate;
    const teeth = dual ? 16 : 24;
    cyl(gear, zero, radius * 0.924, 0.128 * r, actual ? alloy : iron, 'turned', X, 28);
    cyl(gear, [r * 0.044, 0, 0], radius * 0.706, 0.062 * r, dark, 'satin', X, 24);
    ring(gear, [r * 0.08, 0, 0], radius * 0.53, radius * 0.044, amber, 'turned', X);
    bolt(gear, [r * 0.098, 0, 0], r * 0.081, X);
    for (let i = 0; i < teeth; i++) {
      const a = (tau * i) / teeth;
      box(
        gear,
        [0, 0.962 * radius * cos(a), 0.962 * radius * sin(a)],
        [0.126 * r, 0.214 * radius, 0.168 * radius],
        actual ? alloy : amber,
        'machined',
        [a, 0, 0],
      );
    }
    box(gear, [0.079 * r, 0.76 * radius, 0], [0.028 * r, 0.231 * radius, 0.063 * r], amber, 'enamel');
    poses.push((deg) => {
      gear.rotation.x = (ratio * deg * pi) / 180 + (actual ? 0 : pi / teeth);
    });
    cyl(cap, [(0.169 * r - front) * 0.5, 0, z], radius * 1.16, front + 0.17 * r, iron, 'cast', X);
    cyl(cap, [0.168 * r, 0, z], radius * 1.148, 0.035 * r, dark, 'gasket', X);
    cyl(cap, [0.222 * r, 0, z], radius * 1.15, 0.085 * r, alloy, 'cast', X, 32, 0.85);
    ring(cap, [0.259 * r, 0, z], radius * 0.763, 0.021 * r, bright, 'turned', X);
    bolt(cap, [0.281 * r, 0, z], 0.075 * r, X);
  }
  poses.push((deg) => {
    drive.rotation.y = (deg * camRate * pi) / 180;
  });
  cuts.push((v) => {
    cap.visible = casework.visible = v.mode === 'assembled' || v.mode === 'exploded';
    column.visible = v.mode !== 'cutaway' || v.cut < 0.26;
    cap.position.x = 1.446 * r * v.explode;
    column.position.x = x + v.explode * 1.504 * r;
    column.position.y = v.explode * 1.969 * r;
  });
}

// A front-to-back section through an annulus. The cylinder, liner and fins
// share one physical plane regardless of their diameters. The inner arc is a
// through-hole until the section plane actually reaches the bore.
function clippedAnnulus(inner, outer, plane, segments) {
  const arc = new T.Shape();
  const end = Math.acos(Math.min(1, Math.max(-0.9999, plane / outer)));
  arc.absarc(0, 0, outer, end, tau - end, false);
  if (plane >= inner) {
    const hole = new T.Path();
    hole.absarc(0, 0, inner, 0, tau, true);
    arc.holes.push(hole);
  } else if (plane > -inner) {
    const start = Math.acos(plane / inner);
    arc.absarc(0, 0, inner, tau - start, start, true);
  }
  arc.closePath();
  const geometry = new T.ExtrudeGeometry(arc, { depth: 1, bevelEnabled: false, curveSegments: segments });
  geometry.clearGroups();
  return geometry.rotateX(-half);
}

export function radialBarrels(s, c, g, bank, xs, base, tint) {
  const { node, emit, cyl, bolt, cuts } = s;
  const r = c.bore * 0.5,
    height = g.deck - base;
  const outer = r + max(1.55, c.wall * 0.786);
  const steel = r + min(1.58, (outer - r) * 0.525);
  const fin = g.pitch * 0.494;
  const root = node(bank, 'block');
  const qty = min(c.cylinders > 24 ? 12 : 19, Math.max(5, Math.floor(height / (0.146 * r))));
  const step = (height - 0.343 * r) / qty;
  const segments = c.cylinders > 24 ? 10 : 20;
  for (let i = 0; i < xs.length; i++) {
    const axis = node(root, 'block', i * g.banks + g.bankIndex + 1, [xs[i], base, 0]);
    function annulus(inner, radius, y, h, tint, finish) {
      const key = 'barrel-' + inner + '-' + radius;
      emit(
        axis,
        key,
        () => {
          // Instanced pieces share the same section buffer across every bank.
          const geo = new T.BufferGeometry();
          let previous;
          cuts.push((view) => {
            const cut = view.mode === 'cutaway' ? view.cut : 0;
            if (cut === previous) return;
            previous = cut;
            const fresh = clippedAnnulus(inner, radius, (1 - 2 * cut) * fin, segments);
            geo.dispose();
            geo.copy(fresh);
            fresh.dispose();
          });
          return geo;
        },
        [0, y, 0],
        [1, h, 1],
        tint,
        finish,
      );
    }
    annulus(r, steel, 0, height - 0.032 * r, alloy, 'honed');
    annulus(
      steel - 0.016,
      outer,
      0.097 * r,
      height - 0.193 * r,
      c.block === 'Iron' ? '#36383a' : '#474e53',
      'cast',
    );
    annulus(steel - 0.016, fin, 0, 0.114 * r, tint, 'cast');
    annulus(steel - 0.016, fin, height - 0.127 * r, 0.095 * r, tint, 'turned');
    annulus(r, fin, height - 0.032 * r, 0.032 * r, '#a57c53', 'turned');
    for (let k = 0; k < qty; k++) {
      annulus(outer - 0.132, fin, 0.163 * r + step * k, step * 0.328, tint, 'cast');
    }
    const rods = node(axis);
    for (const side of [-1, 1]) {
      const z = side * fin * 0.827;
      cyl(rods, [-fin * 0.543, height * 0.5, z], r * 0.042, height, iron, 'satin', zero, 10);
      bolt(rods, [-fin * 0.543, height - 0.073 * r, z], 0.072 * r, zero);
    }
    cuts.push((view) => {
      rods.visible = view.mode !== 'cutaway' || view.cut < 0.77;
    });
  }
  cuts.push((view) => {
    root.visible = view.mode !== 'internals';
    root.position.y = view.explode * r * 0.69;
    root.position.x = -view.explode * r * 3.4;
  });
}
