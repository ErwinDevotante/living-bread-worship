import test from 'node:test';
import assert from 'node:assert/strict';
import { SEG, forward, inverse, separate } from '../src/app/split/dsp.js';
import { istft, stft } from '../src/app/split/roformer.js';
const noise = n => { const x = Float32Array.from({ length: n }, () => Math.random() - 0.5); for (let i = n - 1; i > 0; i--) x[i] = (x[i] + x[i - 1]) / 2; return x; };
const worst = (a, b, from = 0, to = a.length) => { let w = 0; for (let i = from; i < to; i++) w = Math.max(w, Math.abs(a[i] - b[i])); return w; };
test('Demucs spectrogram survives the round trip', () => {
  const l = noise(SEG), r = noise(SEG), a = new Float32Array(SEG), b = new Float32Array(SEG);
  inverse(forward(l, r), 0, a, b);
  assert.ok(Math.max(worst(a, l, 2000, SEG - 2000), worst(b, r, 2000, SEG - 2000)) < 1e-3);
});
test('RoFormer spectrogram survives the round trip', () => {
  const n = 176400, l = noise(n), r = noise(n), s = stft(l, r);
  assert.equal(s.T, 345);
  const o = istft(s.real, s.imag, 0, n);
  assert.ok(Math.max(worst(o.l, l), worst(o.r, r)) < 1e-4);
});
test('pieces join without gaps or bumps, in order', async () => {
  for (const [len, chunk, normalize] of [[50000, SEG, true], [SEG, SEG, true], [SEG * 2 + 1234, SEG, true], [1000000, 176400, false], [3, 176400, false]]) {
    const l = noise(len), r = noise(len), a = new Float32Array(len), b = new Float32Array(len); let at = 0;
    await separate({ L: l, R: r, parts: 1, chunk, normalize, run: async (x, y) => [{ l: x, r: y }], onBlock: (_, x, y) => { a.set(x, at); b.set(y, at); at += x.length; } });
    assert.equal(at, len);
    assert.ok(Math.max(worst(a, l), worst(b, r)) < 1e-4, String(len));
  }
});
