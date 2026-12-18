// Gas exchange hardware is shared by the dyno, bill of materials and renderer.
// Equivalent diameters represent a circular bore. Each downstream branch has
// its own catalyst, resonator, silencer and tip.
const { PI, max, min, sqrt, exp } = Math;
const sq = (x) => x * x;
const area = (mm) => PI * sq(mm * 0.0005);

export const breathingDefaults = {
  intake: 'Airbox',
  filter: 'Paper',
  inletDiameter: 0,
  inletLength: 400,
  manifold: 'Single plenum',
  runnerDiameter: 0,
  switchRPM: 4500,
  headerStyle: 'Tubular',
  primary: 0,
  catalyst: 'Ceramic',
  catVolume: 0,
  pipeLayout: 'Single',
  pipeLength: 2300,
  resonator: 'Absorptive',
  resLength: 350,
  muffler: 'Chambered',
  tailpipe: 0,
  exhaustMaterial: 'Stainless',
  pipeGauge: 1.5,
};

export function ductSizes(c) {
  return {
    inletDiameter: c.inletDiameter || max(25, Math.round(1.15 * c.throttle)),
    runnerDiameter: c.runnerDiameter || max(12, Math.round(1.08 * c.port)),
    primary: c.primary || max(12, Math.round(1.05 * c.port)),
    tailpipe: c.tailpipe || c.pipe,
    catVolume:
      c.catalyst === 'None' ? 0 : c.catVolume || max(0.3, Math.round(20 * (c.pipe / 70) ** 1.6) / 10),
    branches: c.pipeLayout === 'Quad' ? 4 : c.pipeLayout === 'Single' ? 1 : 2,
  };
}

