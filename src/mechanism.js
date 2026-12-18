// All dimensions are millimetres. +X points at the timing cover. Cylinders are
// numbered from the timing end, odd cylinders on the near bank of a split motor.
import * as T from 'three';
import { driveBlower } from './blower.js';
import { mountInduction } from './induction.js';
import { radialBarrels, radialCase, towerDrive } from './radial.js';
import { lowerHardware, valveParts } from './forged.js';
import { bearingWebs, flywheel, headHousing, sump } from './castings.js';
import { finishMaterial } from './surfaces.js';
import { makeRotary } from './rotary.js';
import { makeOpposed } from './opposed.js';
import { rotary, opposed } from './families.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const pi = Math.PI,
  half = pi / 2,
  tau = 2 * pi,
  rad = pi / 180;
const { min, max, sin, cos, sqrt, abs } = Math;
const zero = [0, 0, 0],
  X = [0, 0, -half],
  Z = [half, 0, 0];
const steel = '#b0bec9',
  dark = '#323c48',
  black = '#141921',
  silver = '#e1e6ed',
  brass = '#dc994b',
  copper = '#c77749',
  red = '#da3118',
  iron = '#596371';
const clamp = (x, a, b) => min(b, max(a, x));

export const mapRanges = { heat: [20, 1000], stress: [0, 1.5], pressure: [0, 120] };
const palette = ['#2446de', '#00bbff', '#45ebad', '#ffd447', '#ff642a', '#ec1537'].map((c) => new T.Color(c));
const color = new T.Color();
export function mapColor(map, value) {
  const [low, high] = mapRanges[map];
  const t = clamp((value - low) / (high - low), 0, 1) * (palette.length - 1);
  const i = min(palette.length - 2, Math.floor(t));
  return '#' + color.lerpColors(palette[i], palette[i + 1], t - i).getHexString();
}

// The rod has constant pin spacing even away from TDC. The crank pin's Z
// excursion is cancelled by the rod's tilt in the local reference frame.
export function joint(rod, stroke, degrees) {
  const a = degrees * rad;
  const y = stroke * 0.5 * cos(a),
    z = stroke * 0.5 * sin(a);
  return { a, y, z, tilt: -Math.asin(z / rod) };
}

