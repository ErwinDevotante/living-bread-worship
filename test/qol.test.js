import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatSetlistChat,
  findDuplicates,
  pivotChord,
  chordFunction,
  vocalComfortBadge,
  restedSongs,
  keyChangedFromHistory,
  validatePrefsBackup,
  parseChordSites,
  generateMinimalThumb,
} from '../src/app/qol-utils.js';

test('formatSetlistChat includes title, date, songs, roster, and link', () => {
  const txt = formatSetlistChat(
    {
      id: 'set-1',
      title: 'Sunday Morning',
      date: '2027-01-03',
      items: [{ title: 'At the Cross', key: 'E', bpm: 72, leads: 'Hannah' }],
      roster: [{ role: 'Vocals', name: 'Hannah' }],
    },
    'https://lbw.example',
  );
  assert.match(txt, /\*Sunday Morning\*/);
  assert.match(txt, /2027-01-03/);
  assert.match(txt, /1\. At the Cross \(Key: E · 72 BPM · Lead: Hannah\)/);
  assert.match(txt, /• Vocals: Hannah/);
  assert.match(txt, /https:\/\/lbw\.example\/setlists\/set-1/);
});

test('findDuplicates groups matching normalized titles ignoring parentheticals', () => {
  const groups = findDuplicates([
    { id: '1', title: 'Amazing Grace (Live)' },
    { id: '2', title: 'amazing grace!' },
    { id: '3', title: 'At the Cross' },
  ]);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].map(s => s.id), ['1', '2']);
});

test('pivotChord handles identical, step, fifth, and distant keys', () => {
  assert.equal(pivotChord('G', 'G'), null);
  assert.match(pivotChord('G', 'A'), /E/);
  assert.match(pivotChord('C', 'G'), /G/);
  assert.match(pivotChord('C', 'Gb'), /sus4/);
});

test('chordFunction classifies I, IV, V, and vi chords', () => {
  assert.equal(chordFunction('G', 'G'), 'I');
  assert.equal(chordFunction('C', 'G'), 'IV');
  assert.equal(chordFunction('D', 'G'), 'V');
  assert.equal(chordFunction('Em', 'G'), 'vi');
  assert.equal(chordFunction('Am', 'G'), null);
});

test('vocalComfortBadge describes transposition steps', () => {
  assert.equal(vocalComfortBadge(0), 'Original range');
  assert.equal(vocalComfortBadge(2), '+2 slightly brighter');
  assert.equal(vocalComfortBadge(4), '+4 higher belt');
  assert.equal(vocalComfortBadge(-1), '-1 slightly warmer');
  assert.equal(vocalComfortBadge(-4), '-4 lower / relaxed');
});

test('restedSongs excludes songs sung within window and keeps old/never-sung songs', () => {
  const songs = [
    { id: 'recent', title: 'Recent' },
    { id: 'old', title: 'Old' },
    { id: 'never', title: 'Never' },
  ];
  const sets = [
    { date: '2026-12-27', items: [{ songId: 'recent' }] },
    { date: '2026-08-01', items: [{ songId: 'old' }] },
    { date: '2027-02-01', items: [{ songId: 'never' }] }, // future date ignored
  ];
  const res = restedSongs(songs, sets, 90, '2027-01-01');
  assert.deepEqual(res.map(r => r.song.id), ['never', 'old']);
  assert.equal(res[0].lastSung, null);
  assert.equal(res[1].lastSung, '2026-08-01');
});

test('keyChangedFromHistory detects key differences from most recent setlist', () => {
  const sets = [
    { id: 's1', date: '2026-12-27', title: 'Old Set', items: [{ songId: 'a', key: 'F' }] },
    { id: 's2', date: '2026-10-01', title: 'Older', items: [{ songId: 'a', key: 'G' }] },
    { id: 's3', date: '2027-01-03', title: 'Current', items: [{ songId: 'a', key: 'G' }] },
  ];
  const diff = keyChangedFromHistory('a', 'G', sets, 's3');
  assert.equal(diff?.key, 'F');
  assert.equal(keyChangedFromHistory('a', 'F', sets, 's3'), null);
});

test('validatePrefsBackup keeps allowlisted keys including showLastSung and drops unknown keys', () => {
  const clean = validatePrefsBackup({ showLastSung: false, theme: 'oled', evil: 123 });
  assert.deepEqual(clean, { showLastSung: false, theme: 'oled' });
  assert.equal(validatePrefsBackup(null), null);
});

test('parseChordSites normalizes domains and filters invalid lines', () => {
  assert.deepEqual(
    parseChordSites('https://www.ultimate-guitar.com/tabs, songselect.ccli.com\nnot a domain'),
    ['www.ultimate-guitar.com', 'songselect.ccli.com'],
  );
});

test('generateMinimalThumb returns an inline topic-matched SVG data URI', () => {
  const url = generateMinimalThumb('At the Cross');
  assert.match(url, /^data:image\/svg\+xml;utf8,/);
  assert.match(decodeURIComponent(url), /<rect width="48" height="48"/);
});
