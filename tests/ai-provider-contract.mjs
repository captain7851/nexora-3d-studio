// NEXORA 3D STUDIO v17k.4 — provider contract and job manager tests.  node tests/ai-provider-contract.mjs
// Uses fake providers for every failure path, then the real local AI service (python ai/server/app.py --test-provider)
// through the browser client, including a service that disappears mid-session.
import { spawn } from 'node:child_process'; import net from 'node:net'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { contractProblems, makeJob, advance, ProviderError, originLabel } from '../ai/contracts/provider.js';
import { createJobManager } from '../ai/jobs/job-manager.js';
import { makeTemplateProvider } from '../ai/providers/template.js';
import { makeLocalServerProvider, discoverLocalProviders } from '../ai/providers/local-server.js';
import { readModel, analyseOutput } from '../ai/validate-output.js';
import * as core from '../core.js';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rows = []; const test = (n, ok, d = '') => { rows.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n + (d !== '' ? ': ' + d : '')); };
let unhandled = 0; process.on('unhandledRejection', e => { unhandled++; console.log('UNHANDLED', e); });

// NEXORA's validator for these tests: read the file, then the same checks the app uses
const validate = async r => { const rep = analyseOutput(readModel(r.bytes, r.format)); return { ok: rep.mesh.ok, detail: rep.mesh.ok ? 'mesh ok' : rep.mesh.problems.join('; '), triangles: rep.stats.triangles }; };
const cubeSTL = () => { const P = [0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0, 0, 0, 10, 10, 0, 10, 10, 10, 10, 0, 10, 10]; const I = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]; return core.toSTL({ pos: new Float32Array(P), idx: Uint32Array.from(I) }, 'cube'); };
const fake = (over = {}) => ({ id: 'fake-ai', name: 'Fake AI', kind: 'ai', runsOn: 'browser', paid: false, licence: { code: 'test' },
  async health() { return { ok: true }; }, capabilities() { return { image: true, text: true, maxImageMB: 1 }; },
  async generateFromImage() { return { bytes: cubeSTL(), format: 'stl', modelId: 'fake-1' }; }, async generateFromText() { return { bytes: cubeSTL(), format: 'stl', modelId: 'fake-1' }; },
  async getJobStatus() { return null; }, async cancelJob() { return null; }, dispose() { }, ...over });

// ---- contract ----
test('contract: a non-provider is refused', contractProblems({}).length > 3);
test('contract: kind must be ai or template', contractProblems(fake({ kind: 'magic' })).some(p => /kind/.test(p)));
test('contract: remote-paid must say paid', contractProblems(fake({ runsOn: 'remote-paid', paid: false })).some(p => /paid/.test(p)));
test('contract: missing method found', contractProblems(fake({ cancelJob: undefined })).some(p => /cancelJob/.test(p)));
const tpl = makeTemplateProvider({ build: async t => /ladybug/.test(t) ? cubeSTL() : null });
test('contract: template provider follows it', contractProblems(tpl).length === 0, contractProblems(tpl).join('; '));
test('contract: local service provider follows it', contractProblems(makeLocalServerProvider({ id: 'x', name: 'X', capabilities: { image: true } }, { origin: 'http://127.0.0.1:1' })).length === 0);
const j0 = makeJob(fake(), { inputType: 'text' });
let threw = ''; try { advance(j0, 'completed'); } catch (e) { threw = e.message; } test('job: cannot jump to completed', /cannot go/.test(threw), threw);
const j1 = makeJob(fake(), { inputType: 'text' }); advance(j1, 'generating'); advance(j1, 'validating', { output: { bytes: 1 } });
threw = ''; try { advance(j1, 'completed'); } catch (e) { threw = e.message; } test('job: cannot complete without passed validation', /only complete/.test(threw), threw);