// A primitive, however often repeated, is submitted in one draw per finish.
// Keep the kinematic tree separate from the draw tree so picking and maps
// identify each individual instance, including each moving valve.
function workshop(c) {
  const heavy = c.cylinders > 20;
  const group = new T.Group(),
    root = new T.Group(),
    batches = new Map(),
    materials = new Map(),
    shapes = new Map(),
    poses = [],
    cuts = [];
  const lookup = (map, key, factory) => {
    if (!map.has(key)) map.set(key, factory());
    return map.get(key);
  };
  function material(finish) {
    return lookup(materials, finish, () => {
      if (finish === 'guide') return new T.MeshBasicMaterial({ color: '#ffce88' });
      if (finish === 'gas') {
        const m = new T.MeshBasicMaterial({ transparent: true, opacity: 0.77, depthWrite: false });
        const phase = { value: 0 },
          mapped = { value: 0 };
        poses.push((a) => {
          phase.value = a * rad;
        });
        cuts.push((v) => {
          mapped.value = v.map === 'none' ? 0 : 1;
        });
        m.onBeforeCompile = (shader) => {
          shader.uniforms.flamePhase = phase;
          shader.uniforms.gasMap = mapped;
          shader.vertexShader =
            'varying vec3 wall; varying vec3 eye;\n' +
            shader.vertexShader.replace(
              '#include <project_vertex>',
              `#include <project_vertex>
              wall=position;
              eye=normalize(normalMatrix*mat3(instanceMatrix)*normal);`,
            );
          shader.fragmentShader =
            'varying vec3 wall; varying vec3 eye; uniform float flamePhase;uniform float gasMap;\n' +
            shader.fragmentShader.replace(
              '#include <color_fragment>',
              `#include <color_fragment>
              float facing=abs(normalize(eye).z);
              float y=wall.y+.5;
              float hot=smoothstep(.02,.45,diffuseColor.r-diffuseColor.b);
              vec3 q=wall*vec3(5.,6.,5.);
              q.y+=2.*sin(flamePhase)+2.*y;
              q+=sin(q.zxy+flamePhase)*.83+sin(q.yzx*2.2-flamePhase)*.33;
              float cloud=sin(q.x)*sin(q.y)*sin(q.z)+.32*sin(q.z*3.+q.y*4.)*sin(q.x*2.);
              float density=clamp(.6+.24*cloud+.24*y,.22,1.);
              float ignition=hot*smoothstep(.43,.83,diffuseColor.g+.19)*smoothstep(.1,.8,y);
              vec3 fireColor=diffuseColor.rgb*(.31+density+hot*.49);
              fireColor+=vec3(1.7,.45,.07)*hot*pow(density,4.)+vec3(2.2,1.05,.27)*ignition;
              diffuseColor.rgb=mix(fireColor,diffuseColor.rgb,gasMap);
              diffuseColor.a*=mix(clamp((.3+.52*facing)*(.29+density*.55+hot*.3),.08,.97),.88,gasMap);`,
            );
        };
        return m;
      }
      return finishMaterial(finish);
    });
  }
  function node(parent, part, id, pos = zero, rot = zero) {
    const o = new T.Group();
    o.userData = {
      part: part ?? parent.userData.part,
      id: id ?? parent.userData.id,
      kit: parent.userData.kit,
    };
    o.position.fromArray(pos);
    o.rotation.set(...rot);
    parent.add(o);
    return o;
  }
  // A hidden ancestor also hides all the descendants it drives.
  function walk(o, visible) {
    o.userData.shown = visible && o.visible;
    if (o.userData.shown) {
      o.updateMatrix();
      if (o.parent) o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix);
      else o.matrixWorld.copy(o.matrix);
    }
    for (const child of o.children) walk(child, o.userData.shown);
  }
  const local = new T.Object3D();
  function emit(parent, key, factory, pos, size, tint, finish = 'machined', rot = zero) {
    const batch = lookup(batches, key + ':' + finish, () => ({
      geometry: lookup(shapes, key, factory),
      finish,
      items: [],
      indices: [],
    }));
    local.position.fromArray(pos);
    local.rotation.set(...rot);
    local.scale.fromArray(size);
    local.updateMatrix();
    batch.items.push({
      parent,
      tint: new T.Color(tint),
      offset: local.matrix.clone(),
      color: new T.Color(tint),
    });
  }
  function box(o, pos, size, tint, finish, rot, bevel = 0) {
    if (!bevel || (heavy && bevel < 1))
      emit(o, 'box', () => new T.BoxGeometry(), pos, size, tint, finish, rot);
    else
      emit(
        o,
        'round' + size + bevel,
        () => new RoundedBoxGeometry(...size, 1, bevel),
        pos,
        [1, 1, 1],
        tint,
        finish,
        rot,
      );
  }
  function cyl(o, pos, radius, length, tint, finish, rot, segments = 32, taper = 1) {
    if (heavy && radius < 20) segments = Math.min(segments, 16);
    else if (radius > 24 && segments >= 24) segments = Math.max(segments, 56);
    emit(
      o,
      'cyl' + segments + ',' + taper,
      () => new T.CylinderGeometry(taper, 1, 1, segments),
      pos,
      [radius, length, radius],
      tint,
      finish,
      rot,
    );
  }
  function ring(o, pos, radius, width, tint, finish, rot) {
    const ratio = +clamp(width / radius, 0.012, 0.35).toFixed(2);
    emit(
      o,
      'ring' + ratio,
      () => new T.TorusGeometry(1, ratio, heavy ? 4 : 9, heavy ? 20 : 48).rotateX(half),
      pos,
      [radius, radius, radius],
      tint,
      finish,
      rot,
    );
  }
  function tube(o, points, radius, tint, finish, steps = 24, segments = 12) {
    if (!heavy && radius > 8) segments = Math.max(20, segments);
    emit(
      o,
      'tube' + points + ',' + steps + ',' + segments + ',' + radius,
      () =>
        new T.TubeGeometry(
          new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))),
          steps,
          radius,
          segments,
          false,
        ),
      zero,
      [1, 1, 1],
      tint,
      finish,
    );
  }
  function bolt(o, pos, radius, rot = Z) {
    cyl(o, pos, radius * 1.32, radius * 0.47, iron, 'turned', rot, heavy ? 12 : 24);
    if (heavy) {
      cyl(o, pos, radius, radius * 1.25, steel, 'turned', rot, 6);
      return;
    }
    const scale = [radius, radius, radius];
    // Chamfered six-flat fastener with an inset drive, inner walls and washer.
    emit(
      o,
      'socket-bolt',
      () => {
        const path = [
          [0.032, -0.64],
          [0.83, -0.64],
          [1, -0.49],
          [1, 0.53],
          [0.86, 0.687],
          [0.492, 0.687],
          [0.407, 0.58],
          [0.407, 0.25],
        ];
        const g = new T.LatheGeometry(
          path.map((p) => new T.Vector2(...p)),
          6,
        ).toNonIndexed();
        g.computeVertexNormals();
        return g;
      },
      pos,
      scale,
      '#d9d9d6',
      'turned',
      rot,
    );
    cyl(o, pos, radius * 0.452, radius * 0.544, '#17191b', 'satin', rot, 6);
  }
  function finish() {
    for (const b of batches.values()) {
      const m = new T.InstancedMesh(b.geometry, material(b.finish), b.items.length);
      m.instanceMatrix.setUsage(T.DynamicDrawUsage);
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = b.finish !== 'gas' && b.finish !== 'guide';
      m.userData.select = (index) => b.indices[index]?.parent.userData;
      if (b.finish === 'gas' || b.finish === 'guide') m.raycast = () => {};
      group.add(m);
      b.mesh = m;
    }
  }
  const matrix = new T.Matrix4(),
    selected = new T.Color('#ff8a4a');
  function sync(changed, pressures) {
    walk(root, true);
    for (const b of batches.values()) {
      const m = b.mesh;
      let count = 0;
      for (const item of b.items) {
        const { parent, offset } = item;
        if (!parent.userData.shown || item.hidden) continue;
        b.indices[count] = item;
        m.setMatrixAt(count, matrix.multiplyMatrices(parent.matrixWorld, offset));
        if (changed || pressures || b.finish === 'gas') {
          m.setColorAt(count, parent.userData.dynamic || item.color);
        }
        ++count;
      }
      m.count = count;
      m.visible = !!count;
      m.instanceMatrix.needsUpdate = true;
      if (count && (changed || pressures || b.finish === 'gas')) m.instanceColor.needsUpdate = true;
    }
  }
  function paint(view, point) {
    const installed = view.installed && new Set(view.installed);
    const heat = view.map === 'heat',
      stress = view.map === 'stress';
    const colors = {};
    if (heat || stress)
      for (const [key, value] of Object.entries(point.parts)) {
        colors[key] = new T.Color(mapColor(view.map, heat ? value.temp : value.stress));
      }
    for (const b of batches.values()) {
      for (const item of b.items) {
        const { part, id } = item.parent.userData;
        const active = view.selected === part && (!view.cylinder || id == null || view.cylinder === id);
        item.hidden = installed
          ? !installed.has(item.parent.userData.kit || part) || b.finish === 'gas' || b.finish === 'guide'
          : view.isolate && view.selected && (!active || b.finish === 'guide');
        item.color.copy(item.tint);
        if (colors[part]) item.color.lerp(colors[part], 0.86);
        else if (view.map === 'pressure') item.color.multiplyScalar(0.32);
        if (view.selected && !view.isolate) {
          if (active) item.color.lerp(selected, heat || stress ? 0.16 : 0.56).multiplyScalar(1.32);
          else item.color.multiplyScalar(0.52);
        }
      }
    }
  }
  function dispose() {
    for (const { mesh } of batches.values()) mesh?.dispose();
    for (const m of materials.values()) m.dispose();
    for (const g of shapes.values()) g.dispose();
    group.clear();
  }
  return { group, root, node, emit, box, cyl, ring, tube, bolt, poses, cuts, finish, sync, paint, dispose };
}

