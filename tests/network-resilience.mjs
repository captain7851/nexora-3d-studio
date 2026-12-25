// P1 production readiness: a slow, silent or missing network must end with a clear message, never an endless wait.
// Runs with a fake network (no real AI calls, no quota used): node tests/network-resilience.mjs
import * as GEN from '../nx-gen.js';
import { writeFileSync } from 'node:fs';

const results = []; let pass = 0;
const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond, extra }); if (cond) pass++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const setOnline = v => Object.defineProperty(globalThis, 'navigator', { value: { onLine: v }, configurable: true, writable: true });
setOnline(true);
const enc = new TextEncoder();
const NET = { connectMs: 300, uploadMs: 300, stallMs: 400 };
const CONFIG = { dependencies: [{ api_name: 'run', id: 0, targets: [[1]] }], api_prefix: '/gradio_api' };
const hang = (init) => new Promise((_, rej) => init?.signal?.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
const json = v => new Response(JSON.stringify(v), { status: 200, headers: { 'content-type': 'application/json' } });
// a stream that sends `chunks` (each after `gap` ms) and then, if `end` is false, stays open and silent
function stream(chunks, { gap = 50, end = true, beatEvery = 0 } = {}) {
  let timer, beat;
  return new Response(new ReadableStream({
    start(c) {
      let i = 0;
      const next = () => { if (i < chunks.length) { c.enqueue(enc.encode(chunks[i++])); timer = setTimeout(next, gap); } else if (beatEvery) { beat = setInterval(() => { try { c.enqueue(enc.encode('data: {"msg":"heartbeat"}\n\n')); } catch { } }, beatEvery); } else if (end) c.close(); };
      timer = setTimeout(next, gap);
    },
    cancel() { clearTimeout(timer); clearInterval(beat); }
  }), { status: 200 });
}
const DONE = 'data: {"msg":"process_completed","event_id":"e1","success":true,"output":{"data":["the result"]}}\n\n';
function fakeFetch({ config = 'ok', join = 'ok', data }) {
  const log = [];
  const f = async (url, init = {}) => {
    log.push(url);
    if (url.endsWith('/config')) return config === 'hang' ? hang(init) : json(CONFIG);
    if (url.includes('/queue/join')) return join === 'hang' ? hang(init) : json({ event_id: 'e1' });
    if (url.includes('/queue/data')) return data();
    if (url.includes('/upload')) return hang(init);
    throw new Error('unexpected ' + url);
  };
  f.log = log; return f;
}
async function timeIt(p) { const t = Date.now(); try { const v = await p; return { ok: true, v, ms: Date.now() - t }; } catch (e) { return { ok: false, e, ms: Date.now() - t }; } }

// 1. normal answer with heartbeats still works
{ const f = fakeFetch({ data: () => stream(['data: {"msg":"heartbeat"}\n\n', 'data: {"msg":"estimation","rank":1}\n\n', DONE]) });
  const r = await timeIt(GEN.makeGradio('a/b', { fetch: f, net: NET }).call('run', [1], { timeout: 5000 }));
  ok('normal result still arrives', r.ok && r.v?.[0] === 'the result', r.ok ? r.ms + ' ms' : String(r.e?.message)); }
// 2. the Space never answers the first request
{ const f = fakeFetch({ config: 'hang', data: () => stream([DONE]) });
  const r = await timeIt(GEN.makeGradio('a/b', { fetch: f, net: NET }).call('run', [1], { timeout: 5000 }));
  // config failure is treated as "no queue config"; then the /call/ route is tried and also has a time limit
  ok('silent first request ends (no endless wait)', !r.ok && r.ms < 2500, r.ms + ' ms: ' + String(r.e?.message).slice(0, 90)); }
// 3. joining the queue never answers
{ const f = fakeFetch({ join: 'hang', data: () => stream([DONE]) });
  const r = await timeIt(GEN.makeGradio('a/b', { fetch: f, net: NET }).call('run', [1], { timeout: 5000 }));
  ok('silent queue join ends with a clear timeout message', !r.ok && r.e?.nxTimeout && /did not answer within/.test(r.e.message) && r.ms < 1500, r.ms + ' ms: ' + String(r.e?.message).slice(0, 90)); }
// 4. the result stream goes silent (connection lost without closing)
{ const f = fakeFetch({ data: () => stream(['data: {"msg":"estimation","rank":2}\n\n'], { end: false }) });
  const r = await timeIt(GEN.makeGradio('a/b', { fetch: f, net: NET }).call('run', [1], { timeout: 5000 }));
  ok('silent result stream is stopped after the stall limit', !r.ok && /stopped sending anything for/.test(r.e?.message) && r.ms >= 400 && r.ms < 1500, r.ms + ' ms: ' + String(r.e?.message).slice(0, 90)); }
// 5. heartbeats forever but never a result: the overall time limit still ends it
{ const f = fakeFetch({ data: () => stream([], { beatEvery: 80 }) });
  const r = await timeIt(GEN.makeGradio('a/b', { fetch: f, net: NET }).call('run', [1], { timeout: 900 }));
  ok('heartbeats without a result still end at the overall limit', !r.ok && /took longer than/.test(r.e?.message) && r.ms < 2000, r.ms + ' ms: ' + String(r.e?.message).slice(0, 90)); }
// 6. upload of the photo hangs
{ const f = fakeFetch({ data: () => stream([DONE]) });
  const r = await timeIt(GEN.makeGradio('a/b', { fetch: f, net: NET }).upload(new Blob([new Uint8Array(10)]), 'p.png'));
  ok('silent photo upload ends with a clear message', !r.ok && r.e?.nxTimeout && r.ms < 1500, r.ms + ' ms: ' + String(r.e?.message).slice(0, 90)); }
// 7. offline: no request is even attempted, and no automatic retry wait
{ setOnline(false); const f = fakeFetch({ data: () => stream([DONE]) });
  const r = await timeIt(GEN.imageTo3D({ url: 'https://x/p.png' }, { kind: 'hf', fetch: f }, { engine: 'sf3d' }));
  setOnline(true);
  ok('offline: clear message, no network use, no retry delay', !r.ok && /offline/i.test(r.e?.message) && f.log.length === 0 && r.ms < 500, r.ms + ' ms, ' + f.log.length + ' requests: ' + String(r.e?.message).slice(0, 80)); }
// 8. a temporary failure is still retried once (existing behaviour kept), then succeeds
{ let n = 0; const f = fakeFetch({ data: () => (++n === 1 ? stream([], { end: false }) : stream(['data: {"msg":"process_completed","event_id":"e1","success":true,"output":{"data":["Run"]}}\n\n'])) });
  const old = { ...GEN.NET }; Object.assign(GEN.NET, NET);
  const r = await timeIt(GEN.makeGradio('a/b', { fetch: f }).call('run', [1], { timeout: 5000 }).catch(() => GEN.makeGradio('a/b', { fetch: f }).call('run', [1], { timeout: 5000 })));
  Object.assign(GEN.NET, old);
  ok('after a lost connection a new try works', r.ok && r.v?.[0] === 'Run', r.ok ? r.ms + ' ms' : String(r.e?.message)); }
// 9. fal.ai (optional paid service) request also has a time limit
{ const f = async (u, init) => hang(init);
  const r = await timeIt(GEN.makeFal('k', { fetch: f, net: NET }).run('fal-ai/x', {}, { timeout: 5000 }));
  ok('fal.ai silent request ends', !r.ok && r.e?.nxTimeout && r.ms < 1500, r.ms + ' ms: ' + String(r.e?.message).slice(0, 80)); }

const total = results.length;
writeFileSync(new URL('./network-resilience-report.json', import.meta.url), JSON.stringify({ when: new Date().toISOString(), pass, total, results }, null, 2));
console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
