// NEXORA 3D STUDIO G1 — source preservation without a browser.  node tests/ai-source-preservation.mjs
// Checks the immutable asset store, the project file round trip, and that the in-app GLB inspector agrees with an
// independent reader (pygltflib, results stored by tests/make-glb-fixtures.py). The fixtures are Blender test files, not AI.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
import * as A from '../ai/assets/asset-store.js'; import { inspectGLB, describeGLB } from '../ai/assets/glb-inspect.js'; import * as S from '../nx-scene.js';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const FX = path.join(HERE, 'fixtures', 'glb');
let pass = 0, fail = 0; const rows = [];
const t = (name, ok, detail = '') => { (ok ? pass++ : fail++); rows.push({ name, ok: !!ok, detail: String(detail) }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== '' ? ': ' + detail : '')); };
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const files = ['textured-pbr-two-meshes', 'vertex-colours', 'plain-shape', 'no-mesh'];

// 1. the inspector agrees with pygltflib on every fixture
for (const f of files) {
  const bytes = new Uint8Array(fs.readFileSync(path.join(FX, f + '.glb'))); const want = JSON.parse(fs.readFileSync(path.join(FX, f + '.expected.json'), 'utf8'));
  t(`${f}: fixture checksum matches the independent record`, sha(bytes) === want.sha256, want.sha256.slice(0, 12));
  const r = inspectGLB(bytes);
  t(`${f}: meshes / primitives`, r.meshes === want.meshes && r.primitives === want.primitives, `${r.meshes}/${r.primitives} vs ${want.meshes}/${want.primitives}`);
  t(`${f}: triangles`, r.triangles === want.triangles, `${r.triangles} vs ${want.triangles}`);
  t(`${f}: textures and images`, r.textures === want.textures && r.images.length === want.images.length && r.images.every((im, i) => im.mimeType === want.images[i].mimeType && im.valid), `${r.textures} textures, ${r.images.length} images, all valid: ${r.images.every(i => i.valid)}`);
  t(`${f}: UV sets and vertex colours`, r.uvSets === want.uv && r.vertexColourSets === want.vertexColours, `uv ${r.uvSets}/${want.uv}, colour ${r.vertexColourSets}/${want.vertexColours}`);
  const mOk = r.materials.length === want.materials.length && r.materials.every((m, i) => { const w = want.materials[i]; return m.name === w.name && !!m.baseColorTexture === w.baseColorTexture && !!m.metallicRoughnessTexture === w.metallicRoughnessTexture && !!m.normalTexture === w.normalTexture && m.alphaMode === w.alphaMode && Math.abs(m.metallicFactor - w.metallicFactor) < 1e-3 && Math.abs(m.roughnessFactor - w.roughnessFactor) < 1e-3 && m.baseColorFactor.every((x, k) => Math.abs(x - w.baseColorFactor[k]) < 1e-3); });
  t(`${f}: materials, PBR maps, factors, alpha mode`, mOk, r.materials.map(m => `${m.name}[${['baseColorTexture', 'metallicRoughnessTexture', 'normalTexture'].filter(k => m[k]).length} maps,${m.alphaMode}]`).join(' '));
  const nOk = r.nodes.length === want.nodes.length && r.nodes.every((n, i) => { const w = want.nodes[i]; const close = (a, b) => a.every((x, k) => Math.abs(x - b[k]) < 1e-3); return n.name === w.name && n.mesh === w.mesh && close(n.translation, w.translation) && close(n.rotation, w.rotation) && close(n.scale, w.scale); });
  t(`${f}: node names and transforms`, nOk, r.nodes.map(n => n.name).join(', ') || '(none)');
  t(`${f}: plain-language summary written`, describeGLB(r).length >= 3, describeGLB(r)[1]);
}
// 2. the inspector refuses damaged files instead of guessing
{ const b = new Uint8Array(fs.readFileSync(path.join(FX, 'plain-shape.glb')));
  let e1 = ''; try { inspectGLB(b.slice(0, b.length - 100)); } catch (e) { e1 = e.message; } t('cut-short GLB is refused', /cut short/.test(e1), e1);
  let e2 = ''; try { inspectGLB(new TextEncoder().encode('solid x\nendsolid')); } catch (e) { e2 = e.message; } t('non-GLB bytes are refused', /Not a GLB/.test(e2), e2); }

