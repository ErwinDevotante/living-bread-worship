// Pure quality-of-life helpers (no DOM/Preact deps so they can be unit-tested cleanly).
import { topicDataUrl } from './worship-utils.js';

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

export const CHAT_EDIT_WINDOW_MS = 15 * 60 * 1000;
export function canEditChatMessage(msg, uid, now = Date.now()) {
  if (!msg || !uid || msg.uid !== uid || msg.kind) return false;
  const at = Number(msg.at || 0);
  return at > 0 && now - at <= CHAT_EDIT_WINDOW_MS;
}

export function splitMedleyParts(title = '') {
  const parts = String(title || '')
    .split(/\s*[/|]\s*|\s+\+\s+/)
    .map(p => p.replace(/\([^)]*\)/g, '').trim())
    .filter(p => p.length >= 2);
  return parts.length >= 2 ? parts : [];
}

export function formatSetlistChat(set, origin = (globalThis.location?.origin || '')) {
  const items = set?.items || [];
  const dateText = set?.dateLabel || set?.date || '';
  const lines = [
    `*${set?.title || 'Worship Setlist'}*`,
    dateText ? `📅 ${dateText}` : '',
    '',
    ...items.map((i, idx) => {
      const meta = [i.artist, i.key && `Key: ${i.key}`, i.bpm && `${i.bpm} BPM`, i.leads && `Lead: ${i.leads}`].filter(Boolean).join(' · ');
      const medley = i.medleyNext ? ' ↷' : '';
      const note = i.note ? ` — ${i.note}` : '';
      return `${idx + 1}. ${i.title}${meta ? ` (${meta})` : ''}${medley}${note}`;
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

export function songCompleteness(s, usageCount = 0) {
  const chart = String(s?.chart || '').trim();
  const chartChars = chart.length;
  const sectionsCount = (chart.match(/^\[[^\]]+\]/gm) || []).length;
  const chordCount = (chart.match(/\[[A-G][#b]?[^\]]*\]|\b[A-G][#b]?(?:m|maj|min|sus|dim|aug|add)?\d*(?:\/[A-G][#b]?)?\b/g) || []).length;
  const hasTrack = Boolean(s?.trackId);
  const hasKey = Boolean(s?.key);
  const hasBpm = Number(s?.bpm) > 0;
  const hasArtist = Boolean(String(s?.artist || '').trim());
  const hasYoutube = Boolean(String(s?.youtube || '').trim());
  const updatedAt = Number(s?.updatedAt || s?.createdAt || 0);
  let score = 0;
  if (chartChars >= 120) score += 40;
  else if (chartChars > 0) score += 16;
  score += Math.min(20, Math.round(chartChars / 60));
  score += Math.min(12, sectionsCount * 3);
  if (chordCount >= 4) score += 14;
  if (hasTrack) score += 28;
  if (hasKey) score += 8;
  if (hasBpm) score += 6;
  if (hasArtist) score += 6;
  if (hasYoutube) score += 5;
  score += Math.min(5, usageCount) * 6;
  return {
    score,
    chartChars,
    sectionsCount,
    chordCount,
    hasTrack,
    hasKey,
    hasBpm,
    hasArtist,
    hasYoutube,
    usageCount,
    updatedAt,
  };
}

export function findDuplicates(songs = [], sets = []) {
  const usage = {};
  for (const st of sets || []) {
    for (const it of st?.items || []) {
      if (it?.songId) usage[it.songId] = (usage[it.songId] || 0) + 1;
    }
  }
  const groups = new Map();
  for (const s of songs) {
    const key = normTitle(s.title);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  const out = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const maxTs = Math.max(...list.map(x => Number(x.updatedAt || x.createdAt || 0)), 0);
    const minTs = Math.min(...list.map(x => Number(x.updatedAt || x.createdAt || 0)), maxTs);
    const scored = list.map(s => {
      const stats = songCompleteness(s, usage[s.id] || 0);
      const recency = maxTs > minTs ? Math.round(((stats.updatedAt - minTs) / (maxTs - minTs)) * 12) : 0;
      return { ...s, _stats: stats, _score: stats.score + recency };
    });
    scored.sort((a, b) => b._score - a._score || (b._stats.updatedAt - a._stats.updatedAt));
    scored.forEach((s, idx) => { s._recommended = idx === 0; });
    out.push(scored);
  }
  return out;
}

export function findDuplicateSetlists(sets = []) {
  const list = [...(sets || [])];
  const n = list.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = i => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const unite = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra; };
  const songIds = s => new Set((s.items || []).map(i => i.songId || normTitle(i.title)).filter(Boolean));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = list[i], b = list[j];
      const ta = normTitle(a.title), tb = normTitle(b.title);
      if (ta && ta === tb) { unite(i, j); continue; }
      if (a.date && a.date === b.date) {
        const sa = songIds(a), sb = songIds(b);
        if (sa.size >= 2 && sb.size >= 2) {
          let inter = 0;
          for (const x of sa) if (sb.has(x)) inter++;
          const ratio = inter / Math.max(sa.size, sb.size);
          if (ratio >= 0.7) unite(i, j);
        }
      }
    }
  }
  const buckets = new Map();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    if (!buckets.has(r)) buckets.set(r, []);
    buckets.get(r).push(list[i]);
  }
  const groups = [];
  for (const g of buckets.values()) {
    if (g.length < 2) continue;
    const maxTs = Math.max(...g.map(x => Number(x.updatedAt || x.createdAt || 0)), 0);
    const scored = g.map(st => {
      const itemsCount = (st.items || []).length;
      const chartedCount = (st.items || []).filter(it => (it.chart || '').trim().length > 20).length;
      const updatedAt = Number(st.updatedAt || st.createdAt || 0);
      const recencyBonus = updatedAt === maxTs && maxTs > 0 ? 10 : 0;
      const score = itemsCount * 12 + chartedCount * 5 + (st.date ? 8 : 0) + recencyBonus;
      return { ...st, _score: score, _stats: { itemsCount, chartedCount, hasDate: Boolean(st.date), updatedAt } };
    });
    scored.sort((a, b) => b._score - a._score || (b._stats.updatedAt - a._stats.updatedAt));
    scored.forEach((s, idx) => { s._recommended = idx === 0; });
    groups.push(scored);
  }
  return groups;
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

function localTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function restedSongs(songs = [], sets = [], days = 90, todayStr = localTodayStr()) {
  const last = {};
  const byId = new Map((songs || []).map(s => [s.id, s]));
  const mark = (id, date) => { if (id && (!last[id] || date > last[id])) last[id] = date; };
  for (const st of sets) {
    if (!st.date || st.date > todayStr) continue;
    for (const it of st.items || []) {
      mark(it.songId, st.date);
      const linked = Array.isArray(it.medleyIds) ? it.medleyIds : (Array.isArray(byId.get(it.songId)?.medleyIds) ? byId.get(it.songId).medleyIds : []);
      for (const mid of linked) mark(mid, st.date);
    }
  }
  const cutoff = new Date(todayStr + 'T12:00');
  cutoff.setDate(cutoff.getDate() - days);
  const cutStr = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}`;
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
    'theme', 'ecoMode', 'uiScale', 'showPractice', 'font', 'notation', 'instrument', 'countIn',
    'clickVolume', 'clickStyle', 'clickNudgeMs', 'split', 'mono', 'monoCheck', 'limiter',
    'linkKey', 'chordBeats', 'midi', 'columns', 'follow', 'autoNext', 'clickOn', 'flash',
    'padVolume', 'padPreset', 'padWarmth', 'padWeight', 'padShimmer', 'padAmbience',
    'padMotion', 'padMode', 'padFade', 'padHpf', 'padAir', 'showBack', 'showSize',
    'chordColors', 'collapseRepeats', 'autoCleanDays', 'pinchZoom', 'touchLock', 'showClock', 'showTemplates', 'showMoodTags', 'showLastSung', 'showTeamCues', 'showMemo', 'showVoiceMemo', 'showNashville', 'autoRoleView', 'notificationsEnabled', 'extraChordSites', 'chordDirectories',
  ];
  const clean = {};
  for (const k of allowed) if (k in obj) clean[k] = obj[k];
  return clean;
}

export function reconcileSetlistItem(item = {}, songById = new Map(), songByNorm = new Map(), opts = {}) {
  const sid = item.songId;
  const match = (sid && songById.get(sid)) || songByNorm.get(normTitle(item.title));
  if (!match) {
    const cleanTitle = smartTitleCase(item.title || '');
    const cleanArtist = smartTitleCase(item.artist || '');
    if (cleanTitle !== item.title || cleanArtist !== item.artist) {
      return { ...item, title: cleanTitle, artist: cleanArtist, changed: true };
    }
    return { ...item, changed: false };
  }
  const { forceSync = false, transpose = null } = opts || {};
  const shouldSync = typeof forceSync === 'function' ? Boolean(forceSync(match, item)) : Boolean(forceSync);
  if (!shouldSync) {
    const changed =
      item.songId !== match.id ||
      item.title !== match.title ||
      item.artist !== (match.artist || '') ||
      item.topic !== (match.topic || '') ||
      (!item.chart && Boolean(match.chart)) ||
      (!item.key && Boolean(match.key));
    if (!changed) return { ...item, changed: false };
    return {
      ...item,
      songId: match.id,
      title: match.title,
      artist: match.artist || '',
      topic: match.topic || item.topic || '',
      chart: item.chart || match.chart || '',
      key: item.key || match.key || '',
      bpm: item.bpm || match.bpm || null,
      youtube: item.youtube || match.youtube || '',
      artwork: item.artwork || match.artwork || '',
      changed: true,
    };
  }

  const libKey = match.key || '';
  const curKey = item.key || '';
  const curOrig = item.origKey || curKey || libKey;
  const isCustomKey = Boolean(curKey && curOrig && curKey !== curOrig);
  const nextKey = isCustomKey ? curKey : (libKey || curKey);
  const nextOrigKey = libKey || item.origKey || '';
  let nextChart = String(match.chart || '').trim() ? match.chart : (item.chart || '');
  if (isCustomKey && libKey && nextKey && libKey !== nextKey && typeof transpose === 'function') {
    nextChart = transpose(nextChart, libKey, nextKey);
  }
  const nextBpm = match.bpm ?? item.bpm ?? null;
  const nextBeats = match.beats || item.beats || 4;
  const nextCapo = match.capo ?? item.capo ?? 0;
  const nextYoutube = match.youtube ?? item.youtube ?? '';
  const nextArtwork = match.artwork ?? item.artwork ?? '';
  const nextTopic = match.topic || item.topic || '';
  const nextMedleyIds = Array.isArray(match.medleyIds) ? match.medleyIds : item.medleyIds;
  const changed =
    item.songId !== match.id ||
    item.title !== match.title ||
    (item.artist || '') !== (match.artist || '') ||
    (item.topic || '') !== nextTopic ||
    (item.chart || '') !== (nextChart || '') ||
    (item.key || '') !== (nextKey || '') ||
    (item.origKey || '') !== (nextOrigKey || '') ||
    (item.bpm ?? null) !== nextBpm ||
    (item.beats || 4) !== nextBeats ||
    (item.capo ?? 0) !== nextCapo ||
    (item.youtube || '') !== nextYoutube ||
    (item.artwork || '') !== nextArtwork ||
    JSON.stringify(item.medleyIds || []) !== JSON.stringify(nextMedleyIds || []);
  if (!changed) return { ...item, changed: false };
  return {
    ...item,
    songId: match.id,
    title: match.title,
    artist: match.artist || '',
    topic: nextTopic,
    chart: nextChart,
    key: nextKey,
    origKey: nextOrigKey,
    bpm: nextBpm,
    beats: nextBeats,
    capo: nextCapo,
    youtube: nextYoutube,
    artwork: nextArtwork,
    ...(Array.isArray(nextMedleyIds) && nextMedleyIds.length ? { medleyIds: nextMedleyIds } : {}),
    changed: true,
  };
}

export function reconcileSetlistItems(set = {}, songs = [], opts = {}) {
  const items = set?.items || [];
  if (!items.length || !songs.length) return { items, changed: false };
  const songById = new Map(songs.map(s => [s.id, s]));
  const songByNorm = new Map(songs.map(s => [normTitle(s.title), s]));
  let anyChanged = false;
  const nextItems = items.map(it => {
    const res = reconcileSetlistItem(it, songById, songByNorm, opts);
    if (res.changed) anyChanged = true;
    return res;
  });
  return { items: nextItems, changed: anyChanged };
}

export const DEFAULT_CHORD_DIRECTORIES = [
  { id: 'ug', label: 'Ultimate Guitar', domain: 'ultimate-guitar.com', enabled: true },
  { id: 'gt', label: 'GuitareTab', domain: 'guitaretab.com', enabled: true },
  { id: 'wc', label: 'WorshipChords', domain: 'worshipchords.com', enabled: true },
  { id: 'ch', label: 'Chordie', domain: 'chordie.com', enabled: true },
  { id: 'pc', label: 'PraiseCharts', domain: 'praisecharts.com', enabled: true },
  { id: 'tpw', label: 'Tagalog Praise & Worship', domain: 'tagalogworshipchords.blogspot.com', enabled: true },
];

export function normalizeDomain(raw = '') {
  return String(raw || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
}

export function getChordDirectories(p = {}) {
  const base = Array.isArray(p?.chordDirectories)
    ? p.chordDirectories
        .map((d, i) => ({
          id: String(d?.id || `dir-${i}`),
          label: String(d?.label || d?.domain || '').trim(),
          domain: normalizeDomain(d?.domain || ''),
          enabled: d?.enabled !== false,
        }))
        .filter(d => d.domain && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(d.domain))
    : DEFAULT_CHORD_DIRECTORIES.map(d => ({ ...d }));
  const seen = new Set(base.map(d => d.domain));
  for (const dom of parseChordSites(p?.extraChordSites || '')) {
    const clean = normalizeDomain(dom);
    if (!seen.has(clean)) {
      seen.add(clean);
      const short = clean.replace(/^www\./, '').split('.')[0];
      base.push({ id: `extra-${clean}`, label: short.charAt(0).toUpperCase() + short.slice(1), domain: clean, enabled: true });
    }
  }
  return base;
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

// Topic-matched illustrated pastel SVG thumbnail matching the app's worship emblem system.
export function generateMinimalThumb(title = 'Song', tags = [], genre = '', chart = '') {
  return topicDataUrl({ title, tags, genre, chart });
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

export const APP_VERSION = '2.2.0';
export const APP_CHANGELOG = [
  ['v2.2.0', 'QoL polish, JLBC Worship Team hub, chat overhaul, stage upgrades & notifications', [
    'Fixed flashing "You\'re offline" banner during page navigation by debouncing empty cached snapshot checks and tracking real server sync state',
    'Renamed team hub to JLBC Worship Team, removed Invite from /team header, removed availability/away dates across the app, and cleaned up Preferences into 2-column grids with merged role selection',
    'Overhauled Team Chat with right/left message alignment, pinned Sunday Notes card (editable by Leaders & Super Admins), safe-area composer, and a 15-minute edit window enforced in UI and Firestore rules',
    'Added opt-in in-app and Web Notifications for new setlists, team messages, and @mentions with service worker click routing',
    'Added bottom-middle + chooser (Add a Song / Add a Setlist), fixed phone top-right header spacing, tightened footer padding, and updated "Made by Tulpho🤖"',
    'Upgraded Stage View & Setlists: calibrated auto-scroll with pause-on-touch and –/+ speed buttons, seamless medley links with pivot chords, quick instrument presets, Bluetooth pedal keys, Original vs Team key badge, Stage Mode phone lock, Tagalog/English/Taglish + missing-chart filters, Bulk Edit mode, Split Medley linker, Recently Rested picker tab, drag-to-reorder Undo toast, and Home last-synced pull-to-refresh',
  ]],
  ['v2.1.0', 'Global Tech Booth homepage, Sunday auto-naming, library setlist sync, companion launchers & audio memo toggle', [
    'Added global Tech Booth homepage (/booth) with active setlist switcher, instant service launch tiles, digital sanctuary clock & elapsed/target timers, countdown presets, ministry quick-overlays, and auto-advance announcement loop',
    'Added automatic Sunday setlist naming ("Worship Service Lineup") with smart event preservation and inline manual name editing per setlist',
    'Synchronized library updates (Fix CAPS, edits, and duplicate merges) directly into existing setlists with intelligent ID and normalized title fallback remapping',
    'Expanded Tagalog & English keyword detection to 20 worship themes with blended pastel SVG thumbnail generation on setlist cards',
    'Added downloadable Church Companion launchers (.command for Mac, .bat for Windows) with LAN auto-discovery and CORS support for seamless YouTube M4A audio capture',
    'Added option in Preferences to toggle Voice Memo recorder visibility, improved multi-device same-user Live takeover, and streamlined setlists with top Add/New song controls',
  ]],
  ['v2.0.0', 'UVR-speed stems, sanctuary drone pads, Tech Booth overhaul, chord directories & YouTube M4A capture', [
    'Added fast 2-stem MDX-Net AI (uvr2), mobile-safe quantized 2-stem AI (uvr_lite) with automatic Phone Lite fallback, chunk overlap selector, deferred AI lyric sync, and optional Cloud GPU proxy (/api/split-cloud)',
    'Upgraded organic sanctuary drone pads with multi-LFO drift, stereo chorus, and smooth S-curve swells; restricted Pads & Mixer controls to Leaders & Super Admins; unified Stage + Team cues; and added bidirectional Stage ↔ Tech Booth silent whispers',
    'Unified /booth and /remote under the church color theme, rebuilt Tech Booth into a 100dvh 3-column workspace, fixed slide overlap, added dynamic --fit-px projector text sizing, and strictly isolated whispers away from /show and /obs',
    'Fixed Firestore teams/main self-enrollment for all registered members, streamlined Setlist shortcuts, fixed chart booklet & chat exports, and applied Smart Title Case to artists',
    'Replaced music platform search with live Chord Directories auto-search + 1-click chart auto-fill, added YouTube 128 kbps M4A capture, and added detailed completeness scoring + Recommended to keep on duplicates',
  ]],
  ['v1.9.0', 'Tech Booth, OBS lower-third, Phone QR remote, XML Bible & stage whispers', [
    'Added dedicated Tech Booth console (/booth), zero-UI fullscreen projector display (/show), transparent OBS lower-third overlay (/obs), and PIN-protected Phone QR remote (/remote)',
    'Added offline-first local syncing, desktop app install support with automatic second-screen detection, PDF slide playback, countdown timers, announcements, and PowerPoint handoff cues',
    'Added bilingual Tagalog/English stacked lyrics, auto-split long Bible verses for OBS lower-thirds, and quick-type Bible lookup (e.g. Juan 3:16 + Enter) with XML-only Bible importer',
    'Added silent booth-to-stage whisper banners for live cues without disturbing the congregation',
    'Finished global church library sync cleanup for backing-track updates and added the current version number beside Changelog in the footer',
  ]],
  ['v1.8.0', 'Global church library, topic icons, Team hub & rich chat overhaul', [
    'Added 16 topic-matched illustrated pastel SVG song thumbnails (cross, light, water, crown, fire, dove, heart, bread, mountain, shield, star, path, anchor, olive, word, song) with Topic filter',
    'Unified Songs and Setlists into one shared church library where everyone can view and add, while owners, Leaders, and Super Admins edit or delete',
    'Added Smart Title Case auto-formatting keeping sacred words & acronyms (I Am, Lord, God, Jesus, CCLI, BPM), with Keep as typed undo and bulk Fix CAPS cleanup',
    'Added year to setlist date badges, role emojis beside member names, away-date conflict badges, previous-key hints, and toggleable "Last sung" caption',
    'Renamed Band to Team with one canonical Living Bread Worship Team hub, numeric unread counter, emoji reactions, replies, pinned announcements, quick polls, @mentions, inline message editing, typing indicators, search/filters, and shared song/setlist cards',
    'Fixed duplicate pinch-to-zoom, wired Collapse Repeats, moved Voice Memos to IndexedDB, added /show Scripture slide dialog, live stage cues, Duplicate Finder setlist remapping, Admin Feedback Inbox, and full songs + setlists backup export',
  ]],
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
