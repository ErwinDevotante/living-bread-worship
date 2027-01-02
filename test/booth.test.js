import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildScriptureSlides,
  chunkSectionLines,
  chunkVerseText,
  classifySection,
  findBibleBook,
  formatCountdown,
  makeBroadcastState,
  parseBibleRef,
  parseBibleXml,
  splitBilingualLine,
} from '../src/app/booth-utils.js';

const SAMPLE_XML = `\uFEFF<?xml version="1.0" encoding="utf-8"?>
<bible translation="Tagalog 2012 (Test MBB)" status="Sample">
  <testament name="Old">
    <book number="19">
      <chapter number="23">
        <verse number="1">Si Yahweh ang aking pastol, hindi ako magkukulang;</verse>
        <verse number="2"></verse>
      </chapter>
    </book>
  </testament>
  <testament name="New">
    <book number="43">
      <chapter number="3">
        <verse number="16">Sapagkat gayon na lamang ang pag-ibig ng Diyos sa sangkatauhan, kaya&apos;t ibinigay niya ang kanyang kaisa-isang Anak, upang ang sinumang sumampalataya sa kanya ay hindi mapahamak, kundi magkaroon ng buhay na walang hanggan.</verse>
      </chapter>
    </book>
  </testament>
</bible>`;

test('parseBibleXml handles BOM, entities, empty placeholders, and Tagalog book names', () => {
  const { meta, chapters } = parseBibleXml(SAMPLE_XML);
  assert.equal(meta.name, 'Tagalog 2012 (Test MBB)');
  assert.equal(meta.bookCount, 2);
  assert.equal(meta.chapterCount, 2);
  assert.equal(meta.verseCount, 2);
  const ps = chapters.find(c => c.book === 19 && c.chapter === 23);
  assert.equal(ps.verses.length, 1);
  assert.match(ps.verses[0].text, /Si Yahweh/);
  const jn = chapters.find(c => c.book === 43 && c.chapter === 3);
  assert.match(jn.verses[0].text, /kaya't ibinigay/);
  assert.equal(meta.books.find(b => b.number === 43)?.name, 'Juan');
});

test('parseBibleXml rejects invalid XML without <bible> root', () => {
  assert.throws(() => parseBibleXml('<xml><verse>hi</verse></xml>'), /<bible>/);
});

test('parseBibleRef matches Tagalog, English, and shorthand aliases', () => {
  assert.deepEqual(parseBibleRef('Juan 3:16'), {
    bookNumber: 43,
    bookNameTl: 'Juan',
    bookNameEn: 'John',
    chapter: 3,
    verseStart: 16,
    verseEnd: 16,
  });
  const jnRange = parseBibleRef('jn 3:16-18');
  assert.equal(jnRange.bookNumber, 43);
  assert.equal(jnRange.verseStart, 16);
  assert.equal(jnRange.verseEnd, 18);
  const ps = parseBibleRef('Awit 23:1');
  assert.equal(ps.bookNumber, 19);
  assert.equal(findBibleBook('Psalms')?.number, 19);
  assert.equal(parseBibleRef('not a verse'), null);
});

test('chunkVerseText splits long verses cleanly on punctuation boundaries', () => {
  const long = 'Sapagkat gayon na lamang ang pag-ibig ng Diyos sa sangkatauhan, kaya\'t ibinigay niya ang kanyang kaisa-isang Anak, upang ang sinumang sumampalataya sa kanya ay hindi mapahamak, kundi magkaroon ng buhay na walang hanggan.';
  const chunks = chunkVerseText(long, 128);
  assert.ok(chunks.length >= 2);
  for (const c of chunks) assert.ok(c.length <= 128);
  const slides = buildScriptureSlides('Juan 3:16', [{ n: 16, text: long }], 128);
  assert.equal(slides.length, chunks.length);
  assert.equal(slides[0].part, 1);
  assert.equal(slides[0].total, chunks.length);
});

test('splitBilingualLine and chunkSectionLines support stacked lyrics', () => {
  assert.deepEqual(splitBilingualLine('Ikaw ang Diyos || You are God'), {
    primary: 'Ikaw ang Diyos',
    secondary: 'You are God',
  });
  const chunks = chunkSectionLines([
    'Line 1 || One',
    'Line 2 || Two',
    'Line 3 || Three',
  ], 2, true);
  assert.equal(chunks.length, 2);
  assert.deepEqual(chunks[0].lines, ['Line 1', 'Line 2']);
  assert.deepEqual(chunks[0].secondary, ['One', 'Two']);
  assert.deepEqual(chunks[1].lines, ['Line 3']);
});

test('classifySection categorizes common worship section headings', () => {
  assert.equal(classifySection('Verse 1').kind, 'verse');
  assert.equal(classifySection('Pre-Chorus').kind, 'pre');
  assert.equal(classifySection('Chorus').kind, 'chorus');
  assert.equal(classifySection('Bridge 2').kind, 'bridge');
  assert.equal(classifySection('Tag').kind, 'tag');
  assert.equal(classifySection('Intro').kind, 'intro');
  assert.equal(classifySection('Outro').kind, 'outro');
});

test('formatCountdown and makeBroadcastState return predictable values', () => {
  assert.equal(formatCountdown(5 * 60e3), '05:00');
  assert.equal(formatCountdown(-1000), '00:00');
  const a = makeBroadcastState({ kind: 'song', lines: ['Hello'] });
  const b = makeBroadcastState({ kind: 'song', lines: ['World'] }, a);
  assert.equal(a.seq, 1);
  assert.equal(b.seq, 2);
  assert.equal(b.mode, 'normal');
});

test('chunkSectionLines strips parenthetical chord progressions, slash chords, and stage cues', async () => {
  const { songSlidesFromChart } = await import('../src/app/booth-utils.js');
  const { slides } = songSlidesFromChart({
    title: 'Papuri Kay Yahweh',
    chart: `[Verse 1]\n( A - Asus - A )\nMay bagong awit ng pagpupuri (Sa'yo)\nE/G#m\nBRIDGE: BASS ONLY\nYahweh, Yahweh`,
  }, 4);
  const allText = slides.flatMap(s => s.lines).join('\n');
  assert.match(allText, /May bagong awit ng pagpupuri/);
  assert.match(allText, /Yahweh, Yahweh/);
  assert.ok(!/Asus|E\/G#m|BASS ONLY/i.test(allText), `Expected chords/cues stripped, got:\n${allText}`);
});
