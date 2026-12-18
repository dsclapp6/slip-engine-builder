// The bank axes, shaft centres and axial stagger are shared by the crank
// dynamics, the 3D builder and the export. Coordinates in mm, tilt about +X.
import { breathingDefaults } from './breathing.js';
export const layouts = [
  'Inline',
  'V',
  'Boxer',
  'Flat V',
  'VR',
  'W',
  'W3',
  'X',
  'H',
  'U',
  'Radial',
  'Fan',
  'Inverted',
  'Custom',
  'Opposed piston',
  'Rotary',
];
export const rotary = (c) => c.layout === 'Rotary';
export const opposed = (c) => c.layout === 'Opposed piston';
export const variableClosing = (c) =>
  !rotary(c) && !opposed(c) && c.strokes === 4 && c.valveCycle !== 'Conventional';
// Keep the intake opening on the original flank while moving only the
// closing point. Cam advance and phasing then move the whole profile.
export function intakeDuration(c) {
  if (!variableClosing(c)) return c.duration;
  const offset = (c.valveCycle === 'Early closing' ? -1 : 1) * c.closingAngle;
  return 180 + offset - c.lsa + c.duration / 2;
}
export const cycleDegrees = (c) => (rotary(c) ? 1080 : 180 * c.strokes);
export const firingPeriod = (c) => (rotary(c) ? 360 : cycleDegrees(c));
export const labels = (c) =>
  rotary(c)
    ? ['Power', 'Exhaust', 'Intake', 'Compression']
    : c.strokes === 2
      ? ['Power + blowdown', 'Scavenge + compress']
      : c.strokes === 6
        ? ['Power', 'Exhaust', 'Purge in', 'Purge out', 'Intake', 'Compress']
        : ['Power', 'Exhaust', 'Intake', 'Compression'];
export const turboCount = (c) =>
  ({ Turbo: 1, 'Twin turbo': 2, 'Quad turbo': 4, 'Octa turbo': 8, 'Turbo array': c.turboUnits })[
    c.aspiration
  ] || 0;
export const bankCount = (c) =>
  ({
    Inline: 1,
    Inverted: 1,
    'Opposed piston': 1,
    Rotary: 1,
    W: 4,
    W3: 3,
    H: 4,
    X: 4,
    Radial: c.spokes,
    Fan: c.spokes,
    Custom: c.spokes,
  })[c.layout] || 2;
