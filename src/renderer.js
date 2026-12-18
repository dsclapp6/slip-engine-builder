import { packaging } from './measure.js';
import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { contactPass } from './contact.js';
import { cycle, geometry } from './physics.js';
import { mechanism, shapeKey } from './mechanism.js';
export { mapColor, mapRanges } from './mechanism.js';

import { studioMap } from './surfaces.js';

const modes = ['cutaway', 'assembled', 'internals', 'exploded'];
const defaultView = { mode: 'cutaway', map: 'none', explode: 0.72, cut: 0.52, camera: 'orbit' };
function sanitize(v) {
  const view = { ...defaultView, ...v };
  if (!modes.includes(view.mode)) view.mode = 'cutaway';
  view.explode = view.mode === 'exploded' ? T.MathUtils.clamp(view.explode, 0, 1) : 0;
  return view;
}
const V = T.Vector3;
const look = (mode, layout, cylinders) => {
  if (mode === 'side') return new V(0, 0, 1);
  if (mode === 'front') return new V(1, 0, 0);
  if (mode === 'top') return new V(0, 1, 0.0001);
  if (layout === 'Radial' || layout === 'Fan' || layout === 'Custom') return new V(1, 0.06, 0.11);
  if (layout === 'Rotary') return cylinders > 5 ? new V(1, 0.33, 1.3) : new V(1, 0.23, 0.36);
  if (['W', 'W3', 'V', 'U', 'VR'].includes(layout) && cylinders > 10) return new V(0.56, 1, 0.78);
  return ['Boxer', 'Flat V', 'H'].includes(layout)
    ? new V(0.47, 1, 0.36)
    : ['V', 'W', 'W3', 'U', 'VR'].includes(layout)
      ? new V(0.45, 1, 0.16)
      : new V(0.47, 0.24, 1);
};

