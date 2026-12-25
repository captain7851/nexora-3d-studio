// NEXORA 3D STUDIO v17h: the page side of the design helper (nx-design-worker.js).
// Every design script (from a brain, a project file, a saved project or a template) is run by the helper,
// never on the page. Results are plain mesh numbers, kept here so the screen, the print check and the
// exports can turn them back into solids at once. A script that runs too long is stopped.
import { designKey } from './core.js';

const PENDING = 'NX_DESIGN_PENDING';
export const isPending = e => !!e && (e.code === PENDING || String(e?.message || '').startsWith('NEXORA is still preparing'));

// meshes coming back from the helper are checked before the page uses them
function cleanMesh(m) {
  if (!m || !(m.pos instanceof Float32Array) || !(m.idx instanceof Uint32Array)) throw new Error('The design helper sent back something that is not a mesh.');
  if (m.pos.length % 3 || m.idx.length % 3) throw new Error('The design helper sent back a broken mesh.');
  const n = m.pos.length / 3;
  for (let i = 0; i < m.idx.length; i++) if (m.idx[i] >= n) throw new Error('The design helper sent back a broken mesh.');
  for (let i = 0; i < m.pos.length; i++) if (!Number.isFinite(m.pos[i])) throw new Error('The design came out with broken corner points.');
  return { pos: m.pos, idx: m.idx };
}

