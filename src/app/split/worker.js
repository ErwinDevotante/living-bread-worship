// Splits a song into parts on this device. Nothing is sent anywhere, so it costs nothing to run.
import { createMp3Encoder } from 'wasm-media-encoders';
import { BINS, FRAMES, RATE, SEG, forward, separate, unpack } from './dsp.js';
import { istft, stft } from './roformer.js';
import { mdxSplitChunk, mdxStft } from './mdx.js';
import { separateLite } from './lite.js';
import { download } from './download.js';

const say = m => postMessage(m);
const manifest = async url => {
  const r = await fetch(url).catch(() => null);
  if (!r?.ok) throw new Error('The splitter files are missing from the site. Publish the app again.');
  return r.json();
};
const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isMobile = () => isIOS() || /Android|Mobi/i.test(navigator.userAgent || '');

async function start(id, force) {
  const m = await manifest(`/model/${id}.json`);
  let data = await download(m, (at, saved) => say({ step: 'model', at, saved, size: m.size }));
  say({ step: 'warm' });
  const ios = isIOS(), mob = isMobile();
  const gpu = !ios && force !== 'wasm' && navigator.gpu && await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
  if (m.gpu && !gpu && force !== 'wasm-test') throw Object.assign(new Error('no graphics'), { fallback: true });
  for (const how of gpu ? (m.gpu ? ['webgpu'] : ['webgpu', 'wasm']) : ['wasm']) {
    try {
      const ort = how === 'webgpu' ? await import('onnxruntime-web/webgpu') : await import('onnxruntime-web/wasm');
      const engine = await manifest(`/ort/${how}.json`);
      ort.env.wasm.wasmBinary = (await download(engine)).buffer;
      ort.env.wasm.wasmPaths = { mjs: engine.mjs };
      // iOS Safari caps per-tab RAM tightly; keep single-threaded there, use multi-core WASM elsewhere when crossOriginIsolated.
      ort.env.wasm.numThreads = (!ios && self.crossOriginIsolated) ? Math.min(4, Math.max(1, navigator.hardwareConcurrency || 2)) : 1;
      if (ios) ort.env.wasm.proxy = false;
      const opts = {
        executionProviders: [how],
        ...(mob || m.light ? { enableMemPattern: false, enableCpuMemArena: false, graphOptimizationLevel: 'basic' } : {}),
      };
      const session = await ort.InferenceSession.create(data, opts);
      // Free the raw model buffer immediately so peak RAM drops before inference starts.
      data = null;
      const tensor = (d, dims) => new ort.Tensor('float32', d, dims);
      const mdxCfg = m.kind === 'mdx' ? { nFft: m.nFft || 6144, hop: m.hop || 1024, dimF: m.dimF || 2048, dimT: m.dimT || 256 } : null;
      const run = m.kind === 'mdx' ? async (l, r) => {
        const spec = mdxStft(l, r, mdxCfg);
        const dims = [1, 4, mdxCfg.dimF, mdxCfg.dimT];
        const out = await session.run({ [session.inputNames[0]]: tensor(spec, dims) });
        const outTensor = out[session.outputNames[0]];
        const outData = await outTensor.getData();
        const res = mdxSplitChunk(l, r, outData, mdxCfg);
        outTensor.dispose();
        return res;
      } : m.kind === 'roformer' ? async (l, r) => {
        const s = stft(l, r), dims = [1, 2, 1025, s.T], out = await session.run({ spec_real: tensor(s.real, dims), spec_imag: tensor(s.imag, dims) });
        const re = await out.out_spec_real.getData(), im = await out.out_spec_imag.getData();
        const res = m.parts.map((_, p) => istft(re, im, p * 2 * 1025 * s.T, l.length));
        Object.values(out).forEach(t => t.dispose());
        return res;
      } : async (l, r) => {
        const mix = new Float32Array(2 * SEG); mix.set(l); mix.set(r, SEG);
        const feeds = { [session.inputNames[0]]: tensor(mix, [1, 2, SEG]) };
        if (session.inputNames[1]) feeds[session.inputNames[1]] = tensor(forward(l, r), [1, 4, BINS, FRAMES]);
        const out = Object.values(await session.run(feeds)), spec = out.find(t => t.dims.length === 5), wave = out.find(t => t.dims.length === 4);
        const res = unpack(spec && await spec.getData(), await wave.getData(), m.parts.length);
        out.forEach(t => t.dispose());
        return res;
      };
      say({ step: 'ready', how, threads: ort.env.wasm.numThreads });
      return { ...m, run, release: () => session.release() };
    } catch (e) {
      console.warn(how, e);
      if (m.gpu) throw Object.assign(new Error('graphics failed'), { fallback: true });
      if (how === 'wasm') throw Object.assign(new Error('This device ran out of memory for the AI model. Switching to Phone Lite.'), { liteFallback: true });
    }
  }
}

async function runLite(L, R, sampleRate = RATE) {
  const parts = ['drums', 'bass', 'other', 'vocals'];
  const began = performance.now();
  const enc = [];
  for (const _ of parts) {
    const e = await createMp3Encoder();
    e.configure({ sampleRate, channels: 2, bitrate: 96 });
    enc.push({ e, out: [] });
  }
  say({ step: 'ready', how: 'lite', threads: 1 });
  await separateLite({
    L, R, sampleRate,
    onBlock: (p, l, r) => {
      const { e, out } = enc[p];
      for (let i = 0; i < l.length; i += 44100) {
        const end = Math.min(i + 44100, l.length);
        out.push(e.encode([l.subarray(i, end), r.subarray(i, end)]).slice());
      }
    },
    onProgress: at => say({ step: 'split', at, left: at > 0.02 ? ((performance.now() - began) / at) * (1 - at) / 1000 : 0 }),
  });
  return Object.fromEntries(parts.map((n, i) => [n, new Blob([...enc[i].out, enc[i].e.finalize().slice()], { type: 'audio/mpeg' })]));
}

onmessage = async ({ data: { L, R, sampleRate = RATE, model, force, fast, overlap = 0.25 } }) => {
  try {
    if (model === 'lite') {
      const files = await runLite(L, R, sampleRate);
      say({ step: 'done', files });
      return;
    }
    const s = await start(model, force), began = performance.now();
    const enc = [];
    const bitrate = fast || isIOS() ? 96 : 128;
    for (const _ of s.parts) {
      const e = await createMp3Encoder();
      e.configure({ sampleRate: RATE, channels: 2, bitrate });
      enc.push({ e, out: [] });
    }
    await separate({
      L, R, parts: s.parts.length, chunk: s.chunk, overlap, normalize: s.kind === 'demucs', run: s.run,
      onBlock: (p, l, r) => {
        const { e, out } = enc[p];
        for (let i = 0; i < l.length; i += 44100) {
          const end = Math.min(i + 44100, l.length);
          out.push(e.encode([l.subarray(i, end), r.subarray(i, end)]).slice());
        }
      },
      onProgress: at => say({ step: 'split', at, left: at > 0.01 ? ((performance.now() - began) / at) * (1 - at) / 1000 : 0 }),
    });
    s.release();
    const files = Object.fromEntries(s.parts.map((n, i) => [n, new Blob([...enc[i].out, enc[i].e.finalize().slice()], { type: 'audio/mpeg' })]));
    say({ step: 'done', files });
  } catch (e) {
    console.error(e);
    say({ step: 'error', error: e.message, fallback: !!e.fallback, liteFallback: !!e.liteFallback });
  }
};
