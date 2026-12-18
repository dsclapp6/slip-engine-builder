// Housing dimensions follow the same deck, bore pitch and shaft origins as the
// moving assembly. The covers, electrical loom and sump are illustrative.
import * as T from 'three';

const { PI: pi, min, sin, cos } = Math;
const half = pi / 2,
  tau = 2 * pi;
const zero = [0, 0, 0],
  X = [0, 0, -half],
  Z = [half, 0, 0];
const alloy = '#b4bcc1',
  steel = '#a9b1ba',
  bright = '#e1e2de',
  iron = '#5d6369',
  dark = '#35373b',
  black = '#191b1e';
const red = '#bf2113',
  vermilion = '#d42c19';

// Follow a sequence of rounded rectangular cross sections up the casting.
// Shoulder transitions, rolled lips and draft can change with each station.
function shellGeometry(stations) {
  const vertices = [],
    indices = [];
  const corners = 7,
    row = 4 * (corners + 1);
  for (const [y, w, d, fillet, offset = 0] of stations) {
    const r = min(w * 0.499, d * 0.499, fillet);
    for (let k = 0; k < 4; k++) {
      const xc = offset + (k === 0 || k === 3 ? 1 : -1) * (w / 2 - r);
      const zc = (k < 2 ? 1 : -1) * (d / 2 - r);
      for (let a = 0; a <= corners; a++) {
        const theta = (k + a / corners) * half;
        vertices.push(xc + r * cos(theta), y, zc + r * sin(theta));
      }
    }
  }
  for (let k = 0; k < stations.length - 1; k++) {
    for (let i = 0; i < row; i++) {
      const a = row * k + i,
        b = row * k + ((i + 1) % row);
      indices.push(a, a + row, b, b, a + row, b + row);
    }
  }
  // Split cap vertices to keep the machined faces perfectly flat.
  for (const end of [0, stations.length - 1]) {
    const n = vertices.length / 3;
    vertices.push(...vertices.slice(3 * row * end, 3 * row * (end + 1)));
    for (let i = 2; i < row; i++) {
      if (end) indices.push(n, n + i, n + i - 1);
      else indices.push(n, n + i - 1, n + i);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
function shell(s, o, pos, stations, color, finish = 'cast') {
  s.emit(o, 'case-' + stations, () => shellGeometry(stations), pos, [1, 1, 1], color, finish);
}
function emboss(s, parent, name, paths, width, height, tint, finish = 'machined') {
  s.emit(
    parent,
    'castmark-' + name,
    () => {
      const list = paths.map((points) => new T.Shape(points.map(([x, y]) => new T.Vector2(x, y))));
      const geo = new T.ExtrudeGeometry(list, {
        depth: 0.09,
        bevelSize: 0.015,
        bevelThickness: 0.012,
        bevelSegments: 1,
      });
      geo.clearGroups();
      return geo;
    },
    zero,
    [width, width, height],
    tint,
    finish,
  );
}
function oilCap(s, lid, r, x, z) {
  const { node, cyl, ring, box } = s;
  const o = node(lid, null, null, [x, 2.375 * r, z]);
  cyl(o, zero, 0.41 * r, 0.1 * r, red, 'enamel', zero, 48, 0.95);
  cyl(o, [0, 0.045 * r, 0], 0.344 * r, 0.04 * r, black, 'gasket');
  cyl(o, [0, 0.124 * r, 0], 0.346 * r, 0.14 * r, dark, 'satin', zero, 48, 0.936);
  ring(o, [0, 0.18 * r, 0], 0.301 * r, 0.026 * r, black, 'rubber');
  cyl(o, [0, 0.19 * r, 0], 0.267 * r, 0.025 * r, black, 'rubber');
  for (let k = 0; k < 14; k++) {
    const a = (tau * k) / 14;
    box(
      o,
      [0.335 * r * sin(a), 0.13 * r, 0.335 * r * cos(a)],
      [0.078 * r, 0.157 * r, 0.064 * r],
      black,
      'rubber',
      [0, a, 0],
      0.025 * r,
    );
  }
  box(o, [0, 0.221 * r, 0], [0.42 * r, 0.066 * r, 0.214 * r], dark, 'satin', zero, 0.031 * r);
  // Raised oil can and drop on the twist handle.
  const icon = node(o, null, null, [0, 0.255 * r, 0], [-half, 0, 0]);
  emboss(
    s,
    icon,
    'oil',
    [
      [
        [-1.8, 0.2],
        [-1.45, 0.2],
        [-1.2, 0.45],
        [-0.3, 0.45],
        [0.23, 0.18],
        [1.29, 0.53],
        [1.65, 0.26],
        [1.32, 0.34],
        [0.19, -0.57],
        [-1.28, -0.57],
        [-1.41, -0.17],
        [-1.8, -0.17],
      ],
      [
        [-0.87, 0.42],
        [-0.87, 0.63],
        [-1.19, 0.63],
        [-1.19, 0.78],
        [-0.32, 0.78],
        [-0.32, 0.63],
        [-0.66, 0.63],
        [-0.66, 0.42],
      ],
      [
        [1.56, 0.14],
        [1.4, -0.25],
        [1.44, -0.44],
        [1.58, -0.49],
        [1.77, -0.39],
        [1.77, -0.24],
      ],
    ],
    r * 0.093,
    r * 0.086,
    '#ffbd33',
    'enamel',
  );
}
function nameplate(s, lid, x, y, z, scale) {
  const { node, box, cyl } = s;
  const base = node(lid, null, null, [x, y, z], [-half, 0, 0]);
  box(base, zero, [scale * 8.42, scale * 1.72, scale * 0.146], dark, 'satin', zero, scale * 0.071);
  const label = node(base, null, null, [0, 0, 0.074 * scale]);
  const bars = [-3.67, -3.26].map((x) => [
    [x, -0.49],
    [x + 0.269, -0.49],
    [x + 0.654, 0.49],
    [x + 0.385, 0.49],
  ]);
  emboss(s, label, 'stripes', bars, scale, scale * 0.68, '#ff572b', 'enamel');
  const paths = [
    [
      [-2.65, -0.5],
      [-2.65, -0.2],
      [-1.48, -0.2],
      [-1.48, -0.118],
      [-2.45, -0.118],
      [-2.65, 0.04],
      [-2.65, 0.34],
      [-2.48, 0.5],
      [-1.08, 0.5],
      [-1.08, 0.207],
      [-2.258, 0.207],
      [-2.258, 0.119],
      [-1.261, 0.119],
      [-1.08, -0.059],
      [-1.08, -0.324],
      [-1.252, -0.5],
    ],
    [
      [-0.954, 0.5],
      [-0.541, 0.5],
      [-0.541, -0.194],
      [0.461, -0.194],
      [0.461, -0.5],
      [-0.954, -0.5],
    ],
    [
      [0.592, 0.5],
      [0.995, 0.5],
      [0.995, -0.5],
      [0.592, -0.5],
    ],
    [
      [1.14, -0.5],
      [1.14, 0.5],
      [2.542, 0.5],
      [2.709, 0.323],
      [2.709, -0.019],
      [2.537, -0.173],
      [1.536, -0.173],
      [1.536, -0.5],
    ],
  ];
  emboss(
    s,
    label,
    'logo',
    paths.map((path) => path.map(([x, y]) => [x + 0.32 + y * 0.384, y])),
    scale,
    scale * 0.7,
    bright,
    'brushed',
  );
  box(
    label,
    [2.452 * scale, 0.163 * scale, 0.074 * scale],
    [0.75 * scale, 0.138 * scale, 0.021 * scale],
    dark,
    'satin',
  );
  for (const sign of [-1, 1]) {
    cyl(base, [sign * 3.906 * scale, 0, 0.078 * scale], scale * 0.088, 0.44, steel, 'machined', Z, 12);
    cyl(base, [sign * 3.906 * scale, 0, 0.303 + 0.078 * scale], scale * 0.038, 0.04, black, 'rubber', Z, 6);
  }
}

export function headHousing(s, c, g, xs, reversed, cap, upper, lid) {
  const { box, cyl, ring, bolt, node, tube } = s;
  const w = g.pitch * xs.length,
    r = c.bore / 2,
    sign = reversed ? -1 : 1;
  const base = c.head === 'Iron' ? '#646668' : alloy;
  const deck = 2.788 * r;
  const valveSides = c.cam === 'DOHC' ? [-1, 1] : [0];
  // End webs close the chamber perimeter between the lower gasket and seats.
  for (const dir of [-1, 1]) {
    box(
      upper,
      [dir * (w * 0.5 - 0.083 * r), -0.5 * g.clearance, 0],
      [0.173 * r, g.clearance, 1.37 * r],
      base,
      'cast',
      zero,
      0.019 * r,
    );
    box(
      upper,
      [dir * (w * 0.5 - 0.083 * r), -g.clearance + 0.009 * r, 0],
      [0.204 * r, 0.04 * r, 1.39 * r],
      dark,
      'gasket',
    );
  }
  // Combustion face with the underside seats, plugs and fire rings exposed.
  box(cap, [0, -0.032 * r, 0], [w + 1, 0.084 * r, deck], base, 'machined', zero, 1.3);
  for (const x of xs) {
    ring(cap, [x, -0.069 * r, 0], 0.979 * r, 0.021 * r, '#907a62', 'turned');
    for (const side of [-1, 1]) {
      for (let i = 0; i < c.valves / 2; i++) {
        const a = x + (i - (c.valves / 2 - 1) * 0.5) * 0.77 * r;
        const radius = min(r * (c.valves === 4 ? 0.365 : 0.46), c.port * (side < 0 ? 0.51 : 0.45));
        ring(cap, [a, -0.075 * r, side * 0.422 * r], radius, 0.026 * r, iron, 'turned');
      }
    }
  }
  for (const side of [-1, 1]) {
    const part = side === sign ? upper : cap;
    const out = side > 0 ? Z : [-half, 0, 0];
    const hull = node(part, null, null, [0, 0, side * 0.968 * r]);
    if (c.layout === 'Radial' || c.layout === 'Fan') {
      for (let j = 0; j < 7; j++) {
        const z = (j === 0 || j === 6 ? 1.266 : 1.318) * r * side;
        box(
          part,
          [0, (0.891 + 0.124 * j) * r, z],
          [w + 0.132 * r, 0.056 * r, 0.486 * r],
          base,
          'cast',
          zero,
          0.024 * r,
        );
      }
    }
    box(hull, [0, -g.clearance * 0.5, 0], [w, g.clearance, 0.807 * r], base, 'cast', zero, 1);
    box(hull, [0, -g.clearance + 0.009 * r, side * 0.031 * r], [w + 2, 0.04 * r, 0.821 * r], dark, 'gasket');
    box(hull, [0, 0.453 * r, 0], [w, 0.94 * r, 0.815 * r], base, 'cast', zero, 0.118 * r);
    box(hull, [0, 0.864 * r, side * 0.146 * r], [w + 3, 0.13 * r, 0.645 * r], base, 'cast', zero, 2);
    box(hull, [0, 1.331 * r, side * 0.262 * r], [w, 0.928 * r, 0.298 * r], base, 'cast', zero, 3);
    box(hull, [0, 1.657 * r, side * 0.288 * r], [w + 2, 0.13 * r, 0.342 * r], base, 'cast', zero, 2);
    for (const x of xs) {
      // Flanged oval ports and clamping studs on the manifold mounting faces.
      const face = node(part, null, null, [x, 0.456 * r, side * 1.363 * r], [0, side < 0 ? pi : 0, 0]);
      box(face, zero, [1.585 * r, 0.825 * r, 0.184 * r], base, 'cast', zero, 0.089 * r);
      box(face, [0, 0, 0.117 * r], [1.459 * r, 0.784 * r, 0.056 * r], iron, 'gasket', zero, 0.024 * r);
      cyl(face, [0, 0, 0.113 * r], 0.51 * r, 0.165 * r, base, 'cast', Z, 36, 0.934);
      cyl(face, [0, 0, 0.203 * r], 0.406 * r, 0.025 * r, black, 'rubber', Z);
      for (const dir of [-1, 1]) {
        cyl(face, [dir * 0.588 * r, dir * 0.167 * r, 0.156 * r], 0.112 * r, 0.082 * r, steel, 'turned', Z);
        bolt(face, [dir * 0.588 * r, dir * 0.167 * r, 0.223 * r], 0.094 * r);
        box(
          hull,
          [x + dir * 0.697 * r, 1.233 * r, 0.4 * r * side],
          [0.092 * r, 0.659 * r, 0.103 * r],
          base,
          'cast',
          [0, 0, 0.294 * dir],
          0.031 * r,
        );
      }
      cyl(hull, [x, 1.27 * r, side * 0.393 * r], 0.244 * r, 0.08 * r, base, 'cast', out, 28, 0.91);
      cyl(hull, [x, 1.27 * r, side * 0.43 * r], 0.189 * r, 0.058 * r, iron, 'turned', out);
      ring(hull, [x, 1.27 * r, side * 0.451 * r], 0.157 * r, 0.016 * r, steel, 'machined', out);
    }
    for (let i = 0; i <= xs.length; i++) {
      const x = (i / xs.length - 0.5) * (w - 0.36 * r);
      cyl(part, [x, 0.83 * r, 1.241 * r * side], 0.186 * r, 1.744 * r, base, 'cast', zero, 24, 0.915);
      cyl(part, [x, 1.701 * r, 1.241 * r * side], 0.172 * r, 0.082 * r, steel, 'turned');
      bolt(part, [x, 1.758 * r, 1.241 * r * side], r * 0.087, zero);
      cyl(hull, [x, 0.533 * r, side * 0.439 * r], 0.108 * r, 0.09 * r, dark, 'satin', out, 20);
      bolt(hull, [x, 0.533 * r, side * 0.506 * r], 0.074 * r, out);
    }
    for (const dir of [-1, 1]) {
      const end = node(part, null, null, [dir * (w / 2 - 0.083 * r), 0, 0]);
      box(
        end,
        [0, 0.848 * r, side * 0.665 * r],
        [r * 0.177, r * 1.77, r * 1.324],
        base,
        'cast',
        zero,
        0.062 * r,
      );
      for (const level of [0.244, 0.852, 1.335]) {
        const z = (level > 1 ? 1.026 : 0.885) * r * side;
        cyl(end, [dir * 0.076 * r, level * r, z], 0.151 * r, 0.12 * r, base, 'cast', X);
        bolt(end, [dir * 0.157 * r, level * r, z], 0.079 * r, dir === 1 ? X : [0, 0, half]);
      }
      if (valveSides.includes(side) || (!valveSides[0] && side === sign)) {
        const z = valveSides[0] ? side * 0.422 * r : 0;
        cyl(end, [dir * 0.082 * r, 1.43 * r, z], 0.279 * r, 0.171 * r, base, 'cast', X);
        cyl(end, [dir * 0.149 * r, 1.43 * r, z], 0.221 * r, 0.099 * r, dark, 'gasket', X);
        ring(end, [dir * 0.197 * r, 1.43 * r, z], 0.173 * r, 0.034 * r, steel, 'turned', X);
      }
    }
  }
  // Stacked sealing faces and an arched, die-cast cam housing.
  shell(
    s,
    lid,
    zero,
    [
      [1.71 * r, w, 2.837 * r, 0.208 * r],
      [1.73 * r, w + 3, 2.862 * r, 0.211 * r],
      [1.79 * r, w + 3, 2.862 * r, 0.211 * r],
    ],
    black,
    'gasket',
  );
  shell(
    s,
    lid,
    zero,
    [
      [1.77 * r, w + 3, 2.864 * r, 0.212 * r],
      [1.8 * r, w + 5, 2.919 * r, 0.245 * r],
      [1.88 * r, w + 5, 2.919 * r, 0.245 * r],
      [1.907 * r, w + 3, 2.867 * r, 0.253 * r],
      [1.934 * r, w - 1, 2.708 * r, 0.245 * r],
      [1.998 * r, w - 3, 2.658 * r, 0.229 * r],
      [2.012 * r, w - 5, 2.621 * r, 0.24 * r],
    ],
    red,
    'enamel',
  );
  const plateWidth = min(w * 0.53, 3.18 * r),
    plateX = xs.length === 1 ? 0 : -0.061 * w;
  for (const side of [-1, 1]) {
    const rail = node(lid, null, null, [0, 0, 0.796 * r * side]);
    shell(
      s,
      rail,
      zero,
      [
        [1.913 * r, w, 0.986 * r, 0.211 * r],
        [1.965 * r, w - 0.03 * r, 1.12 * r, 0.288 * r],
        [2.172 * r, w - 0.102 * r, 1.064 * r, 0.32 * r],
        [2.272 * r, w - 0.179 * r, 1.015 * r, 0.324 * r],
        [2.343 * r, w - 0.262 * r, 0.925 * r, 0.332 * r],
        [2.378 * r, w - 0.369 * r, 0.834 * r, 0.329 * r],
        [2.385 * r, w - 0.498 * r, 0.72 * r, 0.295 * r],
      ],
      vermilion,
      'enamel',
    );
    // Polished raised ribs interrupted by the maker's plate or filler neck.
    const right = w * 0.5 - 0.37 * r;
    const spans =
      side === 1
        ? [
            [-right, plateX - plateWidth * 0.529],
            [plateX + plateWidth * 0.529, right],
          ]
        : [[-right, right - 0.885 * r]];
    for (const [left, right] of spans)
      if (right - left > 0.22 * r) {
        for (const dz of [-0.185, 0, 0.185]) {
          box(
            rail,
            [(left + right) / 2, 2.39 * r, dz * r],
            [right - left, 0.055 * r, 0.07 * r],
            red,
            'enamel',
            zero,
            0.021 * r,
          );
          box(
            rail,
            [(left + right) / 2, 2.419 * r, dz * r],
            [right - left - 0.016 * r, 0.018 * r, 0.054 * r],
            bright,
            'brushed',
            zero,
            0.006 * r,
          );
        }
      }
    for (let i = 0; i <= xs.length; i++) {
      const x = (i / xs.length - 0.5) * (w - 0.692 * r);
      const stud = node(lid, null, null, [x, 1.856 * r, side * 1.292 * r]);
      cyl(stud, zero, 0.194 * r, 0.121 * r, red, 'enamel');
      cyl(stud, [0, 0.124 * r, 0], 0.151 * r, 0.206 * r, vermilion, 'enamel', zero, 28, 0.847);
      cyl(stud, [0, 0.226 * r, 0], 0.129 * r, 0.032 * r, black, 'gasket');
      bolt(stud, [0, 0.273 * r, 0], 0.085 * r, zero);
    }
  }
  oilCap(s, lid, r, w * 0.5 - 0.655 * r, -r * 0.791);
  nameplate(s, lid, plateX, 2.39 * r, 0.794 * r, plateWidth / 8.42);
  // Potted coils, locking tabs, short paired control leads and sleeved harness.
  const channel = node(lid, null, null, [0, 2.014 * r, 0]);
  channel.userData.kit = 'fuel';
  box(channel, zero, [w - 0.33 * r, 0.028 * r, 0.553 * r], dark, 'satin', zero, 0.012 * r);
  const offset = c.cam === 'SOHC' ? 0.118 * r : 0;
  const feed = -w * 0.5 + 0.072 * r;
  cyl(channel, [0, 0.184 * r, -0.192 * r], 0.061 * r, w - 0.14 * r, black, 'braid', X, 16);
  for (const x of xs) {
    const o = node(channel, null, null, [x, 0, offset]);
    cyl(o, zero, 0.267 * r, 0.089 * r, black, 'gasket');
    cyl(o, [0, 0.085 * r, 0], 0.231 * r, 0.125 * r, dark, 'satin');
    box(o, [0, 0.163 * r, 0], [0.555 * r, 0.184 * r, 0.444 * r], black, 'satin', zero, 0.052 * r);
    box(o, [0, 0.237 * r, 0], [0.48 * r, 0.058 * r, 0.38 * r], iron, 'satin', zero, 0.025 * r);
    box(o, [0, 0.256 * r, 0], [0.396 * r, 0.04 * r, 0.318 * r], dark, 'satin', zero, 0.016 * r);
    box(o, [0.321 * r, 0.142 * r, 0], [0.287 * r, 0.095 * r, 0.191 * r], black, 'satin', zero, 0.044 * r);
    bolt(o, [0.409 * r, 0.192 * r, 0], 0.068 * r, zero);
    box(
      o,
      [-0.369 * r, 0.156 * r, 0.04 * r],
      [0.239 * r, 0.147 * r, 0.229 * r],
      dark,
      'satin',
      zero,
      0.027 * r,
    );
    box(
      o,
      [-0.393 * r, 0.233 * r, 0.04 * r],
      [0.132 * r, 0.031 * r, 0.112 * r],
      '#d04426',
      'satin',
      zero,
      0.013 * r,
    );
    for (const k of [-1, 1]) {
      const z = 0.036 + k * 0.046;
      tube(
        channel,
        [
          [x - 0.443 * r, 0.176 * r, z * r + offset],
          [x - 0.625 * r, 0.203 * r, z * r + offset],
          [x - (0.779 + k * 0.036) * r, 0.213 * r, -0.059 * r],
          [x - (0.85 + k * 0.026) * r, 0.175 * r, -0.19 * r],
        ],
        0.022 * r,
        k === 1 ? '#925236' : '#313239',
        'rubber',
        12,
        8,
      );
    }
    cyl(channel, [x - 0.951 * r, 0.184 * r, -0.192 * r], 0.077 * r, 0.074 * r, iron, 'rubber', X, 12);
  }
  box(
    channel,
    [feed + 0.055 * r, 0.143 * r, -0.171 * r],
    [0.182 * r, 0.234 * r, 0.214 * r],
    black,
    'rubber',
    zero,
    0.035 * r,
  );
}

export function sump(s, pan, r, y, w, d, count) {
  const { node, box, cyl, bolt, ring } = s;
  const part = node(pan, null, null, [0, y, 0]);
  part.userData.kit = 'cooling';
  const grey = '#62696e';
  windageTray(s, part, r, w, d, count);
  // Asymmetric deep well, drafted walls and two rolled sealing edges.
  shell(
    s,
    part,
    zero,
    [
      [-1.13 * r, 0.49 * w, 1.32 * d, 0.243 * r, -w * 0.144],
      [-1.102 * r, 0.552 * w, 1.461 * d, 0.319 * r, -w * 0.144],
      [-1.049 * r, 0.586 * w, 1.54 * d, 0.37 * r, -w * 0.144],
      [-0.894 * r, 0.611 * w, 1.65 * d, 0.442 * r, -w * 0.144],
      [-0.717 * r, 0.65 * w, 1.69 * d, 0.414 * r, -w * 0.128],
      [-0.639 * r, 0.69 * w, 1.701 * d, 0.351 * r, -w * 0.114],
      [-0.576 * r, 0.882 * w, 1.707 * d, 0.364 * r, -w * 0.029],
      [-0.521 * r, 0.908 * w, 1.726 * d, 0.324 * r, -w * 0.015],
      [-0.439 * r, 0.941 * w, 1.76 * d, 0.342 * r],
      [-0.16 * r, 0.964 * w, 1.84 * d, 0.3 * r],
      [-0.105 * r, 0.995 * w, 1.942 * d, 0.25 * r],
    ],
    grey,
    'cast',
  );
  shell(
    s,
    part,
    zero,
    [
      [-0.149 * r, w, 2 * d, 0.282 * r],
      [-0.111 * r, w + 6, 2 * d + 4, 0.294 * r],
      [-0.044 * r, w + 6, 2 * d + 4, 0.294 * r],
      [-0.031 * r, w + 2, 2 * d, 0.294 * r],
    ],
    iron,
    'cast',
  );
  shell(
    s,
    part,
    zero,
    [
      [-0.036 * r, w + 4, 2 * d + 1, 0.285 * r],
      [0.021 * r, w + 4, 2 * d + 1, 0.285 * r],
    ],
    black,
    'gasket',
  );
  shell(
    s,
    part,
    zero,
    [
      [0.015 * r, w + 7, 2 * d + 5, 0.283 * r],
      [0.081 * r, w + 7, 2 * d + 5, 0.283 * r],
      [0.112 * r, w + 3, 2 * d, 0.273 * r],
    ],
    steel,
    'brushed',
  );
  for (let k = 0; k < 9; k++)
    box(
      part,
      [-w * 0.144, -1.137 * r, d * (k - 4) * 0.144],
      [w * 0.464, 0.067 * r, 0.055 * r],
      iron,
      'cast',
      zero,
      0.023 * r,
    );
  for (const side of [-1, 1]) {
    const o = node(part, null, null, [0, 0, 0]);
    const direction = side > 0 ? Z : [-half, 0, 0];
    for (let k = 0; k < 2 * count + 1; k++) {
      const x = (k / (count * 2) - 0.5) * (w - 0.472 * r);
      cyl(o, [x, -0.11 * r, side * 0.969 * d], r * 0.151, r * 0.125, grey, 'cast');
      bolt(o, [x, -0.217 * r, side * 0.969 * d], r * 0.078, [pi, 0, 0]);
      if (k > 0 && k < count * 2)
        box(
          o,
          [x, -0.323 * r, side * 0.898 * d],
          [0.069 * r, 0.39 * r, 0.114 * r],
          grey,
          'cast',
          [side * 0.205, 0, 0],
          0.022 * r,
        );
    }
    for (let i = 0; i < 3; i++)
      box(
        o,
        [-0.134 * w, r * (-0.696 - i * 0.119), side * d * (0.837 - i * 0.014)],
        [0.502 * w, 0.048 * r, 0.091 * r],
        grey,
        'cast',
        zero,
        0.02 * r,
      );
    if (side > 0) {
      const plug = node(o, null, null, [-0.255 * w, -0.913 * r, side * d * 0.797]);
      cyl(plug, zero, 0.228 * r, 0.17 * r, grey, 'cast', direction, 32, 0.88);
      ring(plug, [0, 0, 0.086 * r], 0.154 * r, 0.022 * r, '#c9864f', 'turned', direction);
      cyl(plug, [0, 0, 0.153 * r], 0.139 * r, 0.126 * r, bright, 'turned', direction, 6);
      cyl(plug, [0, 0, 0.218 * r], 0.066 * r, 0.008 * r, dark, 'satin', direction, 6);
    }
  }
}

// The ring gear, web, friction face, pilot and dowels share one crank angle.
// Punch the windows through the web, leaving real negative space at oblique angles.
export function flywheel(s, fly, R, mass) {
  const { node, emit, cyl, box, bolt, ring, poses } = s;
  const disc = node(fly);
  const h = min(0.17 * R, 5 + 0.45 * mass);
  const outside = [0, 0, half];
  emit(
    disc,
    'perforated-web',
    () => {
      const web = new T.Shape();
      web.absarc(0, 0, 0.934 * R, 0, tau, false);
      for (let j = 0; j < 8; j++) {
        const a = (j * pi) / 4;
        const hole = new T.Path();
        hole.absarc(0.414 * R * cos(a), 0.414 * R * sin(a), 0.101 * R, 0, tau, true);
        web.holes.push(hole);
      }
      const g = new T.ExtrudeGeometry(web, {
        depth: h,
        curveSegments: 19,
        bevelThickness: 0.46,
        bevelSize: 0.33,
        bevelSegments: 1,
      });
      g.clearGroups();
      return g.translate(0, 0, -h / 2).rotateY(half);
    },
    zero,
    [1, 1, 1],
    iron,
    'forged',
  );
  // Radial profiles run around the local Y axis, turned onto the crank.
  const rim = (key, profile, tint, finish) =>
    emit(
      disc,
      'fly-' + key,
      () => {
        const path = profile.map(([x, y]) => new T.Vector2(x * R, y));
        path.push(path[0]);
        return new T.LatheGeometry(path, 96);
      },
      zero,
      [1, 1, 1],
      tint,
      finish,
      X,
    );
  rim(
    'land',
    [
      [0.571, -h * 0.74],
      [0.801, -h * 0.74],
      [0.809, -h * 0.681],
      [0.809, h * 0.68],
      [0.797, h * 0.73],
      [0.574, h * 0.73],
      [0.565, h * 0.656],
      [0.565, -h * 0.643],
    ],
    steel,
    'turned',
  );
  rim(
    'starter',
    [
      [0.892, -h * 0.662],
      [0.939, -h * 0.662],
      [0.949, -h * 0.536],
      [0.949, h * 0.561],
      [0.935, h * 0.686],
      [0.892, h * 0.686],
    ],
    dark,
    'satin',
  );
  for (let k = 0; k < 76; k++) {
    const a = (tau * k) / 76;
    box(
      disc,
      [0, 0.967 * R * cos(a), 0.967 * R * sin(a)],
      [1.092 * h, 0.066 * R, 0.043 * R],
      steel,
      'machined',
      [a, 0, 0],
    );
  }
  for (const side of [-1, 1]) {
    const axis = side > 0 ? X : outside;
    cyl(disc, [side * h * 0.51, 0, 0], R * 0.279, h * 0.66, steel, 'turned', axis, 56);
    cyl(disc, [side * h * 0.836, 0, 0], R * 0.132, h * 0.29, dark, 'satin', axis, 36);
    ring(disc, [side * h * 0.971, 0, 0], R * 0.107, R * 0.016, bright, 'turned', axis);
    for (let i = 0; i < 8; i++) {
      const a = (tau * (i + 0.5)) / 8;
      bolt(disc, [side * h * 0.905, 0.214 * R * cos(a), 0.214 * R * sin(a)], 0.036 * R, axis);
      cyl(
        disc,
        [side * (h * 0.5 + 0.43), 0.852 * R * cos(a), 0.852 * R * sin(a)],
        0.032 * R,
        0.62,
        dark,
        'rubber',
        axis,
        20,
      );
      ring(
        disc,
        [side * (h * 0.5 + 0.44), 0.852 * R * cos(a), 0.852 * R * sin(a)],
        0.035 * R,
        0.006 * R,
        alloy,
        'machined',
        axis,
      );
    }
  }
  poses.push((deg) => {
    disc.rotation.x = (pi / 180) * deg;
  });
}

// A folded windage tray sits over the dark lower cavity. Its louvres leave
// through-slots under each throw, visible when the crank is lifted away.
function windageTray(s, part, r, w, d, count) {
  const { box, emit, cyl, bolt } = s;
  const pitch = w / count;
  const width = w - 0.37 * r;
  const depth = d * 1.775;
  box(part, [0, 0.125 * r, 0], [width, 0.036 * r, depth], black, 'rubber', zero, 0.013 * r);
  emit(
    part,
    'sump-baffle',
    () => {
      const width2 = width * 0.494,
        depth2 = depth * 0.486;
      const shape = new T.Shape();
      shape.moveTo(-width2, -depth2);
      shape.lineTo(width2, -depth2);
      shape.lineTo(width2, depth2);
      shape.lineTo(-width2, depth2);
      shape.closePath();
      for (let i = 0; i < count; i++) {
        const x = pitch * (i + 0.5 - count / 2);
        for (const sign of [-1, 1]) {
          const z = sign * d * 0.483;
          const cut = new T.Path();
          cut.absarc(x + pitch * 0.226, z, 0.117 * r, -half, half, false);
          cut.absarc(x - pitch * 0.226, z, 0.117 * r, half, pi + half, false);
          cut.closePath();
          shape.holes.push(cut);
        }
      }
      const geo = new T.ExtrudeGeometry(shape, { depth: r * 0.024, bevelEnabled: false, curveSegments: 5 });
      geo.clearGroups();
      return geo.rotateX(-half);
    },
    [0, 0.158 * r, 0],
    [1, 1, 1],
    '#777776',
    'brushed',
  );
  for (let j = 0; j < count; j++) {
    const x = pitch * (j + 0.5 - count / 2);
    for (const sign of [-1, 1]) {
      box(
        part,
        [x, 0.216 * r, sign * (0.483 * d - 0.119 * r)],
        [pitch * 0.502, r * 0.047, r * 0.136],
        iron,
        'cast',
        [sign * 0.493, 0, 0],
        0.019 * r,
      );
      cyl(part, [x, 0.198 * r, sign * 0.713 * d], 0.055 * r, 0.04 * r, bright, 'turned', zero, 10);
    }
    box(part, [x, 0.181 * r, 0], [pitch * 0.727, r * 0.072, r * 0.158], '#81858a', 'satin', zero, 0.033 * r);
  }
  for (let i = 0; i <= count; i++) {
    const x = (i / count - 0.5) * (w - 0.317 * r);
    for (const sign of [-1, 1]) bolt(part, [x, 0.134 * r, sign * 0.954 * d], 0.061 * r, zero);
  }
}

export function bearingWebs(s, parent, c, w, d, y, high, count, side) {
  const { node, cyl, box, ring, bolt } = s;
  const r = c.bore * 0.5,
    height = high - y,
    pitch = w / count;
  const tint =
    { Aluminium: '#899195', Magnesium: '#9e9f9b', Iron: '#444950', CGI: '#555956' }[c.block] || iron;
  const o = node(parent, null, null, [0, y, side * d], [0, side < 0 ? pi : 0, 0]);
  box(o, [0, height * 0.5, -0.145 * r], [w, height, 0.26 * r], tint, 'cast', zero, 0.093 * r);
  for (const level of [0.12, 0.84]) {
    box(
      o,
      [0, height * level, 0.014 * r],
      [w + 0.04 * r, 0.116 * r, 0.094 * r],
      tint,
      'cast',
      zero,
      0.041 * r,
    );
  }
  box(o, [0, height * 0.613, 0.037 * r], [w, 0.234 * r, 0.171 * r], tint, 'cast', zero, 0.065 * r);
  cyl(o, [0, height * 0.61, 0.067 * r], 0.105 * r, w + 0.192 * r, tint, 'cast', X, 18);
  for (const dir of [-1, 1]) {
    bolt(o, [dir * (w * 0.5 + 0.102 * r), height * 0.61, 0.067 * r], 0.084 * r, dir > 0 ? X : [0, 0, half]);
  }
  for (let k = 0; k <= count; k++) {
    const x = (k / count - 0.5) * (w - 0.332 * r);
    cyl(o, [x, height * 0.5, -0.002 * r], 0.159 * r, height * 0.906, tint, 'cast', zero, 20, 0.84);
    for (const level of [0.203, 0.756]) {
      cyl(o, [x, height * level, 0.083 * r], 0.163 * r, 0.232 * r, tint, 'cast', Z, 18, 0.852);
      cyl(o, [x, height * level, 0.188 * r], 0.127 * r, 0.042 * r, steel, 'turned', Z, 16);
      bolt(o, [x, height * level, 0.242 * r], 0.083 * r);
    }
    if (k === count) continue;
    const mid = pitch * (k + 0.5 - count * 0.5);
    for (const dir of [-1, 1]) {
      const dy = 0.716 * height,
        dx = dir * 0.149 * pitch;
      box(
        o,
        [mid + dir * 0.28 * pitch, height * 0.478, 0.026 * r],
        [0.079 * r, Math.hypot(dy, dx), 0.168 * r],
        tint,
        'cast',
        [0, 0, Math.atan2(dx, dy)],
        0.026 * r,
      );
    }
    cyl(o, [mid, height * 0.364, 0], 0.312 * r, 0.208 * r, tint, 'cast', Z, 32, 0.924);
    ring(o, [mid, height * 0.364, 0.104 * r], 0.243 * r, 0.042 * r, tint, 'cast', Z);
    cyl(o, [mid, height * 0.364, 0.087 * r], 0.221 * r, 0.051 * r, dark, 'gasket', Z);
    cyl(
      o,
      [mid, height * 0.364, 0.116 * r],
      0.183 * r,
      0.025 * r,
      k % 2 === 0 ? '#a8865f' : steel,
      'turned',
      Z,
    );
    ring(
      o,
      [mid, height * 0.364, 0.123 * r],
      0.171 * r,
      0.018 * r,
      k % 2 === 0 ? '#a8865f' : steel,
      'turned',
      Z,
    );
  }
  if (side > 0 && count > 1) {
    const o2 = node(o, null, null, [w * 0.5 - 0.63 * pitch, height * 0.43, 0.17 * r], [-0.36, 0, 0]);
    oilFilter(s, o2, r, min(r * 0.638, height * 0.313), tint);
  }
}

// Spin-on filter cartridge and flange with pressed anti-slip flutes.
export function oilFilter({ cyl, box, ring }, o2, r, radius, tint) {
  o2.userData.kit = 'cooling';
  cyl(o2, zero, radius * 1.12, 0.58 * r, tint, 'cast', Z, 44, 0.953);
  cyl(o2, [0, 0, 0.303 * r], radius * 1.035, 0.143 * r, dark, 'gasket', Z);
  cyl(o2, [0, 0, 0.393 * r], radius * 1.052, 0.122 * r, '#3b4953', 'satin', Z, 48, 0.972);
  cyl(o2, [0, 0, 0.971 * r], radius, 1.116 * r, '#29343c', 'enamel', Z, 48);
  for (let k = 0; k < 16; k++) {
    const a = (k * tau) / 16;
    box(
      o2,
      [radius * 0.983 * sin(a), radius * 0.983 * cos(a), 1.356 * r],
      [radius * 0.123, radius * 0.071, r * 0.313],
      '#26313a',
      'enamel',
      [0, 0, -a],
      0.021 * r,
    );
  }
  ring(o2, [0, 0, 1.496 * r], radius * 0.893, radius * 0.101, '#29343c', 'enamel', Z);
  cyl(o2, [0, 0, 1.543 * r], radius * 0.9, 0.077 * r, '#29343c', 'enamel', Z, 48, 0.94);
  ring(o2, [0, 0, 1.576 * r], radius * 0.703, radius * 0.062, '#26313a', 'enamel', Z);
  cyl(o2, [0, 0, 0.781 * r], radius * 1.004, 0.286 * r, '#d4d6d4', 'satin', Z, 48);
  cyl(o2, [0, 0, 0.971 * r], radius * 1.004, 0.067 * r, vermilion, 'enamel', Z, 48);
  for (let i = 0; i < 13; i++) {
    const a = (i - 6) * 0.059;
    box(
      o2,
      [sin(a) * radius, cos(a) * radius, 0.783 * r],
      [radius * (i % 3 === 1 ? 0.024 : 0.042), radius * 0.019, 0.206 * r],
      dark,
      'rubber',
      [0, 0, -a],
    );
  }
}