export function breathingFields({ range, choice }, section) {
  const option = (key, label, opts, hint) => choice(key, label, breathingDefaults[key], opts, hint);
  const number = (key, label, lo, hi, step, unit, hint, when) =>
    range(key, label, breathingDefaults[key], lo, hi, step, unit, hint, when);
  if (section === 'Intake') {
    option(
      'intake',
      'Air inlet',
      ['Airbox', 'Cold air', 'Short ram', 'Velocity stacks'],
      'A sealed cold feed limits heat soak. Short rams and bellmouth stacks reduce entrance loss but draw warmer air.',
    );
    option(
      'filter',
      'Air cleaner',
      ['Paper', 'Cotton', 'Foam', 'Screen', 'Open'],
      'Finer media increase restriction at high flow. Open inlets offer no protection against dust.',
    );
    number(
      'inletDiameter',
      'Inlet bore',
      0,
      750,
      1,
      'mm',
      'Combined inlet area expressed as one diameter. Zero sizes it to 115% of the throttle bore.',
    );
    number(
      'inletLength',
      'Feed length',
      30,
      3000,
      10,
      'mm',
      'Length from the air cleaner to the throttle or compressor. A long duct adds friction and moves the intake resonance.',
    );
    option(
      'manifold',
      'Inlet manifold',
      ['Single plenum', 'Dual plane', 'Individual', 'Variable'],
      'A split plenum favors lower speeds. Individual runners isolate pulses. A variable manifold bypasses the long path at its switch point.',
    );
    number(
      'switchRPM',
      'Runner switch',
      500,
      30000,
      50,
      'rpm',
      'Shortens the effective runner to 62% of its long path above this speed.',
      (c) => c.manifold === 'Variable',
    );
    number(
      'runnerDiameter',
      'Runner bore',
      0,
      250,
      1,
      'mm',
      'Per runner. Narrow runners speed up the charge but raise friction. Zero uses 108% of the intake port.',
    );
  } else {
    option(
      'headerStyle',
      'Exhaust manifold',
      ['Tubular', 'Cast log', 'Equal length', 'Tri-Y'],
      'Logs pack tightly at the cost of flow. Equal lengths reinforce scavenging in a narrow band. Paired merges spread the benefit over a wider band.',
    );
    number(
      'primary',
      'Primary bore',
      0,
      250,
      1,
      'mm',
      'Each exhaust port feeds a primary. Bore and length set pulse speed and resistance. Zero uses 105% of the intake port.',
    );
    option(
      'pipeLayout',
      'Pipe layout',
      ['Single', 'Dual', 'H-pipe', 'X-pipe', 'Quad'],
      'Parallel pipes split the flow. H and X crossovers couple pressure pulses between two branches.',
    );
    number(
      'pipeLength',
      'Pipe run',
      100,
      8000,
      10,
      'mm',
      'Length per branch from collector or turbine to tip. Longer pipes add friction and lower the return frequency.',
    );
    option(
      'catalyst',
      'Catalytic converter',
      ['Ceramic', 'Metallic', 'High flow', 'Race', 'None'],
      'Smaller channels increase pressure drop. A low-density substrate flows more freely. An empty exhaust provides no catalytic treatment. Emissions compliance is outside the model.',
    );
    number(
      'catVolume',
      'Catalyst volume',
      0,
      80,
      0.1,
      'L',
      'Substrate per branch. More frontal area reduces gas speed and pressure drop. Zero sizes each core to the pipe bore.',
      (c) => c.catalyst !== 'None',
    );
    option(
      'resonator',
      'Resonator',
      ['Absorptive', 'Helmholtz', 'None'],
      'An absorptive core damps broadband pulses. A side chamber reduces a narrower band with little added restriction.',
    );
    number(
      'resLength',
      'Resonator length',
      50,
      1800,
      10,
      'mm',
      'Core or chamber length. A longer side chamber adds volume and lowers its resonant frequency.',
      (c) => c.resonator !== 'None',
    );
    option(
      'muffler',
      'Muffler',
      ['Chambered', 'Straight through', 'Turbo', 'Open'],
      'Baffles and reversing flow dissipate pressure pulses. A straight perforated core offers less restriction. Open removes the silencer.',
    );
    number(
      'tailpipe',
      'Exit bore',
      0,
      600,
      1,
      'mm',
      'Tip diameter on each branch. A small exit acts as a nozzle and adds backpressure. Zero matches the main pipe.',
    );
    option(
      'exhaustMaterial',
      'Exhaust alloy',
      ['Stainless', 'Mild steel', 'Titanium', 'Inconel'],
      'Density, heat transfer and surface friction affect installed mass, exhaust temperature and flow.',
    );
    number(
      'pipeGauge',
      'Wall thickness',
      0.4,
      5,
      0.1,
      'mm',
      'Wall thickness changes mass and heat transfer. The specified bores are inside dimensions.',
    );
  }
}

// The tables below are scenario coefficients, not measured maps. SI throughout
// except for source dimensions (mm), pressure signals (bar) and temperature (°C).
// Alloy: density kg/L, shop USD/kg, equivalent wall roughness mm, thermal factor.
const alloys = {
  Stainless: [7.9, 7.15, 0.025, 1],
  'Mild steel': [7.83, 3.1, 0.055, 1.22],
  Titanium: [4.48, 42, 0.012, 0.89],
  Inconel: [8.22, 62, 0.018, 0.78],
};
// Converter: channel loss multiplier, temperature limit, kg and price per L.
const cores = {
  Ceramic: [1, 930, 0.88, 92],
  Metallic: [0.73, 1020, 0.77, 137],
  'High flow': [0.45, 985, 0.64, 169],
  Race: [0.21, 1040, 0.43, 217],
  None: [0, 0, 0, 0],
};
// Airbox: heat rise, entry K, mass and price. Filters: resistance, mass and price.
const intakes = {
  Airbox: [8, 0.42, 1.32, 42],
  'Cold air': [2, 0.69, 1.68, 78],
  'Short ram': [18, 0.22, 0.61, 31],
  'Velocity stacks': [12, 0.065, 0.48, 82],
};
const filters = {
  Paper: [1.65, 0.48, 14],
  Cotton: [0.96, 0.62, 57],
  Foam: [1.25, 0.36, 28],
  Screen: [0.31, 0.11, 8],
  Open: [0, 0, 0],
};
const manifolds = {
  'Single plenum': [1, 1, 0.36, 1, 1],
  'Dual plane': [1.22, 0.95, 0.61, 1.23, 1.17],
  Individual: [0.9, 1.14, 0.16, 0.83, 1.77],
  Variable: [1, 1, 0.47, 1.48, 2.28],
};
// Header: tuning length factor, wave gain, flow loss, mass and fabrication factors.
const headers = {
  Tubular: [1, 1, 0.64, 1, 1],
  'Cast log': [0.72, 0.23, 1.45, 1.72, 0.72],
  'Equal length': [1, 1.36, 0.43, 1.14, 1.65],
  'Tri-Y': [1.18, 1.13, 0.53, 1.24, 1.56],
};
const silencers = {
  Chambered: [1.08, 4.85, 62],
  'Straight through': [0.23, 2.81, 83],
  Turbo: [0.71, 4.03, 77],
  Open: [0, 0, 0],
};
const junctions = {
  Single: [0.21, 0],
  Dual: [0.15, 0],
  'H-pipe': [0.17, 0.38],
  'X-pipe': [0.12, 0.58],
  Quad: [0.23, 0.48],
};

