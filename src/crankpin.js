// Shared cold dimensions (millimetres) for the rotating group and the
// clearance inspector. The eye has room for an insert and a forged wall.
const normalRatio = 1.25;
const minRatio = 1.2;
const boreShare = 0.97;

export function bigEyeRadius(c, pin) {
  return Math.min(pin * normalRatio, (boreShare * c.bore) / 2);
}

// The balance lobe need not scale with the full journal diameter. Trim
// its overhang to 45% of the bore to preserve room for the skirt at BDC.
export function counterRadius(c, pin = crankpinDiameter(c) / 2) {
  return c.stroke / 2 + Math.min(1.2 * pin, 0.45 * c.bore);
}

export function crankpinDiameter(c) {
  // The pin and the main journals are between different pairs of cheek
  // faces. Their radial projections may overlap on a short-stroke engine.
  // Keep the eye barrel within 97% of the bore. The two outer pads carry
  // removable cap screws and sit in the crankcase below the sealing bore.
  const eye = (boreShare * c.bore) / minRatio;
  // Leave metal around the balance drillings and the cheek-to-main fillet.
  // At D = 1.1 stroke, the web radius is still > 2 pin radii.
  const web = 1.1 * c.stroke;
  // mechanism.crankcase places the pan rail 11 mm below the swept radius.
  // Leave 1 mm under the cap's lower boss at BDC. The journal-dependent
  // term in that radius already scales faster than the boss.
  const caseRoom = 1.26 * Math.min(0.375 * c.stroke, 0.365 * c.bore) + 10;
  const cap = (2 * caseRoom) / (normalRatio * (0.994 + 0.085 / 2));
  return Math.min(c.journal, eye, web, cap);
}
