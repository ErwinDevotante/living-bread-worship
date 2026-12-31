import { build } from 'esbuild';
import { cp, mkdir, open, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const CHUNK = 24 * 1024 * 1024; // Cloudflare allows files up to 25 MB, so bigger ones are served in pieces.
const MODEL = '.model/package/htdemucs.onnx';
if (!existsSync(MODEL)) {
  console.log('Downloading the stem splitting model (about 98 MB, once)');
  await mkdir('.model', { recursive: true });
  execFileSync('npm', ['pack', 'demucs@1.0.0', '--pack-destination', '.model'], { stdio: 'inherit', shell: process.platform === 'win32' });
  execFileSync('tar', ['xzf', 'demucs-1.0.0.tgz'], { cwd: '.model' });
}
async function pieces(from, dir, name, extra = {}) {
  const f = await open(from), { size } = await stat(from), files = [];
  for (let at = 0, i = 0; at < size; at += CHUNK, i++) {
    const b = Buffer.alloc(Math.min(CHUNK, size - at));
    await f.read(b, 0, b.length, at);
    await writeFile(`dist/${dir}/${name}-${size}-${i}.bin`, b); files.push(`/${dir}/${name}-${size}-${i}.bin`);
  }
  await f.close();
  await writeFile(`dist/${dir}/${name}.json`, JSON.stringify({ size, files, ...extra }));
}

await rm('dist', { recursive: true, force: true });
await mkdir('dist/model', { recursive: true }); await mkdir('dist/ort');
await cp('public', 'dist', { recursive: true });
await cp('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', 'dist/pdf.worker.min.mjs');
// Loaded as its own unminified file: it re-reads its own source code to start the audio worklet.
await cp('node_modules/signalsmith-stretch/SignalsmithStretch.mjs', 'dist/stretch.mjs');
await pieces(MODEL, 'model', 'four');
for (const [how, file] of [['webgpu', 'ort-wasm-simd-threaded.asyncify'], ['wasm', 'ort-wasm-simd-threaded']]) {
  const d = 'node_modules/onnxruntime-web/dist/' + file;
  await cp(d + '.mjs', `dist/ort/${file}.mjs`);
  await pieces(d + '.wasm', 'ort', how, { mjs: `/ort/${file}.mjs` });
}
const shared = { bundle: true, splitting: true, format: 'esm', minify: true, target: 'es2022', outdir: 'dist', assetNames: 'fonts/[name]-[hash]', chunkNames: 'js/[name]-[hash]', loader: { '.woff2': 'file' } };
await build({ ...shared, entryPoints: { app: 'src/app/main.jsx', style: 'src/app/style.css' }, jsx: 'automatic', jsxImportSource: 'preact', external: ['/stretch.mjs'] });
await build({ ...shared, entryPoints: { splitter: 'src/app/split/worker.js' }, chunkNames: 'ort/[name]-[hash]' });
await writeFile('dist/sw.js', (await readFile('public/sw.js', 'utf8')).replace('__BUILD__', Date.now().toString(36)));
