// NEXORA 3D STUDIO regression tests (v17j.2). Run from the project folder:  node tests/run-tests.mjs
// Needs Node 18 or newer. If PrusaSlicer is installed (prusa-slicer on the PATH), the exported files are also sliced.
// Writes tests/report.json and tests/report.html. Exit code 1 if any test fails.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = f => import(path.join(ROOT, f));
const core = await imp('core.js');
const PR = await imp('nx-print.js');
const W = await imp('nx-design-worker.js');
const { default: Module } = await imp('manifold.js');
const { default: b64 } = await imp('manifold-wasm.js');

const rows = [];
async function test(group, name, fn) {
  const t0 = performance.now(); let pass = false, detail = '';
  try { const r = await fn(); pass = r === true || (r && r.pass === true); detail = typeof r === 'object' && r ? (r.detail ?? '') : ''; }
  catch (e) { detail = 'threw: ' + (e?.message || e); }
  rows.push({ group, name, pass, detail: String(detail).slice(0, 400), ms: Math.round(performance.now() - t0) });
}

// ---------- 1. design scripts: the locked helper ----------
const SI = setInterval, CI = clearInterval; // lockdown removes timers from scripts; the test runner keeps its own handle
const keepAlive = SI(() => { }, 1 << 30);
await W.handle({ type: 'ping', id: 0 });
const left = W.lockdown(globalThis);
const run = code => W.handle({ type: 'run', id: 1, code, P: {} });
const mustRun = code => async () => { const r = await run(code); return { pass: r.type !== 'error' && r.whole?.idx?.length > 0, detail: r.type === 'error' ? r.message : (r.whole.idx.length / 3) + ' triangles' }; };
const mustStop = code => async () => { const r = await run(code); return { pass: r.type === 'error', detail: r.message || 'it ran' }; };
await test('sandbox', 'lockdown leaves nothing behind', () => ({ pass: left.length === 0, detail: JSON.stringify(left) }));
await test('sandbox', 'cube runs', mustRun('return lib.M.cube([10,10,10],true);'));
await test('sandbox', 'warp runs (needs WebAssembly)', mustRun('return lib.M.cube([10,10,10],true).warp(v=>{v[2]+=v[0]*0.1;});'));
await test('sandbox', 'import() stopped', mustStop("import('https://evil.example/x.js'); return lib.M.cube([1,1,1]);"));
await test('sandbox', 'import.meta stopped', mustStop('const u = import.meta.url; return lib.M.cube([1,1,1]);'));
await test('sandbox', 'static import stopped', mustStop("import x from 'y';\nreturn lib.M.cube([1,1,1]);"));
await test('sandbox', 'import() in nested template ${} stopped', mustStop("const s = `a ${`b ${import('x')}`}`; return lib.M.cube([1,1,1]);"));
await test('sandbox', 'import() hidden in arrow function stopped', mustStop("const f = () => [1, { a: import('x') }]; return lib.M.cube([1,1,1]);"));
await test('sandbox', 'function constructor stopped', mustStop("const F = (function(){}).constructor; F('return 1')(); return lib.M.cube([1,1,1]);"));
await test('sandbox', 'async function constructor stopped', mustStop("const F = Object.getPrototypeOf(async function(){}).constructor; F('return 1'); return lib.M.cube([1,1,1]);"));
await test('sandbox', 'generator constructor stopped', mustStop("const F = Object.getPrototypeOf(function*(){}).constructor; F('return 1'); return lib.M.cube([1,1,1]);"));
await test('sandbox', 'eval stopped', mustStop("eval('1'); return lib.M.cube([1,1,1]);"));
await test('sandbox', 'Function stopped', mustStop("Function('return 1'); return lib.M.cube([1,1,1]);"));
await test('sandbox', 'fetch stopped', mustStop("fetch('https://x'); return lib.M.cube([1,1,1]);"));
await test('sandbox', 'XMLHttpRequest stopped', mustStop("new XMLHttpRequest(); return lib.M.cube([1,1,1]);"));
await test('sandbox', 'importScripts stopped', mustStop("importScripts('https://x'); return lib.M.cube([1,1,1]);"));
await test('parser', 'word import( in a string is fine', mustRun("const label = 'please import( this'; return lib.M.cube([2,2,2]);"));
await test('parser', 'import( in template text is fine', mustRun("const s = `import( is only text here`; return lib.M.cube([2,2,2]);"));
await test('parser', 'escaped quotes in strings are fine', mustRun("const s = 'it\\'s \"import(\" text'; return lib.M.cube([2,2,2]);"));
await test('parser', 'regular expression with import( is fine', mustRun('const re = /import\\(/; return lib.M.cube([2,2,2]);'));
await test('parser', 'import( in a comment is fine', mustRun("// import('x')\n/* import('y') */\nreturn lib.M.cube([2,2,2]);"));
await test('parser', 'a script with a mistake is refused with a clear message', async () => { const r = await run('return (;'); return { pass: r.type === 'error' && /mistake/.test(r.message), detail: r.message }; });
await test('parser', 'all built-in presets pass the check', async () => {
  const P = await imp('presets.js'); let n = 0; const bad = [];
  const scan = o => { if (typeof o === 'string' && /return\s/.test(o) && /lib\./.test(o)) { n++; try { core.checkScript(o); } catch (e) { bad.push(e.message); } } else if (o && typeof o === 'object') for (const k in o) scan(o[k]); };
  for (const k in P) scan(P[k]);
  return { pass: n > 0 && !bad.length, detail: n + ' presets, ' + bad.length + ' refused' };
});

