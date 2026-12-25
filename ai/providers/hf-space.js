// NEXORA provider stage: the free Hugging Face Spaces (Stable Fast 3D, TripoSG, TRELLIS, Hunyuan3D) as providers that
// follow the NEXORA provider contract (ai/contracts/provider.js), with a real health check and a fal.ai provider that
// is always marked paid. Plain ES module: browser and Node (tests pass a fake fetch).
import { ProviderError } from '../contracts/provider.js';
import * as GEN from '../../nx-gen.js';

// Space states from the Hugging Face API (GET https://huggingface.co/api/spaces/{id} → runtime.stage)
const STAGE = {
  RUNNING: { ok: true, detail: 'running' },
  RUNNING_BUILDING: { ok: true, detail: 'running (updating)' },
  SLEEPING: { ok: true, detail: 'asleep: it wakes up on the first request (can take a minute)' },
  BUILDING: { ok: false, detail: 'being built by its owner; try again in a few minutes' },
  APP_STARTING: { ok: false, detail: 'starting; try again in a minute' },
  PAUSED: { ok: false, detail: 'paused by its owner' },
  STOPPED: { ok: false, detail: 'stopped by its owner' },
  RUNTIME_ERROR: { ok: false, detail: 'broken right now (runtime error on Hugging Face)' },
  BUILD_ERROR: { ok: false, detail: 'broken right now (build error on Hugging Face)' },
  CONFIG_ERROR: { ok: false, detail: 'broken right now (configuration error on Hugging Face)' },
  NO_APP_FILE: { ok: false, detail: 'empty Space' },
};
const NAMES = { sf3d: 'Stable Fast 3D', triposg: 'TripoSG', trellis2: 'TRELLIS.2', trellis: 'TRELLIS', hunyuan: 'Hunyuan3D-2' };
const LIC = { sf3d: 'sf3d', triposg: 'triposg', trellis2: 'trellis', trellis: 'trellis', hunyuan: 'hunyuan' };

// Is this Space usable right now? Never blocks generation when the check itself cannot be made (ok: null = unknown).
export async function spaceHealth(space, { fetch: f = globalThis.fetch, timeoutMs = 6000 } = {}) {
  const ac = typeof AbortController !== 'undefined' ? new AbortController() : null; const t = ac && setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await f('https://huggingface.co/api/spaces/' + space, ac ? { signal: ac.signal } : {});
    if (r.status === 404) return { ok: false, stage: 'NOT_FOUND', detail: 'no such Space (it may have been renamed or removed)' };
    if (!r.ok) return { ok: null, stage: 'UNKNOWN', detail: 'status could not be read (' + r.status + '); it will be tried anyway' };
    const j = await r.json(); if (j.disabled) return { ok: false, stage: 'DISABLED', detail: 'disabled on Hugging Face' };
    const stage = String(j.runtime?.stage || 'UNKNOWN'); const s = STAGE[stage] || { ok: null, detail: 'state ' + stage.toLowerCase() + '; it will be tried anyway' };
    return { ok: s.ok, stage, detail: s.detail, hardware: j.runtime?.hardware?.current || null };
  } catch { return { ok: null, stage: 'UNKNOWN', detail: 'status could not be checked; it will be tried anyway' }; }
  finally { if (t) clearTimeout(t); }
}

