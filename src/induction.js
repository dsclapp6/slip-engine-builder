import * as T from 'three';
import { turboCount } from './families.js';
import { turbo } from './turbo.js';
import { ductSizes } from './breathing.js';

const { abs, min, max, sin, cos, hypot, PI: pi } = Math;
const half = pi / 2,
  O = [0, 0, 0],
  X = [0, 0, -half],
  Z = [half, 0, 0];
const steel = '#aab4ba',
  alloy = '#c9c8c6',
  iron = '#59585c',
  copper = '#ad7352',
  black = '#22252a',
  brass = '#cc9446',
  gasket = '#25232b',
  boot = '#af3121',
  hot = '#ae8768';
const clamp = (n, a, b) => min(b, max(a, n));
const toGlobal = (axis, y, z) => [
  axis.y + y * cos(axis.tilt) - z * sin(axis.tilt),
  axis.z + y * sin(axis.tilt) + z * cos(axis.tilt),
];
function inBank(axis, y, z) {
  const a = y - axis.y,
    b = z - axis.z;
  return [a * cos(axis.tilt) + b * sin(axis.tilt), b * cos(axis.tilt) - a * sin(axis.tilt)];
}

// Plan in a transverse section. An exposed face gets a row of equal-length
// runners into a log manifold. When another bank occupies that space, route
// the gallery inside the shared casting and exit at the flywheel end instead.
export function planInduction(c, g) {
  const r = c.bore / 2,
    deck = g.deck + g.clearance;
  const n = c.cylinders / g.banks,
    w = g.pitch * n;
  const count = turboCount(c),
    axes = g.positions;
  const sizes = ductSizes(c);
  const front = max(...axes.map((a) => a.x)) + w / 2;
  const rear = min(...axes.map((a) => a.x)) - w / 2;
  const crank = c.stroke / 2 + min(c.stroke * 0.375, r * 0.73, c.journal * 0.6) * 1.26;
  const fit = [0, 0];
  function reserve(z, thickness) {
    fit[0] = max(fit[0], thickness - z);
    fit[1] = max(fit[1], thickness + z);
  }
  for (const axis of axes) {
    reserve(axis.z, max(1.73 * r, crank + 11) * 1.37);
    for (const d of [-1, 1]) reserve(toGlobal(axis, deck + 2.67 * r, d * 1.59 * r)[1], 0.135 * r);
  }
  const ports = [];
  const portHeight = deck + 0.456 * r;
  const radial = ['Custom', 'Radial', 'Fan'].includes(c.layout);
  for (const [bank, axis] of axes.entries()) {
    const out = sin(axis.tilt);
    const sign = abs(out) > 0.005 ? Math.sign(out) : axis.z ? Math.sign(axis.z) : bank % 2 ? -1 : 1;
    for (const exhaust of [true, false]) {
      const side = exhaust ? sign : -sign;
      const radius = exhaust ? min(c.pipe * 0.38, 0.551 * r) : min(c.throttle * 0.48, 0.637 * r);
      const branch = min((exhaust ? sizes.primary : sizes.runnerDiameter) * 0.5, 0.35 * r);
      const length = exhaust
        ? c.headerStyle === 'Cast log'
          ? r * 0.95
          : c.header * 0.102
        : c.runner * 0.188;
      const raised = exhaust ? -0.67 * r : 0.65 * r;
      let local;
      for (const gap of [clamp(length, 1.26 * r, 2.2 * r), 1.15 * r, 0.86 * r]) {
        const offset = side * (1.52 * r + gap);
        const y = portHeight + raised * min(1, gap / (1.26 * r));
        let clear = true;
        for (let k = 0; k <= 8 && clear; k++) {
          const t = k / 8;
          const [Y, Z] = toGlobal(
            axis,
            portHeight + (y - portHeight) * t * t,
            side * 1.51 * r * (1 - t) + t * offset,
          );
          const margin = (k === 8 ? radius : branch) + 0.1 * r;
          for (const other of axes) {
            if (other === axis) continue;
            const [h, d] = inBank(other, Y, Z);
            if (h > 0 && h < deck + 2.69 * r + margin && abs(d) < 1.59 * r + margin) {
              clear = false;
              break;
            }
          }
          for (const other of ports) {
            if (other.local && hypot(Y - other.y, Z - other.z) < margin + other.radius) {
              clear = false;
              break;
            }
          }
        }
        if (clear) {
          local = [y, offset];
          break;
        }
      }
      const [y, z] = toGlobal(axis, ...(local ?? [portHeight, side * 0.699 * r]));
      const tube = local ? radius : min(0.398 * r, radius);
      let end = axis.x - w / 2;
      if (!local) {
        // Do not expose a pipe running through a neighboring casting when
        // the stagger puts its end wall farther aft than this port.
        for (const other of axes) {
          const [h, d] = inBank(other, y, z);
          if (h > 0 && h < deck + 2.58 * r + tube && abs(d) < 1.54 * r + tube)
            end = min(end, other.x - w / 2);
        }
      } else reserve(z, tube + 0.18 * r);
      ports.push({ bank, side, exhaust, y, z, local, end, axis, branch, radius: tube });
    }
  }
  const rows = [];
  const D = max(c.compressor, c.turbine);
  const coldR = max(0.33 * c.compressor, min(0.61 * r, c.throttle * 0.37));
  const hotR = max(0.33 * c.turbine, min(0.57 * r, c.pipe * 0.36));
  const spacing = max(55, 0.452 * (c.compressor + c.turbine) + 12, 1.23 * (coldR + hotR) + 10);
  const main = max(coldR, hotR);
  const coldY = deck * 0.695 + spacing * 0.52,
    hotY = coldY - spacing;
  let rearX = rear - max(1.33 * r, axes.at(-1).shaft ? 132 : 0) - 1.28 * main;
  for (const side of [1, -1]) {
    const amount = side === 1 ? Math.ceil(count / 2) : Math.floor(count / 2);
    if (!amount) continue;
    // A scroll has radius D and a tangential nozzle facing along X.
    // Reserve space for the V-band elbow and the neighboring actuator.
    const pitch = max((front - rear) / amount, 3.18 * D + 0.51 * main);
    const edge = fit[side === 1 ? 1 : 0];
    const sweep = max(1.6 * D, 1.1 * D + 1.43 * main);
    const z = side * (edge + sweep + 1.26 * main);
    const hotZ = z - side * sweep,
      coldZ = hotZ;
    const centers = Array.from(
      { length: amount },
      (_, i) => (i - (amount - 1) / 2) * pitch - 0.285 * D * side,
    );
    const start = min(rear, centers[0] - 1.82 * D);
    rearX = min(rearX, start - 2 * main);
    rows.push({ side, z, hotZ, coldZ, centers, start });
  }
  const coldX = rearX - 1.6 * (coldR + hotR);
  return {
    ports,
    rows,
    deck,
    w,
    n,
    r,
    front,
    rear,
    hotY,
    coldY,
    hotR,
    coldR,
    hotX: rearX,
    coldX,
    spacing,
    radial,
  };
}

