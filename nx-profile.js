// NEXORA 3D STUDIO — print profile (pure). One wall rule for every printer is wrong: a 0.6 mm nozzle cannot print the
// walls a 0.4 mm nozzle can. The profile sets the limits that the quality and print checks use.
// Rules of thumb, stated as such in the app (not measured on Shahid's printers): a wall needs at least two nozzle lines to
// print at all and three to be strong; a moving or press fit needs a gap that depends on the material.
export const NOZZLES = [0.2, 0.4, 0.6, 0.8];
export const MATERIALS = {
  PLA: { gap: 0.2, note: 'easy to print, stiff; softens in a hot car' },
  PETG: { gap: 0.3, note: 'tougher, stringier; needs a little more gap' },
  ABS: { gap: 0.3, note: 'heat resistant; warps without an enclosure' },
  TPU: { gap: 0.4, note: 'flexible; thin walls bend' },
};
export function profileOf(settings = {}) {
  const nozzle = NOZZLES.includes(+settings.nozzle) ? +settings.nozzle : 0.4;
  const material = MATERIALS[settings.material] ? settings.material : 'PLA';
  const r = x => Math.round(x * 100) / 100;
  return { nozzle, material, failWall: r(2 * nozzle), minWall: r(3 * nozzle), gap: MATERIALS[material].gap, layer: r(nozzle / 2),
    key: nozzle + '/' + material, label: `${nozzle} mm nozzle, ${material}` };
}
export function profileText(p) {
  return `${p.label}: walls under ${p.failWall} mm fail (2 nozzle lines), ${p.minWall} mm or more recommended (3 lines); suggested layer ${p.layer} mm; gap for fits about ${p.gap} mm. These are rules of thumb, not tested on your printer.`;
}
