// Multi-device session watcher, prompt modal, and active devices list.
import { useEffect } from 'preact/hooks';
import { auth, db, isLocal } from './store.js';
import { Modal, attempt, store, toast, useDoc, useList, usePath, user } from './ui.jsx';
import { HEARTBEAT_MS, SESSION_WINDOW_MS, activeOtherSessions, agoLabel, deviceLabel, shouldSignOutFromRevoke } from './sessions-utils.js';

export const sessionPrompt = store(null);

const keepKey = uid => `livingbread:keepDevices:${uid}`;
function loadKept(uid) {
  if (!uid) return {};
  try { return JSON.parse(localStorage.getItem(keepKey(uid)) || '{}') || {}; } catch { return {}; }
}
function saveKept(uid, others) {
  if (!uid) return;
  try {
    const map = loadKept(uid);
    for (const s of others || []) {
      if (s?.deviceId) map[s.deviceId] = s.startedAt || 1;
    }
    localStorage.setItem(keepKey(uid), JSON.stringify(map));
  } catch {}
}
function clearKept(uid) {
  if (!uid) return;
  try { localStorage.removeItem(keepKey(uid)); } catch {}
}
function isKept(uid, others) {
  const map = loadKept(uid);
  return (others || []).every(s => s?.deviceId && map[s.deviceId] && map[s.deviceId] === (s.startedAt || 1));
}

export function getDeviceId() {
  try {
    let id = localStorage.getItem('livingbread:deviceId');
    if (!id) {
      id = (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
      localStorage.setItem('livingbread:deviceId', id);
    }
    return id;
  } catch {
    return 'ephemeral-' + Math.random().toString(36).slice(2, 10);
  }
}

export function getSessionStart() {
  try {
    let v = Number(sessionStorage.getItem('livingbread:sessionStart') || 0);
    if (!v) {
      v = Date.now();
      sessionStorage.setItem('livingbread:sessionStart', String(v));
    }
    return v;
  } catch {
    return Date.now();
  }
}

export async function touchSession(u, startedAt) {
  if (!u?.uid) return;
  const deviceId = getDeviceId();
  const now = Date.now();
  await db.set(`users/${u.uid}/sessions/${deviceId}`, {
    deviceId,
    label: deviceLabel(),
    startedAt: startedAt || now,
    lastSeen: now,
  }, { merge: true }).catch(() => {});
}

export async function removeSession(u, deviceId = getDeviceId()) {
  if (!u?.uid || !deviceId) return;
  await db.del(`users/${u.uid}/sessions/${deviceId}`).catch(() => {});
}

export async function signOutOtherDevices(u, others = []) {
  if (!u?.uid) return 0;
  const myId = getDeviceId();
  const targets = (others || []).filter(s => s?.deviceId && s.deviceId !== myId);
  await Promise.all(targets.map(s => removeSession(u, s.deviceId)));
  const now = Date.now();
  await db.set(`users/${u.uid}/profile/main`, { revokeBefore: now, updatedAt: now }, { merge: true }).catch(() => {});
  clearKept(u.uid);
  try { sessionStorage.setItem('livingbread:sessionStart', String(now + 1)); } catch {}
  await touchSession(u, now + 1);
  return targets.length;
}

export function SessionWatcher() {
  const u = user.use();
  const myId = getDeviceId();
  const sessions = useList(u ? `users/${u.uid}/sessions` : null, { limit: 50 });
  const profile = useDoc(u ? `users/${u.uid}/profile/main` : null);

  useEffect(() => {
    if (!u?.uid) { sessionPrompt.set(null); return; }
    let leaving = false;
    touchSession(u, getSessionStart());
    const beat = () => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        leaving = false;
        touchSession(u, getSessionStart());
      }
    };
    const show = () => {
      leaving = false;
      if (navigator.onLine !== false) touchSession(u, getSessionStart());
    };
    const leave = e => {
      if (leaving || (e?.type === 'pagehide' && e.persisted)) return;
      leaving = true;
      removeSession(u);
    };
    const timer = setInterval(beat, HEARTBEAT_MS);
    document.addEventListener('visibilitychange', beat);
    addEventListener('pageshow', show);
    addEventListener('pagehide', leave);
    addEventListener('beforeunload', leave);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', beat);
      removeEventListener('pageshow', show);
      removeEventListener('pagehide', leave);
      removeEventListener('beforeunload', leave);
    };
  }, [u?.uid]);

  useEffect(() => {
    if (!u?.uid || isLocal || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
    if (shouldSignOutFromRevoke(getSessionStart(), profile?.revokeBefore)) {
      try { sessionStorage.removeItem('livingbread:sessionStart'); } catch {}
      toast('You were signed out from another device.', true);
      auth.signOut().catch(() => {});
    }
  }, [u?.uid, profile?.revokeBefore]);

  useEffect(() => {
    if (!u?.uid || !sessions) return;
    const others = activeOtherSessions(sessions, myId);
    if (!others.length || isKept(u.uid, others)) { sessionPrompt.set(null); return; }
    const key = others.map(s => `${s.deviceId}:${s.startedAt || 1}`).sort().join(',');
    sessionPrompt.set({ others, key });
  }, [u?.uid, sessions, myId]);

  return null;
}

