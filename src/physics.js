// SLIP Workbench · deterministic, single-zone engine.
// Public units live on fields. All material
// allowables, component maps and transfer coefficients are teaching estimates.

import { powerLedger, hotClearance } from './power-ledger.js';
import {
  familyFields,
  accessoryDefaults,
  bankCount,
  countRange,
  axes,
  rowPitch,
  orderFor,
  cycleDegrees,
  firingPeriod,
  rotary,
  opposed,
  variableClosing,
  intakeDuration,
  turboCount,
} from './families.js';
import {
  breathingFields,
  ductHardware,
  ductSizes,
  pulseTuning,
  feedDrop,
  outletDrop,
  inletTemperature,
  catalystTemperature,
} from './breathing.js';
const { PI, sin, cos, sqrt, abs, min, max, exp } = Math;
const radians = PI / 180;
const clamp = (x, lo = 0, hi = 1) => min(hi, max(lo, x));
const mix = (a, b, t) => a + (b - a) * clamp(t);
const step = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const bell = (x) => exp(-x * x);
const area = (d) => (PI * d * d) / 4;
const turbo = (c) => turboCount(c) > 0;
const belt = (c) => c.aspiration === 'Supercharger';
const boosted = (c) => c.aspiration !== 'Natural';
const centrifugal = (c) => belt(c) && c.blower === 'Centrifugal';
const positive = (c) => belt(c) && !centrifugal(c);
const variable = (c) => c.vvt === 'On' && !rotary(c) && !opposed(c);
const crownBreach = (c) => !rotary(c) && !opposed(c) && c.crown <= c.pocket;
const dual = (c) => variable(c) && c.cam === 'DOHC';

// Fuel properties are representative blends, in mass ratios, MJ/kg, kg/L and kJ/kg.
export const fuels = {
  Diesel: { afr: 14.5, lhv: 42.7, density: 0.834, vapor: 250, ron: 0 },
  'E100 race': { afr: 9, lhv: 26.8, density: 0.789, vapor: 850, ron: 112 },
  LPG: { afr: 15.5, lhv: 46.2, density: 0.54, vapor: 340, ron: 105 },
  CNG: { afr: 17.2, lhv: 50, density: 0.18, vapor: 0, ron: 120 },
  'Regular 91': { afr: 14.7, lhv: 43.4, density: 0.745, vapor: 340, ron: 91 },
  'Premium 98': { afr: 14.7, lhv: 43.4, density: 0.745, vapor: 340, ron: 98 },
  'Race 105': { afr: 14.7, lhv: 43.1, density: 0.75, vapor: 340, ron: 105 },
  E10: { afr: 14.1, lhv: 41.6, density: 0.75, vapor: 390, ron: 95 },
  E85: { afr: 9.8, lhv: 29.2, density: 0.782, vapor: 770, ron: 105 },
  Ethanol: { afr: 9, lhv: 26.8, density: 0.789, vapor: 850, ron: 109 },
  Methanol: { afr: 6.45, lhv: 19.9, density: 0.792, vapor: 1100, ron: 109 },
};
const blocks = {
  Aluminium: { mass: 1, hoop: 155, cooling: 1 },
  Iron: { mass: 1.68, hoop: 220, cooling: 0.86 },
  Magnesium: { mass: 0.83, hoop: 112, cooling: 0.91 },
  CGI: { mass: 1.54, hoop: 290, cooling: 0.83 },
};
const pistons = {
  Cast: { mass: 1, stress: 114, temp: 310 },
  Hypereutectic: { mass: 0.96, stress: 130, temp: 340 },
  Forged: { mass: 1.05, stress: 181, temp: 390 },
};
const rods = {
  Steel: { density: 7.8, tension: 260, compression: 385, modulus: 205000 },
  'Forged steel': { density: 7.8, tension: 420, compression: 630, modulus: 205000 },
  Titanium: { density: 4.5, tension: 460, compression: 600, modulus: 113000 },
  Aluminium: { density: 2.75, tension: 220, compression: 340, modulus: 71000 },
};
const cranks = {
  Cast: { mass: 0.94, stress: 164 },
  Forged: { mass: 1, stress: 245 },
  Billet: { mass: 1.02, stress: 308 },
};
export const fields = [];
const defaults = {};
let group = 'Geometry';
function range(key, label, value, min, max, step, unit, hint, when) {
  fields.push({ group, key, label, min, max, step, unit, hint, when });
  defaults[key] = value;
}
function choice(key, label, value, options, hint, when) {
  fields.push({ group, key, label, options, hint, when });
  defaults[key] = value;
}

familyFields({ choice, range });
fields.push({
  group,
  key: 'bankTilts',
  label: 'Bank directions',
  kind: 'sequence',
  hint: 'Set the independent tilt of each bank in degrees around the output shaft. Zero is upright. Extreme layouts may overlap.',
  when: (c) => c.layout === 'Custom',
});
range(
  'bore',
  'Bore',
  86,
  30,
  250,
  0.1,
  'mm',
  'Cylinder diameter sets piston area. Enlarging it increases swept volume quadratically and adds load to the crown.',
);
range(
  'stroke',
  'Stroke',
  86,
  10,
  360,
  0.1,
  'mm',
  'Twice the crank throw. More stroke adds displacement and piston speed at the same RPM. In an opposed-piston layout this is the travel of each piston.',
);
range(
  'rod',
  'Rod length',
  143,
  30,
  700,
  0.5,
  'mm',
  'Center to center. Longer rods reduce angularity and TDC acceleration. The model enforces a 1.3 minimum rod-to-stroke ratio.',
);
range(
  'compression',
  'Compression',
  9.8,
  3,
  32,
  0.1,
  ':1',
  'BDC volume divided by TDC volume. Higher compression improves expansion work but reduces knock margin.',
);
range(
  'redline',
  'Redline',
  7000,
  1000,
  30000,
  100,
  'rpm',
  'Sets fuel cutoff above this speed. Raising the limit exposes higher inertial loads and stretches the RPM maps.',
);
range(
  'angle',
  'Bank angle',
  90,
  5,
  180,
  1,
  '°',
  'Included angle between banks. Wider engines package lower and need more width.',
  (c) => ['V', 'W', 'W3', 'X', 'Fan'].includes(c.layout),
);
range(
  'wall',
  'Liner wall',
  5,
  1,
  25,
  0.1,
  'mm',
  'Thickness between gas pressure and coolant. A thicker wall adds mass and lowers pressure stress. On piston engines it also lengthens the block.',
);
range(
  'flywheel',
  'Flywheel',
  8,
  0.5,
  150,
  0.5,
  'kg',
  'Rotating mass stores energy. A lighter flywheel revs faster without changing steady dyno power.',
);
range(
  'pocket',
  'Valve relief',
  2.4,
  0,
  6,
  0.1,
  'mm',
  'Depth of the cutout under the valve. More relief improves overlap clearance but reduces local crown thickness.',
);

fields.push({
  group,
  key: 'sequence',
  label: 'Firing order',
  kind: 'sequence',
  hint: 'Swap two events to rephase the crank throws and cams. Cylinder 1 stays at zero. Even firing keeps mean torque unchanged, but inertial forces and rocking moments can change.',
  when: (c) => c.cylinders > 2,
});
fields.push({
  group,
  key: 'events',
  label: 'Firing angles',
  kind: 'sequence',
  hint: 'Override individual firing angles in shaft degrees. The first event stays at zero. Equal angles allow simultaneous firing.',
  when: (c) => c.cylinders > 1 && c.layout !== 'Boxer',
});
group = 'Materials';
choice(
  'block',
  'Block',
  'Aluminium',
  Object.keys(blocks),
  'Iron and compacted graphite iron (CGI) trade weight and heat conduction for pressure capacity.',
);
choice(
  'head',
  'Head',
  'Aluminium',
  ['Aluminium', 'Iron'],
  'Iron carries higher pressure. Aluminium sheds heat faster and reduces the knock tendency.',
);
choice(
  'piston',
  'Pistons',
  'Forged',
  Object.keys(pistons),
  'Forging increases thermal and pressure capacity. Reciprocating mass sets tensile load at high RPM.',
);
range(
  'crown',
  'Crown thickness',
  8,
  1,
  42,
  0.1,
  'mm',
  'More metal resists pressure bending but adds mass above the pin. The valve relief removes some material.',
);
choice(
  'rods',
  'Connecting rods',
  'Forged steel',
  Object.keys(rods),
  'Density sets inertia. Strength and stiffness set the tensile, compressive and buckling limits.',
);
range(
  'rodArea',
  'Rod section',
  180,
  30,
  3500,
  5,
  'mm²',
  'Equivalent beam area. Thickening the rod improves load capacity and buckling resistance but adds inertia.',
);
choice(
  'crank',
  'Crankshaft',
  'Forged',
  Object.keys(cranks),
  'Material changes crank bending capacity. Long strokes and high cylinder loads bend the crank webs.',
);
range(
  'journal',
  'Crankpin diameter',
  50,
  10,
  200,
  1,
  'mm',
  'Effective pin diameter. A larger journal handles bending and torsion with a mass and friction penalty.',
);

group = 'Valvetrain';
choice(
  'valveCycle',
  'Intake closing',
  'Conventional',
  ['Conventional', 'Early closing', 'Late closing'],
  'Explore valve-timed Atkinson and Miller operation. Early or late closing lowers the trapped compression ratio without shortening expansion. Boost can recover charge density.',
  (c) => c.strokes === 4 && !rotary(c) && !opposed(c),
);
range(
  'closingAngle',
  'Closing from BDC',
  70,
  5,
  105,
  1,
  '°',
  'Intake closes this many crank degrees before or after bottom dead center, before cam advance and variable phasing. The opening angle stays fixed.',
  variableClosing,
);
choice(
  'cam',
  'Cam drive',
  'DOHC',
  ['SOHC', 'DOHC'],
  'Twin cams drive the valves directly here. A single cam uses heavier followers but saves head mass.',
);
range(
  'valves',
  'Valves per cylinder',
  4,
  2,
  4,
  2,
  '',
  'Four smaller valves usually offer more curtain area and lower moving mass per valve than two large valves.',
);
range(
  'lift',
  'Valve lift',
  10,
  4,
  19,
  0.1,
  'mm',
  'More lift exposes a larger flow curtain until the port becomes limiting. It also increases spring load demand.',
);
range(
  'duration',
  'Duration',
  248,
  190,
  330,
  2,
  '°',
  'Crank degrees from open to shut. Longer duration helps high-speed filling and can spill charge at low RPM.',
);
range(
  'lsa',
  'Lobe separation',
  112,
  95,
  130,
  1,
  '°',
  'Cam degrees between lobe peaks. Narrower angles increase overlap and the chance of valve contact.',
);
range(
  'advance',
  'Cam advance',
  2,
  -20,
  20,
  1,
  '°',
  'Moves both lobes earlier by this many crank degrees. Earlier inlet closing traps more charge at low speed.',
);
choice(
  'vvt',
  'Variable timing',
  'Off',
  ['Off', 'On'],
  'Phase the camshafts across a speed band. Twin cams can shift independently. Single-cam engines move both sets of valves together.',
);
range(
  'phaseCenter',
  'Phasing midpoint',
  58,
  10,
  95,
  1,
  '%',
  'Fraction of redline where the phaser is halfway through its low-to-high transition.',
  variable,
);
range(
  'phaseWidth',
  'Phasing band',
  30,
  5,
  95,
  1,
  '%',
  'Width of the transition as a fraction of redline. A narrow band makes timing change abruptly.',
  variable,
);
range(
  'inletLow',
  'Low-speed inlet',
  8,
  -20,
  20,
  1,
  '°',
  'Inlet advance added to the base setting below the transition. Combined phasing stops at ±28 crank degrees.',
  variable,
);
range(
  'inletHigh',
  'High-speed inlet',
  -6,
  -20,
  20,
  1,
  '°',
  'Top-end inlet advance. A negative value closes the intake later to use flow inertia.',
  variable,
);
range(
  'outletLow',
  'Low-speed exhaust',
  6,
  -20,
  20,
  1,
  '°',
  'Exhaust advance below the transition. Earlier exhaust closing can reduce low-speed reversion.',
  dual,
);
range(
  'outletHigh',
  'High-speed exhaust',
  -2,
  -20,
  20,
  1,
  '°',
  'Exhaust advance above the transition. Later opening extracts more expansion work but leaves less blowdown time.',
  dual,
);
choice(
  'valveMaterial',
  'Valve material',
  'Steel',
  ['Steel', 'Titanium', 'Inconel'],
  'Light valves need less force to follow the lobe. Hot exhausts favor a higher-temperature alloy.',
);
range(
  'spring',
  'Open spring force',
  740,
  50,
  8000,
  10,
  'N',
  'Force per fully open valve. More spring load resists float and adds friction.',
);

