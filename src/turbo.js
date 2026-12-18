import * as T from 'three';

const { PI, cos, sin } = Math,
  tau = 2 * PI,
  half = PI / 2;
const Z = [half, 0, 0],
  X = [0, 0, -half],
  origin = [0, 0, 0];
const bright = '#d4d6d6',
  iron = '#565559',
  steel = '#95999d',
  dark = '#36353a',
  brass = '#bc8745';

// Parameterised sheet, shared between like units. Reverse winding on the back
// of each vane so it can be viewed down the inlet from either bank.
function sheet(uN, vN, fn, back = false) {
  const indices = [],
    vertices = [],
    uv = [];
  for (let j = 0; j <= vN; j++)
    for (let i = 0; i <= uN; i++) {
      const u = i / uN,
        v = j / vN;
      vertices.push(...fn(u, v));
      uv.push(u, v);
      if (i && j) {
        const a = j * (uN + 1) + i,
          b = a - 1,
          c = b - uN - 1,
          d = c + 1;
        indices.push(c, d, b, b, d, a);
      }
    }
  if (back) {
    const offset = vertices.length / 3,
      n = indices.length;
    vertices.push(...vertices);
    uv.push(...uv);
    for (let i = 0; i < n; i += 3)
      indices.push(indices[i] + offset, indices[i + 2] + offset, indices[i + 1] + offset);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function scroll() {
  // Spiral of increasing area approaching a straight tangential discharge.
  const curve = [];
  for (let i = 0; i <= 54; i++) {
    const t = i / 54,
      a = PI * (1.45 - 1.95 * t);
    const radius = 1.22 + 0.19 * t;
    curve.push(new T.Vector3(radius * cos(a), radius * sin(a), 0));
  }
  curve.push(new T.Vector3(-0.41, -1.39, 0));
  curve.push(new T.Vector3(-1.33, -1.25, 0), new T.Vector3(-2.22, -1.14, 0));
  const path = new T.CatmullRomCurve3(curve);
  const p = new T.Vector3(),
    tangent = new T.Vector3();
  return sheet(84, 26, (u, v) => {
    path.getPointAt(u, p);
    path.getTangentAt(u, tangent);
    const phi = v * tau,
      w = 0.28 + 0.37 * Math.min(1, u * 1.35);
    return [-(p.x + w * cos(phi) * tangent.y), p.y - w * cos(phi) * tangent.x, -w * 0.94 * sin(phi)];
  });
}

function impeller(splitter) {
  return sheet(17, 6, (u, v) => {
    const t = splitter ? 0.32 + 0.68 * u : u;
    const theta = 0.82 * t * t + 0.27 * v * (1 - t),
      radius = 0.225 + 0.74 * t;
    const depth = (0.96 - 0.67 * t ** 0.56) * (1 - v) + 0.004;
    return [radius * cos(theta), radius * sin(theta), depth];
  });
}

function lathe(s, parent, key, scale, path, tint, finish) {
  s.emit(
    parent,
    'lathe-' + key,
    () =>
      new T.LatheGeometry(
        path.map((p) => new T.Vector2(...p)),
        72,
      ),
    origin,
    [scale, scale, scale],
    tint,
    finish,
    Z,
  );
}

// Packaged pairs use two outward-facing scrolls and a carrier sized to
// their backplates. The single centrifugal blower has no turbine.
export function turbo(s, c, parent, pos, rot, carrier) {
  const { node, cyl, bolt, ring, box, tube, poses, emit } = s;
  const core = node(parent, 'induction', null, pos, rot);
  const radius = c.compressor * 0.5,
    hot = c.turbine * 0.5;
  const blower = c.aspiration === 'Supercharger';
  const spacing = blower ? 0 : (carrier ?? 55);
  const axle = node(core, 'induction', null, [0, 0, -0.5 * spacing]);
  if (!blower) {
    // Bearing carrier, oil inlet banjo and retaining band.
    cyl(axle, origin, Math.min(radius, hot) * 0.85, spacing, iron, 'cast', Z);
    for (const z of [-14, -8, 8, 14])
      cyl(axle, [0, 0, z], Math.min(radius, hot) * 0.975, 3.5, z > 0 ? steel : iron, 'turned', Z);
    for (const side of [-1, 1]) {
      cyl(axle, [0, side * radius * 0.93, 0], radius * 0.23, radius * 0.78, '#806d50', 'turned', origin, 6);
      cyl(axle, [0, side * radius * 1.28, 0], radius * 0.16, 6, bright, 'turned');
    }
    tube(
      axle,
      [
        [0, 1.3 * radius, 0],
        [0, 1.58 * radius, 0],
        [-0.28 * radius, 1.89 * radius, -1],
        [-0.95 * radius, 1.94 * radius, 1],
        [-1.43 * radius, 1.54 * radius, 3],
        [-1.58 * radius, 0.3 * radius, 3],
      ],
      2.05,
      dark,
      'braid',
    );
  }
  for (const turbine of blower ? [false] : [false, true]) {
    const h = turbine ? hot : radius;
    const unit = node(core, turbine ? 'exhaust' : 'induction', null, [0, 0, turbine ? -spacing : 0]);
    if (turbine && carrier) unit.rotation.x = PI;
    if (!turbine && carrier) unit.rotation.z = PI;
    const tint = turbine ? '#886d56' : '#bcbebe';
    emit(unit, 'turbo-volute', scroll, origin, [h, h, h], tint, 'cast');
    cyl(unit, [0, 0, -0.33 * h], h * 1.34, h * 0.64, tint, 'cast', Z, 64);
    cyl(unit, [0, 0, -0.594 * h], h * 1.423, h * 0.105, iron, 'turned', Z, 64);
    ring(unit, [0, 0, -0.57 * h], h * 1.438, h * 0.046, bright, 'polish', Z);
    for (let j = 0; j < 9; j++) {
      const a = ((j + 0.5) * tau) / 9,
        u = 1.43 * h * cos(a),
        v = 1.43 * h * sin(a);
      cyl(unit, [u, v, -h * 0.42], h * 0.14, h * 0.495, tint, 'cast', Z, 16);
      bolt(unit, [u, v, -h * 0.692], h * 0.082, [-half, 0, 0]);
    }
    if (turbine) {
      cyl(unit, [0, 0, -h], h * 1.03, h * 1.1, iron, 'cast', Z);
      ring(unit, [0, 0, -h * 1.42], h * 0.98, 2.2, steel, 'polish', Z);
      continue;
    }
    // Recessed bore with a flared machined lip, anti-surge annulus and feed slots.
    lathe(
      s,
      unit,
      'snout',
      h,
      [
        [1.07, 0.1],
        [1.21, 0.2],
        [1.26, 0.35],
        [1.29, 0.48],
        [1.25, 0.55],
        [1.19, 0.63],
        [1.16, 0.89],
        [1.15, 1.01],
        [1.04, 1.01],
        [1.03, 0.65],
        [1.01, 0.56],
        [1.01, 0.16],
        [1.07, 0.1],
      ],
      '#a5a8ac',
      'cast',
    );
    lathe(
      s,
      unit,
      'lip',
      h,
      [
        [1.13, 0.87],
        [1.2, 0.9],
        [1.205, 1.055],
        [1.17, 1.098],
        [1.028, 1.098],
        [0.975, 1.036],
        [0.974, 0.852],
        [1.13, 0.87],
      ],
      bright,
      'turned',
    );
    cyl(unit, [0, 0, 0.081 * h], 1.03 * h, h * 0.13, '#161820', 'satin', Z, 72);
    for (const [k, z, r] of [
      [1.16, 0.745, 0.031],
      [1.17, 0.83, 0.024],
      [1.188, 1.06, 0.013],
      [0.989, 0.86, 0.013],
      [1.087, 1.096, 0.013],
    ]) {
      ring(unit, [0, 0, h * z], h * k, h * r, z === 0.83 || z > 1.08 ? dark : bright, 'turned', Z);
    }
    for (let j = 0; j < 8; j++) {
      const phi = (j * tau) / 8;
      const foot = node(unit, null, null, origin, [0, 0, phi]);
      box(foot, [1.23 * h, 0, 0.47 * h], [0.22 * h, 0.195 * h, 0.32 * h], tint, 'cast', origin, h * 0.043);
    }
    const rotor = node(unit, null, null, [0, 0, h * 0.122]);
    for (let j = 0; j < 14; j++) {
      const short = j % 2;
      emit(
        rotor,
        'twisted-vane' + short,
        () => impeller(short),
        origin,
        [h, h, h],
        short ? '#a6a9a8' : '#ede8de',
        'brushed',
        [0, 0, (j * tau) / 14],
      );
    }
    lathe(
      s,
      rotor,
      'rotor-hub',
      h,
      [
        [0.92, 0],
        [0.84, 0.12],
        [0.58, 0.19],
        [0.33, 0.4],
        [0.27, 0.61],
        [0.226, 0.812],
        [0.207, 0.86],
        [0, 0.86],
      ],
      steel,
      'polish',
    );
    bolt(rotor, [0, 0, 0.884 * h], 0.144 * h);
    // Accumulate a continuous angle through each engine cycle wrap.
    let last = 0;
    poses.push((deg, p) => {
      const span = c.layout === 'Rotary' ? 1080 : 180 * c.strokes;
      const delta = deg - last;
      rotor.rotation.z =
        (rotor.rotation.z +
          ((((delta - span * Math.round(delta / span)) * PI) / 180) * p.shaftRPM) / Math.max(1, p.rpm)) %
        tau;
      last = deg;
    });
    for (const z of [1.88, 2.09, 2.23]) {
      ring(unit, [z * h, -h * 1.145, 0], h * 0.641, h * 0.045, z === 2.09 ? iron : bright, 'turned', X);
    }
    // Pneumatic actuator, crimp, threaded end and linkage.
    if (!blower) {
      const gate = node(unit, null, null, [1.08 * h, h * 1.47, -0.66 * h], [0, 0, -0.32]);
      box(gate, [-0.22 * h, -0.42 * h, 0], [0.72 * h, 0.65 * h, 0.18 * h], iron, 'forged', origin, 0.08 * h);
      cyl(gate, origin, h * 0.423, h * 0.798, steel, 'brushed', X);
      cyl(gate, [0.42 * h, 0, 0], h * 0.39, h * 0.13, steel, 'turned', X, 36, 0.76);
      ring(gate, [-0.14 * h, 0, 0], h * 0.414, h * 0.048, bright, 'polish', X);
      cyl(gate, [-0.61 * h, 0, 0], h * 0.073, h * 0.5, brass, 'machined', X);
      cyl(gate, [0.59 * h, 0, 0], h * 0.095, h * 0.26, brass, 'machined', X, 6);
      bolt(gate, [0.693 * h, 0, 0], h * 0.07, X);
      tube(
        gate,
        [
          [0.66 * h, 0, 0],
          [0.792 * h, 0.221 * h, 0.15 * h],
          [0.345 * h, 0.531 * h, 0.61 * h],
          [-0.18 * h, 0.368 * h, 0.704 * h],
        ],
        h * 0.068,
        '#23262a',
        'rubber',
        14,
      );
    }
  }
}
