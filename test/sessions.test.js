import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  deviceLabel,
  activeOtherSessions,
  shouldSignOutFromRevoke,
  agoLabel,
} from '../src/app/sessions-utils.js';

test('deviceLabel detects common mobile and desktop browsers', () => {
  assert.equal(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1'), 'iPhone · Safari');
  assert.equal(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0 Edg/124.0'), 'Windows · Edge');
  assert.equal(deviceLabel('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Firefox/125.0'), 'Mac · Firefox');
  assert.equal(deviceLabel('Mozilla/5.0 (Linux; Android 14) Chrome/124.0'), 'Android · Chrome');
});

test('activeOtherSessions filters out self and stale sessions and sorts newest first', () => {
  const now = 1_000_000;
  const list = [
    { deviceId: 'me', lastSeen: now },
    { deviceId: 'old', lastSeen: now - 11 * 60 * 1000 },
    { deviceId: 'b', lastSeen: now - 4 * 60 * 1000 },
    { deviceId: 'a', lastSeen: now - 1 * 60 * 1000 },
  ];
  assert.deepEqual(activeOtherSessions(list, 'me', now).map(s => s.deviceId), ['a', 'b']);
});

test('shouldSignOutFromRevoke compares revokeBefore timestamp to session start', () => {
  assert.equal(shouldSignOutFromRevoke(100, 200), true);
  assert.equal(shouldSignOutFromRevoke(200, 200), false);
  assert.equal(shouldSignOutFromRevoke(200, 0), false);
});

test('agoLabel formats relative active times cleanly', () => {
  const now = 10 * 3600 * 1000;
  assert.equal(agoLabel(now - 10_000, now), 'active now');
  assert.equal(agoLabel(now - 60_000, now), '1 min ago');
  assert.equal(agoLabel(now - 12 * 60_000, now), '12 mins ago');
  assert.equal(agoLabel(now - 60 * 60_000, now), '1 hr ago');
  assert.equal(agoLabel(now - 3 * 3600_000, now), '3 hrs ago');
});
