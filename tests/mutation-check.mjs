// NEXORA mutation check: proves the regression tests can still catch every mistake that was ever fixed.
// For each registered bug (quality/BUG_REGISTRY.md) it puts the old mistake back into a throw-away copy of the code and
// runs the test that guards it. The test MUST fail. If it passes, the test no longer protects against that mistake and
// this check fails. The real files are never changed.        node tests/mutation-check.mjs [--only NX-BUG-003]
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const only = (process.argv.indexOf('--only') > 0) ? process.argv[process.argv.indexOf('--only') + 1] : null;

// file, the exact fixed code, the old mistake, the guarding test command, and the assertion that must report FAIL
// (a crash or an unrelated failure does not count: the guarding test itself must name the mistake)
export const MUTATIONS = [
  { bug: 'NX-BUG-002', expect: 'NX-BUG-002', what: 'print-file axes read as width, height, depth without the Z-up swap', file: 'nx-package.js',
    from: 'export const zUpToWHD = sz => (sz ? [sz[0], sz[2], sz[1]] : null);', to: 'export const zUpToWHD = sz => (sz ? [sz[0], sz[1], sz[2]] : null);', test: ['node', 'tests/etsy-package.mjs'] },
  { bug: 'NX-BUG-003', expect: 'cut faces 0.05 mm apart', what: 'cut faces of split pieces read as a fit gap (seam not recognised)', file: 'nx-assembly.js',
    from: 'if (d < 0.02 || (dp <= seamTol && d < seamTol * 2)) { touch++; continue; }', to: 'if (d < 0.02) { touch++; continue; }', test: ['node', 'tests/assembly.mjs'] },
  { bug: 'NX-BUG-005', expect: 'cut faces 0.05 mm apart', what: 'outer walls next to a cut read as a fit gap (the 0.16 mm sampling artefact)', file: 'nx-assembly.js',
    from: 'if (dp <= reach && d >= dp - 0.02) continue;', to: '', test: ['node', 'tests/assembly.mjs'] },
  { bug: 'NX-BUG-006', expect: 'flat keychain 20 mm thick', what: 'a thin object seen from the side refused as "too small"', file: 'nx-depth.js',
    from: 'if (Math.max(bw, bh) < 2 * minPx)', to: 'if (Math.min(bw, bh) < minPx && bw / bh > 0.12 && bh / bw > 0.12)', test: ['node', 'tests/depth-qa.mjs'] },
  { bug: 'NX-BUG-015', expect: 'NX-BUG-015: only split or marked products', what: 'a two-mesh AI model treated as separate pieces (slow, false overlap FAIL)', file: 'nx-assembly.js',
    from: "export function printsAsPieces(gen) { return !!gen && (/Split to fit the bed/.test(gen.method || '') || gen.pieces === true); }", to: 'export function printsAsPieces(gen) { return true; }', test: ['node', 'tests/assembly.mjs'] },
  { bug: 'NX-BUG-015b', expect: 'NX-BUG-015: a 200 x 200 mm contact stays within the sample cap', what: 'no cap on sample points for big contact areas', file: 'nx-assembly.js',
    from: 'export const MAX_SAMPLES = 60000;', to: 'export const MAX_SAMPLES = 1e9;', test: ['node', 'tests/assembly.mjs'] },
  { bug: 'NX-BUG-004', expect: '400 mm part', what: 'bed fit compared as lists, so a 400 mm part "fits" a 256 mm bed', file: 'tools/slice-check.py',
    from: "fits = all(x <= y + 1e-6 for x, y in zip(sorted(r['size_mm'][:2]), sorted([bw, bd]))) and r['size_mm'][2] <= bh + 1e-6", to: "fits = sorted(r['size_mm'][:2]) <= sorted([bw, bd]) and r['size_mm'][2] <= bh", test: ['python3', 'tests/slice-check-test.py'] },
  { bug: 'NX-RULE-001', expect: 'nothing checked', what: 'a check that did not run counted as PASS', file: 'nx-qa.js',
    from: "add('solid', !x.water ? 'HOLD' : x.water.ok ? 'PASS' : 'FIX',", to: "add('solid', !x.water ? 'PASS' : x.water.ok ? 'PASS' : 'FIX',", test: ['node', 'tests/depth-qa.mjs'] },
  { bug: 'NX-RULE-002', expect: 'never claims a test print', what: 'README claims a test print that was never recorded', file: 'nx-package.js',
    from: "const p = m.printed && m.printed.result === 'worked' ? m.printed : null;", to: "const p = m.printed || { at: m.date, printer: '', material: '' };", test: ['node', 'tests/etsy-package.mjs'] },
  { bug: 'NX-RULE-003', expect: 'one FAIL makes it High', what: 'one FAIL averaged away by many PASS in the risk status', file: 'nx-package.js',
    from: "const level = c.FAIL ? 'High' : c.FIX ? 'Medium'", to: "const level = c.FAIL > c.PASS ? 'High' : c.FIX ? 'Medium'", test: ['node', 'tests/etsy-package.mjs'] },
  { bug: 'NX-RULE-004', expect: 'HOLD, never PASS from numbers', what: 'a fit called good from numbers alone (no real fit test)', file: 'nx-assembly.js',
    from: "else if (p.minGap !== null && p.minGap <= reach) items.push({ status: 'HOLD',", to: "else if (p.minGap !== null && p.minGap <= reach) items.push({ status: 'PASS',", test: ['node', 'tests/assembly.mjs'] },
  { bug: 'NX-RULE-005', expect: 'collision in the middle of the motion', what: 'moving parts checked only at the start and end of the motion', file: 'nx-assembly.js',
    from: 'for (const st of steps) {\n    for (const c of st.collisions)', to: 'for (const st of [steps[0], steps[steps.length - 1]].filter(Boolean)) {\n    for (const c of st.collisions)', test: ['node', 'tests/assembly.mjs'] },
  { bug: 'NX-RULE-006', expect: 'more than 20 times deeper', what: 'side photo allowed to change the depth more than 20 times', file: 'nx-depth.js',
    from: 'if (!(k > 0.05 && k < 20))', to: 'if (!(k > 0))', test: ['node', 'tests/depth-qa.mjs'] },
  { bug: 'NX-RULE-007', expect: 'does not read back the same', what: 'package files not compared byte for byte after zipping', file: 'nx-package.js',
    from: "add(!!back && back.length === e.data.length && back.every((v, i) => v === e.data[i]), e.name + ' reads back from the ZIP byte for byte');", to: "add(true, e.name + ' reads back from the ZIP byte for byte');", test: ['node', 'tests/etsy-package.mjs'] },
];