// ---------- 2. mesh checks ----------
const solid = async code => (await run(code)).whole;
const cube = await solid('return lib.M.cube([20,20,20],true);');
const tri = (pos, idx) => ({ pos: Float32Array.from(pos), idx: Uint32Array.from(idx) });
await test('mesh', 'clean cube passes', () => ({ pass: core.meshCheck(cube).ok, detail: JSON.stringify(core.meshCheck(cube)) }));
await test('mesh', 'NaN refused on export', () => { try { core.toSTL(tri([0, 0, NaN, 1, 0, 0, 0, 1, 0], [0, 1, 2])); return false; } catch (e) { return { pass: true, detail: e.message }; } });
await test('mesh', 'Infinity refused on export', () => { try { core.to3MF(tri([0, 0, Infinity, 1, 0, 0, 0, 1, 0], [0, 1, 2])); return false; } catch (e) { return { pass: true, detail: e.message }; } });
await test('mesh', 'index out of range refused', () => { try { core.toSTL(tri([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 7])); return false; } catch (e) { return { pass: true, detail: e.message }; } });
await test('mesh', 'broken coordinate list refused', () => { try { core.toSTL({ pos: new Float32Array(8), idx: Uint32Array.from([0, 1, 2]) }); return false; } catch (e) { return { pass: true, detail: e.message }; } });
await test('mesh', 'open triangle reported', () => { const r = core.meshCheck(tri([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2])); return { pass: r.openEdges === 3 && !r.ok && /not fully closed/.test(core.exportWarning(tri([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2]))), detail: JSON.stringify(r) }; });
await test('mesh', 'flipped triangle found', () => { const f = { pos: cube.pos, idx: Uint32Array.from(cube.idx) }; [f.idx[0], f.idx[1]] = [f.idx[1], f.idx[0]]; const r = core.meshCheck(f); return { pass: r.flipped > 0 && !r.ok, detail: 'flipped edges ' + r.flipped }; });
await test('mesh', 'collapsed triangle left out of the STL', () => { const c = { pos: cube.pos, idx: Uint32Array.from([...cube.idx, 0, 0, 1]) }; const n = new DataView(core.toSTL(c).buffer).getUint32(80, true); return { pass: n === cube.idx.length / 3, detail: n + ' triangles written' }; });
await test('mesh', 'duplicate triangle found', () => { const d = { pos: cube.pos, idx: Uint32Array.from([...cube.idx, cube.idx[0], cube.idx[1], cube.idx[2]]) }; const r = core.meshCheck(d); return { pass: r.duplicateFaces === 1 && !r.ok, detail: JSON.stringify(r) }; });
await test('mesh', 'flat (zero-area) triangle found, size-aware', () => { const big = tri([0, 0, 0, 1000, 0, 0, 2000, 0, 0, 0, 1000, 0], [0, 1, 2, 0, 1, 3]); const r = core.meshCheck(big); return { pass: r.degenerate === 1, detail: JSON.stringify(r) }; });
await test('mesh', 'two separate pieces counted', async () => { const m = await solid('return lib.M.union([lib.M.cube([5,5,5]), lib.M.cube([5,5,5]).translate([20,0,0])]);'); const r = core.meshCheck(m); return { pass: r.components === 2 && r.ok, detail: JSON.stringify(r) }; });
await test('mesh', 'several files: the one with an open edge is named', () => { const w = core.exportWarnings([{ name: 'good.stl', mesh: cube }, { name: 'open.stl', mesh: tri([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2]) }]); return { pass: /1 of 2/.test(w) && /open\.stl/.test(w) && !/good\.stl/.test(w), detail: w }; });
await test('mesh', 'painted 3MF refuses broken numbers', () => { try { core.paint3MF({ pos: Float32Array.from([0, 0, NaN, 1, 0, 0, 0, 1, 0]), idx: Uint32Array.from([0, 1, 2]), tri: new Uint8Array(1), colors: ['#ff0000'] }); return false; } catch (e) { return { pass: true, detail: e.message }; } });
await test('mesh', 'plate 3MF refuses a bad index', () => { try { core.plate3MF([{ name: 'a', color: '#ff0000', mesh: tri([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 9]) }]); return false; } catch (e) { return { pass: true, detail: e.message }; } });
for (const [n, c] of [['union', 'return lib.M.union([lib.M.sphere(5,64), lib.M.cube([6,6,6]).translate([3,0,0])]);'],
  ['subtract', 'return lib.M.cube([20,20,5]).subtract(lib.M.cylinder(10,3,3,64).translate([10,10,-2]));'],
  ['intersect', 'return lib.M.cube([10,10,10],true).intersect(lib.M.sphere(6.5,64));'],
  ['hull', 'return lib.M.hull([lib.M.sphere(3,32), lib.M.sphere(2,32).translate([10,0,0])]);']]) {
  await test('boolean', n + ' gives a clean closed solid', async () => { const r = core.meshCheck(await solid(c)); return { pass: r.ok, detail: JSON.stringify(r) }; });
}

