// Zero-lag local BroadcastChannel + localStorage snapshot + optional local SSE relay (OBS/Remote)
// + optional Firestore live/{setId} sync + Chrome/Edge Window Management API second-screen detection.
import { db, isLocal } from './store.js';
import { companionApiOrigin, isCompanionRelayHealthy, setCompanionRelayHealth } from './local-server.js';

const syncErrLast = new Map();
function reportSyncError(scope, err) {
  const now = Date.now();
  const prev = syncErrLast.get(scope) || 0;
  if (now - prev < 15000) return;
  syncErrLast.set(scope, now);
  console.warn(`Booth sync failed (${scope}):`, err?.message || err);
  try {
    globalThis.dispatchEvent?.(new CustomEvent('livingbread:booth-sync-error', { detail: { scope, error: err } }));
  } catch {}
}

export function getRelayStatus() {
  if (companionApiOrigin() && isCompanionRelayHealthy()) return 'local';
  if (!isLocal && globalThis.navigator?.onLine !== false) return 'cloud';
  return 'offline';
}

export const chanName = setId => `livingbread:booth:${setId}`;
export const snapKey = setId => `livingbread:onair:${setId}`;

export function readLocalSnapshot(setId) {
  try {
    const raw = localStorage.getItem(snapKey(setId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function writeLocalSnapshot(setId, state) {
  try {
    localStorage.setItem(snapKey(setId), JSON.stringify(state));
  } catch { /* ignore quota on large image previews */ }
}

/**
 * Subscribe to instant same-browser BroadcastChannel + storage events for /show & /booth.
 */
export function subscribeBoothChannel(setId, onMsg) {
  let bc = null;
  try {
    if ('BroadcastChannel' in window) {
      bc = new BroadcastChannel(chanName(setId));
      bc.onmessage = e => { if (e?.data) onMsg(e.data); };
    }
  } catch { /* fallback to storage event */ }

  const onStorage = e => {
    if (e.key === snapKey(setId) && e.newValue) {
      try { onMsg({ type: 'state', state: JSON.parse(e.newValue) }); } catch {}
    }
  };
  addEventListener('storage', onStorage);

  return () => {
    try { bc?.close(); } catch {}
    removeEventListener('storage', onStorage);
  };
}

export function emitBoothChannel(setId, payload) {
  try {
    if ('BroadcastChannel' in window) {
      const bc = new BroadcastChannel(chanName(setId));
      bc.postMessage(payload);
      bc.close();
    }
  } catch {}
}

let relayTimer = null;
let cloudTimer = null;

/**
 * Broadcast active ON AIR slide state to:
 * 1. Same-browser Projector (/show) via BroadcastChannel + localStorage (0 ms, 100% offline)
 * 2. Local Node SSE relay (/api/booth-state/:setId) for OBS Studio CEF & LAN Phone Remotes
 * 3. Firestore live/{setId}.boothState when online (for remote/cloud OBS & mobile remotes)
 */
export function publishBoothState(setId, state, { remotePin = '', sections = [] } = {}) {
  const safeState = { ...state };
  // Never stuff giant base64 backgrounds over SSE/Firestore; keep local background id
  if (safeState.bgImage && safeState.bgImage.length > 60000) safeState.bgImage = '';
  writeLocalSnapshot(setId, safeState);
  emitBoothChannel(setId, { type: 'state', state: safeState });

  // Local SSE relay (only when a verified companion server origin is configured/active; never flood workers.dev)
  const origin = companionApiOrigin();
  if (origin && isCompanionRelayHealthy()) {
    clearTimeout(relayTimer);
    relayTimer = setTimeout(() => {
      const body = JSON.stringify({ state: safeState, remotePin, pin: remotePin, sections: sections.slice(0, 16) });
      fetch(`${origin}/api/booth-state/${encodeURIComponent(setId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      })
        .then(res => setCompanionRelayHealth(res.ok))
        .catch(() => setCompanionRelayHealth(false));
    }, 15);
  }

  // Optional Firestore cloud sync:
  // - live/{setId} (team-only: includes remotePin, sections & internal metadata)
  // - obsLive/{setId} (public get-only: slide text & layout ONLY — never whispers or PINs)
  if (!isLocal) {
    clearTimeout(cloudTimer);
    cloudTimer = setTimeout(() => {
      const { pdfDataUrl: _, bgImage: __, whisper: _w, whisperFrom: _wf, whisperStamp: _ws, memberWhisper: _mw, memberWhisperFrom: _mwf, memberWhisperStamp: _mws, ...cloudSafe } = safeState;
      const stamp = Date.now();
      db.set(`live/${setId}`, {
        boothState: cloudSafe,
        ...(remotePin ? { remotePin } : {}),
        boothSections: sections.slice(0, 16).map(s => ({ idx: s.idx, name: s.name, short: s.short, kind: s.kind })),
        boothStamp: stamp,
      }, { merge: true }).catch(err => reportSyncError(setId, err));
      db.set(`obsLive/${setId}`, {
        boothState: cloudSafe,
        boothStamp: stamp,
      }, { merge: true }).catch(err => reportSyncError(`obsLive/${setId}`, err));
    }, 90);
  }
}

/**
 * Silent two-way whisper channel between Tech Booth and worship team members' personal screens.
 * Strictly ignored by Projector (/show) and OBS (/obs) because HDMI splitters mirror projector onto the stage TV.
 */
export function sendStageWhisper(setId, text, from = 'Booth') {
  const clean = String(text || '').trim().slice(0, 140);
  const stamp = clean ? Date.now() : 0;
  emitBoothChannel(setId, { type: 'whisper', direction: 'to-stage', whisper: clean, whisperStamp: stamp, whisperFrom: from });
  if (!isLocal) {
    db.set(`live/${setId}`, { whisper: clean, whisperStamp: stamp, whisperFrom: from }, { merge: true }).catch(err => reportSyncError(setId, err));
  }
  const origin = companionApiOrigin();
  if (origin) {
    fetch(`${origin}/api/booth-cmd/${encodeURIComponent(setId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cmd: 'whisper', direction: 'to-stage', value: clean, from }),
    }).catch(() => {});
  }
}

export function sendBoothWhisper(setId, text, { from = 'Stage', instrument = '' } = {}) {
  const clean = String(text || '').trim().slice(0, 140);
  if (!clean) return;
  const sender = instrument ? `${from} (${instrument})` : from;
  const stamp = Date.now();
  emitBoothChannel(setId, { type: 'whisper', direction: 'to-booth', whisper: clean, whisperStamp: stamp, whisperFrom: sender });
  if (!isLocal) {
    db.set(`live/${setId}`, { memberWhisper: clean, memberWhisperStamp: stamp, memberWhisperFrom: sender }, { merge: true }).catch(err => reportSyncError(setId, err));
  }
  const origin = companionApiOrigin();
  if (origin) {
    fetch(`${origin}/api/booth-cmd/${encodeURIComponent(setId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cmd: 'whisper', direction: 'to-booth', value: clean, from: sender }),
    }).catch(() => {});
  }
}

/**
 * Send a remote command from /remote/:setId to /booth/:setId.
 * Never bypasses PIN checks by falling back to unchecked Firestore writes on 404.
 */
export async function sendRemoteCmd(setId, cmd, { value = null, pin = '' } = {}) {
  const cleanPin = String(pin || '').trim();
  const payload = { cmd, value, pin: cleanPin, stamp: Date.now() };
  emitBoothChannel(setId, { type: 'cmd', ...payload });
  const origin = companionApiOrigin();
  if (origin) {
    try {
      const res = await fetch(`${origin}/api/booth-cmd/${encodeURIComponent(setId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.status === 403) return { ok: false, error: 'Wrong remote PIN code.' };
      if (res.status === 404) return { ok: false, error: 'Remote relay is unavailable on this server (404). Connect the Church Companion laptop.' };
      if (!res.ok) return { ok: false, error: 'Remote relay rejected command.' };
      return { ok: true };
    } catch {
      if (isLocal) return { ok: false, error: 'Could not reach the Church Companion relay.' };
    }
  }
  if (!isLocal) {
    if (!cleanPin) return { ok: false, error: 'Enter the Booth PIN code first.' };
    try {
      await db.set(`live/${setId}`, { remoteCmd: payload }, { merge: true });
      return { ok: true };
    } catch (err) {
      reportSyncError(setId, err);
      return { ok: false, error: err?.message || 'Could not send remote command.' };
    }
  }
  return { ok: false, error: 'No Church Companion relay configured.' };
}

/**
 * Connect to local Node SSE relay (/api/booth-stream/:setId) for OBS CEF & Phone Remotes.
 */
export function subscribeLocalRelay(setId, onEvent) {
  if (typeof EventSource === 'undefined') return () => {};
  const origin = companionApiOrigin();
  if (!origin) return () => {};
  let es = null;
  try {
    es = new EventSource(`${origin}/api/booth-stream/${encodeURIComponent(setId)}`);
    es.onmessage = e => {
      try {
        const data = JSON.parse(e.data);
        if (data) onEvent(data);
      } catch {}
    };
  } catch {
    return () => {};
  }
  return () => { try { es?.close(); } catch {} };
}

/* ---------- Second-Screen Detection & Auto-Fullscreen Projector Launch ---------- */
let projectorRef = null;

export function hasWindowManagement() {
  return typeof window !== 'undefined' && typeof window.getScreenDetails === 'function';
}

export async function getScreenInfo() {
  const basic = {
    supported: hasWindowManagement(),
    isExtended: Boolean(window.screen?.isExtended),
    permission: 'prompt',
    screens: [],
    external: null,
    details: null,
  };
  if (!hasWindowManagement()) return basic;
  try {
    const perm = await navigator.permissions?.query?.({ name: 'window-management' }).catch(() => null);
    basic.permission = perm?.state || 'prompt';
    if (perm?.state === 'granted') {
      const details = await window.getScreenDetails();
      const screens = [...(details.screens || [])];
      const external = screens.find(s => s !== details.currentScreen) || null;
      return { supported: true, isExtended: screens.length > 1, permission: 'granted', screens, external, details };
    }
  } catch {}
  return basic;
}

export async function requestDisplayDetails() {
  if (!hasWindowManagement()) return getScreenInfo();
  const details = await window.getScreenDetails();
  const screens = [...(details.screens || [])];
  const external = screens.find(s => s !== details.currentScreen) || null;
  return { supported: true, isExtended: screens.length > 1, permission: 'granted', screens, external, details };
}

/**
 * Opens or focuses /show/:setlistId positioned on Display 2 when an extended screen is detected.
 * Uses Popup window bounds + auto-fullscreen query flag (`?fs=1`).
 */
export function launchProjectorWindow(setId, screenInfo = null) {
  const ext = screenInfo?.external || null;
  const url = `/show/${encodeURIComponent(setId)}${ext ? '?fs=1' : ''}`;
  const left = ext ? (ext.left ?? ext.availLeft ?? 0) : 0;
  const top = ext ? (ext.top ?? ext.availTop ?? 0) : 0;
  const width = ext ? (ext.width ?? ext.availWidth ?? 1920) : 1280;
  const height = ext ? (ext.height ?? ext.availHeight ?? 1080) : 720;
  const features = ext
    ? `popup=yes,left=${left},top=${top},width=${width},height=${height}`
    : `popup=yes,width=${width},height=${height}`;

  try {
    if (projectorRef && !projectorRef.closed) {
      projectorRef.focus();
      try { projectorRef.postMessage({ type: 'enter-fullscreen', targetScreen: !!ext }, location.origin); } catch {}
      return { ok: true, reused: true, placedOnExternal: !!ext };
    }
    const win = window.open(url, `lbw-projector-${setId}`, features);
    if (!win) return { ok: false, blocked: true, url };
    projectorRef = win;
    // Place cleanly across the full extended screen
    if (ext) {
      try { win.moveTo(left, top); } catch {}
      try { win.resizeTo(width, height); } catch {}
    }
    return { ok: true, reused: false, placedOnExternal: !!ext, win };
  } catch {
    return { ok: false, blocked: true, url };
  }
}

export function isProjectorOpen() {
  return Boolean(projectorRef && !projectorRef.closed);
}

/* ---------- PWA Desktop Install Prompt Capture ---------- */
let deferredInstall = null;
const installListeners = new Set();

if (typeof window !== 'undefined') {
  addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredInstall = e;
    installListeners.forEach(fn => fn(true));
  });
  addEventListener('appinstalled', () => {
    deferredInstall = null;
    installListeners.forEach(fn => fn(false));
  });
}

export function subscribeInstallReady(fn) {
  fn(Boolean(deferredInstall));
  installListeners.add(fn);
  return () => installListeners.delete(fn);
}

export async function promptDesktopInstall() {
  if (!deferredInstall) return false;
  try {
    deferredInstall.prompt();
    const res = await deferredInstall.userChoice;
    if (res?.outcome === 'accepted') {
      deferredInstall = null;
      installListeners.forEach(fn => fn(false));
      return true;
    }
  } catch {}
  return false;
}
