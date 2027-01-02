// Pure helpers for the Worship Tech Booth, XML Bible Reader, OBS Lower-Third Chunker,
// Bilingual Lyrics, Section Jump Grid, and Broadcast State.
// Zero DOM or Preact dependencies so everything can be unit-tested directly in Node.

export const BACKGROUNDS = [
  { id: 'midnight', label: 'Midnight Blue', type: 'motion', css: 'radial-gradient(circle at 20% 20%, #1d4e78 0%, #0f1f33 55%, #070d16 100%)' },
  { id: 'cross-still', label: 'Cross Sanctuary', type: 'still', css: 'radial-gradient(circle at 50% 35%, rgba(255,229,154,.22) 0%, transparent 45%), linear-gradient(180deg, #163954 0%, #0c1d2b 65%, #071018 100%)', motif: 'cross' },
  { id: 'dawn',     label: 'Warm Dawn',     type: 'motion', css: 'radial-gradient(circle at 75% 25%, #8a5630 0%, #3a2433 55%, #12101a 100%)' },
  { id: 'forest',   label: 'Deep Forest',   type: 'motion', css: 'radial-gradient(circle at 30% 75%, #1e5445 0%, #0e2926 55%, #071212 100%)' },
  { id: 'gold',     label: 'Sanctuary Gold',type: 'motion', css: 'radial-gradient(circle at 60% 20%, #7d6220 0%, #2f2a1f 58%, #0f0e0b 100%)' },
  { id: 'royal',    label: 'Royal Slate',   type: 'still',  css: 'radial-gradient(circle at 80% 70%, #31416e 0%, #161f38 55%, #090d18 100%)' },
  { id: 'black',    label: 'Solid Black',   type: 'solid',  css: '#000000' },
  { id: 'green',    label: 'Chroma Green',  type: 'solid',  css: '#00b140' },
];

export const SERVICE_MACROS = [
  ['pre', 'Pre-service'],
  ['worship', 'Worship'],
  ['sermon', 'Sermon'],
  ['closing', 'Closing'],
];

export const PINNED_VERSE_PRESETS = [
  { id: 'pin-offering', label: 'Offering', ref: '2 Mga Taga-Corinto 9:7' },
  { id: 'pin-benediction', label: 'Benediction', ref: 'Mga Bilang 6:24-26' },
  { id: 'pin-communion', label: 'Communion', ref: '1 Mga Taga-Corinto 11:23-26' },
];

export function buildServiceTemplate(setItems = [], now = Date.now()) {
  const mk = (id, kind, title, extra = {}) => ({ id, kind, title, ...extra });
  return [
    mk('tpl-cd', 'countdown', 'Worship starts in', { phase: 'pre', subtitle: 'Jesus the Living Bread Church', countdownTo: now + 5 * 60e3 }),
    mk('tpl-welcome', 'announcement', 'Welcome to Worship', { phase: 'pre', body: 'We are glad you are here!\nPlease silence your phones.', footer: 'Jesus the Living Bread Church' }),
    ...setItems.map(it => ({ ...it, phase: 'worship' })),
    mk('tpl-tithes', 'announcement', 'Opening Prayer & Tithes', { phase: 'worship', body: 'Giving cheerfully unto the Lord', footer: '2 Mga Taga-Corinto 9:7' }),
    mk('tpl-sermon-ppt', 'ppt_handoff', 'Sermon (PPT / Canva Handoff)', { phase: 'sermon' }),
    mk('tpl-ann', 'announcement', 'Church Announcements', { phase: 'closing', body: 'Midweek Prayer — Wednesday 7:00 PM\nYouth Fellowship — Saturday 4:00 PM', footer: 'Jesus the Living Bread Church' }),
    mk('tpl-close', 'announcement', 'Closing & Benediction', { phase: 'closing', body: 'Go in the peace and grace of our Lord Jesus Christ.', footer: 'Mga Bilang 6:24-26' }),
  ];
}