export function countRange(c) {
  const n = bankCount(c);
  return { min: n, max: Math.floor(64 / n) * n, step: n };
}
// A VR row (and each half of a W) interleaves two narrow banks. Bores in
// that pair are staggered by half a row pitch. At the lower liner edge the
// normal offset to their bisector is h tan(theta/2). Reserve two walls and
// 1.5 mm of metal between their outer surfaces. Other layouts keep their
// authored pitch so genuinely conflicting designs remain inspectable.
export function rowPitch(c) {
  if (rotary(c)) return c.rotorWidth + 22;
  const standard = c.bore + 2 * c.wall + 6;
  if (c.layout !== 'VR' && c.layout !== 'W') return standard;
  const foot = Math.max(c.rod - c.stroke / 2 - c.bore * 0.385, c.bore * 0.25);
  const normal = 2 * foot * Math.tan((c.narrow * Math.PI) / 360);
  const stagger = Math.sqrt(Math.max(0, (c.bore + 2 * c.wall + 1.5) ** 2 - normal ** 2));
  return Math.max(standard, Math.ceil(20 * stagger) / 10);
}
export function axes(c, pitch, deck) {
  const banks = bankCount(c),
    twin = c.layout === 'H' || c.layout === 'U';
  const perShaft = twin ? banks / 2 : banks;
  const spacing = c.shaftGap;
  const axes = Array.from({ length: banks }, (_, i) => {
    const sign = i % 2 === 0 ? 1 : -1;
    const shaft = twin ? Math.floor(i / perShaft) : 0;
    const offset = shaft === 0 ? 1 : -1;
    const a = c.angle;
    let degrees = 0;
    switch (c.layout) {
      case 'Inverted':
        degrees = 180;
        break;
      case 'V':
        degrees = sign * a * 0.5;
        break;
      case 'VR':
        degrees = sign * c.narrow * 0.5;
        break;
      case 'W':
        degrees = sign * (a + (i < 2 ? c.narrow : -c.narrow)) * 0.5;
        break;
      case 'W3':
        degrees = [a / 2, 0, -a / 2][i];
        break;
      case 'X':
        degrees = sign * (i < 2 ? a / 2 : 180 - a / 2);
        break;
      case 'Fan':
        degrees = a * (0.5 - i / (banks - 1));
        break;
      case 'Radial':
        degrees = (360 * i) / banks;
        break;
      case 'Custom':
        degrees = c.bankTilts ? Number(c.bankTilts.split(',')[i]) : 180 - (360 * (i + 0.5)) / banks;
        break;
      case 'H':
      case 'Boxer':
      case 'Flat V':
        degrees = sign * 90;
        break;
    }
    return {
      tilt: (degrees * Math.PI) / 180,
      shaft,
      x: (pitch * ((perShaft - 1) / 2 - (i % perShaft))) / perShaft,
      y: c.layout === 'H' ? (offset * spacing) / 2 : 0,
      z: c.layout === 'U' ? (offset * spacing) / 2 : 0,
    };
  });
  return axes;
}
export function familyFields({ choice, range }) {
  choice(
    'layout',
    'Layout',
    'Inline',
    layouts,
    'Inline and inverted have one bank. W3 has three, W and X have four, H and U couple two shafts. Opposed piston pairs two pistons in each cylinder with two synchronized cranks. Rotary uses three moving faces per rotor.',
  );
  range(
    'spokes',
    'Banks per row',
    7,
    2,
    16,
    1,
    '',
    'Set how many cylinder banks surround the shaft. The cylinder count rounds to whole rows.',
    (c) => ['Radial', 'Fan', 'Custom'].includes(c.layout),
  );
  range(
    'cylinders',
    'Cylinders',
    4,
    1,
    64,
    1,
    '',
    'One to 64 cylinders or rotors. Counts round to equal rows for the selected bank arrangement. A higher count can slow the 3D view.',
  );
  range(
    'strokes',
    'Cycle strokes',
    4,
    2,
    6,
    2,
    '',
    'Two strokes use forced scavenging with rapid poppets. Four use conventional induction. Six add a fresh-air purge revolution between exhaust and intake.',
    (c) => !rotary(c) && !opposed(c),
  );
  range(
    'intakeWindow',
    'Intake window',
    15,
    6,
    28,
    1,
    '%',
    'Intake port height as a fraction of one piston stroke. Taller windows uncover earlier and admit more charge.',
    opposed,
  );
  range(
    'exhaustWindow',
    'Exhaust window',
    23,
    10,
    42,
    1,
    '%',
    'Exhaust port height as a fraction of one stroke, at least two points taller than the intake. A tall window starts blowdown earlier and shortens effective compression.',
    opposed,
  );
  range(
    'scavenging',
    'Trapping efficiency',
    78,
    20,
    100,
    1,
    '%',
    'Fraction of delivered air retained in the cylinder. Replacing lost air draws extra scavenge pump power.',
    (c) => c.strokes === 2 && !rotary(c),
  );
  range(
    'scavengePressure',
    'Scavenge rise',
    0.22,
    0.05,
    1.8,
    0.01,
    'bar',
    'Additional mechanical air pump pressure rise to push fresh gas through the open cylinder around bottom dead center.',
    (c) => c.strokes === 2 && !rotary(c),
  );
  range(
    'purge',
    'Purge fill',
    72,
    0,
    100,
    1,
    '%',
    'Fresh unburned air exchanged in the extra revolution. It carries away heat and increases pumping work.',
    (c) => c.strokes === 6 && !rotary(c),
  );
  range(
    'narrow',
    'Stagger angle',
    16,
    4,
    44,
    1,
    '°',
    'Included angle inside each narrow pair of staggered banks.',
    (c) => c.layout === 'VR' || c.layout === 'W',
  );
  range(
    'shaftGap',
    'Shaft spacing',
    260,
    90,
    1400,
    1,
    'mm',
    'Distance between parallel crank axes driving the common output.',
    (c) => c.layout === 'H' || c.layout === 'U',
  );
  range(
    'rotorRadius',
    'Rotor radius',
    105,
    40,
    260,
    0.5,
    'mm',
    'Rotor center to apex. The housing is an epitrochoid swept by the apexes.',
    rotary,
  );
  range(
    'eccentricity',
    'Eccentricity',
    15,
    4,
    48,
    0.1,
    'mm',
    'Distance from the eccentric shaft center to the rotor center. Limited to one fifth of rotor radius to keep the housing smooth.',
    rotary,
  );
  range(
    'rotorWidth',
    'Rotor width',
    80,
    15,
    240,
    0.5,
    'mm',
    'Axial chamber depth. Nominal displaced volume per face is 3√3 times eccentricity, radius and width.',
    rotary,
  );
  range(
    'sealLoss',
    'Seal leakage',
    5,
    0,
    45,
    0.5,
    '%',
    'Assumed fraction of trapped charge lost across the apex and side seals.',
    rotary,
  );
}
export function orderFor(c) {
  const n = c.cylinders,
    b = bankCount(c);
  if (c.sequence) return c.sequence.split('-').map(Number);
  if (c.layout === 'Boxer') {
    const left = Array.from({ length: n / 2 }, (_, i) => 2 * i + 1 + (i % 2));
    return [...left, ...left.map((id) => (id % 2 ? id + 1 : id - 1))];
  }
  if (c.layout === 'V' && n === 8) return [1, 8, 4, 3, 6, 5, 7, 2];
  const rows = n / b;
  const inline =
    {
      1: [1],
      2: [1, 2],
      3: [1, 3, 2],
      4: [1, 3, 4, 2],
      5: [1, 2, 4, 5, 3],
      6: [1, 5, 3, 6, 2, 4],
      7: [1, 3, 5, 7, 2, 4, 6],
      8: [1, 6, 2, 5, 8, 3, 7, 4],
    }[rows] || Array.from({ length: rows }, (_, k) => (k % 2 ? rows - Math.floor(k / 2) : 1 + k / 2));
  return inline.flatMap((id) =>
    Array.from(
      { length: b },
      (_, k) => b * (id - 1) + 1 + (c.layout === 'Radial' && b % 2 === 1 ? (2 * k) % b : k),
    ),
  );
}

