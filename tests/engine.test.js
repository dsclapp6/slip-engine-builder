import test from 'node:test';
import assert from 'node:assert/strict';
import { geometry, normalize, presets, sweep } from '../src/physics.js';

for (const { name, config } of presets)
  test(name, () => {
    const curve = sweep(config);
    assert.ok(curve.length > 1);
    assert.ok(curve.every((p) => Number.isFinite(p.hp) && Number.isFinite(p.torque)));
    assert.ok(curve.some((p) => p.hp > 0));
    assert.ok(geometry(config).litres > 0);
  });
test('bore changes swept volume quadratically', () => {
  const c = presets[0].config;
  const wider = normalize({ ...c, bore: 90 });
  assert.ok(Math.abs(geometry(wider).cc / geometry(c).cc - (90 / c.bore) ** 2) < 1e-6);
});

test('the same build produces the same dyno curve', () => {
  const config = presets[0].config;
  assert.deepEqual(sweep(config), sweep(config));
});
