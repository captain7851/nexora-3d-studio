// NEXORA provider stage: free Hugging Face engines as contract providers, with health checks; fal.ai always paid.
// A fake Hugging Face (API + Gradio queue) answers, so no quota is used.  node tests/hf-provider.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { contractProblems, ProviderError } from '../ai/contracts/provider.js';
import { createJobManager } from '../ai/jobs/job-manager.js';
import { makeHFSpaceProvider, makeFalProvider, spaceHealth, healthyOrder } from '../ai/providers/hf-space.js';
import { inspectGLB } from '../ai/assets/glb-inspect.js';
const HERE = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0; const t = (n, ok, d = '') => { (ok ? pass++ : fail++); console.log((ok ? 'PASS ' : 'FAIL ') + n + (d !== '' ? ': ' + d : '')); };
const GLB = new Uint8Array(fs.readFileSync(path.join(HERE, 'fixtures/glb/plain-shape.glb')));
const json = (v, s = 200) => new Response(JSON.stringify(v), { status: s, headers: { 'content-type': 'application/json' } });
// fake Hugging Face: the API reports each Space's stage; the Spaces answer the Gradio queue
function fakeHF({ stages = {}, mode = 'ok' } = {}) {
  const log = []; let lastFn = null; let ev = 0;
  const f = async (url, init = {}) => {
    log.push(url); const u = String(url);
    if (u.startsWith('https://huggingface.co/api/spaces/')) { const id = u.split('/api/spaces/')[1]; const st = stages[id] ?? 'RUNNING'; if (st === 404) return json({ error: 'not found' }, 404); if (st === 500) return json({}, 500); if (st === 'THROW') throw new Error('network'); return json({ id, disabled: st === 'DISABLED', runtime: { stage: st, hardware: { current: 'zero-a10g' } } }); }
    if (u.includes('/upload')) return json(['/tmp/photo.png']);
    if (u.endsWith('/config')) return json({ api_prefix: '/gradio_api', dependencies: [{ api_name: 'requires_bg_remove', id: 0, targets: [[1]] }, { api_name: 'run_button', id: 1, targets: [[2]] }] });
    if (u.includes('/queue/join')) { lastFn = JSON.parse(init.body).fn_index; return json({ event_id: 'e' + (++ev) }); }
    if (u.includes('/queue/data')) {
      const id = 'e' + ev; let msg;
      if (mode === 'quota' && lastFn === 1) msg = { msg: 'process_completed', event_id: id, success: false, output: { error: 'You have exceeded your GPU quota (60s requested vs. 2s left). Try again in 8:40:00' } };
      else msg = { msg: 'process_completed', event_id: id, success: true, output: { data: lastFn === 0 ? [{ value: 'Run' }] : [null, null, null, null, { path: '/tmp/model.glb' }] } };
      return new Response('data: ' + JSON.stringify(msg) + '\n\n', { status: 200 });
    }
    if (u.includes('/file=')) return new Response(GLB, { status: 200 });
    throw new Error('unexpected ' + u);
  };
  f.log = log; return f;
}
// 1. contract
for (const e of ['sf3d', 'triposg', 'trellis2', 'hunyuan']) { const p = makeHFSpaceProvider(e); t(`${e}: follows the provider contract, free, remote-free, licence named`, contractProblems(p).length === 0 && !p.paid && p.runsOn === 'remote-free' && p.licence.code.length > 2, contractProblems(p).join('; ') || p.licence.code); }
{ const p = makeFalProvider('trellis'); t('fal.ai: follows the contract and is always marked paid (remote-paid)', contractProblems(p).length === 0 && p.paid && p.runsOn === 'remote-paid'); }
// 2. health
const H = async (st) => spaceHealth('a/b', { fetch: fakeHF({ stages: { 'a/b': st } }) });
t('health: RUNNING → usable', (await H('RUNNING')).ok === true);
t('health: SLEEPING → usable, says it wakes up', (await H('SLEEPING')).ok === true && /wakes/.test((await H('SLEEPING')).detail));
t('health: RUNTIME_ERROR → not usable, says broken', (await H('RUNTIME_ERROR')).ok === false && /broken/.test((await H('RUNTIME_ERROR')).detail));
t('health: CONFIG_ERROR / PAUSED / DISABLED → not usable', (await H('CONFIG_ERROR')).ok === false && (await H('PAUSED')).ok === false && (await H('DISABLED')).ok === false);
t('health: Space not found → not usable', (await H(404)).ok === false);
t('health: API error or no network → unknown, never blocks', (await H(500)).ok === null && (await H('THROW')).ok === null);
// 3. order: a broken Space is skipped with its reason, an unknown one is kept
{ const f = fakeHF({ stages: { 'stabilityai/stable-fast-3d': 'RUNTIME_ERROR', 'VAST-AI/TripoSG': 'RUNNING', 'microsoft/TRELLIS.2': 500 } });
  const o = await healthyOrder(['sf3d', 'triposg', 'trellis2'], { fetch: f });
  t('order: broken Stable Fast 3D left out with the reason, TripoSG and unknown TRELLIS.2 kept', o.use.join() === 'triposg,trellis2' && o.skipped[0]?.engine === 'sf3d' && /broken/.test(o.skipped[0].why), JSON.stringify(o.skipped)); }