export function makeDesignRunner(opt = {}) {
  const timeoutMs = opt.timeoutMs || 25000;
  const maxBytes = opt.maxBytes || 384 * 1048576;
  const cache = new Map(); let bytes = 0;
  const errors = new Map();
  const inflight = new Map();
  const listeners = new Set();
  let w = null, ready = null, seq = 0, broken = false, left = [];
  const wait = new Map();

  function start() {
    if (ready) return ready;
    ready = new Promise(res => {
      let wk;
      try { wk = opt.makeWorker(); } catch (e) { broken = true; res(null); return; }
      if (!wk) { broken = true; res(null); return; }
      const t = setTimeout(() => { try { wk.terminate(); } catch (e) { } broken = true; res(null); }, opt.bootMs || 20000);
      wk.onmessage = e => {
        const d = e.data || {};
        if (d.type === 'ready') { clearTimeout(t); left = Array.isArray(d.left) ? d.left : []; if (d.error) { broken = true; try { wk.terminate(); } catch (x) { } res(null); return; } w = wk; broken = false; res(wk); return; }
        const f = wait.get(d.id); if (f) { wait.delete(d.id); f(d); }
      };
      wk.onerror = e => { e?.preventDefault?.(); clearTimeout(t); stop('The design helper stopped (' + String(e?.message || 'error') + ').'); res(null); };
    });
    return ready;
  }
  function stop(why) {
    try { w?.terminate(); } catch (e) { }
    w = null; ready = null;
    for (const [id, f] of wait) { wait.delete(id); f({ type: 'error', id, message: why }); }
  }
  async function post(msg) {
    const wk = await start();
    if (!wk) return { type: 'nohelper' };
    const id = ++seq;
    return new Promise(res => {
      const t = setTimeout(() => { wait.delete(id); stop('stopped'); res({ type: 'error', id, message: 'The design script took longer than ' + Math.round(timeoutMs / 1000) + ' seconds (it may loop forever), so NEXORA stopped it.', timeout: true }); }, timeoutMs);
      wait.set(id, d => { clearTimeout(t); res(d); });
      try { wk.postMessage({ ...msg, id }); } catch (e) { clearTimeout(t); wait.delete(id); res({ type: 'error', id, message: String(e?.message || e) }); }
    });
  }
  function remember(k, v) {
    const b = v.whole.pos.byteLength + v.whole.idx.byteLength + (v.parts || []).reduce((a, p) => a + p.mesh.pos.byteLength + p.mesh.idx.byteLength, 0);
    v.bytes = b; if (cache.has(k)) bytes -= cache.get(k).bytes; cache.set(k, v); bytes += b;
    while (bytes > maxBytes && cache.size > 1) { const [k0, v0] = cache.entries().next().value; cache.delete(k0); bytes -= v0.bytes; }
  }
  // built-in templates still work in a browser that blocks background helpers; nothing else runs on the page
  let pageEvalBlocked = typeof document !== 'undefined' && !!document.querySelector?.('meta[http-equiv="Content-Security-Policy"]') && !/'unsafe-eval'/.test(document.querySelector('meta[http-equiv="Content-Security-Policy"]').content || '');
  async function local(code, P) {
    await null;
    if (!opt.trusted || !opt.trusted(code) || !opt.localRun) throw new Error('This browser blocked the background helper that design scripts need, so only the built-in templates can be made here. Try Chrome, Edge or Firefox.');
    return opt.localRun(code, P);
  }
  async function compute(code, P) {
    const texts = {};
    for (let round = 0; round < 4; round++) {
      const r = broken && opt.trusted?.(code) ? { type: 'nohelper' } : await post({ type: 'run', code, P, texts });
      if (r.type === 'nohelper') return local(code, P);
      if (r.type === 'text') {
        if (!opt.textPolys) throw new Error('3D text needs the page fonts.');
        for (const m of (r.missing || []).slice(0, 40)) {
          if (!m || typeof m.k !== 'string' || typeof m.str !== 'string') continue;
          texts[m.k] = opt.textPolys(m.str, +m.size, { font: m.font || undefined, weight: m.weight || undefined });
        }
        continue;
      }
      if (r.type === 'error') { if (r.trap || r.timeout) stop('restart'); throw new Error(r.message || 'The design script did not run.'); }
      if (r.type !== 'done') throw new Error('The design helper gave an unexpected answer.');
      const whole = cleanMesh(r.whole);
      const parts = Array.isArray(r.parts) ? r.parts.map(p => ({ name: String(p?.name ?? '').slice(0, 60), color: String(p?.color ?? '').slice(0, 20), mesh: cleanMesh(p?.mesh) })) : null;
      const meta = Array.isArray(r.meta) ? r.meta.map(p => ({ name: String(p?.name ?? '').slice(0, 60), color: String(p?.color ?? '').slice(0, 20) })) : null;
      return { whole, parts, meta };
    }
    throw new Error('The design uses more 3D text than NEXORA can draw at once.');
  }
  function run(code, P) {
    const k = designKey(code, P);
    if (cache.has(k)) { const v = cache.get(k); cache.delete(k); cache.set(k, v); return Promise.resolve(v); }
    if (inflight.has(k)) return inflight.get(k);
    const p = compute(String(code), P || {}).then(v => { remember(k, v); errors.delete(k); inflight.delete(k); for (const f of listeners) try { f(k); } catch (e) { } return v; },
      e => { inflight.delete(k); errors.set(k, e instanceof Error ? e.message : String(e)); if (errors.size > 200) errors.delete(errors.keys().next().value); for (const f of listeners) try { f(k); } catch (x) { } throw e; });
    inflight.set(k, p);
    return p;
  }
  // the screen asks synchronously: a ready result, the error it gave, or "still working" (and the work starts)
  function get(code, P) {
    const k = designKey(code, P);
    if (cache.has(k)) return cache.get(k);
    if (errors.has(k)) throw new Error(errors.get(k));
    // the app's own built-in templates are its own code, so they are made at once on the page
    // Security policy: where the page forbids running code from text (Content-Security-Policy without 'unsafe-eval'),
    // the templates are made in the helper too; this is noticed once and the page never tries again.
    if (opt.trusted?.(code) && opt.localRun && !pageEvalBlocked) {
      try { const v = opt.localRun(code, P || {}); remember(k, v); return v; }
      catch (e) { if (!(e instanceof EvalError) && !/unsafe-eval|Content Security Policy|code generation from strings/i.test(String(e?.message))) throw e; pageEvalBlocked = true; }
    }
    run(code, P).catch(() => { });
    const e = new Error('NEXORA is still preparing this design in its safe helper. It shows up in a moment.'); e.code = PENDING; throw e;
  }
  const designsOf = project => (project?.objects || []).filter(o => o.type === 'design' && typeof o.geo?.code === 'string');
  async function ensure(project, paramsFrom) {
    const jobs = designsOf(project).map(o => run(o.geo.code, paramsFrom(o.geo.params)).catch(() => null));
    await Promise.all(jobs);
  }
  // the ready results for one project, by key (sent to the print-check helper so it never runs scripts either)
  function forProject(project, paramsFrom) {
    const out = {};
    for (const o of designsOf(project)) { const k = designKey(o.geo.code, paramsFrom(o.geo.params)); if (cache.has(k)) out[k] = cache.get(k); }
    return out;
  }
  function forget(code, P) { const k = designKey(code, P); errors.delete(k); if (cache.has(k)) { bytes -= cache.get(k).bytes; cache.delete(k); } }
  return {
    run, get, ensure, forProject, forget, onChange: f => { listeners.add(f); return () => listeners.delete(f); },
    stop: () => stop('stopped'), get usingHelper() { return !!w; }, get blockedLeft() { return left.slice(); }, get broken() { return broken; },
    get size() { return cache.size; }, get bytes() { return bytes; }, clearErrors: () => errors.clear(),
  };
}

// turns a result back into a solid on the page's own engine (part = one colour, none = the whole design)
export function solidFromResult(wasm, r, part) {
  const own = x => (wasm.__keep ? wasm.__keep(x) : x);
  const mk = m => {
    const mesh = new wasm.Mesh({ numProp: 3, vertProperties: m.pos, triVerts: m.idx });
    mesh.merge();
    const s = own(new wasm.Manifold(mesh));
    const st = s.status?.(); if (st && st !== 'NoError') throw new Error('Geometry error: ' + st);
    return s;
  };
  if (part != null) {
    if (!r.meta || !r.meta[part]) throw new Error('This design has no colour part ' + (part + 1) + '.');
    if (!r.parts || !r.parts[part]) throw new Error('This design has no colour part ' + (part + 1) + '.');
    return mk(r.parts[part].mesh);
  }
  const s = mk(r.whole);
  if (r.meta) s.__parts = r.meta.map(p => ({ name: p.name, color: p.color }));
  return s;
}
