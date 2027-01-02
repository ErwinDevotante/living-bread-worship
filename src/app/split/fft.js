// Complex forward FFT supporting both power-of-two (2048, 4096) and UVR MDX-Net sizes (6144, 7680).
function makePow2FFT(N) {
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

export function makeFFT(N) {
  if ((N & (N - 1)) === 0) return makePow2FFT(N);
  const F = N & -N;
  const M = N / F;
  const pow2 = makePow2FFT(F);
  const sRe = Array.from({ length: M }, () => new Float32Array(F));
  const sIm = Array.from({ length: M }, () => new Float32Array(F));
  const wC = Array.from({ length: M }, (_, m) => Float32Array.from({ length: N }, (_, k) => Math.cos((2 * Math.PI * k * m) / N)));
  const wS = Array.from({ length: M }, (_, m) => Float32Array.from({ length: N }, (_, k) => Math.sin((2 * Math.PI * k * m) / N)));
  const mask = F - 1;
  return (re, im) => {
    for (let m = 0; m < M; m++) {
      const ar = sRe[m], ai = sIm[m];
      for (let j = 0; j < F; j++) { const idx = j * M + m; ar[j] = re[idx]; ai[j] = im[idx]; }
      pow2(ar, ai);
    }
    for (let k = 0; k < N; k++) {
      const kf = k & mask;
      let sr = sRe[0][kf], si = sIm[0][kf];
      for (let m = 1; m < M; m++) {
        const xr = sRe[m][kf], xi = sIm[m][kf], c = wC[m][k], s = wS[m][k];
        sr += xr * c + xi * s;
        si += xi * c - xr * s;
      }
      re[k] = sr; im[k] = si;
    }
  };
}

export const hann = N => Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
export const mirror = (i, n) => { while (i < 0 || i >= n) i = i < 0 ? -i : 2 * (n - 1) - i; return i; };
