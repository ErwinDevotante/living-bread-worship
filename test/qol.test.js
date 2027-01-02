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
  findDuplicateSetlists,
  getChordDirectories,
  canEditChatMessage,
  splitMedleyParts,
  CHAT_EDIT_WINDOW_MS,
  APP_VERSION,
  APP_CHANGELOG,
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

test('findDuplicates recommends the most complete and recent copy', () => {
  const groups = findDuplicates([
    { id: 'thin', title: 'Goodness of God', chart: '', updatedAt: 100 },
    { id: 'rich', title: 'Goodness of God', artist: 'Bethel Music', key: 'A', bpm: 63, trackId: 'tr-1', chart: '[Verse 1]\nA D\nI love You Lord, for Your mercy never fails me all my days I have been held in Your hands from the moment I wake up.', updatedAt: 200 },
  ], [{ id: 's1', items: [{ songId: 'rich' }] }]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0][0].id, 'rich');
  assert.equal(groups[0][0]._recommended, true);
  assert.equal(groups[0][1]._recommended, false);
});

test('findDuplicateSetlists detects matching names and overlapping same-day setlists', () => {
  const groups = findDuplicateSetlists([
    { id: 'a', title: 'Sunday Worship', date: '2027-01-10', items: [{ songId: 's1', chart: 'x'.repeat(40) }] },
    { id: 'b', title: 'sunday worship', date: '2027-01-10', items: [{ songId: 's1', chart: 'x'.repeat(40) }, { songId: 's2', chart: 'y'.repeat(40) }] },
    { id: 'c', title: 'Youth Night', date: '2027-01-15', items: [{ songId: 's9' }] },
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0][0].id, 'b');
  assert.equal(groups[0][0]._recommended, true);
});

test('getChordDirectories returns editable defaults merged with legacy extras and APP_VERSION is 2.2.0', () => {
  const dirs = getChordDirectories({ extraChordSites: 'songselect.ccli.com' });
  assert.ok(dirs.some(d => d.domain === 'ultimate-guitar.com'));
  assert.ok(dirs.some(d => d.domain === 'songselect.ccli.com'));
  assert.equal(APP_VERSION, '2.2.0');
  assert.deepEqual(APP_CHANGELOG.slice(0, 4).map(x => x[0]), ['v2.2.0', 'v2.1.0', 'v2.0.0', 'v1.9.0']);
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

test('canEditChatMessage enforces 15-minute window and author ownership', () => {
  const now = 1_700_000_000_000;
  assert.equal(canEditChatMessage({ uid: 'u1', at: now - 1000 }, 'u1', now), true);
  assert.equal(canEditChatMessage({ uid: 'u1', at: now - CHAT_EDIT_WINDOW_MS }, 'u1', now), true);
  assert.equal(canEditChatMessage({ uid: 'u1', at: now - CHAT_EDIT_WINDOW_MS - 1 }, 'u1', now), false);
  assert.equal(canEditChatMessage({ uid: 'u2', at: now - 1000 }, 'u1', now), false);
  assert.equal(canEditChatMessage({ uid: 'u1', kind: 'poll', at: now - 1000 }, 'u1', now), false);
});

test('splitMedleyParts detects slash, pipe, and plus medleys and restedSongs credits medleyIds', () => {
  assert.deepEqual(splitMedleyParts('Way Maker / Goodness of God (Live)'), ['Way Maker', 'Goodness of God']);
  assert.deepEqual(splitMedleyParts('Blessed Be + Shout to the Lord'), ['Blessed Be', 'Shout to the Lord']);
  assert.deepEqual(splitMedleyParts('Amazing Grace'), []);
  const songs = [
    { id: 'medley', title: 'Way Maker / Goodness', medleyIds: ['s1'] },
    { id: 's1', title: 'Way Maker' },
    { id: 's2', title: 'Unscheduled Song' },
  ];
  const sets = [{ date: '2026-12-20', items: [{ songId: 'medley' }] }];
  const res = restedSongs(songs, sets, 90, '2027-01-01');
  assert.deepEqual(res.map(r => r.song.id), ['s2']);
});

test('validatePrefsBackup keeps notificationsEnabled and ecoMode', () => {
  assert.deepEqual(validatePrefsBackup({ notificationsEnabled: true, ecoMode: true, foo: 'bar' }), { notificationsEnabled: true, ecoMode: true });
});

test('reconcileSetlistItem forceSync pushes library edits and preserves custom transposed setlist keys', async () => {
  const { reconcileSetlistItem } = await import('../src/app/qol-utils.js');
  const libSong = {
    id: 's1',
    title: 'Goodness of God',
    artist: 'Bethel Music',
    key: 'G',
    bpm: 64,
    youtube: 'abc12345678',
    chart: '[Verse]\n[G]I love You Lord',
    topic: 'faithfulness',
  };
  const byId = new Map([['s1', libSong]]);
  const byNorm = new Map([['goodness of god', libSong]]);
  // Standard item in same key updates directly
  const sameKey = reconcileSetlistItem({ id: 'i1', songId: 's1', title: 'Goodness of God', key: 'G', origKey: 'G', chart: 'old chart', bpm: 60 }, byId, byNorm, { forceSync: true });
  assert.equal(sameKey.changed, true);
  assert.equal(sameKey.chart, libSong.chart);
  assert.equal(sameKey.bpm, 64);
  assert.equal(sameKey.youtube, 'abc12345678');

  // Transposed setlist copy keeps custom service key while transforming new chart
  const transposed = reconcileSetlistItem(
    { id: 'i2', songId: 's1', title: 'Goodness of God', key: 'A', origKey: 'G', chart: '[Verse]\n[A]Old' },
    byId,
    byNorm,
    { forceSync: true, transpose: (txt, from, to) => txt.replace(`[${from}]`, `[${to}]`) },
  );
  assert.equal(transposed.changed, true);
  assert.equal(transposed.key, 'A');
  assert.equal(transposed.origKey, 'G');
  assert.equal(transposed.chart, '[Verse]\n[A]I love You Lord');
});