// Closed, plane-cut castings. The exposed face ends at the true intersection
// between the cutting plane and the bore (including the through-hole case).
function casting(w, d, r, cut) {
  const top = (cut * 2 - 1) * d;
  const shape = new T.Shape();
  shape.moveTo(-w, d);
  shape.lineTo(-w, top);
  if (top < -r) {
    const hole = new T.Path();
    hole.absarc(0, 0, r, 0, tau, false);
    shape.holes.push(hole);
  } else if (top < r) {
    const a = Math.asin(top / r);
    shape.absarc(0, 0, r, pi - a, a, true);
  }
  shape.lineTo(w, top);
  shape.lineTo(w, d);
  shape.closePath();
  return new T.ExtrudeGeometry(shape, {
    depth: 1,
    bevelEnabled: false,
    curveSegments: 20,
  }).rotateX(-half);
}

// Each cylinder gets a stepped aluminium/iron water jacket and steel liner.
function liners(s, c, g, bank, xs, base, depth, reversed) {
  const { node, emit, box, cyl, bolt, cuts } = s;
  const r = c.bore * 0.5,
    pitch = g.pitch,
    height = g.deck - base;
  const tint =
    { Aluminium: '#8997a7', Iron: '#454e56', Magnesium: '#acb0ac', CGI: '#5e625f' }[c.block] || iron;
  if (c.layout === 'Radial' || c.layout === 'Fan' || c.layout === 'Custom')
    return radialBarrels(s, c, g, bank, xs, base, tint);
  const shell = node(bank, 'block', null, zero, [0, reversed ? pi : 0, 0]);
  const front = node(shell),
    back = node(shell);
  const layers = [
    [base + 0.075 * r, height - 0.225 * r, depth, r, tint, 'cast'],
    [base, 0.075 * r, depth + 2, r, steel, 'machined'],
    [g.deck - 0.15 * r, 0.11 * r, depth + 3, r, silver, 'machined'],
    [g.deck - 0.04 * r, 0.04 * r, depth + 3.4, r, brass, 'machined'],
  ];
  // One geometry per profile shared by the full row, even while scrubbing.
  for (const [y, h, d, radius, col, finish] of layers) {
    const key = 'bore' + [d, radius, reversed, y];
    const section = new T.BufferGeometry();
    let prev;
    cuts.push((v) => {
      const t = clamp(v.mode === 'cutaway' ? v.cut : 0, 0, 0.999);
      if (t === prev) return;
      prev = t;
      const next = casting(pitch / 2, d, radius, t);
      section.dispose();
      section.copy(next);
      section.clearGroups();
      next.dispose();
    });
    xs.forEach((x, i) => {
      const o = node(shell, 'block', i * g.banks + g.bankIndex + 1, [x * (reversed ? -1 : 1), y, 0]);
      emit(o, key, () => section, zero, [1, h, 1], col, finish);
    });
  }
  for (const side of [-1, 1]) {
    const o = side > 0 ? front : back;
    const w = pitch * xs.length;
    box(o, [0, base + height * 0.38, side * depth], [w, 0.11 * r, 6], tint, 'cast', zero, 1);
    for (let i = 0; i <= xs.length; i++) {
      const x = (i / xs.length - 0.5) * (w - 10);
      box(o, [x, base + height / 2, side * depth], [r * 0.27, height, 8], tint, 'cast', zero, 2);
      for (const y of [base + 7, g.deck - 12]) bolt(o, [x, y, side * (depth + 5)], 3.8);
    }
    for (const x of xs) {
      const plug = node(o, null, null, [x, base + height * 0.66, side * depth], [0, side < 0 ? pi : 0, 0]);
      for (const lean of [-1, 1]) {
        box(
          plug,
          [lean * pitch * 0.292, -height * 0.081, 0],
          [r * 0.091, height * 0.94, 7],
          tint,
          'cast',
          [0, 0, lean * -0.28],
          1.4,
        );
      }
      cyl(plug, zero, r * 0.36, 7, tint, 'cast', Z);
      s.ring(plug, [0, 0, 3.1], r * 0.33, r * 0.038, steel, 'turned', Z);
      s.ring(plug, [0, 0, 4], r * 0.291, r * 0.018, dark, 'turned', Z);
      for (const level of [0.11, 0.27])
        box(plug, [0, -height * (0.66 - level), 0], [pitch * 0.76, r * 0.041, 5], tint, 'cast', zero, 0.78);
      cyl(o, [x, base + height * 0.66, side * (depth + 2)], r * 0.29, 4, brass, 'machined', Z);
    }
  }
  // Cast end faces have coolant passages, oil galleries and two mounting webs.
  for (const face of [-1, 1]) {
    const plate = node(
      shell,
      null,
      null,
      [(face * pitch * xs.length) / 2, base + height * 0.5, 0],
      [0, face * half, 0],
    );
    for (const side of [-1, 1]) {
      const bridge = node(plate, null, null, [side * depth * 0.56, 0, 0]);
      box(bridge, zero, [r * 0.22, height * 0.92, 6], tint, 'cast', zero, 1.85);
      for (const offset of [-0.295, 0.295]) {
        cyl(bridge, [0, height * offset, 2], r * 0.192, 11, tint, 'cast', Z);
        cyl(bridge, [0, height * offset, 7.6], r * 0.128, 1.6, dark, 'machined', Z);
        bolt(bridge, [0, height * offset, 8.6], r * 0.079, Z);
      }
      cuts.push((v) => {
        bridge.visible = v.mode !== 'cutaway' || -face * side * 0.56 < 1 - 2 * v.cut - 0.1;
      });
    }
  }
  const seams = node(shell);
  for (let i = 0; i <= xs.length; i++) {
    const x = (i - xs.length / 2) * pitch;
    const wall = max(1.4, c.wall * 0.72);
    // These strips mark the section edges of the water jacket dividers.
    box(seams, [x, base + height * 0.5, 0], [wall, height - 5, 0.78], dark, 'cast');
    for (const y of [base + height * 0.165, base + height * 0.83]) {
      cyl(seams, [x, y, 0.5], wall * 0.68, 1, brass, 'machined', Z, 12);
      cyl(seams, [x, y, 1.1], wall * 0.39, 1, black, 'rubber', Z, 12);
    }
  }
  cuts.push((v) => {
    seams.visible = v.mode === 'cutaway' && v.cut > 0.02;
    seams.position.z = depth * (1 - 2 * v.cut);
    shell.visible = v.mode !== 'internals';
    shell.position.y = v.explode * 0.95 * r;
    shell.position.z = v.explode * (reversed ? 1 : -1) * r * 4.7;
    front.visible = v.mode !== 'cutaway' || v.cut < 0.02;
  });
}

