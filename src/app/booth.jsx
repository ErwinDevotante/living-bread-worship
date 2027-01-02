// Dedicated Dark Broadcast Tech Booth Console (/booth/:setlistId)
// Controls zero-UI HDMI Projector (/show), transparent OBS lower-third (/obs),
// Phone QR Remote (/remote), offline XML Bible Reader, PDF Slide Decks, Countdowns,
// Announcements, PowerPoint Handoff cues, Silent Stage Whispers, and Bilingual stacked lyrics.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as M from './music.js';
import { arrange } from './flow.js';
import { useSet } from './pins.js';
import { isLocal } from './store.js';
import { QR } from './extras.jsx';
import { Icon, Link, Loading, Modal, go, toast, useDoc, useList, user } from './ui.jsx';
import { SlideCanvas } from './booth-display.jsx';
import {
  BACKGROUNDS,
  WHISPER_PRESETS,
  buildScriptureSlides,
  chunkSectionLines,
  classifySection,
  makeBroadcastState,
  parseBibleRef,
} from './booth-utils.js';
import {
  getScreenInfo,
  isProjectorOpen,
  launchProjectorWindow,
  promptDesktopInstall,
  publishBoothState,
  requestDisplayDetails,
  sendStageWhisper,
  subscribeBoothChannel,
  subscribeInstallReady,
  subscribeLocalRelay,
} from './booth-sync.js';
import {
  deleteBible,
  deletePdfDeck,
  getBibleChapter,
  getPdfPageDataUrl,
  importBibleXml,
  importPdfDeck,
  listBibles,
  listPdfDecks,
  loadRunOfShow,
  saveRunOfShow,
  searchBibleVerses,
} from './booth-store.js';

const uid = () => Math.random().toString(36).slice(2, 9);
const PIN_STORE = id => `livingbread:boothpin:${id}`;
const getOrCreatePin = id => {
  let p = localStorage.getItem(PIN_STORE(id));
  if (!p) {
    p = String(Math.floor(1000 + Math.random() * 9000));
    localStorage.setItem(PIN_STORE(id), p);
  }
  return p;
};

