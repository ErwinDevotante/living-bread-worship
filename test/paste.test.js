import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanChart } from '../src/app/paste.js';
import { parseChart } from '../src/app/music.js';

test('tidies a chord page with menus above and below', () => {
  const r = cleanChart(`Search
Load-in Chords by The Road Crew
4.8
1,204 ratings
Difficulty: novice
Tuning: E A D G B E
Key: G
Capo: 2nd fret
Tempo: 72 bpm
Transpose
-1
+1

[Intro]
G  C  G  D

[Verse 1]
G             C
Cases on the tarmac
Em          D
Someone tapes an arrow

[Chorus]
C       G
Count me in tonight

[Bridge]
e|-----0-----3-----|
B|---1-----1-------|
Am   C

[Chorus]

Last update: Jan 3
Share this
Related songs
Another title`);
  assert.equal(r.title, 'Load-in'); assert.equal(r.artist, 'The Road Crew'); assert.equal(r.key, 'G'); assert.equal(r.capo, 2); assert.equal(r.bpm, 72);
  const c = parseChart(r.chart);
  assert.deepEqual(c.sections.map(s => s.name), ['Intro', 'Verse 1', 'Chorus', 'Bridge', 'Chorus']);
  assert.equal(c.sections[4].lines.length, 1, 'the empty chorus is filled in');
  assert.ok(!/Related|Transpose|-----|ratings|update/i.test(r.chart)); assert.ok(r.dropped.some(x => /Related/.test(x)));
  assert.match(r.chart, /G {13}C\nCases on the tarmac/);
});
test('reads headings and chords written on one line, in English and Filipino', () => {
  const r = cleanChart(`INTRO: G - D - Em - C\n\nBerso 1:\nG      D\nIlagay ang gamit\n\nKORO (2x)\nC     G\nHanda na ang lahat\n\nRepeat Chorus`);
  assert.deepEqual(parseChart(r.chart).sections.map(s => s.name), ['Intro', 'Berso 1', 'Koro 2x', 'Repeat Chorus']);
  assert.match(r.chart, /\[Intro\]\nG D Em C/); assert.equal(r.chords, 8);
});
test('closes the gaps of double-spaced pages', () => {
  const r = cleanChart(['[Verse 1]', 'G    C', 'Words one here', 'G    D', 'Words two here', 'Em   D', 'Words three here', 'C    G', 'Words four here'].join('\n\n'));
  assert.equal(r.chart.split('\n').filter(l => !l.trim()).length, 0); assert.equal(parseChart(r.chart).sections[0].lines.length, 4);
});
test('chords in round brackets', () => {
  const r = cleanChart('(G)Cases on the (C)tarmac\n(Em)Someone tapes an (D)arrow');
  assert.equal(r.chords, 4); assert.match(r.chart, /^\[G\]Cases on the \[C\]tarmac/);
});
test('plain words and tidy charts are left alone', () => {
  assert.equal(cleanChart('Cases on the tarmac\nShare the load with me\nPrint the list again').chart, 'Cases on the tarmac\nShare the load with me\nPrint the list again');
  const t = '[Verse 1]\nG      C\nShare the load\n@drums: Hats only\n\n[Chorus]\nC [G]\nFull kit'; assert.ok(cleanChart(t).chart.includes('@drums: Hats only') && cleanChart(t).chart.includes('Share the load'));
  assert.equal(cleanChart(cleanChart(t).chart).chart, cleanChart(t).chart);
});
