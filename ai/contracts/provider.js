// NEXORA 3D STUDIO v17k.4 — the contract every AI 3D provider follows, and the shape of a generation job.
// Plain ES module, no dependencies; runs in the browser and in Node (tests).
//
// A provider is an object with:
//   id, name, kind ('ai' | 'template'), runsOn ('browser' | 'local-server' | 'remote-free' | 'remote-paid'),
//   paid (true only if it costs money per run), licence: { code, weights, sell }
//   async health()                         -> { ok, detail }                      is it usable right now?
//   capabilities()                         -> { image: bool, text: bool, maxImageMB, formats: ['glb'|'stl'|...] }
//   async generateFromImage(input, opts)   -> job  (input: { bytes: Uint8Array, mime }), or throws UNSUPPORTED
//   async generateFromText(input, opts)    -> job  (input: { text }), or throws UNSUPPORTED
//   async getJobStatus(jobId)              -> job
//   async cancelJob(jobId)                 -> job
//   dispose()
// A provider that cannot do something says so in capabilities() and throws ProviderError('UNSUPPORTED').
// A template provider has kind 'template' and its results are never labelled AI.

export const JOB_STATES = ['queued', 'preprocessing', 'generating', 'postprocessing', 'validating', 'completed', 'failed', 'cancelled'];
export const FINAL_STATES = new Set(['completed', 'failed', 'cancelled']);
// which state may follow which (anything may go to failed or cancelled until the job is final)
const NEXT = { queued: ['preprocessing', 'generating'], preprocessing: ['generating'], generating: ['postprocessing', 'validating'], postprocessing: ['validating'], validating: ['completed'] };

export const ERROR_CODES = {
  UNSUPPORTED: 'This provider cannot do that.',
  NOT_AVAILABLE: 'This provider is not available right now.',
  BAD_INPUT: 'The input was refused.',
  TOO_LARGE: 'The input is too large.',
  TIMEOUT: 'The provider took too long.',
  NETWORK: 'The provider could not be reached.',
  AUTH: 'The provider refused the key or token.',
  PROVIDER_FAILED: 'The provider reported a failure.',
  NO_OUTPUT: 'The provider finished without a 3D file.',
  VALIDATION_FAILED: 'The 3D file did not pass NEXORA\'s checks.',
  CANCELLED: 'The job was cancelled.',
  BAD_PROVIDER: 'This provider does not follow the NEXORA provider contract.',
};

export class ProviderError extends Error {
  constructor(code, message, extra = {}) { super(message || ERROR_CODES[code] || code); this.name = 'ProviderError'; this.code = ERROR_CODES[code] ? code : 'PROVIDER_FAILED'; Object.assign(this, extra); }
}

const REQUIRED = ['health', 'capabilities', 'generateFromImage', 'generateFromText', 'getJobStatus', 'cancelJob', 'dispose'];
// Checks that an object really is a provider; returns a list of problems (empty = fine).
export function contractProblems(p) {
  const bad = [];
  if (!p || typeof p !== 'object') return ['not an object'];
  for (const k of ['id', 'name']) if (typeof p[k] !== 'string' || !p[k]) bad.push(`missing ${k}`);
  if (!['ai', 'template'].includes(p.kind)) bad.push('kind must be "ai" or "template"');
  if (!['browser', 'local-server', 'remote-free', 'remote-paid'].includes(p.runsOn)) bad.push('runsOn must be browser, local-server, remote-free or remote-paid');
  if (typeof p.paid !== 'boolean') bad.push('paid must be true or false');
  if (p.runsOn === 'remote-paid' && !p.paid) bad.push('a remote-paid provider must say paid: true');
  if (!p.licence || typeof p.licence.code !== 'string') bad.push('missing licence.code');
  for (const m of REQUIRED) if (typeof p[m] !== 'function') bad.push(`missing ${m}()`);
  if (typeof p.capabilities === 'function') {
    let c; try { c = p.capabilities(); } catch (e) { bad.push('capabilities() threw: ' + e.message); }
    if (c && (typeof c.image !== 'boolean' || typeof c.text !== 'boolean')) bad.push('capabilities() must say image: true/false and text: true/false');
  }
  return bad;
}

let seq = 0;
export function newJobId(providerId) { seq = (seq + 1) % 1e6; return `${providerId}-${Date.now().toString(36)}-${seq.toString(36)}-${Math.random().toString(36).slice(2, 7)}`; }

// A fresh job record. Every field ChatGPT's spec lists is here from the start.
export function makeJob(provider, { inputType, modelId = null, modelVersion = null } = {}) {
  return {
    id: newJobId(provider.id), providerId: provider.id, providerKind: provider.kind, paid: !!provider.paid,
    modelId: modelId || provider.modelId || null, modelVersion: modelVersion || provider.modelVersion || null,
    inputType, state: 'queued', progress: null, startedAt: new Date().toISOString(), finishedAt: null,
    output: null,        // { format, bytes (length), name, triangles, sizeMM }
    validation: null,    // NEXORA's own check of the output mesh
    error: null,         // { code, message }
    history: [{ state: 'queued', at: new Date().toISOString() }],
  };
}

// Moves a job to a new state, refusing impossible moves (a finished job never changes again).
export function advance(job, state, patch = {}) {
  if (!JOB_STATES.includes(state)) throw new ProviderError('BAD_PROVIDER', 'Unknown job state ' + state);
  if (FINAL_STATES.has(job.state)) throw new ProviderError('BAD_PROVIDER', `Job ${job.id} is already ${job.state}`);
  const ok = state === 'failed' || state === 'cancelled' || (NEXT[job.state] || []).includes(state);
  if (!ok) throw new ProviderError('BAD_PROVIDER', `A job cannot go from ${job.state} to ${state}`);
  job.state = state; Object.assign(job, patch); job.history.push({ state, at: new Date().toISOString() });
  if (FINAL_STATES.has(state)) job.finishedAt = new Date().toISOString();
  if (state === 'completed' && (!job.output || !job.validation || !job.validation.ok)) throw new ProviderError('BAD_PROVIDER', 'A job can only complete with an output that passed validation');
  return job;
}

export function fail(job, code, message) {
  if (FINAL_STATES.has(job.state)) return job;
  return advance(job, code === 'CANCELLED' ? 'cancelled' : 'failed', { error: { code, message: message || ERROR_CODES[code] || code } });
}

// What the person sees: a template result is never called AI, and a paid provider always says so.
export function originLabel(job, provider) {
  if (!job) return '';
  if (job.providerKind === 'template') return `Made from a NEXORA template (${provider?.name || job.providerId}), not by AI.`;
  const where = { browser: 'in this browser', 'local-server': 'on your own computer', 'remote-free': 'on a free online service', 'remote-paid': 'on a paid online service' }[provider?.runsOn] || '';
  return `Made by AI: ${provider?.name || job.providerId}${job.modelId ? ' (' + job.modelId + (job.modelVersion ? ' ' + job.modelVersion : '') + ')' : ''} ${where}.`;
}
