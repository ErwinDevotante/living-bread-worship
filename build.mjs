import { build } from 'esbuild';
import { cp, mkdir, open, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createWriteStream, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

// Every model is downloaded here, while building, and then served from your own site.
// Browsers never fetch them from other websites, which is what caused "Failed to fetch".
const HF = 'https://huggingface.co/';
const MODELS = [
  { id: 'uvr2', kind: 'mdx', nFft: 7680, hop: 1024, dimF: 3072, dimT: 256, chunk: 261120, parts: ['vocals', 'other'], min: 5e7, url: HF + 'seanghay/uvr_models/resolve/main/Kim_Vocal_2.onnx' },
  { id: 'uvr_lite', light: true, phoneSafe: true, kind: 'mdx', nFft: 6144, hop: 1024, dimF: 2048, dimT: 256, chunk: 261120, parts: ['vocals', 'other'], min: 2e7, url: HF + 'seanghay/uvr_models/resolve/main/UVR_MDXNET_1_9703.onnx' },
  { id: 'best', gpu: true, kind: 'roformer', chunk: Number(process.env.TEST_CHUNK) || 176400, parts: ['bass', 'drums', 'other', 'vocals', 'guitar', 'piano'], min: 3e8, url: HF + 'elicwhite/bs-roformer-sw-6stem-onnx/resolve/a744f80957374e1735ad70fa122670b7961da8cc/bs_roformer_sw_6stem_fp16.onnx' },
  { id: 'six', kind: 'demucs', chunk: 343980, parts: ['drums', 'bass', 'other', 'vocals', 'guitar', 'piano'], min: 1e8, url: HF + 'kramp/htdemucs-6s-webgpu-onnx/resolve/0c850a01007f48d94900b21b49a0d0ae1a17239f/htdemucs_6s.onnx' },
  { id: 'four', kind: 'demucs', chunk: 343980, parts: ['drums', 'bass', 'other', 'vocals'], min: 1e8, npm: ['demucs@1.0.0', 'package/htdemucs.onnx'] },
];
const CHUNK = 24 * 1024 * 1024; // Cloudflare allows files up to 25 MB, so bigger ones are served in pieces.
const skip = process.env.SKIP_DOWNLOADS === '1';

async function get(url, to, min = 1) {
  if (existsSync(to)) return true;
  if (skip) return false;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error('status ' + r.status);
      await pipeline(Readable.fromWeb(r.body), createWriteStream(to + '.part'));
      const { size } = await stat(to + '.part'), want = Number(r.headers.get('content-length')) || 0;
      if (size < min || (want && size !== want)) throw new Error(`only ${size} bytes arrived`);
      await rename(to + '.part', to);
      return true;
    } catch (e) { console.warn(`  ${e.message}${e.cause ? ` (${e.cause.code || e.cause.message})` : ''}, try ${i + 1} of 3`); await new Promise(r => setTimeout(r, 2000 * (i + 1))); }
  }
  return false;
}
async function fromNpm(spec, dir) {
  if (existsSync(`${dir}/package`)) return true;
  if (skip) return false;
  try {
    await mkdir(dir, { recursive: true });
    const out = execFileSync('npm', ['pack', spec, '--silent', '--pack-destination', dir], { shell: process.platform === 'win32' }).toString().trim().split('\n').pop();
    execFileSync('tar', ['xzf', out], { cwd: dir }); await rm(`${dir}/${out}`);
    return true;
  } catch (e) { console.warn('  ' + e.message); return false; }
}
async function pieces(from, dir, name) {
  const f = await open(from), { size } = await stat(from), files = [];
  for (let at = 0, i = 0; at < size; at += CHUNK, i++) {
    const b = Buffer.alloc(Math.min(CHUNK, size - at));
    await f.read(b, 0, b.length, at);
    await writeFile(`dist/${dir}/${name}-${size}-${i}.bin`, b); files.push(`/${dir}/${name}-${size}-${i}.bin`);
  }
  await f.close();
  return { size, files };
}

if (!skip) await rm('dist', { recursive: true, force: true });
for (const d of ['dist/model', 'dist/ort', 'dist/listen', '.model']) await mkdir(d, { recursive: true });
await cp('public', 'dist', { recursive: true });
await cp('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', 'dist/pdf.worker.min.mjs');
// Loaded as its own unminified file: it re-reads its own source code to start the audio worklet.
await cp('node_modules/signalsmith-stretch/SignalsmithStretch.mjs', 'dist/stretch.mjs');