group = 'Intake';
breathingFields({ range, choice }, group);
range(
  'runner',
  'Runner length',
  360,
  40,
  2200,
  5,
  'mm',
  'Longer intake paths return a pressure wave later, moving the tuned filling band down the rev range.',
);
range(
  'port',
  'Intake port',
  38,
  8,
  160,
  0.5,
  'mm',
  'Equivalent diameter per cylinder. A small port raises gas speed and limits high-RPM flow.',
);
range(
  'throttle',
  'Throttle bore',
  68,
  10,
  600,
  1,
  'mm',
  'Equivalent bore for the whole engine. A restriction here drops manifold pressure as airflow rises.',
);
group = 'Exhaust';
breathingFields({ range, choice }, group);
range(
  'header',
  'Primary length',
  520,
  40,
  3800,
  10,
  'mm',
  'Exhaust pulses return as scavenging waves. Their timing can either help or hinder cylinder filling.',
);
range(
  'pipe',
  'Exhaust bore',
  70,
  12,
  600,
  1,
  'mm',
  'Inside diameter per exhaust branch. A restrictive pipe increases backpressure and pumping loss.',
);

group = 'Induction';
choice(
  'aspiration',
  'Aspiration',
  'Turbo',
  ['Natural', 'Turbo', 'Twin turbo', 'Quad turbo', 'Octa turbo', 'Turbo array', 'Supercharger'],
  'A turbo recovers exhaust energy. A belt-driven blower takes power from the crank. Parallel twins split the mass flow.',
);
range(
  'turboUnits',
  'Parallel units',
  3,
  1,
  16,
  1,
  '',
  'Independent, equal-size compressor and turbine pairs share the flow. Additional units can run below their surge threshold.',
  (c) => c.aspiration === 'Turbo array',
);
range(
  'boost',
  'Boost target',
  0.85,
  0,
  12,
  0.05,
  'bar',
  'Gauge pressure before plumbing losses. The wastegate or bypass regulates to this ceiling if hardware permits.',
  boosted,
);
range(
  'compressor',
  'Compressor inducer',
  49,
  12,
  280,
  1,
  'mm',
  'A larger inlet moves more air, but the compressor can surge at low flow. The simulation limits boost to its estimated map.',
  (c) => turbo(c) || centrifugal(c),
);
range(
  'turbine',
  'Turbine exducer',
  46,
  12,
  250,
  1,
  'mm',
  'Smaller turbines build pressure sooner but restrict the exhaust at high flow.',
  turbo,
);
range(
  'ar',
  'Turbine A/R',
  0.8,
  0.3,
  1.8,
  0.01,
  '',
  'Housing area divided by radius in conventional sizing units. Lower A/R biases boost toward low engine speed.',
  turbo,
);
range(
  'gate',
  'Wastegate diameter',
  32,
  8,
  180,
  1,
  'mm',
  'Exhaust bypass diameter per turbo. A small wastegate can leave excessive backpressure at high flow.',
  turbo,
);
range(
  'rotor',
  'Rotor inertia',
  100,
  45,
  180,
  5,
  '%',
  'Relative to the estimated wheel inertia at these diameters. Heavier wheels take longer to reach the same steady boost.',
  turbo,
);
range(
  'plenum',
  'Charge volume',
  6,
  0.5,
  20,
  0.5,
  'L',
  'Volume of the cooler, pipes and intake downstream of the compressor. More volume adds filling time during boost buildup.',
  turbo,
);
choice(
  'bearing',
  'Turbo bearing',
  'Ball',
  ['Journal', 'Ball'],
  'Bearing losses change the fraction of turbine work available to the compressor.',
  turbo,
);
range(
  'turbineEta',
  'Turbine efficiency',
  72,
  40,
  90,
  1,
  '%',
  'Lower efficiency needs a larger exhaust pressure drop to deliver the same compressor power.',
  turbo,
);
choice(
  'blower',
  'Blower type',
  'Twin screw',
  ['Roots', 'Twin screw', 'Centrifugal'],
  'Positive displacement moves a fixed volume per turn. A centrifugal unit builds pressure roughly with speed squared.',
  belt,
);
range(
  'blowerSize',
  'Air per turn',
  1.35,
  0.25,
  45,
  0.05,
  'L/rev',
  'Geometric displacement of the blower. Excess air bypasses the rotors once the target is met.',
  positive,
);
range(
  'pulley',
  'Drive ratio',
  1.5,
  0.5,
  4,
  0.05,
  ':1',
  'Blower input turns per crank revolution. More speed generates more flow at the cost of heat and belt power.',
  belt,
);
range(
  'stepUp',
  'Internal step-up',
  7,
  3,
  14,
  0.1,
  ':1',
  'Gear ratio between the blower input shaft and its centrifugal impeller. Tip speed limits the available pressure.',
  centrifugal,
);
range(
  'beltEta',
  'Belt efficiency',
  94,
  65,
  99,
  1,
  '%',
  'Fraction of crankshaft drive power delivered to the supercharger. Lower efficiency costs shaft output.',
  belt,
);
range(
  'compEta',
  'Compressor efficiency',
  76,
  40,
  90,
  1,
  '%',
  'Best-case adiabatic efficiency. Moving away from the center of the flow map heats the air further.',
  boosted,
);
range(
  'intercooler',
  'Intercooler',
  72,
  0,
  98,
  1,
  '%',
  'Fraction of compressor temperature rise removed before the charge reaches the manifold.',
  boosted,
);
range(
  'drop',
  'Charge pressure drop',
  4,
  0,
  25,
  1,
  '%',
  'Pressure lost in plumbing and the charge cooler at nominal flow. Higher losses reduce cylinder air mass.',
  boosted,
);

group = 'Fuel';
range(
  'cetane',
  'Cetane number',
  51,
  30,
  80,
  1,
  '',
  'Higher cetane reduces modeled compression ignition delay. The diesel approximation uses injected mass to govern load.',
  (c) => c.fuel === 'Diesel',
);
range(
  'dieselDuration',
  'Injection duration',
  26,
  4,
  85,
  1,
  '°',
  'Duration of the main fuel delivery in crank degrees. Start timing uses the advance setting.',
  (c) => c.fuel === 'Diesel',
);
choice(
  'fuel',
  'Fuel',
  'Premium 98',
  Object.keys(fuels),
  'Gasoline grade uses RON. Alcohol blends have different stoichiometric ratios, energy density, evaporation cooling and knock tolerance.',
);
choice(
  'injection',
  'Injection',
  'Direct',
  ['Port', 'Direct'],
  'Direct injection cools the trapped charge. Port injection cools the incoming air but fuel vapor displaces some oxygen.',
);
range(
  'lambda',
  'Target lambda',
  0.89,
  0.45,
  3,
  0.01,
  'λ',
  'Actual air-to-fuel ratio divided by stoichiometric. Rich mixtures use more fuel. Very lean mixtures can misfire.',
);
range(
  'injector',
  'Injector flow',
  520,
  60,
  30000,
  10,
  'cc/min',
  'Effective volume flow per cylinder at the nominal differential pressure. Saturation makes the mixture leaner than requested.',
);
range(
  'rail',
  'Fuel pressure ratio',
  1,
  0.5,
  2.5,
  0.05,
  '×',
  'Differential pressure relative to the injector rating. Flow increases with the square root of this ratio.',
);
range(
  'pump',
  'Pump capacity',
  220,
  25,
  80000,
  5,
  'L/h',
  'Total liquid delivery at the operating pressure. Fuel flow cannot exceed this rating.',
);
range(
  'fuelLimit',
  'Fuel flow limit',
  130,
  1,
  50000,
  1,
  'kg/h',
  'A total mass-flow ceiling independent of injector capacity. Reducing it reveals delivery limits in the top end.',
);
range(
  'spark',
  'Ignition advance',
  20,
  0,
  45,
  1,
  '° BTDC',
  'Crank degrees before firing TDC. Timing controls when pressure peaks relative to useful crank leverage.',
);
range(
  'retard',
  'Knock correction',
  10,
  0,
  24,
  1,
  '°',
  'Maximum timing the model can remove when the estimated octane requirement exceeds fuel tolerance.',
);

group = 'Cooling';
range(
  'radiator',
  'Radiator conductance',
  2.3,
  0.2,
  160,
  0.1,
  'kW/K',
  'Heat rejected per degree above ambient with airflow. Thermal equilibrium rises when heat input exceeds the cooling system.',
);
range(
  'thermostat',
  'Thermostat',
  88,
  65,
  110,
  1,
  '°C',
  'Coolant target after warmup. The thermostat throttles radiator flow below this temperature.',
);
range(
  'oilCooler',
  'Oil cooler',
  0.42,
  0.05,
  45,
  0.01,
  'kW/K',
  'Heat rejected from hot oil above ambient. More conductance lowers oil and bearing temperatures.',
);
range(
  'viscosity',
  'Oil viscosity',
  11,
  4,
  24,
  0.5,
  'cSt',
  'Kinematic viscosity at 100 °C. Thicker oil adds drag but builds a stronger oil film when hot.',
);
choice(
  'jets',
  'Piston oil jets',
  'On',
  ['On', 'Off'],
  'Undercrown jets transfer heat from the crown to the oil circuit and need pump power.',
);

group = 'Accessories';
const acInstalled = (c) => c.acType !== 'Off';
range(
  'electrical',
  'Electrical demand',
  accessoryDefaults.electrical,
  0,
  8000,
  10,
  'W',
  'Steady load for ignition, electronics, lighting and cabin systems. Electric compressor, pump and fan draw are added separately.',
);
range(
  'alternatorAmps',
  'Alternator rating',
  accessoryDefaults.alternatorAmps,
  20,
  500,
  5,
  'A',
  'Maximum output on a 14 V bus. Low engine speed reduces available current. A larger unit adds mass and cost.',
);
range(
  'alternatorEff',
  'Alternator efficiency',
  accessoryDefaults.alternatorEff,
  30,
  95,
  1,
  '%',
  'Share of crank power delivered as electrical output, including drive and conversion losses.',
);
choice(
  'acType',
  'A/C compressor',
  accessoryDefaults.acType,
  ['Off', 'Fixed clutch', 'Variable', 'Electric'],
  'Off removes the air-conditioning hardware. A fixed unit engages through a clutch. Variable displacement limits high-speed demand. An electric compressor draws from the 14 V bus.',
);
range(
  'acLoad',
  'Compressor load',
  accessoryDefaults.acLoad,
  0.2,
  15,
  0.1,
  'kW',
  'Compressor shaft power at 2,500 engine rpm or at the electric motor setpoint. Simulates continuous cooling demand while engaged.',
  acInstalled,
);
choice(
  'acCutout',
  'A/C cutout',
  accessoryDefaults.acCutout,
  ['Full throttle', 'Always on', 'High RPM'],
  'Shed the cooling load at 90% throttle, run continuously, or disengage above a selected engine speed.',
  acInstalled,
);
range(
  'acRPM',
  'Cutout speed',
  accessoryDefaults.acRPM,
  800,
  30000,
  100,
  'rpm',
  'The compressor disengages at this speed. A lower setting frees more high-speed power.',
  (c) => acInstalled(c) && c.acCutout === 'High RPM',
);
choice(
  'waterPump',
  'Coolant pump',
  accessoryDefaults.waterPump,
  ['Mechanical', 'Electric'],
  'The mechanical pump follows engine speed. Electric drive meters coolant flow by engine heat load and draws through the charging system.',
);
choice(
  'fanType',
  'Radiator fan',
  accessoryDefaults.fanType,
  ['Off', 'Electric', 'Viscous', 'Direct'],
  'Off uses radiator airflow alone. Electric runs at the selected power. A viscous coupling limits driven speed. Direct follows engine speed and incurs rising drag.',
);
range(
  'fanPower',
  'Fan rating',
  accessoryDefaults.fanPower,
  50,
  4000,
  50,
  'W',
  'Shaft demand at the electric setpoint or 3,000 engine rpm for belt drives. A larger fan increases radiator heat rejection.',
  (c) => c.fanType !== 'Off',
);

group = 'Environment';
range(
  'ambient',
  'Air temperature',
  20,
  -30,
  55,
  1,
  '°C',
  'Warmer air carries less oxygen per liter and gives the radiator less temperature difference.',
);
range(
  'altitude',
  'Altitude',
  0,
  -400,
  5000,
  50,
  'm',
  'Barometric pressure falls with altitude. Compressors must work harder to reach the same gauge boost.',
);
range(
  'humidity',
  'Relative humidity',
  45,
  0,
  100,
  1,
  '%',
  'Water vapor displaces dry air. At higher temperature the same relative humidity replaces more oxygen.',
);