// A compound of straight lines and tangent quadratic elbows. Catmull-Rom
// splines overshoot badly when a 3 m trunk meets a 20 mm branch.
function pipe(s, parent, coords, r, tint, finish = 'stainless', round = 2 * r) {
  const points = [];
  for (const p of coords) {
    const q = new T.Vector3(...p);
    if (!points.length || q.distanceTo(points.at(-1)) > 0.005) points.push(q);
  }
  if (points.length < 2) return;
  const key = 'plumbing' + [coords, r, round];
  s.emit(
    parent,
    key,
    () => {
      const curve = new T.CurvePath();
      let last = points[0];
      for (let i = 1; i < points.length - 1; i++) {
        const p = points[i],
          a = points[i - 1],
          b = points[i + 1];
        const L = p.distanceTo(a),
          R = p.distanceTo(b);
        const d = min(0.48 * L, 0.48 * R, round);
        const entry = p.clone().lerp(a, d / L),
          exit = p.clone().lerp(b, d / R);
        curve.add(new T.LineCurve3(last, entry));
        curve.add(new T.QuadraticBezierCurve3(entry, p, exit));
        last = exit;
      }
      curve.add(new T.LineCurve3(last, points.at(-1)));
      // Parameterize by segment to retain small fillets next to long pipes.
      const route = new T.Curve();
      const at = (t, v = new T.Vector3()) => {
        const u = t * curve.curves.length,
          i = min(curve.curves.length - 1, Math.floor(u));
        return curve.curves[i].getPoint(u - i, v);
      };
      route.getPointAt = route.getPoint = at;
      route.getTangentAt = (t, v = new T.Vector3()) =>
        v.subVectors(at(min(1, t + 0.00001)), at(max(0, t - 0.00001))).normalize();
      return new T.TubeGeometry(route, curve.curves.length * 6, r, 16, false);
    },
    O,
    [1, 1, 1],
    tint,
    finish,
  );
}

