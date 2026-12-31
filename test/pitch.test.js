import test from 'node:test';
import assert from 'node:assert/strict';
import { pitchOf } from '../src/app/audio/pitch.js';
test('the tuner hears bass and guitar strings within 2 cents', () => {
  for (const f of [41.2, 55, 82.41, 110, 146.83, 196, 246.94, 329.63, 440]) {
    const x = Float32Array.from({ length: 1800 }, (_, i) => [1, 0.6, 0.4, 0.2].reduce((a, g, h) => a + 0.1 * g * Math.sin((2 * Math.PI * f * (h + 1) * i) / 12000 + h), 0));
    assert.ok(Math.abs(1200 * Math.log2(pitchOf(x, 12000) / f)) < 2, `${f}: ${pitchOf(x, 12000)}`);
  }
  assert.equal(pitchOf(new Float32Array(1800), 12000), null);
});
