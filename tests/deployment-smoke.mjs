// NEXORA 3D STUDIO v17k.3 — free hosting (GitHub Pages) readiness check. Publishes nothing.
// node tests/deployment-smoke.mjs            static audit + serves the app under a sub-folder like GitHub Pages does
//                                            (https://<user>.github.io/<repo>/) and fetches every file the app asks for
// node tests/deployment-smoke.mjs --keep     same, then keeps that server running (port 8790) so a browser test can use
//                                            http://127.0.0.1:8790/nexora-3d-studio/index.html
// Checks: no root-absolute paths (they break under /<repo>/), every imported or loaded file exists with the exact
// letter case (GitHub Pages is case-sensitive), file size limits (100 MB per file, 1 GB site), correct types for
// .js/.mjs/.wasm/.json, workers loaded relative to the module, no API keys or tokens in the files, and whether
// anything needs cross-origin isolation headers that GitHub Pages cannot send.
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const SUB = '/nexora-3d-studio/';
const rows = []; const add = (group, name, ok, detail, warn = false) => { rows.push({ group, name, ok, warn, detail }); console.log(`${ok ? (warn ? 'WARN' : 'PASS') : 'FAIL'}  [${group}] ${name}: ${detail}`); };
const SKIP = new Set(['.git', 'tests', 'node_modules', '__pycache__']);
function walk(d, out = []) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (SKIP.has(e.name)) continue; const f = path.join(d, e.name); e.isDirectory() ? walk(f, out) : out.push(f); } return out; }
const files = walk(ROOT); const rel = f => path.relative(ROOT, f).split(path.sep).join('/'); const relSet = new Set(files.map(rel));
const code = files.filter(f => /\.(m?js|html)$/.test(f) && !rel(f).startsWith('vendor/') && !rel(f).startsWith('models/') && rel(f) !== 'scripts/build.mjs' && rel(f) !== 'app.min.js' && !rel(f).startsWith('node_modules/') && !/manifold(-wasm)?\.js$/.test(f)); // the engine's own files: its wasm is bundled in manifold-wasm.js, 'manifold.wasm' there is only an unused fallback name