// ---------- 3. files read back ----------
function readSTL(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); const n = dv.getUint32(80, true);
  if (u8.byteLength !== 84 + n * 50) throw new Error('STL size does not match its triangle count');
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let t = 0; t < n; t++) for (let v = 0; v < 3; v++) for (let k = 0; k < 3; k++) { const x = dv.getFloat32(84 + t * 50 + 12 + v * 12 + k * 4, true); if (!Number.isFinite(x)) throw new Error('bad number in STL'); lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); }
  return { n, size: hi.map((v, k) => v - lo[k]) };
}
function unzip(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); const out = {}; let o = 0;
  while (o + 30 <= u8.length && dv.getUint32(o, true) === 0x04034b50) {
    const method = dv.getUint16(o + 8, true), csize = dv.getUint32(o + 18, true), nl = dv.getUint16(o + 26, true), xl = dv.getUint16(o + 28, true);
    const name = new TextDecoder().decode(u8.subarray(o + 30, o + 30 + nl)); const data = u8.subarray(o + 30 + nl + xl, o + 30 + nl + xl + csize);
    out[name] = method === 0 ? data : method === 8 ? zlib.inflateRawSync(data) : null; o += 30 + nl + xl + csize;
  }
  return out;
}
const sizeOf = m => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < m.pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], m.pos[i + k]); hi[k] = Math.max(hi[k], m.pos[i + k]); } return hi.map((v, k) => v - lo[k]); };
const sample = await solid('return lib.M.cube([30,20,10]).subtract(lib.M.cylinder(12,4,4,48).translate([15,10,-1]));');
const stl = core.toSTL(sample, 'sample'); const mf = core.to3MF(sample, 'sample');
// v17k.2 Gate 3: an export is only called saved after the file reads back the same
await test('export', '100 STL + 100 3MF exports in a row: every file reads back, none empty', () => {
  let bad = 0, empty = 0;
  for (let i = 0; i < 100; i++) {
    const a = core.toSTL(sample, 'sample'), b = core.to3MF(sample, 'sample');
    if (!a.length || !b.length) empty++;
    const r = core.readSTL(a), z = core.readZip(b);
    if (!r.tris || !z['3D/3dmodel.model'] || !z['[Content_Types].xml']) bad++;
  }
  return { pass: bad === 0 && empty === 0, detail: `200 files, ${empty} empty, ${bad} did not read back` };
});
await test('export', 'a broken STL is caught by the read-back', () => {
  const a = core.toSTL(sample, 'sample'); const cut = a.slice(0, a.length - 50); const nan = a.slice(); new DataView(nan.buffer).setFloat32(84 + 12, NaN, true);
  let n = 0; for (const f of [cut, nan, new Uint8Array(0)]) { try { core.readSTL(f); } catch { n++; } }
  return { pass: n === 3, detail: n + ' of 3 broken files refused (cut short, NaN corner, empty)' };
});
await test('export', 'a broken zip is caught by the read-back', () => {
  const b = core.to3MF(sample, 'sample'); let n = 0;
  for (const f of [b.slice(0, b.length - 30), b.slice(0, 200)]) { try { core.readZip(f); } catch { n++; } }
  return { pass: n === 2, detail: n + ' of 2 cut-short packages refused' };
});
await test('export', 'a failed export leaves the mesh unchanged', () => {
  const m = { pos: Float32Array.from(sample.pos), idx: Uint32Array.from(sample.idx) }; const bad = { pos: Float32Array.from([0, 0, NaN, 1, 0, 0, 0, 1, 0]), idx: Uint32Array.from([0, 1, 2]) };
  try { core.toSTL(bad); } catch {} try { core.to3MF(bad); } catch {}
  core.toSTL(m); const same = m.pos.every((v, i) => v === sample.pos[i]) && m.idx.length === sample.idx.length;
  return { pass: same, detail: same ? 'source mesh untouched' : 'source mesh changed' };
});
await test('files', 'STL reads back with the same triangles and size', () => { const r = readSTL(stl); const s = sizeOf(sample); return { pass: r.n === sample.idx.length / 3 && r.size.every((v, k) => Math.abs(v - s[k]) < 1e-3), detail: r.n + ' triangles, ' + r.size.map(v => v.toFixed(2)).join(' x ') + ' mm' }; });
await test('files', 'STL header says NEXORA', () => new TextDecoder().decode(stl.subarray(0, 20)).startsWith('NEXORA'));
await test('files', '3MF package has its three parts', () => { const z = unzip(mf); return { pass: !!(z['[Content_Types].xml'] && z['_rels/.rels'] && z['3D/3dmodel.model']), detail: Object.keys(z).join(', ') }; });
await test('files', '3MF model: millimetres, counts match, indices in range, mesh still clean after rounding', () => {
  const x = new TextDecoder().decode(unzip(mf)['3D/3dmodel.model']);
  const vs = [...x.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g)].map(m => [+m[1], +m[2], +m[3]]);
  const ts = [...x.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"\/>/g)].map(m => [+m[1], +m[2], +m[3]]);
  const r = core.meshCheck({ pos: Float32Array.from(vs.flat()), idx: Uint32Array.from(ts.flat()) });
  return { pass: /unit="millimeter"/.test(x) && /NEXORA 3D Studio/.test(x) && vs.length === sample.pos.length / 3 && ts.length === sample.idx.length / 3 && r.ok, detail: vs.length + ' corners, ' + ts.length + ' triangles, check ' + (r.ok ? 'clean' : JSON.stringify(r)) };
});

