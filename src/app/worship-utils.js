// Pure helpers for Worship Team identity, Smart Title Case, 16 topic-matched SVG emblems, and date/role utils.
// Zero DOM or Preact dependencies so everything can be unit-tested directly in Node.

export const TEAM_ID = 'main';
export const TEAM_NAME = 'Living Bread Worship Team';

export const CHAT_REACTIONS = ['🙏', '❤️', '👍', '🙌', '🔥', '🎵'];

export const ROLE_META = {
  vocals:   { emoji: '🎤', label: 'Vocals / Worship Leader', short: 'Vocals' },
  acoustic: { emoji: '🎸', label: 'Acoustic Guitar', short: 'Acoustic' },
  electric: { emoji: '⚡', label: 'Electric Guitar', short: 'Electric' },
  bass:     { emoji: '🎶', label: 'Bass Guitar', short: 'Bass' },
  keys:     { emoji: '🎹', label: 'Keys / Piano', short: 'Keys' },
  drums:    { emoji: '🥁', label: 'Drums / Cajon', short: 'Drums' },
  sound:    { emoji: '🎚️', label: 'Sound / Tech', short: 'Sound' },
  lyrics:   { emoji: '📺', label: 'Lyrics / Slides', short: 'Lyrics' },
  other:    { emoji: '✨', label: 'Team Member', short: 'Team' },
};

export function normalizeRoleId(role = '') {
  const r = String(role || '').toLowerCase().trim();
  if (!r) return '';
  if (ROLE_META[r]) return r;
  if (/vocal|singer|worship lead|lead|choir|backup|backing/.test(r)) return 'vocals';
  if (/acoustic/.test(r)) return 'acoustic';
  if (/electric/.test(r)) return 'electric';
  if (/bass/.test(r)) return 'bass';
  if (/key|piano|synth|organ|pad/.test(r)) return 'keys';
  if (/drum|cajon|percussion/.test(r)) return 'drums';
  if (/sound|audio|mix|tech|foh|monitor/.test(r)) return 'sound';
  if (/lyric|slide|proj|visual|media|screen/.test(r)) return 'lyrics';
  if (/guitar/.test(r)) return 'acoustic';
  return 'other';
}

export function roleEmoji(role = '', role2 = '') {
  const id = normalizeRoleId(role);
  const first = ROLE_META[id]?.emoji || '';
  if (!role2) return first;
  const id2 = normalizeRoleId(role2);
  const second = id2 && id2 !== id ? ROLE_META[id2]?.emoji || '' : '';
  return second ? `${first}${second}` : first;
}

export function roleLabel(role = '') {
  const id = normalizeRoleId(role);
  return ROLE_META[id]?.label || (role ? String(role) : 'Team Member');
}

export function isLeaderOrAdmin(appRole = '') {
  return appRole === 'leader' || appRole === 'super_admin';
}

export function canManageRecord(rec, u, appRole = '') {
  if (!u?.uid || !rec) return false;
  return rec.ownerId === u.uid || isLeaderOrAdmin(appRole);
}

/* ---------- Smart Title Case ---------- */
const SMALL_WORDS = new Set([
  'a', 'an', 'the', 'and', 'but', 'or', 'for', 'nor', 'so', 'yet',
  'at', 'by', 'in', 'of', 'on', 'to', 'up', 'as', 'from', 'into', 'onto', 'with',
  'sa', 'ng', 'ni', 'kay',
]);
const ACRONYMS = new Set(['CCLI', 'BPM', 'KJV', 'NIV', 'ESV', 'NLT', 'NKJV', 'USB', 'MIDI', 'PA', 'DIY', 'II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX', 'XI', 'XII', 'TV', 'DJ', 'MC', 'AM', 'PM', 'ID']);
const SACRED_WORDS = {
  lord: 'Lord',
  god: 'God',
  jesus: 'Jesus',
  christ: 'Christ',
  yahweh: 'Yahweh',
  jehovah: 'Jehovah',
  abba: 'Abba',
  emmanuel: 'Emmanuel',
  immanuel: 'Immanuel',
  messiah: 'Messiah',
  spirit: 'Spirit',
  holy: 'Holy',
  elohim: 'Elohim',
  adonai: 'Adonai',
  hosanna: 'Hosanna',
  hallelujah: 'Hallelujah',
  diyos: 'Diyos',
  panginoon: 'Panginoon',
  hesus: 'Hesus',
};