// The free ends carry a web and a counterweight. Staggered pins share the
// centreline main journal. Exploding the engine preserves crank phase.
function rotating(s, c, g, bank, x, width, id) {
  const { node, cyl, cuts } = s;
  const r = c.bore / 2,
    crown = g.crownHeight,
    length = c.rod;
  const center = node(bank, 'crank', id, [x, 0, 0]);
  const thrower = node(center),
    rod = node(center, 'rods'),
    piston = node(center, 'piston');
  lowerHardware(s, c, g, thrower, rod, piston, width);
  const charge = node(center, 'piston');
  cyl(charge, zero, r * 0.957, 1, 'white', 'gas');
  const gas = new T.Color(),
    hot = new T.Color('#ff4603'),
    fresh = new T.Color('#5bd8ff'),
    burned = new T.Color('#e97013'),
    peak = new T.Color('#fff6b9'),
    waste = new T.Color('#8b7b70');
  const pressure = new T.Color();
  let pull = 0;
  cuts.push((view) => {
    pull = view.explode;
    // Displace along global -Y, not the bank's bore axis; all split pins
    // must remain on one shaft while their rods separate.
    thrower.position.set(0, -pull * 1.8 * r * cos(bank.rotation.x), pull * 1.8 * r * sin(bank.rotation.x));
  });
  return (deg, state, view) => {
    const { a, y, z, tilt } = joint(length, c.stroke, deg);
    thrower.rotation.x = a;
    rod.position.set(0, y, z);
    rod.rotation.x = tilt;
    piston.position.y = g.deck - crown - state.travel + pull * r * 1.42;
    charge.visible =
      view.mode !== 'exploded' &&
      view.mode !== 'assembled' &&
      (view.map === 'pressure' || (view.mode === 'cutaway' && view.map === 'none'));
    const d = g.clearance + state.travel;
    charge.position.y = g.deck + g.clearance - d / 2;
    charge.scale.y = d;
    if (view.map === 'pressure') {
      pressure.set(mapColor('pressure', state.pressure));
      piston.userData.dynamic = pressure;
      charge.userData.dynamic = gas.copy(pressure);
    } else {
      piston.userData.dynamic = null;
      const fire = state.flame;
      if (state.burned === 0 && deg < 180) gas.copy(fresh).lerp(waste, deg / 180);
      else if (deg < 180)
        gas
          .copy(hot)
          .lerp(burned, deg / 180)
          .lerp(peak, fire);
      else if (deg < 360 && c.strokes !== 2)
        gas.copy(burned).lerp(waste, (deg - 180) / 120 > 1 ? 1 : (deg - 180) / 120);
      else if (c.strokes === 6 && deg < 720) gas.copy(waste).lerp(fresh, 0.32);
      else
        gas
          .copy(fresh)
          .lerp(hot, clamp(state.burned * 1.8, 0, 1))
          .lerp(peak, fire * 0.7);
      charge.userData.dynamic = gas;
    }
  };
}

