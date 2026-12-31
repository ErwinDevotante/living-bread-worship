// Splits a song into parts on this device. Nothing is sent anywhere, so it costs nothing to run.
import { createMp3Encoder } from 'wasm-media-encoders';
import { BINS, FRAMES, RATE, SEG, forward, separate, unpack } from './dsp.js';

const MODELS = {
  // Four parts. The model is served with the app itself.
  4: { parts: ['drums', 'bass', 'other', 'vocals'], manifest: '/model/four.json' },
  // Six parts. Pinned to one exact version of an MIT-licensed export on Hugging Face.
  6: { parts: ['drums', 'bass', 'other', 'vocals', 'guitar', 'piano'], url: 'https://huggingface.co/kramp/htdemucs-6s-webgpu-onnx/resolve/0c850a01007f48d94900b21b49a0d0ae1a17239f/htdemucs_6s.onnx', size: 285e6 },
};
const say = m => postMessage(m);

async function download(urls, size, onBytes) {
  const store = await caches.open('livingbread-model').catch(() => null), out = new Uint8Array(size);
  let at = 0;
  for (const url of urls) {
    const hit = await store?.match(url), r = hit || await fetch(url);
    if (!r.ok) throw new Error('The splitter couldn\'t be downloaded. Check your connection and try again.');
    const parts = [], reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); at += value.length; onBytes(at / size, !!hit);
    }
    const blob = new Blob(parts);
    parts.length = 0;
    if (!hit) await store?.put(url, new Response(blob)).catch(() => {}); // a full disk is fine, it just downloads again next time
    const b = new Uint8Array(await blob.arrayBuffer());
    if (at > out.length) { const big = new Uint8Array(at); big.set(out.subarray(0, at - b.length)); big.set(b, at - b.length); return { data: big }; }
    out.set(b, at - b.length);
  }
  return { data: out.subarray(0, at) };
}
const manifest = async url => { const r = await fetch(url); if (!r.ok) throw new Error('The splitter files are missing. Deploy the app again.'); return r.json(); };

async function start(count, force) {
  const m = MODELS[count], files = m.manifest ? await manifest(m.manifest) : { files: [m.url], size: m.size };
  const { data } = await download(files.files, files.size, (at, saved) => say({ step: 'model', at, saved }));
  say({ step: 'warm' });
  const gpu = force !== 'wasm' && navigator.gpu && await navigator.gpu.requestAdapter().catch(() => null);
  for (const how of gpu ? ['webgpu', 'wasm'] : ['wasm']) {
    try {
      const ort = how === 'webgpu' ? await import('onnxruntime-web/webgpu') : await import('onnxruntime-web/wasm');
      const engine = await manifest(`/ort/${how}.json`);
      ort.env.wasm.wasmBinary = (await download(engine.files, engine.size, () => {})).data.slice().buffer;
      ort.env.wasm.wasmPaths = { mjs: engine.mjs };
      ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(8, navigator.hardwareConcurrency || 2) : 1;
      const session = await ort.InferenceSession.create(data, { executionProviders: [how] });
      const run = async (l, r) => {
        const mix = new Float32Array(2 * SEG); mix.set(l); mix.set(r, SEG);
        const feeds = { [session.inputNames[0]]: new ort.Tensor('float32', mix, [1, 2, SEG]) };
        if (session.inputNames[1]) feeds[session.inputNames[1]] = new ort.Tensor('float32', forward(l, r), [1, 4, BINS, FRAMES]);
        const out = Object.values(await session.run(feeds));
        const spec = out.find(t => t.dims.length === 5), wave = out.find(t => t.dims.length === 4);
        const res = unpack(spec && await spec.getData(), await wave.getData(), m.parts.length);
        out.forEach(t => t.dispose());
        if (!Number.isFinite(res[0].l[1000]) || !Number.isFinite(res[3].l[1000])) throw new Error('bad output');
        return res;
      };
      await run(new Float32Array(SEG).map(() => Math.random() - 0.5), new Float32Array(SEG).map(() => Math.random() - 0.5)); // proves this device can do it
      say({ step: 'ready', how, threads: ort.env.wasm.numThreads });
      return { parts: m.parts, run, release: () => session.release() };
    } catch (e) { console.warn(how, e); if (how === 'wasm') throw new Error('This device ran out of memory. Try again on a computer, with other tabs closed.'); }
  }
}

async function mp3([l, r]) {
  const e = await createMp3Encoder();
  e.configure({ sampleRate: RATE, channels: 2, bitrate: 128 });
  const out = [];
  for (let i = 0; i < l.length; i += RATE) out.push(e.encode([l.subarray(i, i + RATE), r.subarray(i, i + RATE)]).slice());
  out.push(e.finalize().slice());
  return new Blob(out, { type: 'audio/mpeg' });
}

onmessage = async ({ data: { L, R, count, force } }) => {
  try {
    const s = await start(count, force), began = performance.now();
    const out = await separate(L, R, s.parts.length, s.run, at => say({ step: 'split', at, left: ((performance.now() - began) / at) * (1 - at) / 1000 }));
    s.release();
    const files = {};
    for (const [i, name] of s.parts.entries()) { say({ step: 'save', at: i / s.parts.length }); files[name] = await mp3(out[i]); out[i] = null; }
    say({ step: 'done', files });
  } catch (e) { console.error(e); say({ step: 'error', error: e.message }); }
};