export function createEngine(host, onPick = () => {}, onError = () => {}) {
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    onError(e);
    return null;
  }
  const canvas = renderer.domElement;
  canvas.style.cssText = 'display:block;width:100%;height:100%;cursor:grab;touch-action:none';
  canvas.setAttribute(
    'aria-label',
    'Engine model. Drag to orbit, scroll to zoom, right-drag to pan. Select a part to inspect.',
  );
  host.appendChild(canvas);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.84;
  const compact = window.matchMedia('(pointer: coarse)').matches;
  const contact = compact ? null : contactPass(renderer);
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  scene.environment = studioMap();
  scene.environmentIntensity = 0.535;
  const key = new T.DirectionalLight(0xfff1dc, 2.42);
  key.castShadow = true;
  key.shadow.mapSize.set(compact ? 1024 : 2048, compact ? 1024 : 2048);
  key.shadow.bias = -0.0001;
  key.shadow.normalBias = 0.65;
  const fill = new T.DirectionalLight(0xc5d9ff, 0.53);
  fill.position.set(1, 0.21, 0.28);
  const rim = new T.DirectionalLight(0xe3f4ff, 2.76);
  rim.position.set(0.72, 1, -1);
  scene.add(key, key.target, fill, rim, new T.HemisphereLight(0xe4f1ff, 0x7b8190, 0.135));
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 26000);
  camera.position.set(0, 0, 12500);
  const controls = new OrbitControls(camera, canvas);
  controls.minZoom = 0.32;
  controls.maxZoom = 64;
  controls.zoomToCursor = true;
  controls.zoomSpeed = 0.84;
  let model,
    config,
    point,
    fingerprint,
    view = defaultView,
    deg = 0;
  let dirty = true,
    needsFit = true,
    initial = true,
    disposed = false,
    width = 0,
    height = 0;
  const invalid = () => {
    dirty = true;
  };
  controls.addEventListener('change', invalid);
  function resize() {
    if (disposed) return;
    width = Math.max(1, host.clientWidth);
    height = Math.max(1, host.clientHeight);
    const budget = Math.sqrt((compact ? 1200000 : 2250000) / (width * height));
    renderer.setPixelRatio(
      Math.min(Math.max(window.devicePixelRatio || 1, compact ? 1 : 1.43), width < 540 ? 1.55 : 1.85, budget),
    );
    renderer.setSize(width, height, false);
    dirty = needsFit = true;
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  // Project each instance separately so the sloping banks leave very little
  // dead space on screen. Preserve user orbit/pan/zoom while editing.
  const previous = new V();
  function frame() {
    const dir = initial
      ? look(view.camera, config.layout, config.cylinders).normalize()
      : new V().subVectors(camera.position, controls.target).normalize();
    const offset = initial ? new V() : new V().subVectors(controls.target, previous);
    if (initial) camera.zoom = 1;
    camera.position.copy(dir).multiplyScalar(12500);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const all = new T.Box3(),
      projected = new T.Box3(),
      m = new T.Matrix4(),
      box = new T.Box3();
    for (const obj of model.group.children) {
      if (!obj.visible) continue;
      const geo = obj.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      for (let i = 0; i < obj.count; i++) {
        obj.getMatrixAt(i, m);
        all.union(box.copy(geo.boundingBox).applyMatrix4(m));
        projected.union(box.copy(geo.boundingBox).applyMatrix4(m.premultiply(camera.matrixWorldInverse)));
      }
    }
    const center = projected.getCenter(new V()).applyMatrix4(camera.matrixWorld);
    const extent = projected.getSize(new V());
    previous.copy(center);
    controls.target.copy(center).add(offset);
    camera.position.add(controls.target);
    const z = Math.max(extent.y / height, extent.x / width, 0.001) * (view.isolate ? 0.73 : 0.548);
    camera.left = -(camera.right = width * z);
    camera.bottom = -(camera.top = height * z);
    camera.updateProjectionMatrix();
    controls.update();
    const bound = all.getBoundingSphere(new T.Sphere());
    key.target.position.copy(bound.center);
    key.position
      .set(-1450, 2650, 1760)
      .setLength(2 * bound.radius)
      .add(bound.center);
    const lightCamera = key.shadow.camera;
    lightCamera.left = lightCamera.bottom = -bound.radius;
    lightCamera.right = lightCamera.top = bound.radius;
    lightCamera.near = bound.radius * 0.8;
    lightCamera.far = bound.radius * 3.2;
    lightCamera.updateProjectionMatrix();
    needsFit = initial = false;
  }
  const buffer = new T.Vector2();
  let pass = 0;
  function draw(angle = deg) {
    if (disposed || !model) return;
    const maxPass = !contact ? 0 : config.cylinders > 20 ? 6 : 16;
    if (!dirty && deg === angle) {
      if (pass >= maxPass) return;
      pass++;
    } else pass = 0;
    deg = angle;
    if (!pass) {
      model.draw(deg, config, point, view);
      if (view.isolate && !model.group.children.some((o) => o.visible && o.count)) {
        view = { ...view, cylinder: null, mode: 'assembled' };
        model.update(view, point);
        model.draw(deg, config, point, view);
        if (!model.group.children.some((o) => o.visible && o.count)) {
          view = { ...view, isolate: false };
          model.update(view, point);
          model.draw(deg, config, point, view);
        }
        needsFit = true;
      }
    }
    if (needsFit) frame();
    else if (!pass && view.isolate && ['piston', 'rods'].includes(view.selected)) {
      // Follow the isolated reciprocating assembly at constant scale.
      const m = new T.Matrix4(),
        bounds = new T.Box3(),
        box = new T.Box3();
      for (const o of model.group.children)
        if (o.visible && o.count) {
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
          for (let i = 0; i < o.count; i++) {
            o.getMatrixAt(i, m);
            bounds.union(box.copy(o.geometry.boundingBox).applyMatrix4(m));
          }
        }
      const shift = bounds.getCenter(new V()).sub(previous);
      camera.position.add(shift);
      controls.target.add(shift);
      previous.add(shift);
      key.target.position.add(shift);
    }
    controls.update();
    const az = pass * 2.39996323;
    const radius = pass ? Math.sqrt((pass - 0.5) / maxPass) : 0;
    const dx = radius * Math.cos(az),
      dy = radius * Math.sin(az);
    key.position
      .set(-1450 + dx * 750, 2650 + dy * 510, 1760 + dy * 820)
      .setLength(key.shadow.camera.right * 2)
      .add(key.target.position);
    if (contact) {
      renderer.getDrawingBufferSize(buffer);
      const m = camera.projectionMatrix.elements;
      const x = m[12],
        y = m[13];
      if (pass > 0) {
        m[12] += (1.2 * dx) / buffer.x;
        m[13] += (1.2 * dy) / buffer.y;
      }
      contact.render(scene, camera, pass);
      m[12] = x;
      m[13] = y;
    } else renderer.render(scene, camera);
    dirty = false;
  }
  function update(c, p, v) {
    if (disposed) return;
    const next = shapeKey(c),
      mode = sanitize(v);
    if (mode.isolate && mode.selected) {
      mode.mode = ['block', 'induction', 'exhaust', 'head'].includes(mode.selected)
        ? 'assembled'
        : 'internals';
      mode.explode = 0;
    }
    if (
      mode.isolate !== view.isolate ||
      (mode.isolate && (mode.selected !== view.selected || mode.cylinder !== view.cylinder))
    )
      initial = true;
    const inspection = mode.light === 'Bright' || mode.map !== 'none';
    renderer.toneMappingExposure = inspection ? 1.08 : mode.light === 'Rim' ? 0.78 : 0.84;
    scene.environmentIntensity = inspection ? 0.79 : mode.light === 'Rim' ? 0.34 : 0.535;
    rim.intensity = mode.light === 'Rim' ? 5.4 : 2.76;
    scene.environmentRotation.y = mode.light === 'Rim' ? 1.56 : 0;
    if (mode.camera !== view.camera || c.layout !== config?.layout) initial = true;
    if (
      initial ||
      mode.mode !== view.mode ||
      view.explode !== mode.explode ||
      mode.installed?.join() !== view.installed?.join()
    )
      needsFit = true;
    if (next !== fingerprint) {
      const built = mechanism(c, geometry(c), cycle);
      if (!mode.installed) packaging(c, built);
      if (model) {
        scene.remove(model.group);
        model.dispose();
      }
      model = built;
      scene.add(model.group);
      needsFit = true;
      fingerprint = next;
    }
    view = mode;
    config = c;
    point = p;
    model.update(view, p);
    dirty = true;
  }
  function reset() {
    initial = needsFit = dirty = true;
    draw();
  }
  function zoom(factor) {
    camera.zoom = T.MathUtils.clamp(camera.zoom * factor, controls.minZoom, controls.maxZoom);
    camera.updateProjectionMatrix();
    dirty = true;
    draw();
  }
  const raycaster = new T.Raycaster(),
    pointer = new T.Vector2();
  let start;
  function down(e) {
    canvas.style.cursor = 'grabbing';
    start = e.isPrimary && e.button === 0 ? [e.clientX, e.clientY] : null;
  }
  function up(e) {
    canvas.style.cursor = 'grab';
    if (!model || !start || Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 4) return;
    start = null;
    const rect = canvas.getBoundingClientRect();
    pointer.set(
      (2 * (e.clientX - rect.left)) / rect.width - 1,
      1 - (2 * (e.clientY - rect.top)) / rect.height,
    );
    raycaster.setFromCamera(pointer, camera);
    const hits = [];
    for (const m of model.group.children) {
      if (!m.visible) continue;
      m.boundingSphere = null; // animated instances change bounds after every pick
      raycaster.intersectObject(m, false, hits);
    }
    const hit = hits[0],
      part = hit?.object.userData.select(hit.instanceId);
    onPick((view.installed && part?.kit) || part?.part || null, part?.id ?? null);
  }
  const lost = (e) => {
    e.preventDefault();
    if (!disposed) onError(new Error('WebGL context lost'));
  };
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('pointerdown', down);
  const cancel = () => {
    start = null;
    canvas.style.cursor = 'grab';
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', cancel);
  function dispose() {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    canvas.removeEventListener('pointerdown', down);
    canvas.removeEventListener('pointerup', up);
    canvas.removeEventListener('pointercancel', cancel);
    canvas.removeEventListener('webglcontextlost', lost);
    controls.dispose();
    key.shadow.dispose();
    contact?.dispose();
    model?.dispose();
    scene.environment.dispose();
    scene.clear();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  }
  return { update, draw, zoom, reset, dispose };
}