function capWord(w, forceCap) {
  if (!w) return w;
  const upper = w.toUpperCase();
  const lower = w.toLowerCase();

  // Preserve contractions starting with I (I'm, I'll, I've, I'd)
  if (/^i'(m|ll|ve|d)$/i.test(w)) {
    return 'I' + lower.slice(1);
  }
  if (lower === 'i') return 'I';
  if (lower === 'am') return 'Am';
  if (SACRED_WORDS[lower]) return SACRED_WORDS[lower];
  if (ACRONYMS.has(upper) && (w === upper || /^[IVX]+$/.test(upper))) return upper;
  if (!forceCap && SMALL_WORDS.has(lower)) return lower;

  // Handle apostrophes like O'Connor, don't, God's, You're
  if (lower.includes("'")) {
    const [head, ...tail] = lower.split("'");
    const cHead = SACRED_WORDS[head] || (head === 'i' ? 'I' : head.charAt(0).toUpperCase() + head.slice(1));
    return [cHead, ...tail].join("'");
  }
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export function smartTitleCase(raw = '') {
  const input = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!input) return '';

  // Tokenize keeping separators (spaces, hyphens, slashes, parens, colons, em-dashes)
  const parts = input.split(/(\s+|[-–—:/()[\],.!?&+]+)/);
  let lastWordIdx = -1;
  for (let i = parts.length - 1; i >= 0; i--) {
    if (parts[i] && !/^(\s+|[-–—:/()[\],.!?&+]+)$/.test(parts[i])) { lastWordIdx = i; break; }
  }

  let forceNext = true;
  let seenFirst = false;
  return parts.map((tok, idx) => {
    if (!tok) return tok;
    if (/^(\s+|[-–—:/()[\],.!?&+]+)$/.test(tok)) {
      if (/[-–—:([]/.test(tok)) forceNext = true;
      return tok;
    }
    const isLast = idx === lastWordIdx;
    const isRomanV = tok.toUpperCase() === 'V' && seenFirst && !/^v\b/.test(tok.toLowerCase()) && /^(part|vol|verse|psalm|chapter|song|no\.?)$/i.test(parts[idx - 2] || '');
    const out = isRomanV ? 'V' : capWord(tok, forceNext || isLast);
    forceNext = false;
    seenFirst = true;
    return out;
  }).join('');
}

export function isAllCapsTitle(raw = '') {
  const letters = String(raw || '').replace(/[^A-Za-z]/g, '');
  if (letters.length < 4) return false;
  const upper = letters.replace(/[^A-Z]/g, '').length;
  return upper / letters.length >= 0.8;
}

/* ---------- Timezone-safe date & Sunday setlist helpers ---------- */
const MONTHS_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
export const DEFAULT_SUNDAY_SETLIST_TITLE = 'Worship Service Lineup';

export function parseDateParts(dateStr = '') {
  const m = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const year = m[1];
  const monthIdx = Math.max(0, Math.min(11, Number(m[2]) - 1));
  const day = String(Number(m[3])).padStart(2, '0');
  return { year, month: MONTHS_SHORT[monthIdx], day, iso: `${year}-${m[2]}-${m[3]}` };
}

export function isSundayDate(dateStr = '') {
  const p = parseDateParts(dateStr);
  if (!p) return false;
  const dt = new Date(Number(p.year), MONTHS_SHORT.indexOf(p.month), Number(p.day), 12, 0, 0);
  return dt.getDay() === 0;
}

const MONTH_WORDS = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:embe|ember)?|dec(?:ember)?)';
const MONTH_MAP = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const GENERIC_SUNDAY_TITLE_RE = new RegExp(
  `^(?:` +
    `${MONTH_WORDS}\\s+\\d{1,2}(?:,?\\s*\\d{4})?\\s*[-–—]?\\s*(?:line(?:\\s*-?\\s*up)?)?` +
    `|sunday(?:\\s+(?:morning|worship(?:\\s+service)?(?:\\s+line(?:\\s*-?\\s*up)?)?))?` +
    `|worship(?:\\s+service)?(?:\\s+line(?:\\s*-?\\s*up)?)?` +
    `|untitled(?:\\s+setlist)?` +
  `)\\s*$`,
  'i',
);
const SPECIAL_EVENT_RE = /\b(camp|youth|anniversary|astound|day\s*\d|conference|retreat|revival|christmas|easter|pasko|concert|outreach|midweek|prayer\s+night)\b/i;