function clampBand(s, parent, at, R, axis = X, rubber = false) {
  const a = s.node(parent, null, null, at, axis);
  s.cyl(a, O, R * 1.09, 0.67 * R, rubber ? boot : iron, rubber ? 'rubber' : 'cast', O, 24);
  for (const d of [-1, 1]) s.ring(a, [0, d * 0.225 * R, 0], R * 1.094, R * 0.061, alloy, 'turned');
}

function inlet(s, port, at, r) {
  const elbow = s.node(port, 'induction', null, at);
  const butterfly = s.node(elbow, null, null, [r * 0.43, 0, 0]);
  s.cyl(elbow, O, 1.08 * r, 0.16 * r, steel, 'machined', X);
  s.cyl(elbow, [r * 0.09, 0, 0], r, 0.02 * r, black, 'rubber', X);
  s.emit(
    elbow,
    'throttle-bell',
    () =>
      new T.LatheGeometry(
        [
          [0.91, 0.02],
          [1.1, 0.02],
          [1.052, 0.42],
          [1.088, 0.97],
          [1.025, 1.08],
          [0.933, 1.067],
          [0.902, 0.2],
          [0.91, 0.02],
        ].map((p) => new T.Vector2(...p)),
        48,
      ),
    O,
    [r, r, r],
    iron,
    'cast',
    X,
  );
  for (const u of [0.22, 0.81, 1.04]) s.ring(elbow, [u * r, 0, 0], r * 1.016, 0.07 * r, alloy, 'turned', X);
  s.cyl(butterfly, O, 0.874 * r, 1.1, brass, 'machined', X, 32);
  s.cyl(butterfly, O, 0.05 * r, 2 * r, steel, 'polish', Z, 12);
  s.poses.push((_, p) => (butterfly.rotation.z = -half * p.throttle));
}

function runners(s, c, g, plan, port, root) {
  const { r, deck, n, w, rows } = plan;
  const { axis, side, exhaust, radius, branch, bank, local, end } = port;
  const kind = exhaust ? 'exhaust' : 'induction',
    material = exhaust ? (c.exhaustMaterial === 'Titanium' ? '#7c8491' : hot) : iron;
  const style = exhaust ? (c.headerStyle === 'Cast log' ? 'cast' : 'stainless') : 'cast';
  const receiver = s.node(root, kind, null, [axis.x, axis.y, axis.z], [axis.tilt, 0, 0]);
  const targetY = deck + 0.456 * r;
  const exitZ = side * 0.699 * r;
  if (!local) {
    const z = exitZ;
    const x = end - axis.x;
    s.cyl(receiver, [x - 0.17 * r, targetY, z], radius * 1.05, 0.52 * r, material, style, X, 28);
    s.ring(receiver, [x - 0.33 * r, targetY, z], radius * 1.08, radius * 0.149, steel, 'turned', X);
    if (!rows.length && !exhaust && c.aspiration !== 'Supercharger') {
      const bell = s.node(receiver, null, null, [x - 0.41 * r, targetY, z], [0, pi, 0]);
      inlet(s, bell, O, radius);
    }
    return;
  }
  const [height, offset] = local;
  const start = -w / 2,
    stop = w / 2 - 0.24 * r;
  const log = s.node(receiver, null, null, [0, height, offset]);
  s.cyl(log, [(start + stop) / 2, 0, 0], radius, stop - start, material, style, X, 40);
  for (const x of [start, stop]) {
    s.cyl(log, [x, 0, 0], radius * 1.033, r * 0.095, steel, 'turned', X, 36);
    s.ring(log, [x, 0, 0], radius, 0.055 * r, exhaust ? copper : steel, 'machined', X);
  }
  if (!exhaust && !rows.length && c.aspiration !== 'Supercharger') {
    inlet(s, log, [stop, 0, 0], radius);
  }
  for (let i = 0; i < n; i++) {
    const x = ((n - 1) / 2 - i) * g.pitch;
    const run = s.node(receiver, kind, i * g.banks + bank + 1, [x, 0, 0]);
    const bend = c.headerStyle === 'Tri-Y' && exhaust ? (i % 2 ? 1 : -1) * min(0.29 * g.pitch, 0.67 * r) : 0;
    const lean = side * 1.53 * r;
    pipe(
      s,
      run,
      [
        [0, targetY, side * 1.42 * r],
        [0, targetY, lean],
        [0, targetY, offset],
        [bend, height, offset],
      ],
      branch,
      material,
      style,
      0.58 * r,
    );
    s.box(run, [0, targetY, lean], [branch * 2.84, branch * 2.16, 0.118 * r], iron, 'forged', O, 0.052 * r);
    for (const d of [-1, 1])
      s.bolt(run, [d * branch * 1.23, targetY, side * 1.614 * r], min(0.082 * r, branch * 0.217), [
        side * half,
        0,
        0,
      ]);
    for (const t of [1.595, 1.681])
      s.ring(run, [0, targetY, side * t * r], branch, branch * 0.065, steel, 'weld', Z);
    s.ring(log, [x, 0, 0], radius, 0.047 * r, steel, 'machined', X);
    if (!exhaust) {
      const fuel = s.node(run, null, null, [0, targetY + 0.4 * r, side * 1.747 * r]);
      fuel.userData.kit = 'fuel';
      s.cyl(fuel, [0, -0.166 * r, 0], 0.127 * r, 0.59 * r, brass, 'turned', O, 14);
      s.cyl(fuel, O, 0.185 * r, 0.36 * r, black, 'rubber');
      s.ring(fuel, [0, 0.147 * r, 0], 0.18 * r, 0.025 * r, brass, 'turned');
      s.box(fuel, [0, 0.07 * r, side * 0.22 * r], [0.273 * r, 0.18 * r, 0.22 * r], black, 'rubber', O, 1);
      if (i === 0)
        s.cyl(fuel, [-x, 0.034 * r, 0], 0.097 * r, (n - 1) * g.pitch + 0.87 * r, boot, 'anodized', X, 18);
    }
  }
}

