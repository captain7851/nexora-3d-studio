// NEXORA build: joins app.js and the modules it imports into one minified file (app.min.js) for faster loading.
// The readable source files stay the source of truth; run this after every change:
//   npm install   (once; installs the pinned esbuild)
//   node scripts/build.mjs
// Lazy parts (physics, the base64 engine fall-back) stay separate files and load only when needed.
import { build } from 'esbuild';
import { readFileSync, statSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os'; import { join } from 'node:path';
// --check: build to a temporary file and fail if app.min.js differs (someone changed a source and forgot to build)
const CHECK = process.argv.includes('--check');
const OUT = CHECK ? join(mkdtempSync(join(tmpdir(), 'nxb-')), 'app.min.js') : 'app.min.js';
const r = await build({
  entryPoints: ['app.js'], outfile: OUT, bundle: true, format: 'esm', target: ['es2020'],
  minify: true, keepNames: true, legalComments: 'eof', sourcemap: 'linked', metafile: true, logLevel: 'warning',
  external: ['node:*', './manifold-wasm.js', './vendor/cannon-es.js', './nx-physics.js'],
  banner: { js: '// NEXORA 3D STUDIO, built from app.js and its modules by scripts/build.mjs. Edit the source files, not this one.' },
});
if (CHECK) {
  const same = readFileSync(OUT, 'utf8').replace(/\/\/# sourceMappingURL=.*$/m, '') === readFileSync('app.min.js', 'utf8').replace(/\/\/# sourceMappingURL=.*$/m, '');
  console.log(same ? 'app.min.js is up to date with the sources' : 'app.min.js is OUT OF DATE: run node scripts/build.mjs'); process.exit(same ? 0 : 1);
}
const kb = f => (statSync(f).size / 1024).toFixed(0) + ' KB';
console.log('app.min.js', kb('app.min.js'), 'from', Object.keys(r.metafile.inputs).length, 'files');
if (/import\(["']\.\/manifold-wasm\.js["']\)/.test(readFileSync(OUT, 'utf8')) === false) throw new Error('the engine fall-back import was lost');
