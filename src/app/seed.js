// First-run examples for the on-this-device mode: one original instrumental sketch and one hymn from 1779.
import { db } from './store.js';
import { DEMO_DURATION } from './audio/demo.js';
const bar = 2.4;
export async function seed() {
  if (localStorage.getItem('livingbread:seeded')) return;
  localStorage.setItem('livingbread:seeded', '1');
  const now = Date.now(), base = { ownerId: 'local', ownerName: 'You', beats: 4, capo: 0, language: 'English', youtube: '', artwork: '', public: false, ratings: {}, createdAt: now, updatedAt: now };
  const chart = `[Intro]\n| G | C | G | D |\n@drums: Hats only, kick from bar 3\n\n[Verse 1]\nG                C\nCases on the tarmac, cable on the floor\nEm                D\nSomeone tapes an arrow pointing to the door\n@bass: Straight quarter notes\n\n[Chorus]\nC         D          G        Em\nCount me in, count me in, I can hear it now\nC         D          G\nCount me in, count me in, turn the house lights down\n@drums: Full kit, push the ands\n\n[Ending]\n| C | G |\n@all: Hold the last chord`;
  await db.set('tracks/demo-track', { ownerId: 'local', songId: 'demo', title: 'Demo', state: 'done', bpm: 100, offset: 0, key: 'G', duration: DEMO_DURATION, stems: Object.fromEntries(['vocals', 'drums', 'bass', 'guitar', 'piano', 'other'].map(s => [s, 'demo:' + s])), sections: [['Intro', 0, 4], ['Verse 1', 4, 12], ['Chorus', 12, 20], ['Ending', 20, 22.4]].map(([name, a, b], i) => ({ id: 's' + i, name, start: a * bar, end: b * bar, part: i })) });
  await db.set('songs/demo', { ...base, title: 'Load-in', artist: 'Demo', key: 'G', bpm: 100, duration: 54, genre: 'Demo', tags: ['opener'], chart, trackId: 'demo-track' });
  await db.set('songs/grace', { ...base, title: 'Amazing Grace', artist: 'John Newton, 1779', key: 'G', bpm: 76, beats: 3, duration: 180, genre: 'Hymn', tags: ['hymn', 'acoustic'], updatedAt: now - 1, trackId: null, chart: '[Verse 1]\n[G]Amazing grace, how [C]sweet the [G]sound\nThat saved a wretch like [D]me\nI [G]once was lost, but [C]now am [G]found\nWas [Em]blind, but [D]now I [G]see' });
}