const pistonOnly = new Set(
  'strokes scavengePressure scavenging purge bore stroke rod pocket rods rodArea crown piston cam valves lift valveMaterial duration lsa advance spring vvt inletLow inletHigh outletLow outletHigh phaseWidth phaseCenter'.split(
    ' ',
  ),
);
export function applicable(f, c) {
  if (rotary(c) && pistonOnly.has(f.key)) return false;
  if (opposed(c) && (f.group === 'Valvetrain' || f.key === 'head' || f.key === 'pocket')) return false;
  if (c.fuel === 'Diesel' && ['retard', 'injection'].includes(f.key)) return false;
  return !f.when || f.when(c);
}
export const rotorNames = {
  piston: 'Rotor & apex seals',
  crank: 'Eccentric shaft',
  block: 'Trochoid housing',
  head: 'Side plate',
  induction: 'Induction',
  exhaust: 'Exhaust',
};
export const rotorNotes = {
  piston:
    'Three sealed working faces orbit the eccentric. The rotor turns once per three output revolutions. Each tip sweeps the housing.',
  crank:
    'The eccentric drives the rotor center in a circle. One rotor delivers three expansions per rotor revolution.',
  block:
    'The rotor tips trace a two-lobed epitrochoid. The housing carries the ports and rejects heat as the charge moves along its surface.',
  head: 'The side plate seals each rotor face axially and supports the stationary timing gear and bearings.',
};
export const accessoryDefaults = {
  electrical: 150,
  alternatorEff: 60,
  alternatorAmps: 120,
  acType: 'Off',
  acLoad: 3,
  acCutout: 'Full throttle',
  acRPM: 5000,
  waterPump: 'Mechanical',
  fanType: 'Off',
  fanPower: 500,
};
export function legacyConfig(raw) {
  if (raw && !Object.keys(accessoryDefaults).some((key) => Object.hasOwn(raw, key))) {
    raw = { ...accessoryDefaults, ...raw };
  }
  if (raw && !Object.keys(breathingDefaults).some((key) => Object.hasOwn(raw, key))) {
    raw = { ...breathingDefaults, ...raw };
  }
  if (!raw || Object.hasOwn(raw, 'strokes')) return raw;
  // The original v1 format predates alternate engines. Accept only the three
  // original architectures here. Validation of every original field still runs.
  if (!['Inline', 'Boxer', 'V'].includes(raw.layout)) return raw;
  return {
    intakeWindow: 15,
    exhaustWindow: 23,
    valveCycle: 'Conventional',
    closingAngle: 70,
    bankTilts: '',
    events: '',
    strokes: 4,
    spokes: 7,
    narrow: 16,
    shaftGap: 260,
    scavenging: 78,
    scavengePressure: 0.22,
    purge: 72,
    rotorRadius: 105,
    rotorWidth: 80,
    eccentricity: 15,
    sealLoss: 5,
    turboUnits: 3,
    cetane: 51,
    dieselDuration: 26,
    ...raw,
  };
}
