// Dedicated Tech Booth Broadcast Console (/booth/:setlistId)
// Controls zero-UI HDMI Projector (/show), transparent/chroma OBS lower-third (/obs),
// Phone QR Remote (/remote), offline XML Bible Reader (dual-version, ranges, pins, reading queue),
// PDF Slide Decks, Run-of-Show Service Cue Sheet, Preview/Program Live Mode, Service Packs,
// Operator Clock/Timer, and Silent Two-Way Stage Whispers.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as M from './music.js';
import { arrange } from './flow.js';
import { useSet } from './pins.js';
import { isLocal } from './store.js';
import { companionApiOrigin, getCompanionUrl, isLocalHostOrigin, probeCompanion, subscribeCompanionHealth } from './local-server.js';
import { QR } from './extras.jsx';
import { SlatCross } from './stage-art.jsx';
import { Icon, Link, Loading, Modal, go, prefs, setPref, toast, useDoc, useList, user } from './ui.jsx';
import { SlideCanvas } from './booth-display.jsx';
import {
  BACKGROUNDS,
  PINNED_VERSE_PRESETS,
  SERVICE_MACROS,
  WHISPER_PRESETS,
  buildDualScriptureSlides,
  buildServiceTemplate,
  chunkSectionLines,
  classifySection,
  exportServicePack,
  extractBibleRange,
  findMacroTargetIndex,
  makeBroadcastState,
  parseBibleRef,
  stageSlideToLive,
  validateServicePack,
} from './booth-utils.js';
import {
  getRelayStatus,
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
  DEFAULT_ANNOUNCEMENTS,
  deleteBible,
  deletePdfDeck,
  getBibleChapter,
  getPdfPageDataUrl,
  importBibleXml,
  importPdfDeck,
  listBibles,
  listBoothSets,
  listPdfDecks,
  loadBoothPrefs,
  loadRunOfShow,
  saveBoothPrefs,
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

function formatClock(ms) {
  const d = new Date(ms);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatElapsed(sec) {
  const abs = Math.abs(Math.floor(sec));
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = abs % 60;
  const base = h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return sec < 0 ? `-${base}` : base;
}

function OperatorClock({ targetMin, onTargetMin }) {
  const [wallNow, setWallNow] = useState(() => Date.now());
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerElapsed, setTimerElapsed] = useState(0);

  useEffect(() => {
    let t = null;
    const tick = () => {
      if (document.hidden) return;
      setWallNow(Date.now());
      if (timerRunning) setTimerElapsed(e => e + 1);
    };
    const start = () => {
      clearInterval(t);
      if (!document.hidden) t = setInterval(tick, 1000);
    };
    const onVis = () => {
      if (document.hidden) clearInterval(t);
      else { setWallNow(Date.now()); start(); }
    };
    start();
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); };
  }, [timerRunning]);

  const targetSec = Math.max(60, targetMin * 60);
  const remainSec = targetSec - timerElapsed;
  const timerTone = remainSec < 0 ? 'over' : remainSec <= 300 ? 'warn' : '';

  return (
    <div class="lbw-op-clock" title="Operator-only clock & timer (hidden from Projector & OBS)">
      <span class="lbw-op-wall">{formatClock(wallNow)}</span>
      <span class={'lbw-op-timer ' + timerTone}>
        {formatElapsed(timerElapsed)} / {targetMin}m
      </span>
      <button type="button" class="lbw-mini-btn" onClick={() => setTimerRunning(r => !r)} aria-label={timerRunning ? 'Pause service timer' : 'Start service timer'}>
        <Icon n={timerRunning ? 'pause' : 'play'} />
      </button>
      <button type="button" class="lbw-mini-btn" onClick={() => { setTimerRunning(false); setTimerElapsed(0); }} title="Reset timer">↺</button>
      <input
        type="number"
        min="5"
        max="300"
        class="lbw-op-target"
        value={targetMin}
        onInput={e => onTargetMin(Math.max(5, Math.min(300, Number(e.target.value) || 90)))}
        aria-label="Target service minutes"
      />
    </div>
  );
}

function BoothSettingsModal({
  onClose,
  showOperatorClock,
  onShowOperatorClock,
  wholeVerseSlides,
  onWholeVerseSlides,
  defaultAnnounceFooter,
  onDefaultAnnounceFooter,
  autoLaunch,
  onAutoLaunch,
  previewMode,
  onPreviewMode,
  linesPerSlide,
  onLinesPerSlide,
  obsMode,
  onObsMode,
  obsBg,
  onObsBg,
}) {
  const eco = prefs.use().ecoMode !== false;
  return (
    <Modal title="Tech Booth Settings" onClose={onClose} wide>
      <div class="col">
        <label class="switch">
          <input type="checkbox" checked={eco} onChange={e => setPref({ ecoMode: e.target.checked })} />
          <span>
            <b>Minimal resource mode (Eco)</b>
            <small>Disables blur, heavy glass shadows, and motion backgrounds so church laptops run fast and quiet.</small>
          </span>
        </label>
        <label class="switch">
          <input type="checkbox" checked={!!showOperatorClock} onChange={e => onShowOperatorClock(e.target.checked)} />
          <span>
            <b>Show operator clock &amp; service timer</b>
            <small>Optional timer bar in Booth header (off by default to save CPU). Hidden from Projector &amp; OBS.</small>
          </span>
        </label>
        <label class="switch">
          <input type="checkbox" checked={wholeVerseSlides !== false} onChange={e => onWholeVerseSlides(e.target.checked)} />
          <span>
            <b>Always fit whole Bible verse on one slide</b>
            <small>Keeps every full verse together using automatic font sizing instead of splitting words onto a second slide.</small>
          </span>
        </label>
        <label class="switch">
          <input type="checkbox" checked={!!previewMode} onChange={e => onPreviewMode(e.target.checked)} />
          <span>
            <b>Preview / Program two-step mode</b>
            <small>Stage next slide in Preview before pressing Space / Go Live to send it on air.</small>
          </span>
        </label>
        <label class="switch">
          <input type="checkbox" checked={!!autoLaunch} onChange={e => onAutoLaunch(e.target.checked)} />
          <span>
            <b>Auto-launch Projector on Display 2</b>
            <small>Opens the Screen 2 projector window automatically when Display 2 permission is granted.</small>
          </span>
        </label>

        <div class="prefs-grid2">
          <label class="field">
            <span>Song lines per slide</span>
            <select value={linesPerSlide} onChange={e => onLinesPerSlide(Number(e.target.value))}>
              <option value={2}>2 lines</option>
              <option value={3}>3 lines</option>
              <option value={4}>4 lines</option>
            </select>
          </label>
          <label class="field">
            <span>Default OBS layout</span>
            <select value={obsMode} onChange={e => onObsMode(e.target.value)}>
              <option value="lower">Lower-Third Banner</option>
              <option value="full">Full Screen Slide</option>
            </select>
          </label>
          <label class="field">
            <span>Default OBS canvas</span>
            <select value={obsBg} onChange={e => onObsBg(e.target.value)}>
              <option value="transparent">Transparent (Alpha)</option>
              <option value="green">Chroma Green Screen</option>
            </select>
          </label>
          <label class="field">
            <span>Default announcement footer</span>
            <input value={defaultAnnounceFooter} onInput={e => onDefaultAnnounceFooter(e.target.value)} placeholder="Jesus the Living Bread Church" />
          </label>
        </div>

        <div class="hint col">
          <b>Windows Screen 2 &amp; Alt+Tab Tip</b>
          <small>
            The Screen 2 window is titled &ldquo;Projector Output — Screen 2&rdquo; and opens full-size to cover the extended display.
            For zero Windows taskbar peeking over the projector, turn off &ldquo;Show taskbar on all displays&rdquo; in Windows Settings → Personalization → Taskbar.
          </small>
        </div>
      </div>
      <footer>
        <button type="button" class="main" onClick={onClose}>Done</button>
      </footer>
    </Modal>
  );
}

const VIRTUAL_BOOTH_IDS = new Set(['global-free', 'countdown-default', 'bible-default', 'announce-default', 'pdf-default']);

