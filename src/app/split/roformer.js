// Sound maths for BS-RoFormer models: 2048-point spectrogram, 512 samples apart, matching torch.stft(center=True).
import { hann, makeFFT, mirror } from './fft.js';
const N = 2048, HOP = 512, BINS = 1025, fft = makeFFT(N), win = hann(N), re = new Float32Array(N), im = new Float32Array(N);
export const framesFor = chunk => Math.floor(chunk / HOP) + 1;

// Left goes in the real part and right in the imaginary part, so one FFT handles both.
export function stft(l, r) {
  const T = framesFor(l.length), size = BINS * T, real = new Float32Array(2 * size), imag = new Float32Array(2 * size);
  for (let t = 0; t < T; t++) {
    for (let i = 0, at = t * HOP - N / 2; i < N; i++, at++) { const j = mirror(at, l.length); re[i] = l[j] * win[i]; im[i] = r[j] * win[i]; }
    fft(re, im);
    for (let k = 0; k < BINS; k++) {
      const m = (N - k) & (N - 1), o = k * T + t;
      real[o] = (re[k] + re[m]) / 2; imag[o] = (im[k] - im[m]) / 2; real[size + o] = (im[k] + im[m]) / 2; imag[size + o] = (re[m] - re[k]) / 2;
    }
  }
  return { real, imag, T };
}
const envelopes = new Map();
function envelope(len) {
  if (!envelopes.has(len)) {
    const e = new Float32Array(len);
    for (let t = 0; t < framesFor(len); t++) for (let i = 0, at = t * HOP - N / 2; i < N; i++, at++) if (at >= 0 && at < len) e[at] += win[i] * win[i];
    envelopes.set(len, e.map(x => (x > 1e-8 ? 1 / (x * N) : 0)));
  }
  return envelopes.get(len);
}
export function istft(real, imag, from, len) {
  const T = framesFor(len), size = BINS * T, l = new Float32Array(len), r = new Float32Array(len), env = envelope(len);
  for (let t = 0; t < T; t++) {
    for (let k = 0; k < BINS; k++) {
      const o = from + k * T + t, edge = k === 0 || k === BINS - 1, lr = real[o], li = edge ? 0 : imag[o], rr = real[size + o], ri = edge ? 0 : imag[size + o];
      re[k] = lr - ri; im[k] = -(li + rr);
      if (!edge) { re[N - k] = lr + ri; im[N - k] = li - rr; }
    }
    fft(re, im);
    for (let i = 0, at = t * HOP - N / 2; i < N; i++, at++) if (at >= 0 && at < len) { l[at] += re[i] * win[i]; r[at] -= im[i] * win[i]; }
  }
  for (let i = 0; i < len; i++) { l[i] *= env[i]; r[i] *= env[i]; }
  return { l, r };
}