function transverse(s, c, plan, port, frame) {
  const { hotX, coldX, hotY, coldY, hotR, coldR, rows, r } = plan;
  const { exhaust, y, z, end, radius } = port;
  const item = s.node(frame, exhaust ? 'exhaust' : 'induction');
  const X0 = exhaust ? hotX : coldX,
    Y = exhaust ? hotY : coldY;
  const bore = min(radius, exhaust ? hotR : coldR);
  if (!rows.length) {
    if (exhaust) {
      const length = 1.755 * r;
      s.cyl(item, [end - length / 2, y, z], radius, length, hot, 'stainless', X);
      s.cyl(item, [end - length, y, z], radius * 0.906, 1, black, 'satin', X);
      s.ring(item, [end - length, y, z], radius * 0.932, 0.064 * r, steel, 'turned', X);
    }
    return;
  }
  // Keep the straight run outside every bank before changing direction.
  // The bends occupy two separate transverse planes behind the flywheel.
  const space = end - X0;
  const neck = min(2.1 * bore, space * 0.43);
  pipe(
    s,
    item,
    [
      [end, y, z],
      [X0 + neck, y, z],
      [X0, y, z],
      [X0, Y, z],
    ],
    bore,
    exhaust ? hot : iron,
    exhaust ? 'stainless' : 'brushed',
    neck,
  );
  clampBand(s, item, [end - min(0.53 * space, 0.722 * r), y, z], bore, X, !exhaust);
}