group = 'Maps';
const maps = fields.filter((f) => ['boost', 'lambda', 'spark'].includes(f.key));
for (const { key, label, unit, step: increment, when } of maps) {
  const limit = { boost: 2, lambda: 0.4, spark: 20 }[key];
  for (let i = 0; i <= 4; i++)
    range(
      key + i,
      label + ' · ' + i * 25 + '%',
      0,
      -limit,
      limit,
      increment,
      unit,
      'Additive trim at ' +
        i * 25 +
        '% of redline. Interpolated between neighboring nodes and limited to the base control range.',
      when,
    );
}

// Copy only known keys and valid primitive values from saves or shared builds.
export function normalize(raw) {
  const c = {};
  for (const f of fields) {
    const v = raw?.[f.key];
    if (f.kind === 'sequence') continue;
    if (f.options) c[f.key] = f.options.includes(v) ? v : defaults[f.key];
    else if (Number.isFinite(v)) {
      const n = f.min + Math.round((v - f.min) / f.step) * f.step;
      c[f.key] = clamp(Math.round(n * 1e5) / 1e5, f.min, f.max);
    } else c[f.key] = defaults[f.key];
  }
  const counts = countRange(c);
  if (opposed(c)) {
    c.strokes = 2;
    c.exhaustWindow = max(c.exhaustWindow, c.intakeWindow + 2);
  }
  c.cylinders = clamp(counts.step * Math.round(c.cylinders / counts.step), counts.min, counts.max);
  c.eccentricity = min(c.eccentricity, Math.floor(2 * c.rotorRadius) / 10);
  if (c.fuel === 'Diesel') c.injection = 'Direct';
  c.rod = max(c.rod, Math.ceil(c.stroke * 2.6) / 2);
  const custom =
    typeof raw?.sequence === 'string' && raw.sequence.length < 256 ? raw.sequence.split('-').map(Number) : [];
  const n = c.cylinders;
  const valid =
    custom.length === n &&
    custom[0] === 1 &&
    new Set(custom).size === n &&
    custom.every((id) => Number.isInteger(id) && id >= 1 && id <= n);
  const paired =
    c.layout !== 'Boxer' ||
    custom.slice(0, n / 2).every((id, i) => custom[i + n / 2] === (id % 2 ? id + 1 : id - 1));
  c.sequence = valid && paired ? custom.join('-') : '';
  const readSeries = (v, count, lo, hi, ordered) => {
    if (typeof v !== 'string' || !v || v.length > 640) return '';
    const vals = v.split(',').map((x) => (x.trim() === '' ? NaN : Number(x)));
    if (vals.length !== count || (ordered && vals[0] !== 0)) return '';
    return vals.every(
      (x, i) => Number.isFinite(x) && x >= lo && x <= hi && (!ordered || !i || x >= vals[i - 1]),
    )
      ? vals.join(',')
      : '';
  };
  c.events = c.layout === 'Boxer' ? '' : readSeries(raw?.events, n, 0, firingPeriod(c) - 0.01, true);
  c.bankTilts = c.layout === 'Custom' ? readSeries(raw?.bankTilts, c.spokes, -180, 180, false) : '';
  return c;
}

export function targets(c, rpm) {
  const x = clamp(rpm / c.redline) * 4;
  const i = min(3, Math.floor(x));
  const result = {};
  for (const { key, min, max } of maps)
    result[key] = clamp(c[key] + mix(c[key + i], c[key + (i + 1)], x - i), min, max);
  return result;
}

function travelAt(c, deg) {
  if (rotary(c)) return 1.5 * c.eccentricity * (1 - cos((deg * radians * 2) / 3));
  const a = deg * radians,
    r = c.stroke / 2;
  return r * (1 - cos(a)) + c.rod - sqrt(c.rod ** 2 - (r * sin(a)) ** 2);
}
function liftAt(c, deg, peak, intake = false) {
  const x =
    (deg - peak) /
    (rotary(c) ? 318 : c.strokes === 2 ? c.duration * 0.42 : intake ? intakeDuration(c) : c.duration);
  return abs(x) < 0.5 ? 0.5 + 0.5 * cos(2 * PI * x) : 0;
}
function portTiming(c) {
  // Invert the slider crank for a liner edge measured from the TDC crown.
  const edge = (travel) => {
    const r = c.stroke / 2,
      d = c.rod + r - travel;
    return Math.acos(clamp((d * d + r * r - c.rod * c.rod) / (2 * d * r), -1, 1)) / radians;
  };
  const intakeTravel = c.stroke * (1 - c.intakeWindow * 0.01);
  const exhaustTravel = c.stroke * (1 - c.exhaustWindow * 0.01);
  const evo = edge(exhaustTravel);
  const inlet = edge(intakeTravel);
  // The exhaust window closes last on synchronized shafts. Its closing
  // position, rather than inlet closing, defines the start of compression.
  return {
    intakeTravel,
    exhaustTravel,
    intakeOpen: inlet,
    intakeClose: 360 - inlet,
    ivc: 360 - evo,
    evo,
    intakePeak: 180,
    exhaustPeak: 180,
    gap: (2 * c.stroke) / (c.compression - 1),
  };
}
function effectiveCompression(c, closure) {
  const span = rotary(c) ? 3 * c.eccentricity : c.stroke;
  return 1 + (travelAt(c, closure) * (c.compression - 1)) / span;
}
function camProfile(c, rpm) {
  if (opposed(c)) return portTiming(c);
  const t = step(0.5 + ((100 * rpm) / c.redline - c.phaseCenter) / c.phaseWidth);
  const intake = variable(c) ? clamp(c.advance + mix(c.inletLow, c.inletHigh, t), -28, 28) : c.advance;
  const exhaust = dual(c) ? clamp(c.advance + mix(c.outletLow, c.outletHigh, t), -28, 28) : intake;
  if (rotary(c)) return { intakePeak: 692, exhaustPeak: 385, ivc: 851, evo: 226, gap: 2 };
  const short = c.strokes === 2;
  const exchange = short ? 180 : 360;
  const separation = c.lsa * (short ? 0.21 : 1);
  const duration = c.duration * (short ? 0.42 : 1);
  const inletDuration = short ? duration : intakeDuration(c);
  const intakePeak = exchange + separation - intake + (inletDuration - duration) / 2;
  const exhaustPeak = exchange - separation - exhaust;
  const ivc = intakePeak + inletDuration / 2 + (c.strokes === 6 ? 360 : 0);
  const evo = exhaustPeak - duration / 2;
  const clearance = min((c.stroke / (c.compression - 1)) * 0.3, 1.5) + c.pocket;
  let gap = Infinity;
  for (let i = exchange - 125; i <= exchange + 125; i++) {
    const lift = max(liftAt(c, i, intakePeak, true), liftAt(c, i, exhaustPeak)) * c.lift;
    gap = min(gap, travelAt(c, i) + clearance - 0.94 * lift);
  }
  return { ivc, evo, intakePeak, exhaustPeak, gap };
}
// Shared with the manufacturing estimate. The nominal housing includes the
// outer casting, jacket and a 5 mm liner. Integrate the extra inner wall as
// perimeter times width times thickness, in mm³, with aluminium as the base.
export function rotaryMass(c, litres) {
  const n = c.cylinders;
  const addedWall = 2 * PI * c.rotorRadius * c.rotorWidth * n * (c.wall - 5) * 2.7e-6;
  const housing = (21 * litres + 3 * n + addedWall) * blocks[c.block].mass;
  const plates = (9 * litres + 1.4 * n) * (c.head === 'Iron' ? 1.58 : 1);
  const rotors = 9 * litres + 1.7 * n;
  const shaft = (5.1 * litres + 1.1 * n) * cranks[c.crank].mass * (c.journal / 50) ** 2;
  const total = 19 + 4.9 * litres + 0.8 * n + housing + plates + rotors + shaft;
  return { housing, plates, rotors, shaft, total };
}

// Increment relative to the alternator and mechanical coolant pump already
// included in the base engine. Rated loads determine installed hardware even
// when an A/C cutout is active at the current operating point.
export function accessoryHardware(c) {
  const ac = c.acType !== 'Off',
    electric = c.acType === 'Electric',
    variable = c.acType === 'Variable';
  const fan = c.fanType !== 'Off',
    pump = c.waterPump === 'Electric';
  const massDelta =
    0.009 * (c.alternatorAmps - 120) +
    (ac ? (electric ? 6.1 : variable ? 5.5 : 5.1) + 0.45 * c.acLoad : 0) +
    (fan ? 1.2 + 0.0015 * c.fanPower : 0) +
    (pump ? 0.64 : 0);
  const price =
    68 +
    0.38 * (c.alternatorAmps - 120) +
    0.5 * (c.alternatorEff - 60) +
    (ac ? (electric ? 305 : variable ? 194 : 133) + 22 * c.acLoad : 0) +
    (fan ? (c.fanType === 'Direct' ? 18 : c.fanType === 'Viscous' ? 65 : 46) + 0.045 * c.fanPower : 0) +
    (pump ? 87 : 0);
  return { massDelta, price, fitting: (ac ? 0.45 : 0) + (fan ? 0.14 : 0) + (pump ? 0.1 : 0) };
}

export function geometry(c, rpm = 0) {
  const order = orderFor(c);
  const degrees = cycleDegrees(c),
    period = firingPeriod(c),
    isRotor = rotary(c);
  const phases = Array.from(
    { length: c.cylinders },
    (_, i) =>
      ((order.indexOf(i + 1) * period) /
        (c.layout === 'Boxer' && c.strokes !== 4 ? c.cylinders / 2 : c.cylinders)) %
      period,
  );
  if (c.events)
    c.events.split(',').forEach((v, i) => {
      phases[order[i] - 1] = Number(v);
    });
  const pitch = rowPitch(c);
  const crownHeight = c.bore * 0.29 + c.crown;
  const deck = c.rod + c.stroke / 2 + crownHeight;
  const paired = opposed(c);
  const multiplicity = paired ? 2 : 1;
  const span = isRotor ? 3 * c.eccentricity : multiplicity * c.stroke;
  const clearance = span / (c.compression - 1);
  const areaMm = isRotor ? sqrt(3) * c.rotorRadius * c.rotorWidth : area(c.bore);
  const cc = (areaMm * span) / 1000;
  const litres = (cc * c.cylinders) / 1000;
  const banks = bankCount(c),
    positions = axes(c, pitch, deck);
  const angle = (2 * positions[0].tilt) / radians;

  // Cylinder masses in kg. Approximate the ends of the rod, pin and skirt
  // separately from the shank and piston crown.
  const pistonMass = (areaMm * c.crown * 2.7e-6 + 0.23 * (c.bore / 86) ** 2) * pistons[c.piston].mass;
  const rodMass = (c.rod * c.rodArea + 39500 * (c.journal / 50) ** 2) * rods[c.rods].density * 1e-6;
  const reciprocating = isRotor ? 0 : pistonMass + rodMass / 3;
  // Account for the extra span of staggered rows. Approximate the added
  // shaft as journal stock and the cast rails as two strips per bank.
  const extraPitch = isRotor ? 0 : max(0, pitch - (c.bore + c.wall * 2 + 6));
  const shaftExtension = (extraPitch * c.cylinders) / banks;
  const extraWeb = 2 * c.wall * extraPitch * c.cylinders * 2.7e-6;
  const crankMass =
    cranks[c.crank].mass *
    (3 +
      c.cylinders * (1.45 * (c.journal / 50) ** 2 + (1.75 * c.stroke) / 86) +
      shaftExtension * area(c.journal) * 7.8e-6);
  const blockMass =
    (9 * banks ** 0.45 +
      13 * litres +
      (1.5 * c.cylinders * c.wall) / 5 +
      extraWeb * (c.stroke + crownHeight + 0.385 * c.bore)) *
    blocks[c.block].mass;
  const headMass = paired
    ? 0
    : (4 * banks +
        c.cylinders * (3 + c.valves * 0.85 + (c.cam === 'DOHC' ? 1.5 : 0)) +
        extraWeb * 0.55 * c.bore) *
      (c.head === 'Iron' ? 1.58 : 1);
  const inductionMass = turbo(c)
    ? 7 + turboCount(c) * (3 + 7 * (c.compressor / 49) ** 2)
    : belt(c)
      ? 12 + (positive(c) ? 6 * c.blowerSize : 4)
      : 0;
  const gearMass = paired ? 8 + 0.015 * (deck * 2 + clearance) : 0;
  const mass =
    c.flywheel +
    gearMass +
    multiplicity * (crankMass + c.cylinders * (pistonMass + rodMass)) +
    blockMass +
    headMass +
    inductionMass +
    20 +
    6 * litres;
  const inertia =
    0.5 * c.flywheel * 0.146 ** 2 +
    0.5 * gearMass * ((deck * 2 + clearance) / 8000) ** 2 +
    multiplicity *
      (crankMass * (c.stroke * 0.0004) ** 2 +
        c.cylinders * (0.5 * reciprocating + (2 * rodMass) / 3) * (c.stroke * 0.0005) ** 2);
  const ambientK = c.ambient + 273.15;
  const baro = 1.01325 * (1 - 2.25577e-5 * c.altitude) ** 5.25588;
  const vapor = (0.006108 * exp((17.27 * c.ambient) / (237.3 + c.ambient)) * c.humidity) / 100;
  const dryDensity = (1e5 * (baro - vapor)) / (287.05 * ambientK);
  const density = dryDensity + (vapor * 1e5) / (461.5 * ambientK);
  const profile = camProfile(c, rpm);
  const rotaryParts = isRotor && rotaryMass(c, litres);
  // Replace the old lumped manifold allowance in the base engine estimate.
  const ductMass = ductHardware(c).total - (1.7 + 1.61 * litres + c.cylinders * 0.475);
  const extraMass = ductMass + accessoryHardware(c).massDelta;
  return {
    litres,
    cc,
    areaMm,
    mass: isRotor
      ? c.flywheel + inductionMass + rotaryParts.total + extraMass
      : mass + (positions.at(-1).shaft ? 8 + c.shaftGap * 0.015 : 0) + extraMass,
    inertia: isRotor
      ? 0.5 * c.flywheel * 0.146 ** 2 +
        rotaryParts.shaft * (0.5 * (c.journal * 0.0005) ** 2 + (c.eccentricity * 0.001) ** 2) +
        rotaryParts.rotors * ((0.4 * (c.rotorRadius * 0.001) ** 2) / 9 + (c.eccentricity * 0.001) ** 2)
      : inertia,
    order,
    positions,
    degrees,
    period,
    span,

    phases,
    angle,
    banks,
    pitch,
    crownHeight,
    deck,
    clearance,
    ...profile,
    effectiveCompression: effectiveCompression(c, profile.ivc),
    pistonMass,
    rodMass,
    reciprocating,
    ambientK,
    baro,
    density,
    dryDensity,
  };
}

