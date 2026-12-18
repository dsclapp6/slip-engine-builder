// Positive loss convention. This boundary runs from fuel LHV to installed
// crankshaft. It excludes the clutch, wheels, battery and driven consumers.
const { max, abs, PI } = Math;
export function powerLedger(c, g, rpm, gas, burn, air, aux, thermal, friction, couplingLoss, torque) {
  const kw = (torque * rpm * PI) / 30000;
  const netIndicatedKW = gas.indicated - gas.pumping;
  const directFanKW = c.fanType === 'Electric' ? 0 : aux.fanPower;
  const directPumpKW = aux.oilPower + (c.waterPump === 'Electric' ? 0 : aux.waterPower);
  const otherAccessoryKW = c.acType === 'Electric' ? 0 : aux.acPower;
  const shaftLoadsKW =
    directPumpKW +
    directFanKW +
    aux.alternatorPower +
    otherAccessoryKW +
    air.scavengerPower +
    air.purgePower +
    air.blowerPower +
    couplingLoss;
  const signedKW = netIndicatedKW - friction - shaftLoadsKW;
  const motoringKW = max(0, -signedKW);
  const shaftResidualKW = signedKW + motoringKW - kw;
  // Independent closed-charge audit. ΔU comes from the pressure-volume
  // endpoints, not the integrated work. The independent, empirical cooling
  // and EGT closures can leave a real residual at the whole-engine boundary.
  const releasedKW = burn.fuelPower * burn.released * gas.burnedFraction;
  const unburnedKW = burn.fuelPower - releasedKW;
  const wallKW = releasedKW - gas.gasHeatKW;
  const cycleResidualKW = gas.gasHeatKW - gas.closedKW - gas.expansionKW;
  const exhaustKW = gas.exhaustFlow * 1.15 * max(0, gas.egt - c.ambient);
  const coolingKW = thermal.toOil + thermal.toWater;
  // The gas-exchange trace models blowdown work separately from the
  // closed portion. A negative exchange term is a return of pressure work.
  const exchangeHeatKW = gas.closedKW - netIndicatedKW;
  const otherHeatKW = max(0, wallKW + friction + gas.expansionKW * (1 - gas.retention) - coolingKW);
  const energyResidualKW =
    burn.fuelPower +
    motoringKW -
    (kw + shaftLoadsKW + coolingKW + exhaustKW + unburnedKW + exchangeHeatKW + otherHeatKW);
  return {
    netIndicatedKW,
    directPumpKW,
    directFanKW,
    otherAccessoryKW,
    shaftLoadsKW,
    shaftResidualKW,
    signedKW,
    signedTorque: (signedKW * 30000) / (PI * rpm),
    motoringKW,
    exhaustKW,
    coolingKW,
    unburnedKW,
    wallKW,
    exchangeHeatKW,
    otherHeatKW,
    cycleResidualKW,
    energyResidualKW,
    energyPass: abs(energyResidualKW) <= max(0.05, 0.01 * burn.fuelPower),
    ps: kw / 0.73549875,
  };
}

// Axial growth relative to 20 °C. Coefficients, the effective hot valve
// length and the error envelope are illustrative. No lateral pocket geometry
// or valve-to-valve contact model is implied by this screening calculation.
const blockCTE = { Aluminium: 23, Iron: 11, CGI: 11.5, Magnesium: 26 };
const rodCTE = { Steel: 12, 'Forged steel': 12, Titanium: 8.8, Aluminium: 23 };
const pistonCTE = { Cast: 22, Hypereutectic: 18, Forged: 23 };
const valveCTE = { Steel: 12, Titanium: 9, Inconel: 14 };
export function hotClearance(c, g, tensile, modulus, temp, tolerance = 0.15) {
  if (c.layout === 'Rotary') return {};
  const pair = c.layout === 'Opposed piston';
  const stretch = (tensile * c.rod) / (c.rodArea * modulus);
  const deck = g.deck * blockCTE[c.block] * (temp.liner - 20) * 1e-6;
  const rod = c.rod * rodCTE[c.rods] * (0.86 * temp.oil + 0.14 * temp.piston - 20) * 1e-6;
  const pin = g.crownHeight * pistonCTE[c.piston] * (0.62 * temp.piston + 0.38 * temp.oil - 20) * 1e-6;
  const crank = 0.5 * c.stroke * 12e-6 * (temp.oil - 20);
  const valve = pair
    ? 0
    : 0.62 *
      c.bore *
      1e-6 *
      (valveCTE[c.valveMaterial] * (0.45 * temp.valve + 0.55 * temp.head - 20) -
        (c.head === 'Iron' ? 11 : 23) * (temp.head - 20));
  const expansion = (deck - rod - pin - crank - stretch) * (pair ? 2 : 1) - valve;
  const scatter =
    tolerance +
    (0.15 * (abs(deck) + abs(rod) + abs(crank) + abs(pin)) + 0.2 * stretch) * (pair ? 2 : 1) +
    0.25 * abs(valve);
  const hotGap = g.gap + expansion;
  return { hotGap, hotGapLow: hotGap - scatter, hotGapHigh: hotGap + scatter, rodStretch: stretch };
}