export function ductHardware(c) {
  const { inletDiameter, runnerDiameter, primary, tailpipe, catVolume, branches } = ductSizes(c);
  const [density, price] = alloys[c.exhaustMaterial];
  const [, , airboxKg, airboxUSD] = intakes[c.intake];
  const [, filterKg, filterUSD] = filters[c.filter];
  const [, , , plenumKg, plenumUSD] = manifolds[c.manifold];
  const [, , , styleKg, styleWork] = headers[c.headerStyle];
  const [, , coreKg, coreUSD] = cores[c.catalyst];
  const [, silencerKg, silencerUSD] = silencers[c.muffler];
  const [, crossover] = junctions[c.pipeLayout];
  // Cylindrical wall volume in litres. Manifold and inlet are lightweight
  // composite and aluminium. Exhaust pipe bore stays fixed as gauge varies.
  const wall = (d, l, g = c.pipeGauge) => PI * g * (d + g) * l * 1e-6;
  const intakeKg =
    airboxKg +
    filterKg +
    wall(inletDiameter, c.inletLength, 2.1) * 1.3 +
    (1.15 + c.cylinders * (0.13 + wall(runnerDiameter, c.runner, 2.3) * 2.7)) * plenumKg;
  const headerKg = (wall(primary, c.header) * styleKg + 0.027) * density * c.cylinders;
  const pipeKg =
    (wall(c.pipe, c.pipeLength) * branches +
      wall(tailpipe, 160) * branches +
      wall(c.pipe, 1000 * crossover)) *
    density;
  const catKg = catVolume ? (catVolume * coreKg + 0.26) * branches : 0;
  const resKg =
    c.resonator === 'None'
      ? 0
      : wall(c.pipe, c.resLength) * (c.resonator === 'Helmholtz' ? 1.48 : 2.04) * density;
  const quietKg = branches * (resKg + silencerKg * (c.pipe / 70) ** 0.74 * (density / 7.9) ** 0.7);
  const intakeUSD = airboxUSD + filterUSD + (18 + 9 * c.cylinders) * plenumUSD;
  const converterUSD = catVolume ? (38 + catVolume * coreUSD) * branches : 0;
  const quietUSD =
    branches *
    (silencerUSD + resKg * 11 + (c.resonator === 'None' ? 0 : c.resonator === 'Helmholtz' ? 49 : 32));
  return {
    intakeKg,
    headerKg,
    pipeKg,
    catKg,
    quietKg,
    intakeUSD,
    converterUSD,
    quietUSD,
    price,
    styleWork,
    branches,
    total: intakeKg + headerKg + pipeKg + catKg + quietKg,
  };
}

