// Pure helpers for multi-device session detection (unit-testable in Node).
export const SESSION_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
export const HEARTBEAT_MS = 5 * 60 * 1000;       // 5 minutes

export function deviceLabel(ua = (typeof navigator !== 'undefined' ? navigator.userAgent : '')) {
  const s = String(ua || '');
  let os = 'Device';
  if (/iPhone/i.test(s)) os = 'iPhone';
  else if (/iPad/i.test(s)) os = 'iPad';
  else if (/Android/i.test(s)) os = 'Android';
  else if (/Macintosh|Mac OS X/i.test(s)) os = 'Mac';
  else if (/Windows/i.test(s)) os = 'Windows';
  else if (/CrOS/i.test(s)) os = 'Chromebook';
  else if (/Linux/i.test(s)) os = 'Linux';

  let br = 'Browser';
  if (/Edg\//i.test(s)) br = 'Edge';
  else if (/OPR\/|Opera/i.test(s)) br = 'Opera';
  else if (/CriOS|Chrome\//i.test(s)) br = 'Chrome';
  else if (/FxiOS|Firefox\//i.test(s)) br = 'Firefox';
  else if (/Safari\//i.test(s)) br = 'Safari';
  return `${os} · ${br}`;
}

export function activeOtherSessions(list, myDeviceId, now = Date.now(), maxAgeMs = SESSION_WINDOW_MS) {
  return (list || [])
    .filter(s => s && s.deviceId && s.deviceId !== myDeviceId && (now - (s.lastSeen || 0)) <= maxAgeMs)
    .sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
}

export function shouldSignOutFromRevoke(startedAt, revokeBefore) {
  return Number(revokeBefore || 0) > Number(startedAt || 0);
}

export function agoLabel(ts, now = Date.now()) {
  const mins = Math.max(0, Math.round((now - (ts || 0)) / 60000));
  if (mins < 1) return 'active now';
  if (mins === 1) return '1 min ago';
  if (mins < 60) return `${mins} mins ago`;
  const hrs = Math.round(mins / 60);
  return hrs === 1 ? '1 hr ago' : `${hrs} hrs ago`;
}
