import test from 'node:test';
import assert from 'node:assert/strict';
import { separateLite } from '../src/app/split/lite.js';

function synthMix(n, sr = 44100) {
  const L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const bass = 0.25 * Math.sin(2 * Math.PI * 82.4 * t);
    const vox = 0.2 * Math.sin(2 * Math.PI * 523.25 * t);
    const guitar = 0.15 * Math.sin(2 * Math.PI * 330 * t);
    const drum = (i % 11025 < 400) ? 0.35 * (Math.random() * 2 - 1) : 0;
    L[i] = bass + vox + guitar + drum;
    R[i] = bass + vox - guitar + drum;
  }
  return { L, R };
}

test('Phone Lite separator produces exact-length, clean 4 stems', async () => {
  const n = 44100 * 2 + 333; // ~2 seconds, odd length
  const { L, R } = synthMix(n);
  const counts = [0, 0, 0, 0];
  const sums = [0, 0, 0, 0];
  const t0 = performance.now();

  await separateLite({
    L, R, sampleRate: 44100,
    onBlock: (p, l, r) => {
      assert.equal(l.length, r.length);
      counts[p] += l.length;
      for (let i = 0; i < l.length; i++) {
        assert.ok(Number.isFinite(l[i]) && Number.isFinite(r[i]), `non-finite sample in stem ${p}`);
        assert.ok(Math.abs(l[i]) <= 1.0001 && Math.abs(r[i]) <= 1.0001, `clipped sample in stem ${p}`);
        sums[p] += Math.abs(l[i]) + Math.abs(r[i]);
      }
    },
  });

  const ms = performance.now() - t0;
  for (let p = 0; p < 4; p++) {
    assert.equal(counts[p], n, `stem ${p} length mismatch`);
    assert.ok(sums[p] > 1, `stem ${p} should contain signal`);
  }
  assert.ok(ms < 5000, `expected fast separation, took ${ms.toFixed(0)}ms`);
});
