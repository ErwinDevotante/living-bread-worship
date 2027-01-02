// The sound maths around the Demucs model: spectrogram in, spectrogram out. Follows Meta's HTDemucs (MIT).
import { hann, makeFFT, mirror } from './fft.js';
export const RATE = 44100, SEG = 343980, N = 4096, HOP = 1024, BINS = 2048, FRAMES = 336;
const PAD = 1536, H = N / 2;

const fft = makeFFT(N), win = hann(N);
const re = new Float32Array(N), im = new Float32Array(N), norm = 1 / Math.sqrt(N);

// Two real channels at once: left goes in the real part, right in the imaginary part.
export function forward(l, r) {
  const out = new Float32Array(4 * BINS * FRAMES), size = BINS * FRAMES, padded = PAD * 2 + FRAMES * HOP;
  for (let t = 0; t < FRAMES; t++) {
    const start = (t + 2) * HOP - H;
    for (let i = 0; i < N; i++) {
      const at = mirror(mirror(start + i, padded) - PAD, SEG), w = win[i] * norm;
      re[i] = l[at] * w; im[i] = r[at] * w;
    }
    fft(re, im);
    for (let k = 0; k < BINS; k++) {
      const m = (N - k) & (N - 1), o = k * FRAMES + t;
      out[o] = (re[k] + re[m]) / 2; out[size + o] = (im[k] - im[m]) / 2;
      out[2 * size + o] = (im[k] + im[m]) / 2; out[3 * size + o] = (re[m] - re[k]) / 2;
    }
  }
  return out;
}
const envelope = new Float32Array(SEG);
for (let t = 0; t < FRAMES; t++) for (let i = 0, at = (t + 2) * HOP - H - PAD; i < N; i++, at++) if (at >= 0 && at < SEG) envelope[at] += win[i] * win[i];
// Adds the sound of one part's spectrogram (starting at `from` in data) onto l and r.
export function inverse(data, from, l, r) {
  const size = BINS * FRAMES, a = new Float32Array(SEG), b = new Float32Array(SEG);
  for (let t = 0; t < FRAMES; t++) {
    re[H] = im[H] = 0;
    for (let k = 0; k < BINS; k++) {
      const o = from + k * FRAMES + t, lr = data[o], li = k ? data[size + o] : 0, rr = data[2 * size + o], ri = k ? data[3 * size + o] : 0;
      // Conjugated on the way in so the forward FFT acts as an inverse.
      re[k] = lr - ri; im[k] = -(li + rr);
      if (k) { re[N - k] = lr + ri; im[N - k] = li - rr; }
    }
    fft(re, im);
    for (let i = 0, at = (t + 2) * HOP - H - PAD; i < N; i++, at++) if (at >= 0 && at < SEG) { const w = win[i] * norm; a[at] += re[i] * w; b[at] -= im[i] * w; }
  }
  for (let i = 0; i < SEG; i++) { const e = envelope[i] || 1; l[i] += a[i] / e; r[i] += b[i] / e; }
}

/** Splits a stereo song piece by piece, fading each piece into the next.
 *  run(l, r) gives [{ l, r }] for one piece. Finished sound goes straight to onBlock(part, l, r) in order,
 *  so memory use stays flat however long the song is. */
export async function separate({ L, R, parts, chunk = SEG, overlap = 0.25, normalize = true, run, onBlock, onProgress = () => {} }) {
  const len = L.length;
  let mean = 0, std = 1;
  if (normalize) {
    let sq = 0;
    for (let i = 0; i < len; i++) { const m = (L[i] + R[i]) / 2; mean += m; sq += m * m; }
    mean /= len; std = Math.sqrt(Math.max(sq / len - mean * mean, 0)) + 1e-8;
  }
  const ov = Math.max(0.05, Math.min(0.5, Number(overlap) || 0.25));
  const step = Math.max(1024, Math.floor(chunk * (1 - ov))), total = Math.max(1, Math.ceil(Math.max(1, len - (chunk - step)) / step));
  const keep = Array.from({ length: parts }, () => [new Float32Array(chunk), new Float32Array(chunk)]), weight = new Float32Array(chunk);
  for (let n = 0; n < total; n++) {
    const start = n * step, l = new Float32Array(chunk), r = new Float32Array(chunk), have = Math.min(chunk, len - start), pad = (chunk - have) >> 1;
    for (let i = 0; i < chunk; i++) { const j = start - pad + i; if (j >= 0 && j < len) { l[i] = (L[j] - mean) / std; r[i] = (R[j] - mean) / std; } }
    const res = await run(l, r);
    for (let i = 0; i < have; i++) {
      const w = Math.min(i + 1, chunk - i) / (chunk / 2);
      weight[i] += w;
      for (let p = 0; p < parts; p++) { keep[p][0][i] += w * res[p].l[pad + i]; keep[p][1][i] += w * res[p].r[pad + i]; }
    }
    const ready = n === total - 1 ? have : step;
    for (let p = 0; p < parts; p++) {
      const block = keep[p].map(k => { const o = new Float32Array(ready); for (let i = 0; i < ready; i++) o[i] = (k[i] / weight[i]) * std + mean / parts; k.copyWithin(0, ready); k.fill(0, chunk - ready); return o; });
      await onBlock(p, block[0], block[1]);
    }
    weight.copyWithin(0, ready); weight.fill(0, chunk - ready);
    onProgress((n + 1) / total);
  }
}
export function unpack(spec, wave, parts) {
  return Array.from({ length: parts }, (_, p) => {
    const l = wave.slice(p * 2 * SEG, (p * 2 + 1) * SEG), r = wave.slice((p * 2 + 1) * SEG, (p * 2 + 2) * SEG);
    if (spec) inverse(spec, p * 4 * BINS * FRAMES, l, r);
    return { l, r };
  });
}