export function findMacroTargetIndex(ros = [], macro = 'pre') {
  if (!Array.isArray(ros) || !ros.length) return -1;
  const byPhase = ros.findIndex(item => item.phase === macro);
  if (byPhase >= 0) return byPhase;
  if (macro === 'pre') return ros.findIndex(i => i.kind === 'countdown' || /welcome/i.test(i.title || ''));
  if (macro === 'worship') return ros.findIndex(i => i.kind === 'song');
  if (macro === 'sermon') return ros.findIndex(i => i.kind === 'ppt_handoff' || i.kind === 'pdf' || /sermon|reading|message/i.test(i.title || ''));
  if (macro === 'closing') {
    const rev = [...ros].reverse().findIndex(i => i.kind === 'announcement' || /closing|benediction|announcement/i.test(i.title || ''));
    return rev >= 0 ? ros.length - 1 - rev : ros.length - 1;
  }
  return 0;
}

export const STAGE_CUES = ['Repeat', 'Bridge', 'Tag', 'Hold', 'Soft', 'All In'];
export const WHISPER_PRESETS = ['1 more chorus', 'Skip bridge', 'Go to tag', 'Hold on pad', 'Mic 2 low battery', 'Pastor ready'];
export const STAGE_WHISPER_PRESETS = ['Next slide', 'Hold slide', 'Monitor louder', 'Monitor softer', 'Mic check', 'Ready to start'];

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
 * Extracts verses in [verseStart..verseEnd], skipping/bridging empty merged XML <verse> tags
 * so blank placeholder verses never flash as empty slides.
 */
export function extractBibleRange(chapterData, verseStart = null, verseEnd = null) {
  const raw = Array.isArray(chapterData?.verses) ? chapterData.verses : [];
  const nonEmpty = raw
    .map(v => ({ n: Number(v?.n), text: String(v?.text || '').replace(/\s+/g, ' ').trim() }))
    .filter(v => Number.isFinite(v.n) && v.n > 0 && v.text.length > 0);
  if (!nonEmpty.length) return [];
  if (verseStart == null) return nonEmpty.slice(0, 6);
  const a = Math.min(Number(verseStart), Number(verseEnd ?? verseStart));
  const b = Math.max(Number(verseStart), Number(verseEnd ?? verseStart));
  return nonEmpty.filter(v => v.n >= a && v.n <= b);
}

/**
 * Wraps a verse or line into at most 2 crisp lines for OBS lower-thirds.
 */
export function wrapObsLowerThird(text = '', maxLineChars = 54) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxLineChars) return [clean];
  const mid = Math.floor(clean.length / 2);
  let cut = clean.lastIndexOf(' ', mid + 8);
  if (cut < Math.floor(clean.length * 0.28)) cut = clean.indexOf(' ', mid);
  if (cut < 0) return [clean];
  return [clean.slice(0, cut).trim(), clean.slice(cut).trim()].filter(Boolean);
}

/**
 * Builds scripture slides with optional dual-version support ('tl' | 'en' | 'bilingual').
 * Defaults to wholeVerse=true so each full verse fits on one slide via auto-fit typography.
 */
export function buildDualScriptureSlides(refLabel = '', primaryVerses = [], secondaryVerses = [], langMode = 'tl', maxChars = 150, wholeVerse = true) {
  const secMap = new Map((secondaryVerses || []).map(v => [Number(v.n), String(v.text || '').trim()]));
  const chosenPrimary = langMode === 'en' && secondaryVerses?.length ? secondaryVerses : primaryVerses;
  const parts = [];
  for (const v of chosenPrimary || []) {
    const clean = String(v?.text || '').replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const prefix = chosenPrimary.length > 1 ? `${v.n} ` : '';
    const chunks = wholeVerse ? [prefix + clean] : chunkVerseText(prefix + clean, maxChars);
    const secText = langMode === 'bilingual' ? (secMap.get(Number(v.n)) || '') : '';
    for (let ci = 0; ci < chunks.length; ci++) {
      parts.push({
        text: chunks[ci],
        secondaryText: ci === 0 ? secText : '',
        verseNum: v.n,
      });
    }
  }
  if (!parts.length) return [];
  return parts.map((p, i) => ({
    heading: refLabel,
    lines: [p.text],
    secondary: p.secondaryText ? [p.secondaryText] : [],
    part: i + 1,
    total: parts.length,
    verseNum: p.verseNum,
    kind: 'scripture',
  }));
}

