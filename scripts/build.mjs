import { build } from 'esbuild';
import { cp, mkdir, readdir, rm } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

const destination = 'public/vendor';
const dependency = (name, file = '') => 'node_modules/' + name + '/' + file;
const modules = ['images', 'pdf', 'documents', 'media', 'secure', 'archives'];
await rm(destination, { recursive: true, force: true });
await mkdir(destination, { recursive: true });

const runtime = [
  ['pdfjs-dist', 'build/pdf.worker.min.mjs', 'pdf.worker.min.mjs'],
  ['pdfjs-dist', 'cmaps', 'cmaps'],
  ['pdfjs-dist', 'standard_fonts', 'standard_fonts'],
  ['pdfjs-dist', 'wasm', 'pdf-wasm'],
  ['tesseract.js', 'dist/worker.min.js', 'tesseract-worker.min.js'],
  ['tesseract.js', 'dist/worker.min.js.LICENSE.txt', 'tesseract-worker.min.js.LICENSE.txt'],
  ['tesseract.js-core', 'tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['@jspawn/qpdf-wasm', 'browser.js', 'browser.js'],
  ['@jspawn/qpdf-wasm', 'qpdf.js', 'qpdf.js'],
  ['@jspawn/qpdf-wasm', 'qpdf.mjs', 'qpdf.mjs'],
  ['@jspawn/qpdf-wasm', 'qpdf.wasm', 'qpdf.wasm'],
  ['libarchive.js', 'dist/worker-bundle.js', 'archive-worker.js'],
  ['libarchive.js', 'dist/libarchive.wasm', 'libarchive.wasm'],
];
await Promise.all(runtime.map(([pkg, file, target]) => cp(dependency(pkg, file), destination + '/' + target, { recursive: true })));
await mkdir(destination + '/ffmpeg', { recursive: true });
for (const entry of await readdir(dependency('@ffmpeg/ffmpeg', 'dist/esm'))) {
  if (entry.endsWith('.js')) await cp(dependency('@ffmpeg/ffmpeg', 'dist/esm/' + entry), destination + '/ffmpeg/' + entry);
}
await cp('src/qpdf-worker.js', destination + '/qpdf-worker.js');

const packages = new Set(runtime.map(([pkg]) => pkg));
packages.add('@ffmpeg/ffmpeg');
const bundle = await build({
  entryPoints: modules.map(name => 'src/' + name + '.js'),
  outdir: destination,
  bundle: true,
  splitting: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  metafile: true,
  legalComments: 'linked',
  external: ['./ffmpeg/index.js'],
  logLevel: 'warning',
});
for (const input of Object.keys(bundle.metafile.inputs)) {
  const match = /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(input);
  if (match) packages.add(match[1]);
}
await mkdir(destination + '/licenses', { recursive: true });
for (const pkg of [...packages].sort()) {
  const directory = resolve(dependency(pkg));
  if (!directory.startsWith(resolve('node_modules') + sep)) continue;
  const notices = (await readdir(directory)).filter(name => /^(?:licen[cs]e|notice|copying)(?:[._-]|$)/i.test(name));
  for (const notice of notices) {
    await cp(resolve(directory, notice), destination + '/licenses/' + pkg.replace('/', '-') + '-' + notice, { recursive: true });
  }
}