// 4. a real run through the job manager: picture → GLB → NEXORA's check → completed, labelled AI on a free service
{ const f = fakeHF(); const mgr = createJobManager({ validate: async r => { const i = inspectGLB(r.bytes); return { ok: i.meshes > 0 || i.triangles > 0, detail: 'GLB ok', triangles: i.triangles }; } });
  const p = makeHFSpaceProvider('sf3d', { fetch: f }); mgr.register(p);
  const job = await mgr.run(p.id, { type: 'image', bytes: new Uint8Array([137, 80, 78, 71]), mime: 'image/png' });
  t('job: completed with a validated GLB', job.state === 'completed' && job.validation.ok && job.result.bytes.length === GLB.length, job.state + ' ' + (job.error?.message || ''));
  t('job: labelled as AI on a free online service', /Made by AI: Stable Fast 3D.*free online service/.test(job.label || ''), job.label);
  t('job: state history queued → generating → validating → completed', job.history.map(h => h.state).join('>') === 'queued>generating>validating>completed'); }
// 5. quota: a clear NOT_AVAILABLE error, no output
{ const mgr = createJobManager({ validate: async () => ({ ok: true }) }); const p = makeHFSpaceProvider('sf3d', { fetch: fakeHF({ mode: 'quota' }) }); mgr.register(p);
  const job = await mgr.run(p.id, { type: 'image', bytes: new Uint8Array([1]), mime: 'image/png' });
  t('quota: job failed as NOT_AVAILABLE with the provider\'s retry time', job.state === 'failed' && job.error.code === 'NOT_AVAILABLE' && /8:40:00/.test(job.error.message), job.error?.code + ' ' + job.error?.message.slice(0, 80)); }
// 6. paid is never used unless chosen
{ const mgr = createJobManager({ validate: async () => ({ ok: true }) }); const p = makeFalProvider('trellis', { key: 'k' }); mgr.register(p);
  let refused = false; try { await mgr.run(p.id, { type: 'image', bytes: new Uint8Array([1]) }); } catch (e) { refused = /costs money/.test(e.message); }
  t('paid fal.ai is refused unless the buyer chooses it', refused);
  t('fal.ai without a key: not usable, says it is paid', (await makeFalProvider('trellis').health()).ok === false && /paid/.test((await makeFalProvider('trellis').health()).detail)); }
fs.writeFileSync(path.join(HERE, 'hf-provider-report.json'), JSON.stringify({ when: new Date().toISOString(), pass, fail }, null, 1));
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
