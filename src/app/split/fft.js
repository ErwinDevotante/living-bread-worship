// A small, fast complex FFT for one fixed power-of-two size.
export function makeFFT(N) {
  const H = N / 2, cos = new Float32Array(H), sin = new Float32Array(H), rev = new Uint32Array(N), bits = Math.log2(N);
  for (let i = 0; i < H; i++) { cos[i] = Math.cos((2 * Math.PI * i) / N); sin[i] = Math.sin((2 * Math.PI * i) / N); }
  for (let i = 0; i < N; i++) { let r = 0; for (let j = 0; j < bits; j++) r |= ((i >> j) & 1) << (bits - 1 - j); rev[i] = r; }
  return (re, im) => {
    for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= N; len <<= 1) {
      const h = len >> 1, step = N / len;
      for (let i = 0; i < N; i += len) for (let k = 0, w = 0; k < h; k++, w += step) {
        const p = i + k, q = p + h, c = cos[w], s = sin[w], tr = re[q] * c + im[q] * s, ti = im[q] * c - re[q] * s;
        re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
      }
    }
  };
}
export const hann = N => Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
export const mirror = (i, n) => { while (i < 0 || i >= n) i = i < 0 ? -i : 2 * (n - 1) - i; return i; };
