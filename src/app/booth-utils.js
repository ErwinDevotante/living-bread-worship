// Pure helpers for the Worship Tech Booth, XML Bible Reader, OBS Lower-Third Chunker,
// Bilingual Lyrics, Section Jump Grid, and Broadcast State.
// Zero DOM or Preact dependencies so everything can be unit-tested directly in Node.

export const BACKGROUNDS = [
  { id: 'midnight', label: 'Midnight Blue', type: 'motion', css: 'radial-gradient(circle at 20% 20%, #1d4e78 0%, #0f1f33 55%, #070d16 100%)' },
  { id: 'dawn',     label: 'Warm Dawn',     type: 'motion', css: 'radial-gradient(circle at 75% 25%, #8a5630 0%, #3a2433 55%, #12101a 100%)' },
  { id: 'forest',   label: 'Deep Forest',   type: 'motion', css: 'radial-gradient(circle at 30% 75%, #1e5445 0%, #0e2926 55%, #071212 100%)' },
  { id: 'gold',     label: 'Sanctuary Gold',type: 'motion', css: 'radial-gradient(circle at 60% 20%, #7d6220 0%, #2f2a1f 58%, #0f0e0b 100%)' },
  { id: 'royal',    label: 'Royal Slate',   type: 'motion', css: 'radial-gradient(circle at 80% 70%, #31416e 0%, #161f38 55%, #090d18 100%)' },
  { id: 'black',    label: 'Solid Black',   type: 'solid',  css: '#000000' },
  { id: 'green',    label: 'Chroma Green',  type: 'solid',  css: '#00b140' },
];

export const STAGE_CUES = ['Repeat', 'Bridge', 'Tag', 'Hold', 'Soft', 'All In'];
export const WHISPER_PRESETS = ['1 more chorus', 'Skip bridge', 'Go to tag', 'Hold on pad', 'Mic 2 low battery', 'Pastor ready'];