const normMonthTypos = s => String(s || '').replace(/\bnovembe\b/gi, 'November');

function titleMentionsSundayDate(title = '', fallbackDate = '') {
  const m = normMonthTypos(title).match(new RegExp(`\\b(${MONTH_WORDS})\\s+(\\d{1,2})(?:,?\\s*(\\d{4}))?\\b`, 'i'));
  if (!m) return false;
  const monKey = m[1].slice(0, 3).toLowerCase();
  const mon = MONTH_MAP[monKey];
  const d = Number(m[2]);
  if (mon == null || d < 1 || d > 31) return false;
  const baseYear = parseDateParts(fallbackDate)?.year ? Number(parseDateParts(fallbackDate).year) : new Date().getFullYear();
  const years = m[3] ? [Number(m[3])] : [baseYear, baseYear + 1];
  return years.some(y => {
    const dt = new Date(y, mon, d, 12, 0, 0);
    return dt.getMonth() === mon && dt.getDate() === d && dt.getDay() === 0;
  });
}

export function isGenericSundaySetlistTitle(title = '') {
  const t = normMonthTypos(title).trim();
  if (!t) return true;
  if (t.toLowerCase() === DEFAULT_SUNDAY_SETLIST_TITLE.toLowerCase()) return false;
  return GENERIC_SUNDAY_TITLE_RE.test(t);
}

export function shouldRenameSundaySetlist(set = {}) {
  if (!set || set.customTitle) return false;
  const title = String(set.title || '').trim();
  if (title === DEFAULT_SUNDAY_SETLIST_TITLE) return false;
  if (SPECIAL_EVENT_RE.test(title)) return false;
  if (!title) return isSundayDate(set.date || '');
  if (isGenericSundaySetlistTitle(title)) {
    if (isSundayDate(set.date || '') || titleMentionsSundayDate(title, set.date || '') || /\b(line\s*-?\s*up|line|novembe|sunday\s+worship(?:\s+service)?)\b/i.test(title)) {
      return true;
    }
  }
  if (titleMentionsSundayDate(title, set.date || '') && /\b(line(?:\s*-?\s*up)?|sunday|worship)\b/i.test(title)) {
    return true;
  }
  if (isSundayDate(set.date || '') && /(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d{4}|\bline(?:\s*-?\s*up)?\b|\bsunday\b|\bworship\b)/i.test(title)) {
    return true;
  }
  return false;
}

