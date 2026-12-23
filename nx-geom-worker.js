// NEXORA 3D STUDIO version 10: a helper that runs the heavy print check away from the page, so the
// screen keeps moving while big models are merged and checked. It has its own copy of the 3D engine;
// when that copy grows big the page simply closes this helper and starts a fresh one, which hands all
// of its memory back. It only reads the project it is sent and sends results back. No network, no storage.
import Module from './manifold.js';
import wasmB64 from './manifold-wasm.js';
import * as core from './core.js';
import { makeGeom } from './nx-geom.js';
import { solidFromResult } from './nx-sandbox.js';

let wasm = null, T = null, G = null, mem = null, designs = {};
const MAIN_ONLY = 'NX_MAIN_ONLY';
async function boot() {
  if (G) return;
  const bin = Uint8Array.from(atob(wasmB64), c => c.charCodeAt(0));
  wasm = await Module({
    wasmBinary: bin.buffer,
    instantiateWasm(imports, receive) {
      WebAssembly.instantiate(bin, imports).then(r => { mem = Object.values(r.instance.exports).find(v => v instanceof WebAssembly.Memory) || Object.values(imports.env || {}).find(v => v instanceof WebAssembly.Memory) || null; receive(r.instance, r.module); }, e => self.postMessage({ type: 'error', message: String(e?.message || e) }));
      return {};
    },
  });
  wasm.setup(); T = core.installTracker(wasm);
  // letters need the page's fonts, which a helper cannot see: projects with 3D text are checked on the page
  const lib = core.makeLib(wasm, { text: () => { throw new Error(MAIN_ONLY); } });
  // v17h: this helper never runs design scripts either; the page sends the finished design meshes with the job
  G = makeGeom(wasm, lib, { design: (code, P, part) => { const r = designs[core.designKey(code, P)]; if (!r) throw new Error(MAIN_ONLY); return solidFromResult(wasm, r, part); } });
}
const mb = () => (mem ? mem.buffer.byteLength / 1048576 : 0);

export async function handle(d) {
  if (d.type === 'ping') return { type: 'pong', id: d.id };
  if (d.type === 'print') {
    await boot();
    designs = d.designs && typeof d.designs === 'object' ? d.designs : {};
    T.start();
    try {
      const { solid, skipped, pinches } = G.printSolid(d.project, d.opts);
      if (skipped.some(s => String(s.reason).includes(MAIN_ONLY) || String(s.reason).includes('page fonts'))) return { type: 'main-only', id: d.id };
      const mesh = core.meshArrays(solid);
      const report = core.analyse(mesh, { bed: d.bed, wall: core.wallCheck(solid, 1.2) });
      return { type: 'print', id: d.id, mesh, report, skipped, pinches, mb: mb() };
    } catch (e) {
      const m = String(e?.message || e);
      if (m.includes(MAIN_ONLY)) return { type: 'main-only', id: d.id };
      return { type: 'error', id: d.id, message: m, trap: /memory access out of bounds|table index is out of bounds|unreachable|Aborted\(|out of memory/i.test(m), mb: mb() };
    } finally { designs = {}; try { T.free(); } catch (e) { } }
  }
  return { type: 'error', id: d.id, message: 'Unknown job.' };
}
if (typeof self !== 'undefined' && typeof self.postMessage === 'function' && typeof WorkerGlobalScope !== 'undefined') {
  self.onmessage = async e => {
    const r = await handle(e.data || {});
    const tr = r.mesh ? [r.mesh.pos.buffer, r.mesh.idx.buffer] : [];
    self.postMessage(r, tr);
  };
}
