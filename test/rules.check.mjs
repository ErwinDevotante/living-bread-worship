// Checks the security rules against the Firestore emulator (needs Java). Run: npm run test:rules
import { initializeApp } from 'firebase/app';
import * as F from 'firebase/firestore';
let bad = 0;
const as = uid => { const f = F.getFirestore(initializeApp({ projectId: 'demo-livingbread' }, uid || 'guest')); F.connectFirestoreEmulator(f, '127.0.0.1', 8080, uid ? { mockUserToken: { sub: uid } } : {}); return f; };
const ann = as('ann'), bob = as('bob'), guest = as(null);
const d = (f, p) => F.doc(f, p);
const allow = async (n, p) => { try { await p(); console.log('ok   ', n); } catch (e) { bad++; console.log('FAIL ', n, e.code); } };
const deny = async (n, p) => { try { await p(); bad++; console.log('FAIL ', n, '(was allowed)'); } catch (e) { e.code === 'permission-denied' ? console.log('ok   ', n) : (bad++, console.log('FAIL ', n, e.code)); } };

// Bootstrap Ann as Super Admin, Bob remains ordinary member
await allow('bootstrap super admin doc', () => F.setDoc(d(ann, 'app/admin'), { superAdminUid: 'ann' }));
await allow('super admin assigns own role', () => F.setDoc(d(ann, 'roles/ann'), { role: 'super_admin' }));
await deny('member cannot self-assign leader role', () => F.setDoc(d(bob, 'roles/bob'), { role: 'leader' }));
await deny('member cannot spoof elevated directory appRole', () => F.setDoc(d(bob, 'directory/bob'), { uid: 'bob', name: 'Bob', appRole: 'super_admin' }));
await allow('member updates own directory profile', () => F.setDoc(d(bob, 'directory/bob'), { uid: 'bob', name: 'Bob', appRole: 'member' }));

const song = { ownerId: 'ann', title: 'x', public: false, ratings: {} };
await deny('member cannot create a song', () => F.setDoc(d(bob, 'songs/bs'), { ...song, ownerId: 'bob' }));
await allow('super admin creates a song', () => F.setDoc(d(ann, 'songs/s'), song));
await deny('guest cannot read a private song', () => F.getDoc(d(guest, 'songs/s')));
await allow('leader publishes it', () => F.updateDoc(d(ann, 'songs/s'), { public: true }));
await allow('guests read a public song', () => F.getDoc(d(guest, 'songs/s')));
await allow('members can rate it', () => F.updateDoc(d(bob, 'songs/s'), { 'ratings.bob': 5 }));
await deny('nobody rates as someone else', () => F.updateDoc(d(bob, 'songs/s'), { 'ratings.cat': 1 }));
await deny('members cannot edit song content', () => F.updateDoc(d(bob, 'songs/s'), { title: 'y' }));
await deny('members cannot delete songs', () => F.deleteDoc(d(bob, 'songs/s')));
await deny('leaders cannot change ratings directly', () => F.updateDoc(d(ann, 'songs/s'), { 'ratings.ann': 5 }));
await deny('member cannot save a track', () => F.setDoc(d(bob, 'tracks/bt'), { ownerId: 'bob' }));
await allow('leader saves a track', () => F.setDoc(d(ann, 'tracks/t'), { ownerId: 'ann' }));
await deny('member cannot read a track doc directly', () => F.getDoc(d(bob, 'tracks/t')));

await deny('member cannot create a setlist', () => F.setDoc(d(bob, 'setlists/bs'), { ownerId: 'bob', public: false, memberIds: ['bob'], members: { bob: { name: 'Bob', role: 'owner' } }, items: [] }));
for (const k of ['setlists', 'teams']) {
  const me = { name: 'Bob', role: 'member' }, join = () => F.updateDoc(d(bob, `${k}/a`), { memberIds: F.arrayUnion('bob'), 'members.bob': me });
  await allow(`${k}: create`, () => F.setDoc(d(ann, `${k}/a`), { ownerId: 'ann', public: false, memberIds: ['ann'], members: { ann: { name: 'Ann', role: 'owner' } }, items: [] }));
  await allow(`${k}: owner sets the invite code`, () => F.setDoc(d(ann, `${k}/a/private/invite`), { code: 'right' }));
  await deny(`${k}: outsiders can't add themselves`, join);
  await deny(`${k}: wrong code`, () => F.setDoc(d(bob, `${k}/a/joins/bob`), { code: 'wrong' }));
  await allow(`${k}: right code`, () => F.setDoc(d(bob, `${k}/a/joins/bob`), { code: 'right' }));
  await deny(`${k}: can't join as editor`, () => F.updateDoc(d(bob, `${k}/a`), { memberIds: F.arrayUnion('bob'), 'members.bob': { ...me, role: 'editor' } }));
  await allow(`${k}: joins`, join);
  await allow(`${k}: member reads`, () => F.getDoc(d(bob, `${k}/a`)));
}
await deny('members cannot modify setlists', () => F.updateDoc(d(bob, 'setlists/a'), { items: [1] }));
await deny('members cannot write setlist logs', () => F.setDoc(d(bob, 'setlists/a/logs/l1'), { uid: 'bob', what: 'edit' }));
await deny('members cannot lead setlist live', () => F.setDoc(d(bob, 'live/a'), { active: true }));
await allow('leader can lead setlist live', () => F.setDoc(d(ann, 'live/a'), { active: true }));
await deny('guest cannot read private live doc', () => F.getDoc(d(guest, 'live/a')));
await allow('leader publishes OBS projection', () => F.setDoc(d(ann, 'obsLive/a'), { boothState: { mode: 'normal', lines: ['Hallelujah'] }, boothStamp: 1 }));
await deny('guest cannot write OBS projection', () => F.setDoc(d(guest, 'obsLive/a'), { boothState: { mode: 'black' } }));
await deny('member cannot write setlist OBS projection', () => F.setDoc(d(bob, 'obsLive/a'), { boothState: { mode: 'black' } }));
await allow('guest can read OBS projection by id', () => F.getDoc(d(guest, 'obsLive/a')));
await deny('guest cannot list OBS projections', () => F.getDocs(F.collection(guest, 'obsLive')));
await allow('super admin promotes Bob to leader', () => F.setDoc(d(ann, 'roles/bob'), { role: 'leader' }));
await allow('leader modifies setlist items', () => F.updateDoc(d(bob, 'setlists/a'), { items: [1] }));
await allow('members send messages', () => F.setDoc(d(bob, 'teams/a/messages/m'), { uid: 'bob', text: 'hi' }));
await deny('messages cannot be forged', () => F.setDoc(d(bob, 'teams/a/messages/n'), { uid: 'ann', text: 'hi' }));
console.log(bad ? `${bad} failed` : 'All rules behave as expected'); process.exit(bad ? 1 : 0);