function wheel(s, root, x, y, z, R, ratio, tint, spokes, teeth = 0) {
  const { node, cyl, ring, bolt, box, poses } = s;
  const o = node(root, null, null, [x, y, z]);
  cyl(o, zero, R * 0.905, R * 0.28, black, 'rubber', X, 52);
  cyl(o, [R * 0.07, 0, 0], R * 0.85, R * 0.17, dark, 'cast', X, 44);
  ring(o, [R * 0.13, 0, 0], R * 0.855, R * 0.08, tint, 'machined', X);
  ring(o, [R * 0.19, 0, 0], R * 0.74, R * 0.032, silver, 'polish', X);
  for (let k = 0; k < spokes; k++) {
    const angle = (k * tau) / spokes;
    box(
      o,
      [R * 0.166, R * 0.49 * cos(angle), R * 0.49 * sin(angle)],
      [R * 0.11, R * 0.65, R * 0.14],
      tint,
      'machined',
      [angle, 0, 0],
    );
    if (R > 21) bolt(o, [R * 0.23, R * 0.632 * cos(angle), R * 0.632 * sin(angle)], R * 0.054, X);
  }
  for (let k = 0; k < teeth; k++) {
    const angle = (k * tau) / teeth;
    box(o, [0, R * 0.938 * cos(angle), R * 0.938 * sin(angle)], [R * 0.296, R * 0.12, 3], tint, 'machined', [
      angle,
      0,
      0,
    ]);
  }
  cyl(o, zero, R * 0.34, R * 0.456, steel, 'polish', X);
  cyl(o, [R * 0.23, 0, 0], R * 0.265, R * 0.049, black, 'rubber', X);
  bolt(o, [R * 0.265, 0, 0], R * 0.142, X);
  box(o, [R * 0.231, R * 0.754, 0], [1.76, R * 0.411, max(2, R * 0.097)], '#ff3b15', 'enamel');
  poses.push((deg) => {
    o.rotation.x = rad * deg * ratio;
  });
}

// External common tangents over the cam wheels and crank pulley. A second
// loop on a split engine drives the opposite bank.
function belt(s, root, x, path, w) {
  const { emit, node, box, poses } = s;
  const shape = [];
  for (let i = 0; i < path.length; i++) {
    const [y, z, r] = path[i];
    const tangent = ([yy, zz, rr], side) =>
      Math.atan2(zz - z, yy - y) + side * Math.acos(clamp((r - rr) / Math.hypot(yy - y, zz - z), -1, 1));
    const a = tangent(path[(i + path.length - 1) % path.length], 1),
      b = tangent(path[(i + 1) % path.length], -1);
    const sweep = (b - a + tau) % tau;
    for (let t = 0; t <= 20; t++) {
      const angle = a + (sweep * t) / 20;
      shape.push([y + r * cos(angle), z + r * sin(angle)]);
    }
  }
  emit(
    root,
    'belt' + path,
    () => {
      const data = [];
      for (let i = 0; i < shape.length; i++) {
        const p = shape[i],
          q = shape[(i + 1) % shape.length];
        const dy = q[0] - p[0],
          dz = q[1] - p[1],
          len = Math.hypot(dy, dz);
        if (len < 1e-5) continue;
        const rect = (origin, sign, thick) => [
          sign * w,
          origin[0] + (thick * dz) / len,
          origin[1] - (thick * dy) / len,
        ];
        const a = rect(p, -1, 0),
          b = rect(p, 1, 0),
          c = rect(p, 1, 3.25),
          d = rect(p, -1, 3.25);
        const e = rect(q, -1, 0),
          f = rect(q, 1, 0),
          g = rect(q, 1, 3.25),
          h = rect(q, -1, 3.25);
        const quad = (s, t, u, v) => data.push(...s, ...t, ...u, ...u, ...v, ...s);
        quad(a, b, f, e);
        quad(d, h, g, c);
        quad(b, c, g, f);
        quad(a, e, h, d);
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(data, 3));
      geo.computeVertexNormals();
      return geo;
    },
    [x, 0, 0],
    [1, 1, 1],
    '#485361',
    'rubber',
  );

  // Printed witness marks travel the actual pitch-line distance R·θ. The
  // engine repeats after two turns, but the belt itself may take many more.
  const track = [];
  let length = 0;
  for (let i = 0; i < shape.length; i++) {
    const [y, z] = shape[i],
      [ny, nz] = shape[(i + 1) % shape.length];
    const dy = ny - y,
      dz = nz - z,
      span = Math.hypot(dy, dz);
    if (span < 1e-5) continue;
    track.push({
      y,
      z,
      start: length,
      end: length + span,
      uy: dy / span,
      uz: dz / span,
      angle: Math.atan2(dz, dy),
    });
    length += span;
  }
  const count = max(4, Math.round(length / 49));
  const markers = [];
  for (let k = 0; k < count; k++) {
    const mark = node(root);
    box(mark, [0, 0, -1.68], [2 * w + 0.8, k ? 5 : 8, 4], k % 3 === 0 ? '#ff9a31' : '#cfd9e7', 'enamel');
    markers.push(mark);
  }
  let last = 0,
    travel = 0;
  poses.push((deg) => {
    const turn = deg - last;
    last = deg;
    travel += (turn - 720 * Math.round(turn / 720)) * rad * path[0][2];
    travel = ((travel % length) + length) % length;
    for (let i = 0; i < count; i++) {
      const distance = (travel + (length * i) / count) % length;
      const segment = track.find((edge) => edge.end >= distance);
      const delta = distance - segment.start;
      markers[i].position.set(x, segment.y + segment.uy * delta, segment.z + segment.uz * delta);
      markers[i].rotation.x = segment.angle;
    }
  });
}