const ready = [];
for (const { id, url, npm, min, ...m } of MODELS) {
  let file = `.model/${id}.onnx`;
  if (!skip && !existsSync(file)) console.log(`Getting the "${id}" splitting model`);
  if (npm) { await fromNpm(npm[0], `.model/${id}`); if (existsSync(`.model/${id}/${npm[1]}`)) file = `.model/${id}/${npm[1]}`; } else await get(url, file, min);
  if (existsSync(file)) {
    const p = await pieces(file, 'model', id);
    await writeFile(`dist/model/${id}.json`, JSON.stringify({ ...m, ...p }));
    ready.push({ id, size: p.size, gpu: !!m.gpu, light: !!m.light, phoneSafe: !!m.phoneSafe, kind: m.kind, parts: m.parts.length });
  } else if (skip && existsSync(`dist/model/${id}.json`)) {
    try {
      const existing = JSON.parse(await readFile(`dist/model/${id}.json`, 'utf8'));
      const allPiecesOk = Array.isArray(existing.files) && existing.files.length > 0 && existing.files.every(f => existsSync('dist' + f));
      if (allPiecesOk) {
        ready.push({ id, size: existing.size, gpu: !!m.gpu, light: !!m.light, phoneSafe: !!m.phoneSafe, kind: m.kind, parts: m.parts.length });
        continue;
      }
    } catch {}
    console.warn(`Skipping "${id}" (incomplete local cache).`);
  } else {
    console.warn(`Skipping "${id}". The app will offer the other models.`);
  }
}
if (!ready.length && !skip) throw new Error('No splitting model could be downloaded. Check the connection and build again.');
if (!ready.length) console.warn('No ONNX splitting models cached locally; Phone Lite remains available.');
await writeFile('dist/model/list.json', JSON.stringify(ready));

// The listener that times the words. Whisper base when it's reachable, the smaller tiny otherwise.
const LISTEN = ['config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx'];
let from = '.model/whisper-base', all = true;
await mkdir(from + '/onnx', { recursive: true });
console.log('Getting the listening model');
for (const f of LISTEN) all = all && await get(`${HF}Xenova/whisper-base/resolve/main/${f}`, `${from}/${f}`);
if (!all) { await fromNpm('sts-whisper-tiny@1.0.0', '.model/whisper-tiny'); from = '.model/whisper-tiny/package/models/Xenova/whisper-tiny'; }
if (existsSync(`${from}/${LISTEN.at(-1)}`)) {
  const files = {};
  for (const f of LISTEN) { const flat = f.replace(/\W/g, '_'); files['whisper/' + f] = f.endsWith('.onnx') ? await pieces(`${from}/${f}`, 'listen', flat) : (await cp(`${from}/${f}`, `dist/listen/${flat}.json`), { path: flat + '.json' }); }
  await writeFile('dist/listen/manifest.json', JSON.stringify({ model: 'whisper', files }));
} else console.warn('No listening model. Lyrics will follow the chords instead.');

for (const [how, file] of [['webgpu', 'ort-wasm-simd-threaded.asyncify'], ['wasm', 'ort-wasm-simd-threaded']]) {
  const d = 'node_modules/onnxruntime-web/dist/' + file;
  await cp(d + '.mjs', `dist/ort/${file}.mjs`);
  await writeFile(`dist/ort/${how}.json`, JSON.stringify({ mjs: `/ort/${file}.mjs`, ...await pieces(d + '.wasm', 'ort', how) }));
}
const shared = { bundle: true, splitting: true, format: 'esm', minify: true, target: 'es2022', outdir: 'dist', assetNames: 'fonts/[name]-[hash]', chunkNames: 'js/[name]-[hash]', loader: { '.woff2': 'file' }, logLevel: 'warning' };
await build({ ...shared, entryPoints: { app: 'src/app/main.jsx', style: 'src/app/style.css' }, jsx: 'automatic', jsxImportSource: 'preact', external: ['/stretch.mjs'] });
await build({ ...shared, entryPoints: { splitter: 'src/app/split/worker.js', detector: 'src/app/detect/worker.js' }, chunkNames: 'ort/[name]-[hash]' });
await writeFile('dist/sw.js', (await readFile('public/sw.js', 'utf8')).replace('__BUILD__', Date.now().toString(36)).replace('/*__FILES__*/', (await Promise.all(['js', 'fonts'].map(async d => (await readdir('dist/' + d)).filter(f => d === 'js' || /-latin-/.test(f)).map(f => `, '/${d}/${f}'`)))).flat().join('')));
console.log('Built with splitting models: ' + ready.map(r => r.id).join(', '));
