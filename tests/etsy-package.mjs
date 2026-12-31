// NEXORA: print profiles (nx-profile.js), Etsy package checks, README and evidence-only risk (nx-package.js). node tests/etsy-package.mjs
import { profileOf, profileText } from '../nx-profile.js';
import { checkPackage, stlInfo, readmeText, riskOf, productId, packageName, safeName, ETSY, meshSize, zUpToWHD } from '../nx-package.js';
import { productionQA } from '../nx-qa.js';
import { zip, readZip, toSTL } from '../core.js';
let pass = 0, fail = 0; const t = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d !== '' ? ': ' + d : '')); };
const u8 = x => x instanceof Uint8Array ? x : new Uint8Array(x);

const p4 = profileOf({}), p6 = profileOf({ nozzle: 0.6, material: 'PETG' }), bad = profileOf({ nozzle: 5, material: 'gold' });
t('default profile is 0.4 mm PLA: fail under 0.8, recommend 1.2 (same as before)', p4.failWall === 0.8 && p4.minWall === 1.2 && p4.material === 'PLA');
t('0.6 mm nozzle needs thicker walls (1.2 / 1.8 mm), PETG more gap', p6.failWall === 1.2 && p6.minWall === 1.8 && p6.gap > p4.gap);
t('unknown nozzle or material falls back to 0.4 mm PLA', bad.nozzle === 0.4 && bad.material === 'PLA');
t('profile text says these are rules of thumb, not tested', /rules of thumb, not tested/.test(profileText(p6)));

// a real binary STL from core, a cube
const cube = { pos: new Float32Array([0,0,0, 10,0,0, 10,10,0, 0,10,0, 0,0,10, 10,0,10, 10,10,10, 0,10,10]), idx: new Uint32Array([0,2,1, 0,3,2, 4,5,6, 4,6,7, 0,1,5, 0,5,4, 1,2,6, 1,6,5, 2,3,7, 2,7,6, 3,0,4, 3,4,7]) };
let stl; try { stl = u8(toSTL(cube, 'cube')); } catch (e) { stl = null; }
t('core STL of a cube reads as 12 triangles', stl && stlInfo(stl).ok && stlInfo(stl).triangles === 12, stl ? JSON.stringify(stlInfo(stl)) : 'toSTL failed');
t('a truncated STL is caught', !stlInfo(stl.subarray(0, stl.length - 10)).ok);
const enc = s => new TextEncoder().encode(s);
const mf = u8(zip([{ name: '3D/3dmodel.model', data: '<model/>' }]));
const files = [{ name: 'STL/cube.stl', data: stl }, { name: '3MF/cube.3mf', data: mf }, { name: 'README.txt', data: enc('hello') }];
const z = u8(zip(files)); const back = Object.fromEntries(Object.entries(readZip(z)).map(([k, v]) => [k, v.data]));
const c1 = checkPackage(files, back, z);
t('good package passes every check (read back byte for byte, STL valid, 3MF zip, README, under 20 MB)', c1.ok, c1.checks.filter(c => !c.ok).map(c => c.what).join('; '));
const broken = { ...back, 'STL/cube.stl': back['STL/cube.stl'].slice(0, 100) };
t('a file that does not read back the same fails the package', !checkPackage(files, broken, z).ok);
t('no README fails the package', !checkPackage(files.slice(0, 2), back, z).ok);
t('a ZIP over Etsy\'s 20 MB limit fails', !checkPackage(files, back, { length: ETSY.maxBytes + 1 }).ok);
t('duplicate names fail', !checkPackage([...files, files[0]], back, z).ok);

const ok = { ok: true, detail: '' };
const qa = productionQA({ name: 'Heart', isAI: true, hasOriginal: true, depth: 'side-photo', water: ok, bed: ok, quality: 'PASS', exported: true, printed: null, slicer: null, pkg: null, profileLabel: p4.label });
const rd = readmeText({ name: 'Heart keychain', id: productId('g1'), version: 2, date: '2026-12-30', size: [50, 30, 4], depthLabel: 'measured from your side photo', profile: p4, qa, files: [{ name: 'STL/Heart.stl', bytes: 40000 }, { name: '3MF/Heart.3mf', bytes: 9000 }], printed: null });
t('README says digital only, lists files, sizes in mm, units tip', /No physical item is shipped/.test(rd) && /STL\/Heart\.stl/.test(rd) && /50\.0 x 30\.0 x 4\.0 mm/.test(rd) && /inches/.test(rd));
t('README never claims a test print that was not recorded', /not been test-printed/.test(rd) && !/printed successfully/.test(rd));
const rd2 = readmeText({ name: 'H', id: 'NX-1', version: 1, date: 'd', size: null, depthLabel: '', profile: p4, qa, files: [], printed: { result: 'worked', at: '2026-12-29T00:00:00Z', printer: 'Ender 3', material: 'PLA', measured: '50 x 30 x 4 mm' } });
t('README with a recorded good print names printer, material and measured size', /printed successfully on 2026-12-29 on Ender 3 in PLA, measured 50 x 30 x 4 mm/.test(rd2));
t('README lists the known limits (HOLD items) for the buyer', /KNOWN LIMITS/.test(rd) && /Slices in a real slicer/.test(rd));
t('README has a licence and a problems section', /LICENCE/.test(rd) && /PROBLEMS\?/.test(rd));
const r1 = riskOf(['PASS', 'PASS', 'FAIL', 'PASS']), r2 = riskOf(['PASS', 'HOLD']), r3 = riskOf(['PASS', 'PASS']);
t('risk: one FAIL makes it High however many PASS (no averaging away)', r1.level === 'High');
t('risk: missing evidence is "Unknown", not Low', /Unknown/.test(r2.level) && r3.level === 'Low');
t('production check: slicer and package are HOLD until recorded', ['slicer', 'package'].every(id => qa.items.find(i => i.id === id).status === 'HOLD') && qa.digital === 'HOLD');
t('production check has separate technical and buyer risk', !!qa.risk.technical && !!qa.risk.buyer && /HOLD/.test(qa.risk.buyer.text));
t('product id is stable and package name is Etsy-safe and versioned', productId('abc') === productId('abc') && packageName('Heart key/chain "v"', 3) === 'Heart_keychain_v_v3.zip' && packageName('x'.repeat(200), 1).length <= ETSY.nameMax);
t('safe names drop odd characters', safeName('Café & Co.!') === 'Cafe_Co');
// NX-BUG-002: the print file is Z-up (x width, y depth, z height). Each axis checked on its own, never sorted.
{ const zup = Float32Array.from([0, 0, 0, 60, 0, 0, 60, 40, 0, 0, 40, 10.5]); const whd = zUpToWHD(meshSize(zup));
  t('NX-BUG-002: Z-up print file 60 wide, 40 deep, 10.5 high reads as width 60, height 10.5, depth 40 (each axis checked)', whd[0] === 60 && Math.abs(whd[1] - 10.5) < 1e-6 && whd[2] === 40, whd.join(' x ')); }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