function topEnd(s, c, g, bank, xs, reversed, timingX) {
  const { node, box, cyl, bolt, cuts } = s;
  const w = xs.length * g.pitch,
    r = c.bore / 2,
    y = g.deck + g.clearance;
  const radial = c.layout === 'Radial' || c.layout === 'Fan' || c.layout === 'Custom';
  if (radial) {
    const foot = max(g.deck - c.stroke - g.crownHeight - 0.77 * r, 0.5 * r);
    timingX = w / 2 + Math.abs(g.positions[0].x) - bank.position.x + 0.19 * foot;
  }
  const head = node(bank, 'head', null, [0, y, 0]);
  const cap = node(head),
    upper = node(head),
    bridges = node(head),
    stems = node(head, 'valves');
  const baseTint = c.head === 'Iron' ? iron : steel;
  const lid = node(head);
  headHousing(s, c, g, xs, reversed, cap, upper, lid);
  const dual = c.cam === 'DOHC',
    camY = r * 1.43;
  const wheels = node(bank, 'valves'),
    beltMount = node(wheels),
    crankWheel = node(bank, 'crank');
  const driveR = r * (dual ? 0.404 : 0.607);
  const camRate = 2 / (c.strokes ?? 4);
  const camTeeth = c.strokes === 6 ? 30 : 26;
  const path = [[0, 0, driveR * camRate]];
  for (const side of dual ? [-1, 1] : [0]) {
    const z = side * r * 0.422;
    cyl(
      stems,
      [(timingX - w / 2) * 0.5 - 2, camY, z],
      r * 0.119,
      timingX + w / 2 + 4,
      steel,
      'polish',
      X,
      20,
    );
    for (let i = 0; i <= xs.length; i++) {
      const x = (i / xs.length - 0.5) * (w - 9);
      cyl(bridges, [x, camY, z], r * 0.214, r * 0.212, iron, 'machined', X);
      box(bridges, [x, camY * 0.52, z], [r * 0.22, camY, r * 0.311], baseTint, 'cast', zero, 1);
      bolt(bridges, [x, camY + r * 0.21, z], r * 0.085, zero);
    }
    if (!radial) wheel(s, wheels, timingX, y + camY, z, driveR, camRate, brass, 6, camTeeth);
    path.push([y + camY, z, driveR]);
  }
  if (radial) towerDrive(s, c, g, bank, wheels, w, timingX, y + camY, camRate);
  else {
    wheel(s, crankWheel, timingX, 0, 0, driveR * camRate, 1, brass, 6, Math.round(camRate * camTeeth));
    belt(s, beltMount, timingX, path, 4.6);
  }
  cuts.push((v) => {
    const open = v.mode === 'cutaway' && v.cut > 0.1;
    cap.visible = v.mode !== 'internals';
    upper.visible = cap.visible && !open;
    bridges.visible = v.mode !== 'internals';
    lid.visible = cap.visible;
    head.position.y = y + v.explode * 3.74 * r;
    stems.position.y = v.explode * 1.48 * r;
    lid.position.y = v.explode * 3.78 * r;
    wheels.position.set(v.explode * 2.55 * r, v.explode * 5.22 * r, 0);
    crankWheel.position.set(
      v.explode * 2.55 * r,
      -v.explode * 1.8 * r * cos(bank.rotation.x),
      v.explode * 1.8 * r * sin(bank.rotation.x),
    );
    beltMount.visible = v.explode < 0.05;
  });
  return stems;
}