function accessories(s, c, plan, frame) {
  const { rows, coldY, hotY, hotX, coldX, coldR, hotR, r, ports, spacing } = plan;
  if (!rows.length) return;
  const D = max(c.compressor, c.turbine);
  // A separate charge rail and exhaust rail supply all units in parallel.
  // Their two transverse feeds also connect banks without a dedicated unit.
  for (const exhaust of [true, false]) {
    const parent = s.node(frame, exhaust ? 'exhaust' : 'induction');
    const Y = exhaust ? hotY : coldY,
      R = exhaust ? hotR : coldR,
      A = exhaust ? hotX : coldX;
    const tone = exhaust ? hot : iron,
      style = exhaust ? 'stainless' : 'brushed';
    const levels = ports.filter((p) => p.exhaust === exhaust).map((p) => p.z);
    for (const row of rows) levels.push(exhaust ? row.hotZ : row.coldZ);
    const minZ = min(...levels) - R * 0.13,
      maxZ = max(...levels) + R * 0.13;
    s.cyl(parent, [A, Y, (minZ + maxZ) / 2], R, maxZ - minZ, tone, style, Z, 32);
    for (const z of [minZ, maxZ]) s.ring(parent, [A, Y, z], R, R * 0.073, steel, 'turned', Z);
    for (const row of rows) {
      const { side, centers } = row;
      const direction = exhaust ? side : -side;
      const end = centers.at(-1) + max(exhaust ? 0.375 * D : -3 * D, direction * 1.506 * D + 1.09 * R);
      const L = exhaust ? row.hotZ : row.coldZ;
      // Radiused corner unions at the ends of the supply rails.
      s.cyl(parent, [(A + end) * 0.5, Y, L], R, end - A, tone, style, X, 36);
      s.emit(
        parent,
        'junction-ball',
        () => new T.SphereGeometry(1, 22, 16),
        [A, Y, L],
        [R * 1.012, R * 1.012, R * 1.012],
        tone,
        style,
      );
      for (const x of [A + 1.17 * R, end - 0.57 * R]) clampBand(s, parent, [x, Y, L], R, X, !exhaust);
      s.cyl(parent, [end, Y, L], R * 1.041, R * 0.233, steel, 'turned', X, 32, 0.934);
      const diameter = exhaust ? c.turbine : c.compressor;
      const tube = diameter * 0.304;
      for (const x of centers) {
        const entry = x + direction * 1.106 * diameter;
        const nozzle = row.z - side * 0.5725 * diameter;
        const elbow = x + direction * 1.506 * D;
        pipe(
          s,
          parent,
          [
            [entry, Y, nozzle],
            [elbow, Y, nozzle],
            [elbow, Y, L],
          ],
          tube,
          tone,
          style,
          0.53 * D,
        );
        clampBand(s, parent, [entry + direction * 0.149 * diameter, Y, nozzle], tube, X, !exhaust);
        s.ring(parent, [elbow, Y, L + side * 0.89 * R], tube * 1.05, tube * 0.072, alloy, 'weld', Z);
      }
    }
  }
  for (const row of rows) {
    const { side, z } = row;
    for (const x of row.centers) {
      const mount = s.node(
        frame,
        'induction',
        null,
        [x, coldY, z],
        [side === 1 ? -half : half, side === 1 ? 0 : pi, 0],
      );
      // The mirrored pair has the two tangential nozzles facing ±X. The
      // compressor inlet faces up and the turbine exhaust points down.
      turbo(s, c, mount, O, O, spacing);
      const down = s.node(frame, 'exhaust', null, [x, hotY, z]);
      const R = c.turbine * 0.481;
      const base = -0.494 * c.turbine;
      const outlet = side * 1.01 * D;
      const drop = base - 1.228 * D;
      pipe(
        s,
        down,
        [
          [0, base, 0],
          [0, drop, 0],
          [0, drop, outlet],
        ],
        R,
        copper,
        'stainless',
        0.81 * D,
      );
      s.cyl(
        down,
        [0, base - 0.054 * c.turbine, 0],
        0.591 * c.turbine,
        0.129 * c.turbine,
        steel,
        'turned',
        O,
        36,
        0.906,
      );
      clampBand(s, down, [0, base - 0.187 * c.turbine, 0], R, O);
      s.cyl(down, [0, drop, outlet], R * 0.97, 1, black, 'satin', Z, 36);
      s.ring(down, [0, drop, outlet], R, R * 0.077, steel, 'turned', Z);
      // A saddle clamps each shaft cartridge to the hot-side log.
      const span = abs(row.hotZ - z);
      const post = s.node(frame, 'induction', null, [x, hotY + 0.49 * spacing, z]);
      s.box(
        post,
        [0, 0, -side * span * 0.5],
        [0.19 * D, min(0.13 * D, spacing * 0.18), span],
        iron,
        'forged',
        O,
        0.028 * D,
      );
      s.cyl(post, [0, -spacing * 0.245, -side * span], 0.133 * D, 0.565 * spacing, steel, 'cast', O, 20);
      s.bolt(post, [0, 0.058 * D, -side * span], 0.078 * D, O);
    }
  }
}

export function mountInduction(s, c, g) {
  const plan = planInduction(c, g);
  const frame = s.node(s.root, 'induction');
  for (const port of plan.ports) {
    runners(s, c, g, plan, port, frame);
    transverse(s, c, plan, port, frame);
  }
  accessories(s, c, plan, frame);
  s.cuts.push((v) => {
    // No orphaned turbos in section view. The entire assembly lifts
    // together, with the header and charge couplers still attached.
    frame.visible = v.mode !== 'internals' && (v.mode !== 'cutaway' || v.cut < 0.73 || v.isolate);
    frame.position.x = -v.explode * 3.9 * plan.r;
  });
  return { ...plan, duct: pipe };
}
