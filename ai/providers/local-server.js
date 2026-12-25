// NEXORA 3D STUDIO v17k.4 — browser client for one provider inside the local AI service (ai/server/app.py).
// It follows ai/contracts/provider.js. `fetch` can be passed in for tests.
import { ProviderError } from '../contracts/provider.js';
import { apiURL } from '../security/local-link.js';

const sleep = (ms, signal) => new Promise((ok, bad) => { const t = setTimeout(ok, ms); signal?.addEventListener('abort', () => { clearTimeout(t); bad(signal.reason || new ProviderError('CANCELLED')); }, { once: true }); });

export function makeLocalServerProvider(info, { origin, fetch: f = globalThis.fetch, pollMs = 1000 } = {}) {
  let token = null; const remote = new Map(); // our job id -> service job id
  async function call(path, init = {}) {
    let r; try { r = await f(apiURL(origin, path), { ...init, credentials: 'same-origin', headers: { ...(init.headers || {}), ...(token ? { 'X-Nexora-Token': token } : {}) } }); }
    catch (e) { throw new ProviderError('NETWORK', 'The NEXORA AI service on this computer is not answering (is it still running?).'); }
    if (!r.ok) {
      let j = null; try { j = await r.json(); } catch { }
      const code = j?.error?.code; const msg = j?.error?.message || `the service answered ${r.status}`;
      throw new ProviderError(r.status === 401 || r.status === 403 ? 'AUTH' : r.status === 413 ? 'TOO_LARGE' : r.status === 415 ? 'BAD_INPUT' : code === 'UNSUPPORTED' ? 'UNSUPPORTED' : r.status === 404 ? 'NOT_AVAILABLE' : 'PROVIDER_FAILED', msg);
    }
    return r;
  }
  async function session() { if (!token) { const j = await (await call('/api/session')).json(); token = j.token; } }
  async function follow(jobId, signal, onProgress) {
    for (;;) {
      if (signal?.aborted) throw signal.reason || new ProviderError('CANCELLED');
      const j = await (await call(`/api/jobs/${encodeURIComponent(jobId)}`)).json();
      if (j.progress) onProgress?.(j.progress);
      if (j.state === 'validating') {
        const r = await call(`/api/jobs/${encodeURIComponent(jobId)}/result`);
        return { bytes: new Uint8Array(await r.arrayBuffer()), format: j.output?.format, name: j.output?.name, modelId: j.modelId, modelVersion: j.modelVersion, remoteJobId: jobId };
      }
      if (j.state === 'failed') throw new ProviderError(j.error?.code || 'PROVIDER_FAILED', j.error?.message);
      if (j.state === 'cancelled') throw new ProviderError('CANCELLED');
      await sleep(pollMs, signal);
    }
  }
  const p = {
    id: info.id, name: info.name, kind: info.kind === 'template' ? 'template' : 'ai', runsOn: 'local-server', paid: false,
    modelId: info.modelId || null, modelVersion: info.modelVersion || null, licence: info.licence || { code: 'unknown' },
    async health() { try { const j = await (await call('/api/health')).json(); const me = j.providers.find(x => x.id === info.id); return me ? me.health : { ok: false, detail: 'the service no longer lists this provider' }; } catch (e) { return { ok: false, detail: e.message }; } },
    capabilities() { const c = info.capabilities || {}; return { image: !!c.image, text: !!c.text, maxImageMB: c.maxImageMB || 20, formats: c.formats || [] }; },
    async generateFromImage(input, opts = {}) {
      if (!p.capabilities().image) throw new ProviderError('UNSUPPORTED', `${p.name} cannot make a model from a picture.`);
      await session();
      const r = await call(`/api/jobs?provider=${encodeURIComponent(info.id)}&options=${encodeURIComponent(JSON.stringify(opts.options || {}))}`, { method: 'POST', headers: { 'Content-Type': input.mime || 'image/png' }, body: input.bytes });
      const j = await r.json(); remote.set(opts.jobId || j.id, j.id);
      try { return await follow(j.id, opts.signal, opts.onProgress); } catch (e) { if (opts.signal?.aborted) await p.cancelJob(j.id).catch(() => { }); throw e; }
    },
    async generateFromText(input, opts = {}) {
      if (!p.capabilities().text) throw new ProviderError('UNSUPPORTED', `${p.name} cannot make a model from words.`);
      await session();
      const r = await call(`/api/jobs?provider=${encodeURIComponent(info.id)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: input.text, options: opts.options || {} }) });
      const j = await r.json(); remote.set(opts.jobId || j.id, j.id);
      try { return await follow(j.id, opts.signal, opts.onProgress); } catch (e) { if (opts.signal?.aborted) await p.cancelJob(j.id).catch(() => { }); throw e; }
    },
    async getJobStatus(jobId) { return (await call(`/api/jobs/${encodeURIComponent(remote.get(jobId) || jobId)}`)).json(); },
    async cancelJob(jobId) { await session(); return (await call(`/api/jobs/${encodeURIComponent(remote.get(jobId) || jobId)}`, { method: 'DELETE' })).json(); },
    // NEXORA reports its own mesh check back, so the service's job ends completed or failed too
    async reportValidation(remoteJobId, v) { await session(); return (await call(`/api/jobs/${encodeURIComponent(remoteJobId)}/validation`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) })).json(); },
    dispose() { token = null; remote.clear(); },
  };
  return p;
}

// asks the service which providers it has; returns [] when no service is running here
export async function discoverLocalProviders({ origin, fetch: f = globalThis.fetch, timeoutMs = 2500 } = {}) {
  if (!origin) return { connected: false, reason: 'NEXORA is not open from the local AI service (start it with: python ai/server/app.py)', providers: [] };
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await f(apiURL(origin, '/api/health'), { signal: ctl.signal, credentials: 'same-origin' });
    // a plain web server (no NEXORA service at this address) answers 404 or a page, not the service's JSON
    if (r.status === 404) return { connected: false, noService: true, reason: 'no NEXORA AI service at this address', providers: [] };
    if (!r.ok) return { connected: false, reason: `the local service answered ${r.status}`, providers: [] };
    let j; try { j = await r.json(); } catch { return { connected: false, noService: true, reason: 'no NEXORA AI service at this address', providers: [] }; }
    if (!Array.isArray(j?.providers)) return { connected: false, noService: true, reason: 'no NEXORA AI service at this address', providers: [] };
    return { connected: true, providers: (j.providers || []).map(info => ({ info, provider: makeLocalServerProvider(info, { origin, fetch: f }) })) };
  } catch (e) { return { connected: false, reason: 'no local AI service is answering', providers: [] }; }
  finally { clearTimeout(t); }
}