const bell = (x) => exp(-x * x);
export function switchBlend(c, rpm) {
  return c.manifold === 'Variable' ? 0.5 + 0.5 * Math.tanh((rpm - c.switchRPM) / 285) : 0;
}
export function pulseTuning(c, g, rpm, acoustic, overlap, ducts, turbocharged) {
  const [length, gain] = manifolds[c.manifold];
  const [primaryLength, primaryGain] = headers[c.headerStyle];
  const pass = (d, scale) => {
    const r = (rpm * 4 * (d * 0.001 * scale + 0.08) * 4) / (acoustic * 120);
    return 0.104 * bell((r - 1) / 0.32) - 0.036 * bell((r - 0.61) / 0.115);
  };
  const switching = switchBlend(c, rpm);
  const runner = gain * ((1 - switching) * pass(c.runner, length) + switching * pass(c.runner, 0.62));
  const frequency = (rpm * 6 * c.cylinders) / g.period;
  const intakeMode = (frequency * 4 * (c.inletLength * 0.001 + 0.045)) / acoustic;
  const inlet = 0.017 * bell((intakeMode - 1) / 0.37) - 0.011 * bell((intakeMode - 0.65) / 0.15);
  const exhaustTune = (rpm * 4 * (0.001 * c.header * primaryLength + 0.08) * 5) / (520 * 120);
  const width = c.headerStyle === 'Tri-Y' ? 0.38 : c.headerStyle === 'Equal length' ? 0.218 : 0.26;
  const match = (2 * ducts.primary * c.port) / (sq(ducts.primary) + sq(c.port));
  const scavenging =
    0.05 * primaryGain * match * bell((exhaustTune - 1) / width) * min(1.2, max(0, (overlap + 20) / 38));
  // Reflections downstream of the collector are weaker than primary waves.
  // A Helmholtz cavity uses a neck one third of pipe diameter and length 90 mm.
  const branchHz = frequency / ducts.branches;
  const mode = (branchHz * 4 * (c.pipeLength * 0.001 + 0.03)) / 520;
  const resonant = (520 / (2 * PI)) * sqrt(1 / (9 * 0.09 * 0.001 * c.resLength));
  const damp =
    c.resonator === 'None'
      ? 1
      : c.resonator === 'Helmholtz'
        ? 1 - 0.82 * bell((branchHz / resonant - 1) / 0.18)
        : exp(-c.resLength / 850);
  const link =
    c.pipeLayout === 'H-pipe'
      ? 0.013 * bell((mode - 2.6) / 1.6)
      : c.pipeLayout === 'X-pipe'
        ? 0.016 * bell((mode - 4.7) / 2.1)
        : 0;
  const downstream = link + (0.019 * damp * Math.sin(PI * (mode - 0.5))) / (1 + 0.12 * mode);
  return runner + inlet + scavenging + downstream * (turbocharged ? 0.23 : 1);
}

// Gas paths in parallel share mass flow. The runner flow is pulsed, so use an
// RMS correction rather than treating all valves as continuously open.
export function inletTemperature(c) {
  return c.ambient + intakes[c.intake][0];
}

export function feedDrop(c, g, ducts, volumeFlow, pressure) {
  const { inletDiameter: d, runnerDiameter: r } = ducts;
  const entry = intakes[c.intake][1];
  const feedK = entry + filters[c.filter][0] + (0.021 * c.inletLength) / d;
  const runnerK =
    manifolds[c.manifold][2] + (0.024 * c.runner) / r + 0.56 * sq(1 - min(r / c.port, c.port / r) ** 2);
  const feed = feedK * sq((volumeFlow * pressure) / g.baro / area(d));
  const runner = runnerK * sq((1.72 * volumeFlow) / c.cylinders / area(r));
  const relative = ((feed + runner) * g.density) / (g.baro * 1e5);
  // The pressure deficit also reduces the resulting flow. Roll off as the
  // local restriction approaches sonic speed instead of applying negative MAP.
  const retention = 1 / sqrt(1 + relative);
  return { retention, inletDrop: g.baro * (1 - retention) };
}