// Canonical 66 books mapped with Tagalog (Magandang Balita Biblia) & English names + lookup aliases.
export const BIBLE_BOOKS = [
  [1, 'Old', 'Genesis', 'Genesis', ['gen', 'ge', 'gn']],
  [2, 'Old', 'Exodo', 'Exodus', ['exo', 'exod', 'ex', 'eksodo']],
  [3, 'Old', 'Levitico', 'Leviticus', ['lev', 'le', 'lv']],
  [4, 'Old', 'Mga Bilang', 'Numbers', ['bil', 'bilang', 'num', 'nu', 'nm']],
  [5, 'Old', 'Deuteronomio', 'Deuteronomy', ['deu', 'deut', 'dt']],
  [6, 'Old', 'Josue', 'Joshua', ['jos', 'josh']],
  [7, 'Old', 'Mga Hukom', 'Judges', ['huk', 'hukom', 'jdg', 'judg', 'jg']],
  [8, 'Old', 'Ruth', 'Ruth', ['rut', 'ru', 'rth']],
  [9, 'Old', '1 Samuel', '1 Samuel', ['1sam', '1sa', '1s']],
  [10, 'Old', '2 Samuel', '2 Samuel', ['2sam', '2sa', '2s']],
  [11, 'Old', '1 Mga Hari', '1 Kings', ['1hari', '1ha', '1kgs', '1kg', '1ki', '1k']],
  [12, 'Old', '2 Mga Hari', '2 Kings', ['2hari', '2ha', '2kgs', '2kg', '2ki', '2k']],
  [13, 'Old', '1 Mga Cronica', '1 Chronicles', ['1cro', '1cron', '1chr', '1ch']],
  [14, 'Old', '2 Mga Cronica', '2 Chronicles', ['2cro', '2cron', '2chr', '2ch']],
  [15, 'Old', 'Ezra', 'Ezra', ['ezr', 'esdras']],
  [16, 'Old', 'Nehemias', 'Nehemiah', ['neh', 'ne']],
  [17, 'Old', 'Ester', 'Esther', ['est', 'esth']],
  [18, 'Old', 'Job', 'Job', ['jb']],
  [19, 'Old', 'Mga Awit', 'Psalms', ['awit', 'aw', 'psa', 'ps', 'psalm']],
  [20, 'Old', 'Mga Kawikaan', 'Proverbs', ['kaw', 'kawikaan', 'pro', 'prov', 'pr']],
  [21, 'Old', 'Eclesiastes', 'Ecclesiastes', ['ecl', 'eccl', 'ecc', 'ec']],
  [22, 'Old', 'Awit ni Solomon', 'Song of Solomon', ['sol', 'sos', 'sng', 'song', 'awitnisolomon']],
  [23, 'Old', 'Isaias', 'Isaiah', ['isa', 'is']],
  [24, 'Old', 'Jeremias', 'Jeremiah', ['jer', 'je', 'jr']],
  [25, 'Old', 'Mga Panaghoy', 'Lamentations', ['pan', 'panaghoy', 'lam', 'la']],
  [26, 'Old', 'Ezekiel', 'Ezekiel', ['eze', 'ezek', 'ez']],
  [27, 'Old', 'Daniel', 'Daniel', ['dan', 'da', 'dn']],
  [28, 'Old', 'Oseas', 'Hosea', ['ose', 'hos', 'ho']],
  [29, 'Old', 'Joel', 'Joel', ['joe', 'jl']],
  [30, 'Old', 'Amos', 'Amos', ['amo', 'am']],
  [31, 'Old', 'Obadias', 'Obadiah', ['oba', 'obad', 'ob']],
  [32, 'Old', 'Jonas', 'Jonah', ['jon', 'jnh']],
  [33, 'Old', 'Mikas', 'Micah', ['mik', 'mic', 'mi']],
  [34, 'Old', 'Nahum', 'Nahum', ['nah', 'na']],
  [35, 'Old', 'Habacuc', 'Habakkuk', ['hab', 'hb']],
  [36, 'Old', 'Zefanias', 'Zephaniah', ['zef', 'zep', 'zeph']],
  [37, 'Old', 'Hagai', 'Haggai', ['hag', 'hg']],
  [38, 'Old', 'Zacarias', 'Zechariah', ['zac', 'zec', 'zech']],
  [39, 'Old', 'Malakias', 'Malachi', ['mal', 'ml']],
  [40, 'New', 'Mateo', 'Matthew', ['mat', 'matt', 'mt']],
  [41, 'New', 'Marcos', 'Mark', ['mar', 'mrk', 'mk', 'mr']],
  [42, 'New', 'Lucas', 'Luke', ['luc', 'luk', 'lk', 'lu']],
  [43, 'New', 'Juan', 'John', ['jn', 'jhn', 'joh']],
  [44, 'New', 'Mga Gawa', 'Acts', ['gawa', 'act', 'ac']],
  [45, 'New', 'Mga Taga-Roma', 'Romans', ['rom', 'roma', 'ro', 'rm']],
  [46, 'New', '1 Mga Taga-Corinto', '1 Corinthians', ['1cor', '1co', '1kor', '1corinto']],
  [47, 'New', '2 Mga Taga-Corinto', '2 Corinthians', ['2cor', '2co', '2kor', '2corinto']],
  [48, 'New', 'Mga Taga-Galacia', 'Galatians', ['gal', 'ga']],
  [49, 'New', 'Mga Taga-Efeso', 'Ephesians', ['efe', 'efeso', 'eph', 'ep']],
  [50, 'New', 'Mga Taga-Filipos', 'Philippians', ['fil', 'filipos', 'php', 'phil', 'ph']],
  [51, 'New', 'Mga Taga-Colosas', 'Colossians', ['col', 'colosas']],
  [52, 'New', '1 Mga Taga-Tesalonica', '1 Thessalonians', ['1tes', '1th', '1thess', '1thes']],
  [53, 'New', '2 Mga Taga-Tesalonica', '2 Thessalonians', ['2tes', '2th', '2thess', '2thes']],
  [54, 'New', '1 Timoteo', '1 Timothy', ['1tim', '1ti']],
  [55, 'New', '2 Timoteo', '2 Timothy', ['2tim', '2ti']],
  [56, 'New', 'Tito', 'Titus', ['tit', 'ti']],
  [57, 'New', 'Filemon', 'Philemon', ['flm', 'phm', 'phlm', 'filem']],
  [58, 'New', 'Mga Hebreo', 'Hebrews', ['heb', 'he', 'hebreo']],
  [59, 'New', 'Santiago', 'James', ['san', 'sant', 'jas', 'jam', 'jm']],
  [60, 'New', '1 Pedro', '1 Peter', ['1ped', '1pe', '1pet', '1pt']],
  [61, 'New', '2 Pedro', '2 Pedro', ['2ped', '2pe', '2pet', '2pt']],
  [62, 'New', '1 Juan', '1 John', ['1jn', '1jhn', '1joh', '1juan']],
  [63, 'New', '2 Juan', '2 John', ['2jn', '2jhn', '2joh', '2juan']],
  [64, 'New', '3 Juan', '3 John', ['3jn', '3jhn', '3joh', '3juan']],
  [65, 'New', 'Judas', 'Jude', ['jud', 'jde']],
  [66, 'New', 'Pahayag', 'Revelation', ['pah', 'pahayag', 'rev', 're', 'apoc']],
].map(([number, testament, tl, en, aliases]) => ({
  number,
  testament,
  tl,
  en: number === 61 ? '2 Peter' : en,
  aliases,
}));