export function BoothPage({ id }) {
  const u = user.use();
  const realId = id && !VIRTUAL_BOOTH_IDS.has(id) ? id : '';
  const setlists = useList('setlists', u ? { limit: 300 } : null);
  const { set } = useSet(realId);
  const allSongs = useList('songs', u ? { order: ['updatedAt', 'desc'], limit: 400 } : { where: [['public', '==', true]], order: ['updatedAt', 'desc'], limit: 300 });
  const cloudLive = useDoc(!isLocal && u && id ? `live/${id}` : null);
  const [homeInstallReady, setHomeInstallReady] = useState(false);
  const [homeSettingsOpen, setHomeSettingsOpen] = useState(false);
  const [homePrefs, setHomePrefs] = useState(null);
  const [homePreview, setHomePreview] = useState(() => localStorage.getItem('livingbread:booth:pvmode') !== '0');
  const [homeLines, setHomeLines] = useState(() => Number(localStorage.getItem('livingbread:booth:lines') || 3));
  const [homeObsMode, setHomeObsMode] = useState(() => localStorage.getItem('livingbread:booth:obs') || 'lower');
  const [homeObsBg, setHomeObsBg] = useState(() => (localStorage.getItem('livingbread:booth:obsbg') === 'green' ? 'green' : 'transparent'));
  const [homeAutoLaunch, setHomeAutoLaunch] = useState(() => localStorage.getItem('livingbread:booth:autolaunch') === '1');
  useEffect(() => {
    const off = subscribeInstallReady(setHomeInstallReady);
    loadBoothPrefs().then(setHomePrefs);
    return off;
  }, []);

  if (!id) {
    return (
      <div class="lbw-booth-home">
        {isLocal && (
          <div class="lbw-local-banner" role="status">
            <span><b>Local Relay Mode (no Firebase config):</b> This browser is showing local sample data instead of your cloud church library. Open <a href="https://lbw.tulpho.workers.dev/booth" rel="noreferrer">lbw.tulpho.workers.dev/booth</a> for your real songs &amp; setlists.</span>
          </div>
        )}
        <header class="lbw-booth-hero">
          <div class="lbw-hero-brand">
            <img src="/logo-small.webp" alt="Jesus the Living Bread Church Crest" class="lbw-hero-crest" />
            <div class="lbw-hero-copy">
              <span class="lbw-hero-kicker">JESUS THE LIVING BREAD CHURCH</span>
              <h1>JLBC Tech Booth</h1>
              <p>Sanctuary presentation console for HDMI Screen 2 projection, transparent OBS lower-thirds, dual-version Bible slides, and live stage whispers.</p>
              <div class="lbw-hero-sched">
                <span>Sunday Worship · 9:30 AM</span>
                <span>Midweek Prayer · Wed 7:00 PM</span>
              </div>
              <div class="lbw-home-actions">
                <Link to="/booth/global-free" class="btn primary big"><Icon n="tv" /> Open Free Blank Slate</Link>
                <button type="button" class="btn ghost" onClick={() => setHomeSettingsOpen(true)}>
                  <Icon n="gear" /> Booth Settings
                </button>
                {homeInstallReady && (
                  <button type="button" class="btn ghost" onClick={() => promptDesktopInstall()}>
                    <Icon n="download" /> Install Tech Booth
                  </button>
                )}
              </div>
            </div>
          </div>
          <div class="lbw-hero-art" aria-hidden="true">
            <SlatCross id="bh" />
          </div>
        </header>

        <div class="lbw-home-grid">
          <div class="lbw-home-card">
            <div class="lbw-card-head">
              <h3>Worship Service Setlists</h3>
              <span class="lbw-card-count">{setlists?.length || 0}</span>
            </div>
            <p>Select a Sunday or midweek lineup to launch projector, OBS lower-thirds, and stage cues.</p>
            {setlists?.length ? (
              <div class="lbw-setlist-picker-list">
                {setlists.map(s => (
                  <div key={s.id} class="lbw-pick-item">
                    <div>
                      <strong>{s.title || 'Worship Service Lineup'}</strong>
                      <small>{s.date ? new Date(s.date).toLocaleDateString() : 'No date'} · {s.items?.length || 0} items</small>
                    </div>
                    <Link to={`/booth/${s.id}`} class="btn primary">Launch Booth</Link>
                  </div>
                ))}
              </div>
            ) : (
              <p class="quiet">No setlists found. Create one in Setlists or launch a blank session above.</p>
            )}
          </div>

          <div class="lbw-home-card">
            <h3>Sanctuary Quick Launch</h3>
            <p>Jump straight into pre-service timers, Bible reading, announcements, or imported slide decks.</p>
            <div class="lbw-quick-tiles">
              <button type="button" class="lbw-tile" onClick={() => go('/booth/countdown-default')}>
                <Icon n="clock" />
                <strong>Countdown Timer</strong>
                <small>Pre-service countdown clock</small>
              </button>
              <button type="button" class="lbw-tile" onClick={() => go('/booth/bible-default')}>
                <Icon n="book" />
                <strong>Scripture Reader</strong>
                <small>Whole-verse Tagalog / English slides</small>
              </button>
              <button type="button" class="lbw-tile" onClick={() => go('/booth/announce-default')}>
                <Icon n="megaphone" />
                <strong>Announcements Editor</strong>
                <small>Create &amp; save church slide presets</small>
              </button>
              <button type="button" class="lbw-tile" onClick={() => go('/booth/pdf-default')}>
                <Icon n="file" />
                <strong>PDF Slide Deck</strong>
                <small>Sermon &amp; Canva slide decks</small>
              </button>
            </div>
          </div>
        </div>

        {homeSettingsOpen && homePrefs && (
          <BoothSettingsModal
            onClose={() => setHomeSettingsOpen(false)}
            showOperatorClock={homePrefs.showOperatorClock}
            onShowOperatorClock={v => { setHomePrefs(p => ({ ...p, showOperatorClock: v })); saveBoothPrefs({ showOperatorClock: v }); }}
            wholeVerseSlides={homePrefs.wholeVerseSlides}
            onWholeVerseSlides={v => { setHomePrefs(p => ({ ...p, wholeVerseSlides: v })); saveBoothPrefs({ wholeVerseSlides: v }); }}
            defaultAnnounceFooter={homePrefs.defaultAnnounceFooter}
            onDefaultAnnounceFooter={v => { setHomePrefs(p => ({ ...p, defaultAnnounceFooter: v })); saveBoothPrefs({ defaultAnnounceFooter: v }); }}
            autoLaunch={homeAutoLaunch}
            onAutoLaunch={v => { setHomeAutoLaunch(v); localStorage.setItem('livingbread:booth:autolaunch', v ? '1' : '0'); }}
            previewMode={homePreview}
            onPreviewMode={v => { setHomePreview(v); localStorage.setItem('livingbread:booth:pvmode', v ? '1' : '0'); }}
            linesPerSlide={homeLines}
            onLinesPerSlide={v => { setHomeLines(v); localStorage.setItem('livingbread:booth:lines', String(v)); }}
            obsMode={homeObsMode}
            onObsMode={v => { setHomeObsMode(v); localStorage.setItem('livingbread:booth:obs', v); }}
            obsBg={homeObsBg}
            onObsBg={v => { setHomeObsBg(v); localStorage.setItem('livingbread:booth:obsbg', v); }}
          />
        )}
      </div>
    );
  }

  return <BoothConsole id={id} set={set} allSongs={allSongs} cloudLive={cloudLive} />;
}

