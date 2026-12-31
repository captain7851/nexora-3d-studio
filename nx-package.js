// NEXORA 3D STUDIO — Etsy product package (pure, no DOM). One ZIP per product version that a buyer can open first time:
// STL/ and 3MF/ files, README.txt (what you bought, sizes, how to print, limits, licence), QA-PASSPORT.txt (every check and
// its evidence) and SHA256SUMS.txt. Etsy (help article 115015628347, checked 30 Dec 2026): up to 5 files per listing,
// 20 MB each; STL and ZIP are allowed, 3MF is not, so 3MF goes inside the ZIP.
export const ETSY = { maxFiles: 5, maxBytes: 20 * 1024 * 1024, nameMax: 70 };

export const safeName = s => String(s || 'model').normalize('NFKD').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 40) || 'model';
export function productId(rootId) { let h = 2166136261; for (const c of String(rootId)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return 'NX-' + (h >>> 0).toString(36).toUpperCase().padStart(7, '0'); }
export function packageName(name, version) { return `${safeName(name)}_v${version}.zip`; }

// binary STL: 80-byte header, triangle count, 50 bytes per triangle
export function stlInfo(u8) {
  if (!u8 || u8.length < 84) return { ok: false, why: 'too short to be an STL' };
  const n = new DataView(u8.buffer, u8.byteOffset, u8.byteLength).getUint32(80, true);
  if (84 + 50 * n !== u8.length) return { ok: false, why: `says ${n} triangles but the size does not match` };
  if (n === 0) return { ok: false, why: 'has no triangles' };
  return { ok: true, triangles: n };
}

// entries: [{ name, data: Uint8Array }] as they go into the zip. reread: { name: Uint8Array } read back from the built zip.
export function checkPackage(entries, reread, zipBytes, need = { stl: true, mf: true }) {
  const out = []; const add = (ok, what) => out.push({ ok, what });
  const names = entries.map(e => e.name);
  add(new Set(names).size === names.length, 'no file appears twice');
  for (const e of entries) {
    if (!e.data || !e.data.length) add(false, e.name + ' is empty');
    const back = reread && reread[e.name];
    add(!!back && back.length === e.data.length && back.every((v, i) => v === e.data[i]), e.name + ' reads back from the ZIP byte for byte');
    if (/\.stl$/i.test(e.name)) { const s = stlInfo(e.data); add(s.ok, e.name + (s.ok ? ` is a valid STL (${s.triangles} triangles)` : ' ' + s.why)); }
    if (/\.3mf$/i.test(e.name)) add(e.data.length > 4 && e.data[0] === 0x50 && e.data[1] === 0x4b, e.name + ' is a 3MF (zip) file');
  }
  if (need.stl) add(names.some(n => /\.stl$/i.test(n)), 'an STL file is included');
  if (need.mf) add(names.some(n => /\.3mf$/i.test(n)), 'a 3MF file is included');
  add(names.includes('README.txt'), 'README.txt is included');
  add(zipBytes.length <= ETSY.maxBytes, `ZIP is ${(zipBytes.length / 1048576).toFixed(2)} MB (Etsy limit 20 MB per file)`);
  return { ok: out.every(c => c.ok), checks: out };
}

const mm = v => (Math.round(v * 10) / 10).toFixed(1);
// meta: { name, id, version, date, size [w,h,d] mm, depthLabel, profile (profileOf), qa (productionQA result), files [{name,bytes}],
//         printed {result,at,printer,material,measured}, licence, shop }
export function readmeText(m) {
  const L = [];
  L.push(`${m.name}`, `Product ${m.id}, version ${m.version}, ${m.date}`, '');
  L.push('WHAT YOU BOUGHT', 'This is a digital file to 3D print yourself. No physical item is shipped.', '');
  L.push('FILES IN THIS DOWNLOAD');
  for (const f of m.files) L.push(`- ${f.name} (${(f.bytes / 1024).toFixed(0)} KB)${/\.stl$/i.test(f.name) ? ': opens in every slicer' : /\.3mf$/i.test(f.name) ? ': same model, for PrusaSlicer, Bambu Studio, OrcaSlicer, Cura' : ''}`);
  L.push('If the download is a ZIP, unzip it first (right-click > Extract All on Windows, double-click on Mac). Download from a web browser, not the Etsy app.', '');
  if (m.size) L.push('SIZE', `${mm(m.size[0])} x ${mm(m.size[1])} x ${mm(m.size[2])} mm (width x height x depth), units: millimetres.`, `Depth: ${m.depthLabel}.`, ...(m.cut > 0 ? [`Measured from the print file itself. The bottom ${m.cut} mm was cut flat so it sits on the bed without supports.`] : ['Measured from the print file itself.']), 'If it looks tiny in your slicer, the slicer is set to inches: set units to mm or scale by 2540 %.', '');
  if (m.assembly) L.push(m.assembly, '');
  if (m.hardware) L.push(m.hardware, '');
  if (m.moving && m.moving.length) L.push('MOVING PARTS', `${m.moving.join(', ')} move${m.moving.length > 1 ? '' : 's'}. After printing, move ${m.moving.length > 1 ? 'them' : 'it'} gently a few times to free it; if it sticks, check the slicer did not fill the gap (use the 0.2 mm layer setting and no brim inside joints).`, '');
  L.push('HOW TO PRINT');
  L.push(`Checked for: ${m.profile.label}. Suggested layer height ${m.profile.layer} mm, walls ${m.profile.minWall} mm or more.`);
  const p = m.printed && m.printed.result === 'worked' ? m.printed : null;
  L.push(p ? `Test print: printed successfully on ${String(p.at).slice(0, 10)}${p.printer ? ' on ' + p.printer : ''}${p.material ? ' in ' + p.material : ''}${p.measured ? ', measured ' + p.measured : ''}.` : 'Test print: these settings are recommendations; this version has not been test-printed by the seller.');
  if (m.supports) L.push(m.supports.needed ? `Supports: needed. ${m.supports.slicer || 'The slicer'} warned: ${(m.supports.warnings || []).join('; ') || 'overhangs'}. Turn on supports (tree supports leave fewer marks).` : `Supports: not needed in ${m.supports.slicer || 'the slicer'} test.`);
  else L.push('Supports: not checked yet; the slicer preview shows whether your printer needs them.');
  L.push('Check the slicer preview before printing. Results depend on your printer, filament and calibration.', '');
  const lim = (m.qa?.items || []).filter(i => i.status !== 'PASS').map(i => `- ${i.title}: ${i.detail}`);
  if (lim.length) L.push('KNOWN LIMITS', ...lim, '');
  L.push('PROBLEMS?', 'Contact the shop through Etsy messages with your order number and this product ID. Most problems are fixed quickly:',
    '- Will not unzip: download again from a computer browser.', '- Too small or too big: check slicer units are mm.', '- Parts do not fit: tell us your printer and filament; we can send a version with more gap.', '');
  L.push('LICENCE', m.licence || 'Personal use: print as many as you like for yourself or as gifts. Do not resell, share or upload the files. Selling the prints needs written permission from the shop.');
  return L.join('\n') + '\n';
}

export function meshSize(pos) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = pos[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  return pos.length ? [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] : null;
}
// the print file is Z-up (printer convention: x width, y depth, z height); buyers read width x height x depth
export const zUpToWHD = sz => (sz ? [sz[0], sz[2], sz[1]] : null);
export function sumsText(files) { return files.map(f => `${f.sha256}  ${f.name}`).join('\n') + '\n'; }

// Risk, from evidence only: counts of statuses, no invented percentages. A FAIL can never be averaged away.
export function riskOf(statuses) {
  const c = { PASS: 0, FIX: 0, FAIL: 0, HOLD: 0 }; for (const s of statuses) c[s] = (c[s] || 0) + 1;
  const level = c.FAIL ? 'High' : c.FIX ? 'Medium' : c.HOLD ? 'Unknown (evidence missing)' : 'Low';
  return { level, counts: c, text: `${level}: ${c.FAIL} FAIL, ${c.FIX} FIX, ${c.HOLD} HOLD, ${c.PASS} PASS of ${statuses.length} checks` };
}
