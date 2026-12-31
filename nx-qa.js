// NEXORA 3D STUDIO — production check (pure, no DOM). It joins what NEXORA has really checked about one product into
// four plain statuses, as asked for selling files (30 Dec):
//   PASS  the check was done and passed
//   FIX   a problem NEXORA or the seller can fix (repair, thicker walls, scale, re-export)
//   FAIL  a basic fault: the file must not be sold as it is
//   HOLD  not proven yet: more evidence is needed (a check not run, AI-guessed depth, no real print)
// Nothing here is a guess dressed up as a result: a check that did not run is HOLD, never PASS. A real print is the
// only proof of printing, so "ready to list" needs a recorded good print.
import { DEPTH_SOURCES } from './nx-depth.js';
import { riskOf } from './nx-package.js';

const RANK = { PASS: 0, HOLD: 1, FIX: 2, FAIL: 3 };
export const worst = list => list.reduce((m, s) => (RANK[s] > RANK[m] ? s : m), 'PASS');

// input: { name, isAI, hasOriginal, depth: 'ai'|'side-photo'|'typed'|'design', depthNote, water: {ok,detail}|null,
//          bed: {ok,detail}|null, quality: 'PASS'|'WARNING'|'FAIL'|null, flat: bool, exported: bool, printed: {result,at,note}|null }
export function productionQA(x) {
  const items = []; const add = (id, status, title, detail, fix = '') => items.push({ id, status, title, detail, fix });
  add('solid', !x.water ? 'HOLD' : x.water.ok ? 'PASS' : 'FIX', 'One closed solid',
    !x.water ? 'Print check not run for this version.' : x.water.detail || '', x.water && !x.water.ok ? 'Model tab: Repair all, or Remesh as one solid.' : !x.water ? 'Run print check.' : '');
  add('bed', !x.bed ? 'HOLD' : x.bed.ok ? 'PASS' : 'FIX', 'Fits the printer',
    !x.bed ? 'Print check not run for this version.' : x.bed.detail || '', x.bed && !x.bed.ok ? 'Scale it down, turn it, or split it into parts.' : !x.bed ? 'Run print check.' : '');
  const q = x.quality;
  const prof = x.profileLabel ? ` (checked for ${x.profileLabel})` : '';
  add('walls', !q ? 'HOLD' : q === 'PASS' ? 'PASS' : q === 'WARNING' ? 'FIX' : q === 'FAIL' ? 'FAIL' : 'HOLD', 'Walls, thin parts and loose pieces',
    !q ? 'Quality check not run for this version.' : (q === 'PASS' ? 'Measured: no wall below the recommended thickness was found at the sample points.' : q === 'WARNING' ? 'Measured: some parts are thinner than recommended or may break.' : q === 'FAIL' ? 'Measured: parts are too thin to print.' : 'Not measured.') + (q ? prof : ''),
    !q ? 'Select the model and press Check geometry quality.' : q === 'WARNING' ? 'Thicken or support the parts the quality card lists.' : q === 'FAIL' ? 'Rebuild with thicker walls or a bigger size before selling.' : '');
  if (x.flat && x.isAI) add('method', 'FIX', 'Right way to make it', 'This is a flat product made by AI from a photo; flat things come out too thick and soft-edged.', 'Remake it in the Precision Maker (exact mm sizes, holes and text).');
  const d = x.depth || (x.isAI ? 'ai' : 'design');
  add('size', d === 'ai' ? 'HOLD' : 'PASS', 'Real size and depth', `Depth: ${DEPTH_SOURCES[d] || d}.${x.depthNote ? ' ' + x.depthNote : ''}`,
    d === 'ai' ? 'Add a side photo (Real size → Depth from side photo) or type the real width, height and depth.' : '');
  if (x.isAI) add('original', x.hasOriginal ? 'PASS' : 'HOLD', 'Original AI file kept', x.hasOriginal ? 'The untouched AI file is stored beside the printable copy.' : 'No original AI file is stored with this model.', '');
  add('export', x.exported ? 'PASS' : 'HOLD', 'Print file verified', x.exported ? 'The exported STL or 3MF was read back and matched.' : 'Not exported since the last change.', x.exported ? '' : 'Print tab: export STL or 3MF (NEXORA reads it back).');
  if (x.assembly) add('assembly', x.assembly.status, 'Pieces fit together', x.assembly.detail + (x.assembly.items.length ? ' ' + x.assembly.items.map(i => `[${i.status}] ${i.title}: ${i.detail}`).join(' ') : ''),
    x.assembly.status === 'PASS' ? '' : (x.assembly.items.find(i => i.status !== 'PASS')?.fix || 'Print the fit test and record the result.'));
  if (x.motion) add('motion', x.motion.status, 'Moving parts move freely', x.motion.detail, x.motion.fix || '');
  if (x.hardware) add('hardware', x.hardware.status, 'Hardware listed with sizes', x.hardware.detail, x.hardware.fix || '');
  const sl = x.slicer;
  add('slicer', !sl ? 'HOLD' : sl.result === 'ok' ? 'PASS' : 'FIX', 'Slices in a real slicer',
    !sl ? 'Not sliced yet for this version. NEXORA cannot run a slicer in the browser.' : sl.result === 'ok' ? (sl.evidence ? `Sliced by ${sl.slicer} on ${String(sl.at).slice(0, 10)} (slicer report for package v${sl.evidence.version}): ${sl.note}${sl.supports ? ' Supports needed: ' + (sl.warnings || []).join('; ') : ''}` : `You sliced it in ${sl.slicer || 'a slicer'} on ${String(sl.at).slice(0, 10)} and said the layer preview looked right.`) : `Slicing showed a problem on ${String(sl.at).slice(0, 10)}${sl.note ? ': ' + sl.note : ''}.`,
    !sl ? 'Open the 3MF in a free slicer (PrusaSlicer, OrcaSlicer or Bambu Studio), slice, check the layer preview, then press "Sliced OK".' : sl.result === 'ok' ? '' : 'Fix what the slicer showed, export again and slice again.');
  const pk = x.pkg;
  if (pk && pk.ok && pk.needsRebuild) add('package', 'FIX', 'Buyer package (files, README, checksums)', `Version ${pk.version} was built before the slicer found that supports are needed, so its README does not tell buyers.`, 'Build the Etsy package again (the README will say supports are needed).');
  else add('package', !pk ? 'HOLD' : pk.ok ? 'PASS' : 'FAIL', 'Buyer package (files, README, checksums)',
    !pk ? 'No Etsy package built for this version.' : pk.ok ? `Version ${pk.version} built and every file read back from the ZIP (${pk.mb} MB).` : 'The package check failed: ' + (pk.why || ''),
    !pk ? 'Press "Build Etsy package".' : pk.ok ? '' : 'Build the package again; do not upload this one.');
  const mk = x.mockups;
  add('mockups', mk ? 'PASS' : 'HOLD', 'Listing pictures match the file', mk ? `${mk.files.length} pictures rendered from this exact version on ${String(mk.at).slice(0, 10)}${mk.pkgVersion ? ` (package v${mk.pkgVersion})` : ''}, each labelled as a 3D render, not a photo of a print.` : 'No pictures made from this version. Old pictures may show a different model.', mk ? '' : 'Press "Make mockups".');
  const digital = worst(items.map(i => i.status));
  const p = x.printed;
  const print = !p ? { status: 'HOLD', detail: 'Not print-tested. Only a real print proves it prints.' } : p.result === 'worked' ? { status: 'PASS', detail: `You recorded a good print on ${String(p.at).slice(0, 10)}${p.note ? ' (' + p.note + ')' : ''}.` } : { status: 'FAIL', detail: `You recorded a failed print on ${String(p.at).slice(0, 10)}${p.note ? ' (' + p.note + ')' : ''}.` };
  const listing = worst([digital, print.status]);
  const TECH = ['solid', 'bed', 'walls', 'method', 'slicer', 'assembly', 'motion'], BUY = ['size', 'export', 'package', 'original', 'hardware', 'mockups'];
  const risk = { technical: riskOf([...items.filter(i => TECH.includes(i.id)).map(i => i.status), print.status]), buyer: riskOf(items.filter(i => BUY.includes(i.id)).map(i => i.status)) };
  return { name: x.name || 'model', items, digital, print, listing, risk, summary: summaryText(digital, print.status) };
}