// ---------- 4. a real slicer (only where PrusaSlicer is installed) ----------
let slicer = null; try { execFileSync('prusa-slicer', ['--help'], { stdio: 'ignore' }); slicer = 'prusa-slicer'; } catch { }
if (slicer) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexora-')); const ini = path.join(ROOT, 'tests', 'prusa-test.ini');
  fs.writeFileSync(path.join(dir, 'sample.stl'), stl); fs.writeFileSync(path.join(dir, 'sample.3mf'), mf);
  for (const f of ['sample.stl', 'sample.3mf']) {
    await test('slicer', 'PrusaSlicer reads ' + f + ' as one closed solid of the right size', () => {
      const info = execFileSync(slicer, ['--info', path.join(dir, f)], { encoding: 'utf8' });
      const size = info.match(/size_x = ([\d.]+)\s+size_y = ([\d.]+)\s+size_z = ([\d.]+)/); const manifold = /manifold = yes/.test(info);
      const want = sizeOf(sample); const got = size ? size.slice(1).map(Number) : [];
      return { pass: manifold && got.length === 3 && got.every((v, k) => Math.abs(v - want[k]) < 0.01), detail: (manifold ? 'manifold' : 'NOT manifold') + ', ' + got.join(' x ') + ' mm' };
    });
    await test('slicer', 'PrusaSlicer slices ' + f + ' to G-code', () => {
      const g = path.join(dir, f + '.gcode'); const log = execFileSync(slicer, ['--load', ini, '--export-gcode', '--output', g, path.join(dir, f)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      const ok = fs.existsSync(g) && fs.statSync(g).size > 1000; const warn = /warning/i.test(log);
      return { pass: ok && !warn, detail: ok ? (fs.statSync(g).size / 1024).toFixed(0) + ' KB G-code' + (warn ? ', with warnings' : '') : 'no G-code' };
    });
  }
} else rows.push({ group: 'slicer', name: 'PrusaSlicer not installed: slicer tests skipped', pass: true, detail: 'skipped', ms: 0, skipped: true });

// ---------- 5. remesh: memory and shape ----------
let wmem = null; const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
const wasm = await Module({ instantiateWasm(imports, recv) { WebAssembly.instantiate(bin, imports).then(r => { wmem = Object.values(r.instance.exports).find(v => v instanceof WebAssembly.Memory); recv(r.instance, r.module); }); return {}; } });
wasm.setup();
const heap = () => wmem.buffer.byteLength;
const tracker = core.installTracker(wasm);
// every solid the engine makes during fn is listed; whatever is still alive afterwards was leaked
const leaks = fn => { tracker.start(); try { fn(); } catch { } return tracker.free(); };
const meshOf = m => core.meshArrays(m);
// ---------- multi-colour: real characters built by the app's own template and geometry code ----------
{
  const S = await imp('nx-scene.js'); const { makeGeom } = await imp('nx-geom.js');
  const libM = core.makeLib(wasm, { text: () => { throw new Error('no text in tests'); } });
  const G = makeGeom(wasm, libM, { design: (code, P, part) => core.runCode(code, P, libM, part) });
  const opt = { flatCut: 1.5, height: 0, maxTris: 2e6 };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexora-mc-'));
  for (const sp of ['panda', 'bear', 'fox']) {
    const project = S.newProject(sp); S.buildTemplate(project, 'character', { species: sp, ...(S.SPECIES_COLORS?.[sp] || {}) });
    let parts = [];
    await test('multicolour', sp + ': every colour part is a clean closed solid', () => {
      parts = G.colourParts(project, opt).map(p => ({ color: p.color, mesh: core.meshArrays(p.m) }));
      const bad = parts.filter(p => !core.meshCheck(p.mesh).ok);
      return { pass: parts.length >= 2 && !bad.length, detail: parts.length + ' colours' + (bad.length ? ', not clean: ' + bad.map(b => b.color).join(' ') : '') };
    });
    let ps = null;
    await test('multicolour', sp + ': painted solid is one clean piece with every colour on it', () => {
      ps = G.paintedSolid(project, opt); const r = core.meshCheck(ps); const used = new Set(ps.tri);
      return { pass: r.ok && r.components === 1 && used.size === ps.colors.length, detail: `${r.components} piece(s), ${used.size}/${ps.colors.length} colours used, ${ps.slivers} empty slivers dropped` };
    });
    if (slicer && ps) {
      const f3 = path.join(dir, sp + '-paint.3mf'); fs.writeFileSync(f3, core.zip(core.paint3MF(ps, { title: sp }).files));
      await test('multicolour', sp + ': PrusaSlicer reads the painted 3MF as one manifold part', () => {
        const info = execFileSync(slicer, ['--info', f3], { encoding: 'utf8' });
        return { pass: /manifold = yes/.test(info) && /number_of_parts =\s+1\b/.test(info), detail: (info.match(/number_of_parts =\s+\d+/) || ['?'])[0] };
      });
      await test('multicolour', sp + ': sliced with ' + ps.colors.length + ' filaments, the G-code uses every colour', () => {
        const g = f3 + '.gcode'; execFileSync(slicer, ['--load', path.join(ROOT, 'tests', 'prusa-multicolour.ini'), '--export-gcode', '--output', g, f3], { stdio: 'ignore' });
        const tools = new Set((fs.readFileSync(g, 'utf8').match(/^T\d+/gm) || []));
        return { pass: tools.size === ps.colors.length, detail: 'filaments used: ' + [...tools].sort().join(' ') + ' (wipe tower off)' };
      });
      await test('multicolour', sp + ': slices with the wipe tower on (used to crash PrusaSlicer 2.7 with 7 colours)', () => {
        const g = f3 + '.wipe.gcode'; let code = 0; try { execFileSync(slicer, ['--load', path.join(ROOT, 'tests', 'prusa-multicolour-wipe.ini'), '--export-gcode', '--output', g, f3], { stdio: 'ignore' }); } catch (e) { code = e.status ?? -1; }
        const tools = fs.existsSync(g) ? new Set((fs.readFileSync(g, 'utf8').match(/^T\d+/gm) || [])) : new Set();
        return { pass: code === 0 && tools.size === ps.colors.length, detail: 'exit ' + code + ', filaments used: ' + [...tools].sort().join(' ') };
      });
      await test('multicolour', sp + ': PrusaSlicer reads every per-colour STL as manifold', () => {
        const files = parts.map((p, i) => { const f = path.join(dir, `${sp}-${i + 1}.stl`); fs.writeFileSync(f, core.toSTL(p.mesh)); return f; });
        const bad = files.filter(f => !/manifold = yes/.test(execFileSync(slicer, ['--info', f], { encoding: 'utf8' })));
        return { pass: !bad.length, detail: files.length + ' files, ' + bad.length + ' not manifold' };
      });
    }
  }
  await test('remesh', 'volume report is honest for overlapping parts (panda, 27 parts)', () => {
    const project = S.newProject('v'); S.buildTemplate(project, 'character', { species: 'panda', ...(S.SPECIES_COLORS?.panda || {}) });
    const it = G.printSolid(project, { flatCut: 0, height: 0, maxTris: 2e6 }); const truth = it.solid.volume();
    const P = [], I = []; let off = 0; for (const x of it.items) { const m = core.meshArrays(x.m); P.push(...m.pos); for (const i of m.idx) I.push(i + off); off += m.pos.length / 3; }
    const r = PR.voxelRemesh(wasm, Float32Array.from(P), Uint32Array.from(I), { cell: 1 });
    const errBefore = Math.abs(r.check.volumeIn - truth) / truth * 100, errAfter = Math.abs(r.volume - truth) / truth * 100;
    return { pass: errBefore < 2 && errAfter < 2 && Math.abs(r.check.volumeChangePct) < 2, detail: `true ${truth.toFixed(0)} mm³, reported before ${r.check.volumeIn.toFixed(0)}, after ${r.volume.toFixed(0)} (${r.check.volumeChangePct}%)` };
  });
}
await test('mesh', 'wall check still catches a real 0.6 mm wall', () => { const cup = wasm.Manifold.cylinder(30, 20, 20, 96).subtract(wasm.Manifold.cylinder(30, 19.4, 19.4, 96).translate([0, 0, 2])); const r = core.wallCheck(cup, 1.2); return { pass: r.thin > 0 && r.veryThin > 0, detail: JSON.stringify(r) }; });
await test('mesh', 'a pointed tip is not called a thin wall, a 2 mm wall passes', () => { const cone = wasm.Manifold.cylinder(20, 8, 0, 64); const cup = wasm.Manifold.cylinder(30, 20, 20, 96).subtract(wasm.Manifold.cylinder(30, 18, 18, 96).translate([0, 0, 2])); const a = core.wallCheck(cone, 1.2), b = core.wallCheck(cup, 1.2); return { pass: a.thin === 0 && a.tips > 0 && b.thin === 0, detail: 'cone ' + JSON.stringify(a) + ', cup ' + JSON.stringify(b) }; });
await test('mesh', 'sliver triangle repaired without opening the mesh', () => {
  const m = core.meshArrays(wasm.Manifold.cube([10, 10, 10])); const pos = Array.from(m.pos), idx = Array.from(m.idx);
  // split one edge of one triangle with a new corner in its middle and make a zero-area sliver there
  const [a, b, c] = idx.slice(0, 3); const mid = pos.length / 3; for (let k = 0; k < 3; k++) pos.push((pos[a * 3 + k] + pos[b * 3 + k]) / 2);
  idx.splice(0, 3, a, mid, c, mid, b, c); idx.push(a, b, mid);
  const bad = { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) }; const before = core.meshCheck(bad);
  const fx = core.fixSlivers(bad.pos, bad.idx); const after = core.meshCheck({ pos: bad.pos, idx: fx.idx });
  return { pass: before.degenerate === 1 && fx.fixed === 1 && after.ok, detail: 'before ' + JSON.stringify(before) + ' after ' + JSON.stringify(after) };
});
await test('remesh', 'leak detector catches a solid left alive', () => { const n = leaks(() => wasm.Manifold.cube([1, 1, 1])); return { pass: n === 1, detail: n + ' caught' }; });
const single = meshOf(wasm.Manifold.sphere(10, 64)), multi = meshOf(wasm.Manifold.union([wasm.Manifold.cube([10, 10, 10]), wasm.Manifold.cube([10, 10, 10]).translate([20, 0, 0])]));
for (const [label, m] of [['one piece', single], ['two pieces', multi]]) {
  await test('remesh', 'remesh 100 times without memory growth (' + label + ')', () => {
    let left = 0; for (let i = 0; i < 10; i++) left += leaks(() => PR.voxelRemesh(wasm, m.pos, m.idx, { cell: 1, simplify: 0.05 }));
    const h0 = heap(); for (let i = 0; i < 90; i++) left += leaks(() => PR.voxelRemesh(wasm, m.pos, m.idx, { cell: 1, simplify: 0.05 })); const h1 = heap();
    return { pass: left === 0 && h1 <= h0, detail: left + ' solids left alive after 100 runs; engine memory ' + (h0 / 1048576).toFixed(1) + ' MB after 10 runs, ' + (h1 / 1048576).toFixed(1) + ' MB after 100' };
  });
}
await test('remesh', 'shape report: size within 1 cell, volume within 5%', () => {
  const r = PR.voxelRemesh(wasm, single.pos, single.idx, { cell: 0.5 }); const c = r.check;
  return { pass: c.sizeOut.every((v, k) => Math.abs(v - c.sizeIn[k]) <= r.cell) && Math.abs(c.volumeChangePct) < 5 && core.meshCheck(r).ok, detail: PR.remeshSummary(c) };
});
await test('remesh', 'thin detail loss is reported', () => {
  const thin = meshOf(wasm.Manifold.union([wasm.Manifold.cube([20, 20, 20]), wasm.Manifold.cube([0.3, 0.3, 8]).translate([10, 10, 20])]));
  const r = PR.voxelRemesh(wasm, thin.pos, thin.idx, { cell: 1 }); return { pass: r.check.lostDetail === true, detail: PR.remeshSummary(r.check) };
});
await test('remesh', 'a failure still frees memory', () => {
  let left = 0, errs = 0; for (let i = 0; i < 20; i++) left += leaks(() => { try { PR.voxelRemesh(wasm, Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]), Uint32Array.from([0, 1, 2]), { cell: 0.1 }); } catch (e) { errs++; throw e; } });
  return { pass: left === 0 && errs === 20, detail: errs + ' refused as expected, ' + left + ' solids left alive' };
});
CI(keepAlive);

