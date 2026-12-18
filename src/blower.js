// Axial screw and lobe rotors share a shaft datum with the synchronization
// gears. These are illustrative profiles, independent of the charge model.
import * as T from 'three';
const { PI: pi, sin, cos, min, max, sqrt } = Math;
const half = pi * 0.5,
  tau = pi * 2;
const X = [0, 0, -half],
  reverse = [0, 0, half],
  zero = [0, 0, 0];
const bright = '#e0e2e2',
  steel = '#a1a9af',
  grey = '#747c80',
  dark = '#383d42',
  black = '#121518',
  gold = '#bd8954',
  red = '#bd2a19';

function lathe(s, parent, id, profile, tint, finish) {
  s.emit(
    parent,
    'charger-lathe-' + id,
    () => {
      const points = profile.map(([r, x]) => new T.Vector2(r, x));
      points.push(points[0]);
      return new T.LatheGeometry(points, 64);
    },
    zero,
    [1, 1, 1],
    tint,
    finish,
    X,
  );
}

function lobes(s, o, side, r, L, screw) {
  const n = screw ? 4 : 3,
    twist = -side * (screw ? 1.347 * pi : pi * 0.25);
  const phase = side === 1 ? pi / n : 0;
  const samples = n * 22,
    rows = screw ? 74 : 22;
  const outline = (t, a, scale = 1) => {
    const wave = cos(a * n);
    const k = screw ? wave + 0.153 * side * (wave * wave - 1) : wave;
    const angle = a + twist * t + phase;
    const radius = (0.801 + (screw ? 0.161 : 0.171) * k) * r * scale;
    return [L * t, radius * cos(angle), radius * sin(angle)];
  };
  s.emit(
    o,
    'blower-rotor-' + side,
    () => {
      const pts = [],
        indices = [];
      const rings = [
        [-0.5, 0.958],
        [-0.498, 0.987],
      ];
      for (let j = 0; j <= rows; j++) rings.push([0.985 * (j / rows - 0.5), 1]);
      rings.push([0.498, 0.987], [0.5, 0.958]);
      for (const [t, scale] of rings)
        for (let k = 0; k < samples; k++) pts.push(...outline(t, (tau * k) / samples, scale));
      for (let j = 0; j < rings.length - 1; j++)
        for (let k = 0; k < samples; k++) {
          const a = j * samples + k,
            b = j * samples + ((k + 1) % samples);
          indices.push(a, b, b + samples, a, b + samples, a + samples);
        }
      for (const end of [0, rings.length - 1]) {
        const i = pts.length / 3;
        pts.push(end ? L / 2 : -L / 2, 0, 0, ...pts.slice(end * samples * 3, (end + 1) * samples * 3));
        for (let k = 0; k < samples; k++) {
          const a = i + 1 + k,
            b = i + 1 + ((k + 1) % samples);
          if (end) indices.push(i, a, b);
          else indices.push(i, b, a);
        }
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
      g.setIndex(indices);
      g.computeVertexNormals();
      return g;
    },
    zero,
    [1, 1, 1],
    side === 1 ? '#b59b7d' : '#bac1c5',
    side === 1 ? 'anodized' : 'turned',
  );
  for (let k = 0; k < n; k++) {
    const line = Array.from({ length: rows + 1 }, (_, j) => outline(0.984 * (j / rows - 0.5), (tau * k) / n));
    s.tube(o, line, 0.012 * r, side === 1 ? gold : bright, 'machined', rows, 6);
  }
}

// One continuous bore around the intersection of both cylinders. Each half
// exposes its inner and outer lip along the split line.
function casing(s, parent, r, L, side, d) {
  const ro = 1.119 * r,
    ri = 0.994 * r,
    theta = Math.asin(d / ri);
  const o = s.node(parent, null, null, zero, [side === 1 ? 0 : pi, 0, 0]);
  s.emit(
    o,
    'blower-shell',
    () => {
      const profile = new T.Shape();
      profile.moveTo(-d - ro, 0);
      profile.absarc(-d, 0, ro, pi, half, true);
      profile.lineTo(d, ro);
      profile.absarc(d, 0, ro, half, 0, true);
      profile.lineTo(d + ri, 0);
      profile.absarc(d, 0, ri, 0, half + theta, false);
      profile.absarc(-d, 0, ri, half - theta, pi, false);
      profile.closePath();
      const geometry = new T.ExtrudeGeometry(profile, { depth: L, bevelEnabled: false, curveSegments: 24 });
      geometry.clearGroups();
      return geometry.translate(0, 0, -L / 2).rotateY(half);
    },
    zero,
    [1, 1, 1],
    grey,
    'cast',
  );
  for (const k of [-1, 1]) {
    s.box(
      o,
      [0, r * 0.056, k * 1.926 * r],
      [L + 0.04 * r, r * 0.113, 0.307 * r],
      steel,
      'cast',
      zero,
      0.035 * r,
    );
    for (let i = -2; i <= 2; i++) {
      const x = i * 0.208 * L;
      s.cyl(o, [x, 0.132 * r, k * 1.986 * r], 0.115 * r, 0.192 * r, grey, 'cast', zero, 18);
      s.bolt(o, [x, 0.248 * r, k * 1.986 * r], 0.064 * r, zero);
    }
    for (let i = -2; i <= 2; i++) {
      const x = i * 0.193 * L;
      s.box(
        o,
        [x, 1.001 * r, k * 1.08 * r],
        [0.075 * r, 0.49 * r, 0.632 * r],
        alloyTint,
        'cast',
        [k * 0.419, 0, 0],
        0.033 * r,
      );
    }
  }
  s.box(o, [0, 1.13 * r, 0], [L * 0.737, 0.133 * r, 1.414 * r], dark, 'gasket', zero, 0.054 * r);
  s.box(o, [0, 1.231 * r, 0], [L * 0.754, 0.182 * r, 1.49 * r], grey, 'cast', zero, 0.072 * r);
  if (side > 0) {
    for (let i = -2; i <= 2; i++)
      s.box(
        o,
        [0, 1.336 * r, i * 0.193 * r],
        [L * 0.69, 0.055 * r, 0.083 * r],
        bright,
        'brushed',
        zero,
        0.019 * r,
      );
    for (const k of [-1, 1])
      for (let i = -1; i <= 1; i++) s.bolt(o, [i * 0.327 * L, 1.337 * r, k * 0.617 * r], 0.067 * r, zero);
  }
}

function timingGear(s, parent, r, side) {
  const { node, box, cyl, ring, bolt } = s;
  const g = node(parent, null, null, zero, [side === 1 ? pi / 28 : 0, 0, 0]);
  cyl(g, zero, 0.931 * r, 0.232 * r, steel, 'turned', X, 56);
  for (let k = 0; k < 28; k++) {
    const a = (k * tau) / 28;
    box(
      g,
      [0, 0.992 * r * cos(a), 0.992 * r * sin(a)],
      [0.241 * r, 0.148 * r, 0.101 * r],
      bright,
      'machined',
      [a, 0, 0],
    );
  }
  cyl(g, [0.119 * r, 0, 0], 0.746 * r, 0.044 * r, dark, 'satin', X, 44);
  ring(g, [0.137 * r, 0, 0], 0.787 * r, 0.044 * r, bright, 'turned', X);
  cyl(g, [0.147 * r, 0, 0], 0.424 * r, 0.103 * r, steel, 'turned', X);
  for (let i = 0; i < 6; i++) {
    const a = (i * tau) / 6;
    cyl(g, [0.145 * r, 0.587 * r * cos(a), 0.587 * r * sin(a)], 0.102 * r, 0.026 * r, black, 'rubber', X, 16);
    bolt(g, [0.236 * r, 0.33 * r * cos(a), 0.33 * r * sin(a)], 0.059 * r, X);
  }
}
function positiveDrive(s, c, body, r, L, d, turn) {
  const { node, box, cyl, ring, bolt, cuts, poses, tube } = s;
  const roof = node(body),
    bottom = node(body),
    end = node(body),
    back = node(body);
  casing(s, roof, r, L, 1, d);
  casing(s, bottom, r, L, -1, d);
  const rotors = [];
  for (const side of [-1, 1]) {
    const rotor = node(body, null, null, [0, 0, side * d]);
    rotors.push(rotor);
    lobes(s, rotor, side, r, L, c.blower === 'Twin screw');
    poses.push(() => {
      rotor.rotation.x = -side * turn.input;
    });
    cyl(rotor, [0.115 * r, 0, 0], 0.184 * r, L + 0.98 * r, bright, 'turned', X);
    const bearing = node(rotor, null, null, [L / 2 + 0.323 * r, 0, 0]);
    timingGear(s, bearing, d, side);
    for (const sign of [-1, 1]) {
      const cover = sign === 1 ? end : back;
      const endplate = node(
        cover,
        null,
        null,
        [sign * (L / 2 + (sign > 0 ? 0.554 : 0.116) * r), 0, side * d],
        [0, sign === 1 ? 0 : pi, 0],
      );
      cyl(endplate, zero, 1.124 * r, 0.206 * r, steel, 'cast', X, 48, 0.965);
      ring(endplate, [0.103 * r, 0, 0], 0.94 * r, 0.057 * r, grey, 'cast', X);
      cyl(endplate, [0.16 * r, 0, 0], 0.606 * r, 0.224 * r, grey, 'cast', X, 42, 0.89);
      cyl(endplate, [0.29 * r, 0, 0], 0.391 * r, 0.118 * r, ironColor, 'satin', X, 36);
      ring(endplate, [0.339 * r, 0, 0], 0.327 * r, 0.039 * r, bright, 'turned', X);
      cyl(endplate, [0.35 * r, 0, 0], 0.224 * r, 0.052 * r, dark, 'gasket', X);
      for (let k = -3; k <= 3; k++) {
        const a = k * 0.58;
        bolt(endplate, [0.15 * r, 0.861 * r * sin(a), sign * side * 0.861 * r * cos(a)], 0.075 * r, X);
      }
    }
    const shroud = node(end, null, null, [L / 2 + 0.226 * r, 0, side * d]);
    cyl(shroud, zero, 1.074 * r, 0.449 * r, grey, 'cast', X, 48);
    ring(shroud, [-0.101 * r, 0, 0], 1.079 * r, 0.042 * r, dark, 'gasket', X);
  }
  // Bypass recirculation line, actuator diaphragm and the linkage to the gate.
  const bypass = node(roof, null, null, [-L * 0.239, 0.533 * r, -1.712 * r]);
  cyl(bypass, zero, 0.319 * r, 0.781 * r, dark, 'satin', X, 32);
  ring(bypass, [0.273 * r, 0, 0], 0.336 * r, 0.041 * r, bright, 'turned', X);
  cyl(bypass, [0.486 * r, 0, 0], 0.108 * r, 0.209 * r, gold, 'turned', X, 6);
  cyl(bypass, [0.817 * r, 0, 0], 0.049 * r, 0.6 * r, bright, 'polish', X, 16);
  box(
    bypass,
    [1.124 * r, -0.175 * r, 0],
    [0.138 * r, 0.496 * r, 0.087 * r],
    ironColor,
    'cast',
    [0, 0, -0.176],
    0.029 * r,
  );
  bolt(bypass, [1.124 * r, 0, 0.071 * r], 0.062 * r);
  tube(
    roof,
    [
      [L * 0.182, 0.884 * r, -1.042 * r],
      [L * 0.2, 1.022 * r, -1.72 * r],
      [L * 0.24, 0.732 * r, -2.014 * r],
      [L * 0.229, -0.249 * r, -2.209 * r],
      [L * 0.17, -0.855 * r, -1.34 * r],
    ],
    0.124 * r,
    dark,
    'braid',
  );
  cuts.push((v) => {
    const open = v.mode === 'cutaway' || v.mode === 'internals';
    roof.visible = end.visible = !open;
    bottom.visible = back.visible = v.mode !== 'internals';
    roof.position.y = 2.314 * r * v.explode;
    bottom.position.y = -1.116 * r * v.explode;
    end.position.x = 1.96 * r * v.explode;
    back.position.x = -1.25 * r * v.explode;
    rotors.forEach((o, i) => {
      o.position.z = (i ? 1 : -1) * (d + 0.443 * r * v.explode);
    });
  });
}
const ironColor = '#575e61';

function impellerBlades(r) {
  const positions = [],
    index = [];
  for (let k = 0; k < 14; k++) {
    const base = positions.length / 3;
    for (let i = 0; i <= 18; i++) {
      const u = (k % 2 ? 0.22 : 0) + ((1 - (k % 2 ? 0.22 : 0)) * i) / 18;
      const a = (k * tau) / 14 - 0.626 * u * u;
      for (const [height, side] of [
        [0, 1],
        [1, 1],
        [1, -1],
        [0, -1],
      ]) {
        const angle = a + side * 0.035 + height * (1 - u) * 0.243;
        const radius = (0.183 + 0.894 * u) * r;
        const x = (0.056 + height * (0.132 + 0.583 * (1 - u) ** 2)) * r;
        positions.push(x, radius * cos(angle), radius * sin(angle));
      }
      if (i > 0) {
        for (let j = 0; j < 4; j++) {
          const p = base + (i - 1) * 4 + j,
            q = base + (i - 1) * 4 + ((j + 1) % 4);
          index.push(p, q, p + 4, q, q + 4, p + 4);
        }
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}
function centrifugalDrive(s, body, r, L, turn) {
  const { node, cyl, ring, bolt, tube, cuts, poses, emit, box } = s;
  const housing = node(body);
  const face = node(body);
  const gearset = node(body);
  const wheel = node(body);
  for (const k of [-1, 1]) {
    const y = k * 0.816 * r;
    box(
      gearset,
      [-0.579 * r, y, -1.186 * r],
      [0.715 * r, 0.257 * r, 1.343 * r],
      grey,
      'cast',
      zero,
      0.121 * r,
    );
    bolt(gearset, [-0.197 * r, y, -1.296 * r], 0.075 * r, X);
  }
  cyl(gearset, [-0.861 * r, 0, -1.464 * r], 1.109 * r, 1.646 * r, ironColor, 'cast', X, 56);
  cyl(gearset, [-0.156 * r, 0, -1.464 * r], 0.837 * r, 0.413 * r, steel, 'cast', X, 48, 0.746);
  cyl(gearset, [0.085 * r, 0, -1.464 * r], 0.524 * r, 0.312 * r, dark, 'satin', X, 48, 0.826);
  ring(gearset, [0.239 * r, 0, -1.464 * r], 0.315 * r, 0.064 * r, bright, 'turned', X);
  cyl(housing, [-0.373 * r, 0, 0], 1.369 * r, 0.607 * r, steel, 'cast', X, 48, 0.916);
  const volute = [];
  for (let i = 0; i <= 48; i++) {
    const t = i / 48,
      theta = -pi * 0.4 + t * 1.84 * pi;
    const radius = r * (1.264 + 0.424 * t);
    volute.push([0, radius * cos(theta), radius * sin(theta)]);
  }
  volute.push([-0.084 * r, 0.873 * r, -1.984 * r], [-0.177 * r, 1.603 * r, -1.804 * r]);
  tube(housing, volute, 0.452 * r, alloyTint, 'cast', 68, 24);
  cyl(wheel, zero, 1.106 * r, 0.138 * r, ironColor, 'turned', X, 64);
  emit(wheel, 'blower-vane', () => impellerBlades(r), zero, [1, 1, 1], bright, 'machined');
  cyl(wheel, [0.413 * r, 0, 0], 0.285 * r, 0.769 * r, alloyTint, 'turned', X, 44, 0.686);
  bolt(wheel, [0.858 * r, 0, 0], 0.131 * r, X);
  lathe(
    s,
    face,
    'inlet',
    [
      [1.066 * r, 0.252 * r],
      [1.329 * r, 0.251 * r],
      [1.335 * r, 0.458 * r],
      [1.174 * r, 0.546 * r],
      [1.026 * r, 0.682 * r],
      [1.004 * r, 0.966 * r],
      [1.063 * r, 1.029 * r],
      [1.064 * r, 1.107 * r],
      [0.929 * r, 1.108 * r],
      [0.886 * r, 0.983 * r],
      [0.876 * r, 0.56 * r],
    ],
    steel,
    'turned',
  );
  for (let k = 0; k < 9; k++) {
    const a = (tau * k) / 9;
    bolt(face, [0.504 * r, 1.206 * r * cos(a), 1.206 * r * sin(a)], 0.085 * r, X);
  }
  poses.push(() => {
    wheel.rotation.x = turn.output;
  });
  cuts.push((v) => {
    gearset.visible = housing.visible = v.mode !== 'internals';
    face.visible = v.mode === 'assembled' || v.mode === 'exploded';
    face.position.x = v.explode * 1.953 * r;
    housing.position.x = -1.08 * r * v.explode;
    gearset.position.x = -2.694 * r * v.explode;
  });
}
const alloyTint = '#b9bdbe';

function pulley(s, parent, x, y, z, r) {
  const { node, cyl, ring, box, bolt } = s;
  const o = node(parent, null, null, [x, y, z]);
  const h = 6.89;
  cyl(o, zero, 0.962 * r, h * 2, dark, 'turned', X, 48);
  for (const k of [-1, 1]) {
    cyl(o, [h * 0.913 * k, 0, 0], r * 1.054, 1.342, ironColor, 'turned', X, 56);
    ring(o, [h * k, 0, 0], 0.839 * r, 0.047 * r, steel, 'turned', X);
  }
  for (let j = 0; j < 5; j++) ring(o, [(j - 2) * 2.405, 0, 0], 0.953 * r, 0.039 * r, grey, 'turned', X);
  cyl(o, [h, 0, 0], 0.781 * r, 0.196 * r, black, 'satin', X, 44);
  for (let j = 0; j < 6; j++) {
    const a = (j * tau) / 6;
    box(
      o,
      [h + 0.078 * r, 0.546 * r * cos(a), 0.546 * r * sin(a)],
      [0.096 * r, 0.532 * r, 0.154 * r],
      steel,
      'machined',
      [a, 0, 0],
      0.037 * r,
    );
  }
  cyl(o, [h + 0.089 * r, 0, 0], 0.336 * r, 0.279 * r, steel, 'turned', X);
  bolt(o, [h + 0.272 * r, 0, 0], 0.157 * r, X);
  return o;
}

export function driveBlower(s, c, g, w, stack, throttleR, timingX, belt, plan) {
  const { node, cyl, tube, ring, box, poses, cuts } = s;
  const base = g.deck + g.clearance,
    bore = 0.5 * c.bore;
  const radial = c.blower === 'Centrifugal';
  const inline = g.banks === 1 || c.layout === 'U';
  const flipped = c.layout === 'Inverted';
  const anchor = g.positions[0];
  const root = node(s.root, 'induction', null, [0, anchor.y, anchor.z], [flipped ? pi : 0, 0, 0]);
  // Scale the swept volume with rotor section and active length. Pitch and
  // accessory width limit the housing length at the ends of a short block.
  const L = min(0.861 * w, max(0.546 * w, 260 * Math.cbrt(c.blowerSize / 1.35)));
  const r = radial ? c.compressor * 0.5 : sqrt((c.blowerSize * 1e6) / (max(0.035, L) * 3.43));
  const d = (radial ? 1.464 : 0.835) * r;
  const mountZ = inline ? -stack * 0.729 : 0;
  const depth = base + 1.194 * bore;
  const plenums = plan
    ? plan.ports
        .filter((p) => !p.exhaust)
        .map((p) => [p.end, (p.y - anchor.y) * (flipped ? -1 : 1), (p.z - anchor.z) * (flipped ? -1 : 1)])
    : g.positions.map((ax, i) => {
        const tilt = flipped ? 0 : ax.tilt;
        const z = i % 2 ? stack : -stack;
        return [
          ax.x,
          ax.y - anchor.y + depth * cos(tilt) - z * sin(tilt),
          ax.z - anchor.z + depth * sin(tilt) + z * cos(tilt),
        ];
      });
  const headTop = max(
    ...g.positions.map(
      ({ tilt, y }) =>
        y - anchor.y + (flipped ? 1 : cos(tilt)) * (base + 2.64 * bore) + Math.abs(sin(tilt)) * 1.57 * bore,
    ),
  );
  const high = max(headTop, ...plenums.map((q) => q[1] + throttleR)) + r * (radial ? 2.04 : 1.689);
  const xPos = radial ? 0.23 * w : 0;
  const body = node(root, null, null, [xPos, high, mountZ]);
  const turn = { prev: 0, input: 0, output: 0 };
  // The crank resets every cycle. Preserve fractional revolutions at the belt
  // and impeller instead of snapping a non-integer pulley ratio back to zero.
  poses.push((deg, p) => {
    const diff = deg - turn.prev;
    const advance = ((diff - g.degrees * Math.round(diff / g.degrees)) * pi) / 180;
    turn.prev = deg;
    turn.input = (turn.input + advance * c.pulley) % tau;
    turn.output =
      (turn.output + advance * (p.shaftRPM > 0 && p.rpm > 0 ? p.shaftRPM / p.rpm : c.pulley * c.stepUp)) %
      tau;
  });
  if (radial) centrifugalDrive(s, body, r, L, turn);
  else positiveDrive(s, c, body, r, L, d, turn);
  const ports = node(root);
  if (plan) {
    const arm = min(0.69 * throttleR, 0.43 * r);
    const source = radial
      ? [xPos - 0.177 * r, high + 1.603 * r, mountZ - 1.804 * r]
      : [0, high - 0.99 * r, mountZ];
    const rear = plan.rear - max(2 * bore, g.positions.at(-1).shaft ? 162 : 0);
    const y = high - (radial ? 0.26 : 1.28) * r;
    const zMin = min(source[2], ...plenums.map((q) => q[2])) - arm;
    const zMax = max(source[2], ...plenums.map((q) => q[2])) + arm;
    cyl(ports, [rear, y, (zMin + zMax) / 2], arm * 1.17, zMax - zMin, grey, 'cast', [half, 0, 0]);
    plan.duct(s, ports, [source, [source[0], y, source[2]], [rear, y, source[2]]], arm, grey, 'cast');
    for (const [x, h, z] of plenums) {
      plan.duct(
        s,
        ports,
        [
          [rear, y, z],
          [rear, h, z],
          [rear + 0.61 * bore, h, z],
          [x, h, z],
        ],
        arm,
        grey,
        'cast',
      );
      ring(ports, [x - 0.33 * bore, h, z], arm, 0.06 * bore, steel, 'turned', X);
    }
  } else
    for (let i = 0; i < plenums.length; i++) {
      const [x, y, z] = plenums[i];
      const source = radial
        ? [xPos - 0.177 * r, high + 1.603 * r, mountZ - 1.804 * r]
        : [(i % 2 ? 1 : -1) * 0.23 * L, high - 0.99 * r, mountZ];
      if (radial && i > 0) continue;
      const arm = min(0.69 * throttleR, (radial ? 0.453 : 0.546) * r);
      const tubePath = radial
        ? [
            source,
            [xPos - 0.367 * r, high + 2.157 * r, mountZ - 1.831 * r],
            [-0.23 * w, high + 1.427 * r, mountZ - 1.92 * r],
            [-0.354 * w, high - 0.32 * r, z],
            [-0.354 * w, y, z],
          ]
        : [
            source,
            [source[0], high - 1.662 * r, mountZ],
            [(x + source[0]) * 0.5, (y + high - 1.5 * r) * 0.5, (z + mountZ) * 0.5],
            [x, y, z],
          ];
      tube(ports, tubePath, arm, grey, 'cast', 30, 20);
      for (const k of [1.164, 1.313])
        if (!radial) ring(ports, [source[0], high - k * r, mountZ], arm, 0.063 * r, steel, 'turned');
      if (!radial)
        box(
          ports,
          [source[0], high - 1.381 * r, mountZ],
          [min(0.394 * L, arm * 2.31), r * 0.226, arm * 2.373],
          ironColor,
          'cast',
          zero,
          0.079 * r,
        );
    }
  const gearX = timingX + 14 * (g.banks / (g.positions.at(-1).shaft + 1) - 1);
  const startX = radial ? xPos + 0.192 * r : L / 2 + 0.612 * r;
  const driveX = max(gearX + 38, startX + 0.55 * r + 17, xPos + (radial ? 1.315 * r : 0) + 16);
  const crankRadius = bore * 0.806,
    driven = crankRadius / c.pulley;
  const bracket = node(root),
    engine = node(bracket, 'crank');
  // Transmission nose, bearing seats and fastening ears around the input
  // shaft. Keep the central shaft visible in the mechanical view.
  const nose = node(bracket, null, null, [startX, high, mountZ - d]);
  const shell = node(nose);
  const span = driveX - startX - 8;
  const neck = min(r * 0.323, max(0.727 * driven, 0.194 * r));
  cyl(shell, [span * 0.5, 0, 0], neck, span, grey, 'cast', X, 36, 0.844);
  for (const side of [0, 1]) {
    const dx = span * side;
    cyl(shell, [dx, 0, 0], neck * (side ? 1.102 : 1.358), neck * 0.535, steel, 'cast', X, 36, 0.94);
    ring(shell, [dx, 0, 0], neck * (side ? 1.074 : 1.351), neck * 0.059, ironColor, 'gasket', X);
    for (let k = 0; k < 4; k++) {
      const a = k * half;
      s.bolt(shell, [dx + 0.269 * neck, neck * 0.894 * cos(a), neck * 0.894 * sin(a)], neck * 0.117, X);
    }
  }
  for (let j = 0; j < 4; j++) {
    const a = half * j + pi / 4;
    box(
      shell,
      [span * 0.5, neck * 0.916 * cos(a), neck * 0.916 * sin(a)],
      [span, 0.162 * neck, 0.132 * neck],
      grey,
      'cast',
      [a, 0, 0],
      0.051 * neck,
    );
  }
  // Bearing brackets from both ends of the housing to the nearest plenums.
  if (!plan)
    for (const k of [-1, 1]) {
      const [x, y, z] = plenums[k < 0 || plenums.length === 1 ? 0 : 1];
      const socketX = radial ? xPos - r * 0.516 : k * 0.419 * L;
      const socketY = high - r * (radial ? 0.631 : 0.768);
      const socketZ = mountZ + (radial ? -1.14 * r : Math.sign(z - mountZ) * r * 1.126);
      const start = new T.Vector3(socketX, socketY, socketZ);
      const to = new T.Vector3(x * 0.24 + socketX * 0.76, y, z).sub(start);
      const mount = node(ports, null, null, start.toArray());
      const height = to.length();
      const radius = min(bore * 0.183, throttleR * 0.471);
      mount.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), to.normalize());
      cyl(mount, [0, height * 0.5, 0], radius, height, steel, 'cast', zero, 24, 0.719);
      cyl(mount, [0, 0.161 * height, 0], radius * 1.301, 0.233 * height, ironColor, 'cast');
      ring(mount, [0, 0.284 * height, 0], radius * 1.125, 0.183 * radius, bright, 'turned');
      ring(mount, [0, 0.417 * height, 0], radius * 0.883, 0.182 * radius, dark, 'gasket');
      box(
        mount,
        [0, height * 0.788, 0],
        [radius * 2.371, radius * 2.142, radius * 1.822],
        grey,
        'cast',
        zero,
        0.259 * radius,
      );
      s.bolt(mount, [0, height * 0.788, radius], radius * 0.438);
    }
  cyl(engine, [(driveX + gearX) * 0.5, 0, 0], bore * 0.188, driveX - gearX, steel, 'turned', X);
  cyl(
    nose,
    [(driveX - startX) * 0.5, 0, 0],
    min(0.18 * r, 0.41 * driven),
    driveX - startX,
    bright,
    'turned',
    X,
  );
  const hub = pulley(s, engine, driveX, 0, 0, crankRadius);
  const upper = pulley(s, bracket, driveX, high, mountZ - d, driven);
  const bands = node(root);
  belt(
    s,
    bands,
    driveX,
    [
      [0, 0, crankRadius],
      [high, mountZ - d, driven],
    ],
    5.34,
  );
  poses.push((deg) => {
    hub.rotation.x = (deg * pi) / 180;
    upper.rotation.x = turn.input;
  });
  cuts.push((v) => {
    ports.visible = v.mode === 'assembled' || ((inline || plan) && v.mode === 'cutaway' && v.cut < 0.73);
    bands.visible = v.explode < 0.05;
    body.position.y = high + (g.banks === 1 ? 4.5 : 5.9) * bore * v.explode;
    body.position.z = mountZ + (inline ? -1 : 0) * 4 * bore * v.explode;
    bracket.position.x = 3.27 * bore * v.explode;
    nose.position.y = body.position.y;
    nose.position.z = body.position.z - d;
    shell.visible = v.mode !== 'internals';
    upper.position.y = body.position.y;
    upper.position.z = body.position.z - d;
  });
}