// A harmonic approximation to the runner and header waves coupled to a
// curtain-area restriction. The port term is asymptotic in volume throughput.
function breathe(c, g, rpm) {
  const diameter = c.bore * (c.valves === 4 ? 0.395 : 0.5);
  const curtain = (c.valves / 2) * PI * diameter * c.lift * 0.5;
  const throat = min((c.valves / 2) * area(0.88 * diameter), area(c.port));
  const section = min(curtain, throat) * 0.8e-6;
  const duration = intakeDuration(c);
  const velocity = (((g.cc * 1e-6 * rpm) / 120) * (720 / duration)) / section;
  const acoustic = sqrt(1.4 * 287.05 * g.ambientK);
  const ducts = ductSizes(c);
  const overlap = opposed(c)
    ? g.intakeClose - g.intakeOpen
    : (rotary(c) ? 318 : ((duration + c.duration) / 2) * (c.strokes === 2 ? 0.42 : 1)) -
      (g.intakePeak - g.exhaustPeak);
  const wave = pulseTuning(c, g, rpm, acoustic, overlap, ducts, turbo(c));
  // Calibrate the conventional lobe at the current phasing, then scale its
  // charge by the change in volume retained on closing. Matching valve
  // events give identical results, whichever control selected them.
  const baseClose = g.ivc - (duration - c.duration);
  const conventional = 1 - clamp(((baseClose - g.degrees + 180 - 17 - rpm * 0.0067) / 145) ** 2, 0, 0.62);
  const timing = variableClosing(c)
    ? min(1.05, (conventional * travelAt(c, g.ivc)) / max(0.01, travelAt(c, baseClose)))
    : conventional;
  const reversion = 1 - clamp(overlap / 170, 0, 0.62) * bell(rpm / 2900);
  const valveMass =
    (0.029 + 0.036 * (diameter / 34) ** 2) *
    (c.cam === 'SOHC' ? 1.21 : 1) *
    { Steel: 1, Titanium: 0.73, Inconel: 1.07 }[c.valveMaterial];
  const acceleration = 2 * PI ** 2 * c.lift * 0.001 * ((rpm * 6) / min(c.duration, duration)) ** 2;
  let float = (valveMass * acceleration) / c.spring;
  let ve =
    ((0.991 + wave) * timing * reversion * (1 - step((float - 1) / 0.8) * 0.88)) /
    sqrt(1 + (velocity / (acoustic * 0.61)) ** 2);
  let portVelocity = velocity;
  if (rotary(c)) {
    float = 0;
    portVelocity = (g.cc * 0.000001 * rpm) / 60 / (area(c.port) * 0.000001);
    ve = ((0.925 + wave * 0.5) * (1 - c.sealLoss * 0.01)) / sqrt(1 + (portVelocity / (acoustic * 0.53)) ** 2);
  } else if (opposed(c)) {
    // One pair breathes through distributed liner windows. The average
    // exposed area allows for bridges, partial uncovering and discharge.
    float = 0;
    const windowArea = PI * c.bore * (c.stroke - g.intakeTravel) * 0.36;
    const flowArea = min(area(c.port), windowArea) * 0.8e-6;
    portVelocity = (g.cc * 1e-6 * rpm * 6) / (overlap * flowArea);
    const retention = travelAt(c, g.ivc) / c.stroke;
    ve =
      (retention * (0.96 + 0.42 * wave) * (0.78 + 0.0022 * c.scavenging)) /
      sqrt(1 + (portVelocity / (0.61 * acoustic)) ** 2);
  } else if (c.strokes === 2) {
    float /= 0.42 ** 2;
    portVelocity /= 0.42;
    const retained = clamp(travelAt(c, g.ivc) / c.stroke, 0.1, 1);
    ve =
      (retained *
        (0.96 + wave * 0.42) *
        (0.78 + 0.22 * c.scavenging * 0.01) *
        (1 - step((float - 1) / 0.8) * 0.88)) /
      sqrt(1 + (velocity / (0.42 * acoustic * 0.61)) ** 2);
  }
  const flow = ((g.litres * 0.001 * rpm) / (g.period / 6)) * ve;
  const portMach = (portVelocity * ve) / acoustic;
  const throttleRatio = flow / (area(c.throttle) * 0.8e-6 * acoustic * 0.59);
  return { ve, flow, portMach, float, throttleRatio, ducts };
}

// Air-path solver. Compressor flow is corrected to standard inlet conditions.
// Turbo work is taken from exhaust pressure. A belt drive uses brake power.
function airPath(c, g, rpm, load, target, breathing, fuel, delivery, maxPR = Infinity) {
  const { ve, flow, throttleRatio, ducts } = breathing;
  const { baro, ambientK, dryDensity } = g;
  const intakeTemp = inletTemperature(c);
  const feedK = intakeTemp + 273.15;
  const turbos = max(1, turboCount(c));
  const turbocharged = turbo(c);
  const turboMech = c.bearing === 'Ball' ? 0.966 : 0.925;
  const turbineEta = c.turbineEta * 0.01 * turboMech;
  const open = (c.fuel === 'Diesel' ? 1 : 0.18 + 0.82 * load) / sqrt(1 + throttleRatio ** 2);
  const baseFlow = (flow * open * dryDensity * ambientK) / feedK;
  const mapFlow = ((baseFlow / turbos) * sqrt(feedK / 288.15) * 1.01325) / baro;
  const capacity = 0.29 * (c.compressor / 49) ** 2;
  const centrifugalDrive = centrifugal(c);
  const driveRPM = belt(c) ? rpm * c.pulley * (centrifugalDrive ? c.stepUp : 1) : 0;
  const blowerLimit = (c.blower === 'Roots' ? 15500 : 19500) / sqrt(c.blowerSize / 1.35);
  const rotorVol = (c.blowerSize * 0.001 * driveRPM) / 60;
  const liftRatio = rotorVol / max(flow, 1e-9);
  const compressorLimit = (185000 * 49) / c.compressor;
  const speedLimit = turbocharged
    ? min(compressorLimit, (195000 * 46) / c.turbine)
    : centrifugalDrive
      ? compressorLimit
      : blowerLimit;
  // Estimate exhaust enthalpy with a conservative fuel-flow bound before
  // solving the full cycle. Low delivery reduces the available shaft work.
  const fuelCut = !load || rpm > c.redline || g.gap <= 0 || crownBreach(c);
  const enoughFuel = fuelCut ? 0 : clamp(((delivery / 3600) * fuel.afr) / max(0.00001, baseFlow));
  const exhaustK = ambientK + enoughFuel * load ** 0.4 * 810;
  const turbineFlow = 0.046 * (c.turbine / 46) ** 2 * (c.ar / 0.8) ** 0.74;
  const turbinePr = min(6, 1 + (mapFlow / turbineFlow) ** 2);
  const turbineWork = 1.11 * exhaustK * (1 - turbinePr ** -0.248) * turbineEta * enoughFuel;
  let pr = 1,
    surge = false,
    choke = false,
    efficiency = 0,
    shaftRPM = 0,
    shaftLimit = false;
  let airFlow = baseFlow,
    manifold = baro * open,
    chargeK = feedK,
    compressorK = feedK;
  const desired = min(maxPR, 1 + (target.boost / baro) * load ** 1.6);
  const portFuel = c.injection === 'Port';
  const capRatio = mapFlow / capacity;
  if (boosted(c)) {
    const maxMapPR = 1 + (c.compressor / 49) ** 0.15 * 2.5 * (speedLimit / compressorLimit) ** 2;
    const mapLimit = min(maxMapPR, 1 + (capRatio / 0.188) ** 2, 1 / max(0.01, capRatio));
    const volumetric = (c.blower === 'Roots' ? 0.85 : 0.92) * (1 - 0.22 * exp(-driveRPM / 2600));
    // Iterate the efficiency island with corrected flow and pressure.
    for (let i = 0; i < 5; i++) {
      const island = clamp(1 - 0.39 * ((capRatio * pr - 0.52) / 0.6) ** 2 - 0.035 * (pr - 2) ** 2, 0.58, 1);
      efficiency = c.compEta * 0.01 * (positive(c) ? (c.blower === 'Roots' ? 0.8 : 0.97) : island);
      let available;
      if (turbocharged) available = (1 + (turbineWork * efficiency) / (1.005 * feedK)) ** 3.5;
      else if (centrifugalDrive) available = 1 + (driveRPM / speedLimit) ** 2 * (maxMapPR - 1);
      else available = 1 + max(0, volumetric * liftRatio - 1) * load;
      const requested = min(desired, available);
      surge = turbocharged && requested > 1.1 && requested > 1 + (capRatio / 0.188) ** 2;
      choke = !positive(c) && requested * capRatio > 1;
      shaftLimit = positive(c) ? driveRPM > blowerLimit : requested > maxMapPR || driveRPM > speedLimit;
      pr = max(1, positive(c) ? requested : min(requested, mapLimit));
    }
    shaftRPM = belt(c) ? driveRPM : speedLimit * sqrt((pr - 1) / (maxMapPR - 1));
    compressorK = feedK * (1 + (pr ** (2 / 7) - 1) / efficiency);
    chargeK = ambientK + (compressorK - ambientK) * (1 - c.intercooler * 0.01);
    const restriction = positive(c) ? 1 : min(1, 1 / max(1, capRatio));
    const pressureLoss = c.drop * 0.01 * clamp((flow * pr) / (0.175 * turbos), 0, 1.5) ** 2;
    manifold *= pr * (1 - pressureLoss) * restriction;
  }
  const { retention, inletDrop } = feedDrop(c, g, ducts, flow, manifold);
  manifold *= retention;
  if (g.control) chargeK += g.control.chargeDelta;
  // Injectors cool their charge through evaporation. Port injection cools the
  // entering stream but displaces part of its air with vapor.
  const vaporDrop =
    (fuel.vapor / (target.lambda * fuel.afr)) * enoughFuel * (c.fuel === 'Diesel' ? load : step(load / 0.12));
  const inletK = max(215, chargeK - (portFuel ? 0.42 * vaporDrop : 0));
  airFlow = ((((flow * dryDensity * manifold) / baro) * ambientK) / inletK) * (portFuel ? 0.968 : 1);
  let trappedK = max(225, inletK + 20 - (portFuel ? 0.05 : 0.58) * vaporDrop);
  let scavengerPower = 0,
    purgePower = 0;
  const scavenged = !rotary(c) && c.strokes === 2;
  if (scavenged) {
    // The upstream throttle meters the trapped mass. A bypass supplies the
    // purge stream at ambient pressure on light load. The external pump
    // still has to work on the full delivery, including short-circuited air.
    const supply = max(baro, manifold);
    const ratio = 1 + c.scavengePressure / supply;
    const rise = (inletK * (ratio ** (2 / 7) - 1)) / 0.68;
    airFlow *= (ratio * inletK) / (inletK + rise);
    manifold = supply + c.scavengePressure;
    scavengerPower = (airFlow * 1.005 * rise) / (0.01 * c.scavenging);
    trappedK += rise;
    chargeK += rise;
  } else if (!rotary(c) && c.strokes === 6) {
    purgePower = (airFlow * 0.01 * c.purge * 0.12 * 100) / g.density;
    trappedK -= c.purge * 0.14;
  }
  const demand = scavenged ? airFlow / (0.01 * c.scavenging) : airFlow;
  const fuelDemand = fuelCut ? 0 : ((c.fuel === 'Diesel' ? load : 1) * airFlow) / (fuel.afr * target.lambda);
  const exhaustFlow = (demand * g.density) / g.dryDensity + min(delivery / 3600, fuelDemand);
  const outlet = outletDrop(c, g, ducts, exhaustFlow, exhaustK);
  const deliveredAir = demand * outlet.flowRetention;
  airFlow *= outlet.flowRetention;
  scavengerPower *= outlet.flowRetention;
  purgePower *= outlet.flowRetention;
  const compPower = 1.005 * (compressorK - feedK) * deliveredAir;
  const blowerPower = belt(c)
    ? compPower / (c.beltEta * 0.01) + driveRPM * (positive(c) ? 0.00021 : 0.000012)
    : 0;
  let backpressure = baro + outlet.exhaustDrop - outlet.primaryDrop;
  if (turbocharged) {
    const share = (1.005 * (compressorK - feedK)) / (1.11 * exhaustK * turbineEta);
    const requiredPR = (1 - clamp(share, 0, 0.46)) ** (-1 / 0.248);
    const bypass = 0.092 * (c.gate / 32) ** 2;
    const restriction = 0.06 * (deliveredAir / (turbos * (turbineFlow + bypass))) ** 2;
    backpressure *= max(requiredPR, 1 + min(5, restriction));
  }
  backpressure += outlet.primaryDrop;
  return {
    ve: ve * outlet.flowRetention,
    intakeTemp,
    inletDrop,
    ...outlet,
    airFlow,
    turbineWork,
    scavengerPower,
    purgePower,
    blocked: scavenged && backpressure >= manifold,
    boost: manifold - baro,
    manifold,
    charge: chargeK - 273.15,
    trappedK,
    backpressure,
    pr,
    shaftRPM,
    speedLimit,
    surge,
    choke,
    shaftLimit,
    compPower,
    blowerPower,
    compressorK,
    compressorEta: efficiency,
  };
}