// 3. the asset store: exact bytes, checksum, immutability, versions, metadata kept apart
const project = S.newProject('G1 test');
const tex = new Uint8Array(fs.readFileSync(path.join(FX, 'textured-pbr-two-meshes.glb'))); const plain = new Uint8Array(fs.readFileSync(path.join(FX, 'plain-shape.glb')));
const a1 = await A.addSourceAsset(project, tex, { filename: 'robot.glb', meta: { provider: 'Test provider', model: 'fixture', jobId: 'job-1', inputMethod: 'photo', secretKey: 'should-not-be-kept' } });
t('new asset created with a stable id from its checksum', a1.created && a1.id === 'src-' + sha(tex).slice(0, 24), a1.id);
t('stored checksum is the SHA-256 of the exact bytes', a1.asset.sha256 === sha(tex));
t('metadata kept separately from the bytes (allowed keys only)', a1.asset.meta.provider === 'Test provider' && a1.asset.meta.jobId === 'job-1' && !('secretKey' in a1.asset.meta), JSON.stringify(a1.asset.meta));
tex[100] ^= 0xff; const back1 = await A.getSourceBytes(project, a1.id); tex[100] ^= 0xff;
t('changing the caller\'s buffer afterwards does not change the stored file', back1.ok && sha(back1.bytes) === sha(tex));
const a2 = await A.addSourceAsset(project, tex, { meta: { jobId: 'job-2' } });
t('the same bytes again reuse the first asset (not overwritten, use recorded)', !a2.created && a2.id === a1.id && a2.asset.uses.join() === 'job-1,job-2' && a2.asset.filename === 'robot.glb');
const a3 = await A.addSourceAsset(project, plain, { meta: { jobId: 'job-3' } });
t('different bytes make a separate asset (a new version)', a3.created && a3.id !== a1.id && Object.keys(project.assets).length === 2);
project.assets['src-' + sha(plain).slice(0, 24)].sha256 = 'f'.repeat(64);
let ow = ''; try { await A.addSourceAsset(project, plain); } catch (e) { ow = e.message; } project.assets['src-' + sha(plain).slice(0, 24)].sha256 = sha(plain);
t('an id clash with different contents is refused, nothing overwritten', /not overwritten/.test(ow), ow);
let emp = ''; try { await A.addSourceAsset(project, new Uint8Array(0)); } catch (e) { emp = e.message; } t('empty AI output is refused (nothing fake kept)', /no bytes/.test(emp), emp);

// 4. project file round trip (save → load) keeps the bytes and the checksum
const g = S.makeGroup('Robot', { gen: { method: 'AI Studio', source: { assetId: a1.id, sha256: a1.asset.sha256 } } }); project.objects.push(g);
const text = S.serialize(project); const re = S.parseProject(text);
const rb = await A.getSourceBytes(re, a1.id);
t('saved and reopened project returns byte-identical original', rb.ok && Buffer.compare(Buffer.from(rb.bytes), Buffer.from(fs.readFileSync(path.join(FX, 'textured-pbr-two-meshes.glb')))) === 0, rb.ok ? sha(rb.bytes).slice(0, 12) : rb.message);
t('reopened group still points at its original', re.objects.find(o => o.name === 'Robot')?.gen?.source?.sha256 === a1.asset.sha256);
t('both versions survive the round trip', Object.keys(re.assets).length === 2);
const re2 = S.parseProject(S.serialize(re)); const rb2 = await A.getSourceBytes(re2, a1.id);
t('a second save/reopen is still byte-identical', rb2.ok && sha(rb2.bytes) === a1.asset.sha256);
// older project files (no assets) still open
const old = JSON.parse(text); delete old.assets; const reo = S.parseProject(JSON.stringify(old));
t('older project files without originals still open', reo && typeof reo.assets === 'object' && Object.keys(reo.assets).length === 0 && reo.objects.length === 1);
// 5. missing / corrupt originals are reported, never silently used
const cor = S.parseProject(text); cor.assets[a1.id].data = cor.assets[a1.id].data.slice(0, -8) + 'AAAAAAAA';
const rc = await A.getSourceBytes(cor, a1.id); t('a damaged original is reported as damaged', !rc.ok && rc.problem === 'corrupted', rc.message);
const cut = S.parseProject(text); cut.assets[a1.id].data = cut.assets[a1.id].data.slice(0, 400); const rcut = await A.getSourceBytes(cut, a1.id);
t('a truncated original is reported as damaged', !rcut.ok && rcut.problem === 'corrupted', rcut.message);
const mis = S.parseProject(text); delete mis.assets[a1.id]; const rm = await A.getSourceBytes(mis, a1.id);
t('a missing original is reported as missing', !rm.ok && rm.problem === 'missing', rm.message);
const bad = JSON.parse(text); bad.assets['src-zzz'] = { id: 'src-zzz', data: 'x' }; bad.assets[a1.id].sha256 = 'nothex'; const rbad = S.parseProject(JSON.stringify(bad));
t('malformed asset records in a file are dropped on load', !rbad.assets['src-zzz'] && !rbad.assets[a1.id] && Object.keys(rbad.assets).length === 1);
// 6. undo history does not copy the originals (they are kept once, and undo never removes them)
const h = new S.History(10); h.push(project, 'x'); t('undo snapshots do not include the original files', !h.undoStack[0].state.includes(project.assets[a1.id].data.slice(0, 200)));
project.objects = []; h.undo(project); t('undo leaves the kept originals in place', Object.keys(project.assets).length === 2);

fs.writeFileSync(path.join(HERE, 'ai-source-preservation-report.json'), JSON.stringify({ at: new Date().toISOString(), pass, fail, rows, note: 'Fixtures are Blender test files, not AI output.' }, null, 1));
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