function BoothConsole({ id, set, allSongs, cloudLive }) {
  // Run-of-show queue (songs + verses + announcements + countdown + pdf + ppt_handoff)
  const [ros, setRos] = useState([]);
  const [rosLoaded, setRosLoaded] = useState(false);
  const [selId, setSelId] = useState('');
  const [slideIdx, setSlideIdx] = useState(0);
  const [dragIdx, setDragIdx] = useState(-1);
  const [dragOverIdx, setDragOverIdx] = useState(-1);

  // Output & Preview/Program settings
  const [mode, setMode] = useState('normal'); // normal | clear_text | black | logo
  const [previewMode, setPreviewMode] = useState(() => localStorage.getItem('livingbread:booth:pvmode') !== '0');
  const [linesPerSlide, setLinesPerSlide] = useState(() => Number(localStorage.getItem('livingbread:booth:lines') || 3));
  const [bilingual, setBilingual] = useState(() => localStorage.getItem('livingbread:booth:bilingual') === '1');
  const [obsMode, setObsMode] = useState(() => localStorage.getItem('livingbread:booth:obs') || 'lower');
  const [obsBg, setObsBg] = useState(() => localStorage.getItem('livingbread:booth:obsbg') === 'green' ? 'green' : 'transparent');
  const [obsLayer, setObsLayer] = useState('follow'); // follow | hidden | upnext | sermon
  const [obsUpNext, setObsUpNext] = useState('');
  const [sermon, setSermon] = useState({ speaker: '', title: '', text: '' });
  const [pptHandoffActive, setPptHandoffActive] = useState(false);
  const [bg, setBg] = useState(() => localStorage.getItem('livingbread:booth:bg') || 'midnight');
  const [bgImage, setBgImage] = useState('');
  const [autoLaunch, setAutoLaunch] = useState(() => localStorage.getItem('livingbread:booth:autolaunch') === '1');

  // Operator-only timer target & optional clock toggle (off by default to save resources)
  const [showOperatorClock, setShowOperatorClock] = useState(false);
  const [wholeVerseSlides, setWholeVerseSlides] = useState(true);
  const [defaultAnnounceFooter, setDefaultAnnounceFooter] = useState('Jesus the Living Bread Church');
  const [savedAnnouncements, setSavedAnnouncements] = useState(DEFAULT_ANNOUNCEMENTS);
  const [timerTargetMin, setTimerTargetMin] = useState(() => Number(localStorage.getItem('livingbread:booth:targetmin') || 90));

  // Left workspace tabs & modals
  const [leftTab, setLeftTab] = useState(() => (id === 'bible-default' ? 'scripture' : id === 'pdf-default' ? 'pdf' : id === 'announce-default' ? 'announce' : 'queue'));
  const [songQ, setSongQ] = useState('');
  const [quickRef, setQuickRef] = useState('');
  const [quickErr, setQuickErr] = useState('');
  const quickRefInput = useRef();
  const songSearchInput = useRef();

  // Built-in Announcements Editor state
  const [annEditId, setAnnEditId] = useState('');
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annFooter, setAnnFooter] = useState('Jesus the Living Bread Church');

  const [addModal, setAddModal] = useState(() => (id === 'countdown-default' ? 'countdown' : null));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [whisperText, setWhisperText] = useState('');
  const [sentWhisper, setSentWhisper] = useState('');
  const [memberWhisper, setMemberWhisper] = useState(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [remotePin] = useState(() => getOrCreatePin(id));

  // Display / PWA desktop install / health state
  const [installReady, setInstallReady] = useState(false);
  const [screenInfo, setScreenInfo] = useState({ supported: false, isExtended: false, permission: 'prompt', screens: [], external: null });
  const [projOpen, setProjOpen] = useState(() => isProjectorOpen());
  const [relayStatus, setRelayStatus] = useState(() => getRelayStatus());

  // Soft stage hint & incoming whisper
  const [stageCue, setStageCue] = useState(null);
  const [stageSongHint, setStageSongHint] = useState(null);
  const lastRemoteCmd = useRef(0);
  const lastMemberWhisper = useRef(0);

  // Local XML Bible state (primary + optional secondary version + prefs)
  const [bibles, setBibles] = useState([]);
  const [bibleId, setBibleId] = useState('');
  const [secondaryBibleId, setSecondaryBibleId] = useState('');
  const [bibleLang, setBibleLang] = useState('tl'); // tl | en | bilingual
  const [bibleBusy, setBibleBusy] = useState('');
  const [bibleProg, setBibleProg] = useState(0);
  const [bookNum, setBookNum] = useState(43);
  const [chapNum, setChapNum] = useState(3);
  const [chapterData, setChapterData] = useState(null);
  const [secondaryChapterData, setSecondaryChapterData] = useState(null);
  const [verseStart, setVerseStart] = useState(16);
  const [verseEnd, setVerseEnd] = useState(16);
  const [bibleSearchQ, setBibleSearchQ] = useState('');
  const [bibleHits, setBibleHits] = useState([]);

  // Offline booth prefs (recent/pinned verses, reading queue, custom bg, last setup)
  const [recentVerses, setRecentVerses] = useState([]);
  const [pinnedVerses, setPinnedVerses] = useState([]);
  const [readingQueue, setReadingQueue] = useState([]);
  const [readingInput, setReadingInput] = useState('');
  const [prefsLoaded, setPrefsLoaded] = useState(false);

  // Local PDF deck state
  const [pdfDecks, setPdfDecks] = useState([]);
  const [pdfBusy, setPdfBusy] = useState('');
  const [pdfProg, setPdfProg] = useState(0);
  const [pdfThumbs, setPdfThumbs] = useState({});

  // Committed Program (Live) broadcast state
  const [programState, setProgramState] = useState(() => makeBroadcastState({ kind: 'blank', mode: 'logo', bg }));
  const programRef = useRef(programState);
  programRef.current = programState;
  const autoLaunchedRef = useRef(false);
  const beforePptRef = useRef(null);

  // Load initial libraries, prefs & screen info (event-driven status updates instead of aggressive background polling)
  useEffect(() => {
    let alive = true;
    let screenDet = null;
    const onScreenChange = () => getScreenInfo().then(inf => { if (alive) setScreenInfo(inf); });
    const refreshStatus = () => {
      if (!alive) return;
      setProjOpen(isProjectorOpen());
      setRelayStatus(getRelayStatus());
    };
    listBibles().then(l => {
      if (!alive) return;
      setBibles(l);
      if (l.length && !bibleId) setBibleId(l[0].id);
      if (l.length > 1 && !secondaryBibleId) setSecondaryBibleId(l[1].id);
    });
    listPdfDecks().then(l => { if (alive) setPdfDecks(l); });
    loadBoothPrefs().then(p => {
      if (!alive) return;
      setRecentVerses(p.recentVerses);
      setPinnedVerses(p.pinnedVerses);
      setReadingQueue(p.readingQueue);
      setShowOperatorClock(Boolean(p.showOperatorClock));
      setWholeVerseSlides(p.wholeVerseSlides !== false);
      setDefaultAnnounceFooter(p.defaultAnnounceFooter || 'Jesus the Living Bread Church');
      setAnnFooter(p.defaultAnnounceFooter || 'Jesus the Living Bread Church');
      setSavedAnnouncements(p.savedAnnouncements?.length ? p.savedAnnouncements : DEFAULT_ANNOUNCEMENTS);
      if (p.customBgDataUrl) setBgImage(p.customBgDataUrl);
      setPrefsLoaded(true);
    });
    const offInstall = subscribeInstallReady(setInstallReady);
    getScreenInfo().then(info => {
      if (!alive) return;
      setScreenInfo(info);
      if (info.details) {
        screenDet = info.details;
        screenDet.addEventListener('screenschange', onScreenChange);
      }
    });
    const offHealth = subscribeCompanionHealth(refreshStatus);
    if (getCompanionUrl() || isLocalHostOrigin()) {
      probeCompanion(getCompanionUrl() || '').then(refreshStatus);
    }
    addEventListener('focus', refreshStatus);
    addEventListener('online', refreshStatus);
    addEventListener('offline', refreshStatus);
    document.addEventListener('visibilitychange', refreshStatus);
    return () => {
      alive = false;
      offInstall();
      offHealth();
      removeEventListener('focus', refreshStatus);
      removeEventListener('online', refreshStatus);
      removeEventListener('offline', refreshStatus);
      document.removeEventListener('visibilitychange', refreshStatus);
      screenDet?.removeEventListener('screenschange', onScreenChange);
    };
  }, []);

  // Gentle check only while the projector popup is open so closing Screen 2 reflects in status pill
  useEffect(() => {
    if (!projOpen) return;
    const t = setInterval(() => {
      if (!document.hidden) setProjOpen(isProjectorOpen());
    }, 6000);
    return () => clearInterval(t);
  }, [projOpen]);

  // Load saved Run-of-Show and merge newly added setlist songs
  useEffect(() => {
    if (set === undefined || rosLoaded) return;
    const targetId = set?.id || id;
    loadRunOfShow(targetId).then(saved => {
      const setItems = (set?.items || []).map(it => ({
        id: it.id,
        kind: 'song',
        phase: 'worship',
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

  // Persist prefs (lastSetup + settings + Bible pins/recent/queue + announcements)
  useEffect(() => {
    if (!prefsLoaded) return;
    const t = setTimeout(() => {
      saveBoothPrefs({
        recentVerses: recentVerses.slice(0, 12),
        pinnedVerses: pinnedVerses.slice(0, 24),
        readingQueue: readingQueue.slice(0, 30),
        showOperatorClock,
        wholeVerseSlides,
        defaultAnnounceFooter,
        savedAnnouncements: savedAnnouncements.slice(0, 30),
        lastSetup: {
          bg,
          obsMode,
          obsBg,
          sermon,
          announcements: ros.filter(r => r.kind === 'announcement').slice(0, 10),
        },
      });
    }, 300);
    return () => clearTimeout(t);
  }, [prefsLoaded, recentVerses, pinnedVerses, readingQueue, showOperatorClock, wholeVerseSlides, defaultAnnounceFooter, savedAnnouncements, bg, obsMode, obsBg, sermon, ros]);

  // Persist local UI toggles
  useEffect(() => { localStorage.setItem('livingbread:booth:pvmode', previewMode ? '1' : '0'); }, [previewMode]);
  useEffect(() => { localStorage.setItem('livingbread:booth:lines', String(linesPerSlide)); }, [linesPerSlide]);
  useEffect(() => { localStorage.setItem('livingbread:booth:bilingual', bilingual ? '1' : '0'); }, [bilingual]);
  useEffect(() => { localStorage.setItem('livingbread:booth:obs', obsMode); }, [obsMode]);
  useEffect(() => { localStorage.setItem('livingbread:booth:obsbg', obsBg); }, [obsBg]);
  useEffect(() => { localStorage.setItem('livingbread:booth:bg', bg); }, [bg]);
  useEffect(() => { localStorage.setItem('livingbread:booth:autolaunch', autoLaunch ? '1' : '0'); }, [autoLaunch]);
  useEffect(() => { localStorage.setItem('livingbread:booth:targetmin', String(timerTargetMin)); }, [timerTargetMin]);

  // Auto-launch projector on Display 2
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

  // Load selected Bible chapters (primary + secondary)
  const activeBible = useMemo(() => bibles.find(b => b.id === bibleId) || bibles[0] || null, [bibles, bibleId]);
  const secondaryBible = useMemo(() => bibles.find(b => b.id === secondaryBibleId && b.id !== activeBible?.id) || null, [bibles, secondaryBibleId, activeBible?.id]);

  // Auto-clear stale Bible import prompt error once a Bible is loaded
  useEffect(() => {
    if (activeBible && quickErr) setQuickErr('');
  }, [activeBible?.id]);

  useEffect(() => {
    if (!activeBible?.id) { setChapterData(null); return; }
    getBibleChapter(activeBible.id, bookNum, chapNum).then(ch => {
      setChapterData(ch);
      if (ch?.verses?.length) {
        const lastN = ch.verses[ch.verses.length - 1].n;
        setVerseStart(vs => Math.min(vs || 1, lastN));
        setVerseEnd(ve => Math.min(Math.max(ve || 1, 1), lastN));
      }
    });
  }, [activeBible?.id, bookNum, chapNum]);

  useEffect(() => {
    if (!secondaryBible?.id) { setSecondaryChapterData(null); return; }
    getBibleChapter(secondaryBible.id, bookNum, chapNum).then(setSecondaryChapterData);
  }, [secondaryBible?.id, bookNum, chapNum]);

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
      if (activeItem.verses?.length) {
        return buildDualScriptureSlides(activeItem.title, activeItem.verses, activeItem.secondaryVerses || [], activeItem.langMode || 'tl', 150, wholeVerseSlides);
      }
      return activeItem.slides || [];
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
        heading: activeItem.title || 'PowerPoint / Canva Handoff',
        lines: ['Switch to PowerPoint / Canva (Alt+Tab)'],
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
  }, [activeItem, songData, wholeVerseSlides]);

  useEffect(() => {
    if (activeSlides.length > 0 && slideIdx >= activeSlides.length) {
      setSlideIdx(activeSlides.length - 1);
    }
  }, [activeItem?.id, activeSlides.length, slideIdx]);

  const safeSlideIdx = Math.min(slideIdx, Math.max(0, activeSlides.length - 1));
  const curSlide = activeSlides[safeSlideIdx] || null;

  // Derived Preview state (staged slide before hitting Go Live / Space)
  const previewState = useMemo(() => makeBroadcastState({
    kind: curSlide?.kind || 'blank',
    mode: curSlide ? 'normal' : 'logo',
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
    obsLayer,
    obsUpNext,
    sermon,
    itemId: activeItem?.id || '',
    slideIdx: safeSlideIdx,
  }), [curSlide, bg, bgImage, obsMode, obsLayer, obsUpNext, sermon, activeItem?.id, safeSlideIdx]);

  // Helper to commit Program (Live) state — strictly strips whispers and operator data
  const commitLive = (nextPreview, overrides = {}) => {
    const promoted = stageSlideToLive(nextPreview, programRef.current, {
      bg,
      bgImage,
      obsMode,
      obsLayer,
      obsUpNext,
      sermon,
      ...overrides,
    });
    programRef.current = promoted;
    setProgramState(promoted);
    if (rosLoaded) {
      publishBoothState(id, promoted, { remotePin, sections: songData.sections });
    }
  };

  // In Direct Live mode (previewMode OFF), any selection or output change publishes immediately
  useEffect(() => {
    if (!rosLoaded || previewMode || pptHandoffActive) return;
    commitLive(previewState, { mode });
  }, [previewState, mode, previewMode, rosLoaded, pptHandoffActive]);

  // Push independent OBS layer / bg / mode changes immediately even in Preview/Program mode
  useEffect(() => {
    if (!rosLoaded || !previewMode) return;
    const updated = makeBroadcastState({
      ...programRef.current,
      mode: pptHandoffActive ? 'logo' : mode,
      bg,
      bgImage,
      obsMode,
      obsLayer: pptHandoffActive ? 'hidden' : obsLayer,
      obsUpNext,
      sermon,
    }, programRef.current);
    programRef.current = updated;
    setProgramState(updated);
    publishBoothState(id, updated, { remotePin, sections: songData.sections });
  }, [mode, bg, bgImage, obsMode, obsLayer, obsUpNext, sermon, pptHandoffActive, rosLoaded]);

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

  // Record a scripture reference in Recent list
  const pushRecentVerse = ref => {
    const clean = String(ref || '').trim();
    if (!clean) return;
    setRecentVerses(prev => [clean, ...prev.filter(x => x.toLowerCase() !== clean.toLowerCase())].slice(0, 12));
  };

  const togglePinVerse = ref => {
    const clean = String(ref || '').trim();
    if (!clean) return;
    setPinnedVerses(prev => {
      const exists = prev.some(x => x.ref.toLowerCase() === clean.toLowerCase());
      if (exists) return prev.filter(x => x.ref.toLowerCase() !== clean.toLowerCase());
      return [{ id: 'pin-' + uid(), label: clean, ref: clean }, ...prev].slice(0, 24);
    });
  };

  // Navigation & Go Live helpers
  const selectItem = (itemId, goLiveNow = false) => {
    setSelId(itemId);
    setSlideIdx(0);
    setPptHandoffActive(false);
    if (!previewMode || goLiveNow) setMode('normal');
  };

  const handleGoLive = () => {
    setPptHandoffActive(false);
    setMode('normal');
    commitLive(previewState, { mode: 'normal' });
    // Advance preview pointer smoothly if possible when live already matches preview
  };

  const isPreviewLive = programState.itemId === previewState.itemId
    && programState.slideIdx === previewState.slideIdx
    && programState.heading === previewState.heading
    && (programState.lines || []).join('|') === (previewState.lines || []).join('|')
    && mode === 'normal'
    && !pptHandoffActive;

  const stepSlide = (delta, autoPromote = false) => {
    if (!activeItem) return;
    setPptHandoffActive(false);
    setMode('normal');
    const next = safeSlideIdx + delta;
    let nextItemId = activeItem.id;
    let nextIdx = next;
    if (next < 0) {
      const idx = ros.findIndex(x => x.id === activeItem.id);
      if (idx > 0) { nextItemId = ros[idx - 1].id; nextIdx = 999; setSelId(nextItemId); setSlideIdx(nextIdx); }
      return;
    }
    if (next >= activeSlides.length) {
      const idx = ros.findIndex(x => x.id === activeItem.id);
      if (delta > 0 && idx >= 0 && idx < ros.length - 1) {
        selectItem(ros[idx + 1].id, autoPromote);
      }
      return;
    }
    setSlideIdx(nextIdx);
    if (autoPromote && !previewMode) return;
    if (autoPromote && previewMode) {
      const s = activeSlides[nextIdx];
      if (s) {
        commitLive(makeBroadcastState({
          kind: s.kind || 'blank',
          mode: 'normal',
          heading: s.heading || '',
          lines: s.lines || [],
          secondary: s.secondary || [],
          footer: s.footer || '',
          part: s.part || 0,
          total: s.total || 0,
          pdfKey: s.pdfKey || '',
          countdownTo: s.countdownTo || 0,
          countdownLabel: s.countdownLabel || 'Worship starts in',
          itemId: activeItem.id,
          slideIdx: nextIdx,
        }), { mode: 'normal' });
      }
    }
  };

  const spaceAdvance = () => {
    if (previewMode && !isPreviewLive) {
      handleGoLive();
    } else {
      stepSlide(1, true);
    }
  };

  const jumpSection = secIdx => {
    const sec = songData.sections.find(s => s.idx === secIdx);
    if (!sec) return;
    setPptHandoffActive(false);
    setMode('normal');
    setSlideIdx(sec.firstSlideIdx);
  };

  // One-click PPT / Canva Handoff toggle
  const togglePptHandoff = () => {
    if (pptHandoffActive) {
      setPptHandoffActive(false);
      setObsLayer(beforePptRef.current?.obsLayer || 'follow');
      setMode(beforePptRef.current?.mode || 'normal');
      toast('Returned from PPT / Canva handoff');
      return;
    }
    beforePptRef.current = { obsLayer, mode };
    setPptHandoffActive(true);
    setMode('logo');
    setObsLayer('hidden');
    commitLive(makeBroadcastState({ kind: 'ppt_handoff', mode: 'logo', obsLayer: 'hidden', heading: 'PowerPoint / Canva' }), { mode: 'logo', obsLayer: 'hidden' });
    toast('PPT / Canva Handoff active — OBS hidden');
  };

  // Quick Macro jump
  const jumpMacro = macroKey => {
    const targetIdx = findMacroTargetIndex(ros, macroKey);
    if (targetIdx < 0 || !ros[targetIdx]) {
      toast('No matching cue in queue yet — try Load Template', true);
      return;
    }
    selectItem(ros[targetIdx].id);
    if (ros[targetIdx].kind === 'ppt_handoff' && !pptHandoffActive) {
      togglePptHandoff();
    }
    toast(`Jumped to ${ros[targetIdx].title}`);
  };

  // Listen to incoming stage cues, member whispers & remote commands
  const cmdRef = useRef();
  cmdRef.current = msg => {
    if (!msg) return;
    if (msg.type === 'whisper' && msg.direction === 'to-booth') {
      const ts = Number(msg.whisperStamp || msg.stamp || Date.now());
      if (ts <= lastMemberWhisper.current) return;
      lastMemberWhisper.current = ts;
      const txt = String(msg.whisper ?? msg.value ?? '').trim();
      if (txt) setMemberWhisper({ text: txt, from: msg.whisperFrom || msg.from || 'Member', at: ts });
      return;
    }
    if (msg.stamp === lastRemoteCmd.current) return;
    if (msg.type === 'cmd') {
      lastRemoteCmd.current = msg.stamp || Date.now();
      if (msg.cmd === 'next') spaceAdvance();
      else if (msg.cmd === 'prev') stepSlide(-1, true);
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

  // Listen to Firestore soft stage cues & whispers (never yanks slides automatically)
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

  // Keyboard shortcuts
  const keyRef = useRef();
  keyRef.current = e => {
    if (e.ctrlKey || e.metaKey || e.altKey || addModal || qrOpen || settingsOpen) return;
    if (e.target.closest?.('input,textarea,select,[contenteditable]')) return;
    if (e.key === '/') { e.preventDefault(); quickRefInput.current?.focus(); return; }
    if (e.key === 's' || e.key === 'S') { e.preventDefault(); setLeftTab('songs'); setTimeout(() => songSearchInput.current?.focus(), 20); return; }
    if (e.key === ' ') { e.preventDefault(); spaceAdvance(); }
    else if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); stepSlide(1, !previewMode); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); stepSlide(-1, !previewMode); }
    else if (e.key === 'c' || e.key === 'C') setMode(m => (m === 'clear_text' ? 'normal' : 'clear_text'));
    else if (e.key === 'b' || e.key === 'B') setMode(m => (m === 'black' ? 'normal' : 'black'));
    else if (e.key === 'l' || e.key === 'L') setMode(m => (m === 'logo' ? 'normal' : 'logo'));
    else if (/^[1-9]$/.test(e.key)) {
      const sec = songData.sections[Number(e.key) - 1];
      if (sec) jumpSection(sec.idx);
    }
  };
  useEffect(() => { const f = e => keyRef.current(e); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);

  // Load & project a parsed Bible reference (ranges supported, empty merged tags auto-skipped)
  const loadBibleRef = async (refStr, queueOnly = false) => {
    setQuickErr('');
    if (!activeBible) {
      setQuickErr('Import your Tagalog XML Bible first in the Bible tab.');
      setLeftTab('scripture');
      return false;
    }
    const parsed = parseBibleRef(refStr);
    if (!parsed) {
      setQuickErr('Try format like "Juan 3:16-18" or "Mga Awit 23:1-6".');
      return false;
    }
    const ch = await getBibleChapter(activeBible.id, parsed.bookNumber, parsed.chapter);
    const vs = extractBibleRange(ch, parsed.verseStart, parsed.verseEnd);
    if (!vs.length) {
      setQuickErr(`Verse not found in ${parsed.bookNameTl} ${parsed.chapter}`);
      return false;
    }
    let secVs = [];
    if (secondaryBible && (bibleLang === 'en' || bibleLang === 'bilingual')) {
      const secCh = await getBibleChapter(secondaryBible.id, parsed.bookNumber, parsed.chapter);
      secVs = extractBibleRange(secCh, parsed.verseStart, parsed.verseEnd);
    }
    const range = vs.length === 1 ? `${vs[0].n}` : `${vs[0].n}–${vs[vs.length - 1].n}`;
    const refLabel = `${parsed.bookNameTl} ${parsed.chapter}:${range}`;
    const slides = buildDualScriptureSlides(refLabel, vs, secVs, secVs.length ? bibleLang : 'tl', 150, wholeVerseSlides);
    const newItem = {
      id: 'scr-' + uid(),
      kind: 'scripture',
      phase: 'sermon',
      title: refLabel,
      verses: vs,
      secondaryVerses: secVs,
      langMode: secVs.length ? bibleLang : 'tl',
      slides,
    };
    setRos(o => [...o, newItem]);
    pushRecentVerse(refLabel);
    if (!queueOnly) {
      selectItem(newItem.id);
      if (previewMode) {
        toast(`Staged: ${refLabel} (press Space to go live)`);
      } else {
        toast(`Live: ${refLabel}`);
      }
    } else {
      toast(`Queued: ${refLabel}`);
    }
    return true;
  };

  const submitQuickBible = async e => {
    e.preventDefault();
    const ok = await loadBibleRef(quickRef, false);
    if (ok) {
      setQuickRef('');
      quickRefInput.current?.blur();
    }
  };

  // Drag-and-drop ROS reordering
  const handleDropRos = toIdx => {
    if (dragIdx < 0 || dragIdx === toIdx) { setDragIdx(-1); setDragOverIdx(-1); return; }
    setRos(o => {
      const next = [...o];
      const [moved] = next.splice(dragIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
    setDragIdx(-1);
    setDragOverIdx(-1);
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

  const loadTemplate = () => {
    const setItems = (set?.items || []).map(it => ({
      id: it.id,
      kind: 'song',
      phase: 'worship',
      title: it.title,
      artist: it.artist || '',
      key: it.key || '',
      chart: it.chart || '',
      order: it.order || [],
      songId: it.songId || '',
    }));
    const tpl = buildServiceTemplate(setItems);
    setRos(tpl);
    setSelId(tpl[0]?.id || '');
    setSlideIdx(0);
    toast('Loaded full Sunday service template');
  };

  // Actions
  const handleLaunchProjector = async () => {
    let info = screenInfo;
    if (info.supported && info.permission !== 'granted') {
      try {
        info = await requestDisplayDetails();
        setScreenInfo(info);
      } catch {}
    }
    const res = launchProjectorWindow(id, info);
    if (!res.ok) {
      await navigator.clipboard?.writeText(`${location.origin}/show/${id}`).catch(() => {});
      toast('Popup blocked — projector link copied.', true);
      return;
    }
    setProjOpen(true);
    setTimeout(() => { try { window.focus(); } catch {} }, 350);
    toast(res.placedOnExternal ? 'Projector opened on Display 2' : info.isExtended ? 'Projector opened — move to Display 2 if needed and press F11' : 'Single display detected — open on extended HDMI for dual-screen');
  };

  const obsUrl = `${location.origin}/obs/${id}?style=${obsMode}&bg=${obsBg}`;
  const localOrigin = relayStatus === 'local' ? companionApiOrigin() : '';
  const localObsUrl = localOrigin && localOrigin !== location.origin
    ? `${localOrigin}/obs/${id}?style=${obsMode}&bg=${obsBg}`
    : '';
  const copyObsUrl = async (target = obsUrl, isLocalTarget = false) => {
    const schemeHint = isLocalTarget || /^http:\/\/(localhost|127\.0\.0\.1)/i.test(target)
      ? ' (use http:// in OBS)'
      : ' (no login or server needed)';
    try {
      await navigator.clipboard.writeText(target);
      toast(`Copied OBS ${obsMode === 'full' ? 'Full' : 'Lower-Third'} (${obsBg}) URL${schemeHint}`);
    } catch {
      toast(target);
    }
  };

  const addSpontaneousSong = song => {
    const exists = ros.find(r => r.kind === 'song' && r.songId === song.id);
    if (exists) { selectItem(exists.id); return; }
    const item = {
      id: 'sng-' + uid(),
      kind: 'song',
      phase: 'worship',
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
      if (!bibleId) setBibleId(meta.id);
      else setSecondaryBibleId(meta.id);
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
    const vs = extractBibleRange(chapterData, a, b);
    if (!vs.length) { toast('No non-empty verses in that range', true); return; }
    const secVs = secondaryChapterData && (bibleLang === 'en' || bibleLang === 'bilingual')
      ? extractBibleRange(secondaryChapterData, a, b)
      : [];
    const label = `${book?.name || `Book ${bookNum}`} ${chapNum}:${vs.length === 1 ? vs[0].n : `${vs[0].n}–${vs[vs.length - 1].n}`}`;
    const item = {
      id: 'scr-' + uid(),
      kind: 'scripture',
      phase: 'sermon',
      title: label,
      verses: vs,
      secondaryVerses: secVs,
      langMode: secVs.length ? bibleLang : 'tl',
      slides: buildDualScriptureSlides(label, vs, secVs, secVs.length ? bibleLang : 'tl', 150, wholeVerseSlides),
    };
    setRos(o => [...o, item]);
    pushRecentVerse(label);
    if (!queueOnly) { selectItem(item.id); toast(previewMode ? `Staged: ${label}` : `Live: ${label}`); }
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
      const item = { id: 'pdfi-' + uid(), kind: 'pdf', phase: 'sermon', title: deck.title, deckId: deck.id, pages: deck.pages };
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
    r.onload = () => {
      const url = String(r.result || '');
      setBgImage(url);
      saveBoothPrefs({ customBgDataUrl: url });
      toast('Custom background saved locally');
    };
    r.readAsDataURL(f);
  };

  // Export / Import Service Pack (.json)
  const handleExportPack = () => {
    const pack = exportServicePack({
      title: set?.title || 'Sunday Service',
      date: set?.date || new Date().toISOString().slice(0, 10),
      bg,
      obsMode,
      sermon,
      bibleReadings: readingQueue,
      announcements: ros.filter(r => r.kind === 'announcement'),
      items: ros,
    });
    const blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(pack.title || 'service-pack').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    toast('Exported Service Pack (.json)');
  };

  const handleImportPack = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text());
      const res = validateServicePack(raw);
      if (!res.ok) { toast(res.error, true); return; }
      const p = res.pack;
      setBg(p.bg);
      setObsMode(p.obsMode);
      setSermon(p.sermon);
      if (p.bibleReadings.length) setReadingQueue(p.bibleReadings);
      if (p.items.length) { setRos(p.items); setSelId(p.items[0].id); setSlideIdx(0); }
      toast(`Imported "${p.title}" (${p.items.length} cues)`);
    } catch {
      toast('Could not read Service Pack JSON.', true);
    }
  };

  // One-tap Duplicate Last Week's Setup
  const handleDuplicateLastWeek = async () => {
    const [prevList, prefs] = await Promise.all([listBoothSets(id), loadBoothPrefs()]);
    const src = prefs.lastSetup;
    const prevSet = prevList[0];
    if (!src && !prevSet) { toast('No previous booth setup saved yet.', true); return; }
    if (src?.bg) setBg(src.bg);
    if (src?.obsMode) setObsMode(src.obsMode);
    if (src?.obsBg) setObsBg(src.obsBg);
    if (src?.sermon) setSermon(src.sermon);
    const annSource = src?.announcements?.length
      ? src.announcements
      : (prevSet?.items || []).filter(i => i.kind === 'announcement');
    if (annSource.length) {
      setRos(cur => {
        const existingTitles = new Set(cur.map(c => c.title));
        const extra = annSource.filter(a => !existingTitles.has(a.title)).map(a => ({ ...a, id: 'ann-' + uid() }));
        return [...cur, ...extra];
      });
    }
    toast('Copied last week’s background, OBS, sermon & announcements');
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

  const allPinned = [...pinnedVerses, ...PINNED_VERSE_PRESETS.filter(p => !pinnedVerses.some(x => x.ref.toLowerCase() === p.ref.toLowerCase()))];

  // Built-in Announcements Editor helpers
  const loadAnnounceIntoEditor = item => {
    setAnnEditId(item?.id || '');
    setAnnTitle(item?.title || '');
    setAnnBody(item?.body || '');
    setAnnFooter(item?.footer ?? defaultAnnounceFooter);
    setLeftTab('announce');
  };

  const upsertAnnounceCue = (goLiveNow = false) => {
    const title = annTitle.trim() || 'Church Announcement';
    const body = annBody.trim();
    const footer = annFooter.trim();
    if (annEditId && ros.some(r => r.id === annEditId)) {
      setRos(cur => cur.map(r => (r.id === annEditId ? { ...r, title, body, footer } : r)));
      selectItem(annEditId, goLiveNow);
      toast(`Updated announcement: "${title}"`);
    } else {
      const nextItem = { id: 'ann-' + uid(), kind: 'announcement', phase: 'closing', title, body, footer };
      setRos(cur => [...cur, nextItem]);
      setAnnEditId(nextItem.id);
      selectItem(nextItem.id, goLiveNow);
      toast(previewMode && !goLiveNow ? `Staged announcement: "${title}"` : `Added announcement: "${title}"`);
    }
  };

  const saveAnnouncePreset = () => {
    const title = annTitle.trim() || 'Church Announcement';
    const body = annBody.trim();
    const footer = annFooter.trim() || defaultAnnounceFooter;
    const nextPreset = { id: 'preset-' + uid(), title, body, footer };
    setSavedAnnouncements(cur => [nextPreset, ...cur.filter(x => x.title.toLowerCase() !== title.toLowerCase())].slice(0, 30));
    toast(`Saved preset: "${title}"`);
  };

  if (set === undefined) return <div class="lbw-booth"><Loading /></div>;

  return (
    <div class="lbw-booth">
      {/* Top Broadcast Bar + Optional Operator-Only Service Clock */}
      <header class="lbw-booth-top">
        <div class="lbw-bt-left">
          <button type="button" class="lbw-btn-ghost" onClick={() => go('/booth')}>
            <Icon n="back" /> <span>Booth</span>
          </button>
          <span class="lbw-bt-sep" aria-hidden="true">/</span>
          <b class="lbw-bt-title">{set?.title || 'Tech Booth'}</b>
        </div>

        {/* Optional Operator-Only Service Clock & Timer (off by default; unmounted when disabled) */}
        {showOperatorClock && <OperatorClock targetMin={timerTargetMin} onTargetMin={setTimerTargetMin} />}

        <div class="lbw-bt-right">
          <button type="button" class="lbw-btn-ghost" onClick={() => setQrOpen(true)}>QR Remote</button>
          <button type="button" class="lbw-btn-ghost" onClick={() => copyObsUrl()} title={isLocalHostOrigin() ? 'Copies http://localhost:3000 OBS URL (use http://, not https://)' : 'Copies public https:// OBS Browser Source URL (no login or server needed)'}>OBS Link</button>
          {installReady && (
            <button type="button" class="lbw-btn-ghost" onClick={() => promptDesktopInstall()}>Install Booth</button>
          )}
          <button type="button" class="lbw-btn-ghost" onClick={() => setSettingsOpen(true)} title="Tech Booth settings">
            <Icon n="gear" /> <span>Settings</span>
          </button>
          <button type="button" class="lbw-btn-primary" onClick={handleLaunchProjector}>
            <Icon n="tv" /> <span>{projOpen ? 'Focus Projector' : 'Launch Projector'}</span>
          </button>
        </div>
      </header>

      {isLocal && (
        <div class="lbw-local-banner" role="status">
          <span><b>Local Relay Mode (no Firebase config):</b> Showing local sample data on this PC. For cloud songs, setlists &amp; direct OBS links, run Booth at <a href="https://lbw.tulpho.workers.dev/booth" rel="noreferrer">lbw.tulpho.workers.dev/booth</a>.</span>
        </div>
      )}

      {/* Offline Health Pill + Quick Service Macros */}
      <div class="lbw-subbar">
        <div class="lbw-health-pill" role="status">
          <span class="ok">Local OK</span>
          <span>·</span>
          <span class={projOpen ? 'ok' : ''}>Projector: {projOpen ? 'Open' : 'Closed'}</span>
          <span>·</span>
          <span class={relayStatus === 'local' ? 'ok' : relayStatus === 'cloud' ? 'warn' : ''}>
            OBS Relay: {relayStatus === 'local' ? 'Local' : relayStatus === 'cloud' ? 'Cloud' : 'Offline'}
          </span>
          <span>·</span>
          <span class={activeBible ? 'ok' : 'warn'}>Bible: {activeBible ? 'Loaded' : 'None'}</span>
          {memberWhisper && (
            <>
              <span>·</span>
              <button type="button" class="lbw-cue-inline" onClick={() => setMemberWhisper(null)}>
                From {memberWhisper.from}: {memberWhisper.text} ×
              </button>
            </>
          )}
          {stageCue && (
            <>
              <span>·</span>
              <button type="button" class="lbw-cue-inline" onClick={() => setStageCue(null)}>
                Cue: {stageCue.text} ({stageCue.from}) ×
              </button>
            </>
          )}
        </div>

        <div class="lbw-macro-bar" role="group" aria-label="Service Phase Macros">
          {SERVICE_MACROS.map(([k, lbl]) => (
            <button key={k} type="button" class="lbw-mini-btn" onClick={() => jumpMacro(k)}>{lbl}</button>
          ))}
          <button type="button" class={'lbw-mini-btn' + (pptHandoffActive ? ' is-ppt-on' : '')} onClick={togglePptHandoff}>
            {pptHandoffActive ? 'Exit PPT Mode' : 'PPT / Canva'}
          </button>
        </div>
      </div>

      {/* Prominent PPT / Canva Handoff Banner */}
      {pptHandoffActive && (
        <div class="lbw-ppt-banner" role="alert">
          <b>SWITCH TO PPT / CANVA</b>
          <span>Projector holds church logo · OBS lower-third hidden cleanly</span>
          <button type="button" class="lbw-btn-amber" onClick={togglePptHandoff}>Return to Worship</button>
        </div>
      )}

      {/* Soft stage song suggestion banner */}
      {stageSongHint && (
        <div class="lbw-stage-hint">
          <span><b>{stageSongHint.from}</b> opened <b>{stageSongHint.title}</b> on stage.</span>
          <div class="row tight">
            <button type="button" class="lbw-btn-amber" onClick={() => { selectItem(stageSongHint.id); setStageSongHint(null); }}>Queue in Booth</button>
            <button type="button" class="lbw-btn-ghost" onClick={() => setStageSongHint(null)}>Dismiss</button>
          </div>
        </div>
      )}

      {/* Prominent Incoming Stage Whisper Alert */}
      {memberWhisper && (
        <div class="lbw-incoming-whisper-banner" role="alert" aria-live="polite">
          <div class="lbw-iw-body">
            <span class="lbw-iw-kicker">WHISPER FROM {memberWhisper.from}</span>
            <strong class="lbw-iw-text">{memberWhisper.text}</strong>
          </div>
          <div class="lbw-iw-acts">
            <button type="button" class="lbw-btn-ghost" onClick={() => { pushStageWhisper('Got it ✓'); setMemberWhisper(null); }}>Got it ✓</button>
            <button type="button" class="lbw-btn-ghost" onClick={() => { pushStageWhisper('Copy that ✓'); setMemberWhisper(null); }}>Copy that ✓</button>
            <button type="button" class="lbw-btn-amber" onClick={() => setMemberWhisper(null)}>Dismiss ×</button>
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
            placeholder="Quick Bible (/): Juan 3:16-18 or Mga Awit 23:1-6, then Enter"
            value={quickRef}
            onInput={e => { setQuickRef(e.target.value); setQuickErr(''); }}
          />
        </label>
        <button type="submit" class="lbw-btn-ghost">Stage Verse</button>
        <button type="button" class={'lbw-btn-toggle' + (bilingual ? ' on' : '')} onClick={() => setBilingual(b => !b)}>
          Bilingual
        </button>
        <button type="button" class={'lbw-btn-toggle' + (previewMode ? ' on' : '')} onClick={() => setPreviewMode(p => !p)} title="Toggle Preview/Program Live mode vs instant live clicks">
          {previewMode ? 'Preview/Live' : 'Direct Live'}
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
            {[['queue', 'Queue'], ['songs', 'Songs'], ['scripture', 'Bible'], ['announce', 'Announce'], ['pdf', 'PDF'], ['bg', 'BG']].map(([k, lbl]) => (
              <button key={k} type="button" role="tab" aria-selected={leftTab === k ? 'true' : 'false'} class={leftTab === k ? 'on' : ''} onClick={() => setLeftTab(k)}>
                {lbl}
              </button>
            ))}
          </div>

          <div class="lbw-left-body">
            {leftTab === 'queue' && (
              <>
                <div class="lbw-panel-head">
                  <h3>Cue Sheet</h3>
                  <div class="row tight">
                    <button type="button" class="lbw-mini-btn" title="Load Sunday Service Template" onClick={loadTemplate}>Template</button>
                    <button type="button" class="lbw-mini-btn" title="Create announcement slide" onClick={() => loadAnnounceIntoEditor(null)}>+Note</button>
                    <button type="button" class="lbw-mini-btn" title="Add countdown" onClick={() => setAddModal('countdown')}>+Timer</button>
                    <button type="button" class="lbw-mini-btn" title="Add PPT handoff" onClick={() => setAddModal('ppt')}>+PPT</button>
                  </div>
                </div>
                <ol class="lbw-ros-list">
                  {ros.length === 0 && <li class="lbw-empty-line">No cues yet. Load Template or add from Songs, Bible, Announce, or PDF tabs.</li>}
                  {ros.map((item, idx) => (
                    <li
                      key={item.id}
                      draggable
                      onDragStart={() => setDragIdx(idx)}
                      onDragOver={e => { e.preventDefault(); setDragOverIdx(idx); }}
                      onDragLeave={() => { if (dragOverIdx === idx) setDragOverIdx(-1); }}
                      onDrop={e => { e.preventDefault(); handleDropRos(idx); }}
                      onDragEnd={() => { setDragIdx(-1); setDragOverIdx(-1); }}
                      class={'lbw-ros-item' + (item.id === activeItem?.id ? ' active' : '') + (dragIdx === idx ? ' dragging' : '') + (dragOverIdx === idx ? ' drag-over' : '')}
                    >
                      <button type="button" class="lbw-ros-btn" onClick={() => selectItem(item.id)}>
                        <span class="lbw-ros-num">{String(idx + 1).padStart(2, '0')}</span>
                        <span class="lbw-ros-meta">
                          <b>{item.title}</b>
                          <small>{item.kind === 'ppt_handoff' ? 'PPT/Canva · hides OBS' : item.kind === 'pdf' ? `PDF · ${item.pages?.length || 0} slides` : item.kind === 'scripture' ? 'Scripture' : item.kind === 'countdown' ? 'Countdown' : item.kind === 'announcement' ? 'Announcement' : [item.key, item.artist].filter(Boolean).join(' · ') || 'Song'}</small>
                        </span>
                      </button>
                      <div class="lbw-ros-acts">
                        {item.kind === 'announcement' && (
                          <button type="button" aria-label="Edit announcement" title="Edit announcement" onClick={() => loadAnnounceIntoEditor(item)}>✎</button>
                        )}
                        <button type="button" aria-label="Move up" disabled={idx === 0} onClick={() => moveRos(idx, -1)}>↑</button>
                        <button type="button" aria-label="Move down" disabled={idx === ros.length - 1} onClick={() => moveRos(idx, 1)}>↓</button>
                        <button type="button" aria-label="Remove" onClick={() => removeRos(item.id)}>×</button>
                      </div>
                    </li>
                  ))}
                </ol>
                <div class="lbw-pack-row">
                  <button type="button" class="lbw-mini-btn" onClick={handleDuplicateLastWeek}>Copy Last Week</button>
                  <button type="button" class="lbw-mini-btn" onClick={handleExportPack}><Icon n="download" /> Export</button>
                  <label class="lbw-mini-btn lbw-file-lbl">
                    <input type="file" accept=".json,application/json" hidden onChange={handleImportPack} />
                    Import
                  </label>
                </div>
              </>
            )}

            {leftTab === 'songs' && (
              <div class="lbw-tab-stack">
                <input ref={songSearchInput} type="search" class="lbw-input" placeholder="Find song (key S)…" value={songQ} onInput={e => setSongQ(e.target.value)} />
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
              <div class="lbw-tab-stack lbw-bible-stack">
                <div class="lbw-bible-bar">
                  <label class="lbw-upload-btn">
                    <input type="file" accept=".xml,text/xml,application/xml" hidden onChange={handleImportXml} />
                    <span>{bibleBusy ? 'Importing…' : '+ XML'}</span>
                  </label>
                  {bibles.length > 0 && (
                    <>
                      <select class="lbw-input grow" value={activeBible?.id || ''} onChange={e => setBibleId(e.target.value)} aria-label="Primary Bible">
                        {bibles.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                      </select>
                      <button type="button" class="lbw-btn-ghost danger" title="Remove selected XML Bible" onClick={async () => { if (!activeBible) return; await deleteBible(activeBible.id); const l = await listBibles(); setBibles(l); setBibleId(l[0]?.id || ''); toast('Bible removed'); }}>×</button>
                    </>
                  )}
                </div>

                {bibles.length > 1 && (
                  <div class="lbw-bible-dual">
                    <select class="lbw-input" value={secondaryBibleId} onChange={e => setSecondaryBibleId(e.target.value)} aria-label="Secondary English Bible">
                      <option value="">No 2nd version</option>
                      {bibles.filter(b => b.id !== activeBible?.id).map(b => <option key={b.id} value={b.id}>2nd: {b.name}</option>)}
                    </select>
                    <div class="lbw-seg compact">
                      {[['tl', 'TL'], ['en', 'EN'], ['bilingual', '2x']].map(([k, lbl]) => (
                        <button key={k} type="button" class={bibleLang === k ? 'on' : ''} onClick={() => setBibleLang(k)}>{lbl}</button>
                      ))}
                    </div>
                  </div>
                )}

                {bibleBusy && <div class="lbw-prog"><i style={{ width: `${Math.round(bibleProg * 100)}%` }} /><span>{bibleBusy}</span></div>}

                {/* Pinned Verses */}
                <div class="lbw-bible-chips">
                  {allPinned.slice(0, 6).map(p => (
                    <button key={p.id} type="button" class="lbw-mini-btn" onClick={() => loadBibleRef(p.ref, false)} title={p.ref}>
                      ★ {p.label}
                    </button>
                  ))}
                </div>

                {readingQueue.length > 0 && (
                  <div class="lbw-pin-row">
                    <small>Readings:</small>
                    {readingQueue.map((r, i) => (
                      <span key={`${r}-${i}`} class="lbw-mini-chip">
                        <button type="button" onClick={() => loadBibleRef(r, false)}>{r}</button>
                        <button type="button" aria-label="Remove reading" onClick={() => setReadingQueue(q => q.filter((_, idx) => idx !== i))}>×</button>
                      </span>
                    ))}
                  </div>
                )}

                <form class="lbw-bible-form-row" onSubmit={e => { e.preventDefault(); if (!readingInput.trim()) return; setReadingQueue(q => [...q, readingInput.trim()].slice(-30)); setReadingInput(''); }}>
                  <input class="lbw-input grow" placeholder="Queue reading (e.g. Awit 23:1-6)" value={readingInput} onInput={e => setReadingInput(e.target.value)} />
                  <button type="submit" class="lbw-mini-btn">+Queue</button>
                </form>

                {!activeBible ? (
                  <p class="lbw-note">Import your Tagalog 2012 XML file (Magandang Balita Biblia) and optional English XML. Stored locally in IndexedDB for offline use.</p>
                ) : (
                  <div class="lbw-bible-grid">
                    <div class="lbw-bible-pick">
                      <select class="lbw-input lbw-bible-book" value={bookNum} onChange={e => { setBookNum(Number(e.target.value)); setChapNum(1); setVerseStart(1); setVerseEnd(1); }} aria-label="Bible book">
                        {(activeBible.books || []).map(b => <option key={b.number} value={b.number}>{b.name}{b.en && b.en !== b.name ? ` (${b.en})` : ''}</option>)}
                      </select>
                      <div class="lbw-bible-chrow">
                        <select class="lbw-input narrow" value={chapNum} onChange={e => { setChapNum(Number(e.target.value)); setVerseStart(1); setVerseEnd(1); }} aria-label="Chapter">
                          {Array.from({ length: (activeBible.books || []).find(b => b.number === bookNum)?.chapters || 1 }, (_, i) => i + 1).map(c => <option key={c} value={c}>Ch.{c}</option>)}
                        </select>
                        <input class="lbw-input tiny" type="number" min="1" value={verseStart} onInput={e => setVerseStart(Math.max(1, Number(e.target.value) || 1))} aria-label="Start verse" />
                        <span>–</span>
                        <input class="lbw-input tiny" type="number" min="1" value={verseEnd} onInput={e => setVerseEnd(Math.max(1, Number(e.target.value) || 1))} aria-label="End verse" />
                      </div>
                    </div>
                    <div class="lbw-bible-acts">
                      <button type="button" class="lbw-btn-primary grow" onClick={() => projectSelectedVerses(false)}>{previewMode ? 'Stage Verse' : 'Show Live'}</button>
                      <button type="button" class="lbw-btn-ghost" onClick={() => projectSelectedVerses(true)}>Queue</button>
                      <button type="button" class="lbw-mini-btn" title="Pin selected verse" onClick={() => {
                        const bk = (activeBible.books || []).find(b => b.number === bookNum)?.name || `Book ${bookNum}`;
                        const a = Math.min(verseStart, verseEnd), b = Math.max(verseStart, verseEnd);
                        togglePinVerse(`${bk} ${chapNum}:${a === b ? a : `${a}-${b}`}`);
                      }}>★</button>
                    </div>

                    <form class="lbw-bible-form-row" onSubmit={async e => { e.preventDefault(); const hits = await searchBibleVerses(activeBible, bibleSearchQ); setBibleHits(hits); }}>
                      <input class="lbw-input grow" type="search" placeholder="Search keyword (e.g. pag-ibig)…" value={bibleSearchQ} onInput={e => { setBibleSearchQ(e.target.value); if (!e.target.value) setBibleHits([]); }} />
                      <button type="submit" class="lbw-btn-ghost">Find</button>
                    </form>

                    {bibleHits.length > 0 ? (
                      <ul class="lbw-verse-list">
                        {bibleHits.map(h => (
                          <li key={h.ref}>
                            <button type="button" onClick={() => loadBibleRef(h.ref, false)}>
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

            {leftTab === 'announce' && (
              <div class="lbw-tab-stack lbw-announce-editor">
                <div class="lbw-panel-head">
                  <h3>{annEditId ? 'Edit Announcement' : 'New Announcement'}</h3>
                  <button type="button" class="lbw-mini-btn" onClick={() => { setAnnEditId(''); setAnnTitle(''); setAnnBody(''); setAnnFooter(defaultAnnounceFooter); }}>New Blank</button>
                </div>
                <input class="lbw-input" placeholder="Slide Title (e.g. Midweek Prayer)" value={annTitle} onInput={e => setAnnTitle(e.target.value)} />
                <textarea class="lbw-textarea" rows="4" placeholder="Announcement lines (one per line)…" value={annBody} onInput={e => setAnnBody(e.target.value)} />
                <input class="lbw-input" placeholder="Footer (e.g. Jesus the Living Bread Church)" value={annFooter} onInput={e => setAnnFooter(e.target.value)} />
                <div class="lbw-announce-btns">
                  <button type="button" class="lbw-btn-primary grow" onClick={() => upsertAnnounceCue(false)}>
                    {annEditId ? 'Update Slide' : (previewMode ? 'Stage in Cue Sheet' : 'Add & Go Live')}
                  </button>
                  <button type="button" class="lbw-btn-ghost" onClick={saveAnnouncePreset}>Save Preset</button>
                </div>
                <div class="lbw-panel-head">
                  <h3>Saved Presets</h3>
                  <small class="quiet">{savedAnnouncements.length}</small>
                </div>
                <div class="lbw-chip-list">
                  {savedAnnouncements.map(pr => (
                    <div key={pr.id} class="lbw-song-chip row">
                      <button type="button" class="plain" onClick={() => {
                        setAnnEditId('');
                        setAnnTitle(pr.title || '');
                        setAnnBody(pr.body || '');
                        setAnnFooter(pr.footer || defaultAnnounceFooter);
                      }}>
                        <b>{pr.title}</b>
                        <span>{String(pr.body || '').replace(/\n+/g, ' · ') || pr.footer}</span>
                      </button>
                      <button type="button" class="lbw-mini-btn" onClick={() => {
                        const item = { id: 'ann-' + uid(), kind: 'announcement', phase: 'closing', title: pr.title, body: pr.body, footer: pr.footer || defaultAnnounceFooter };
                        setRos(o => [...o, item]);
                        selectItem(item.id);
                        toast(`Queued: ${pr.title}`);
                      }}>+Cue</button>
                      <button type="button" class="lbw-mini-x" aria-label="Delete preset" onClick={() => setSavedAnnouncements(cur => cur.filter(x => x.id !== pr.id))}>×</button>
                    </div>
                  ))}
                </div>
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
                        const item = { id: 'pdfi-' + uid(), kind: 'pdf', phase: 'sermon', title: d.title, deckId: d.id, pages: d.pages };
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
                    onClick={() => { setBg(b.id); setBgImage(''); saveBoothPrefs({ customBgDataUrl: '' }); }}
                  >
                    <span>{b.label}</span>
                    {b.type === 'motion' && <small>Calm motion</small>}
                    {b.motif === 'cross' && <small>Cross still</small>}
                  </button>
                ))}
                <label class="lbw-bg-tile lbw-bg-upload">
                  <input type="file" accept="image/*" hidden onChange={handleBgImage} />
                  <span>{bgImage ? 'Replace Image' : 'Custom Image'}</span>
                  <small>Saved locally</small>
                </label>
              </div>
            )}
          </div>
        </aside>

        {/* Center: Preview + Program Monitors + Section Jump + Clipped Slide Strip */}
        <section class="lbw-panel lbw-center">
          <div class="lbw-previews">
            <div class={'lbw-preview-box' + (!isPreviewLive && previewMode ? ' staged' : '')}>
              <div class="lbw-pv-label">
                <span class="lbw-pv-state is-next">{previewMode ? 'PREVIEW (STAGED)' : 'SELECTED'}</span>
                <span class="lbw-pv-count">{activeSlides.length ? `${safeSlideIdx + 1} / ${activeSlides.length}` : '0 / 0'}</span>
              </div>
              <SlideCanvas state={previewState} compact />
            </div>
            <div class={'lbw-preview-box live' + (programState.mode === 'normal' && !pptHandoffActive ? ' on-air' : '')}>
              <div class="lbw-pv-label">
                <span class={'lbw-pv-state' + (programState.mode === 'normal' && !pptHandoffActive ? ' on-air' : '')}>
                  {pptHandoffActive ? 'PPT HANDOFF' : programState.mode === 'normal' ? 'PROGRAM · ON AIR' : programState.mode === 'black' ? 'BLACKOUT' : programState.mode === 'logo' ? 'LOGO HOLD' : 'CLEAR TEXT'}
                </span>
                <span class="lbw-pv-count">{obsLayer === 'hidden' ? 'OBS HIDDEN' : obsLayer === 'sermon' ? 'OBS SERMON' : obsLayer === 'upnext' ? 'OBS UP NEXT' : 'OBS FOLLOW'}</span>
              </div>
              <SlideCanvas state={programState} compact />
            </div>
          </div>

          {/* Persistent Panic / Go Live Bar */}
          <div class="lbw-panic-bar">
            <button type="button" onClick={() => stepSlide(-1, true)}>← Prev</button>
            <button type="button" class={'lbw-go-live' + (!isPreviewLive && previewMode ? ' ready' : '')} onClick={spaceAdvance}>
              {previewMode && !isPreviewLive ? 'GO LIVE (Space)' : 'Next Live (Space)'}
            </button>
            <button type="button" class={mode === 'clear_text' ? 'active-amber' : ''} onClick={() => setMode(m => (m === 'clear_text' ? 'normal' : 'clear_text'))}>Clear (C)</button>
            <button type="button" class={mode === 'black' ? 'active-crimson' : ''} onClick={() => setMode(m => (m === 'black' ? 'normal' : 'black'))}>Black (B)</button>
            <button type="button" class={mode === 'logo' ? 'active-amber' : ''} onClick={() => setMode(m => (m === 'logo' ? 'normal' : 'logo'))}>Logo (L)</button>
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
              <span class="lbw-kbd-hint">Space Live/Next · ← Prev · C Clear · B Black · L Logo · S Song · / Bible</span>
            </div>
            <div class="lbw-slide-strip">
              {activeItem?.kind === 'pdf' ? (
                (activeItem.pages || []).map((p, i) => (
                  <button
                    key={p.key}
                    type="button"
                    class={'lbw-slide-card is-pdf' + (i === safeSlideIdx ? ' active' : '')}
                    onClick={() => { setPptHandoffActive(false); setMode('normal'); setSlideIdx(i); }}
                  >
                    {pdfThumbs[p.key] ? <img src={pdfThumbs[p.key]} alt={`Slide ${i + 1}`} /> : <span class="lbw-thumb-ph">Slide {i + 1}</span>}
                    <small>Slide {i + 1}</small>
                  </button>
                ))
              ) : activeSlides.map((s, i) => (
                <button
                  key={i}
                  type="button"
                  class={'lbw-slide-card' + (i === safeSlideIdx ? ' active' : '')}
                  onClick={() => { setPptHandoffActive(false); setMode('normal'); setSlideIdx(i); }}
                >
                  <small>{s.secName || s.heading || `Slide ${i + 1}`}{s.kind !== 'scripture' && s.total > 1 ? ` · ${i + 1}/${s.total}` : ''}</small>
                  <p>{(s.lines || []).join('\n') || (s.kind === 'countdown' ? 'Countdown timer' : s.kind === 'ppt_handoff' ? 'Switch to PowerPoint / Canva' : s.heading)}</p>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right: Independent OBS Controls + Format + Silent Stage Whispers */}
        <aside class="lbw-panel lbw-controls">
          <div class="lbw-ctrl-group">
            <div class="lbw-panel-head">
              <h3>Lines / Slide</h3>
              <div class="lbw-seg compact">
                {[2, 3, 4].map(n => (
                  <button key={n} type="button" class={linesPerSlide === n ? 'on' : ''} onClick={() => { setLinesPerSlide(n); setSlideIdx(0); }}>{n}</button>
                ))}
              </div>
            </div>
          </div>

          <div class="lbw-ctrl-group lbw-obs-box">
            <div class="lbw-panel-head">
              <h3>OBS / FB Live</h3>
              <div class="lbw-seg compact">
                <button type="button" class={obsMode === 'lower' ? 'on' : ''} onClick={() => setObsMode('lower')}>Lower</button>
                <button type="button" class={obsMode === 'full' ? 'on' : ''} onClick={() => setObsMode('full')}>Full</button>
              </div>
            </div>
            <div class="lbw-seg">
              {[['follow', 'Follow'], ['hidden', 'Hide'], ['upnext', 'Up Next'], ['sermon', 'Sermon']].map(([k, lbl]) => (
                <button key={k} type="button" class={obsLayer === k ? 'on' : ''} onClick={() => { setPptHandoffActive(false); setObsLayer(k); }}>{lbl}</button>
              ))}
            </div>
            {obsLayer === 'upnext' && (
              <input class="lbw-input" placeholder="Coming up next text…" value={obsUpNext} onInput={e => setObsUpNext(e.target.value)} />
            )}
            {obsLayer === 'sermon' && (
              <div class="lbw-sermon-fields">
                <input class="lbw-input" placeholder="Speaker (e.g. Ptr. Juan Dela Cruz)" value={sermon.speaker} onInput={e => setSermon(s => ({ ...s, speaker: e.target.value }))} />
                <input class="lbw-input" placeholder="Sermon Title" value={sermon.title} onInput={e => setSermon(s => ({ ...s, title: e.target.value }))} />
                <input class="lbw-input" placeholder="Scripture Ref (e.g. Juan 3:16)" value={sermon.text} onInput={e => setSermon(s => ({ ...s, text: e.target.value }))} />
              </div>
            )}
            <div class="lbw-panel-head">
              <small class="quiet">OBS Canvas BG</small>
              <div class="lbw-seg compact">
                <button type="button" class={obsBg === 'transparent' ? 'on' : ''} onClick={() => setObsBg('transparent')}>Alpha</button>
                <button type="button" class={obsBg === 'green' ? 'on' : ''} onClick={() => setObsBg('green')}>Chroma</button>
              </div>
            </div>
            <button type="button" class="lbw-mini-btn" onClick={() => copyObsUrl()} title={isLocalHostOrigin() ? 'Use http:// (not https://) for localhost OBS Browser Source' : 'Works directly in OBS Studio with zero login or local server'}><Icon n="copy" /> Copy OBS URL ({obsBg})</button>
            {localObsUrl && (
              <button type="button" class="lbw-mini-btn" onClick={() => copyObsUrl(localObsUrl, true)} title="Optional local SSE relay URL (use http://localhost:3000 in OBS)"><Icon n="copy" /> Copy Local Relay URL</button>
            )}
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

      {qrOpen && (
        <Modal title="Phone Booth Remote" onClose={() => setQrOpen(false)}>
          <p class="quiet">Scan with your phone to control Next, Prev, Clear, Black, Logo, and sections away from the booth.</p>
          <div class="qr-wrap"><QR text={remoteUrl} /></div>
          <p class="center quiet lbw-pin-line">Pairing PIN: <b>{remotePin}</b></p>
          <footer>
            <button type="button" class="main" onClick={async () => { await navigator.clipboard?.writeText(remoteUrl).catch(() => {}); toast('Remote link copied'); }}>Copy Remote Link</button>
          </footer>
        </Modal>
      )}

      {addModal && <AddRosModal kind={addModal} defaultFooter={defaultAnnounceFooter} onClose={() => setAddModal(null)} onAdd={item => { setRos(o => [...o, item]); selectItem(item.id); setAddModal(null); }} />}
      {settingsOpen && (
        <BoothSettingsModal
          onClose={() => setSettingsOpen(false)}
          showOperatorClock={showOperatorClock}
          onShowOperatorClock={setShowOperatorClock}
          wholeVerseSlides={wholeVerseSlides}
          onWholeVerseSlides={setWholeVerseSlides}
          defaultAnnounceFooter={defaultAnnounceFooter}
          onDefaultAnnounceFooter={setDefaultAnnounceFooter}
          autoLaunch={autoLaunch}
          onAutoLaunch={setAutoLaunch}
          previewMode={previewMode}
          onPreviewMode={setPreviewMode}
          linesPerSlide={linesPerSlide}
          onLinesPerSlide={v => { setLinesPerSlide(v); setSlideIdx(0); }}
          obsMode={obsMode}
          onObsMode={setObsMode}
          obsBg={obsBg}
          onObsBg={setObsBg}
        />
      )}
    </div>
  );
}

function AddRosModal({ kind, defaultFooter = 'Jesus the Living Bread Church', onClose, onAdd }) {
  const [title, setTitle] = useState(kind === 'countdown' ? 'Worship starts in' : kind === 'ppt' ? 'Sermon PowerPoint / Canva' : 'Church Announcements');
  const [body, setBody] = useState('');
  const [footer, setFooter] = useState(defaultFooter);
  const [mins, setMins] = useState(5);

  const submit = e => {
    e.preventDefault();
    if (kind === 'countdown') {
      onAdd({ id: 'cd-' + uid(), kind: 'countdown', phase: 'pre', title: title.trim() || 'Worship starts in', subtitle: body.trim(), countdownTo: Date.now() + Math.max(1, mins) * 60e3 });
    } else if (kind === 'ppt') {
      onAdd({ id: 'ppt-' + uid(), kind: 'ppt_handoff', phase: 'sermon', title: title.trim() || 'Sermon PowerPoint / Canva' });
    } else {
      onAdd({ id: 'ann-' + uid(), kind: 'announcement', phase: 'closing', title: title.trim() || 'Announcement', body, footer });
    }
  };

  return (
    <Modal title={kind === 'countdown' ? 'Add Countdown Timer' : kind === 'ppt' ? 'Add PowerPoint / Canva Handoff' : 'Add Announcement Slide'} onClose={onClose}>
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
          <p class="quiet">When active, Projector holds the church logo and OBS lower-third hides automatically so nothing overlaps PowerPoint or Canva slides.</p>
        )}
        <footer>
          <button type="button" onClick={onClose}>Cancel</button>
          <button class="main">Add to Cue Sheet</button>
        </footer>
      </form>
    </Modal>
  );
}
