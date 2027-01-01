// Pure quality-of-life helpers (no DOM/Preact deps so they can be unit-tested cleanly).

export const MOOD_TAGS = ['Fast Praise', 'Slow Worship', 'Altar', 'Opening', 'Offering', 'Tagalog', 'English'];
export const CUE_TAGS = ['Soft', 'All In', 'Drop Drums', 'Harmony', '2×'];
export const SETLIST_TEMPLATES = [
  { id: 'sunday', label: 'Sunday Morning', desc: 'Opening, 2 praise, 2 worship, offering/altar', notes: 'Opening prayer → Fast Praise → Slow Worship → Offering' },
  { id: 'midweek', label: 'Midweek Prayer', desc: 'Gentle flow for prayer & soaking', notes: 'Acoustic/Keys + Pad only, soft dynamics' },
  { id: 'youth', label: 'Youth Night', desc: 'Upbeat praise & bridge-driven worship', notes: 'High energy opener, spontaneous bridge space' },
  { id: 'communion', label: 'Communion', desc: 'Reflective hymns & altar response', notes: 'Slow worship, leave room for reading' },
];

const NOTE_SEMI = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5,
  'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};
const SEMI_NOTE = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

export function rootOf(k) {
  const m = String(k || '').trim().match(/^([A-G][#b]?)/);
  return m ? NOTE_SEMI[m[1]] ?? null : null;
}

export function formatSetlistChat(set, origin = 'https://livingbreadmusic.tulpho.workers.dev') {
  const items = set?.items || [];
  const lines = [
    `*${set?.title || 'Worship Setlist'}*`,
    set?.date ? `📅 ${set.date}` : '',
    '',
    ...items.map((i, idx) => {
      const meta = [i.key && `Key: ${i.key}`, i.bpm && `${i.bpm} BPM`, i.leads && `Lead: ${i.leads}`].filter(Boolean).join(' · ');
      return `${idx + 1}. ${i.title}${meta ? ` (${meta})` : ''}`;
    }),
  ];
  const roster = set?.roster || [];
  if (roster.length) {
    lines.push('', '*Lineup*', ...roster.map(r => `• ${r.role}: ${r.name}`));
  }
  if (set?.id) lines.push('', `${origin}/setlists/${set.id}`);
  return lines.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n').trim();
}

export function normTitle(t) {
  return String(t || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function findDuplicates(songs = []) {
  const groups = new Map();
  for (const s of songs) {
    const key = normTitle(s.title);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  return [...groups.values()].filter(g => g.length > 1);
}

// Suggest a simple pivot chord bridging keyA -> keyB (e.g. V of keyB or common relative chord).
export function pivotChord(keyA, keyB) {
  const a = rootOf(keyA), b = rootOf(keyB);
  if (a == null || b == null || a === b) return null;
  const diff = (b - a + 12) % 12;
  const vOfB = SEMI_NOTE[(b + 7) % 12];
  const ivOfB = SEMI_NOTE[(b + 5) % 12];
  if (diff === 1 || diff === 2) return `Try a quick ${vOfB} or ${vOfB}sus4 lift into ${keyB}.`;
  if (diff === 5 || diff === 7) return `Smooth step — lean on ${ivOfB} or ${vOfB} to glide into ${keyB}.`;
  if (diff === 3 || diff === 9) return `Swell the pad on ${keyA} then touch ${vOfB} before ${keyB}.`;
  return `Hold a neutral pad fade and enter ${keyB} through ${vOfB}sus4.`;
}

export function chordFunction(chord, key) {
  const kr = rootOf(key), cr = rootOf(chord);
  if (kr == null || cr == null) return null;
  const deg = (cr - kr + 12) % 12;
  const isMin = /^[A-G][#b]?m(?!aj)/.test(String(chord || '').trim());
  if (deg === 0 && !isMin) return 'I';
  if (deg === 5 && !isMin) return 'IV';
  if (deg === 7 && !isMin) return 'V';
  if (deg === 9 && isMin) return 'vi';
  return null;
}

export function vocalComfortBadge(semi = 0) {
  const s = Number(semi) || 0;
  if (s === 0) return 'Original range';
  if (s > 0 && s <= 2) return `+${s} slightly brighter`;
  if (s > 2) return `+${s} higher belt`;
  if (s < 0 && s >= -2) return `${s} slightly warmer`;
  return `${s} lower / relaxed`;
}

export function restedSongs(songs = [], sets = [], days = 90, todayStr = new Date().toISOString().slice(0, 10)) {
  const last = {};
  for (const st of sets) {
    if (!st.date || st.date > todayStr) continue;
    for (const it of st.items || []) {
      const id = it.songId;
      if (id && (!last[id] || st.date > last[id])) last[id] = st.date;
    }
  }
  const cutoff = new Date(todayStr + 'T12:00');
  cutoff.setDate(cutoff.getDate() - days);
  const cutStr = cutoff.toISOString().slice(0, 10);
  return songs
    .filter(s => !last[s.id] || last[s.id] < cutStr)
    .map(s => ({ song: s, lastSung: last[s.id] || null }))
    .sort((a, b) => (a.lastSung || '').localeCompare(b.lastSung || ''));
}

export function keyChangedFromHistory(songId, currentKey, sets = [], excludeSetId = null) {
  if (!songId || !currentKey) return null;
  const matches = [];
  for (const s of sets) {
    if (s.id === excludeSetId || !s.date) continue;
    for (const it of s.items || []) {
      if (it.songId === songId && it.key) matches.push({ date: s.date, key: it.key, title: s.title });
    }
  }
  if (!matches.length) return null;
  matches.sort((a, b) => b.date.localeCompare(a.date));
  const prev = matches[0];
  return prev.key !== currentKey ? prev : null;
}

export function validatePrefsBackup(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const allowed = [
    'theme', 'uiScale', 'showPractice', 'font', 'notation', 'instrument', 'countIn',
    'clickVolume', 'clickStyle', 'clickNudgeMs', 'split', 'mono', 'monoCheck', 'limiter',
    'linkKey', 'chordBeats', 'midi', 'columns', 'follow', 'autoNext', 'clickOn', 'flash',
    'padVolume', 'padPreset', 'padWarmth', 'padWeight', 'padShimmer', 'padAmbience',
    'padMotion', 'padMode', 'padFade', 'padHpf', 'padAir', 'showBack', 'showSize',
    'chordColors', 'collapseRepeats', 'autoCleanDays', 'pinchZoom', 'touchLock', 'showClock', 'showTemplates', 'showMoodTags', 'extraChordSites',
  ];
  const clean = {};
  for (const k of allowed) if (k in obj) clean[k] = obj[k];
  return clean;
}


export function parseChordSites(raw = '') {
  return String(raw || '')
    .split(/[\n,]+/)
    .map(s => s.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, ''))
    .filter(s => s && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(s));
}

export function buildChordSiteSearch(domain, term) {
  const clean = String(domain || '').trim();
  const label = clean.replace(/^www\./i, '').split('.')[0];
  return [label.charAt(0).toUpperCase() + label.slice(1), `https://www.google.com/search?q=${encodeURIComponent(`site:${clean} ${term} chords`)}`];
}

// Deterministic minimalist pastel SVG thumbnail matching the app's built-in Cover style.
export function generateMinimalThumb(title = 'Song', tags = [], genre = '') {
  const palettes = [
    ['#d5e8f2', '#8fc1dc', '#ffe59a'],
    ['#ffe9ad', '#f5c98f', '#ffffff'],
    ['#f9d5d6', '#eda7ae', '#ffe59a'],
    ['#d6e9d3', '#9ecb9f', '#ffffff'],
    ['#e2daf1', '#b9a6df', '#ffe59a'],
    ['#f5dcc2', '#dba878', '#ffffff'],
  ];
  const seed = [...String(title || '?')].reduce((a, c) => (a * 31 + c.codePointAt(0)) >>> 0, 7);
  const hint = `${(tags || []).join(' ')} ${genre || ''}`.toLowerCase();
  const [bg, a, b] = palettes[seed % palettes.length];
  let motif = seed % 5;
  if (/altar|prayer|slow|soak|communion/.test(hint)) motif = 0; // soft sunrise hill
  else if (/fast|praise|upbeat|joy|opening/.test(hint)) motif = 1; // concentric arcs
  else if (/hymn|cross|offering/.test(hint)) motif = 2; // wooden slat rhythm
  const x = 14 + ((seed >>> 4) % 20);
  let shapes = '';
  if (motif === 0) {
    shapes = `<circle cx="${x}" cy="16" r="8" fill="${b}"/><path d="M0 34q12-10 24 0t24 0v14H0z" fill="${a}"/>`;
  } else if (motif === 1) {
    shapes = [0, 1, 2, 3].map(i => `<circle cx="${x}" cy="48" r="${38 - i * 8}" fill="${i % 2 ? b : a}" opacity=".78"/>`).join('');
  } else if (motif === 2) {
    shapes = [0, 1, 2, 3, 4].map(i => `<rect x="${6 + i * 8}" y="${14 + ((seed >>> (i * 2)) % 14)}" width="5" height="36" rx="2.5" fill="${i % 2 ? b : a}"/>`).join('')
      + `<rect x="22" y="10" width="4" height="28" rx="1" fill="#ffffff" opacity=".88"/><rect x="15" y="18" width="18" height="4" rx="1" fill="#ffffff" opacity=".88"/>`;
  } else if (motif === 3) {
    shapes = `<path d="M-4 40L${x} 12 52 44v8H-4z" fill="${a}"/><circle cx="36" cy="13" r="5" fill="${b}"/>`;
  } else {
    shapes = `<path d="M0 48A34 34 0 0134 14h14v34z" fill="${a}"/><path d="M14 48a24 24 0 0124-24h10v24z" fill="${b}"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="${bg}"/>${shapes}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}


export const DEFAULT_ADMIN_PIN_HASH = '941acdc7245c45b6694ca395c4aac2b4addb4a04d0a0a14755b11fb6416e1b70'; // sha256('lbw:7741')

export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyAdminPin(pin, storedHash) {
  const clean = String(pin || '').trim();
  if (!/^\d{4,8}$/.test(clean)) return false;
  const target = storedHash || DEFAULT_ADMIN_PIN_HASH;
  return (await sha256Hex(`lbw:${clean}`)) === target;
}

export const APP_VERSION = '1.7.5';
export const APP_CHANGELOG = [
  ['v1.7.5', 'Session polish, full HEX songs + setlists backup import & Add Song hotfix', [
    'Marks browser tabs inactive on pagehide/beforeunload so closed laptop sessions clear immediately',
    'Suppresses the Signed in on another device modal during /perform and /show (stage mode)',
    'Persists Keep both signed in in localStorage keyed by (deviceId, startedAt)',
    'Upgraded Add from a backup (.json) to import both songs and setlists (deduplicating by title and preserving setlist keys/charts)',
    'Fixed payloadThumb ReferenceError in Add a Song and wired auto-generated minimalist thumbnails on save',
  ]],
  ['v1.7.4', 'Hotfix: db.set merge support & Super Admin lockout fix', [
    'Fixed db.set() in store.js and store-firebase.js dropping { merge: true }, which was overwriting full documents (including superAdminUid in app/admin and profile fields)',
    'Preserved superAdminUid/superAdminName when changing the Admin PIN and added Firestore rule recovery if superAdminUid was wiped',
  ]],
  ['v1.7.3', 'Multi-device session prompt & transparent app icon', [
    'Detects when the same account is active on another browser/device and prompts to Sign out other devices or Keep both signed in',
    'Added Active devices list and remote sign-out inside Preferences → You (offline-safe so stage devices never get kicked mid-service)',
    'Updated favicon, PWA icons, and logo files with clean anti-aliased transparent backgrounds around the gold circle',
  ]],
  ['v1.7.2', 'Compact mobile UI, working profile editor, PIN-gated Super Admin & role rules', [
    'Scaled down typography, headers, search boxes, cards, and bottom nav for cleaner phone navigation',
    'Fixed Edit my role & profile button so it opens the editor directly with Cancel and preserves app roles',
    'Added PIN protection (SHA-256 verified, 5-attempt cooldown) and Change Admin PIN for Super Admin claims',
    'Moved app-wide roles to /roles/{uid} and /app/admin with updated firestore.rules so Super Admin changes and Leader live-sync save cleanly',
  ]],
  ['v1.7.1', 'New Living Bread Worship app icon & logo set', [
    'Replaced favicon.png, icon-192.png, icon-512.png, logo-small.webp, and logo.webp with the new deep ocean-blue, gold ring, white cross, and worship instrument vector icon',
    'Updated manifest.webmanifest theme/background colors to #14384c to match the new icon',
  ]],
  ['v1.7.0', 'UI polish, in-app Changelog, custom chord sites, Super Admin & Leader roles', [
    'Fixed duplicate offline banners so only one clean status banner appears',
    'Fixed active mood chip styling (--ground/--main/--on-main) so the All chip text is clearly visible',
    'Cleaned up Songs page toolbar button wrapping on phones',
    'Added in-app Changelog modal linked right beside "made by Tulpho🤖"',
    'Made Setlist Templates and Mood Tags toggleable in Preferences (both off by default for a cleaner UI)',
    'Added Custom chord search websites setting in Preferences (auto-added to Add a Song search chips)',
    'Added Super Admin & Leader app roles with member role management panel and ability for Leaders to lead sets',
    'Auto-generates minimalist pastel SVG thumbnails for every new song',
  ]],
  ['v1.6.2', 'Hotfix: Home & Preferences crashes', [
    'Fixed Can\'t find variable: tplOpen crash on Home',
    'Fixed missing avail, fb, and prefPick state declarations inside Settings',
  ]],
  ['v1.6.1', 'Credit banner & security audit', [
    'Added subtle bottom footer banner made by Tulpho🤖',
    'Completed unit test (34/34), JS syntax, and security/crash audit',
    'Normalized sequential versioning and added CHANGELOG.md',
  ]],
  ['v1.6.0', 'Wooden hill cross fix & 44 QoL upgrades', [
    'Replaced the plain white cross on the Home hill directly with the wooden pallet slat cross',
    'Added Drone Pad Rain/Air layer & smooth key glide transitions',
    'Added Fade out, Click style picker, Click nudge (-100..+100 ms), Test L/R, Tap BPM, and Karaoke Vox mute',
    'Added Copy for chat, Guest QR, Live Banner, Mood chips, Duplicates, Rested songs, Templates, Key-change warnings & Pivot hints',
    'Added Song cues, Voice memos, Personal capo memory, Vocal comfort badge, Chord function colors, Pinch-to-zoom, Touch lock, Loop A–B',
    'Upgraded /show Stage Monitor mode, Clear/Black/Verse hotkeys, Ctrl+K quick commands, and Prefs backup/restore',
  ]],
  ['v1.5.1', 'Living Bread Worship rename & build fixes', [
    'Renamed user-facing branding to Living Bread Worship',
    'Fixed Cloudflare JSX build error and Firestore 4-segment profile path',
  ]],
  ['v1.5.0', 'iPhone 14 stability, Pad overhaul, Storage & church art', [
    'Built zero-download Phone Lite 4-stem separator to prevent iPhone 14 Safari tab crashes',
    'Locked heavy ONNX models as Computer only on iOS with automatic Phone Lite fallback',
    'Upgraded Drone Pad presets, sub-weight, cathedral reverb, and I/IV/V/vi chord swells',
    'Added Saved tracks (/storage) page, OLED theme, global text size slider, Undo/Redo in song editor, and church silhouette art',
  ]],
  ['v1.4.0', 'Account fixes, offline mode & visual audit', [
    'Verified email sign-up, sign-in, password reset, and sign-out',
    'Added Save offline for setlists with automatic background updates',
    'Added /show lyrics projection, Arrange parts, How it flows graph, Build up speed, Find search, and daily verse',
  ]],
  ['v1.3.0', 'Modern pastel mobile UX & smart song import', [
    'Switched to rounded pastel church palette with mobile bottom sheets and center Add button',
    'Added smart Paste from website cleaner, Google search flow, and in-setlist New song',
    'Added built-in Tuner & Metronome, service roster, private notes, and Home Screen install prompt',
  ]],
  ['v1.2.0', 'Church theme, BS-RoFormer & stability overhaul', [
    'Served 6-part model from Worker and added free BS-RoFormer desktop GPU option',
    'Added church logo/stage colors, modal dialogs, beat drift tracking, upright mixer faders, and Error Guard',
  ]],
  ['v1.1.0', 'Living Bread Music (permanently free overhaul)', [
    'Removed all paid APIs and switched to on-device browser stem splitting + free Cloudflare/Firebase tiers',
  ]],
  ['v1.0.0', 'Foldback (initial recreation)', [
    'Core chords, setlists, live band sync, track player, mixer, PDF import, and community discovery',
  ]],
];
