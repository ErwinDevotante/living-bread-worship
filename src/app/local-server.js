// Local church companion server discovery & downloadable Mac/Windows launcher scripts.

const KEY_COMPANION = 'livingbread:companionUrl';
const KEY_GPU = 'livingbread:cloudGpuUrl';

export function getCompanionUrl() {
  try {
    return localStorage.getItem(KEY_COMPANION) || '';
  } catch {
    return '';
  }
}

export function setCompanionUrl(url) {
  try {
    localStorage.setItem(KEY_COMPANION, String(url || '').trim());
  } catch {}
}

export function getCloudGpuUrl() {
  try {
    return localStorage.getItem(KEY_GPU) || '';
  } catch {
    return '';
  }
}

export function setCloudGpuUrl(url) {
  try {
    localStorage.setItem(KEY_GPU, String(url || '').trim());
  } catch {}
}

export async function probeCompanion() {
  const saved = getCompanionUrl();
  const candidates = [...new Set([saved, 'http://localhost:3000', 'http://127.0.0.1:3000', 'http://localhost:3845', 'http://127.0.0.1:3845', globalThis.location?.origin]).filter(Boolean)];
  for (const origin of candidates) {
    try {
      const clean = origin.replace(/\/+$/, '');
      const r = await fetch(`${clean}/api/yt-status`, { signal: AbortSignal.timeout(2000) });
      if (r.ok) {
        const d = await r.json();
        if (d && d.search) {
          if (clean !== saved) setCompanionUrl(clean);
          return { url: clean, status: d };
        }
      }
    } catch {}
  }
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
if ! command -v ffmpeg &> /dev/null; then
    echo "Installing ffmpeg via Homebrew..."
    brew install ffmpeg yt-dlp || echo "Please install ffmpeg & yt-dlp manually."
fi
npx living-bread-worship-server || node server.mjs || npm run dev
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
npx living-bread-worship-server || node server.mjs || npm run dev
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
