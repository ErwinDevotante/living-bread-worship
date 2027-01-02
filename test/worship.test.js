import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TOPICS,
  smartTitleCase,
  isAllCapsTitle,
  detectTopic,
  topicDataUrl,
  roleEmoji,
  normalizeRoleId,
  parseDateParts,
  canManageRecord,
  extractMentions,
  shouldRenameSundaySetlist,
} from '../src/app/worship-utils.js';

test('smartTitleCase formats ALL CAPS while keeping sacred words, contractions, and acronyms', () => {
  assert.equal(smartTitleCase('HOW GREAT IS OUR GOD'), 'How Great Is Our God');
  assert.equal(smartTitleCase('WHO I AM IN CHRIST'), 'Who I Am in Christ');
  assert.equal(smartTitleCase("I'M NO LONGER A SLAVE TO FEAR"), "I'm No Longer a Slave to Fear");
  assert.equal(smartTitleCase('WAY MAKER (LIVE) - CCLI BPM'), 'Way Maker (Live) - CCLI BPM');
  assert.equal(smartTitleCase('AT THE CROSS'), 'At the Cross');
  assert.equal(smartTitleCase('AWIT NG PURI SA PANGINOON'), 'Awit ng Puri sa Panginoon');
});

test('isAllCapsTitle flags mostly uppercase titles and ignores normal ones', () => {
  assert.equal(isAllCapsTitle('HOW GREAT THOU ART'), true);
  assert.equal(isAllCapsTitle('How Great Thou Art'), false);
  assert.equal(isAllCapsTitle('BPM'), false); // < 4 letters
});

test('detectTopic matches worship themes accurately across all 20 topics', () => {
  const cases = [
    ['cross', { title: 'At the Cross' }],
    ['light', { title: 'Light of the World' }],
    ['water', { title: 'Living Waters Flow' }],
    ['crown', { title: 'Crown Him King Forever' }],
    ['fire', { title: 'Spirit Fall Down', tags: ['fire'] }],
    ['dove', { title: 'Prince of Peace' }],
    ['heart', { title: 'Amazing Grace' }],
    ['bread', { title: 'Broken Bread at the Table' }],
    ['mountain', { title: 'Solid Rock Refuge' }],
    ['shield', { title: 'Battle Belongs to Victory' }],
    ['star', { title: 'Star of Emmanuel Night' }],
    ['path', { title: 'Follow the Way of Faith' }],
    ['anchor', { title: 'My Anchor and Hope' }],
    ['olive', { title: 'Garden of Healing' }],
    ['word', { title: 'Your Word Is Truth' }],
    ['song', { title: 'Sing a New Song of Praise' }],
    ['christmas', { title: 'Joy to the World' }],
    ['gratitude', { title: 'Bless the Lord' }],
    ['altar', { title: 'Heart of Worship' }],
    ['proclaim', { title: 'Build My Life' }],
  ];
  assert.equal(TOPICS.length, 20);
  for (const [expected, song] of cases) {
    assert.equal(detectTopic(song), expected, `Expected ${song.title} -> ${expected}`);
  }
});

test('topicDataUrl produces valid SVG data URI for every topic', () => {
  for (const t of TOPICS) {
    const uri = topicDataUrl({ title: t.label, tags: [t.id] });
    assert.match(uri, /^data:image\/svg\+xml;utf8,/);
    assert.match(decodeURIComponent(uri), /^data:image\/svg\+xml;utf8,<svg /);
  }
});

test('roleEmoji and normalizeRoleId map freeform and canonical roles', () => {
  assert.equal(normalizeRoleId('Worship Leader'), 'vocals');
  assert.equal(normalizeRoleId('FOH Audio'), 'sound');
  assert.equal(normalizeRoleId('Cajon'), 'drums');
  assert.equal(roleEmoji('vocals'), '🎤');
  assert.equal(roleEmoji('sound', 'lyrics'), '🎚️📺');
  assert.equal(roleEmoji('keys', 'keys'), '🎹');
});

test('parseDateParts extracts timezone-safe month, day, and year', () => {
  assert.deepEqual(parseDateParts('2027-01-03'), { year: '2027', month: 'JAN', day: '03', iso: '2027-01-03' });
  assert.deepEqual(parseDateParts('2026-12-27'), { year: '2026', month: 'DEC', day: '27', iso: '2026-12-27' });
  assert.equal(parseDateParts('invalid'), null);
});

test('canManageRecord allows leader and super_admin only (members are read-only)', () => {
  const rec = { ownerId: 'alice' };
  assert.equal(canManageRecord(rec, { uid: 'alice' }, 'member'), false);
  assert.equal(canManageRecord(rec, { uid: 'bob' }, 'member'), false);
  assert.equal(canManageRecord(rec, { uid: 'bob' }, 'leader'), true);
  assert.equal(canManageRecord(rec, { uid: 'bob' }, 'super_admin'), true);
  assert.equal(canManageRecord(rec, null, 'super_admin'), false);
});

test('extractMentions detects full and first-name mentions', () => {
  const dir = [
    { uid: 'u1', name: 'Hannah Reyes' },
    { uid: 'u2', name: 'Joshua Santos' },
  ];
  assert.deepEqual(extractMentions('Hey @Hannah and @Joshua Santos, ready?', dir), ['u1', 'u2']);
  assert.deepEqual(extractMentions('No mentions here', dir), []);
});

test('shouldRenameSundaySetlist handles non-Sunday creation dates, typos, special events, and customTitle', () => {
  assert.equal(shouldRenameSundaySetlist({ date: '2026-11-23', title: 'November 29 - Line up' }), true);
  assert.equal(shouldRenameSundaySetlist({ date: '2026-11-21', title: 'Nov 22 - Line up' }), true);
  assert.equal(shouldRenameSundaySetlist({ date: '2026-10-31', title: 'Novembe 1 - Line up' }), true);
  assert.equal(shouldRenameSundaySetlist({ date: '2026-07-04', title: 'July 5 - Line' }), true);
  assert.equal(shouldRenameSundaySetlist({ date: '2025-12-26', title: 'December 28 - Lineup' }), true);
  assert.equal(shouldRenameSundaySetlist({ date: '2026-11-29', title: 'Sunday Worship Service' }), true);
  assert.equal(shouldRenameSundaySetlist({ date: '2026-11-29', title: 'Worship Service Lineup' }), false);
  // Preserve manually renamed titles and special events
  assert.equal(shouldRenameSundaySetlist({ date: '2026-11-23', title: 'November 29 - Line up', customTitle: true }), false);
  assert.equal(shouldRenameSundaySetlist({ date: '2026-11-29', title: 'Youth Camp Day 2' }), false);
  assert.equal(shouldRenameSundaySetlist({ date: '2026-11-29', title: 'Church Anniversary Astound' }), false);
});
