// NEXORA 3D STUDIO: staging readiness check (roadmap item 1, docs/ROADMAP-8.5.md). Publishes nothing, changes nothing.
//   node tests/staging-check.mjs                     serves this folder locally the way Cloudflare Pages would (it reads _headers)
//   node tests/staging-check.mjs --url https://x/    checks a deployed staging address instead
// It checks the deployment risks from the roadmap that can be measured from outside the browser, and lists the ones that
// can only be confirmed by hand in a real browser on the hosted address (they are reported as MANUAL, never as passed).
// Report: tests/staging-check-report.json
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argUrl = (() => { const i = process.argv.indexOf('--url'); return i > 0 ? process.argv[i + 1] : null; })();
const rows = [];
const add = (risk, name, status, detail) => { rows.push({ risk, name, status, detail }); console.log(`${status.padEnd(6)} [${risk}] ${name}: ${detail}`); };
const ok = (r, n, c, d) => add(r, n, c ? 'PASS' : 'FAIL', d);

// ---------- local server that applies _headers like Cloudflare Pages ----------
function parseHeaders(text) {
  const rules = []; let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, ''); if (!line || line.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(line)) { cur = { pattern: line.trim(), headers: {} }; rules.push(cur); continue; }
    const m = line.trim().match(/^([^:]+):\s*(.*)$/); if (m && cur) cur.headers[m[1].toLowerCase()] = m[2];
  }
  return rules;
}
function matchRule(pattern, p) {
  const re = new RegExp('^' + pattern.split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
  return re.test(p);
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8', '.wasm': 'application/wasm', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8', '.css': 'text/css; charset=utf-8' };
async function startLocal() {
  const rules = fs.existsSync(path.join(ROOT, '_headers')) ? parseHeaders(fs.readFileSync(path.join(ROOT, '_headers'), 'utf8')) : [];
  const server = http.createServer((q, s) => {
    let p = decodeURIComponent(q.url.split('?')[0]); const file = p.endsWith('/') ? p + 'index.html' : p;
    const f = path.join(ROOT, file); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory() || /\/(\.git|tests|node_modules)\//.test(file)) { s.writeHead(404); return s.end('not found'); }
    const h = { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' };
    for (const r of rules) if (matchRule(r.pattern, p)) Object.assign(h, r.headers);
    s.writeHead(200, h); fs.createReadStream(f).pipe(s);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { server, base: `http://127.0.0.1:${server.address().port}/` };
}

const local = !argUrl; let server = null; let base = argUrl;
if (local) ({ server, base } = await startLocal());
if (!base.endsWith('/')) base += '/';
const get = async (u, opt = {}) => { try { const r = await fetch(new URL(u, base), { redirect: opt.redirect || 'follow' }); const body = opt.binary ? Buffer.from(await r.arrayBuffer()) : await r.text(); return { status: r.status, headers: r.headers, body, url: r.url }; } catch (e) { return { status: 0, headers: new Headers(), body: '', error: String(e.message || e) }; } };

// ---------- 0. the address itself ----------
const idx = await get('');
ok('0 address', 'start page loads', idx.status === 200 && /NEXORA/i.test(idx.body), idx.status ? `HTTP ${idx.status}` : idx.error);
if (local) add('0 address', 'HTTPS and http→https redirect', 'MANUAL', 'local run uses http; re-run with --url on the staging address');
else {
  ok('0 address', 'served over HTTPS', base.startsWith('https://'), base);
  const plain = await get(base.replace(/^https:/, 'http:'), { redirect: 'manual' });
  ok('0 address', 'http redirects to https', plain.status >= 300 && plain.status < 400 && /^https:/.test(plain.headers.get('location') || ''), plain.status ? `HTTP ${plain.status} → ${plain.headers.get('location') || 'no redirect'}` : plain.error);
}

// ---------- risk 1: the browser can reach the AI services; the CSP allows exactly what is needed ----------
const csp = idx.headers.get('content-security-policy') || (idx.body.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i) || [])[1] || '';
ok('1 AI reach + CSP', 'page has a Content-Security-Policy', !!csp, csp ? (idx.headers.get('content-security-policy') ? 'from response header' : 'from the page meta tag') : 'none found');
const dir = n => (csp.match(new RegExp(`(?:^|;)\\s*${n}\\s+([^;]+)`)) || [])[1] || '';
const connect = dir('connect-src'); const script = dir('script-src');
const allows = host => connect.split(/\s+/).some(t => t === 'https:' || t === '*' || t === 'https://' + host || (t.startsWith('https://*.') && host.endsWith(t.slice(9))));
ok('1 AI reach + CSP', 'CSP lets the page call Hugging Face (huggingface.co, *.hf.space)', allows('huggingface.co') && allows('x.hf.space'), connect || 'no connect-src');
add('1 AI reach + CSP', 'connect-src is narrow', connect.split(/\s+/).includes('https:') ? 'WARN' : 'PASS', connect.split(/\s+/).includes('https:') ? 'allows any https host (needed today for the user\'s own AI service address and fal.ai results); narrow it when the hosts are fixed' : 'only listed hosts');
ok('1 AI reach + CSP', 'no eval in script-src', !/'unsafe-eval'/.test(script), script || 'no script-src');
ok('1 AI reach + CSP', 'plugins and other sites\' forms blocked', /object-src 'none'/.test(csp) && /form-action 'none'/.test(csp), 'object-src and form-action');
add('1 AI reach + CSP', 'Hugging Face queue works from this origin (CORS)', 'MANUAL', 'open the staging address in Chrome, AI Studio → one photo → a model arrives (tests/live/bench-runner.js)');

// ---------- risk 2: no token in public JavaScript ----------
const swText = (await get('sw.js')).body;
const core = [...new Set([...(swText.match(/const CORE = \[([^\]]+)\]/) || ['', ''])[1].matchAll(/'\.\/([^']*)'/g)].map(m => m[1]).filter(Boolean))];
const extra = ['index.html', 'privacy.html', 'manifest.webmanifest', '_headers'];
const SECRET = [[/\bsk-[A-Za-z0-9_-]{24,}/, 'OpenAI-style key'], [/\bhf_[A-Za-z0-9]{30,}/, 'Hugging Face token'], [/\bAIza[0-9A-Za-z_-]{35}\b/, 'Google API key'], [/\bgh[pousr]_[A-Za-z0-9]{30,}/, 'GitHub token'], [/\bsk-ant-[A-Za-z0-9_-]{20,}/, 'Anthropic key'], [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key']];
const leaks = []; let scanned = 0; const missing = [];
for (const f of [...core, ...extra]) {
  const r = await get(f); if (r.status !== 200) { if (f !== '_headers') missing.push(`${f} ${r.status}`); continue; } scanned++;
  for (const [re, what] of SECRET) if (re.test(r.body)) leaks.push(`${what} in ${f}`);
}
ok('2 no tokens', 'no keys or tokens in any served file', !leaks.length, leaks.length ? leaks.join(', ') : `${scanned} served files scanned`);
ok('2 no tokens', 'every file the offline helper keeps is served', !missing.length, missing.length ? missing.join(', ') : `${core.length} files`);
if (!local) { const h = await get('_headers'); ok('2 no tokens', '_headers itself is not public', h.status !== 200, `HTTP ${h.status}`); }

// ---------- risk 3: buyers see where their photo goes, before upload ----------
const appMin = (await get('app.min.js')).body;
ok('3 disclosure', 'AI Studio warns that photos go to public third-party Spaces', /sent to public Hugging Face Spaces run by third parties/.test(appMin) && /not private processing/.test(appMin), 'text found in app.min.js');
const priv = await get('privacy.html');
ok('3 disclosure', 'privacy page is served', priv.status === 200, `HTTP ${priv.status}`);
ok('3 disclosure', 'privacy page is linked from the app', /href="\.\/privacy\.html"/.test(idx.body), 'footer link in index.html');
const needs = [['Hugging Face', /Hugging Face/], ['what stays on the device', /IndexedDB|localStorage/], ['how to delete', /delete/i], ['third-party loads', /jsDelivr/i], ['not private', /not private processing/i]];
const lacking = needs.filter(([, re]) => !re.test(priv.body)).map(([n]) => n);
ok('3 disclosure', 'privacy page covers data kept, data sent, third parties, deletion', !lacking.length, lacking.length ? 'missing: ' + lacking.join(', ') : 'all five topics present');

// ---------- risk 4: honest quota messages ----------
const quotaHonest = /free GPU time|quota/i.test(appMin) && !/almost done|99%/i.test(appMin.match(/quota[^'"`]{0,200}/i)?.[0] || '');
ok('4 quota', 'quota wording exists and promises no fake progress', quotaHonest, 'checked in app.min.js; full test: node tests/quota-message.mjs');
add('4 quota', 'quota message on the hosted site', 'MANUAL', 'use up the free quota once from the staging address and screenshot the message');

// ---------- risk 5: licences shown ----------
ok('5 licences', 'Stability Community Licence and Hunyuan territory limit shown', /Stability/i.test(appMin) && /EU, the UK or South Korea/.test(appMin), 'text found in app.min.js');
ok('5 licences', 'third-party licence file is served', (await get('THIRD_PARTY_LICENSES.txt')).status === 200, 'THIRD_PARTY_LICENSES.txt');

// ---------- risk 6: saving, export and the offline helper under HTTPS ----------
const sw = await get('sw.js');
ok('6 offline + types', 'service worker served as JavaScript', sw.status === 200 && /javascript/.test(sw.headers.get('content-type') || ''), sw.headers.get('content-type') || String(sw.status));
const swCache = sw.headers.get('cache-control') || '';
ok('6 offline + types', 'service worker is not cached long (updates reach buyers)', !/max-age=(?!0\b)\d+/.test(swCache) || /no-cache|no-store/.test(swCache), swCache || 'no cache-control header (browsers re-check sw.js at least daily)');
const wasm = await get('manifold.wasm', { binary: true });
ok('6 offline + types', 'WebAssembly served as application/wasm', wasm.status === 200 && (wasm.headers.get('content-type') || '').startsWith('application/wasm'), wasm.headers.get('content-type') || String(wasm.status));
const man = await get('manifest.webmanifest');
ok('6 offline + types', 'app manifest is valid JSON', man.status === 200 && (() => { try { return !!JSON.parse(man.body).name; } catch { return false; } })(), `HTTP ${man.status}`);
add('6 offline + types', 'save, export STL/3MF and offline reload on the hosted HTTPS address', 'MANUAL', 'make a box, Export, reload with the network off, the project is still there');

// ---------- extra: security headers (Cloudflare _headers) ----------
const want = { 'x-content-type-options': /nosniff/i, 'referrer-policy': /strict-origin|no-referrer/i, 'permissions-policy': /geolocation=\(\)/ };
for (const [h, re] of Object.entries(want)) ok('extra headers', h, re.test(idx.headers.get(h) || ''), idx.headers.get(h) || 'missing (set in _headers; GitHub Pages cannot send it)');

// ---------- risk 7: rollback ----------
add('7 rollback', 'roll back to the previous deployment once', 'MANUAL', 'Cloudflare Pages → Deployments → previous → Rollback; the old version opens; roll forward again');

if (server) server.close();
const fails = rows.filter(r => r.status === 'FAIL'), manual = rows.filter(r => r.status === 'MANUAL'), warns = rows.filter(r => r.status === 'WARN');
fs.writeFileSync(path.join(ROOT, 'tests', 'staging-check-report.json'), JSON.stringify({ when: new Date().toISOString(), target: local ? 'local (Cloudflare _headers emulated)' : base, pass: !fails.length, counts: { pass: rows.length - fails.length - manual.length - warns.length, fail: fails.length, warn: warns.length, manual: manual.length }, rows }, null, 2));
console.log(`\n${rows.length - fails.length - manual.length - warns.length} pass, ${fails.length} fail, ${warns.length} warn, ${manual.length} to check by hand on the hosted address. Nothing was published.`);
process.exit(fails.length ? 1 : 0);
