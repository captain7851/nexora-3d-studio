// NEXORA: every automated test in one command, with one summary.   node tests/run-all.mjs [--quick] [--url http://…]
//   --quick   only the fast tests without a browser (about 3 minutes)
// Starts its own local web server for the browser tests. Exit code 0 only if every suite passed.
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const quick = process.argv.includes('--quick'); const port = 8780 + Math.floor(Math.random() * 100);
const NODE = ['scripts/build.mjs --check', 'tests/run-tests.mjs', 'tests/mesh-repair-adversarial.mjs', 'tests/mesh-repair-join.mjs', 'tests/mesh-self-intersection.mjs', 'tests/geometry-quality.mjs',
  'tests/flat-products.mjs', 'tests/precision-products.mjs', 'tests/print-estimate.mjs', 'tests/product-mech.mjs', 'tests/ai-provider-contract.mjs', 'tests/hf-provider.mjs', 'tests/ai-output-validation.mjs',
  'tests/ai-source-preservation.mjs', 'tests/network-resilience.mjs', 'tests/quota-message.mjs', 'tests/missing-feature.mjs', 'tests/upright.mjs', 'tests/picture-cutout.mjs', 'tests/thin-parts.mjs', 'tests/depth-qa.mjs', 'tests/etsy-package.mjs', 'tests/assembly.mjs', 'tests/deployment-smoke.mjs', 'tests/staging-check.mjs'];
const BROWSER = ['tests/production-e2e.py', 'tests/security-e2e.py', 'tests/perf-e2e.py', 'tests/ui-e2e.py', 'tests/repair-browser-e2e.py', 'tests/print-ready-e2e.py', 'tests/precision-e2e.py',
  'tests/provider-e2e.py', 'tests/picture-check-app-e2e.py', 'tests/quality-browser-e2e.py', 'tests/flat-products-e2e.py', 'tests/ai-browser-e2e.py', 'tests/ai-source-preservation-e2e.py', 'tests/outline-e2e.py', 'tests/size-fit-e2e.py', 'tests/upright-e2e.py', 'tests/original-view-e2e.py', 'tests/ao-bake-e2e.py', 'tests/depth-qa-e2e.py', 'tests/etsy-package-e2e.py', 'tests/assembly-e2e.py', 'tests/motion-e2e.py', 'tests/mockups-e2e.py', 'tests/slice-check-test.py', 'tests/a11y-audit.py'];
const results = [];
const run = (cmd, args) => { const t0 = Date.now(); const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20, timeout: 30 * 60 * 1000 }); const out = (r.stdout || '') + (r.stderr || '');
  const m = [...out.matchAll(/(\d+)\s*(?:\/\s*(\d+)\s*passed|passed,\s*(\d+)\s*failed)/g)].pop(); const a11y = /TOTAL nodes by impact (\{[^}]*\})/.exec(out);
  const ok = r.status === 0 && (!a11y || /'critical': 0, 'serious': 0/.test(a11y[1]));
  return { suite: args.find(a => a.includes('/')) || args[0], ok, summary: m ? m[0] : a11y ? 'a11y ' + a11y[1] : (out.trim().split('\n').pop() || '').slice(0, 80), seconds: Math.round((Date.now() - t0) / 1000) }; };
for (const s of NODE) { const [f, ...a] = s.split(' '); const r = run('node', [f, ...a]); results.push(r); console.log((r.ok ? 'PASS ' : 'FAIL ') + r.suite.padEnd(40) + r.summary + `  (${r.seconds} s)`); }
if (!quick) {
  const srv = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' }); await new Promise(r => setTimeout(r, 1500));
  const url = process.argv.includes('--url') ? process.argv[process.argv.indexOf('--url') + 1] : `http://127.0.0.1:${port}/index.html`;
  try { for (const s of BROWSER) { const r = run('python3', [s, url]); results.push(r); console.log((r.ok ? 'PASS ' : 'FAIL ') + r.suite.padEnd(40) + r.summary + `  (${r.seconds} s)`); } }
  finally { srv.kill(); }
}
const bad = results.filter(r => !r.ok);
fs.writeFileSync(path.join(ROOT, 'tests', 'run-all-report.json'), JSON.stringify({ when: new Date().toISOString(), quick, suites: results.length, failed: bad.length, results }, null, 1));
console.log(`\n${results.length - bad.length}/${results.length} suites passed${bad.length ? ' — failed: ' + bad.map(r => r.suite).join(', ') : ''}`);
process.exit(bad.length ? 1 : 0);