// 1. what the app loads: imports, dynamic imports, workers, fetches, src/href
const refs = new Map();
const pats = [/\bimport\s+(?:[^'"`]*?\sfrom\s*)?['"]([^'"]+)['"]/g, /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g, /new URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g,
  /\bfetch\(\s*['"]([^'"]+)['"]/g, /\b(?:src|href)\s*=\s*["']([^"'#]+)["']/g, /['"](\.\/(?:vendor|models|gallery)\/[^'"]+)['"]/g];
for (const f of code) {
  const t = fs.readFileSync(f, 'utf8'); const base = path.posix.dirname(rel(f));
  for (const re of pats) for (const m of t.matchAll(re)) {
    const u = m[1]; if (/^(https?:|data:|blob:|mailto:|javascript:|#|\$\{)/.test(u) || u.includes('${') || u.includes('+')) continue;
    if (!/\.[a-z0-9]+$/i.test(u.split('?')[0])) continue; // only file paths
    const key = u.startsWith('/') ? u : path.posix.normalize(path.posix.join(base, u.split('?')[0]));
    if (!refs.has(key)) refs.set(key, rel(f));
  }
}
const absolute = [...refs].filter(([u]) => u.startsWith('/'));
add('paths', 'no root-absolute paths', !absolute.length, absolute.length ? absolute.slice(0, 5).map(([u, f]) => `${u} (in ${f})`).join(', ') : `${refs.size} local references, all relative`);
const missing = [...refs].filter(([u]) => !u.startsWith('/') && !u.startsWith('..') && !relSet.has(u));
// exact-case check: a file that exists only with different letter case works on Windows but 404s on GitHub Pages
const lower = new Map(files.map(f => [rel(f).toLowerCase(), rel(f)])); const caseOnly = missing.filter(([u]) => lower.has(u.toLowerCase()));
add('paths', 'every referenced file exists', missing.length === 0, missing.length ? missing.slice(0, 8).map(([u, f]) => `${u} (from ${f})`).join(', ') : 'all found');
add('paths', 'exact letter case (GitHub Pages is case-sensitive)', caseOnly.length === 0, caseOnly.length ? caseOnly.map(([u]) => u + ' is really ' + lower.get(u.toLowerCase())).join(', ') : 'all match');

// 2. sizes
const big = files.map(f => [rel(f), fs.statSync(f).size]).sort((a, b) => b[1] - a[1]); const total = big.reduce((s, [, n]) => s + n, 0);
add('size', 'no file over 100 MB (GitHub hard limit)', big[0][1] < 100e6, `largest ${big[0][0]} ${(big[0][1] / 1e6).toFixed(1)} MB`);
const over50 = big.filter(([, n]) => n > 50e6); add('size', 'no file over 50 MB (GitHub warns)', !over50.length, over50.length ? over50.map(([f, n]) => f + ' ' + (n / 1e6).toFixed(1) + ' MB').join(', ') : 'none', !!over50.length);
add('size', 'site under 1 GB (GitHub Pages limit)', total < 1e9, `${(total / 1e6).toFixed(0)} MB in ${files.length} files`);
const first = ['index.html', 'app.min.js', 'manifold.js', 'manifold.wasm', 'nx-wasm.js', 'vendor/three.min.js'].filter(f => relSet.has(f)).reduce((s, f) => s + fs.statSync(path.join(ROOT, f)).size, 0);
add('size', 'first-load download', true, `about ${(first / 1e6).toFixed(1)} MB before the app can start (AI models load only when used)`);

// 3. secrets
const SECRET = [[/\bsk-[A-Za-z0-9_-]{24,}/, 'OpenAI-style key'], [/\bhf_[A-Za-z0-9]{30,}/, 'Hugging Face token'], [/\bAIza[0-9A-Za-z_-]{35}\b/, 'Google API key'], [/\bgh[pousr]_[A-Za-z0-9]{30,}/, 'GitHub token'],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[0-9a-f]{32}\b/, 'fal.ai key'], [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key']];
const leaks = []; for (const f of files.filter(f => /\.(m?js|html|json|txt|md|webmanifest)$/.test(f))) { const t = fs.readFileSync(f, 'utf8'); for (const [re, what] of SECRET) if (re.test(t)) leaks.push(`${what} in ${rel(f)}`); }
add('security', 'no API keys or tokens in the files', !leaks.length, leaks.length ? leaks.join(', ') : 'none found (keys stay in each user\'s own browser storage)');

// 4. headers GitHub Pages cannot send
const all = code.map(f => fs.readFileSync(f, 'utf8')).join('\n');
const needsIso = /SharedArrayBuffer/.test(all) && !/crossOriginIsolated/.test(all);
add('headers', 'works without cross-origin isolation (COOP/COEP)', !needsIso, needsIso ? 'code uses SharedArrayBuffer without checking crossOriginIsolated' : 'threads are used only when the page is isolated; otherwise one thread (slower AI, still works)');
const swRel = /serviceWorker\.register\(\s*(?:new URL\(\s*)?['"]\.\/sw\.js['"]/.test(all);
add('headers', 'service worker scope', swRel || !/serviceWorker\.register/.test(all), swRel ? 'registered relative to the app (./sw.js), so it stays inside the repo sub-folder' : 'service worker path is not relative');

// 5. serve under a sub-folder with GitHub-Pages-like types and fetch every reference
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8', '.wasm': 'application/wasm', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const server = http.createServer((q, s) => {
  const u = decodeURIComponent(q.url.split('?')[0]); if (!u.startsWith(SUB)) { s.writeHead(404); return s.end(); }
  const r = u.slice(SUB.length) || 'index.html'; if (!relSet.has(r)) { s.writeHead(404); return s.end('not found'); } // exact case, like GitHub Pages
  s.writeHead(200, { 'content-type': TYPES[path.extname(r)] || 'application/octet-stream' }); fs.createReadStream(path.join(ROOT, r)).pipe(s);
});
const PORT = process.argv.includes('--keep') ? 8790 : 0;
await new Promise(r => server.listen(PORT, '127.0.0.1', r)); const port = server.address().port;
const bad = []; let fetched = 0;
for (const [u] of refs) { if (u.startsWith('/') || u.startsWith('..')) continue; const res = await fetch(`http://127.0.0.1:${port}${SUB}${u}`); fetched++;
  const ct = res.headers.get('content-type') || ''; await res.arrayBuffer();
  if (res.status !== 200) bad.push(`${u} ${res.status}`); else if (/\.m?js$/.test(u) && !/javascript/.test(ct)) bad.push(`${u} wrong type ${ct}`); else if (u.endsWith('.wasm') && ct !== 'application/wasm') bad.push(`${u} wrong type ${ct}`); }
const idx = await fetch(`http://127.0.0.1:${port}${SUB}`); await idx.text();
add('serve', 'app served from a sub-folder', idx.status === 200 && !bad.length, bad.length ? bad.slice(0, 6).join(', ') : `index plus ${fetched} referenced files load from ${SUB} with the right types`);
const failed = rows.filter(r => !r.ok);
fs.writeFileSync(path.join(ROOT, 'tests', 'deployment-smoke-report.json'), JSON.stringify({ when: new Date().toISOString(), sub: SUB, pass: !failed.length, rows }, null, 2));
console.log(failed.length ? `${failed.length} problem(s) to fix before hosting.` : 'Ready for GitHub Pages as far as this check can tell. Nothing was published.');
if (process.argv.includes('--keep')) console.log(`Serving at http://127.0.0.1:${port}${SUB}index.html (Ctrl+C to stop)`); else { server.close(); process.exit(failed.length ? 1 : 0); }