// One cycle in 2° steps. A sweep reuses the exact same crank geometry.
// Pressure is bar, volume cm³, so 1 bar·cm³ = 0.1 J.
const TRACE = Symbol('cylinder trace');
function kinematics(c, g) {
  const volume = new Float64Array(g.degrees / 2),
    acc = new Float64Array(g.degrees / 2);
  const r = c.stroke / 2;
  for (let i = 0; i < g.degrees / 2; i++) {
    const a = 2 * i * radians;
    volume[i] = (travelAt(c, 2 * i) * (opposed(c) ? 2 : 1) + g.clearance) * g.areaMm * 0.001;
    const h = sqrt(c.rod ** 2 - (r * sin(a)) ** 2);
    acc[i] = 0.001 * (r * cos(a) + (r * r * cos(2 * a)) / h + (r * r * sin(a) * cos(a)) ** 2 / h ** 3);
  }
  return { volume, acc };
}
function combustion(c, g, rpm, load, t, air, fuel, delivery) {
  const diesel = c.fuel === 'Diesel';
  const needed = ((air.airFlow * 3600) / (t.lambda * fuel.afr)) * (diesel ? load : 1);
  const contact = g.gap <= 0 || crownBreach(c);
  const cut = !load || rpm > c.redline || contact || air.blocked;
  const injectedRate = cut ? 0 : min(delivery, needed);
  let fuelRate = injectedRate,
    filmNext = 0;
  if (g.control && c.injection === 'Port' && !cut) {
    const { dt, film, wetFraction, filmTau } = g.control;
    // First-order wall reservoir with exact integral at constant injection.
    const equilibrium = (injectedRate / 3600) * wetFraction * filmTau;
    filmNext = equilibrium + (film - equilibrium) * exp(-dt / filmTau);
    fuelRate = max(0, injectedRate + (3600 * (film - filmNext)) / dt);
  } else if (g.control) filmNext = g.control.film;
  const lambda = fuelRate ? (air.airFlow * 3600) / (fuelRate * fuel.afr) : 0;
  const fuelPower = (fuelRate * fuel.lhv) / 3.6;
  const knockCompression = opposed(c)
    ? g.effectiveCompression
    : variableClosing(c)
      ? max(
          1,
          c.compression +
            (g.effectiveCompression - effectiveCompression(c, g.ivc - (intakeDuration(c) - c.duration))),
        )
      : c.compression;
  const octaneDemand =
    88 +
    2.55 * (knockCompression - 10) +
    10 * (air.manifold - 1) +
    0.102 * (air.trappedK - 300) +
    (!opposed(c) && c.head === 'Iron' ? 3 : 0) +
    (c.thermostat - 88) * 0.08 +
    (g.control?.knockHeat || 0) +
    0.36 * (t.spark - 18) +
    9 * (clamp(lambda, 0.75, 1.1) - 0.9) -
    2.5 * clamp((rpm - 3000) / 4500);
  const knockMargin = diesel ? 0 : fuel.ron - octaneDemand;
  const retard = min(c.retard, t.spark, max(0, -knockMargin / 0.65, g.control?.retard || 0));
  const knock = cut ? 0 : max(0, -knockMargin - 0.65 * retard - 1e-9);
  const spark = t.spark - retard;
  // Late intake closing reduces the trapped compression ratio. A diesel
  // with smaller trapped volume may reach ignition later, or never ignite.
  const compressedK = air.trappedK * g.effectiveCompression ** 0.314;
  const delay = diesel
    ? clamp((0.006 * rpm * (0.39 + 1.25 * exp((735 - compressedK) / 115)) * 51) / c.cetane, 2, 60)
    : 5.5 + rpm * 0.00085 + (1 - load) * 4;
  const burnStart = delay - spark;
  const flameLength = rotary(c) ? c.rotorRadius * 0.82 : c.bore;
  const duration = diesel
    ? c.dieselDuration + 10 + rpm * 0.0018
    : (rotary(c) ? 1.52 : 1) *
      clamp((34 + rpm * 0.0025) * sqrt(flameLength / 86) * (1 + 0.85 * abs(lambda - 0.93)), 26, 90);
  const stability = diesel
    ? step((compressedK - 515) / 178) * (0.72 + 0.28 * step(lambda))
    : (1 - step((lambda - 1.18) / 0.37)) * (1 - step((knock - 6) / 14));
  const released = diesel
    ? stability * min(1, lambda) * 0.956
    : stability * min(1, lambda) * max(0, 0.984 - 0.25 * (lambda - 0.97) ** 2);
  const heatShare = clamp(
    0.18 + 0.105 * exp(-rpm / 2500) + 0.04 * (86 / flameLength - 1) + 0.11 * (1 - load) ** 2,
    0.16,
    0.43,
  );
  const heat =
    ((fuelPower * (g.period / 6) * 1000) / (rpm * c.cylinders)) *
    max(0, released) *
    (1 - heatShare) *
    (rotary(c) ? 0.86 : 1);
  const strength = min(1, lambda) * stability * load ** 0.5;
  return {
    contact,
    cut,
    needed,
    injectedRate,
    filmNext,
    fuelRate,
    lambda,
    fuelPower,
    released,
    stability,
    knockMargin,
    knock,
    retard,
    spark,
    burnStart,
    duration,
    heat,
    strength,
  };
}

function induction(c, g, rpm, load, t, path, fuel, delivery) {
  const evaluate = (limit) => {
    const air = airPath(c, g, rpm, load, t, path, fuel, delivery, limit);
    const burn = combustion(c, g, rpm, load, t, air, fuel, delivery);
    // A very lean or knocking cylinder may no longer supply enough exhaust
    // work for the pressure achieved on the first pass. Find a self-consistent
    // operating point instead of granting full boost after a total misfire.
    const support = burn.cut ? 0 : burn.stability / max(1, burn.lambda);
    const deficit = air.compPower - air.airFlow * air.turbineWork * support;
    return { air, burn, deficit };
  };
  const nominal = evaluate(Infinity);
  if (!turbo(c) || nominal.deficit <= 1e-7) return nominal;
  let lower = 1,
    upper = nominal.air.pr;
  let stable = evaluate(lower);
  for (let i = 0; i < 12; i++) {
    const middle = 0.5 * (lower + upper);
    const trial = evaluate(middle);
    if (trial.deficit > 1e-7) upper = middle;
    else {
      lower = middle;
      stable = trial;
    }
  }
  return stable;
}

const wiebe = (x) => -Math.expm1(-Math.log(1000) * x * x * x) / 0.999;

