// Local IndexedDB storage for imported XML Bibles, exported PDF slide decks, and Booth Run-of-Show.
// Zero cloud upload for copyrighted Bibles or heavy slide images — everything runs 100% offline.
import { files } from './ui.jsx';
import { parseBibleXml } from './booth-utils.js';

/* ---------- XML Bible Storage ---------- */
export async function listBibles() {
  const all = await files('bibles', s => s.getAll()).catch(() => []);
  return (all || []).sort((a, b) => (b.importedAt || 0) - (a.importedAt || 0));
}

export async function importBibleXml(file, onProgress) {
  onProgress?.('Reading XML file…', 0.1);
  const raw = await file.text();
  onProgress?.('Parsing books and verses…', 0.35);
  const { meta, chapters } = parseBibleXml(raw);
  const id = 'xml-' + Date.now().toString(36);
  const record = { id, ...meta, filename: file.name || 'bible.xml', importedAt: Date.now() };
  onProgress?.(`Saving ${meta.verseCount.toLocaleString()} verses locally…`, 0.55);

  // Batch chapter writes so IndexedDB stays fast and responsive
  const CHUNK = 120;
  for (let i = 0; i < chapters.length; i += CHUNK) {
    const slice = chapters.slice(i, i + CHUNK);
    await files('bible_chapters', s => {
      let last;
      for (const ch of slice) {
        last = s.put({ id: `${id}:${ch.book}:${ch.chapter}`, bibleId: id, ...ch });
      }
      return last;
    }, true);
    onProgress?.(
      `Saving chapters (${Math.min(i + slice.length, chapters.length)} / ${chapters.length})…`,
      0.55 + 0.42 * (Math.min(i + slice.length, chapters.length) / chapters.length),
    );
  }
  await files('bibles', s => s.put(record), true);
  onProgress?.('Ready!', 1);
  return record;
}

export async function getBibleChapter(bibleId, book, chapter) {
  if (!bibleId || !book || !chapter) return null;
  return files('bible_chapters', s => s.get(`${bibleId}:${book}:${chapter}`)).catch(() => null);
}

export async function searchBibleVerses(bible, query, limit = 25) {
  const q = String(query || '').trim().toLowerCase();
  if (!bible?.id || q.length < 3) return [];
  const all = await files('bible_chapters', s => s.getAll()).catch(() => []);
  const bookMap = Object.fromEntries((bible.books || []).map(b => [b.number, b]));
  const hits = [];
  for (const ch of all || []) {
    if (ch.bibleId !== bible.id) continue;
    for (const v of ch.verses || []) {
      if (v.text.toLowerCase().includes(q)) {
        const bName = bookMap[ch.book]?.name || `Book ${ch.book}`;
        hits.push({
          book: ch.book,
          bookName: bName,
          chapter: ch.chapter,
          n: v.n,
          text: v.text,
          ref: `${bName} ${ch.chapter}:${v.n}`,
        });
        if (hits.length >= limit) return hits;
      }
    }
  }
  return hits;
}

export async function deleteBible(bibleId) {
  const all = await files('bible_chapters', s => s.getAll()).catch(() => []);
  const mine = (all || []).filter(c => c.bibleId === bibleId);
  const CHUNK = 150;
  for (let i = 0; i < mine.length; i += CHUNK) {
    const slice = mine.slice(i, i + CHUNK);
    await files('bible_chapters', s => {
      let last;
      for (const c of slice) last = s.delete(c.id);
      return last;
    }, true);
  }
  await files('bibles', s => s.delete(bibleId), true);
}

/* ---------- Exported PDF Slide Decks (rendered locally with bundled PDF.js) ---------- */
export async function listPdfDecks() {
  const all = await files('pdf_decks', s => s.getAll()).catch(() => []);
  return (all || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

export async function importPdfDeck(file, onProgress) {
  onProgress?.('Opening PDF…', 0.05);
  const data = await file.arrayBuffer();
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data }).promise;
  const pageCount = Math.min(doc.numPages, 120);
  const id = 'pdf-' + Date.now().toString(36);
  const title = (file.name || 'Presentation').replace(/\.pdf$/i, '').trim() || 'PDF Deck';

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const pages = [];

  for (let p = 1; p <= pageCount; p++) {
    const page = await doc.getPage(p);
    const vp0 = page.getViewport({ scale: 1 });
    const scale = Math.min(1.8, 1280 / Math.max(vp0.width, 1));
    const vp = page.getViewport({ scale });
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const blob = await new Promise(ok => canvas.toBlob(ok, 'image/jpeg', 0.84));
    const key = `${id}:${p}`;
    await files('pdf_pages', s => s.put({ id: key, deckId: id, page: p, blob, w: canvas.width, h: canvas.height }), true);
    pages.push({ page: p, key });
    onProgress?.(`Rendering slide ${p} of ${pageCount}…`, 0.1 + 0.88 * (p / pageCount));
  }

  const deck = { id, title, pageCount, pages, createdAt: Date.now() };
  await files('pdf_decks', s => s.put(deck), true);
  onProgress?.('Done!', 1);
  return deck;
}