function crankcase(s, c, g, w, base, timingX) {
  const { node, root, box, cyl, bolt, cuts, ring } = s;
  const r = c.bore / 2,
    R = c.stroke / 2 + min(c.stroke * 0.375, r * 0.73, c.journal * 0.6) * 1.26,
    y = -R - 11,
    d = max(1.41 * r, R + 9);
  const pan = node(root, 'block'),
    bearings = node(root, 'block'),
    beltEnd = node(root, 'crank');
  sump(s, pan, r, y, w, d, Math.round(w / g.pitch));
  for (const side of [-1, 1]) {
    const sidewall = node(bearings);
    const high = c.layout === 'Inline' ? base : 0;
    const count = Math.max(1, Math.round(w / g.pitch));
    if (c.layout === 'Inline') {
      for (const end of [-1, 1]) {
        const cutSide = node(sidewall, null, null, [(end * w) / 2, high, 0]);
        box(
          cutSide,
          [end * 4, -(high - y) / 2, side * (d * 0.49)],
          [8, high - y, d * 0.99],
          dark,
          'cast',
          zero,
          2,
        );
        for (const level of [y + 13, high - 16, 4]) {
          bolt(cutSide, [end * 9, level - high, side * d * 0.824], 4, X);
        }
        cyl(cutSide, [end * 7, -high, 0], r * 0.712, 12, iron, 'cast', X);
        ring(cutSide, [end * 13, -high, 0], r * 0.638, 2, steel, 'machined', X);
      }
    }

    if (c.layout === 'Inline') {
      box(sidewall, [0, high, side * d * 0.716], [w + 5, 7, d * 0.65], dark, 'cast', zero, 1);
      for (let k = 0; k <= count; k++) {
        const x = (k / count - 0.5) * (w - 14);
        bolt(sidewall, [x, high + 4, side * d * 0.88], r * 0.081, zero);
      }
    }
    bearingWebs(s, sidewall, c, w, d, y, high, count, side);
    cuts.push((v) => {
      sidewall.position.z = side * v.explode * 4.84 * r;
      sidewall.position.x = side * v.explode * 2.82 * r;
      sidewall.position.y = -v.explode * 2.7 * r;
      sidewall.rotation.x = side * v.explode * 0.31;
      sidewall.visible =
        v.mode === 'assembled' ||
        v.mode === 'exploded' ||
        (v.mode === 'cutaway' && ((side < 0 && c.layout === 'Inline') || v.cut < 0.06));
    });
  }
  const extension = node(root, 'crank');
  const end = timingX + 16;
  const step = w / 2 + 11;
  cyl(extension, [w / 2 + 0.5, 0, 0], r * 0.325, 21, steel, 'machined', X);
  cyl(extension, [(step + end) * 0.5, 0, 0], r * 0.075, end - step, steel, 'machined', X);
  cyl(extension, [end - 1, 0, 0], r * 0.094, 2, dark, 'cast', X, 6);
  cyl(extension, [-w / 2 - 4, 0, 0], r * 0.456, r * 0.62, steel, 'machined', X);
  const fly = node(root, 'crank');
  const flyR = R + 10 + sqrt(c.flywheel) * 5;
  flywheel(s, fly, flyR, c.flywheel);
  wheel(s, beltEnd, timingX + 16, 0, 0, r * 0.816, 1, iron, 6);
  cyl(beltEnd, [timingX + 11, 0, 0], r * 0.69, 8, black, 'rubber', X);
  cuts.push((v) => {
    pan.visible = bearings.visible = v.mode !== 'internals';
    pan.position.y = -v.explode * 8.22 * r;
    bearings.position.y = -v.explode * 1.85 * r;
    fly.position.set(-w / 2 - 0.4 * r - v.explode * 3 * r, -v.explode * 1.8 * r, 0);
    // Remove the accessory damper for a direct view of the timing pair.
    beltEnd.visible = v.mode !== 'internals' && !(v.mode === 'cutaway' && v.camera === 'front');
    beltEnd.position.set(v.explode * 3.6 * r, -v.explode * 1.8 * r, 0);
    extension.position.y = -v.explode * 1.8 * r;
  });
}

import { turbo } from './turbo.js';

// Geared output between the two shafts on an H or a U engine.
function coupler(s, c, w) {
  const a = c.shaftGap / 2,
    r = a * 0.5;
  const cover = s.node(s.root, 'crank', null, [-w / 2 - 80, 0, 0], [c.layout === 'U' ? half : 0, 0, 0]);
  const casework = s.node(cover);
  s.box(casework, [12, 0, 0], [32, 6 * r + 20, r * 2 + 24], iron, 'cast', zero, min(r * 0.5, 15));
  for (const y of [-a, 0, a]) {
    const wheelRoot = s.node(cover, null, null, [-10, y, 0]);
    wheel(s, wheelRoot, 0, 0, 0, r, y ? 1 : -1, steel, 6, 46);
    s.cyl(wheelRoot, [-3, 0, 0], r * 0.34, 26, iron, 'turned', X);
    s.bolt(wheelRoot, [-16, 0, 0], r * 0.18, [0, 0, half]);
    if (y) s.cyl(cover, [33, y, 0], r * 0.29, 90, dark, 'turned', X);
  }
  s.cuts.push((v) => {
    casework.visible = v.mode !== 'internals';
    cover.position.x = -w / 2 - 80 - 130 * v.explode;
  });
}