function copyRepo() {
  const dst = mkdtempSync(join(tmpdir(), 'nx-mut-'));
  const skip = new Set(['.git', 'models', 'node_modules', 'evidence']);
  const walk = (rel = '') => { for (const n of readdirSync(join(ROOT, rel))) { if (skip.has(n)) continue; const r = join(rel, n), st = statSync(join(ROOT, r)); if (st.isDirectory()) walk(r); else cpSync(join(ROOT, r), join(dst, r)); } };
  walk(); return dst;
}

let pass = 0, fail = 0; const rows = [];
for (const m of MUTATIONS) {
  if (only && m.bug !== only) continue;
  const src = readFileSync(join(ROOT, m.file), 'utf8');
  if (!src.includes(m.from)) { fail++; rows.push({ ...m, ok: false, why: 'the fixed code was not found: the registry and the code are out of step' }); console.log(`FAIL ${m.bug}: fixed code not found in ${m.file} - update the mutation with the code`); continue; }
  const dir = copyRepo();
  try {
    writeFileSync(join(dir, m.file), src.replace(m.from, m.to));
    const r = spawnSync(m.test[0], m.test.slice(1), { cwd: dir, encoding: 'utf8', timeout: 900000 });
    const failed = (r.stdout || '').split('\n').filter(l => l.startsWith('FAIL')).map(l => l.slice(5, 200)); const caught = r.status !== 0 && failed.some(l => l.includes(m.expect));
    caught ? pass++ : fail++; rows.push({ bug: m.bug, what: m.what, ok: caught, caughtBy: failed.slice(0, 3) });
    console.log(`${caught ? 'PASS' : 'FAIL'} ${m.bug} (${m.what}): ${caught ? 'caught by ' + m.test.slice(1).join(' ') + ' - ' + (failed[0] || 'test exited with an error') : (r.status !== 0 ? `the test failed, but not at "${m.expect}" (it crashed or failed elsewhere)` : 'NOT CAUGHT: the test passed with the old mistake back in')}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
writeFileSync(join(ROOT, 'tests', 'mutation-check-report.json'), JSON.stringify({ pass, fail, rows }, null, 1));
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