function cylinder(c, g, rpm, air, burn, motion) {
  const { volume, acc } = motion;
  const short = !rotary(c) && c.strokes === 2;
  const n = g.degrees / 2,
    per = g.period / 6,
    stroke = n / (rotary(c) ? 4 : c.strokes);
  const p = new Float64Array(g.degrees / 2),
    temp = new Float64Array(g.degrees / 2);
  const exchange = short ? new Float64Array(n) : null;
  const ivc = Math.round(g.ivc / 2);
  const evo = Math.round(g.evo / 2);
  const gas = 287.05; // J/(kg K)
  const gm1 = 0.326;
  const fresh = (((air.airFlow * per) / (rpm * c.cylinders)) * g.density) / g.dryDensity;
  const residualPressure = short ? min(air.manifold, air.backpressure) : air.backpressure;
  const residual = (residualPressure * 0.1 * volume[0]) / (gas * 990);
  const gasMass = fresh + residual + ((burn.fuelRate / 3600) * per) / (rpm * c.cylinders);
  const pvFactor = 10 * gasMass * gas;
  const startT = air.trappedK;
  const startP = (pvFactor * startT) / volume[ivc];
  p[ivc] = startP;
  temp[ivc] = startT - 273.15;
  const exhaustP = air.backpressure;
  let lastBurn = 0;
  for (let j = ivc + 1; j <= n + evo; j++) {
    const i = j % n,
      prev = (j - 1) % n;
    const x = clamp((2 * j - g.degrees - burn.burnStart) / burn.duration);
    const burned = wiebe(x);
    const heat = burn.heat * (burned - lastBurn);
    lastBurn = burned;
    const dv = volume[i] - volume[prev];
    // ΔU = ΔQ − p_avg ΔV, U = pV/(γ−1), solved directly for next pressure.
    p[i] = (p[prev] * (volume[prev] - 0.5 * gm1 * dv) + 10 * gm1 * heat) / (volume[i] + 0.5 * gm1 * dv);
    temp[i] = (p[i] * volume[i]) / pvFactor - 273.15;
  }
  const cycles = (rpm * c.cylinders) / (per * 1000);
  // Estimate exhaust enthalpy after gas expansion and wall heat transfer.
  // The blowdown ramp in the pressure trace is independent of this temperature.
  let closedJ = 0;
  for (let j = ivc; j < n + evo; j++) {
    const i = j % n,
      k = (j + 1) % n;
    closedJ += 0.05 * (p[i] + p[k]) * (volume[k] - volume[i]);
  }
  const retention = 0.88 - 0.25 * exp(-rpm / 2200) - 0.19 * (1 - clamp(air.manifold / g.baro)) ** 2;
  const exhaustPower = max(0, burn.heat * lastBurn - closedJ) * cycles * retention;
  const flow = (air.airFlow * g.density) / g.dryDensity + burn.fuelRate / 3600;
  const egt = min(max(c.ambient, temp[evo]), c.ambient + exhaustPower / (1.15 * flow));
  // Gas exchange uses a smooth blowdown, intake pressure depression and
  // returning runner pulse, closed at the mass-derived IVC pressure.
  for (let i = evo + 1; i < ivc; i++) {
    const a = i * 2;
    const blow = step(((i - evo) * 2) / 40);
    const second = !rotary(c) && c.strokes === 6;
    const crossover = 0.5 * (g.intakePeak + g.exhaustPeak) + (second ? 360 : 0);
    const overlap = step(0.5 + (a - crossover) / (g.period === 360 && !rotary(c) ? 30 : 48));
    const startRam = rotary(c) ? 705 : c.strokes === 2 ? 195 : second ? 830 : min(470, ivc * 2 - 40);
    const ram = step((a - startRam) / max(1, ivc * 2 - startRam));
    // A severely restricted cylinder cannot see the full upstream manifold
    // pressure over its whole intake stroke. Otherwise the pump loop could
    // create spurious work with a high blower ratio and nearly shut valves.
    const throatP = min(air.manifold, 1.08 * startP) * (1 - 0.12 * sin(a * radians) ** 2);
    const inletP = mix(throatP, startP, ram);
    p[i] = mix(p[evo] * (volume[evo] / volume[i]) ** 1.326, mix(exhaustP, inletP, overlap), blow);
    temp[i] = mix(temp[evo], mix(egt, startT - 273.15, overlap), blow);
    if (short) {
      // Scavenging straddles BDC. Backpressure is a flow resistance, not
      // an independent source of expansion work. Begin with the adiabatic
      // motored pressure, release the hot-gas excess over blowdown, and
      // oppose motion on either side of BDC with a smooth exchange loss.
      const cold = startP * (volume[ivc] / volume[i]) ** 1.326;
      const residualHot = max(0, p[evo] * (volume[evo] / volume[i]) ** 1.326 - cold) * (1 - blow);
      const down = i < stroke;
      const u = down ? (i - evo) / (stroke - evo) : (i - stroke) / (ivc - stroke);
      const resistance = down ? -max(0, cold - exhaustP) : max(0, mix(exhaustP, inletP, overlap) - cold);
      exchange[i] = resistance * sin(PI * u) ** 2;
      p[i] = cold + residualHot + exchange[i];
    }
    if (second && a >= 360 && a <= 720) {
      const filling = step((a - 360) / 30) * step((720 - a) / 30);
      const purge = c.purge / 100;
      const trapped = volume[0] / volume[i];
      // Closing both purge valves leaves a gas spring. At full lift the
      // fresh charge is drawn through the intake and expelled unburned.
      const purgePressure = mix(
        exhaustP * trapped ** 1.326,
        g.baro * (1 - 0.08 * sin((a - 360) * radians)),
        purge,
      );
      const purgeTemperature = mix((egt + 273.15) * trapped ** 0.326 - 273.15, c.ambient + 30, purge);
      p[i] = mix(p[i], purgePressure, filling);
      temp[i] = mix(temp[i], purgeTemperature, filling);
    }
  }
  let grossJ = 0,
    pumpJ = 0,
    pressure = 0,
    peakAngle = 0,
    tensile = 0,
    compressive = 0;
  const inertia = g.reciprocating * ((rpm * PI) / 30) ** 2;
  for (let i = 0; i < g.degrees / 2; i++) {
    const j = (i + 1) % n;
    const work = 0.05 * (p[j] + p[i]) * (volume[j] - volume[i]);
    // Two-stroke blowdown still extracts expansion work around BDC.
    // Attribute only the resistive exchange term to pumping, keeping
    // gross work minus pumping exactly equal to the complete p-V integral.
    if (short) {
      const exchangeWork = 0.05 * (exchange[i] + exchange[j]) * (volume[j] - volume[i]);
      grossJ += work - exchangeWork;
      pumpJ -= exchangeWork;
    } else if (i >= stroke && i < n - stroke) pumpJ -= work;
    else grossJ += work;
    if (p[i] > pressure) {
      pressure = p[i];
      peakAngle = i > n - stroke ? 2 * i - g.degrees : 2 * i;
    }
    const force =
      ((p[i] - g.baro) * 0.1 * g.areaMm - acc[i] * inertia) /
      sqrt(1 - (((c.stroke * 0.5) / c.rod) * sin(2 * i * radians)) ** 2);
    if (rotary(c)) continue;
    tensile = max(tensile, -force);
    compressive = max(compressive, force);
  }
  const trace = {
    p,
    temp,
    burnStart: burn.burnStart,
    duration: burn.duration,
    strength: burn.strength,
    evo: 2 * evo,
    reciprocating: g.reciprocating,
    baro: g.baro,
    omega: (rpm * PI) / 30,
    intakePeak: g.intakePeak,
    exhaustPeak: g.exhaustPeak,
  };
  return {
    indicated: grossJ * cycles,
    pumping: pumpJ * cycles,
    closedKW: closedJ * cycles,
    gasHeatKW: burn.heat * lastBurn * cycles,
    burnedFraction: lastBurn,
    expansionKW: (0.1 * (p[evo] * volume[evo] - p[ivc] * volume[ivc]) * cycles) / gm1,
    exhaustFlow: flow,
    retention,
    egt,
    pressure,
    peakAngle,
    tensile,
    compressive,
    trace,
  };
}

// The renderer may ask for any real angle, including a negative bank phase.
// Keep the pressure and work projections on a single, shared history.
export function cycle(c, operatingPoint, deg) {
  const degrees = cycleDegrees(c),
    d = ((deg % degrees) + degrees) % degrees;
  const n = degrees / 2;
  const trace = operatingPoint[TRACE] ?? point(c, operatingPoint.rpm, operatingPoint.throttle)[TRACE];
  const i = Math.floor(d / 2),
    j = (i + 1) % n;
  const travel = travelAt(c, d);
  const pressure = mix(trace.p[i], trace.p[j], d / 2 - i);
  // Exact first and second derivatives of travel versus crank angle in radians.
  const a = d * radians,
    r = c.stroke / 2;
  const h = sqrt(c.rod ** 2 - (r * sin(a)) ** 2);
  const arm = rotary(c)
    ? c.eccentricity * 0.001 * sin((a * 2) / 3)
    : 0.001 * (r * sin(a) + (r * r * sin(a) * cos(a)) / h);
  const acceleration = rotary(c)
    ? c.eccentricity * 0.001 * (2 / 3) * cos((a * 2) / 3) * trace.omega ** 2
    : 0.001 *
      (r * cos(a) + (r * r * cos(2 * a)) / h + (r * r * sin(a) * cos(a)) ** 2 / h ** 3) *
      trace.omega ** 2;
  const surface = rotary(c) ? sqrt(3) * c.rotorRadius * c.rotorWidth : area(c.bore);
  const axial = (pressure - trace.baro) * 0.1 * surface - trace.reciprocating * acceleration;
  const local = d >= degrees * 0.5 ? d - degrees : d;
  const progress = clamp((min(local, trace.evo) - trace.burnStart) / trace.duration);
  const burned = trace.strength > 0 ? wiebe(progress) : 0;
  const flame = local >= trace.evo ? 0 : trace.strength * (1 - burned) * progress ** 2 * 26;
  return {
    travel,
    intake: opposed(c)
      ? clamp(1 - (c.stroke - travel) / (c.stroke * c.intakeWindow * 0.01))
      : c.strokes === 6 && !rotary(c)
        ? max(liftAt(c, d, trace.intakePeak) * c.purge * 0.01, liftAt(c, d, trace.intakePeak + 360))
        : liftAt(c, d, trace.intakePeak, true),
    exhaust: opposed(c)
      ? clamp(1 - (c.stroke - travel) / (c.stroke * c.exhaustWindow * 0.01))
      : max(
          liftAt(c, d, trace.exhaustPeak),
          c.strokes === 6 && !rotary(c) ? liftAt(c, d, trace.exhaustPeak + 360) * c.purge * 0.01 : 0,
        ),
    extraExhaust: c.strokes === 6 && !rotary(c) && d >= 450,
    intakePeak: trace.intakePeak,
    exhaustPeak: trace.exhaustPeak,
    pressure,
    rodForce: rotary(c) ? 0 : (axial * c.rod) / h,
    torque: axial * arm * (opposed(c) ? 2 : 1),
    acceleration,
    velocity: arm * trace.omega,
    temp: mix(trace.temp[i], trace.temp[j], d / 2 - i),
    volume:
      (travel + (rotary(c) ? 3 * c.eccentricity : c.stroke) / (c.compression - 1)) *
      surface *
      0.001 *
      (opposed(c) ? 2 : 1),
    burned,
    flame: clamp(flame),
  };
}

// Heat rejection with a thermostat ramping from shut to open over a
// finite band. Solve Q = conductance × (T − ambient) × opening(T).
function regulated(ambient, start, band, conductance, power) {
  const rise = power / conductance;
  if (ambient + rise >= start + band) return ambient + rise;
  const d = start - ambient;
  return start + (sqrt(d * d + 4 * band * rise) - d) / 2;
}
function loads(c, g, rpm, speed, air, burn, gas, path, friction, kw, aux) {
  const piston = pistons[c.piston],
    rod = rods[c.rods],
    block = blocks[c.block];
  // Mechanical work sent to accessories leaves the engine. Preserve the
  // original cooling calibration at the stock accessory load.
  const heat = max(0, burn.fuelPower * burn.released - aux.referenceKW);
  const jets = c.jets === 'On';
  const toWater = 0.285 * heat + friction * 0.18;
  const toOil = heat * (jets ? 0.048 : 0.03) + friction * 0.57;
  const fanGain = 1 + min(0.45, 0.16 * Math.cbrt(aux.fanPower / 0.5));
  const coolant = regulated(c.ambient, c.thermostat, 12, c.radiator * fanGain, toWater);
  const oil = regulated(c.ambient, coolant + 3, 18, c.oilCooler, toOil);
  const heatFlux = heat / max(0.1, g.litres);
  const headT = coolant + heatFlux * (c.head === 'Iron' ? 0.49 : 0.36);
  const blockT = coolant + (heatFlux * 0.083) / block.cooling;
  const pistonT = (jets ? oil : coolant) + heatFlux * (jets ? 0.59 : 0.82) + burn.knock * 4;
  const crankT = oil + speed * 0.53;
  const exhaustT = 0.8 * gas.egt + 0.2 * c.ambient;
  const valveT = 0.72 * gas.egt + 0.28 * headT;
  const intakeT = air.compressorK - 273.15;
  const rodsT = oil + 0.14 * (pistonT - oil);
  const derate = (t, base) => clamp(1 - (t - base) * 0.0018, 0.4, 1);
  const pressure = max(0, gas.pressure - g.baro) * 0.1; // MPa
  const rodStress =
    max(gas.tensile / rod.tension, gas.compressive / rod.compression) / c.rodArea / derate(rodsT, 140);
  const buckling = (PI ** 2 * rod.modulus * (0.105 * c.rodArea ** 2)) / c.rod ** 2;
  const bend = (32 * max(gas.tensile, gas.compressive) * g.pitch) / 4 / (PI * c.journal ** 3);
  const shear = (16 * kw * 1e6) / ((PI * c.journal ** 3 * rpm * PI) / 30);
  const oilFilm = max(0.05, (c.viscosity / 10) * exp(-0.018 * (oil - 100)));
  // A side-plate supported rotary housing is not a free cylindrical liner.
  // Use an equivalent loaded radius calibrated to 24 MPa at a 105 mm rotor
  // radius, 5 mm aluminium wall and reference temperature.
  const radius = rotary(c) ? (c.rotorRadius / 105) * ((155 * 5) / 24) : c.bore / 2;
  const hoop = (pressure * radius) / c.wall;
  const wallLoad = hoop / block.hoop / derate(blockT, 125);
  const crown =
    0.35 * pressure * ((0.5 * c.bore) / max(1, c.crown - (opposed(c) ? 0 : 0.22 * c.pocket))) ** 2;
  const headLimit = c.head === 'Iron' ? 23 : 18;
  const valveLimit = { Steel: 790, Inconel: 935, Titanium: 665 }[c.valveMaterial];
  const rodLoad = max(rodStress, gas.compressive / buckling);
  const crankLoad = sqrt(bend ** 2 + 3 * shear ** 2) / cranks[c.crank].stress / derate(crankT, 155);
  const thermal = (value, limit) => max(0, (value - c.ambient) / (limit - c.ambient));
  const parts = {
    piston: {
      temp: pistonT,
      stress: max(
        thermal(pistonT, piston.temp),
        crown / piston.stress / derate(pistonT, 245),
        burn.knock > 0 ? 1 + burn.knock / 10 : 0,
        speed / (c.piston === 'Forged' ? 27 : 22),
        burn.contact ? 2 : 0,
      ),
    },
    rods: { temp: rodsT, stress: rodLoad },
    crank: { temp: crankT, stress: max(crankLoad, thermal(oil, 155), (0.12 + speed * 0.007) / oilFilm) },
    block: { temp: blockT, stress: max(wallLoad, thermal(coolant, 123)) },
    head: { temp: headT, stress: max(pressure / headLimit, thermal(headT, c.head === 'Iron' ? 265 : 235)) },
    valves: { temp: valveT, stress: max(path.float, thermal(valveT, valveLimit), g.gap <= 0 ? 2 : 0) },
    exhaust: { temp: exhaustT, stress: thermal(gas.egt, turbo(c) ? 1000 : 1060) },
    induction: {
      temp: intakeT,
      stress: boosted(c) ? max(air.shaftRPM / air.speedLimit, thermal(intakeT, 225)) : 0,
    },
  };
  if (rotary(c)) {
    parts.rods = { temp: oil, stress: 0 };
    parts.valves = { temp: headT, stress: 0 };
    parts.piston.stress = max(speed / 45, thermal(pistonT, 380), pressure / 18, c.sealLoss / 45);
  }
  if (opposed(c)) {
    const bridgeT = blockT + max(0, gas.egt - blockT) * 0.21;
    parts.valves = {
      temp: bridgeT,
      stress: max(thermal(bridgeT, 335), (1.18 * hoop) / block.hoop / derate(bridgeT, 125)),
    };
    parts.head = { temp: blockT, stress: 0 };
  }
  const stress = max(...Object.values(parts).map((p) => p.stress));
  // Dimensionless endurance reserve. Avoid invented hours or mileage.
  const life = 100 * clamp(1 - stress ** 8) * exp(-max(0, oil - 125) * 0.026);
  return { coolant, oil, parts, stress, life, oilFilm, toOil, toWater, wallLoad };
}

