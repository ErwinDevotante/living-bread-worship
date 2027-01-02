// Local church companion server discovery & downloadable Mac/Windows launcher scripts.

const KEY_COMPANION = 'livingbread:companionUrl';
const KEY_GPU = 'livingbread:cloudGpuUrl';

export const DEFAULT_COMPANION_URL = 'http://localhost:3000';

let companionActive = false;
let relayHealthy = false;
const healthListeners = new Set();

function notifyHealth() {
  healthListeners.forEach(fn => {
    try { fn({ active: companionActive, healthy: relayHealthy }); } catch {}
  });
}

export function normalizeServerUrl(raw = '') {
  let s = String(raw || '').trim().replace(/\/+$/, '');
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = `http://${s}`;
  // Clients on Windows/macOS cannot connect to bind address 0.0.0.0 — always normalize to localhost.
  try {
    const u = new URL(s);
    if (u.hostname === '0.0.0.0' || u.hostname === '[::]') u.hostname = 'localhost';
    return u.origin + (u.pathname === '/' ? '' : u.pathname.replace(/\/+$/, ''));
  } catch {
    return s.replace(/(^https?:\/\/)0\.0\.0\.0(?=$|[:/])/i, '$1localhost');
  }
}

export function getCompanionUrl() {
  try {
    return normalizeServerUrl(localStorage.getItem(KEY_COMPANION) || '');
  } catch {
    return '';
  }
}

export function setCompanionUrl(url) {
  try {
    const clean = normalizeServerUrl(url);
    if (clean) localStorage.setItem(KEY_COMPANION, clean);
    else localStorage.removeItem(KEY_COMPANION);
    companionActive = false;
    relayHealthy = false;
    notifyHealth();
  } catch {}
}

export function getCloudGpuUrl() {
  try {
    return normalizeServerUrl(localStorage.getItem(KEY_GPU) || '');
  } catch {
    return '';
  }
}

export function setCloudGpuUrl(url) {
  try {
    localStorage.setItem(KEY_GPU, normalizeServerUrl(url));
  } catch {}
}

export function isCompanionActive() {
  return companionActive;
}

export function isCompanionRelayHealthy() {
  return companionActive && relayHealthy;
}

export function setCompanionRelayHealth(ok) {
  const next = Boolean(ok);
  if (relayHealthy === next && (!next || companionActive)) return;
  relayHealthy = next;
  if (next) companionActive = true;
  notifyHealth();
}

export function subscribeCompanionHealth(fn) {
  healthListeners.add(fn);
  return () => healthListeners.delete(fn);
}

export function isLocalHostOrigin() {
  const h = globalThis.location?.hostname || '';
  return h === 'localhost' || h === '127.0.0.1' || /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[0-1])\./.test(h);
}

export function companionApiOrigin() {
  const saved = getCompanionUrl();
  if (saved) return saved;
  if (isLocalHostOrigin()) return normalizeServerUrl(globalThis.location?.origin || '');
  return '';
}

export async function probeCompanion(overrideUrl = '') {
  const saved = getCompanionUrl();
  const custom = normalizeServerUrl(overrideUrl);
  const candidates = [...new Set([
    custom,
    saved,
    DEFAULT_COMPANION_URL,
    'http://127.0.0.1:3000',
    'http://localhost:3845',
    'http://127.0.0.1:3845',
    isLocalHostOrigin() ? globalThis.location?.origin : '',
  ]).filter(Boolean)];
  for (const origin of candidates) {
    try {
      const clean = normalizeServerUrl(origin);
      const r = await fetch(`${clean}/api/yt-status`, { signal: AbortSignal.timeout(2500) });
      if (r.ok) {
        const d = await r.json();
        if (d && d.search) {
          companionActive = true;
          relayHealthy = true;
          if (clean !== saved) {
            try { localStorage.setItem(KEY_COMPANION, clean); } catch {}
          }
          notifyHealth();
          return { url: clean, status: d };
        }
      }
    } catch {}
  }
  companionActive = false;
  relayHealthy = false;
  notifyHealth();
  return null;
}

export function downloadCompanionLauncher(os = 'mac') {
  const isMac = os === 'mac';
  const scriptContent = isMac
    ? `#!/usr/bin/env bash
# Living Bread Worship — Church Laptop Companion Launcher (macOS)
echo "Starting Living Bread Worship Church Companion..."
cd "$(dirname "$0")"
if ! command -v node &> /dev/null; then
    echo "Node.js is required. Install from https://nodejs.org/"
    exit 1
fi
if [ -f "server.mjs" ]; then
    echo "Open http://localhost:3000 (use http://, not https://, for OBS local relay)."
    node server.mjs
else
    echo "server.mjs not found in this folder."
    echo "Place this launcher inside your Living Bread Worship project folder and run again."
    echo "Note: For live worship & OBS overlays with no server needed, open https://lbw.tulpho.workers.dev/obs/<setlist-id>"
fi
read -p "Press Enter to close..."
`
    : `@echo off
TITLE Living Bread Worship — Church Laptop Companion (Windows)
echo Starting Living Bread Worship Church Companion...
cd /d "%~dp0"
where node >nul 2>&1
if %errorlevel% neq 0 (
    echo Node.js is required. Please install from https://nodejs.org/
    pause
    exit /b
)
if exist "server.mjs" (
    echo Local OBS relay will listen on http://localhost:3000 (use http://, not https://, in OBS^).
    node server.mjs
) else (
    echo server.mjs not found in this folder.
    echo Place this launcher inside your Living Bread Worship project folder and run again.
    echo Note: For live OBS overlays with no local server needed, use https://lbw.tulpho.workers.dev/obs/^<setlist-id^>
)
pause
`;
  const filename = isMac ? 'start-church-companion.command' : 'start-church-companion.bat';
  const mime = isMac ? 'application/x-sh' : 'application/x-msdos-batch';
  const blob = new Blob([scriptContent], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