/* ---------- 20 Topic-Matched Illustrated Worship SVG Emblems ---------- */
export const TOPICS = [
  { id: 'cross',     label: 'Cross & Redemption',        palette: ['#f5dcc2', '#cf9c6a', '#fff6dc', '#5f3714'], words: /\b(cross|calvary|blood|redeem\w*|sav(e|ed|iour|ior|ing)|crucif\w*|mercy|forgiv\w*|ransom|sacrifice|lamb|krus|kalbaryo|dugo|tubos|ligtas|patawad)\b/i },
  { id: 'christmas', label: 'Christmas & Advent',        palette: ['#dde3f4', '#4e6aa8', '#ffe38a', '#16254a'], words: /\b(pasko|christmas|noel|nativity|manger|bethlehem|o\s+come\s+all\s+ye|o\s+come\s+let\s+us\s+adore|go\s+tell\s+it|joy\s+to\s+the\s+world|angels\s+we\s+have\s+heard|emmanuel|immanuel)\b/i },
  { id: 'gratitude', label: 'Thanksgiving & Gratitude',  palette: ['#f9e6be', '#d89b3c', '#fff9e6', '#5c3807'], words: /\b(salamat|pasasalamat|thank\w*|gratitude|grateful|bless\s+the\s+lord|10,000\s+reasons|for\s+all\s+you'?ve\s+done|kay\s+buti|napakabuti)\b/i },
  { id: 'altar',     label: 'Altar & Surrender',         palette: ['#f2dde4', '#b86882', '#fff4f7', '#531b30'], words: /\b(altar|surrender|draw\s+me\s+close|potter'?s\s+hand|pusong\s+basag|pusong\s+dalisay|pagbabalik|siyasatin|give\s+you\s+my\s+heart|heart\s+of\s+worship|higit\s+pa|sapat\s+na)\b/i },
  { id: 'light',     label: 'Light & Glory',             palette: ['#ffe9ad', '#f5b95e', '#ffffff', '#6d4400'], words: /\b(lights?|glory|glorious|shine|sun|dawn|radiant|bright|morning|rise|arise|awake|liwanag|luwalhati|sikat|araw)\b/i },
  { id: 'water',     label: 'Water & Renewal',           palette: ['#d5e8f2', '#64a8cc', '#e8f6ff', '#16455d'], words: /\b(waters?|rivers?|oceans?|seas?|rains?|pour|floods?|wash|bapti\w*|streams?|fountains?|springs?|wells?|tubig|ilog|ulan|umuulan|uulan|pagpapala|dagat|agos|hugas)\b/i },
  { id: 'crown',     label: 'Crown & Majesty',           palette: ['#ffebb0', '#e3b23c', '#fffaf0', '#5c3c00'], words: /\b(kings?|crowns?|thrones?|reign\w*|majesty|sovereign|exalt\w*|worthy|mighty|rulers?|kingdoms?|hari|maghari|korona|trono|karapat-dapat|kaharian|yahweh|katulad|itanghal|dakila|kamangha-mangha|lord\s+of\s+all|indescribable|beautiful\s+name|holy\s+forever)\b/i },
  { id: 'fire',      label: 'Fire & Revival',            palette: ['#fad9ca', '#e37e58', '#ffe38e', '#6f2410'], words: /\b(fires?|flames?|spirits?|burn\w*|ignite|reviv\w*|power|pentecost|breath|winds?|apoy|espiritu|ningas|liyab|alab|siklab|kapangyarihan|hangin|nananabik|sabik|katagpuin|tahanan|bahay\s+ng\s+ama)\b/i },
  { id: 'dove',      label: 'Dove & Peace',              palette: ['#e4eff5', '#95bdd4', '#ffffff', '#1e4b62'], words: /\b(peace|doves?|calm|still|quiet|rest|comfort|gentle|serene|kapayapaan|kalapati|pahinga|payapa|di\s+mag-iisa|kasama\s+natin|be\s+with\s+you)\b/i },
  { id: 'heart',     label: 'Heart & Grace',             palette: ['#f9d5d6', '#e08391', '#fff3f4', '#6f202c'], words: /\b(grace|love|hearts?|mercy|goodness|faithful|kindness|compassion|amazing|blessings?|pag-ibig|puso|biyaya|grasya|kabutihan|reckless\s+love)\b/i },
  { id: 'proclaim',  label: 'Proclamation & Mission',    palette: ['#d2ece8', '#3c948b', '#f2fffd', '#114440'], words: /\b(ends\s+of\s+the\s+earth|speak\s+jesus|nations?|tribes|here\s+i\s+am\s+to\s+worship|build\s+my\s+life|in\s+jesus\s+name|when\s+i\s+say\s+your\s+name)\b/i },
  { id: 'bread',     label: 'Bread & Communion',         palette: ['#f3dec3', '#c8925a', '#fff7e6', '#583313'], words: /\b(bread|cups?|tables?|communion|feast|hungry|body|broken|supper|banquet|tinapay|kopa|hapag|katawan)\b/i },
  { id: 'mountain',  label: 'Mountain & Refuge',         palette: ['#d9e7dc', '#7ca78d', '#f5f9f6', '#214531'], words: /\b(mountains?|rocks?|refuge|shelter|fortress|towers?|cliffs?|hills?|stand|solid|bato|bundok|kanlungan|tanggulan|sandigan|matibay|agila|burol)\b/i },
  { id: 'shield',    label: 'Shield & Victory',          palette: ['#dde3f5', '#7b8fc9', '#f7f9ff', '#21305c'], words: /\b(victory|shields?|battles?|fight|overcome\w*|wars?|champions?|deliver\w*|strong|armor|tagumpay|kalasag|laban|panalo|posible|all\s+things\s+are\s+possible|goodbye\s+yesterday|way\s+maker)\b/i },
  { id: 'star',      label: 'Heaven & Night Prayer',     palette: ['#e2daf1', '#8e78be', '#fff0b3', '#312352'], words: /\b(stars?|nights?|heavens?|sky|moon|angels?|bituin|gabi|langit|anghel)\b/i },
  { id: 'path',      label: 'Path & Faith',              palette: ['#e9e5d5', '#b0a274', '#fffdf2', '#443b1e'], words: /\b(ways?|paths?|roads?|follow\w*|walk\w*|steps?|lead|guide|journey|faith|trust|obey|daan|landas|lakad|sunod|tiwala)\b/i },
  { id: 'anchor',    label: 'Anchor & Faithfulness',     palette: ['#d6eaee', '#5b9ea8', '#effbfc', '#154249'], words: /\b(anchors?|hopes?|hold|steady|firm|forever|never|promises?|cornerstone|pag-asa|angkla|pangako|katapatan|tapat|nagkulang|salinlahi)\b/i },
  { id: 'olive',     label: 'New Song & Renewal',        palette: ['#d6e9d3', '#6da76e', '#f5fbf4', '#1d471f'], words: /\b(new|grow\w*|gardens?|seeds?|trees?|branch\w*|bloom\w*|healing|heals?|restore\w*|life|alive|buhay|habang\s+buhay|lunas|galing|bagong|malaya|kalakip)\b/i },
  { id: 'word',      label: 'Word & Truth',              palette: ['#efe4d2', '#b99364', '#fffaf2', '#4d3518'], words: /\b(words?|truths?|bibles?|scriptures?|psalms?|amen|believe|wisdom|salita|katotohanan|hinahanap|karunungan)\b/i },
  { id: 'song',      label: 'Song & Praise',             palette: ['#d5e8f2', '#4c8fb0', '#ffe59a', '#163f54'], words: /\b(sing\w*|songs?|praise\w*|worship|hallelujah|hosanna|shout|dance|music|melody|psalms?|kanta|puri|papuri|pupurihin|isisigaw|galak|sumigaw|magsasaya|sambahin|awit|sayaw)\b/i },
];

export const TOPIC_MAP = Object.fromEntries(TOPICS.map(t => [t.id, t]));

export function detectTopic(song = {}) {
  if (typeof song === 'string') {
    if (TOPIC_MAP[song]) return song;
    song = { title: song };
  }
  const title = String(song.title || '');
  const meta = `${(song.tags || []).join(' ')} ${song.genre || ''}`;
  const lyrics = String(song.chart || '').replace(/\[[^\]]*\]/g, ' ').slice(0, 1200);

  let bestId = 'song';
  let bestScore = 0;
  for (const t of TOPICS) {
    let score = 0;
    const tMatch = title.match(new RegExp(t.words.source, 'gi'));
    if (tMatch) score += tMatch.length * 4;
    const mMatch = meta.match(new RegExp(t.words.source, 'gi'));
    if (mMatch) score += mMatch.length * 3;
    const lMatch = lyrics.match(new RegExp(t.words.source, 'gi'));
    if (lMatch) score += Math.min(4, lMatch.length);
    if (score > bestScore) { bestScore = score; bestId = t.id; }
  }
  return bestId;
}

export function topicInnerSvg(topicId = 'song', palette) {
  const [, a, b, ink] = palette || TOPIC_MAP[topicId]?.palette || TOPIC_MAP.song.palette;
  switch (topicId) {
    case 'cross':
      return `<circle cx="24" cy="22" r="14" fill="${b}" opacity=".65"/><path d="M0 36q12-8 24 0t24 0v12H0z" fill="${a}" opacity=".55"/><rect x="21.5" y="9" width="5" height="27" rx="1.6" fill="${ink}"/><rect x="14" y="16" width="20" height="4.8" rx="1.6" fill="${ink}"/>`;
    case 'christmas':
      return `<circle cx="24" cy="18" r="15" fill="${b}" opacity=".35"/><path d="M24 6l2.4 8.2L34 16l-7.6 1.8L24 27l-2.4-9.2L14 16l7.6-1.8z" fill="${b}" stroke="${ink}" stroke-width="1.4" stroke-linejoin="round"/><path d="M4 38q10-7 20-3t20-1v14H4z" fill="${a}" opacity=".75"/><circle cx="11" cy="12" r="1.4" fill="${b}"/><circle cx="37" cy="28" r="1.4" fill="${b}"/>`;
    case 'gratitude':
      return `<circle cx="24" cy="20" r="12" fill="${b}" opacity=".7"/><path d="M24 37V14M24 32c-5-2-8-6-8-10 4 0 8 3 8 7M24 32c5-2 8-6 8-10-4 0-8 3-8 7M24 23c-4-1.5-6.5-4.5-6.5-8 3.5 0 6.5 2.5 6.5 5.5M24 23c4-1.5 6.5-4.5 6.5-8-3.5 0-6.5 2.5-6.5 5.5" fill="${a}" stroke="${ink}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'altar':
      return `<path d="M24 9c3.5 4 6 7 6 11a6 6 0 01-12 0c0-4 2.5-7 6-11z" fill="${a}" stroke="${ink}" stroke-width="1.6"/><path d="M12 28h24l-2 10H14z" fill="${b}" stroke="${ink}" stroke-width="1.9" stroke-linejoin="round"/><path d="M9 28h30" stroke="${ink}" stroke-width="2.3" stroke-linecap="round"/>`;
    case 'proclaim':
      return `<circle cx="24" cy="24" r="13.5" fill="${b}" stroke="${ink}" stroke-width="2"/><ellipse cx="24" cy="24" rx="6.5" ry="13.5" fill="none" stroke="${a}" stroke-width="1.8"/><path d="M11 24h26M14 17.5h20M14 30.5h20" stroke="${a}" stroke-width="1.6" fill="none"/>`;
    case 'light':
      return `<g stroke="${a}" stroke-width="2.4" stroke-linecap="round"><line x1="24" y1="6" x2="24" y2="12"/><line x1="24" y1="36" x2="24" y2="42"/><line x1="6" y1="24" x2="12" y2="24"/><line x1="36" y1="24" x2="42" y2="24"/><line x1="11.5" y1="11.5" x2="15.5" y2="15.5"/><line x1="32.5" y1="32.5" x2="36.5" y2="36.5"/><line x1="36.5" y1="11.5" x2="32.5" y2="15.5"/><line x1="15.5" y1="32.5" x2="11.5" y2="36.5"/></g><circle cx="24" cy="24" r="9.5" fill="${b}" stroke="${ink}" stroke-width="2.2"/>`;
    case 'water':
      return `<path d="M24 9C24 9 13 22 13 29a11 11 0 0022 0C35 22 24 9 24 9z" fill="${a}"/><path d="M20 29a4.5 4.5 0 004 4.5" stroke="${b}" stroke-width="2.5" stroke-linecap="round" fill="none"/><path d="M6 39q4.5-4 9 0t9 0 9 0 9 0" stroke="${ink}" stroke-width="2.2" stroke-linecap="round" fill="none"/>`;
    case 'crown':
      return `<circle cx="24" cy="14" r="14" fill="${b}" opacity=".6"/><path d="M9 32L7 17l9 6 8-11 8 11 9-6-2 15z" fill="${a}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/><rect x="9" y="34" width="30" height="4" rx="2" fill="${ink}"/>`;
    case 'fire':
      return `<path d="M24 7c5 7 11 12 11 21a11 11 0 01-22 0c0-5 2.5-9 5.5-12 .5 3 2.2 4.5 3.5 4.5C22 16 23 11 24 7z" fill="${a}" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round"/><path d="M24 22c3 3 5 6 5 9a5 5 0 01-10 0c0-3 2-6 5-9z" fill="${b}"/>`;
    case 'dove':
      return `<path d="M8 29c4-1 8-4 11-9-4-1-8-4-9-9 5 1 10 3 14 7 3-4 8-7 13-7-2 5-5 8-9 10 4 0 8 1 11 3-6 4-13 6-20 6-4 0-8-.3-11-1z" fill="${b}" stroke="${ink}" stroke-width="1.9" stroke-linejoin="round"/><path d="M35 23l4-1.5" stroke="${a}" stroke-width="2" stroke-linecap="round"/>`;
    case 'heart':
      return `<circle cx="24" cy="24" r="15" fill="${b}" opacity=".75"/><path d="M24 36s-12-7.5-12-16a6.8 6.8 0 0112-4.4A6.8 6.8 0 0136 20c0 8.5-12 16-12 16z" fill="${a}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>`;
    case 'bread':
      return `<path d="M9 27c0-8 6.7-13 15-13s15 5 15 13c0 5-3 9-8 9H17c-5 0-8-4-8-9z" fill="${a}" stroke="${ink}" stroke-width="2"/><path d="M18 19l-2 5M24 18v6M30 19l2 5" stroke="${b}" stroke-width="2.4" stroke-linecap="round"/>`;
    case 'mountain':
      return `<circle cx="35" cy="12" r="5" fill="${b}"/><path d="M4 38L19 14l9 13 6-9 10 20z" fill="${a}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/><path d="M15.2 20L19 14l3.8 6-3.8 2z" fill="${b}"/>`;
    case 'shield':
      return `<path d="M24 7l13 5v11c0 9-5.8 14.8-13 18-7.2-3.2-13-9-13-18V12l13-5z" fill="${a}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/><path d="M24 14v19M17.5 22h13" stroke="${b}" stroke-width="3" stroke-linecap="round"/>`;
    case 'star':
      return `<circle cx="13" cy="13" r="1.8" fill="${b}"/><circle cx="36" cy="34" r="1.5" fill="${b}"/><path d="M24 9l3.7 8.4 9 .9-6.8 6 2 8.9L24 28.6l-7.9 4.6 2-8.9-6.8-6 9-.9z" fill="${b}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>`;
    case 'path':
      return `<circle cx="24" cy="12" r="5" fill="${b}"/><path d="M8 40L20 20h8l12 20z" fill="${a}" opacity=".75"/><path d="M24 20v20" stroke="${ink}" stroke-width="2.2" stroke-dasharray="3.5 3.5" stroke-linecap="round"/><path d="M4 26h12M32 26h12" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" opacity=".35"/>`;
    case 'anchor':
      return `<circle cx="24" cy="12" r="3.5" fill="none" stroke="${ink}" stroke-width="2.4"/><path d="M24 15.5V37M17 21h14M13 30c0 5.5 4.8 9 11 9s11-3.5 11-9" fill="none" stroke="${ink}" stroke-width="2.5" stroke-linecap="round"/><path d="M10.5 31.5l2.5-3 3 2.5M32 31l3-2.5 2.5 3" fill="none" stroke="${ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'olive':
      return `<path d="M12 36C18 30 28 20 35 12" stroke="${ink}" stroke-width="2.2" stroke-linecap="round" fill="none"/><ellipse cx="18" cy="25" rx="6" ry="3.2" transform="rotate(-35 18 25)" fill="${a}" stroke="${ink}" stroke-width="1.5"/><ellipse cx="28" cy="16" rx="6" ry="3.2" transform="rotate(-35 28 16)" fill="${a}" stroke="${ink}" stroke-width="1.5"/><ellipse cx="24" cy="29" rx="5.5" ry="3" transform="rotate(15 24 29)" fill="${b}" stroke="${ink}" stroke-width="1.5"/><ellipse cx="32" cy="22" rx="5" ry="2.8" transform="rotate(15 32 22)" fill="${b}" stroke="${ink}" stroke-width="1.5"/>`;
    case 'word':
      return `<path d="M9 14c5-2 10-2 15 1.5V37c-5-3-10-3-15-1zM39 14c-5-2-10-2-15 1.5V37c5-3 10-3 15-1z" fill="${b}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/><path d="M13 21h7M13 26h7M28 21h7M28 26h7" stroke="${a}" stroke-width="2" stroke-linecap="round"/>`;
    default: // song
      return `<circle cx="19" cy="31" r="10" fill="${b}" opacity=".6"/><path d="M21 31V13l14-3v18" fill="none" stroke="${ink}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="17" cy="32" r="4.5" fill="${a}" stroke="${ink}" stroke-width="2"/><circle cx="31" cy="29" r="4.5" fill="${a}" stroke="${ink}" stroke-width="2"/>`;
  }
}

export function topicDataUrl(song = {}) {
  const id = detectTopic(song);
  const [bg] = TOPIC_MAP[id]?.palette || TOPIC_MAP.song.palette;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="${bg}"/>${topicInnerSvg(id)}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/* ---------- Setlist Theme Analysis & Composite Thumbnail SVG ---------- */
export function analyzeSetlistTopics(set = {}) {
  const scores = {};
  const bump = (id, w) => { if (id) scores[id] = (scores[id] || 0) + w; };
  const title = String(set?.title || '');
  if (/pasko|christmas|dec/i.test(title) && (set?.items || []).some(i => TOPIC_MAP.christmas.words.test(i.title || ''))) {
    bump('christmas', 5);
  }
  if (/camp/i.test(title)) bump('fire', 3);
  if (/youth/i.test(title)) bump('fire', 2);
  if (/anniversary/i.test(title)) bump('gratitude', 3);
  if (/communion/i.test(title)) bump('bread', 4);
  for (const it of set?.items || []) {
    const id = detectTopic(it);
    bump(id, id === 'song' ? 1.5 : 3);
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const primary = ranked[0] || 'song';
  const secondary = ranked[1] || (primary === 'song' ? 'heart' : 'song');
  return { primary, secondary, label: TOPIC_MAP[primary]?.label || 'Worship Service' };
}

export function setlistThumbSvg(set = {}) {
  const { primary, secondary, label } = analyzeSetlistTopics(set);
  const p1 = TOPIC_MAP[primary]?.palette || TOPIC_MAP.song.palette;
  const p2 = TOPIC_MAP[secondary]?.palette || TOPIC_MAP.heart.palette;
  const inner = topicInnerSvg(primary, p1);
  const corner = `<path d="M0 0h48v48H0z" fill="${p1[0]}"/><path d="M0 30L48 12v36H0z" fill="${p2[0]}" opacity=".72"/><circle cx="38" cy="10" r="14" fill="${p2[1]}" opacity=".22"/>${inner}`;
  return { primary, secondary, label, bg: p1[0], inner: corner };
}

export function setlistThumbDataUrl(set = {}) {
  const { inner } = setlistThumbSvg(set);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${inner}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/* ---------- @mention parsing ---------- */
export function extractMentions(text = '', directory = []) {
  const lower = String(text || '').toLowerCase();
  const ids = [];
  for (const m of directory || []) {
    if (!m?.uid || !m?.name) continue;
    const n = String(m.name).trim().toLowerCase();
    const first = n.split(/\s+/)[0];
    if ((n && lower.includes('@' + n)) || (first && first.length >= 2 && new RegExp(`@${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower))) {
      ids.push(m.uid);
    }
  }
  return [...new Set(ids)];
}