export function OtherDevicesPrompt() {
  const u = user.use();
  const data = sessionPrompt.use();
  const path = usePath();
  if (!u || !data?.others?.length || /^\/(perform|show)(\/|$)/.test(path)) return null;

  const keepBoth = () => {
    saveKept(u.uid, data.others);
    sessionPrompt.set(null);
  };
  const signOutOthers = attempt(async () => {
    await signOutOtherDevices(u, data.others);
    sessionPrompt.set(null);
    toast('Signed out other devices.');
  });

  return (
    <Modal title="Signed in on another device" onClose={keepBoth}>
      <p class="quiet">Your account is also active on:</p>
      <ul class="list" style="margin:8px 0">
        {data.others.map(s => (
          <li key={s.deviceId} class="item">
            <span class="names"><b>{s.label || 'Another device'}</b><small>{agoLabel(s.lastSeen)}</small></span>
          </li>
        ))}
      </ul>
      <p class="quiet">Want to sign out those other browsers/devices and keep only this one?</p>
      <footer>
        <button type="button" onClick={keepBoth}>Keep both signed in</button>
        <button class="main" onClick={signOutOthers}>Sign out other devices</button>
      </footer>
    </Modal>
  );
}

export function ActiveDevicesSection() {
  const u = user.use();
  const myId = getDeviceId();
  const sessions = useList(u ? `users/${u.uid}/sessions` : null, { limit: 50 });
  if (!u) return null;
  const active = (sessions || [])
    .filter(s => s?.deviceId && (s.deviceId === myId || (Date.now() - (s.lastSeen || 0)) <= SESSION_WINDOW_MS))
    .sort((a, b) => (a.deviceId === myId ? -1 : b.deviceId === myId ? 1 : (b.lastSeen || 0) - (a.lastSeen || 0)));
  const others = active.filter(s => s.deviceId !== myId);

  return (
    <div class="field">
      <span>Active devices ({active.length || 1})</span>
      <ul class="list">
        {active.map(s => (
          <li key={s.deviceId} class="item admin-row">
            <span class="names">
              <b>{s.label || 'Browser'}{s.deviceId === myId ? ' (this device)' : ''}</b>
              <small>{s.deviceId === myId ? 'active now' : agoLabel(s.lastSeen)}</small>
            </span>
            {s.deviceId !== myId && (
              <button class="plain" onClick={attempt(async () => { await removeSession(u, s.deviceId); toast('Device removed.'); })}>Remove</button>
            )}
          </li>
        ))}
      </ul>
      {others.length > 0 && (
        <button class="self" onClick={attempt(async () => { await signOutOtherDevices(u, others); toast('Signed out other devices.'); })}>Sign out other devices</button>
      )}
    </div>
  );
}