export function buildScriptureSlides(refLabel = '', verses = [], maxChars = 128, wholeVerse = false) {
  return buildDualScriptureSlides(refLabel, verses, [], 'tl', maxChars, wholeVerse).map(({ kind: _k, secondary: _s, ...s }) => s);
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
    .map(l => {
      const s = String(l || '').trim();
      if (!s) return '';
      if (s.includes('||')) {
        const { primary, secondary } = splitBilingualLine(s);
        const cp = cleanChordTokens(primary);
        const cs = cleanChordTokens(secondary);
        if (!cp) return '';
        return cs ? `${cp} || ${cs}` : cp;
      }
      return cleanChordTokens(s);
    })
    .filter(l => /[\p{L}]/u.test(l));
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

function cleanChordTokens(raw = '') {
  // Keep booth-utils self-contained (zero music.js dependency cycle); match standard chord/cue shapes cleanly.
  const isTok = x => /^(?:[A-G][#b]?(?:maj|min|dim|aug|sus|add|omit|no|alt|m|M|°|ø|\+|-|Δ|[#b]?\d+|[(),])*(?:\/[A-G][#b]?(?:m(?!aj)|min|dim|aug|\d)?)?|[()[\]|{}]+|\|\||%|[-–—]+|->|x\d+|\(?x?\d+x?\)?|N\.?C\.?|\/|~|\.+|,|;|:)$/i.test(String(x || '').replace(/^[[(|,–—-]+|[\])|,.;:–—-]+$/g, '')) || /^[()[\]|{}]+$|^[-–—]+$|^N\.?C\.?$/i.test(String(x || ''));
  const hasRealChord = s => s.split(/\s+/).some(t => /^[A-G][#b]?(?:maj|min|dim|aug|sus|add|omit|no|alt|m|M|°|ø|\+|-|Δ|[#b]?\d+)*(?:\/[A-G][#b]?(?:m(?!aj)|min|dim|aug|\d)?)?$/.test(String(t).replace(/^[[(|,–—-]+|[\])|,.;:–—-]+$/g, '')));
  const isChLine = s => { const ts = s.trim().split(/\s+/).filter(Boolean); return ts.length > 0 && hasRealChord(s) && ts.every(isTok); };
  const cueRe = /^(?:(?:verse|chorus|pre-?chorus|post-?chorus|bridge|intro|introduction|outro|tag|interlude|instrumental|refrain|ending|turnaround|vamp|coda|koro|talata)(?:\s*(?:\d+|[ivx]{1,4}))?\s*[-:–]+\s*)?(?:\*{0,2}(?:full\s*band|bass\s*only|drums?\s*(?:only|in|out)|keys?\s*only|piano\s*only|guitar\s*only|acoustic\s*only|vocals?\s*only|all\s*in|build(?:\s*up)?|bring\s*it\s*down|instr(?:umental)?|repeat\s*(?:\d+x|x?\d+)|\(?\s*(?:x\s?\d+|\d+\s?x)\s*\)?)\*{0,2}|@(?:guitar|piano|keys|bass|drums|others?|all)\s*:.*)$/i;
  let s = String(raw || '').replace(/♯/g, '#').replace(/♭/g, 'b').trim();
  if (!s || isChLine(s) || cueRe.test(s)) return '';
  s = s.replace(/\[([^\]]+)\]/g, (m, inner) => (isChLine(inner) ? '' : m));
  s = s.replace(/\(([^)]+)\)/g, (m, inner) => (isChLine(inner) ? '' : m));
  s = s.replace(/\(\s*([A-G][#b]?[^\s)]*(?:\s*[-–—,/]\s*[A-G][#b]?[^\s)]*)*)\s*$/, (m, inner) => (isChLine(inner) ? '' : m));
  s = s.replace(/^\s*(?:[-–—]+\s*)?([A-G][#b]?[^\s)]*(?:\s*[-–—,/]\s*[A-G][#b]?[^\s)]*)*)\s*\)/, (m, inner) => (isChLine(inner) ? '' : m));
  s = s.replace(/\s+/g, ' ').trim();
  if (!s || isChLine(s) || cueRe.test(s)) return '';
  return s;
}

export function songSlidesFromChart(item = {}, maxLines = 4, bilingual = false) {
  const secRe = /^\s*(?:\[([^\]]+)\]|((?:verse|chorus|pre-?chorus|post-?chorus|bridge|intro|introduction|outro|tag|interlude|instrumental|refrain|ending|turnaround|vamp|coda|koro|talata)(?:\s*(?:\d+|[ivx]{1,4}|[ab]))?)\s*(?:[-:–]+\s*(.*))?)\s*$/i;
  const rawLines = String(item?.chart || '').replace(/\r/g, '').split('\n');
  const parsedSections = [];
  let cur = null;
  for (const line of rawLines) {
    const t = line.trim();
    const hm = secRe.exec(t);
    if (hm) {
      const name = (hm[1] || hm[2] || '').trim();
      const isBracketHeading = hm[1] && /^(?:verse|chorus|pre-?chorus|post-?chorus|bridge|intro|introduction|outro|tag|interlude|instrumental|refrain|ending|turnaround|vamp|coda|koro|talata)/i.test(hm[1].trim());
      if (hm[2] || isBracketHeading) {
        cur = { name: name || 'Section', lines: [] };
        parsedSections.push(cur);
        if (hm[3] && hm[3].trim()) cur.lines.push(hm[3].trim());
        continue;
      }
    }
    if (!cur) { cur = { name: 'Start', lines: [] }; parsedSections.push(cur); }
    cur.lines.push(line);
  }
  const order = Array.isArray(item?.order) && item.order.length ? item.order.filter(i => parsedSections[i]) : null;
  const arranged = order ? order.map(i => parsedSections[i]) : parsedSections;
  const sections = [];
  const slides = [];
  arranged.forEach((sec, si) => {
    const info = classifySection(sec.name);
    const chunks = chunkSectionLines(sec.lines, maxLines, bilingual);
    const firstSlideIdx = slides.length;
    for (const c of chunks) {
      slides.push({
        secIdx: si,
        secName: sec.name,
        kind: info.kind,
        lines: c.lines,
        secondary: c.secondary,
      });
    }
    if (chunks.length) {
      sections.push({ idx: si, name: sec.name, short: info.short, kind: info.kind, firstSlideIdx, count: chunks.length });
    }
  });
  return { sections, slides };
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
    obsLayer: 'follow', // 'follow' | 'hidden' | 'upnext' | 'sermon'
    obsUpNext: '',
    sermon: { speaker: '', title: '', text: '' },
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

/**
 * Transitions a staged Preview state into Program (Live) cleanly, stripping any whisper fields.
 */
export function stageSlideToLive(previewState = {}, prevLive = null, overrides = {}) {
  const { whisper: _w, whisperStamp: _ws, whisperFrom: _wf, memberWhisper: _mw, memberWhisperStamp: _mws, memberWhisperFrom: _mwf, ...safePreview } = previewState || {};
  return makeBroadcastState({
    ...safePreview,
    ...overrides,
    mode: overrides.mode ?? safePreview.mode ?? 'normal',
  }, prevLive);
}

/**
 * Creates a portable offline Service Pack (.json) payload.
 */
export function exportServicePack({ title = 'Sunday Service', date = '', items = [], bibleReadings = [], announcements = [], countdownPreset = 5, bg = 'midnight', obsMode = 'lower', sermon = null } = {}) {
  return {
    app: 'lbw-service-pack',
    version: 1,
    exportedAt: Date.now(),
    title: String(title || 'Sunday Service').slice(0, 120),
    date: String(date || ''),
    countdownPreset: Math.max(1, Math.min(120, Number(countdownPreset) || 5)),
    bg: String(bg || 'midnight'),
    obsMode: obsMode === 'full' ? 'full' : 'lower',
    sermon: sermon && typeof sermon === 'object' ? {
      speaker: String(sermon.speaker || '').slice(0, 120),
      title: String(sermon.title || '').slice(0, 160),
      text: String(sermon.text || '').slice(0, 120),
    } : { speaker: '', title: '', text: '' },
    bibleReadings: Array.isArray(bibleReadings) ? bibleReadings.slice(0, 40).map(r => String(r || '').trim()).filter(Boolean) : [],
    announcements: Array.isArray(announcements) ? announcements.slice(0, 20) : [],
    items: Array.isArray(items) ? items.slice(0, 80).map(it => ({
      id: String(it.id || ''),
      kind: String(it.kind || 'announcement'),
      title: String(it.title || 'Item').slice(0, 160),
      ...(it.phase ? { phase: String(it.phase) } : {}),
      ...(it.artist ? { artist: String(it.artist) } : {}),
      ...(it.key ? { key: String(it.key) } : {}),
      ...(it.chart ? { chart: String(it.chart) } : {}),
      ...(Array.isArray(it.order) ? { order: it.order } : {}),
      ...(it.songId ? { songId: String(it.songId) } : {}),
      ...(it.body != null ? { body: String(it.body) } : {}),
      ...(it.footer != null ? { footer: String(it.footer) } : {}),
      ...(it.subtitle != null ? { subtitle: String(it.subtitle) } : {}),
      ...(Array.isArray(it.verses) ? { verses: it.verses } : {}),
      ...(Array.isArray(it.slides) ? { slides: it.slides } : {}),
    })) : [],
  };
}

const ALLOWED_PACK_KINDS = new Set(['song', 'scripture', 'announcement', 'countdown', 'ppt_handoff', 'pdf', 'blank']);
export function validateServicePack(raw) {
  if (!raw || typeof raw !== 'object' || raw.app !== 'lbw-service-pack') {
    return { ok: false, error: 'Not a valid Living Bread Worship Service Pack (.json).' };
  }
  const items = Array.isArray(raw.items)
    ? raw.items.filter(it => it && typeof it === 'object' && ALLOWED_PACK_KINDS.has(it.kind) && String(it.title || '').trim())
    : [];
  const bibleReadings = Array.isArray(raw.bibleReadings)
    ? raw.bibleReadings.map(r => String(r || '').trim()).filter(Boolean).slice(0, 40)
    : [];
  const announcements = Array.isArray(raw.announcements)
    ? raw.announcements.filter(a => a && typeof a === 'object' && String(a.title || a.body || '').trim()).slice(0, 20)
    : [];
  return {
    ok: true,
    pack: {
      title: String(raw.title || 'Imported Service Pack').slice(0, 120),
      date: String(raw.date || ''),
      countdownPreset: Math.max(1, Math.min(120, Number(raw.countdownPreset) || 5)),
      bg: BACKGROUNDS.some(b => b.id === raw.bg) ? raw.bg : 'midnight',
      obsMode: raw.obsMode === 'full' ? 'full' : 'lower',
      sermon: raw.sermon && typeof raw.sermon === 'object' ? {
        speaker: String(raw.sermon.speaker || '').slice(0, 120),
        title: String(raw.sermon.title || '').slice(0, 160),
        text: String(raw.sermon.text || '').slice(0, 120),
      } : { speaker: '', title: '', text: '' },
      bibleReadings,
      announcements,
      items,
    },
  };
}
