// Sound maths for UVR MDX-Net 2-stem ONNX models (e.g. Kim_Vocal_2 & UVR_MDXNET_1_9703).
// Matches torch.stft(center=True, normalized=False) and crops [0 .. dimF - 1] bins.
import { hann, makeFFT, mirror } from './fft.js';

const CACHE = new Map();
function ctxFor(nFft, hop, dimF, dimT) {
  const key = `${nFft}:${hop}:${dimF}:${dimT}`;
  if (!CACHE.has(key)) {
    const chunk = (dimT - 1) * hop;
    const win = hann(nFft);
    const fft = makeFFT(nFft);
    const half = nFft / 2;
    const env = new Float32Array(chunk);
    for (let t = 0; t < dimT; t++) {
      for (let i = 0, at = t * hop - half; i < nFft; i++, at++) {
        if (at >= 0 && at < chunk) env[at] += win[i] * win[i];
      }
    }
    const invEnv = Float32Array.from(env, v => (v > 1e-8 ? 1 / (v * nFft) : 0));
    CACHE.set(key, {
      nFft, hop, dimF, dimT, chunk, half, win, fft, invEnv,
      re: new Float32Array(nFft),
      im: new Float32Array(nFft),
    });
  }
  return CACHE.get(key);
}

export function mdxChunkLength(dimT = 256, hop = 1024) {
  return (dimT - 1) * hop;
}

export function mdxStft(l, r, { nFft = 6144, hop = 1024, dimF = 2048, dimT = 256 } = {}) {
  const c = ctxFor(nFft, hop, dimF, dimT);
  const len = l.length;
  const size = dimF * dimT;
  const spec = new Float32Array(4 * size);
  const { re, im, win, fft, half } = c;
  for (let t = 0; t < dimT; t++) {
    for (let i = 0, at = t * hop - half; i < nFft; i++, at++) {
      const j = mirror(at, len);
      re[i] = l[j] * win[i];
      im[i] = r[j] * win[i];
    }
    fft(re, im);
    for (let k = 0; k < dimF; k++) {
      const m = k === 0 ? 0 : nFft - k;
      const o = k * dimT + t;
      spec[o] = (re[k] + re[m]) * 0.5;
      spec[size + o] = (im[k] - im[m]) * 0.5;
      spec[2 * size + o] = (im[k] + im[m]) * 0.5;
      spec[3 * size + o] = (re[m] - re[k]) * 0.5;
    }
  }
  return spec;
}

export function mdxIstft(spec, len, { nFft = 6144, hop = 1024, dimF = 2048, dimT = 256 } = {}) {
  const c = ctxFor(nFft, hop, dimF, dimT);
  const size = dimF * dimT;
  const l = new Float32Array(len);
  const r = new Float32Array(len);
  const { re, im, win, fft, half, invEnv } = c;
  const nyq = nFft / 2;
  for (let t = 0; t < dimT; t++) {
    re.fill(0);
    im.fill(0);
    for (let k = 0; k < dimF; k++) {
      const o = k * dimT + t;
      const edge = k === 0 || k === nyq;
      const lr = spec[o];
      const li = edge ? 0 : spec[size + o];
      const rr = spec[2 * size + o];
      const ri = edge ? 0 : spec[3 * size + o];
      re[k] = lr - ri;
      im[k] = -(li + rr);
      if (!edge) {
        re[nFft - k] = lr + ri;
        im[nFft - k] = li - rr;
      }
    }
    fft(re, im);
    for (let i = 0, at = t * hop - half; i < nFft; i++, at++) {
      if (at >= 0 && at < len) {
        l[at] += re[i] * win[i];
        r[at] -= im[i] * win[i];
      }
    }
  }
  for (let i = 0; i < len; i++) {
    const s = invEnv[i] || 0;
    l[i] *= s;
    r[i] *= s;
  }
  return { l, r };
}

// Reconstructs vocals from the MDX spectrogram and computes instrumental as exact residual (mix - vocals)
// so high-frequency content above dimF is preserved with zero phase cancellation.
export function mdxSplitChunk(mixL, mixR, outSpec, cfg) {
  const vox = mdxIstft(outSpec, mixL.length, cfg);
  const instL = new Float32Array(mixL.length);
  const instR = new Float32Array(mixR.length);
  for (let i = 0; i < mixL.length; i++) {
    instL[i] = mixL[i] - vox.l[i];
    instR[i] = mixR[i] - vox.r[i];
  }
  return [vox, { l: instL, r: instR }];
}