function diagnose(c, g, rpm, path, air, burn, spool, s, kw, duty, pumpLimit, injectorLimit, aux) {
  const warnings = [];
  const warn = (danger, title, detail) => warnings.push({ level: danger ? 'danger' : 'warn', title, detail });
  if (aux.electricalDeficit > 1e-6)
    warn(
      false,
      'Charging deficit',
      'Electrical demand exceeds alternator output at this speed. The prediction assumes temporary battery support.',
    );
  if (air.blocked)
    warn(
      true,
      'Scavenge pressure deficit',
      'Backpressure meets or exceeds delivery pressure. The two-stroke model cannot sustain forward scavenging and cuts fuel.',
    );
  if (!burn.cut && burn.strength > 0 && wiebe(clamp((g.evo - burn.burnStart) / burn.duration)) < 0.85)
    warn(
      true,
      'Late heat release',
      'Exhaust opening interrupts combustion. Heat released after blowdown is excluded from cylinder work.',
    );
  if (c.fuel === 'Diesel' && !burn.cut && burn.stability < 0.6)
    warn(
      true,
      'Compression ignition',
      'The compressed charge is too cold for reliable ignition at this compression ratio.',
    );
  if (c.fuel === 'Diesel' && burn.lambda > 0 && burn.lambda < 1.08)
    warn(
      false,
      'Smoke limit',
      'Insufficient excess air for complete diesel combustion. Increase lambda or charge density.',
    );
  if (g.gap <= 0)
    warn(true, 'Valve contact', 'Simulated interference cuts fuel. Check overlap, relief depth and lift.');
  else if (opposed(c) && g.gap < 1)
    warn(
      true,
      'Crown clearance',
      'Opposing piston crowns approach within 1 mm at top dead center, before thermal growth or bearing clearance.',
    );
  else if (g.gap < 0.8)
    warn(
      false,
      'Low valve clearance',
      'Nominal overlap clearance is under 0.8 mm. There is little room for thermal expansion.',
    );
  if (crownBreach(c))
    warn(true, 'Crown breach', 'The relief reaches the underside of the piston. Fuel is cut.');
  if (rpm > c.redline) warn(true, 'Rev limiter', 'The commanded speed exceeds redline. Fuel is cut.');
  if (burn.knock > 0)
    warn(
      true,
      'Knock risk',
      'Ignition correction ran out. Excess charge pressure, heat or compression can trigger autoignition.',
    );
  else if (burn.retard > 0)
    warn(
      false,
      'Ignition correction',
      'The knock model has retarded spark. Compare charge temperature, boost, fuel and compression.',
    );
  if (!burn.cut && burn.needed > burn.fuelRate + 1e-7) {
    const limit = min(pumpLimit, c.fuelLimit, injectorLimit);
    const title =
      limit === c.fuelLimit
        ? 'Fuel flow cap'
        : limit === injectorLimit
          ? 'Injector saturation'
          : 'Pump saturation';
    warn(
      true,
      title,
      c.fuel === 'Diesel'
        ? 'Fuel delivery cannot meet the requested load. Injected mass and torque fall.'
        : 'Fuel delivery cannot meet the requested mixture. Lambda rises and the engine may misfire.',
    );
  } else if (duty > 0.9)
    warn(false, 'Injector headroom', 'The injector is open for more than 90% of the available cycle.');
  if (burn.lambda > 1.18 && c.fuel !== 'Diesel')
    warn(
      burn.lambda >= 1.4,
      'Lean instability',
      'The charge burns more slowly. The model suppresses heat release as the mixture approaches misfire.',
    );
  if (burn.lambda > 0 && burn.lambda < 0.75)
    warn(
      false,
      'Excess fuel',
      'Oxygen limits the heat release. More fuel mainly adds consumption and cooling.',
    );
  if (air.surge)
    warn(
      false,
      'Compressor surge margin',
      'Boost is capped at the modeled low-flow boundary. A smaller wheel moves this boundary down.',
    );
  if (air.choke)
    warn(
      false,
      'Compressor choke',
      'Corrected airflow reaches the map edge. The compressor cannot maintain target pressure.',
    );
  if (spool > 4)
    warn(
      false,
      'Slow boost response',
      'Available turbine work is very small for this wheel inertia. Check the actual pressure rise before comparing spool times.',
    );
  if (air.shaftLimit)
    warn(
      air.shaftRPM > air.speedLimit,
      'Shaft speed limit',
      'The drive or requested pressure exceeds the estimated rotor speed envelope.',
    );
  if (path.portMach > 0.49 || path.throttleRatio > 0.85 || air.inletDrop > g.baro * 0.065)
    warn(
      false,
      'Intake restriction',
      air.inletDrop > g.baro * 0.065
        ? 'Feed and runner losses consume more than 6.5% of ambient pressure. Check the air cleaner and inlet bores.'
        : 'The port, throttle or valve curtain is restricting high-speed filling.',
    );
  if (air.catDrop > 0.14)
    warn(
      false,
      'Catalyst restriction',
      'Exhaust flow through the converter consumes more than 0.14 bar. Compare a larger core or parallel branches.',
    );
  if (air.catLimit && air.catTemp >= air.catLimit)
    warn(
      air.catTemp > air.catLimit + 70,
      'Catalyst temperature',
      'Estimated converter inlet temperature exceeds the substrate limit. Sustained high temperature can damage the core.',
    );
  if ((air.backpressure > 2.5 * air.manifold && air.manifold > 0.8) || air.exhaustDrop > 0.36)
    warn(
      air.flowRetention < 1,
      'Exhaust restriction',
      air.flowRetention < 1
        ? 'Requested flow exceeds the exhaust pressure model. Predicted air and fuel flow have been limited. Enlarge the restrictive passages.'
        : 'High exhaust pressure resists gas exchange. Compare the pipe layout, exit diameter and turbine housing size.',
    );
  if (path.float >= 0.92)
    warn(
      path.float >= 1,
      'Valve float',
      'The spring is near or beyond the force needed to follow the lobe. Lift, speed and valve mass drive the demand.',
    );
  if (s.coolant > 110)
    warn(
      s.coolant > 123,
      'Coolant heat load',
      'The radiator cannot reject this sustained heat at the thermostat setting.',
    );
  if (s.coolant > 135 || s.oil > 185)
    warn(
      true,
      'Thermal runaway',
      'Projected equilibrium exceeds the fluid model. The temperatures show a cooling shortfall beyond the modeled failure point.',
    );
  if (s.oil > 135 || s.oilFilm < 0.25)
    warn(
      s.oil > 155 || s.oilFilm < 0.15,
      'Oil film risk',
      'High oil temperature or low viscosity threatens the bearing film. Inspect oil cooling and friction.',
    );
  for (const [part, title, detail] of [
    [
      'piston',
      'Piston limit',
      rotary(c)
        ? 'Inspect rotor tip speed, rotor temperature, chamber pressure and the assumed seal leakage.'
        : 'Inspect piston speed, crown temperature, crown thickness and cylinder pressure.',
    ],
    [
      'rods',
      'Rod load',
      'Pressure compresses the rod. Inertia pulls on it near exhaust TDC. Inspect stroke, rod section and reciprocating mass.',
    ],
    [
      'crank',
      'Crank load',
      rotary(c)
        ? 'Check eccentric shaft torque, journal diameter, shaft material and bearing oil temperature.'
        : 'Inspect journal diameter, crank material, shaft torque and bearing oil temperature.',
    ],
    [
      'block',
      'Block limit',
      rotary(c)
        ? 'Peak chamber pressure and high coolant temperature stress the trochoid housing.'
        : 'Cylinder hoop stress increases with pressure and bore and decreases with wall thickness. Check coolant temperature too.',
    ],
    [
      'head',
      'Head limit',
      rotary(c)
        ? 'Inspect peak chamber pressure and side plate temperature. Charge density drives both.'
        : 'Check peak pressure and sustained head temperature. Charge density drives both.',
    ],
    [
      'valves',
      opposed(c) ? 'Port bridge load' : 'Valve temperature',
      opposed(c)
        ? 'Inspect temperature and hoop stress around the exhaust windows.'
        : 'Exhaust heat approaches the valve material envelope. Inspect mixture, timing and valve alloy.',
    ],
    [
      'exhaust',
      'Exhaust heat',
      'Late combustion can leave more heat in the exhaust. Inspect fuel delivery and ignition timing.',
    ],
    [
      'induction',
      'Compressor load',
      'Rotor speed or discharge temperature approaches the component limit. Inspect drive ratio and pressure demand.',
    ],
  ]) {
    const ratio = s.parts[part].stress;
    if (ratio >= 0.94 && !(part === 'valves' && (path.float >= 0.92 || g.gap <= 0)))
      warn(ratio >= 1, title, detail);
  }
  if (!kw && !burn.cut)
    warn(
      true,
      'No net output',
      'Indicated power cannot overcome friction, pumping and accessory losses at this speed.',
    );
  return warnings;
}

function spoolTime(c, g, air, burn) {
  if (!turbo(c) || air.boost <= 0 || !burn.strength) return 0;
  // Similar rotors scale with diameter to the fifth power (mass × radius²).
  const count = max(1, turboCount(c));
  const inertia =
    c.rotor * 0.01 * count * (0.000014 * (c.compressor / 49) ** 5 + 0.000022 * (c.turbine / 46) ** 5);
  const energy = 0.5 * inertia * ((air.shaftRPM * PI) / 30) ** 2;
  const available = (air.airFlow * air.turbineWork * burn.stability) / max(1, burn.lambda);
  // Integrate dE/(P_turbine - P_compressor) from 10% speed to 90%
  // pressure rise. Approximate pressure rise as proportional to speed².
  let seconds = 0;
  for (let i = 0; i < 24; i++) {
    const f = 0.01 + (0.89 * (i + 0.5)) / 24;
    const flow = (1 + (air.pr - 1) * f) / air.pr;
    const surplus = flow * (available - air.compPower * f);
    seconds += ((0.89 / 24) * energy) / (1000 * max(0.001, surplus));
  }
  const fillMass = (0.9 * air.boost * 1e5 * c.plenum * 0.001) / (287.05 * g.ambientK);
  return seconds + fillMass / (air.airFlow * 0.35);
}