function buildSongSectionData(item, maxLines = 4, bilingual = false) {
  const chart = arrange(M.parseChart(item?.chart || ''), item?.order);
  const sections = [];
  const slides = [];
  chart.sections.forEach((sec, si) => {
    const info = classifySection(sec.name);
    const rawLines = (sec.lines || []).filter(l => !l.cue).map(l => (l.segs || []).map(g => g.text).join(''));
    const chunks = chunkSectionLines(rawLines, maxLines, bilingual);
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

export function BoothPage({ id }) {
  const u = user.use();
  const setlists = useList('setlists', u ? { limit: 20 } : null);
  const { set } = useSet(id);
  const allSongs = useList('songs', u ? { limit: 400 } : { where: [['public', '==', true]], limit: 300 });
  const cloudLive = useDoc(!isLocal && u ? `live/${id}` : null);

  // Run-of-show queue (songs + verses + announcements + countdown + pdf + ppt_handoff)
  const [ros, setRos] = useState([]);
  const [rosLoaded, setRosLoaded] = useState(false);
  const [selId, setSelId] = useState('');
  const [slideIdx, setSlideIdx] = useState(0);

  if (!id) {
    return (
      <div class="lbw-booth-home">
        <header class="lbw-home-header">
          <div>
            <Link to="/" class="btn ghost"><Icon n="arrow-left" /> Exit to App</Link>
            <h1>Tech Booth Broadcast Console</h1>
            <p>Control live sanctuary displays, projector, OBS lower-thirds, remote lyrics, and companion audio streams.</p>
          </div>
          <div class="lbw-home-actions">
            <Link to="/booth/global-free" class="btn primary big"><Icon n="monitor" /> Open Free Blank Slate</Link>
          </div>
        </header>

        <div class="lbw-home-grid">
          <div class="lbw-home-card">
            <h3>Select a Setlist to Control</h3>
            <p>Choose an upcoming or past worship lineup to run lyrics, scripture, announcements, and countdowns.</p>
            {setlists?.length ? (
              <div class="lbw-setlist-picker-list">
                {setlists.map(s => (
                  <div key={s.id} class="lbw-pick-item">
                    <div>
                      <strong>{s.title || 'Worship Service Lineup'}</strong>
                      <small>{s.date ? new Date(s.date).toLocaleDateString() : ''} · {s.items?.length || 0} items</small>
                    </div>
                    <Link to={`/booth/${s.id}`} class="btn primary">Launch Booth</Link>
                  </div>
                ))}
              </div>
            ) : (
              <p class="quiet">No setlists found. Create one in Setlists or launch a blank session.</p>
            )}
          </div>

          <div class="lbw-home-card">
            <h3>Quick Launch Tools</h3>
            <div class="lbw-quick-tiles">
              <button type="button" class="lbw-tile" onClick={() => go('/booth/countdown-default')}>
                <Icon n="clock" />
                <strong>Countdown Timer</strong>
                <small>Preset service start countdown</small>
              </button>
              <button type="button" class="lbw-tile" onClick={() => go('/booth/bible-default')}>
                <Icon n="book" />
                <strong>Scripture Reader</strong>
                <small>Tagalog/English Bible chapters</small>
              </button>
              <button type="button" class="lbw-tile" onClick={() => go('/booth/announce-default')}>
                <Icon n="megaphone" />
                <strong>Announcements</strong>
                <small>Midweek & youth schedules</small>
              </button>
              <button type="button" class="lbw-tile" onClick={() => go('/booth/pdf-default')}>
                <Icon n="file-text" />
                <strong>PDF Slide Deck</strong>
                <small>Import presentation slides</small>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Output settings
  const [mode, setMode] = useState('normal'); // normal | clear_text | black | logo
  const [linesPerSlide, setLinesPerSlide] = useState(() => Number(localStorage.getItem('livingbread:booth:lines') || 3));
  const [bilingual, setBilingual] = useState(() => localStorage.getItem('livingbread:booth:bilingual') === '1');
  const [obsMode, setObsMode] = useState(() => localStorage.getItem('livingbread:booth:obs') || 'lower');
  const [bg, setBg] = useState(() => localStorage.getItem('livingbread:booth:bg') || 'midnight');
  const [bgImage, setBgImage] = useState('');
  const [autoLaunch, setAutoLaunch] = useState(() => localStorage.getItem('livingbread:booth:autolaunch') === '1');

  // Left workspace tabs & modals
  const [leftTab, setLeftTab] = useState('queue'); // queue | songs | scripture | pdf | bg
  const [songQ, setSongQ] = useState('');
  const [quickRef, setQuickRef] = useState('');
  const [quickErr, setQuickErr] = useState('');
  const quickRefInput = useRef();

  const [addModal, setAddModal] = useState(null); // null | 'announce' | 'countdown' | 'ppt'
  const [whisperText, setWhisperText] = useState('');
  const [sentWhisper, setSentWhisper] = useState('');
  const [memberWhisper, setMemberWhisper] = useState(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [remotePin] = useState(() => getOrCreatePin(id));

  // Display / PWA desktop install state
  const [installReady, setInstallReady] = useState(false);
  const [screenInfo, setScreenInfo] = useState({ supported: false, isExtended: false, permission: 'prompt', screens: [], external: null });
  const [projOpen, setProjOpen] = useState(() => isProjectorOpen());

  // Soft stage hint & incoming whisper (decoupled from booth slides!)
  const [stageCue, setStageCue] = useState(null);
  const [stageSongHint, setStageSongHint] = useState(null);
  const lastRemoteCmd = useRef(0);
  const lastMemberWhisper = useRef(0);

  // Local XML Bible state
  const [bibles, setBibles] = useState([]);
  const [bibleId, setBibleId] = useState('');
  const [bibleBusy, setBibleBusy] = useState('');
  const [bibleProg, setBibleProg] = useState(0);
  const [bookNum, setBookNum] = useState(43); // Juan / John
  const [chapNum, setChapNum] = useState(3);
  const [chapterData, setChapterData] = useState(null);
  const [verseStart, setVerseStart] = useState(16);
  const [verseEnd, setVerseEnd] = useState(16);
  const [bibleSearchQ, setBibleSearchQ] = useState('');
  const [bibleHits, setBibleHits] = useState([]);

  // Local PDF deck state
  const [pdfDecks, setPdfDecks] = useState([]);
  const [pdfBusy, setPdfBusy] = useState('');
  const [pdfProg, setPdfProg] = useState(0);
  const [pdfThumbs, setPdfThumbs] = useState({});

  const seqRef = useRef(0);
  const prevStateRef = useRef(null);
  const autoLaunchedRef = useRef(false);

  // Load initial libraries & run-of-show
  useEffect(() => {
    let alive = true;
    let screenDet = null;
    const onScreenChange = () => getScreenInfo().then(inf => { if (alive) setScreenInfo(inf); });
    listBibles().then(l => {
      if (!alive) return;
      setBibles(l);
      if (l.length && !bibleId) setBibleId(l[0].id);
    });
    listPdfDecks().then(l => { if (alive) setPdfDecks(l); });
    const offInstall = subscribeInstallReady(setInstallReady);
    getScreenInfo().then(info => {
      if (!alive) return;
      setScreenInfo(info);
      if (info.details) {
        screenDet = info.details;
        screenDet.addEventListener('screenschange', onScreenChange);
      }
    });
    const pt = setInterval(() => setProjOpen(isProjectorOpen()), 1500);
    return () => {
      alive = false;
      offInstall();
      clearInterval(pt);
      screenDet?.removeEventListener('screenschange', onScreenChange);
    };
  }, []);

  // Load saved Run-of-Show and merge any newly added setlist songs cleanly
  useEffect(() => {
    if (set === undefined || rosLoaded) return;
    const targetId = set?.id || id;
    loadRunOfShow(targetId).then(saved => {
      const setItems = (set?.items || []).map(it => ({
        id: it.id,
        kind: 'song',
        title: it.title,
        artist: it.artist || '',
        key: it.key || '',
        chart: it.chart || '',
        order: it.order || [],
        songId: it.songId || '',
      }));
      if (saved?.items?.length) {
        const merged = [...saved.items];
        for (const s of setItems) {
          if (!merged.some(m => m.id === s.id)) merged.push(s);
        }
        setRos(merged);
        setSelId(merged[0]?.id || '');
      } else {
        setRos(setItems);
        setSelId(setItems[0]?.id || '');
      }
      setRosLoaded(true);
    });
  }, [set, id, rosLoaded]);

  // Persist Run-of-Show locally
  useEffect(() => {
    if (!rosLoaded || !id) return;
    saveRunOfShow(id, { items: ros });
  }, [ros, rosLoaded, id]);

  // Persist output preferences
  useEffect(() => { localStorage.setItem('livingbread:booth:lines', String(linesPerSlide)); }, [linesPerSlide]);
  useEffect(() => { localStorage.setItem('livingbread:booth:bilingual', bilingual ? '1' : '0'); }, [bilingual]);
  useEffect(() => { localStorage.setItem('livingbread:booth:obs', obsMode); }, [obsMode]);
  useEffect(() => { localStorage.setItem('livingbread:booth:bg', bg); }, [bg]);
  useEffect(() => { localStorage.setItem('livingbread:booth:autolaunch', autoLaunch ? '1' : '0'); }, [autoLaunch]);

  // Auto-launch projector on Display 2 if enabled + permission granted + second screen connected
  useEffect(() => {
    if (autoLaunch && !autoLaunchedRef.current && screenInfo.permission === 'granted' && screenInfo.external) {
      autoLaunchedRef.current = true;
      const r = launchProjectorWindow(id, screenInfo);
      if (r.ok) {
        setProjOpen(true);
        toast('Projector launched on Display 2');
      }
    }
  }, [autoLaunch, screenInfo, id]);

  // Load selected Bible chapter
  const activeBible = useMemo(() => bibles.find(b => b.id === bibleId) || bibles[0] || null, [bibles, bibleId]);
  useEffect(() => {
    if (!activeBible?.id) { setChapterData(null); return; }
    getBibleChapter(activeBible.id, bookNum, chapNum).then(ch => {
      setChapterData(ch);
      if (ch?.verses?.length) {
        setVerseStart(vs => Math.min(vs || 1, ch.verses.length));
        setVerseEnd(ve => Math.min(Math.max(ve || 1, 1), ch.verses.length));
      }
    });
  }, [activeBible?.id, bookNum, chapNum]);

  // Active item & derived slides
  const activeItem = useMemo(() => ros.find(x => x.id === selId) || ros[0] || null, [ros, selId]);
  const songData = useMemo(() => {
    if (!activeItem || activeItem.kind !== 'song') return { sections: [], slides: [] };
    return buildSongSectionData(activeItem, linesPerSlide, bilingual);
  }, [activeItem, linesPerSlide, bilingual]);

  const activeSlides = useMemo(() => {
    if (!activeItem) return [];
    if (activeItem.kind === 'song') {
      return songData.slides.length
        ? songData.slides.map((s, i) => ({
            kind: 'song',
            heading: activeItem.title,
            lines: s.lines,
            secondary: s.secondary,
            secIdx: s.secIdx,
            secName: s.secName,
            part: i + 1,
            total: songData.slides.length,
          }))
        : [{ kind: 'song', heading: activeItem.title, lines: [], secondary: [], part: 1, total: 1 }];
    }
    if (activeItem.kind === 'scripture') {
      return activeItem.slides || buildScriptureSlides(activeItem.title, activeItem.verses || [], 128).map(s => ({ ...s, kind: 'scripture' }));
    }
    if (activeItem.kind === 'pdf') {
      return (activeItem.pages || []).map((p, i) => ({
        kind: 'pdf',
        heading: `${activeItem.title} (${i + 1}/${activeItem.pages.length})`,
        pdfKey: p.key,
        lines: [],
        part: i + 1,
        total: activeItem.pages.length,
      }));
    }
    if (activeItem.kind === 'countdown') {
      return [{
        kind: 'countdown',
        heading: activeItem.subtitle || '',
        countdownLabel: activeItem.title || 'Worship starts in',
        countdownTo: activeItem.countdownTo || Date.now() + 5 * 60e3,
        lines: [],
        part: 1,
        total: 1,
      }];
    }
    if (activeItem.kind === 'ppt_handoff') {
      return [{
        kind: 'ppt_handoff',
        heading: activeItem.title || 'PowerPoint Handoff',
        lines: ['Switch to PowerPoint (Alt+Tab)'],
        part: 1,
        total: 1,
      }];
    }
    if (activeItem.kind === 'announcement') {
      return [{
        kind: 'announcement',
        heading: activeItem.title || 'Announcement',
        lines: String(activeItem.body || '').split(/\n+/).filter(Boolean),
        footer: activeItem.footer || '',
        part: 1,
        total: 1,
      }];
    }
    return [];
  }, [activeItem, songData]);

  useEffect(() => {
    if (activeSlides.length > 0 && slideIdx >= activeSlides.length) {
      setSlideIdx(activeSlides.length - 1);
    }
  }, [activeItem?.id, activeSlides.length, slideIdx]);

  const safeSlideIdx = Math.min(slideIdx, Math.max(0, activeSlides.length - 1));
  const curSlide = activeSlides[safeSlideIdx] || null;
  const nextSlide = activeSlides[safeSlideIdx + 1] || null;
  const nextItem = useMemo(() => {
    const idx = ros.findIndex(x => x.id === activeItem?.id);
    return idx >= 0 && idx < ros.length - 1 ? ros[idx + 1] : null;
  }, [ros, activeItem?.id]);

  // Build normalized broadcast ON AIR state & next preview state
  const onAirState = useMemo(() => {
    seqRef.current += 1;
    const base = makeBroadcastState({
      kind: curSlide?.kind || 'blank',
      mode,
      heading: curSlide?.heading || '',
      lines: curSlide?.lines || [],
      secondary: curSlide?.secondary || [],
      footer: curSlide?.footer || '',
      part: curSlide?.part || 0,
      total: curSlide?.total || 0,
      pdfKey: curSlide?.pdfKey || '',
      countdownTo: curSlide?.countdownTo || 0,
      countdownLabel: curSlide?.countdownLabel || 'Worship starts in',
      bg,
      bgImage,
      obsMode,
      itemId: activeItem?.id || '',
      slideIdx: safeSlideIdx,
    }, prevStateRef.current);
    prevStateRef.current = base;
    return base;
  }, [curSlide, mode, bg, bgImage, obsMode, activeItem?.id, safeSlideIdx]);

  const nextPreviewState = useMemo(() => {
    if (nextSlide) {
      return makeBroadcastState({
        kind: nextSlide.kind,
        mode: 'normal',
        heading: nextSlide.heading || '',
        lines: nextSlide.lines || [],
        secondary: nextSlide.secondary || [],
        footer: nextSlide.footer || '',
        part: nextSlide.part || 0,
        total: nextSlide.total || 0,
        pdfKey: nextSlide.pdfKey || '',
        countdownTo: nextSlide.countdownTo || 0,
        countdownLabel: nextSlide.countdownLabel || 'Worship starts in',
        bg,
        bgImage,
        obsMode,
      });
    }
    if (nextItem) {
      return makeBroadcastState({ kind: nextItem.kind === 'song' ? 'song' : nextItem.kind, mode: 'normal', heading: `Up next: ${nextItem.title}`, lines: [], bg, bgImage });
    }
    return makeBroadcastState({ kind: 'blank', mode: 'logo', bg });
  }, [nextSlide, nextItem, bg, bgImage, obsMode]);

  // Publish live state to /show, /obs, and /remote whenever it changes
  useEffect(() => {
    if (!rosLoaded) return;
    publishBoothState(id, onAirState, { remotePin, sections: songData.sections });
  }, [id, onAirState, rosLoaded, remotePin, songData.sections]);

  // Load PDF thumbnails when viewing a PDF item
  useEffect(() => {
    if (activeItem?.kind !== 'pdf') return;
    (activeItem.pages || []).slice(0, 30).forEach(p => {
      if (!pdfThumbs[p.key]) {
        getPdfPageDataUrl(p.key).then(url => {
          if (url) setPdfThumbs(o => (o[p.key] ? o : { ...o, [p.key]: url }));
        });
      }
    });
  }, [activeItem?.id]);

  // Navigation helpers
  const selectItem = itemId => {
    setSelId(itemId);
    setSlideIdx(0);
    setMode('normal');
  };

  const stepSlide = delta => {
    setMode('normal');
    if (!activeItem) return;
    const next = safeSlideIdx + delta;
    if (next >= 0 && next < activeSlides.length) {
      setSlideIdx(next);
      return;
    }
    const idx = ros.findIndex(x => x.id === activeItem.id);
    if (delta > 0 && idx >= 0 && idx < ros.length - 1) {
      selectItem(ros[idx + 1].id);
    } else if (delta < 0 && idx > 0) {
      const prev = ros[idx - 1];
      setSelId(prev.id);
      setSlideIdx(999);
    }
  };

  const jumpSection = secIdx => {
    const sec = songData.sections.find(s => s.idx === secIdx);
    if (!sec) return;
    setMode('normal');
    setSlideIdx(sec.firstSlideIdx);
  };

  // Listen to incoming stage cues, member whispers & remote commands (local BroadcastChannel + SSE relay)
  const cmdRef = useRef();
  cmdRef.current = msg => {
    if (!msg) return;
    if (msg.type === 'whisper' && msg.direction === 'to-booth') {
      const ts = Number(msg.whisperStamp || msg.stamp || Date.now());
      if (ts <= lastMemberWhisper.current) return;
      lastMemberWhisper.current = ts;
      const txt = String(msg.whisper ?? msg.value ?? '').trim();
      if (txt) {
        setMemberWhisper({ text: txt, from: msg.whisperFrom || msg.from || 'Member', at: ts });
      }
      return;
    }
    if (msg.stamp === lastRemoteCmd.current) return;
    if (msg.type === 'cmd') {
      lastRemoteCmd.current = msg.stamp || Date.now();
      if (msg.cmd === 'next') stepSlide(1);
      else if (msg.cmd === 'prev') stepSlide(-1);
      else if (msg.cmd === 'clear') setMode(m => (m === 'clear_text' ? 'normal' : 'clear_text'));
      else if (msg.cmd === 'black') setMode(m => (m === 'black' ? 'normal' : 'black'));
      else if (msg.cmd === 'logo') setMode(m => (m === 'logo' ? 'normal' : 'logo'));
      else if (msg.cmd === 'section' && msg.value != null) jumpSection(Number(msg.value));
      else if (msg.cmd === 'cue' && msg.value) setStageCue({ text: msg.value, from: 'Remote', at: Date.now() });
    }
  };
  useEffect(() => {
    const offChan = subscribeBoothChannel(id, msg => cmdRef.current(msg));
    const offRelay = subscribeLocalRelay(id, msg => cmdRef.current(msg));
    return () => { offChan(); offRelay(); };
  }, [id]);

  // Listen to Firestore soft stage cues, member whispers & song queue suggestions (NEVER yanks slides automatically!)
  useEffect(() => {
    if (!cloudLive) return;
    if (cloudLive.cue && cloudLive.cueStamp && Date.now() - cloudLive.cueStamp < 12000) {
      setStageCue({ text: cloudLive.cue, from: cloudLive.name || 'Stage', at: cloudLive.cueStamp });
    }
    if (cloudLive.memberWhisper && cloudLive.memberWhisperStamp && cloudLive.memberWhisperStamp > lastMemberWhisper.current && Date.now() - cloudLive.memberWhisperStamp < 180000) {
      lastMemberWhisper.current = cloudLive.memberWhisperStamp;
      setMemberWhisper({ text: cloudLive.memberWhisper, from: cloudLive.memberWhisperFrom || 'Stage', at: cloudLive.memberWhisperStamp });
    }
    if (cloudLive.active && cloudLive.itemId && cloudLive.itemId !== activeItem?.id) {
      const hit = ros.find(r => r.id === cloudLive.itemId);
      if (hit) setStageSongHint({ id: hit.id, title: hit.title, from: cloudLive.name || 'Stage' });
    }
    if (cloudLive.remoteCmd?.stamp && cloudLive.remoteCmd.stamp !== lastRemoteCmd.current) {
      if (!cloudLive.remotePin || cloudLive.remoteCmd.pin === remotePin) {
        cmdRef.current({ type: 'cmd', ...cloudLive.remoteCmd });
      }
    }
  }, [cloudLive?.cueStamp, cloudLive?.memberWhisperStamp, cloudLive?.itemId, cloudLive?.remoteCmd?.stamp, ros.length]);

  // Keyboard shortcuts (ignored while typing inside inputs!)
  const keyRef = useRef();
  keyRef.current = e => {
    if (e.ctrlKey || e.metaKey || e.altKey || addModal || qrOpen) return;
    if (e.target.closest?.('input,textarea,select,[contenteditable]')) return;
    if (e.key === '/') { e.preventDefault(); quickRefInput.current?.focus(); return; }
    if (e.key === ' ' || e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); stepSlide(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); stepSlide(-1); }
    else if (e.key === 'c' || e.key === 'C') setMode(m => (m === 'clear_text' ? 'normal' : 'clear_text'));
    else if (e.key === 'b' || e.key === 'B') setMode(m => (m === 'black' ? 'normal' : 'black'));
    else if (e.key === 'l' || e.key === 'L') setMode(m => (m === 'logo' ? 'normal' : 'logo'));
    else if (/^[1-9]$/.test(e.key)) {
      const sec = songData.sections[Number(e.key) - 1];
      if (sec) jumpSection(sec.idx);
    }
  };
  useEffect(() => { const f = e => keyRef.current(e); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);

  // Quick-type XML Bible Bar ("Juan 3:16-18" + Enter)
  const submitQuickBible = async e => {
    e.preventDefault();
    setQuickErr('');
    if (!activeBible) {
      setQuickErr('Import your Tagalog XML Bible first in the Bible tab.');
      setLeftTab('scripture');
      return;
    }
    const parsed = parseBibleRef(quickRef);
    if (!parsed) {
      setQuickErr('Try format like "Juan 3:16", "Jn 3:16-18", or "Awit 23:1".');
      return;
    }
    const ch = await getBibleChapter(activeBible.id, parsed.bookNumber, parsed.chapter);
    if (!ch?.verses?.length) {
      setQuickErr(`Chapter not found: ${parsed.bookNameTl} ${parsed.chapter}`);
      return;
    }
    const vs = parsed.verseStart
      ? ch.verses.filter(v => v.n >= parsed.verseStart && v.n <= (parsed.verseEnd || parsed.verseStart))
      : ch.verses.slice(0, 4);
    if (!vs.length) {
      setQuickErr(`Verse not found in ${parsed.bookNameTl} ${parsed.chapter}`);
      return;
    }
    const range = vs.length === 1 ? `${vs[0].n}` : `${vs[0].n}–${vs[vs.length - 1].n}`;
    const refLabel = `${parsed.bookNameTl} ${parsed.chapter}:${range}`;
    const newItem = {
      id: 'scr-' + uid(),
      kind: 'scripture',
      title: refLabel,
      verses: vs,
      slides: buildScriptureSlides(refLabel, vs, 128).map(s => ({ ...s, kind: 'scripture' })),
    };
    setRos(o => [...o, newItem]);
    setSelId(newItem.id);
    setSlideIdx(0);
    setMode('normal');
    setQuickRef('');
    quickRefInput.current?.blur();
    toast(`Live: ${refLabel}`);
  };

  // Actions
  const handleLaunchProjector = async () => {
    let info = screenInfo;
    if (info.supported && info.permission !== 'granted') {
      try {
        info = await requestDisplayDetails();
        setScreenInfo(info);
      } catch { /* user declined permission — open normal popup */ }
    }
    const res = launchProjectorWindow(id, info);
    if (!res.ok) {
      await navigator.clipboard?.writeText(`${location.origin}/show/${id}`).catch(() => {});
      toast('Popup blocked — projector link copied. Allow popups or paste in a new window.', true);
      return;
    }
    setProjOpen(true);
    toast(res.placedOnExternal ? 'Projector opened fullscreen on Display 2' : info.isExtended ? 'Projector opened — drag to Display 2 and press F11' : 'Single display detected — open on extended HDMI for dual-screen');
  };

  const copyObsUrl = async (style = obsMode) => {
    const url = `${location.origin}/obs/${id}?style=${style}`;
    try {
      await navigator.clipboard.writeText(url);
      toast(`Copied OBS ${style === 'full' ? 'Full-Frame' : 'Lower-Third'} URL`);
    } catch {
      toast(url);
    }
  };

  const addSpontaneousSong = song => {
    const exists = ros.find(r => r.kind === 'song' && r.songId === song.id);
    if (exists) { selectItem(exists.id); return; }
    const item = {
      id: 'sng-' + uid(),
      kind: 'song',
      songId: song.id,
      title: song.title,
      artist: song.artist || '',
      key: song.key || '',
      chart: song.chart || '',
      order: [],
    };
    setRos(o => [...o, item]);
    selectItem(item.id);
    toast(`Added "${song.title}"`);
  };

  const moveRos = (idx, dir) => {
    setRos(o => {
      const next = [...o];
      const to = idx + dir;
      if (to < 0 || to >= next.length) return o;
      [next[idx], next[to]] = [next[to], next[idx]];
      return next;
    });
  };

  const removeRos = itemId => {
    setRos(o => {
      const next = o.filter(x => x.id !== itemId);
      if (selId === itemId) setSelId(next[0]?.id || '');
      return next;
    });
  };

  const handleImportXml = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setBibleBusy('Starting…');
      setBibleProg(0.05);
      const meta = await importBibleXml(file, (msg, pct) => { setBibleBusy(msg); setBibleProg(pct); });
      const list = await listBibles();
      setBibles(list);
      setBibleId(meta.id);
      toast(`Imported ${meta.name} (${meta.verseCount.toLocaleString()} verses)`);
    } catch (err) {
      toast(err?.message || 'Could not import XML Bible.', true);
    } finally {
      setBibleBusy('');
      setBibleProg(0);
    }
  };

  const projectSelectedVerses = (queueOnly = false) => {
    if (!chapterData?.verses?.length || !activeBible) return;
    const book = (activeBible.books || []).find(b => b.number === bookNum);
    const a = Math.min(verseStart, verseEnd);
    const b = Math.max(verseStart, verseEnd);
    const vs = chapterData.verses.filter(v => v.n >= a && v.n <= b);
    if (!vs.length) return;
    const label = `${book?.name || `Book ${bookNum}`} ${chapNum}:${a === b ? a : `${a}–${b}`}`;
    const item = {
      id: 'scr-' + uid(),
      kind: 'scripture',
      title: label,
      verses: vs,
      slides: buildScriptureSlides(label, vs, 128).map(s => ({ ...s, kind: 'scripture' })),
    };
    setRos(o => [...o, item]);
    if (!queueOnly) { selectItem(item.id); toast(`Live: ${label}`); }
    else toast(`Queued: ${label}`);
  };

  const handleImportPdf = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setPdfBusy('Opening PDF…');
      setPdfProg(0.05);
      const deck = await importPdfDeck(file, (msg, pct) => { setPdfBusy(msg); setPdfProg(pct); });
      setPdfDecks(await listPdfDecks());
      const item = { id: 'pdfi-' + uid(), kind: 'pdf', title: deck.title, deckId: deck.id, pages: deck.pages };
      setRos(o => [...o, item]);
      selectItem(item.id);
      toast(`Loaded ${deck.pageCount} PDF slides`);
    } catch (err) {
      toast(err?.message || 'Could not render PDF.', true);
    } finally {
      setPdfBusy('');
      setPdfProg(0);
    }
  };

  const handleBgImage = e => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const r = new FileReader();
    r.onload = () => setBgImage(String(r.result || ''));
    r.readAsDataURL(f);
  };

  const filteredSongs = useMemo(() => {
    const q = songQ.trim().toLowerCase();
    return (allSongs || []).filter(s => !q || `${s.title} ${s.artist || ''} ${s.key || ''}`.toLowerCase().includes(q)).slice(0, 30);
  }, [allSongs, songQ]);

  const pushStageWhisper = txt => {
    const clean = String(txt || '').trim();
    sendStageWhisper(id, clean, 'Booth');
    setSentWhisper(clean);
    if (clean) toast(`Sent to members: "${clean}"`);
    else toast('Cleared stage whisper');
  };

  const remoteUrl = `${location.origin}/remote/${id}?pin=${remotePin}`;

  if (set === undefined) return <div class="lbw-booth"><Loading /></div>;

  return (
    <div class="lbw-booth">
      {/* Top Broadcast Bar */}
      <header class="lbw-booth-top">
        <div class="lbw-bt-left">
          <button type="button" class="lbw-btn-ghost" onClick={() => go('/setlists/' + id)}>
            <Icon n="back" /> <span>Setlist</span>
          </button>
          <span class="lbw-bt-sep" aria-hidden="true">/</span>
          <b class="lbw-bt-title">{set?.title || 'Tech Booth'}</b>
        </div>

        <div class="lbw-bt-mid">
          <span class={'lbw-status-txt' + (screenInfo.isExtended ? ' ok' : ' warn')}>
            {screenInfo.isExtended ? `${screenInfo.screens.length || 2} Displays · Extended` : '1 Display'}
          </span>
          <span class="lbw-bt-sep" aria-hidden="true">·</span>
          <span class={'lbw-status-txt' + (projOpen ? ' ok' : '')}>
            {projOpen ? 'Projector Live' : 'Projector Closed'}
          </span>
          {memberWhisper && (
            <>
              <span class="lbw-bt-sep" aria-hidden="true">·</span>
              <button type="button" class="lbw-cue-inline" onClick={() => setMemberWhisper(null)} title="Dismiss incoming message from member">
                From {memberWhisper.from}: {memberWhisper.text} ×
              </button>
            </>
          )}
          {stageCue && (
            <>
              <span class="lbw-bt-sep" aria-hidden="true">·</span>
              <button type="button" class="lbw-cue-inline" onClick={() => setStageCue(null)} title="Dismiss stage cue">
                Cue: {stageCue.text} ({stageCue.from}) ×
              </button>
            </>
          )}
        </div>

        <div class="lbw-bt-right">
          <button type="button" class="lbw-btn-ghost" onClick={() => setQrOpen(true)}>QR Remote</button>
          <button type="button" class="lbw-btn-ghost" onClick={() => copyObsUrl(obsMode)}>OBS Link</button>
          {installReady && (
            <button type="button" class="lbw-btn-ghost" onClick={() => promptDesktopInstall()}>Install App</button>
          )}
          <button type="button" class="lbw-btn-primary" onClick={handleLaunchProjector}>
            <Icon n="tv" /> <span>{projOpen ? 'Focus Projector' : 'Launch Projector'}</span>
          </button>
        </div>
      </header>

      {/* Soft stage song suggestion banner (never forces slide change!) */}
      {stageSongHint && (
        <div class="lbw-stage-hint">
          <span><b>{stageSongHint.from}</b> opened <b>{stageSongHint.title}</b> on stage.</span>
          <div class="row tight">
            <button type="button" class="lbw-btn-amber" onClick={() => { selectItem(stageSongHint.id); setStageSongHint(null); }}>Queue in Booth</button>
            <button type="button" class="lbw-btn-ghost" onClick={() => setStageSongHint(null)}>Dismiss</button>
          </div>
        </div>
      )}

      {/* Quick-Type XML Bible Bar */}
      <form class="lbw-quickbar" onSubmit={submitQuickBible}>
        <label class="lbw-quick-input">
          <Icon n="book" />
          <input
            ref={quickRefInput}
            type="text"
            placeholder="Quick Bible (/): Juan 3:16-18 or Awit 23:1, then Enter"
            value={quickRef}
            onInput={e => { setQuickRef(e.target.value); setQuickErr(''); }}
          />
        </label>
        <button type="submit" class="lbw-btn-ghost">Show Verse</button>
        <button type="button" class={'lbw-btn-toggle' + (bilingual ? ' on' : '')} onClick={() => setBilingual(b => !b)}>
          Bilingual
        </button>
        <label class="lbw-auto-lbl" title="Auto-open projector fullscreen on Display 2 when opening Booth">
          <input type="checkbox" checked={autoLaunch} onChange={e => setAutoLaunch(e.target.checked)} />
          <span>Auto Display 2</span>
        </label>
        {quickErr && <span class="lbw-quick-err">{quickErr}</span>}
      </form>

      {/* Single-Viewport 3-Column Console */}
      <div class="lbw-booth-grid">
        {/* Left: Tabbed Run-of-Show & Instant Library */}
        <aside class="lbw-panel lbw-left-panel">
          <div class="lbw-left-tabs" role="tablist" aria-label="Booth Library">
            {[
              ['queue', 'Queue'],
              ['songs', 'Songs'],
              ['scripture', 'Bible'],
              ['pdf', 'PDF'],
              ['bg', 'BG'],
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={leftTab === k ? 'true' : 'false'}
                class={leftTab === k ? 'on' : ''}
                onClick={() => setLeftTab(k)}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div class="lbw-left-body">
            {leftTab === 'queue' && (
              <>
                <div class="lbw-panel-head">
                  <h3>Run of Show</h3>
                  <div class="row tight">
                    <button type="button" class="lbw-mini-btn" title="Add announcement" onClick={() => setAddModal('announce')}>+ Note</button>
                    <button type="button" class="lbw-mini-btn" title="Add countdown" onClick={() => setAddModal('countdown')}>+ Timer</button>
                    <button type="button" class="lbw-mini-btn" title="Add PowerPoint handoff cue" onClick={() => setAddModal('ppt')}>+ PPT</button>
                  </div>
                </div>
                <ol class="lbw-ros-list">
                  {ros.length === 0 && <li class="lbw-empty-line">No items yet. Add from Songs, Bible, or PDF tabs.</li>}
                  {ros.map((item, idx) => (
                    <li key={item.id} class={'lbw-ros-item' + (item.id === activeItem?.id ? ' active' : '')}>
                      <button type="button" class="lbw-ros-btn" onClick={() => selectItem(item.id)}>
                        <span class="lbw-ros-num">{String(idx + 1).padStart(2, '0')}</span>
                        <span class="lbw-ros-meta">
                          <b>{item.title}</b>
                          <small>{item.kind === 'ppt_handoff' ? 'PPT Handoff · hides OBS' : item.kind === 'pdf' ? `PDF · ${item.pages?.length || 0} slides` : item.kind === 'scripture' ? 'Scripture' : item.kind === 'countdown' ? 'Countdown' : item.kind === 'announcement' ? 'Announcement' : [item.key, item.artist].filter(Boolean).join(' · ') || 'Song'}</small>
                        </span>
                      </button>
                      <div class="lbw-ros-acts">
                        <button type="button" aria-label="Move up" disabled={idx === 0} onClick={() => moveRos(idx, -1)}>↑</button>
                        <button type="button" aria-label="Move down" disabled={idx === ros.length - 1} onClick={() => moveRos(idx, 1)}>↓</button>
                        <button type="button" aria-label="Remove" onClick={() => removeRos(item.id)}>×</button>
                      </div>
                    </li>
                  ))}
                </ol>
              </>
            )}

            {leftTab === 'songs' && (
              <div class="lbw-tab-stack">
                <input type="search" class="lbw-input" placeholder="Find song in church library…" value={songQ} onInput={e => setSongQ(e.target.value)} />
                <div class="lbw-chip-list">
                  {filteredSongs.map(s => (
                    <button key={s.id} type="button" class="lbw-song-chip" onClick={() => addSpontaneousSong(s)}>
                      <b>{s.title}</b>
                      <span>{[s.key && `Key ${s.key}`, s.artist].filter(Boolean).join(' · ') || 'Church Library'}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {leftTab === 'scripture' && (
              <div class="lbw-tab-stack">
                <div class="lbw-bible-bar">
                  <label class="lbw-upload-btn">
                    <input type="file" accept=".xml,text/xml,application/xml" hidden onChange={handleImportXml} />
                    <span>{bibleBusy ? 'Importing…' : 'Import XML'}</span>
                  </label>
                  {bibles.length > 0 && (
                    <>
                      <select class="lbw-input" value={activeBible?.id || ''} onChange={e => setBibleId(e.target.value)}>
                        {bibles.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                      </select>
                      <button type="button" class="lbw-btn-ghost danger" onClick={async () => { if (!activeBible) return; await deleteBible(activeBible.id); const l = await listBibles(); setBibles(l); setBibleId(l[0]?.id || ''); toast('Bible removed from this device'); }}>Remove</button>
                    </>
                  )}
                </div>

                {bibleBusy && <div class="lbw-prog"><i style={{ width: `${Math.round(bibleProg * 100)}%` }} /><span>{bibleBusy}</span></div>}

                {!activeBible ? (
                  <p class="lbw-note">Import your Tagalog 2012 XML file (Magandang Balita Biblia). Stored locally in this browser for instant offline access.</p>
                ) : (
                  <div class="lbw-bible-grid">
                    <div class="lbw-bible-pick">
                      <select class="lbw-input" value={bookNum} onChange={e => { setBookNum(Number(e.target.value)); setChapNum(1); setVerseStart(1); setVerseEnd(1); }}>
                        {(activeBible.books || []).map(b => <option key={b.number} value={b.number}>{b.name}{b.en && b.en !== b.name ? ` (${b.en})` : ''}</option>)}
                      </select>
                      <select class="lbw-input narrow" value={chapNum} onChange={e => { setChapNum(Number(e.target.value)); setVerseStart(1); setVerseEnd(1); }}>
                        {Array.from({ length: (activeBible.books || []).find(b => b.number === bookNum)?.chapters || 1 }, (_, i) => i + 1).map(c => <option key={c} value={c}>Ch.{c}</option>)}
                      </select>
                      <input class="lbw-input tiny" type="number" min="1" value={verseStart} onInput={e => setVerseStart(Math.max(1, Number(e.target.value) || 1))} aria-label="Start verse" />
                      <span>–</span>
                      <input class="lbw-input tiny" type="number" min="1" value={verseEnd} onInput={e => setVerseEnd(Math.max(1, Number(e.target.value) || 1))} aria-label="End verse" />
                    </div>
                    <div class="row tight">
                      <button type="button" class="lbw-btn-primary" style="flex:1" onClick={() => projectSelectedVerses(false)}>Show Live</button>
                      <button type="button" class="lbw-btn-ghost" onClick={() => projectSelectedVerses(true)}>Queue</button>
                    </div>

                    <form class="row tight" onSubmit={async e => { e.preventDefault(); const hits = await searchBibleVerses(activeBible, bibleSearchQ); setBibleHits(hits); }}>
                      <input class="lbw-input" type="search" placeholder="Search keyword (e.g. pag-ibig)…" value={bibleSearchQ} onInput={e => { setBibleSearchQ(e.target.value); if (!e.target.value) setBibleHits([]); }} />
                      <button type="submit" class="lbw-btn-ghost">Find</button>
                    </form>

                    {bibleHits.length > 0 ? (
                      <ul class="lbw-verse-list">
                        {bibleHits.map(h => (
                          <li key={h.ref}>
                            <button type="button" onClick={() => {
                              const item = { id: 'scr-' + uid(), kind: 'scripture', title: h.ref, verses: [{ n: h.n, text: h.text }], slides: buildScriptureSlides(h.ref, [{ n: h.n, text: h.text }], 128).map(s => ({ ...s, kind: 'scripture' })) };
                              setRos(o => [...o, item]); selectItem(item.id);
                            }}>
                              <b>{h.ref}</b> <span>{h.text}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div class="lbw-verse-scroll">
                        {(chapterData?.verses || []).map(v => {
                          const sel = v.n >= Math.min(verseStart, verseEnd) && v.n <= Math.max(verseStart, verseEnd);
                          return (
                            <button
                              key={v.n}
                              type="button"
                              class={'lbw-v-row' + (sel ? ' sel' : '')}
                              onClick={e => {
                                if (e.shiftKey) setVerseEnd(v.n);
                                else { setVerseStart(v.n); setVerseEnd(v.n); }
                              }}
                            >
                              <b>{v.n}</b> <span>{v.text}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {leftTab === 'pdf' && (
              <div class="lbw-tab-stack">
                <label class="lbw-upload-btn">
                  <input type="file" accept="application/pdf,.pdf" hidden onChange={handleImportPdf} />
                  <span>{pdfBusy ? 'Rendering…' : 'Import Exported PDF Slides'}</span>
                </label>
                {pdfBusy && <div class="lbw-prog"><i style={{ width: `${Math.round(pdfProg * 100)}%` }} /><span>{pdfBusy}</span></div>}
                <p class="lbw-note">Export PowerPoint or Canva decks as PDF to play slides straight inside the booth.</p>
                <div class="lbw-chip-list">
                  {pdfDecks.map(d => (
                    <div key={d.id} class="lbw-song-chip row spread">
                      <button type="button" class="plain" onClick={() => {
                        const item = { id: 'pdfi-' + uid(), kind: 'pdf', title: d.title, deckId: d.id, pages: d.pages };
                        setRos(o => [...o, item]); selectItem(item.id);
                      }}>
                        <b>{d.title}</b>
                        <span>{d.pageCount} slides</span>
                      </button>
                      <button type="button" class="lbw-mini-x" aria-label="Delete PDF" onClick={async () => { await deletePdfDeck(d); setPdfDecks(await listPdfDecks()); }}>×</button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {leftTab === 'bg' && (
              <div class="lbw-bg-grid">
                {BACKGROUNDS.map(b => (
                  <button
                    key={b.id}
                    type="button"
                    class={'lbw-bg-tile' + (bg === b.id && !bgImage ? ' on' : '')}
                    style={{ background: b.css }}
                    onClick={() => { setBg(b.id); setBgImage(''); }}
                  >
                    <span>{b.label}</span>
                    {b.type === 'motion' && <small>Calm motion</small>}
                  </button>
                ))}
                <label class="lbw-bg-tile lbw-bg-upload">
                  <input type="file" accept="image/*" hidden onChange={handleBgImage} />
                  <span>Custom Image</span>
                  <small>Local only</small>
                </label>
              </div>
            )}
          </div>
        </aside>

        {/* Center: Compact Live/Next Previews + Section Jump + Clipped Slides Grid */}
        <section class="lbw-panel lbw-center">
          <div class="lbw-previews">
            <div class={'lbw-preview-box' + (mode === 'normal' ? ' live' : '')}>
              <div class="lbw-pv-label">
                <span class={'lbw-pv-state' + (mode === 'normal' ? ' on-air' : '')}>
                  {mode === 'normal' ? 'ON AIR' : mode === 'black' ? 'BLACKOUT' : mode === 'logo' ? 'LOGO HOLD' : 'CLEAR TEXT'}
                </span>
                <span class="lbw-pv-count">{activeSlides.length ? `${safeSlideIdx + 1} / ${activeSlides.length}` : '0 / 0'}</span>
              </div>
              <SlideCanvas state={onAirState} compact />
            </div>
            <button type="button" class="lbw-preview-box next" onClick={() => stepSlide(1)} title="Click to advance (Space / →)">
              <div class="lbw-pv-label">
                <span class="lbw-pv-state is-next">NEXT</span>
                <span class="lbw-pv-count">{nextSlide ? `${safeSlideIdx + 2} / ${activeSlides.length}` : nextItem ? 'Next Item' : 'End'}</span>
              </div>
              <SlideCanvas state={nextPreviewState} compact />
            </button>
          </div>

          {activeItem?.kind === 'song' && songData.sections.length > 0 && (
            <div class="lbw-sec-wrap">
              <div class="lbw-subhead"><span>Sections (keys 1–9)</span></div>
              <div class="lbw-sec-grid">
                {songData.sections.map((s, i) => (
                  <button
                    key={s.idx}
                    type="button"
                    class={`lbw-sec-btn sec-${s.kind}` + (curSlide?.secIdx === s.idx ? ' active' : '')}
                    onClick={() => jumpSection(s.idx)}
                  >
                    <small>{i < 9 ? `${i + 1}` : '·'} {s.short}</small>
                    <b>{s.name}</b>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div class="lbw-slides-wrap">
            <div class="lbw-subhead">
              <span>{activeItem?.title || 'Slides'}</span>
              <span class="lbw-kbd-hint">Space / → Next · ← Prev · C Clear · B Black · L Logo</span>
            </div>
            <div class="lbw-slide-strip">
              {activeItem?.kind === 'pdf' ? (
                (activeItem.pages || []).map((p, i) => (
                  <button
                    key={p.key}
                    type="button"
                    class={'lbw-slide-card is-pdf' + (i === safeSlideIdx && mode === 'normal' ? ' active' : '')}
                    onClick={() => { setMode('normal'); setSlideIdx(i); }}
                  >
                    {pdfThumbs[p.key] ? <img src={pdfThumbs[p.key]} alt={`Slide ${i + 1}`} /> : <span class="lbw-thumb-ph">Slide {i + 1}</span>}
                    <small>Slide {i + 1}</small>
                  </button>
                ))
              ) : activeSlides.map((s, i) => (
                <button
                  key={i}
                  type="button"
                  class={'lbw-slide-card' + (i === safeSlideIdx && mode === 'normal' ? ' active' : '')}
                  onClick={() => { setMode('normal'); setSlideIdx(i); }}
                >
                  <small>{s.secName || s.heading || `Slide ${i + 1}`}{s.total > 1 ? ` · ${i + 1}/${s.total}` : ''}</small>
                  <p>{(s.lines || []).join('\n') || (s.kind === 'countdown' ? 'Countdown timer' : s.kind === 'ppt_handoff' ? 'Switch to PowerPoint' : s.heading)}</p>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right: Output State + Format + Two-Way Team Whisper */}
        <aside class="lbw-panel lbw-controls">
          <div class="lbw-ctrl-group">
            <h3>Output State</h3>
            <div class="lbw-ctrl-row">
              <button type="button" class={'lbw-ctrl-btn' + (mode === 'clear_text' ? ' active-amber' : '')} onClick={() => setMode(m => (m === 'clear_text' ? 'normal' : 'clear_text'))}>
                <span>Clear</span><kbd>C</kbd>
              </button>
              <button type="button" class={'lbw-ctrl-btn' + (mode === 'black' ? ' active-crimson' : '')} onClick={() => setMode(m => (m === 'black' ? 'normal' : 'black'))}>
                <span>Black</span><kbd>B</kbd>
              </button>
              <button type="button" class={'lbw-ctrl-btn' + (mode === 'logo' ? ' active-amber' : '')} onClick={() => setMode(m => (m === 'logo' ? 'normal' : 'logo'))}>
                <span>Logo</span><kbd>L</kbd>
              </button>
            </div>
            <div class="lbw-step-row">
              <button type="button" onClick={() => stepSlide(-1)}>← Prev</button>
              <button type="button" class="primary" onClick={() => stepSlide(1)}>Next →</button>
            </div>
          </div>

          <div class="lbw-ctrl-group">
            <div class="lbw-panel-head">
              <h3>Lines / Slide</h3>
              <div class="lbw-seg compact">
                {[2, 3, 4].map(n => (
                  <button key={n} type="button" class={linesPerSlide === n ? 'on' : ''} onClick={() => { setLinesPerSlide(n); setSlideIdx(0); }}>{n}</button>
                ))}
              </div>
            </div>
            <div class="lbw-panel-head">
              <h3>OBS Mode</h3>
              <div class="lbw-seg compact">
                <button type="button" class={obsMode === 'lower' ? 'on' : ''} onClick={() => setObsMode('lower')}>Lower</button>
                <button type="button" class={obsMode === 'full' ? 'on' : ''} onClick={() => setObsMode('full')}>Full</button>
              </div>
            </div>
          </div>

          <div class="lbw-ctrl-group lbw-whisper-box">
            <div class="lbw-panel-head">
              <h3>Team Whisper</h3>
              {sentWhisper && (
                <button type="button" class="lbw-mini-btn" onClick={() => pushStageWhisper('')}>Clear Stage</button>
              )}
            </div>
            <p class="lbw-note">Members&apos; screens only — never shown on HDMI Projector or OBS.</p>

            {memberWhisper && (
              <div class="lbw-incoming-whisper" role="status" aria-live="polite">
                <div>
                  <small>From {memberWhisper.from}</small>
                  <b>{memberWhisper.text}</b>
                </div>
                <button type="button" class="lbw-mini-btn" onClick={() => setMemberWhisper(null)}>Dismiss</button>
              </div>
            )}

            {sentWhisper && (
              <div class="lbw-sent-whisper">
                <span>On stage: <b>{sentWhisper}</b></span>
              </div>
            )}

            <div class="lbw-whisper-presets">
              {WHISPER_PRESETS.map(pr => (
                <button key={pr} type="button" class="lbw-mini-btn" onClick={() => pushStageWhisper(pr)}>{pr}</button>
              ))}
            </div>

            <form class="lbw-whisper-form" onSubmit={e => { e.preventDefault(); if (!whisperText.trim()) return; pushStageWhisper(whisperText); setWhisperText(''); }}>
              <input
                class="lbw-input"
                value={whisperText}
                maxLength={140}
                placeholder="Whisper to stage members…"
                onInput={e => setWhisperText(e.target.value)}
              />
              <button type="submit" class="lbw-btn-primary" disabled={!whisperText.trim()}>Send</button>
            </form>
          </div>
        </aside>
      </div>

      {/* Phone QR Remote Modal */}
      {qrOpen && (
        <Modal title="Phone Booth Remote" onClose={() => setQrOpen(false)}>
          <p class="quiet">Scan with your phone to control Next, Prev, Clear, Black, Logo, and sections away from the booth.</p>
          <div class="qr-wrap">
            <QR text={remoteUrl} />
          </div>
          <p class="center quiet lbw-pin-line">Pairing PIN: <b>{remotePin}</b></p>
          <footer>
            <button type="button" class="main" onClick={async () => { await navigator.clipboard?.writeText(remoteUrl).catch(() => {}); toast('Remote link copied'); }}>Copy Remote Link</button>
          </footer>
        </Modal>
      )}

      {/* Add Announcement / Countdown / PPT Handoff Modal */}
      {addModal && <AddRosModal kind={addModal} onClose={() => setAddModal(null)} onAdd={item => { setRos(o => [...o, item]); selectItem(item.id); setAddModal(null); }} />}
    </div>
  );
}

function AddRosModal({ kind, onClose, onAdd }) {
  const [title, setTitle] = useState(kind === 'countdown' ? 'Worship starts in' : kind === 'ppt' ? 'Sermon PowerPoint' : 'Church Announcements');
  const [body, setBody] = useState('');
  const [footer, setFooter] = useState('Jesus the Living Bread Church');
  const [mins, setMins] = useState(5);

  const submit = e => {
    e.preventDefault();
    if (kind === 'countdown') {
      onAdd({ id: 'cd-' + uid(), kind: 'countdown', title: title.trim() || 'Worship starts in', subtitle: body.trim(), countdownTo: Date.now() + Math.max(1, mins) * 60e3 });
    } else if (kind === 'ppt') {
      onAdd({ id: 'ppt-' + uid(), kind: 'ppt_handoff', title: title.trim() || 'Sermon PowerPoint' });
    } else {
      onAdd({ id: 'ann-' + uid(), kind: 'announcement', title: title.trim() || 'Announcement', body, footer });
    }
  };

  return (
    <Modal title={kind === 'countdown' ? 'Add Countdown Timer' : kind === 'ppt' ? 'Add PowerPoint Handoff' : 'Add Announcement Slide'} onClose={onClose}>
      <form onSubmit={submit}>
        <label class="field"><span>Title</span><input value={title} onInput={e => setTitle(e.target.value)} required /></label>
        {kind === 'countdown' && (
          <>
            <label class="field"><span>Minutes</span><input type="number" min="1" max="120" value={mins} onInput={e => setMins(Number(e.target.value) || 5)} /></label>
            <label class="field"><span>Subtitle (optional)</span><input value={body} placeholder="e.g. Sunday Morning Worship" onInput={e => setBody(e.target.value)} /></label>
          </>
        )}
        {kind === 'announce' && (
          <>
            <label class="field"><span>Lines (one per line)</span><textarea rows="4" value={body} placeholder="Midweek Prayer — Wednesday 7:00 PM&#10;Youth Fellowship — Saturday 4:00 PM" onInput={e => setBody(e.target.value)} /></label>
            <label class="field"><span>Footer</span><input value={footer} onInput={e => setFooter(e.target.value)} /></label>
          </>
        )}
        {kind === 'ppt' && (
          <p class="quiet">When selected live, the OBS lower-third clears automatically so nothing overlaps your pastor's PowerPoint slides.</p>
        )}
        <footer>
          <button type="button" onClick={onClose}>Cancel</button>
          <button class="main">Add to Run of Show</button>
        </footer>
      </form>
    </Modal>
  );
}
