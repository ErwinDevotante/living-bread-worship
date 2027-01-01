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
    'chordColors', 'collapseRepeats', 'autoCleanDays', 'pinchZoom', 'touchLock', 'showClock',
  ];
  const clean = {};
  for (const k of allowed) if (k in obj) clean[k] = obj[k];
  return clean;
}