export const BOOK_BY_NUMBER = Object.fromEntries(BIBLE_BOOKS.map(b => [b.number, b]));

const normBookKey = s => String(s || '')
  .toLowerCase()
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/^(mga\s+|taga[-\s]?)/i, '')
  .replace(/\btaga[-\s]?/gi, '')
  .replace(/[^a-z0-9]/g, '');

const BOOK_LOOKUP = new Map();
for (const b of BIBLE_BOOKS) {
  const keys = new Set([
    normBookKey(b.tl),
    normBookKey(b.en),
    normBookKey(b.tl.replace(/^(\d+)\s+mga\s+/i, '$1 ')),
    normBookKey(b.tl.replace(/^(\d+)\s+mga\s+taga[-\s]?/i, '$1 ')),
    ...b.aliases.map(normBookKey),
  ]);
  for (const k of keys) if (k) BOOK_LOOKUP.set(k, b);
}

export function findBibleBook(raw = '') {
  const q = normBookKey(raw);
  if (!q) return null;
  if (BOOK_LOOKUP.has(q)) return BOOK_LOOKUP.get(q);
  // Prefix match fallback (requires >= 3 chars)
  if (q.length >= 3) {
    for (const b of BIBLE_BOOKS) {
      const tl = normBookKey(b.tl);
      const en = normBookKey(b.en);
      if (tl.startsWith(q) || en.startsWith(q)) return b;
    }
  }
  return null;
}

/**
 * Parses quick Bible references like:
 * "Juan 3:16", "Jn 3:16-18", "1 Cor 13:4–7", "Awit 23", "1 Juan 4:8", "Roma 8:28"
 */
export function parseBibleRef(input = '') {
  const s = String(input || '').trim().replace(/[–—]/g, '-');
  if (!s) return null;
  const m = s.match(/^([1-3]?\s*[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s.-]*?)\s+(\d+)(?:\s*:\s*(\d+)(?:\s*-\s*(\d+))?)?$/);
  if (!m) return null;
  const book = findBibleBook(m[1]);
  if (!book) return null;
  const chapter = Number(m[2]);
  if (!Number.isInteger(chapter) || chapter < 1) return null;
  const verseStart = m[3] ? Number(m[3]) : null;
  const verseEnd = m[4] ? Number(m[4]) : verseStart;
  if (verseStart != null && verseStart < 1) return null;
  if (verseEnd != null && verseStart != null && verseEnd < verseStart) {
    return { bookNumber: book.number, bookNameTl: book.tl, bookNameEn: book.en, chapter, verseStart: verseEnd, verseEnd: verseStart };
  }
  return { bookNumber: book.number, bookNameTl: book.tl, bookNameEn: book.en, chapter, verseStart, verseEnd };
}

function decodeXmlEntities(str = '') {
  return String(str)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, '&');
}

function parseAttr(attrText = '', name) {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = attrText.match(re);
  return m ? decodeXmlEntities(m[1] ?? m[2] ?? '') : '';
}