// ---- job manager with fake providers ----
const M = createJobManager({ validate, timeoutMs: 3000 });
M.register(tpl); M.register(fake());
let threwReg = false; try { M.register(fake({ id: 'bad', kind: 'nope' })); } catch { threwReg = true; } test('manager: refuses a provider that breaks the contract', threwReg);
let j = await M.run('nexora-templates', { type: 'text', text: 'ladybug glass marker' });
test('template job completes and is labelled not AI', j.state === 'completed' && /template/.test(j.label) && /not by AI/.test(j.label), j.label);
j = await M.run('fake-ai', { type: 'text', text: 'dragon' }); test('AI job completes only after validation, labelled AI with model', j.state === 'completed' && j.validation.ok && /Made by AI: Fake AI \(fake-1\)/.test(j.label), j.label);
j = await M.run('nexora-templates', { type: 'text', text: 'spaceship' }); test('unsupported request: clear message, no fake result', j.state === 'failed' && j.error.code === 'UNSUPPORTED' && /No tested NEXORA template/.test(j.error.message), j.error?.message);
j = await M.run('nexora-templates', { type: 'image', bytes: new Uint8Array(10) }); test('template refuses pictures', j.state === 'failed' && j.error.code === 'UNSUPPORTED');
M.register(fake({ id: 'boom', async generateFromText() { throw new Error('GPU fell over'); } }));
j = await M.run('boom', { type: 'text', text: 'ladybug' }); test('AI failure: failed job with readable error and NO silent template', j.state === 'failed' && /GPU fell over/.test(j.error.message) && !j.fallback && M.jobs().filter(x => x.fallbackFrom).length === 0, j.error?.message);
j = await M.run('boom', { type: 'text', text: 'ladybug glass marker' }, { fallback: { providerId: 'nexora-templates' } });
test('explicit fallback only: separate template job, labelled, points to the failed AI job', j.providerKind === 'template' && j.state === 'completed' && !!j.fallbackFrom && /AI route \(boom\) failed/.test(j.label), j.label);
M.register(fake({ id: 'empty', async generateFromText() { return { bytes: new Uint8Array(0), format: 'stl' }; } }));
j = await M.run('empty', { type: 'text', text: 'x' }); test('empty output is a failure', j.state === 'failed' && j.error.code === 'NO_OUTPUT');
M.register(fake({ id: 'junk', async generateFromText() { return { bytes: new TextEncoder().encode('not a model at all'), format: 'stl' }; } }));
j = await M.run('junk', { type: 'text', text: 'x' }); test('malformed output fails validation', j.state === 'failed' && j.error.code === 'VALIDATION_FAILED', j.error?.message);
M.register(fake({ id: 'nanout', async generateFromText() { const s = cubeSTL(); new DataView(s.buffer).setFloat32(84 + 12, NaN, true); return { bytes: s, format: 'stl' }; } }));
j = await M.run('nanout', { type: 'text', text: 'x' }); test('corrupted output (NaN) fails validation with the reason', j.state === 'failed' && /not finite/.test(j.error.message), j.error?.message);
j = await M.run('fake-ai', { type: 'image', bytes: new Uint8Array(2 * 1048576) }); test('oversized picture refused', j.state === 'failed' && j.error.code === 'TOO_LARGE');
M.register(fake({ id: 'paid', runsOn: 'remote-paid', paid: true }));
let paidErr = ''; try { await M.run('paid', { type: 'text', text: 'x' }); } catch (e) { paidErr = e.message; } test('paid provider never runs unless chosen', /costs money/.test(paidErr), paidErr);
M.register(fake({ id: 'slow', async generateFromText(i, o) { await new Promise(r => setTimeout(r, 10000)); return { bytes: cubeSTL(), format: 'stl' }; } }));
j = await M.run('slow', { type: 'text', text: 'x' }, { timeoutMs: 200 }); test('a provider that hangs times out with a message', j.state === 'failed' && j.error.code === 'TIMEOUT', j.error?.code);
const pend = M.run('slow', { type: 'text', text: 'x' }); await new Promise(r => setTimeout(r, 50)); await M.cancel(M.jobs().at(-1).id); j = await pend;
test('cancel ends the job as cancelled', j.state === 'cancelled', j.state);
let unavailable; try { await M.run('nope', { type: 'text', text: 'x' }); } catch (e) { unavailable = e; } test('unknown provider: readable error', unavailable instanceof ProviderError && unavailable.code === 'NOT_AVAILABLE');
test('origin label for a remote paid provider says so', /paid online service/.test(originLabel({ providerKind: 'ai', providerId: 'p' }, { name: 'P', runsOn: 'remote-paid' })));

// ---- the real local service through the browser client ----
const port = await new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const srv = spawn('python3', ['-I', path.join(ROOT, 'ai/server/app.py'), '--port', String(port), '--test-provider'], { stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise(r => srv.stdout.once('data', r));
const origin = `http://127.0.0.1:${port}`;
const none = await discoverLocalProviders({ origin: null }); test('no service: says how to start it, no providers', !none.connected && /python ai\/server\/app.py/.test(none.reason));
const found = await discoverLocalProviders({ origin }); test('service found with its providers', found.connected && found.providers.some(p => p.info.id === 'test-shape') && found.providers.some(p => p.info.id === 'triposr-local'));
const L = createJobManager({ validate }); for (const { provider } of found.providers) L.register(provider);
const triH = await found.providers.find(p => p.info.id === 'triposr-local').provider.health(); test('TripoSR shows "not available" honestly', triH.ok === false, triH.detail);
j = await L.run('test-shape', { type: 'text', text: 'pyramid' }); const tp = found.providers.find(p => p.info.id === 'test-shape').provider;
test('local job: test pyramid made, validated by NEXORA, labelled not AI', j.state === 'completed' && j.validation.triangles === 6 && /not by AI/.test(j.label), j.label || j.error?.message);
const back = await tp.reportValidation(j.result.remoteJobId, { ok: true, detail: 'mesh ok', triangles: 6 }); test('service job also ends completed after NEXORA reports', back.state === 'completed');
j = await L.run('triposr-local', { type: 'image', mime: 'image/png', bytes: Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]) });
test('TripoSR job without GPU: NOT_AVAILABLE, readable, no model', j.state === 'failed' && j.error.code === 'NOT_AVAILABLE' && !j.output, j.error?.message);
j = await L.run('test-shape', { type: 'image', mime: 'image/png', bytes: new TextEncoder().encode('fake picture') }); test('fake picture refused by the service', j.state === 'failed' && j.error.code === 'BAD_INPUT', j.error?.message);
const slowJob = L.run('test-shape', { type: 'text', text: 'slow' }, { options: { steps: 200, delay: 0.05 } }); await new Promise(r => setTimeout(r, 400)); await L.cancel(L.jobs().at(-1).id); j = await slowJob;
test('cancel reaches the service', j.state === 'cancelled', j.state);
srv.kill('SIGINT'); await new Promise(r => srv.once('exit', r));
j = await L.run('test-shape', { type: 'text', text: 'x' }); test('service gone: readable "not answering" error, nothing faked', j.state === 'failed' && j.error.code === 'NETWORK' && /not answering/.test(j.error.message), j.error?.message);
test('zero unhandled promise rejections', unhandled === 0, unhandled);
console.log(`${rows.filter(Boolean).length}/${rows.length} passed`); process.exit(rows.every(Boolean) ? 0 : 1);
