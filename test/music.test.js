import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/app/music.js';
import { layoutRows } from '../src/app/import.js';

test('transposes chords, including slash chords and flats', () => {
  assert.equal(M.transposeChord('G/B', 2, 'A'), 'A/C#');
  assert.equal(M.transposeChord('Am7', 1, 'Bbm'), 'Bbm7');
  assert.equal(M.transposeChord('F#m7b5', -1, 'F'), 'Fm7b5');
  assert.equal(M.semitonesBetween('G', 'F'), -2);
  assert.equal(M.transposeKey('Em', 3), 'Gm');
});
test('writes Nashville numbers', () => {
  assert.equal(M.toNumber('D/F#', 'G'), '5/7');
  assert.equal(M.toNumber('Em', 'G'), '6m');
  assert.equal(M.toNumber('Em', 'Em'), '6m');
});
test('tells chords from words', () => {
  for (const l of ['G  C  D/F#', '| Am7 | Bbmaj7 |', 'Csus4 (G) x2', '( A - Asus - A )', 'E/G#m', '(A - E/G# - F#m)']) assert.ok(M.isChordLine(l), l);
  for (const l of ['Go Down Again', 'Add more bass', 'A long road', 'May bagong awit ng pagpupuri (Sa\'yo)']) assert.ok(!M.isChordLine(l), l);
});
test('reads chords above words, ChordPro and cues', () => {
  const c = M.parseChart('{title: Test}\n{key: G}\n[Verse 1]\nG     C\nHello there\n[Chorus]\n[G]One [D/F#]two\n@drums: half time');
  assert.equal(c.meta.title, 'Test');
  assert.deepEqual(c.sections.map(s => s.name), ['Verse 1', 'Chorus']);
  assert.deepEqual(c.sections[0].lines[0].segs, [{ chord: 'G', text: 'Hello ' }, { chord: 'C', text: 'there' }]);
  assert.equal(c.sections[1].lines[0].segs[1].chord, 'D/F#');
  assert.equal(c.sections[1].lines[1].cue, 'drums');
  assert.equal(M.guessKey(c), 'G');
});
test('builds chord notes and shapes', () => {
  assert.deepEqual(M.chordNotes('C').intervals, [0, 4, 7]);
  assert.deepEqual(M.chordNotes('Am7').intervals, [0, 3, 7, 10]);
  assert.deepEqual(M.chordNotes('Cmaj7').intervals, [0, 4, 7, 11]);
  assert.deepEqual(M.chordNotes('G7').intervals, [0, 4, 7, 10]);
  const open = [4, 9, 2, 7, 11, 4]; // low E to high E
  for (const ch of ['C', 'F', 'Bb', 'F#m', 'C#m7', 'Ebmaj7', 'Ab', 'Bm', 'G#7', 'Dsus4', 'Cadd9']) {
    const n = M.chordNotes(ch), ok = new Set(n.intervals.map(i => (n.root + i) % 12));
    M.guitarShape(ch).forEach((f, i) => f != null && assert.ok(ok.has((open[i] + f) % 12), `${ch} string ${i}`));
  }
});
test('lines PDF chords up with the words below', () => {
  const rows = layoutRows([{ str: 'G', x: 50, y: 100, w: 8, h: 10 }, { str: 'C', x: 110, y: 100, w: 8, h: 10 }, { str: 'Hello there friend', x: 50, y: 88, w: 108, h: 10 }]);
  assert.equal(rows[0].indexOf('C'), 10);
  assert.equal(rows[1], 'Hello there friend');
});