export async function getPdfPageDataUrl(key) {
  if (!key) return '';
  const rec = await files('pdf_pages', s => s.get(key)).catch(() => null);
  if (!rec?.blob) return '';
  return new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result || ''));
    r.onerror = () => no(r.error);
    r.readAsDataURL(rec.blob);
  });
}

export async function deletePdfDeck(deck) {
  if (!deck?.id) return;
  for (const p of deck.pages || []) {
    await files('pdf_pages', s => s.delete(p.key), true).catch(() => {});
  }
  await files('pdf_decks', s => s.delete(deck.id), true).catch(() => {});
}

/* ---------- Booth Run-of-Show Persistence ---------- */
const PREFS_ID = '__global_prefs__';

export const DEFAULT_ANNOUNCEMENTS = [
  { id: 'preset-welcome', title: 'Welcome to Jesus the Living Bread Church', body: 'We are glad you are worshipping with us today!\nPlease silence phones during the Word.', footer: 'Jesus the Living Bread Church' },
  { id: 'preset-offering', title: 'Tithes & Offering', body: 'Each of you should give what you have decided in your heart to give,\nnot reluctantly or under compulsion, for God loves a cheerful giver.\n2 Corinthians 9:7', footer: 'Jesus the Living Bread Church' },
  { id: 'preset-midweek', title: 'Midweek Prayer Meeting', body: 'Every Wednesday · 7:00 PM – 9:00 PM\nCome join us for worship, prayer, and the Word.', footer: 'Jesus the Living Bread Church' },
  { id: 'preset-youth', title: 'Sunday Worship Service', body: 'Every Sunday · 9:30 AM – 11:30 AM\nInvite your family and friends next week!', footer: 'Jesus the Living Bread Church' },
  { id: 'preset-closing', title: 'God Bless You!', body: 'May the grace of the Lord Jesus Christ be with you all.\nHave a blessed week ahead!', footer: 'Jesus the Living Bread Church' },
];

export async function loadRunOfShow(setId) {
  return files('booth_sets', s => s.get(setId)).catch(() => null);
}

export async function saveRunOfShow(setId, data) {
  return files('booth_sets', s => s.put({ id: setId, ...data, updatedAt: Date.now() }), true).catch(() => {});
}

export async function loadBoothPrefs() {
  const rec = await files('booth_sets', s => s.get(PREFS_ID)).catch(() => null);
  return {
    recentVerses: Array.isArray(rec?.recentVerses) ? rec.recentVerses : [],
    pinnedVerses: Array.isArray(rec?.pinnedVerses) ? rec.pinnedVerses : [],
    readingQueue: Array.isArray(rec?.readingQueue) ? rec.readingQueue : [],
    customBgDataUrl: typeof rec?.customBgDataUrl === 'string' ? rec.customBgDataUrl : '',
    lastSetup: rec?.lastSetup && typeof rec.lastSetup === 'object' ? rec.lastSetup : null,
    showOperatorClock: rec?.showOperatorClock === true,
    wholeVerseSlides: rec?.wholeVerseSlides !== false,
    defaultAnnounceFooter: typeof rec?.defaultAnnounceFooter === 'string' && rec.defaultAnnounceFooter.trim() ? rec.defaultAnnounceFooter : 'Jesus the Living Bread Church',
    savedAnnouncements: Array.isArray(rec?.savedAnnouncements) && rec.savedAnnouncements.length ? rec.savedAnnouncements : DEFAULT_ANNOUNCEMENTS,
  };
}

export async function saveBoothPrefs(patch = {}) {
  const cur = await loadBoothPrefs();
  return files('booth_sets', s => s.put({ id: PREFS_ID, ...cur, ...patch, updatedAt: Date.now() }), true).catch(() => {});
}

export async function listBoothSets(excludeId = '') {
  const all = await files('booth_sets', s => s.getAll()).catch(() => []);
  return (all || [])
    .filter(r => r?.id && r.id !== PREFS_ID && r.id !== excludeId && Array.isArray(r.items) && r.items.length > 0)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}