// Thin witness lines follow the pin and cam axes only during disassembly.
// The hardware remains selectable through them and no guide casts a shadow.
function guides(s, bank, c, g, xs) {
  const r = c.bore * 0.5;
  const vertical = s.node(bank, 'head'),
    width = xs.length * g.pitch;
  const extent = g.deck + g.clearance + 9.16 * r;
  for (const x of xs) {
    for (let i = 0; i < 27; i++)
      s.cyl(vertical, [x, ((i + 0.5) * extent) / 27, 0], 0.74, extent / 54, 'white', 'guide', zero, 5);
  }
  s.cuts.push((v) => {
    vertical.visible = v.explode > 0.04;
  });
  if (bank.position.x < 0) return;
  const axis = s.node(s.root, 'crank');
  const length = width + 9 * r;
  for (let i = 0; i < 41; i++)
    s.cyl(axis, [(length * (i - 20)) / 41, 0, 0], 0.86, length / 78, 'white', 'guide', X, 5);
  s.cuts.push((v) => {
    axis.visible = v.explode > 0.04;
    axis.position.y = -1.8 * r * v.explode;
    axis.scale.x = (width + r + 8 * r * v.explode) / length;
  });
}

// Rebuild only for geometry-affecting edits. Changes to RPM, maps, fuel,
// conditions, crank angle, disassembly, etc. are inexpensive pose updates.
const shapeInputs =
  'layout events bankTilts cylinders strokes intakeWindow exhaustWindow valveCycle closingAngle turboUnits spokes narrow shaftGap rotorRadius rotorWidth eccentricity pocket angle bore stroke rod compression wall block head piston rods crank crown rodArea journal flywheel valves cam lift lsa advance duration valveMaterial port throttle runner header pipe aspiration compressor turbine blower blowerSize pulley'.split(
    ' ',
  );
export const shapeKey = (c) =>
  [
    c.sequence,
    c.primary,
    c.runnerDiameter,
    c.headerStyle,
    c.exhaustMaterial,
    ...shapeInputs.map((k) => c[k]),
  ].join('|');
export function mechanism(c, g, sample) {
  const s = workshop(c);
  const r = c.bore / 2,
    n = c.cylinders / g.banks,
    w = g.pitch * n;
  const base = max(g.deck - c.stroke - g.crownHeight - r * 0.77, r * 0.5);
  const shafts = g.positions.at(-1).shaft + 1;
  const perShaft = g.banks / shafts;
  const timingX = w / 2 + 19 + g.positions[0].x;
  const cylinders = [];
  const star = c.layout === 'Radial' || c.layout === 'Fan' || c.layout === 'Custom';
  const specialDraw = rotary(c)
    ? makeRotary(s, c, g, sample, turbo, mapColor)
    : opposed(c)
      ? makeOpposed(s, c, g, sample, joint, mapColor, turbo, belt)
      : null;
  for (let b = 0; !specialDraw && b < g.banks; b++) {
    const axis = g.positions[b];
    const spec = { ...g, bankIndex: b };
    const bank = s.node(s.root, 'block', null, [axis.x, axis.y, axis.z], [axis.tilt, 0, 0]);
    const xs = Array.from({ length: n }, (_, i) => ((n - 1) * 0.5 - i) * g.pitch);
    const reversed = star ? cos(axis.tilt) < 0 : axis.tilt > 0;
    liners(s, c, spec, bank, xs, base, r * 1.286, reversed);
    const head = topEnd(s, c, spec, bank, xs, reversed, timingX - axis.x + (star ? 0 : 14 * (b % perShaft)));
    guides(s, bank, c, spec, xs);
    xs.forEach((x, i) => {
      const id = i * g.banks + b + 1;
      const lower = rotating(s, c, spec, bank, x, g.pitch / perShaft, id);
      const upper = valveParts(s, c, g, head, x, id);
      cylinders.push({ phase: g.phases[id - 1], lower, upper });
    });
  }
  if (!specialDraw) {
    const plan = mountInduction(s, c, g);
    if (c.aspiration === 'Supercharger') {
      const inlet = plan.ports.find((p) => !p.exhaust);
      driveBlower(s, c, g, w, Math.abs(inlet.local?.[1] ?? 2.8 * r), inlet.radius, timingX, belt, plan);
    }
  }
  if (star) radialCase(s, c, g, w, base, timingX);
  else if (!specialDraw) {
    for (let shaft = 0; shaft < shafts; shaft++) {
      const axis = g.positions[shaft * perShaft];
      const root = s.node(
        s.root,
        'block',
        null,
        [0, axis.y, axis.z],
        [c.layout === 'Inverted' ? pi : 0, 0, 0],
      );
      const single = perShaft === 1;
      crankcase(
        { ...s, root },
        single ? { ...c, layout: 'Inline' } : c,
        { ...g, banks: perShaft },
        w,
        base,
        timingX + 14 * (perShaft - 1),
      );
    }
    if (shafts > 1) coupler(s, c, w);
  }
  s.finish();
  let changed = true;
  function update(view, point) {
    for (const f of s.cuts) f(view);
    s.paint(view, point);
    changed = true;
  }
  function draw(deg, config, point, view) {
    for (const f of s.poses) f(deg, point);
    for (const { phase, lower, upper } of cylinders) {
      const a = (((deg - phase) % g.degrees) + g.degrees) % g.degrees;
      const state = sample(config, point, a);
      lower(a, state, view);
      upper(a, state, view);
    }
    specialDraw?.(deg, config, point, view);
    s.sync(changed, view.map === 'pressure' || !!specialDraw);
    changed = false;
  }
  return { group: s.group, update, draw, dispose: s.dispose };
}
