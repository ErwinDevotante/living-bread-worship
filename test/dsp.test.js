import test from 'node:test';
import assert from 'node:assert/strict';
import { SEG, forward, inverse, separate } from '../src/app/split/dsp.js';
const noise = n => Float32Array.from({ length: n }, () => Math.random() - 0.5);
test('spectrogram survives the round trip', () => {
  const l = noise(SEG), r = noise(SEG), a = new Float32Array(SEG), b = new Float32Array(SEG);
  // The model never sees the very top frequency, so soften the noise first.
  for (const x of [l, r]) for (let i = SEG - 1; i > 0; i--) x[i] = (x[i] + x[i - 1]) / 2;
  inverse(forward(l, r), 0, a, b);
  let worst = 0; for (let i = 2000; i < SEG - 2000; i++) worst = Math.max(worst, Math.abs(a[i] - l[i]), Math.abs(b[i] - r[i]));
  assert.ok(worst < 1e-3, String(worst));
});
test('pieces join without gaps or bumps', async () => {
  for (const len of [50000, SEG, SEG * 2 + 1234]) {
    const l = noise(len), r = noise(len), [[a, b]] = await separate(l, r, 1, async (x, y) => [{ l: x, r: y }]);
    let worst = 0; for (let i = 0; i < len; i++) worst = Math.max(worst, Math.abs(a[i] - l[i]), Math.abs(b[i] - r[i]));
    assert.ok(worst < 1e-4, `${len}: ${worst}`);
  }
});