// ---------- report ----------
const failed = rows.filter(r => !r.pass);
const report = { app: 'NEXORA 3D STUDIO', version: 'v17k', when: new Date().toISOString(), node: process.version, total: rows.length, passed: rows.length - failed.length, failed: failed.length, rows };
fs.writeFileSync(path.join(ROOT, 'tests', 'report.json'), JSON.stringify(report, null, 2));
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
fs.writeFileSync(path.join(ROOT, 'tests', 'report.html'), `<!DOCTYPE html><meta charset="utf-8"><title>NEXORA tests</title>
<style>body{font:14px system-ui;margin:24px;max-width:1100px}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:6px 8px;text-align:left;vertical-align:top}.p{color:#0a7a3d;font-weight:600}.f{color:#c0262d;font-weight:600}td.d{color:#555;font-size:12px}</style>
<h1>NEXORA 3D STUDIO ${report.version}: ${report.passed} of ${report.total} tests passed</h1><p>${esc(report.when)} · Node ${esc(report.node)}</p>
<table><tr><th>Area</th><th>Test</th><th>Result</th><th>Details</th><th>ms</th></tr>${rows.map(r => `<tr><td>${esc(r.group)}</td><td>${esc(r.name)}</td><td class="${r.pass ? 'p' : 'f'}">${r.skipped ? 'SKIP' : r.pass ? 'PASS' : 'FAIL'}</td><td class="d">${esc(r.detail)}</td><td>${r.ms}</td></tr>`).join('')}</table>`);
for (const r of rows) console.log((r.skipped ? 'SKIP' : r.pass ? 'PASS' : 'FAIL') + '  [' + r.group + '] ' + r.name + (r.pass ? '' : '  -> ' + r.detail));
console.log(`\n${report.passed}/${report.total} passed. Report: tests/report.html`);
process.exitCode = failed.length ? 1 : 0;