function summaryText(digital, print) {
  if (digital === 'FAIL' || print === 'FAIL') return 'FAIL: do not sell this file as it is.';
  if (digital === 'FIX') return 'FIX: fix the items marked FIX, then check again.';
  if (digital === 'HOLD') return 'HOLD: some checks are missing; run them before listing.';
  return print === 'PASS' ? 'PASS: digital checks passed and a real print was recorded.' : 'Digital checks PASS. Print test HOLD: not print-tested yet, so do not call it print-tested.';
}

// a plain text report to keep with the product files (sizes in mm)
export function qaReportText(r, meta = {}) {
  const L = [`NEXORA production check: ${r.name}`, `Date: ${meta.date || new Date().toISOString().slice(0, 10)}`];
  if (meta.size) L.push(`Printable size: ${meta.size.map(v => v.toFixed(1)).join(' x ')} mm (width x height x depth)`);
  if (meta.version) L.push(`NEXORA version: ${meta.version}`);
  if (meta.profile) L.push(`Print profile: ${meta.profile}`);
  if (meta.id) L.push(`Product: ${meta.id} version ${meta.version || '-'}`);
  L.push('', `Result: ${r.summary}`, `Digital checks: ${r.digital}`, `Print test: ${r.print.status} - ${r.print.detail}`);
  if (r.risk) L.push(`Technical risk status: ${r.risk.technical.text}`, `Buyer experience risk status: ${r.risk.buyer.text}`, '(Counts of real checks, not a probability.)');
  L.push('');
  for (const i of r.items) L.push(`[${i.status}] ${i.title}: ${i.detail}${i.fix ? ' -> ' + i.fix : ''}`);
  L.push('', 'Statuses: PASS done and passed; FIX fixable problem; FAIL basic fault, do not sell as it is; HOLD not proven yet.', 'Limits: wall thickness is measured at sample points; slicing is not done in the browser; printing is proven only by a recorded real print.');
  return L.join('\n') + '\n';
}