// Component powers are shaft kW. Only electric loads pass through the motor
// and alternator efficiencies. A battery can temporarily cover the deficit.
export function acShaftPower(c, rpm, throttle) {
  const cut =
    c.acType === 'Off' ||
    (c.acCutout === 'Full throttle' && throttle >= 0.9) ||
    (c.acCutout === 'High RPM' && rpm >= c.acRPM);
  return cut
    ? 0
    : c.acLoad * (c.acType === 'Electric' ? 1 : min(c.acType === 'Variable' ? 1 : 2.4, rpm / 2500));
}
function accessoryLoads(c, g, rpm, throttle, burn) {
  const electricAC = c.acType === 'Electric',
    electricPump = c.waterPump === 'Electric',
    electricFan = c.fanType === 'Electric';
  const acPower = acShaftPower(c, rpm, throttle);
  const fanRatio = electricFan ? 1 : c.fanType === 'Viscous' ? min(1, rpm / 3000) : rpm / 3000;
  const fanPower =
    c.fanType === 'Off' ? 0 : c.fanPower * 0.001 * fanRatio ** 3 * clamp(g.control?.fanDuty ?? 1);
  const oilPower = rpm * (0.00017 * (c.jets === 'On' ? 1 : 0.79) - 0.00006);
  const waterPower = electricPump
    ? 0.06 + 0.27 * clamp(burn.fuelPower / (200 * max(0.1, g.litres)))
    : 0.00006 * rpm;
  const pumpPower = oilPower + waterPower;
  const motorPower =
    (electricAC ? acPower : 0) + (electricPump ? waterPower : 0) + (electricFan ? fanPower : 0);
  const electricalDemand = (c.electrical + (g.control?.electricalStep || 0)) * 0.001 + motorPower / 0.9;
  const capacity = 0.014 * c.alternatorAmps * clamp(rpm / 1800);
  const batteryChargeKW = min(max(0, capacity - electricalDemand), g.control?.chargeRequest || 0);
  const generated = min(capacity, electricalDemand) + batteryChargeKW;
  const electricalDeficit = max(0, electricalDemand - generated);
  const alternatorPower = generated / (0.01 * c.alternatorEff);
  const accessoryPower = alternatorPower + acPower + fanPower + pumpPower - motorPower;
  return {
    accessoryPower,
    alternatorPower,
    electricalDemand,
    electricalDeficit,
    batteryChargeKW,
    oilPower,
    waterPower,
    acPower,
    fanPower,
    pumpPower,
  };
}

function solve(c, geometryAtRest, motion, rpm, throttle, control) {
  let g = variable(c) ? { ...geometryAtRest, ...camProfile(c, rpm) } : geometryAtRest;
  if (variable(c)) g.effectiveCompression = effectiveCompression(c, g.ivc);
  if (control) g = { ...g, control };
  const fuel = fuels[c.fuel];
  const t = targets(c, rpm);
  if (control) t.lambda = clamp(t.lambda / control.fuelTrim, 0.45, 3.5);
  const speed = rotary(c) ? (2 * PI * c.rotorRadius * 0.001 * rpm) / 180 : (c.stroke * rpm) / 30000;
  const pumpLimit = c.pump * fuel.density * (control?.pumpFactor ?? 1);
  const injectorLimit =
    c.injector * 0.06 * c.cylinders * sqrt(c.rail) * fuel.density * (control?.injectorFactor ?? 1);
  const delivery = min(pumpLimit, injectorLimit, c.fuelLimit);
  const path = breathe(c, g, rpm);
  const { air, burn } = induction(c, g, rpm, throttle, t, path, fuel, delivery);
  const gas = cylinder(c, g, rpm, air, burn, motion);
  const { indicated, pumping, pressure, peakAngle, egt, tensile, compressive, trace } = gas;
  air.catTemp = catalystTemperature(c, air, egt, turbo(c));
  const fmep =
    (0.28 + 0.004 * pressure + 0.024 * speed + 0.0021 * speed ** 2) *
      (c.viscosity / 11) ** 0.16 *
      (c.journal / 50) ** 0.16 +
    (opposed(c)
      ? 0
      : rotary(c)
        ? 0.095
        : 0.095 * (c.valves / 4) * (c.spring / 740) * (c.cam === 'SOHC' ? 1.1 : 1));
  const powerPerBar = (g.litres * rpm) / ((g.period / 6) * 10);
  const friction = fmep * powerPerBar * (rotary(c) ? 0.64 : g.period / 720) * (control?.dragFactor ?? 1);
  const couplingLoss = opposed(c) ? 0.025 * max(0, indicated - pumping) : 0;
  const aux = accessoryLoads(c, g, rpm, throttle, burn);
  const drives = couplingLoss + air.blowerPower + air.scavengerPower + air.purgePower;
  const parasitic = drives + aux.accessoryPower;
  const loss = friction + parasitic + pumping;
  const kw = burn.cut ? 0 : max(0, indicated - loss);
  const torque = (kw * 30000) / (PI * rpm);
  const hp = kw / 0.74569987158227;
  const duty = burn.injectedRate / injectorLimit;
  const referenceKW = burn.cut
    ? 0
    : max(0, indicated - friction - pumping - drives - 0.25 - 0.00017 * rpm * (c.jets === 'On' ? 1 : 0.79));
  const s = loads(c, g, rpm, speed, air, burn, gas, path, friction, kw, { ...aux, referenceKW });
  const spool = spoolTime(c, g, air, burn);
  const warnings = diagnose(c, g, rpm, path, air, burn, spool, s, kw, duty, pumpLimit, injectorLimit, aux);
  const ledger = powerLedger(c, g, rpm, gas, burn, air, aux, s, friction, couplingLoss, torque);
  const growth = hotClearance(
    c,
    g,
    tensile,
    rods[c.rods].modulus,
    control?.temp ?? {
      liner: s.parts.block.temp,
      head: s.parts.head.temp,
      piston: s.parts.piston.temp,
      oil: s.oil,
      valve: s.parts.valves.temp,
    },
    control?.tolerance,
  );
  return {
    rpm,
    throttle,
    hp,
    kw,
    ...ledger,
    ...growth,
    injectedRate: burn.injectedRate,
    filmNext: burn.filmNext,
    torque,
    pressure,
    peakAngle,
    egt,
    speed,
    indicated,
    pumping,
    friction,
    parasitic,
    ...aux,
    loss,
    duty,
    gap: g.gap,
    effectiveCompression: g.effectiveCompression,
    couplingLoss,
    compressionStart: g.ivc,
    exhaustOpen: g.evo,
    intakePeak: g.intakePeak,
    exhaustPeak: g.exhaustPeak,
    spool,
    bmep: kw / powerPerBar,
    imep: (indicated - pumping) / powerPerBar,
    fmep: friction / powerPerBar,
    exchangePower: air.scavengerPower + air.purgePower,
    tensile,
    compressive,
    airRate: air.airFlow * 3600,
    boost: air.boost,
    charge: air.charge,
    manifold: air.manifold,
    backpressure: air.backpressure,
    inletDrop: air.inletDrop,
    intakeTemp: air.intakeTemp,
    exhaustDrop: air.exhaustDrop,
    primaryDrop: air.primaryDrop,
    exhaustVelocity: air.exhaustVelocity,
    mufflerDrop: air.mufflerDrop,
    catDrop: air.catDrop,
    catTemp: air.catTemp,
    shaftRPM: air.shaftRPM,
    ve: air.ve,
    pr: air.pr,
    compressorEta: air.compressorEta,
    compressorPower: air.compPower,
    blowerPower: air.blowerPower,
    portMach: path.portMach,
    float: path.float,
    fuelRate: burn.fuelRate,
    fuelPower: burn.fuelPower,
    lambda: burn.lambda,
    afr: burn.lambda * fuel.afr,
    spark: burn.spark,
    knockMargin: burn.knockMargin,
    retard: burn.retard,
    efficiency: burn.fuelPower ? kw / burn.fuelPower : 0,
    bsfc: kw > 0 ? (burn.fuelRate * 1000) / kw : 0,
    ...s,
    warnings,
    [TRACE]: trace,
  };
}

// Build once per fixed hardware configuration. No history is retained in the
// solver closure: the thermal controller supplies it explicitly every step.
export function operatingModel(c) {
  const g = geometry(c),
    motion = kinematics(c, g);
  return (rpm, throttle, control) => solve(c, g, motion, clamp(rpm, 1, 30000), clamp(throttle), control);
}

export function point(c, rpm, throttle = 1) {
  const g = geometry(c);
  return solve(
    c,
    g,
    kinematics(c, g),
    clamp(Number.isFinite(rpm) ? rpm : 800, 1, 30000),
    clamp(Number.isFinite(throttle) ? throttle : 1),
  );
}
export function sweep(c, throttle = 1) {
  const g = geometry(c),
    motion = kinematics(c, g),
    points = [];
  const load = clamp(Number.isFinite(throttle) ? throttle : 1);
  for (let rpm = 800; rpm <= c.redline; rpm += 100) points.push(solve(c, g, motion, rpm, load));
  return points;
}

export const presets = [
  ['Street turbo', {}],
  [
    'Club four',
    {
      aspiration: 'Natural',
      bore: 87,
      stroke: 84,
      compression: 11.9,
      duration: 270,
      lift: 11.2,
      redline: 8500,
      runner: 280,
      header: 430,
      spark: 24,
      flywheel: 5,
      spring: 900,
      lambda: 0.93,
    },
  ],
  [
    'Flat six',
    {
      layout: 'Boxer',
      cylinders: 6,
      aspiration: 'Natural',
      bore: 102,
      stroke: 81.5,
      rod: 145,
      compression: 12.5,
      redline: 9000,
      duration: 282,
      lift: 12.4,
      spring: 1280,
      runner: 275,
      port: 44,
      pipe: 98,
      throttle: 105,
      spark: 25,
      valveMaterial: 'Inconel',
      rods: 'Titanium',
      journal: 54,
      crown: 10,
      radiator: 3.9,
      oilCooler: 0.8,
    },
  ],
  [
    'Twin turbo six',
    {
      layout: 'Inline',
      cylinders: 6,
      bore: 86,
      stroke: 86,
      redline: 7600,
      aspiration: 'Twin turbo',
      compressor: 41,
      turbine: 39,
      boost: 1.3,
      injector: 860,
      pump: 340,
      fuelLimit: 240,
      fuel: 'E85',
      compression: 10.5,
      rodArea: 210,
      wall: 6,
      pipe: 91,
      throttle: 86,
      radiator: 4.5,
      oilCooler: 0.91,
    },
  ],
  [
    'Supercharged V8',
    {
      layout: 'V',
      cylinders: 8,
      aspiration: 'Supercharger',
      blowerSize: 3.2,
      pulley: 1.8,
      bore: 103,
      stroke: 92,
      rod: 155,
      compression: 9.5,
      rodArea: 260,
      journal: 58,
      wall: 6,
      crown: 11,
      redline: 6800,
      boost: 0.78,
      injector: 740,
      fuelLimit: 260,
      pump: 420,
      radiator: 5.4,
      oilCooler: 1.2,
      throttle: 112,
      pipe: 119,
      port: 44,
      block: 'Iron',
    },
  ],
  [
    'V6 sprint',
    {
      layout: 'V',
      angle: 60,
      cylinders: 6,
      aspiration: 'Twin turbo',
      bore: 92,
      stroke: 79,
      rod: 144,
      compression: 10.4,
      redline: 8300,
      boost: 1.5,
      compressor: 47,
      turbine: 44,
      injector: 900,
      fuel: 'Race 105',
      fuelLimit: 240,
      pump: 345,
      rodArea: 240,
      crown: 10,
      wall: 6,
      throttle: 95,
      pipe: 99,
      radiator: 4.8,
      oilCooler: 1,
      spring: 950,
    },
  ],
  [
    'V12 grand tourer',
    {
      layout: 'V',
      angle: 60,
      cylinders: 12,
      aspiration: 'Natural',
      bore: 91,
      stroke: 78,
      rod: 140,
      compression: 11.5,
      redline: 8300,
      rodArea: 220,
      throttle: 120,
      pipe: 125,
      port: 43,
      runner: 290,
      header: 430,
      duration: 264,
      lift: 11,
      spark: 24,
      injector: 470,
      pump: 400,
      fuelLimit: 260,
      radiator: 5.6,
      oilCooler: 1.2,
      spring: 840,
    },
  ],
  [
    'Lightweight triple',
    {
      cylinders: 3,
      aspiration: 'Turbo',
      bore: 73,
      stroke: 81,
      rod: 135,
      compression: 10.2,
      redline: 6600,
      compressor: 34,
      turbine: 33,
      port: 32,
      boost: 0.72,
      pipe: 55,
      throttle: 48,
      block: 'Aluminium',
      crank: 'Cast',
      piston: 'Hypereutectic',
      rods: 'Steel',
      journal: 44,
      flywheel: 5,
      lambda: 0.94,
      injector: 335,
      radiator: 1.3,
      oilCooler: 0.25,
    },
  ],
  [
    'Circuit twin',
    {
      layout: 'Inline',
      cylinders: 2,
      aspiration: 'Natural',
      bore: 81,
      stroke: 48.5,
      rod: 100,
      compression: 13.5,
      redline: 13800,
      rods: 'Titanium',
      rodArea: 200,
      valveMaterial: 'Inconel',
      spring: 1900,
      duration: 302,
      runner: 180,
      port: 39,
      header: 245,
      flywheel: 2,
      crank: 'Billet',
      spark: 29,
      fuel: 'Race 105',
      crown: 7,
      pocket: 3.8,
    },
  ],
].map(([name, raw]) => ({ name, config: normalize(raw) }));