/**
 * Parses Tagalog 2012 XML (and compatible <bible><testament><book><chapter><verse> XML files)
 * safely with zero DOM dependency so it runs identically in browsers and Node unit tests.
 */
export function parseBibleXml(rawXml = '') {
  const xml = String(rawXml || '').replace(/^\uFEFF/, '');
  const rootMatch = xml.match(/<bible\b([^>]*)>/i);
  if (!rootMatch) throw new Error('This file does not look like a supported XML Bible (<bible> root tag missing).');
  const attrs = rootMatch[1] || '';
  const name = parseAttr(attrs, 'translation') || parseAttr(attrs, 'name') || 'Imported XML Bible';
  const status = parseAttr(attrs, 'status') || '';

  const chapters = [];
  const bookSet = new Map();
  let totalVerses = 0;

  // Match <book ...>...</book> blocks across optional <testament> wrappers
  const bookRe = /<book\b([^>]*)>([\s\S]*?)<\/book>/gi;
  let bm;
  let seqBook = 0;
  while ((bm = bookRe.exec(xml))) {
    seqBook++;
    const bAttrs = bm[1] || '';
    const bBody = bm[2] || '';
    const num = Number(parseAttr(bAttrs, 'number') || parseAttr(bAttrs, 'id')) || seqBook;
    const canon = BOOK_BY_NUMBER[num];
    const bName = parseAttr(bAttrs, 'name') || canon?.tl || `Book ${num}`;
    const bEn = canon?.en || bName;

    const chRe = /<chapter\b([^>]*)>([\s\S]*?)<\/chapter>/gi;
    let cm;
    let chCount = 0;
    while ((cm = chRe.exec(bBody))) {
      const cAttrs = cm[1] || '';
      const cBody = cm[2] || '';
      const chNum = Number(parseAttr(cAttrs, 'number') || parseAttr(cAttrs, 'id')) || (chCount + 1);
      const verses = [];
      const vRe = /<verse\b([^>]*)>([\s\S]*?)<\/verse>/gi;
      let vm;
      while ((vm = vRe.exec(cBody))) {
        const vNum = Number(parseAttr(vm[1] || '', 'number') || parseAttr(vm[1] || '', 'id')) || (verses.length + 1);
        const text = decodeXmlEntities((vm[2] || '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
        if (text) verses.push({ n: vNum, text });
      }
      if (verses.length) {
        chCount++;
        totalVerses += verses.length;
        chapters.push({ book: num, chapter: chNum, verses });
      }
    }
    if (chCount > 0) {
      bookSet.set(num, { number: num, name: bName, en: bEn, chapters: chCount });
    }
  }

  if (!chapters.length) throw new Error('No chapters or verses were found in this XML file.');
  const books = [...bookSet.values()].sort((a, b) => a.number - b.number);
  return {
    meta: { name, status, bookCount: books.length, chapterCount: chapters.length, verseCount: totalVerses, books },
    chapters,
  };
}

/**
 * Splits a long verse or reading on natural sentence/clause boundaries into crisp OBS lower-third chunks.
 */
export function chunkVerseText(text = '', maxChars = 128) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const pieces = [];
  let rest = clean;
  while (rest.length > maxChars) {
    const win = rest.slice(0, maxChars + 1);
    let cut = -1;
    // Prefer sentence endings, then semicolons/colons/em-dash, then commas, then space
    for (const re of [/[.!?](?=\s)/g, /[;:—–](?=\s|$)/g, /,(?=\s)/g]) {
      let m;
      let best = -1;
      while ((m = re.exec(win))) {
        if (m.index >= Math.floor(maxChars * 0.42)) best = m.index + 1;
      }
      if (best > 0) { cut = best; break; }
    }
    if (cut < 0) {
      cut = win.lastIndexOf(' ');
      if (cut < Math.floor(maxChars * 0.35)) cut = maxChars;
    }
    pieces.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) pieces.push(rest);
  return pieces;
}

/**
 * Builds lower-third & projector slide arrays from selected verses.
 * Returns [{ heading, lines: [chunk], ref, part, total }].
 */
export function buildScriptureSlides(refLabel = '', verses = [], maxChars = 128) {
  const parts = [];
  for (const v of verses || []) {
    const prefix = verses.length > 1 ? `${v.n} ` : '';
    const chunks = chunkVerseText(prefix + v.text, maxChars);
    for (const c of chunks) parts.push({ text: c, verseNum: v.n });
  }
  if (!parts.length) return [];
  return parts.map((p, i) => ({
    heading: refLabel,
    lines: [p.text],
    part: i + 1,
    total: parts.length,
    verseNum: p.verseNum,
  }));
}

/**
 * Safely splits a bilingual line like "Ako'y nagagalak || I am rejoicing"
 */
export function splitBilingualLine(line = '') {
  const s = String(line || '').trim();
  const idx = s.indexOf('||');
  if (idx < 0) return { primary: s, secondary: '' };
  return { primary: s.slice(0, idx).trim(), secondary: s.slice(idx + 2).trim() };
}

/**
 * Classifies a song section heading for color-coded jump buttons (1-9).
 */
export function classifySection(name = '') {
  const raw = String(name || '').trim();
  const l = raw.toLowerCase();
  const num = (raw.match(/(\d+)/) || [])[1] || '';
  if (/^intro|instrumental|interlude|turnaround/.test(l)) return { kind: 'intro', short: 'IN' + num };
  if (/pre[-\s]?chorus/.test(l)) return { kind: 'pre', short: 'PC' + num };
  if (/^chorus|^refrain|^koro/.test(l)) return { kind: 'chorus', short: 'C' + num };
  if (/^bridge|^tulay/.test(l)) return { kind: 'bridge', short: 'B' + num };
  if (/^tag|^vamp|^coda/.test(l)) return { kind: 'tag', short: 'TG' + num };
  if (/^outro|^end/.test(l)) return { kind: 'outro', short: 'OUT' };
  if (/^verse|^talata|^stanza/.test(l)) return { kind: 'verse', short: 'V' + num };
  return { kind: 'verse', short: raw.slice(0, 3).toUpperCase() || 'S' };
}

/**
 * Evenly chunks arranged song sections into readable 2-4 line slides with optional bilingual lines.
 */
export function chunkSectionLines(rawLines = [], maxLines = 4, bilingual = false) {
  const cleaned = rawLines
    .map(l => String(l || '').replace(/\s+/g, ' ').trim())
    .filter(l => /[\p{L}\p{N}]/u.test(l));
  if (!cleaned.length) return [];
  const cap = Math.max(1, Math.min(6, Number(maxLines) || 4));
  const count = Math.ceil(cleaned.length / cap);
  const per = Math.ceil(cleaned.length / count);
  const out = [];
  for (let i = 0; i < cleaned.length; i += per) {
    const slice = cleaned.slice(i, i + per);
    if (bilingual) {
      const pairs = slice.map(splitBilingualLine);
      out.push({ lines: pairs.map(p => p.primary), secondary: pairs.map(p => p.secondary) });
    } else {
      out.push({ lines: slice.map(l => splitBilingualLine(l).primary), secondary: [] });
    }
  }
  return out;
}

export function formatCountdown(remainingMs = 0) {
  const totalSec = Math.max(0, Math.ceil((Number(remainingMs) || 0) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function makeBroadcastState(patch = {}, prev = null) {
  const base = prev || {
    kind: 'blank',
    mode: 'logo',
    heading: '',
    lines: [],
    secondary: [],
    footer: '',
    part: 0,
    total: 0,
    pdfKey: '',
    countdownTo: 0,
    countdownLabel: 'Worship starts in',
    bg: 'midnight',
    bgImage: '',
    obsMode: 'lower',
    itemId: '',
    slideIdx: 0,
    updatedAt: 0,
    seq: 0,
  };
  const nextKind = patch.kind ?? base.kind;
  const nextMode = patch.mode ?? (prev ? base.mode : (nextKind === 'blank' ? 'logo' : 'normal'));
  return {
    ...base,
    ...patch,
    kind: nextKind,
    mode: nextMode,
    updatedAt: Date.now(),
    seq: (Number(base.seq) || 0) + 1,
  };
}