// one free engine as a provider (image → GLB; words → FLUX picture → GLB, said so in the result)
export function makeHFSpaceProvider(engine, { fetch: f = globalThis.fetch, token = '', spaces = {}, download } = {}) {
  if (!NAMES[engine]) throw new Error('unknown engine ' + engine);
  const space = spaces[engine] || GEN.HF_DEFAULTS[engine]; const L = GEN.LICENCES[LIC[engine]] || {};
  const svc = { kind: 'hf', token, fetch: f, spaces };
  const fetchBytes = download || (async url => { const r = await f(url); if (!r.ok) throw new ProviderError('NO_OUTPUT', 'The model file did not download (' + r.status + ').'); return new Uint8Array(await r.arrayBuffer()); });
  const asError = e => {
    if (e instanceof ProviderError) return e; const m = String(e?.message || e);
    if (/quota/i.test(m)) return new ProviderError('NOT_AVAILABLE', m, { quota: true });
    if (e?.nxTimeout || /took longer|did not answer|stopped sending/i.test(m)) return new ProviderError(/offline/i.test(m) ? 'NETWORK' : 'TIMEOUT', m);
    if (e?.status === 401 || e?.status === 403) return new ProviderError('AUTH', m);
    if (/Could not reach|offline/i.test(m)) return new ProviderError('NETWORK', m);
    return new ProviderError('PROVIDER_FAILED', m);
  };
  const run = async (image, opts) => {
    let r; try { r = await GEN.imageTo3D(image, svc, { ...opts, engine }); } catch (e) { throw asError(e); }
    if (!r?.url) throw new ProviderError('NO_OUTPUT');
    const bytes = await fetchBytes(r.url); return { bytes, format: 'glb', name: engine + '.glb', modelId: engine, url: r.url, via: r.via };
  };
  return {
    id: 'hf-' + engine, name: NAMES[engine] + ' (free, Hugging Face)', kind: 'ai', runsOn: 'remote-free', paid: false, modelId: engine, modelVersion: space,
    licence: { code: L.licence || 'see the model page', weights: space, sell: L.sell || '' }, space,
    async health() { return spaceHealth(space, { fetch: f }); },
    capabilities() { return { image: true, text: true, maxImageMB: 10, formats: ['glb'] }; },
    async generateFromImage(input, opts = {}) {
      const image = input?.blob || input?.url ? input : input?.bytes ? { blob: new Blob([input.bytes], { type: input.mime || 'image/png' }) } : null;
      if (!image) throw new ProviderError('BAD_INPUT', 'A picture is needed.');
      return run(image, opts);
    },
    async generateFromText(input, opts = {}) {
      const words = String(input?.text || '').trim(); if (!words) throw new ProviderError('BAD_INPUT', 'Words are needed.');
      let pic; try { pic = await GEN.wordsToImage(words, svc, opts); } catch (e) { throw asError(e); }
      const out = await run(pic, opts); return { ...out, picture: pic.url || null, note: 'Made in two steps: a FLUX picture of the words, then ' + NAMES[engine] + ' (not native text-to-3D).' };
    },
    async getJobStatus() { throw new ProviderError('UNSUPPORTED', 'Hugging Face jobs report progress while they run.'); },
    async cancelJob() { return null; },
    dispose() { },
  };
}

// fal.ai: optional, PAID per model with the buyer's own key; never chosen automatically
export function makeFalProvider(engine, { key = '', fetch: f = globalThis.fetch } = {}) {
  const ep = GEN.FAL[engine]; if (!ep) throw new Error('fal.ai has no ' + engine);
  return {
    id: 'fal-' + engine, name: (NAMES[engine] || engine) + ' (fal.ai, paid)', kind: 'ai', runsOn: 'remote-paid', paid: true, price: ep.price, modelId: ep.id, modelVersion: null,
    licence: { code: (GEN.LICENCES[LIC[engine]] || {}).licence || 'fal.ai terms', weights: ep.id, sell: (GEN.LICENCES[LIC[engine]] || {}).sell || '' },
    async health() { return key ? { ok: null, stage: 'UNKNOWN', detail: 'charges about US $' + ep.price.toFixed(2) + ' per model to your fal.ai account' } : { ok: false, stage: 'NO_KEY', detail: 'needs your own fal.ai key (paid)' }; },
    capabilities() { return { image: true, text: false, maxImageMB: 10, formats: ['glb'] }; },
    async generateFromImage(input, opts = {}) {
      if (!key) throw new ProviderError('AUTH', 'fal.ai needs your own key.');
      const r = await GEN.imageTo3D(input, { kind: 'fal', key, fetch: f }, { ...opts, engine }).catch(e => { throw new ProviderError('PROVIDER_FAILED', String(e?.message || e)); });
      return { url: r.url, format: 'glb', modelId: ep.id, cost: r.cost ?? ep.price };
    },
    async generateFromText() { throw new ProviderError('UNSUPPORTED', 'Use words → picture first.'); },
    async getJobStatus() { throw new ProviderError('UNSUPPORTED'); }, async cancelJob() { return null; }, dispose() { },
  };
}

// The free engines in the order to try, after a health check: broken ones are left out (with the reason), unknown
// ones are kept. Paid providers are never in this list.
export async function healthyOrder(engines, opts = {}) {
  const checks = await Promise.all(engines.map(async e => ({ engine: e, space: (opts.spaces || {})[e] || GEN.HF_DEFAULTS[e], h: await spaceHealth((opts.spaces || {})[e] || GEN.HF_DEFAULTS[e], opts) })));
  return { use: checks.filter(c => c.h.ok !== false).map(c => c.engine), skipped: checks.filter(c => c.h.ok === false).map(c => ({ engine: c.engine, name: NAMES[c.engine], why: c.h.detail })), checks };
}
