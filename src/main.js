import { createEngine } from './renderer.js';
import { section } from './section.js';
import { fields, geometry, normalize, point, presets, sweep } from './physics.js';
import { applicable, countRange } from './families.js';

const el = (id) => document.getElementById(id);
const view = {
  mode: 'cutaway',
  map: 'none',
  camera: 'orbit',
  cut: 0.52,
  explode: 0.72,
  selected: null,
  cylinder: null,
};
let config,
  engine,
  curve,
  degrees,
  angle = 0,
  last,
  playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
const fallback = () => {
  engine?.dispose();
  engine = section(el('display'));
  el('modes').hidden = true;
  el('modes').style.display = 'none';
  el('note').textContent = '2D section · WebGL unavailable';
  if (config) refresh();
};
try {
  engine = createEngine(el('display'), undefined, fallback) ?? engine;
} catch {
  fallback();
}
const keys = [
  'layout',
  'cylinders',
  'bore',
  'stroke',
  'rod',
  'rotorRadius',
  'eccentricity',
  'rotorWidth',
  'compression',
  'aspiration',
  'boost',
  'redline',
  'fuel',
];
function controls() {
  const rows = [];
  for (const key of keys) {
    const field = fields.find((f) => f.key === key);
    if (!field || !applicable(field, config)) continue;
    const label = document.createElement('label');
    label.textContent = key === 'cylinders' && config.layout === 'Rotary' ? 'Rotors' : field.label;
    label.title = field.hint;
    const control = document.createElement(field.options ? 'select' : 'input');
    if (field.options) {
      for (const option of field.options)
        if (option !== 'Custom') control.add(new Option(option, option));
    } else {
      const { min, max, step } = key === 'cylinders' ? countRange(config) : field;
      Object.assign(control, { type: 'range', min, max, step });
      const value = document.createElement('output');
      value.textContent = config[key] + ' ' + field.unit;
      label.append(value);
      control.oninput = () => {
        value.textContent = control.value + ' ' + field.unit;
      };
    }
    control.setAttribute('aria-label', field.label);
    control.value = config[key];
    control.onchange = () => {
      config = normalize({ ...config, [key]: field.options ? control.value : +control.value });
      render();
      el('fields')
        .querySelector('[aria-label="' + field.label + '"]')
        ?.focus({ preventScroll: true });
    };
    label.append(control);
    rows.push(label);
  }
  el('fields').replaceChildren(...rows);
}
function chart() {
  const max = Math.ceil(Math.max(...curve.flatMap((p) => [p.hp, p.torque])) / 100) * 100 || 100;
  const x = (rpm) => 42 + (470 * rpm) / config.redline;
  const y = (v) => 135 - (118 * v) / max;
  const line = (key, color) =>
    '<polyline fill="none" stroke="' +
    color +
    '" stroke-width="3" points="' +
    curve.map((p) => x(p.rpm) + ',' + y(p[key])).join(' ') +
    '"/>';
  el('chart').innerHTML =
    [0, 0.5, 1]
      .map(
        (f) =>
          `<path d="M42 ${y(max * f)}H512" stroke="#464c53"/><text x="34" text-anchor="end" y="${y(max * f) + 5}">${max * f}</text><text x="${x(f * config.redline)}" y="158" text-anchor="middle">${Math.round(f * config.redline)}</text>`,
      )
      .join('') +
    line('hp', 'var(--hot)') +
    line('torque', 'var(--blue)') +
    '<path id="cursor" stroke="#eee" stroke-dasharray="4 3"/>';
  el('chart').setAttribute('fill', '#b7bdc4');
}
function refresh() {
  const rpm = +el('rpm').value;
  el('speed').textContent = rpm + ' rpm';
  el('cursor').setAttribute('d', 'M' + (42 + (470 * rpm) / config.redline) + ' 10V135');
  engine.update(config, point(config, rpm), view);
  engine.draw(angle);
}
function render() {
  controls();
  const g = geometry(config);
  degrees = g.degrees;
  el('rpm').max = config.redline;
  curve = sweep(config);
  const peak = (k) => Math.round(Math.max(...curve.map((p) => p[k])));
  el('numbers').innerHTML = [
    ['Displacement', g.litres.toFixed(2) + ' L'],
    ['Peak power', peak('hp') + ' hp'],
    ['Peak torque', peak('torque') + ' Nm'],
  ]
    .map(([title, n]) => `<div>${title}<strong>${n}</strong></div>`)
    .join('');
  chart();
  refresh();
}
function frame(now) {
  if (playing) {
    angle = (angle + Math.min(80, now - (last ?? now)) * +el('rpm').value * 0.00012) % degrees;
  }
  engine.draw(angle);
  last = now;
  requestAnimationFrame(frame);
}
presets.forEach(({ name }, i) => el('preset').add(new Option(name, i)));
function reset() {
  config = presets[el('preset').value].config;
  angle = 0;
  render();
  engine.reset?.();
}
el('preset').onchange = reset;
el('reset').onclick = reset;
el('rpm').oninput = refresh;
function motion() {
  el('motion').textContent = playing ? 'Pause' : 'Play';
}
el('motion').onclick = () => {
  playing = !playing;
  motion();
};
for (const b of document.querySelectorAll('[data-mode]'))
  b.onclick = () => {
    view.mode = b.dataset.mode;
    for (const btn of b.parentElement.children) btn.setAttribute('aria-pressed', btn === b);
    refresh();
  };
reset();
motion();
requestAnimationFrame(frame);
