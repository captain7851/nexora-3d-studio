// NEXORA 3D STUDIO v17k.4 — the deterministic template route as a provider. Its kind is 'template', so every job it
// makes is labelled "Made from a NEXORA template, not by AI". `build(text)` is passed in by the app and returns an
// STL (Uint8Array) of the template that matches the words, or null when no tested template matches.
import { ProviderError } from '../contracts/provider.js';

export function makeTemplateProvider({ build, name = 'NEXORA tested templates' } = {}) {
  if (typeof build !== 'function') throw new Error('makeTemplateProvider needs build(text)');
  return {
    id: 'nexora-templates', name, kind: 'template', runsOn: 'browser', paid: false, modelId: 'nexora-templates', modelVersion: 'v17k',
    licence: { code: 'NEXORA', weights: 'none', sell: 'Your own designs.' },
    async health() { return { ok: true, detail: 'always available, no AI needed' }; },
    capabilities() { return { image: false, text: true, maxImageMB: 0, formats: ['stl'] }; },
    async generateFromImage() { throw new ProviderError('UNSUPPORTED', 'Templates are chosen from words, not from a picture.'); },
    async generateFromText(input) {
      const bytes = await build(String(input?.text || ''));
      if (!bytes) throw new ProviderError('UNSUPPORTED', 'No tested NEXORA template matches those words.');
      return { bytes, format: 'stl', name: 'template.stl', modelId: 'nexora-templates' };
    },
    async getJobStatus() { throw new ProviderError('UNSUPPORTED', 'Template jobs finish at once.'); },
    async cancelJob() { return null; },
    dispose() { },
  };
}
