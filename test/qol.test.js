import test from 'node:test';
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
  buildChordSiteSearch,
  generateMinimalThumb,
} from '../src/app/qol-utils.js';

test('formatSetlistChat builds clean WhatsApp/Messenger summary', () => {
  const out = formatSetlistChat({
    id: 'abc',
    title: 'Sunday Worship',
    date: '2027-01-03',
    items: [
      { title: 'Goodness of God', key: 'G', bpm: 63, leads: 'Lea' },
      { title: 'Papuri Kay Yahweh', key: 'E' },
    ],
    roster: [{ role: 'Keys', name: 'Erwin' }],
  }, 'https://example.com');
  assert.match(out, /\*Sunday Worship\*/);
  assert.match(out, /2027-01-03/);
  assert.match(out, /1\. Goodness of God \(Key: G · 63 BPM · Lead: Lea\)/);
  assert.match(out, /• Keys: Erwin/);
  assert.match(out, /https:\/\/example\.com\/setlists\/abc/);
});

test('findDuplicates detects near-identical titles ignoring parenthetical suffixes', () => {
  const groups = findDuplicates([
    { id: '1', title: 'Goodness of God' },
    { id: '2', title: 'Goodness Of God (Live)' },
    { id: '3', title: 'Way Maker' },
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].length, 2);
});

test('pivotChord returns helpful modulation hint or null for same key', () => {
  assert.equal(pivotChord('G', 'G'), null);
  assert.match(pivotChord('G', 'A') || '', /E/);
  assert.match(pivotChord('C', 'F') || '', /Bb|C/);
});

test('chordFunction maps I, IV, V, and vi accurately', () => {
  assert.equal(chordFunction('G', 'G'), 'I');
  assert.equal(chordFunction('C', 'G'), 'IV');
  assert.equal(chordFunction('D7', 'G'), 'V');
  assert.equal(chordFunction('Em', 'G'), 'vi');
  assert.equal(chordFunction('Am', 'G'), null);
});

test('vocalComfortBadge describes transposition shift', () => {
  assert.equal(vocalComfortBadge(0), 'Original range');
  assert.match(vocalComfortBadge(2), /brighter/);
  assert.match(vocalComfortBadge(4), /higher/);
  assert.match(vocalComfortBadge(-2), /warmer/);
  assert.match(vocalComfortBadge(-4), /lower/);
});

test('restedSongs finds songs not sung in 90+ days', () => {
  const songs = [{ id: 'a', title: 'Recent' }, { id: 'b', title: 'Old' }, { id: 'c', title: 'Never' }];
  const sets = [
    { date: '2026-12-20', items: [{ songId: 'a' }] },
    { date: '2026-08-01', items: [{ songId: 'b' }] },
  ];
  const res = restedSongs(songs, sets, 90, '2027-01-01');
  assert.deepEqual(res.map(x => x.song.id).sort(), ['b', 'c']);
});

test('keyChangedFromHistory flags key changes from last service', () => {
  const sets = [
    { id: 's1', date: '2026-12-10', title: 'Old Set', items: [{ songId: 'g1', key: 'G' }] },
    { id: 's2', date: '2027-01-01', title: 'Now', items: [{ songId: 'g1', key: 'A' }] },
  ];
  const chg = keyChangedFromHistory('g1', 'A', sets, 's2');
  assert.equal(chg?.key, 'G');
  assert.equal(keyChangedFromHistory('g1', 'G', sets, 's2'), null);
});

test('validatePrefsBackup whitelists valid app preference keys only', () => {
  const clean = validatePrefsBackup({ theme: 'oled', uiScale: 1.1, chordColors: true, badKey: 'hack' });
  assert.deepEqual(clean, { theme: 'oled', uiScale: 1.1, chordColors: true });
  assert.equal(validatePrefsBackup(null), null);
});

test('parseChordSites and buildChordSiteSearch handle custom domains cleanly', () => {
  const sites = parseChordSites('https://www.praisecharts.com/songs, songselect.ccli.com\nnot-a-domain');
  assert.deepEqual(sites, ['www.praisecharts.com', 'songselect.ccli.com']);
  const [label, url] = buildChordSiteSearch(sites[0], 'Goodness of God');
  assert.equal(label, 'Praisecharts');
  assert.match(url, /site%3Awww\.praisecharts\.com/);
});

test('generateMinimalThumb outputs deterministic minimalist SVG data URI', () => {
  const a = generateMinimalThumb('Papuri Kay Yahweh', ['Fast Praise']);
  const b = generateMinimalThumb('Papuri Kay Yahweh', ['Fast Praise']);
  const c = generateMinimalThumb('Silent Night', ['Altar']);
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.match(a, /^data:image\/svg\+xml;utf8,/);
});
