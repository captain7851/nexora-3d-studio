// NEXORA 3D STUDIO G1 — immutable source assets. The exact bytes an AI provider returned are kept in the project,
// with a SHA-256 checksum and the generation details stored beside them (not inside them). An asset is never
// changed or overwritten: the same bytes give the same asset; different bytes give a new asset (a new version).
// Printable versions are made from a copy and never written back here.
// project.assets = { [id]: { id, sha256, size, mime, filename, createdAt, meta: {...}, data: base64 } }

export async function sha256Hex(u8) {
  const d = await globalThis.crypto.subtle.digest('SHA-256', u8);
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
export function toB64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
export function fromB64(b64) { const s = atob(b64); const u8 = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i); return u8; }

const META_KEYS = ['provider', 'via', 'model', 'modelVersion', 'licence', 'inputMethod', 'prompt', 'jobId', 'runsOn', 'kind'];

// returns { id, created: true|false, asset }; throws only if an asset of this id exists with different bytes
export async function addSourceAsset(project, bytes, { mime = 'model/gltf-binary', filename = 'model.glb', meta = {} } = {}) {
  if (!(bytes instanceof Uint8Array) || !bytes.length) throw new Error('There is no file to keep (the AI returned no bytes).');
  const copy = Uint8Array.from(bytes); // never keep a reference the caller could still change
  const sha256 = await sha256Hex(copy); const id = 'src-' + sha256.slice(0, 24);
  project.assets = project.assets && typeof project.assets === 'object' ? project.assets : {};
  const had = project.assets[id];
  if (had) {
    if (had.sha256 !== sha256) throw new Error('An original model with this id already exists with different contents; it was not overwritten.');
    // same bytes made again: keep the first record, remember the extra use
    had.uses = Array.isArray(had.uses) ? had.uses : []; if (meta.jobId && !had.uses.includes(meta.jobId)) had.uses.push(String(meta.jobId).slice(0, 80));
    return { id, created: false, asset: had };
  }
  const m = {}; for (const k of META_KEYS) if (meta[k] != null) m[k] = String(meta[k]).slice(0, 400);
  const asset = { id, sha256, size: copy.length, mime: String(mime).slice(0, 80), filename: String(filename).replace(/[^A-Za-z0-9._ -]/g, '_').slice(0, 80) || 'model.glb', createdAt: new Date().toISOString(), meta: m, uses: meta.jobId ? [String(meta.jobId).slice(0, 80)] : [], data: toB64(copy) };
  project.assets[id] = asset;
  return { id, created: true, asset };
}

// the original bytes, checked against the stored checksum; never returns bytes that do not match
export async function getSourceBytes(project, id) {
  const a = project?.assets?.[id];
  if (!a) return { ok: false, problem: 'missing', message: 'The original AI model is missing from this project.' };
  let bytes; try { bytes = fromB64(a.data); } catch { return { ok: false, problem: 'corrupted', message: 'The original AI model is damaged in this project (its data cannot be read).' }; }
  if (bytes.length !== a.size) return { ok: false, problem: 'corrupted', message: `The original AI model is damaged: ${bytes.length} bytes stored, ${a.size} expected.` };
  const sha = await sha256Hex(bytes);
  if (sha !== a.sha256) return { ok: false, problem: 'corrupted', message: 'The original AI model is damaged: its checksum no longer matches.' };
  return { ok: true, bytes, asset: a };
}

// for project files: keep only well-formed records (checksums are checked when an asset is used)
export function cleanAssets(o) {
  const out = {}; if (!o || typeof o !== 'object') return out;
  for (const [id, a] of Object.entries(o)) {
    if (!/^src-[0-9a-f]{24}$/.test(id) || !a || typeof a !== 'object') continue;
    if (typeof a.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(a.sha256) || a.id !== id || !a.sha256.startsWith(id.slice(4))) continue;
    if (typeof a.data !== 'string' || typeof a.size !== 'number') continue;
    const meta = {}; if (a.meta && typeof a.meta === 'object') for (const k of META_KEYS) if (typeof a.meta[k] === 'string') meta[k] = a.meta[k].slice(0, 400);
    out[id] = { id, sha256: a.sha256, size: a.size, mime: String(a.mime || 'model/gltf-binary').slice(0, 80), filename: String(a.filename || 'model.glb').slice(0, 80), createdAt: String(a.createdAt || ''), meta, uses: Array.isArray(a.uses) ? a.uses.filter(x => typeof x === 'string').slice(0, 50) : [], data: a.data };
  }
  return out;
}
