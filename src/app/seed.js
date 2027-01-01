// Rich first-run examples for local/offline mode showcasing topic icons, year date badges,
// single Living Bread Worship Team hub, role emojis, away conflicts, and rich team chat.
import { db } from './store.js';
import { DEMO_DURATION } from './audio/demo.js';
import { TEAM_ID, TEAM_NAME, detectTopic } from './worship-utils.js';

const bar = 2.4;

export async function seed() {
  const existingTeam = await db.get(`teams/${TEAM_ID}`).catch(() => null);
  if (localStorage.getItem('livingbread:seeded:v2') && existingTeam) return;
  localStorage.setItem('livingbread:seeded:v2', '1');
  localStorage.setItem('livingbread:seeded', '1');

  const now = Date.now();
  const base = {
    ownerId: 'local',
    ownerName: 'You',
    beats: 4,
    capo: 0,
    language: 'English',
    youtube: '',
    artwork: '',
    public: true,
    ratings: {},
    createdAt: now - 86400e3 * 40,
    updatedAt: now - 86400e3 * 2,
  };

  // Track for the demo song
  await db.set('tracks/demo-track', {
    ownerId: 'local',
    songId: 'demo',
    title: 'Demo',
    state: 'done',
    bpm: 100,
    offset: 0,
    key: 'G',
    duration: DEMO_DURATION,
    stems: Object.fromEntries(['vocals', 'drums', 'bass', 'guitar', 'piano', 'other'].map(s => [s, 'demo:' + s])),
    sections: [['Intro', 0, 4], ['Verse 1', 4, 12], ['Chorus', 12, 20], ['Ending', 20, 22.4]].map(([name, a, b], i) => ({
      id: 's' + i, name, start: a * bar, end: b * bar, part: i,
    })),
  });

  const songs = [
    {
      id: 'at-the-cross',
      title: 'At the Cross',
      artist: 'Isaac Watts / Traditional',
      key: 'E',
      bpm: 72,
      duration: 240,
      genre: 'Hymn',
      tags: ['altar', 'communion', 'cross'],
      ownerId: 'local',
      ownerName: 'You',
      chart: '[Verse 1]\n[E]Alas and did my [A]Savior [B]bleed\nAnd [E]did my Sovereign [B]die\n\n[Chorus]\nAt the [E]cross, at the cross where I [A]first saw the light\nAnd the [B]burden of my heart rolled [E]away',
    },
    {
      id: 'light-of-the-world',
      title: 'Light of the World',
      artist: 'Worship Fellowship',
      key: 'G',
      bpm: 118,
      duration: 225,
      genre: 'Contemporary',
      tags: ['opening', 'fast praise', 'light'],
      ownerId: 'm-hannah',
      ownerName: 'Hannah Reyes',
      chart: '[Verse 1]\n[G]Morning breaks across the [C]sky\n[Em]Darkness fades before Your [D]light\n\n[Chorus]\n[C]Shine Jesus [D]shine, fill this [G]place with [Em]glory\n[C]Every heart will [D]rise and [G]sing',
    },
    {
      id: 'living-waters',
      title: 'Living Waters Flow',
      artist: 'Living Bread Collective',
      key: 'D',
      bpm: 74,
      duration: 265,
      genre: 'Worship',
      tags: ['slow worship', 'water', 'renewal'],
      ownerId: 'm-joshua',
      ownerName: 'Joshua Santos',
      chart: '[Verse 1]\n[D]Come to the river of [G]mercy\n[Bm]Wash every weary soul [A]clean\n\n[Chorus]\n[G]Living waters [A]flow over [D]me\n[Bm]Pour out Your [G]life till I am [A]free',
    },
    {
      id: 'crown-him-king',
      title: 'Crown Him King Forever',
      artist: 'Praise Collective',
      key: 'A',
      bpm: 128,
      duration: 215,
      genre: 'Praise',
      tags: ['fast praise', 'crown', 'majesty'],
      ownerId: 'm-caleb',
      ownerName: 'Caleb Mendoza',
      chart: '[Verse 1]\n[A]Lift your voice before the [D]throne\n[F#m]Honor belongs to [E]You alone\n\n[Chorus]\n[D]Crown Him [E]King, the [A]reigning [F#m]One\n[D]Worthy is the [E]risen [A]Son',
    },
    {
      id: 'spirit-fall-down',
      title: 'Spirit Fall Down',
      artist: 'Prayer Room',
      key: 'C',
      bpm: 68,
      duration: 290,
      genre: 'Soaking',
      tags: ['altar', 'fire', 'spirit'],
      ownerId: 'm-ruth',
      ownerName: 'Ruth Villanueva',
      chart: '[Verse 1]\n[C]Breath of heaven fill this [F]room\n[Am]Holy fire ignite our [G]hearts\n\n[Chorus]\n[F]Spirit fall [G]down, revive us [C]again\n[Am]Burn within our [F]souls, [G]amen',
    },
    {
      id: 'grace',
      title: 'Amazing Grace',
      artist: 'John Newton, 1779',
      key: 'G',
      bpm: 76,
      beats: 3,
      duration: 180,
      genre: 'Hymn',
      tags: ['hymn', 'acoustic', 'grace'],
      ownerId: 'local',
      ownerName: 'You',
      chart: '[Verse 1]\n[G]Amazing grace, how [C]sweet the [G]sound\nThat saved a wretch like [D]me\nI [G]once was lost, but [C]now am [G]found\nWas [Em]blind, but [D]now I [G]see',
    },
    {
      id: 'demo',
      title: 'Load-in',
      artist: 'Demo',
      key: 'G',
      bpm: 100,
      duration: 54,
      genre: 'Demo',
      tags: ['opener'],
      ownerId: 'local',
      ownerName: 'You',
      trackId: 'demo-track',
      chart: `[Intro]\n| G | C | G | D |\n@drums: Hats only, kick from bar 3\n\n[Verse 1]\nG                C\nCases on the tarmac, cable on the floor\nEm                D\nSomeone tapes an arrow pointing to the door\n@bass: Straight quarter notes\n\n[Chorus]\nC         D          G        Em\nCount me in, count me in, I can hear it now\nC         D          G\nCount me in, count me in, turn the house lights down\n@drums: Full kit, push the ands\n\n[Ending]\n| C | G |\n@all: Hold the last chord`,
    },
  ];

  for (let i = 0; i < songs.length; i++) {
    const s = songs[i];
    const existing = await db.get(`songs/${s.id}`).catch(() => null);
    if (!existing || !existing.topic) {
      await db.set(`songs/${s.id}`, {
        ...base,
        ...s,
        topic: detectTopic(s),
        updatedAt: now - i * 3600e3,
        trackId: s.trackId || null,
      }, { merge: true });
    }
  }

  // Directory members with diverse role emojis and one away date matching the upcoming setlist
  const members = [
    { uid: 'local', name: 'You', role: 'vocals', role2: 'acoustic', appRole: 'super_admin', awayDates: [] },
    { uid: 'm-hannah', name: 'Hannah Reyes', role: 'vocals', role2: '', appRole: 'leader', awayDates: [] },
    { uid: 'm-joshua', name: 'Joshua Santos', role: 'keys', role2: '', appRole: 'member', awayDates: [] },
    { uid: 'm-caleb', name: 'Caleb Mendoza', role: 'drums', role2: '', appRole: 'member', awayDates: ['2027-01-03'] },
    { uid: 'm-ruth', name: 'Ruth Villanueva', role: 'bass', role2: '', appRole: 'member', awayDates: [] },
    { uid: 'm-david', name: 'David Cruz', role: 'electric', role2: '', appRole: 'member', awayDates: [] },
    { uid: 'm-grace', name: 'Grace Bautista', role: 'sound', role2: 'lyrics', appRole: 'member', awayDates: [] },
  ];
  for (const m of members) {
    await db.set(`directory/${m.uid}`, { ...m, updatedAt: now }, { merge: true });
  }
  await db.set('users/local/profile/main', { name: 'You', role: 'vocals', role2: 'acoustic', awayDates: [] }, { merge: true });

  // Single canonical Living Bread Worship Team
  const memberIds = members.map(m => m.uid);
  const memberMap = Object.fromEntries(members.map(m => [m.uid, {
    name: m.name,
    role: m.uid === 'local' ? 'owner' : 'member',
    instrument: m.role,
  }]));
  await db.set(`teams/${TEAM_ID}`, {
    name: TEAM_NAME,
    ownerId: 'local',
    memberIds,
    members: memberMap,
    createdAt: now - 86400e3 * 60,
    updatedAt: now,
  }, { merge: true });

  // Past (2026) and Upcoming (2027) setlists so year date badges & Last in {key} hints show right away
  const pastSet = {
    title: 'Year-End Thanksgiving Service',
    date: '2026-12-27',
    notes: 'Rehearsal at 8:00 AM. Acoustic intro straight into Light of the World.',
    ownerId: 'local',
    ownerName: 'You',
    public: true,
    memberIds,
    members: memberMap,
    items: [
      { id: 'p1', songId: 'light-of-the-world', title: 'Light of the World', artist: 'Worship Fellowship', key: 'F', bpm: 118, beats: 4, duration: 225, topic: 'light', chart: songs[1].chart },
      { id: 'p2', songId: 'crown-him-king', title: 'Crown Him King Forever', artist: 'Praise Collective', key: 'A', bpm: 128, beats: 4, duration: 215, topic: 'crown', chart: songs[3].chart },
      { id: 'p3', songId: 'living-waters', title: 'Living Waters Flow', artist: 'Living Bread Collective', key: 'D', bpm: 74, beats: 4, duration: 265, topic: 'water', chart: songs[2].chart },
      { id: 'p4', songId: 'at-the-cross', title: 'At the Cross', artist: 'Isaac Watts / Traditional', key: 'E', bpm: 72, beats: 4, duration: 240, topic: 'cross', chart: songs[0].chart },
    ],
    createdAt: now - 86400e3 * 14,
    updatedAt: now - 86400e3 * 5,
  };
  await db.set('setlists/set-2026-12', pastSet, { merge: true });
  await db.set('setlists/set-2026-12/private/roster', {
    list: [
      { role: 'Vocals', name: 'Hannah Reyes' },
      { role: 'Keys', name: 'Joshua Santos' },
      { role: 'Drums', name: 'Caleb Mendoza' },
      { role: 'Bass', name: 'Ruth Villanueva' },
    ],
  }, { merge: true });

  const nextSet = {
    title: 'First Sunday Worship 2027',
    date: '2027-01-03',
    notes: 'Communion Sunday. Keep transition from Living Waters into At the Cross soft on keys + pad.',
    ownerId: 'local',
    ownerName: 'You',
    public: true,
    memberIds,
    members: memberMap,
    items: [
      { id: 'n1', songId: 'light-of-the-world', title: 'Light of the World', artist: 'Worship Fellowship', key: 'G', bpm: 118, beats: 4, duration: 225, topic: 'light', chart: songs[1].chart },
      { id: 'n2', songId: 'living-waters', title: 'Living Waters Flow', artist: 'Living Bread Collective', key: 'D', bpm: 74, beats: 4, duration: 265, topic: 'water', chart: songs[2].chart },
      { id: 'n3', songId: 'spirit-fall-down', title: 'Spirit Fall Down', artist: 'Prayer Room', key: 'C', bpm: 68, beats: 4, duration: 290, topic: 'fire', chart: songs[4].chart },
      { id: 'n4', songId: 'at-the-cross', title: 'At the Cross', artist: 'Isaac Watts / Traditional', key: 'E', bpm: 72, beats: 4, duration: 240, topic: 'cross', chart: songs[0].chart },
    ],
    createdAt: now - 86400e3 * 3,
    updatedAt: now - 3600e3 * 6,
  };
  await db.set('setlists/set-2027-01', nextSet, { merge: true });
  await db.set('setlists/set-2027-01/private/roster', {
    list: [
      { role: 'Vocals', name: 'Hannah Reyes' },
      { role: 'Acoustic', name: 'You' },
      { role: 'Keys', name: 'Joshua Santos' },
      { role: 'Drums', name: 'Caleb Mendoza' },
      { role: 'Bass', name: 'Ruth Villanueva' },
      { role: 'Sound', name: 'Grace Bautista' },
    ],
  }, { merge: true });

  // Sample Team chat showcasing pinned announcement, poll, @mention, reply, reactions, and shared song card
  const msgs = [
    {
      id: 'm1',
      uid: 'm-hannah',
      name: 'Hannah Reyes',
      text: 'Reminder @all: Saturday rehearsal starts at 4:00 PM sharp for Communion Sunday. Please review key changes before we run through!',
      pinned: true,
      reactions: { '🙏': ['local', 'm-joshua', 'm-ruth'], '👍': ['m-david'] },
      at: now - 3600e3 * 22,
    },
    {
      id: 'm2',
      uid: 'm-joshua',
      name: 'Joshua Santos',
      text: 'Here is our opener for Sunday — bumped up to G so it rings out nicely!',
      card: { cardType: 'song', id: 'light-of-the-world', title: 'Light of the World', artist: 'Worship Fellowship', key: 'G', bpm: 118, topic: 'light' },
      reactions: { '🎵': ['local', 'm-hannah'], '🙌': ['m-ruth'] },
      at: now - 3600e3 * 14,
    },
    {
      id: 'm3',
      uid: 'm-caleb',
      name: 'Caleb Mendoza',
      text: 'Heads up @Hannah — I am out of town on Jan 3 for family travel, already updated my away dates in Preferences.',
      replyTo: { id: 'm1', name: 'Hannah Reyes', text: 'Reminder @all: Saturday rehearsal starts at 4:00 PM sharp for Communion Sunday.' },
      reactions: { '❤️': ['m-hannah', 'local'] },
      at: now - 3600e3 * 10,
    },
    {
      id: 'm4',
      uid: 'm-hannah',
      name: 'Hannah Reyes',
      text: '',
      poll: {
        question: 'Sunday Service Call Time (Jan 3)',
        options: [
          { id: 'o1', text: 'In / Ready 8:00 AM', votes: ['m-hannah', 'm-joshua', 'm-ruth'] },
          { id: 'o2', text: 'Running 10 min late', votes: ['m-david'] },
          { id: 'o3', text: 'Not available', votes: ['m-caleb'] },
        ],
      },
      reactions: { '🙌': ['m-grace'] },
      at: now - 3600e3 * 3,
    },
  ];
  for (const m of msgs) {
    await db.set(`teams/${TEAM_ID}/messages/${m.id}`, m, { merge: true });
  }

  // Activity entries
  const events = [
    { id: 'e1', uid: 'local', name: 'You', text: 'made the setlist First Sunday Worship 2027', at: now - 86400e3 * 2 },
    { id: 'e2', uid: 'm-hannah', name: 'Hannah Reyes', text: 'pinned an announcement in Team chat', at: now - 3600e3 * 22 },
    { id: 'e3', uid: 'm-joshua', name: 'Joshua Santos', text: 'shared Light of the World in Team chat', at: now - 3600e3 * 14 },
  ];
  for (const e of events) {
    await db.set(`teams/${TEAM_ID}/events/${e.id}`, e, { merge: true });
  }
}
