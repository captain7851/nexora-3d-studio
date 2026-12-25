// NEXORA 3D STUDIO v17k.4 — runs generation jobs on registered providers, one place for every route.
// Rules it enforces:
//  - a provider must pass the contract check to be registered;
//  - every job ends completed, failed or cancelled, with a readable error when it did not complete;
//  - a job completes only after NEXORA's own validator has passed the output (the validator is passed in by the app,
//    for example: read the GLB/STL, then core.meshCheck);
//  - when an AI job fails, nothing else is run in its place. A template is used only if the caller asks for it
//    explicitly (opts.fallback), as a separate job that is labelled as a template and points back to the failed one.
import { contractProblems, makeJob, advance, fail, FINAL_STATES, ProviderError, originLabel } from '../contracts/provider.js';

export function createJobManager({ validate, now = () => Date.now(), timeoutMs = 15 * 60 * 1000 } = {}) {
  if (typeof validate !== 'function') throw new Error('createJobManager needs a validate(output) function');
  const providers = new Map(); const jobs = new Map(); const listeners = new Set(); const aborts = new Map();
  const emit = job => { for (const f of listeners) { try { f(job); } catch { } } };

  function register(p) {
    const bad = contractProblems(p); if (bad.length) throw new ProviderError('BAD_PROVIDER', `${p?.id || 'provider'}: ${bad.join('; ')}`);
    if (providers.has(p.id)) throw new ProviderError('BAD_PROVIDER', `A provider called ${p.id} is already registered`);
    providers.set(p.id, p); return p;
  }
  function unregister(id) { const p = providers.get(id); if (p) { try { p.dispose(); } catch { } providers.delete(id); } }
  const list = () => [...providers.values()].map(p => ({ id: p.id, name: p.name, kind: p.kind, runsOn: p.runsOn, paid: p.paid, licence: p.licence, capabilities: p.capabilities() }));

  async function health() {
    const out = {};
    for (const p of providers.values()) { try { out[p.id] = await p.health(); } catch (e) { out[p.id] = { ok: false, detail: e.message }; } }
    return out;
  }

  // input: { type: 'image', bytes, mime } or { type: 'text', text }
  async function run(providerId, input, opts = {}) {
    const p = providers.get(providerId); if (!p) throw new ProviderError('NOT_AVAILABLE', `No provider called ${providerId}`);
    if (p.paid && !opts.allowPaid) throw new ProviderError('NOT_AVAILABLE', `${p.name} costs money per run; NEXORA never uses it unless you choose it yourself.`);
    const job = makeJob(p, { inputType: input?.type }); jobs.set(job.id, job); emit(job);
    const ctl = new AbortController(); aborts.set(job.id, ctl);
    const timer = setTimeout(() => ctl.abort(new ProviderError('TIMEOUT')), opts.timeoutMs || timeoutMs);
    try {
      const caps = p.capabilities();
      if (input?.type === 'image' && !caps.image) throw new ProviderError('UNSUPPORTED', `${p.name} cannot make a model from a picture.`);
      if (input?.type === 'text' && !caps.text) throw new ProviderError('UNSUPPORTED', `${p.name} cannot make a model from words.`);
      if (input?.type === 'image' && caps.maxImageMB && input.bytes?.length > caps.maxImageMB * 1048576) throw new ProviderError('TOO_LARGE', `The picture is over ${caps.maxImageMB} MB.`);
      advance(job, 'generating'); emit(job);
      const call = input.type === 'image' ? p.generateFromImage(input, { ...opts, signal: ctl.signal, onProgress: pr => { job.progress = pr; emit(job); } })
        : p.generateFromText(input, { ...opts, signal: ctl.signal, onProgress: pr => { job.progress = pr; emit(job); } });
      const result = await Promise.race([call, new Promise((_, rej) => ctl.signal.addEventListener('abort', () => rej(ctl.signal.reason || new ProviderError('CANCELLED')), { once: true }))]);
      if (!result || !result.bytes || !result.bytes.length) throw new ProviderError('NO_OUTPUT');
      Object.assign(job, { modelId: result.modelId || job.modelId, modelVersion: result.modelVersion || job.modelVersion });
      advance(job, 'validating', { output: { format: result.format, name: result.name || null, bytes: result.bytes.length } }); emit(job);
      let v; try { v = await validate(result, job); } catch (e) { v = { ok: false, detail: e.message }; }
      job.validation = v;
      if (!v || !v.ok) throw new ProviderError('VALIDATION_FAILED', 'The model came back but did not pass NEXORA\'s checks: ' + (v?.detail || 'unknown problem'));
      Object.assign(job.output, { triangles: v.triangles ?? null, sizeMM: v.sizeMM ?? null });
      job.result = result;
      advance(job, 'completed'); job.label = originLabel(job, p); emit(job);
      return job;
    } catch (e) {
      const code = ctl.signal.aborted && !(e instanceof ProviderError && e.code === 'TIMEOUT') && job.cancelRequested ? 'CANCELLED' : (e instanceof ProviderError ? e.code : 'PROVIDER_FAILED');
      fail(job, code, e.message); emit(job);
      if (opts.fallback) return runFallback(job, input, opts.fallback);
      return job;
    } finally { clearTimeout(timer); aborts.delete(job.id); }
  }

  // Only on explicit request: a template job, clearly labelled, that remembers which AI job failed
  async function runFallback(failed, input, fb) {
    const p = providers.get(fb.providerId);
    if (!p || p.kind !== 'template') { failed.fallback = { ok: false, detail: 'no template provider to fall back to' }; return failed; }
    const j = await run(fb.providerId, fb.input || input, { ...fb, fallback: null });
    j.fallbackFrom = failed.id; j.label = originLabel(j, p) + ` The AI route (${failed.providerId}) failed: ${failed.error?.message}`;
    failed.fallback = { ok: j.state === 'completed', jobId: j.id };
    return j;
  }

  async function cancel(jobId) {
    const job = jobs.get(jobId); if (!job || FINAL_STATES.has(job.state)) return job;
    job.cancelRequested = true; const p = providers.get(job.providerId);
    try { await p?.cancelJob(jobId); } catch { }
    aborts.get(jobId)?.abort(new ProviderError('CANCELLED'));
    return job;
  }

  return { register, unregister, list, health, run, cancel, get: id => jobs.get(id), jobs: () => [...jobs.values()], on: f => (listeners.add(f), () => listeners.delete(f)), providers };
}
