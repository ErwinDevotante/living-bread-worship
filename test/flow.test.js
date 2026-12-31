import test from 'node:test';
import assert from 'node:assert/strict';
import { arrange, easyCapo, fitTrack, lead, slides } from '../src/app/flow.js';
import { parseChart } from '../src/app/music.js';
const chart = parseChart('[Verse 1]\nG C\nCases on the tarmac\n\n[Chorus]\nC G\nCount me in\nOne more\nTwo more\nThree more\nFour more\n\n[Bridge]\nEm D\nHold on');
test('arranging repeats and drops parts, and follows the recording', () => {
  const order = [0, 1, 1, 2], c = arrange(chart, order);
  assert.deepEqual(c.sections.map(s => s.name), ['Verse 1', 'Chorus', 'Chorus', 'Bridge']);
  assert.equal(arrange(chart, []), chart); assert.equal(arrange(chart, [9]), chart);
  const t = fitTrack({ sections: [{ part: 0, start: 0 }, { part: 1, start: 10 }, { part: 2, start: 20 }, { part: 1, start: 30 }, { part: 1, start: 40 }], cues: [{ s: 1, l: 0, t: 11 }, { s: 1, l: 0, t: 31 }, { s: 2, l: 0, t: 21 }] }, chart, order);
  assert.deepEqual(t.sections.map(s => s.part), [0, 1, 3, 2, 2]); assert.deepEqual(t.cues.map(c => c.s), [1, 2, 3]);
  assert.deepEqual(fitTrack({ sections: [{ part: 2, start: 0 }], cues: [{ s: 2, l: 0, t: 1 }] }, chart, [0, 1]).cues, []);
});
test('key changes between songs', () => {
  assert.equal(lead({ key: 'G' }, { key: 'G' }).kind, 'easy'); assert.equal(lead({ key: 'G' }, { key: 'Em' }).kind, 'easy');
  assert.match(lead({ key: 'G' }, { key: 'A' }).text, /^Up a whole step to A\. Play E7/); assert.match(lead({ key: 'D' }, { key: 'C' }).text, /^Down a whole step to C\. Play G7/);
  assert.equal(lead({ key: 'G' }, { key: 'C' }).kind, 'near'); assert.equal(lead({ key: '' }, { key: 'C' }).kind, 'none');
});
test('finds the capo with open shapes', () => {
  const r = easyCapo(['Bb', 'Eb', 'F', 'Gm'], 'Bb'); assert.ok([1, 3].includes(r.capo), 'capo ' + r.capo); assert.ok(r.saves > 2);
  assert.equal(easyCapo(['G', 'C', 'D', 'Em'], 'G').capo, 0);
});
test('screens of words are short and even', () => {
  const s = slides(chart); assert.deepEqual(s.map(x => x.lines.length), [1, 3, 2, 1]); assert.equal(s[1].s, 1); assert.ok(!JSON.stringify(s).includes('Em D'));
});