export function outletDrop(c, g, ducts, kgps, exhaustK) {
  const { primary, tailpipe, catVolume, branches } = ducts;
  const [, , roughness, thermal] = alloys[c.exhaustMaterial];
  const branchFlow = kgps / branches;
  const cooling = thermal * (0.89 + (0.11 * c.pipeGauge) / 1.5);
  const gasK =
    g.ambientK + (exhaustK - g.ambientK) * exp(-0.042 * cooling * (c.pipeLength + c.header) * 0.001);
  const density = (g.baro * 1e5) / (287.05 * gasK);
  const speed = branchFlow / (area(c.pipe) * density);
  const q = (0.5 * density * sq(speed)) / 1e5;
  const friction = (d) => 0.016 + 0.11 * sqrt(roughness / d);
  const primaryRho = (g.baro * 1e5) / (287.05 * exhaustK);
  const primaryQ = (0.5 * sq((kgps * 1.58) / (area(primary) * c.cylinders))) / primaryRho / 1e5;
  const primaryLoss = primaryQ * (headers[c.headerStyle][2] + (friction(primary) * c.header) / primary);
  const pipeLoss = q * (junctions[c.pipeLayout][0] + (friction(c.pipe) * c.pipeLength) / c.pipe);
  const flowRel = branchFlow / 0.2;
  // Monolith channel losses mix a viscous term and entrance losses. A
  // geometrically similar core scales frontal area with volume^(2/3).
  const coreSpeed = catVolume ? flowRel * (2 / catVolume) ** (2 / 3) : 0;
  const catLinear = (cores[c.catalyst][0] * 0.01 * coreSpeed * (gasK / 960)) / g.baro;
  const catQuadratic = 0.9 * catLinear * coreSpeed;
  const resLoss =
    c.resonator === 'None' ? 0 : c.resonator === 'Helmholtz' ? 0.024 : (0.11 * c.resLength) / 350;
  const mufflerLoss = q * silencers[c.muffler][0];
  const tipQ = (0.5 * sq(branchFlow / area(tailpipe))) / density / 1e5;
  const tipLoss = tipQ * (0.78 + (friction(tailpipe) * 160) / tailpipe) + 0.22 * max(0, tipQ - q);
  const quadratic = primaryLoss + pipeLoss + catQuadratic + q * resLoss + mufflerLoss + tipLoss;
  // Mean-density correction: sum = drop * (1 + drop / (2 * baro)).
  // Outside the model envelope (6 ambient pressures of loss), solve for
  // admissible mass flow rather than passing arbitrary flow through a pinhole.
  const limit = 24 * g.baro;
  const flowRetention =
    quadratic + catLinear <= limit
      ? 1
      : (2 * limit) / (sqrt(sq(catLinear) + 4 * quadratic * limit) + catLinear);
  const sum = quadratic * sq(flowRetention) + catLinear * flowRetention;
  const densityScale = 2 / (sqrt(1 + (2 * sum) / g.baro) + 1);
  const scale = densityScale * sq(flowRetention);
  return {
    flowRetention,
    exhaustVelocity: speed * flowRetention * densityScale,
    exhaustDrop: sum * densityScale,
    primaryDrop: primaryLoss * scale,
    catDrop: catQuadratic * scale + catLinear * flowRetention * densityScale,
    mufflerDrop: mufflerLoss * scale,
    catLimit: cores[c.catalyst][1],
  };
}

export function catalystTemperature(c, air, egt, turbocharged) {
  if (c.catalyst === 'None') return c.ambient;
  const cooling = alloys[c.exhaustMaterial][3] * (0.89 + (0.11 * c.pipeGauge) / 1.5);
  const shaftHeat = air.compPower / max(0.001, 1.11 * air.airFlow);
  const temperature = max(0, egt - c.ambient - (turbocharged ? shaftHeat : 0));
  return c.ambient + temperature * exp(-0.064 * cooling * (0.001 * c.header + 0.32));
}
