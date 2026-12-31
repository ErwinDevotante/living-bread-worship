import test from 'node:test';
import assert from 'node:assert/strict';
import { detectBeats, RATE } from '../src/app/detect/beats.js';
import { alignChords, alignWords, sectionsFrom } from '../src/app/detect/align.js';
import { parseChart } from '../src/app/music.js';
// Kick on 1 and 3, snare on 2 and 4, bass and chord changes on the bar.
function band(bpmAt, secs, start = 0.4) {
  const x = new Float32Array(RATE * secs), beats = []; let t = start, k = 0;
  while (t < secs - 0.3) {
    beats.push(t); const i0 = Math.floor(t * RATE), len = 60 / bpmAt(t), root = [98, 130.8, 146.8, 82.4][Math.floor(k / 4) % 4];
    for (let i = 0; i < 1500; i++) x[i0 + i] += k % 2 ? 0.35 * Math.sin(i * 1.9) * Math.sin(i * 2.71) * Math.exp(-i / 260) : 0.7 * Math.sin((2 * Math.PI * 62 * i) / RATE) * Math.exp(-i / 500);
    for (let i = 0; i < len * RATE && i0 + i < x.length; i++) for (const r of [1, 1.25, 1.5, 2]) x[i0 + i] += 0.05 * Math.sin((2 * Math.PI * root * r * (i0 + i)) / RATE);
    t += len; k++;
  }
  return { x, beats };
}
for (const [name, f, tol] of [['steady 72', () => 72, 0.03], ['steady 128', () => 128, 0.03], ['speeding up from 96 to 104', t => 96 + (8 * t) / 60, 0.05]]) test('finds the beat: ' + name, () => {
  const { x, beats } = band(f, 60), r = detectBeats(x, x), near = t => Math.min(...r.times.map(b => Math.abs(b - t)));
  const late = beats.slice(4, -4).map(near).sort((a, b) => a - b);
  assert.ok(late[Math.floor(late.length * 0.9)] < tol, `${name}: ${late[Math.floor(late.length * 0.9)]}`);
  if (name.startsWith('steady')) { assert.equal(r.bpm, f()); assert.equal(r.beats, null); const bar = 240 / r.bpm, d = Math.abs(((r.offset - 0.4) % bar + bar) % bar); assert.ok(Math.min(d, bar - d) < 0.05, 'bar start ' + r.offset); } else assert.ok(r.beats.length > 80);
});
const chart = parseChart('[Intro]\nG C G D\n[Verse 1]\nG        C\nCases on the tarmac\nEm       D\ncable on the floor\n[Chorus]\nC        D\nCount me in tonight\nG        Em\nturn the house lights down');
test('follows words, misheard ones and repeated choruses included', () => {
  const say = (t, s) => s.split(' ').map((w, i) => ({ w, t: t + i * 0.35 }));
  const heard = [...say(10, 'cases on the tar mac'), ...say(14, 'table on the floor'), ...say(20, 'count me in tonight'), ...say(24, 'turn the house light down'), ...say(32, 'come me in tonight'), ...say(36, 'turn a house lights down')];
  const r = alignWords(chart, heard);
  assert.deepEqual(r.cues.map(c => [c.s, c.l]), [[1, 0], [1, 1], [2, 0], [2, 1], [2, 0], [2, 1]]);
  r.cues.forEach((c, i) => assert.ok(Math.abs(c.t - [10, 14, 20, 24, 32, 36][i]) < 0.5, JSON.stringify(r.cues)));
  assert.deepEqual(sectionsFrom(chart, r.cues, 42).map(s => s.name), ['Intro', 'Verse 1', 'Chorus', 'Chorus']);
});
test('nonsense does not match', () => { assert.ok(alignWords(chart, 'zebra quantum pickle orbit violin'.split(' ').map((w, i) => ({ w, t: i }))).score < 0.3); });
test('follows chords when there are no words to hear', () => {
  const v = n => { const a = new Float32Array(12); n.forEach(x => { a[x % 12] = 1; }); return a; }, G = v([7, 11, 2]), C = v([0, 4, 7]), D = v([2, 6, 9]), E = v([4, 7, 11]);
  const seq = [G, C, G, D, G, C, E, D, C, D, G, E, C, D, G, E].flatMap(c => [c, c, c, c]), beats = seq.map((_, i) => i * 0.5), voiced = seq.map((_, i) => i >= 16);
  const r = alignChords(chart, beats, seq, { voiced });
  assert.deepEqual(r.cues.map(c => [c.s, c.l, c.t]), [[0, 0, 0], [1, 0, 8], [1, 1, 12], [2, 0, 16], [2, 1, 20], [2, 0, 24], [2, 1, 28]]);
});
