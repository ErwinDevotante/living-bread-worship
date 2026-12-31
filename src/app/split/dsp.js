// The sound maths around the Demucs model: spectrogram in, spectrogram out. Follows Meta's HTDemucs (MIT).
export const RATE = 44100, SEG = 343980, N = 4096, HOP = 1024, BINS = 2048, FRAMES = 336;
const PAD = 1536, H = N / 2;

const cos = new Float32Array(H), sin = new Float32Array(H), rev = new Uint16Array(N), win = new Float32Array(N);
for (let i = 0; i < H; i++) { cos[i] = Math.cos((2 * Math.PI * i) / N); sin[i] = Math.sin((2 * Math.PI * i) / N); }
for (let i = 0, b = Math.log2(N); i < N; i++) { let r = 0; for (let j = 0; j < b; j++) r |= ((i >> j) & 1) << (b - 1 - j); rev[i] = r; win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N); }
function fft(re, im) {
  for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= N; len <<= 1) {
    const h = len >> 1, step = N / len;
    for (let i = 0; i < N; i += len) for (let k = 0, w = 0; k < h; k++, w += step) {
      const p = i + k, q = p + h, c = cos[w], s = sin[w], tr = re[q] * c + im[q] * s, ti = im[q] * c - re[q] * s;
      re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
    }
  }
}
const re = new Float32Array(N), im = new Float32Array(N), norm = 1 / Math.sqrt(N);
const mirror = (i, n) => { while (i < 0 || i >= n) i = i < 0 ? -i : 2 * (n - 1) - i; return i; };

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
 *  run(l, r) gives [{ l, r }] for one segment. Returns the parts, in the model's order. */
export async function separate(L, R, parts, run, onProgress = () => {}) {
  const len = L.length;
  let mean = 0, sq = 0;
  for (let i = 0; i < len; i++) { const m = (L[i] + R[i]) / 2; mean += m; sq += m * m; }
  mean /= len; const std = Math.sqrt(Math.max(sq / len - mean * mean, 0)) + 1e-8;
  const out = Array.from({ length: parts }, () => [new Float32Array(len), new Float32Array(len)]), weight = new Float32Array(len);
  const step = Math.floor(SEG * 0.75), total = Math.max(1, Math.ceil((len - SEG * 0.25) / step));
  for (let n = 0; n < total; n++) {
    const start = n * step, l = new Float32Array(SEG), r = new Float32Array(SEG), have = Math.min(SEG, len - start), pad = (SEG - have) >> 1;
    for (let i = 0; i < SEG; i++) { const j = start - pad + i; if (j >= 0 && j < len) { l[i] = (L[j] - mean) / std; r[i] = (R[j] - mean) / std; } }
    const res = await run(l, r);
    for (let i = 0; i < have; i++) {
      const w = Math.min(i + 1, SEG - i) / (SEG / 2), j = start + i;
      weight[j] += w;
      for (let p = 0; p < parts; p++) { out[p][0][j] += w * res[p].l[pad + i]; out[p][1][j] += w * res[p].r[pad + i]; }
    }
    onProgress((n + 1) / total);
  }
  for (const [a, b] of out) for (let i = 0; i < len; i++) { a[i] = (a[i] / weight[i]) * std + mean / parts; b[i] = (b[i] / weight[i]) * std + mean / parts; }
  return out;
}
export function unpack(spec, wave, parts) {
  return Array.from({ length: parts }, (_, p) => {
    const l = wave.slice(p * 2 * SEG, (p * 2 + 1) * SEG), r = wave.slice((p * 2 + 1) * SEG, (p * 2 + 2) * SEG);
    if (spec) inverse(spec, p * 4 * BINS * FRAMES, l, r);
    return { l, r };
  });
}
