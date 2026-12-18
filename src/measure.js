import { Box3, Vector3, Matrix4 } from 'three';
import { mechanism, shapeKey } from './mechanism.js';
import { point, geometry, cycle } from './physics.js';

// Axes follow the engine. Measure the complete external assembly at one
// reference pose, including accessories, independent of camera and disassembly.
// The renderer supplies its new model before the first visible draw. Keep
// only small numeric boxes so undo and comparisons need no second scene.
const recent = new Map();
export function packaging(c, built) {
  const key = shapeKey(c);
  if (recent.has(key)) return recent.get(key);
  const model = built || mechanism(c, geometry(c), cycle);
  const sample = point(c, Math.min(2600, c.redline), 0.72);
  const view = { mode: 'assembled', map: 'none', explode: 0, cut: 0 };
  const all = new Box3(),
    matrix = new Matrix4(),
    box = new Box3();
  try {
    model.update(view, sample);
    model.draw(52, c, sample, view);
    for (const mesh of model.group.children) {
      if (!mesh.visible) continue;
      const geo = mesh.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        all.union(box.copy(geo.boundingBox).applyMatrix4(matrix));
      }
    }
    const size = all.getSize(new Vector3());
    const info = { length: size.x, width: size.z, height: size.y, box: all };
    if (recent.size >= 64) recent.delete(recent.keys().next().value);
    recent.set(key, info);
    return info;
  } finally {
    if (!built) model.dispose();
  }
}
export function dimensionsMm(c) {
  const { length, width, height } = packaging(c);
  return { length: Math.round(length), width: Math.round(width), height: Math.round(height) };
}
