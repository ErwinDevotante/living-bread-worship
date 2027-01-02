// Shared SlideCanvas renderer + Zero-UI HDMI Projector (/show),
// Transparent OBS Lower-Third Browser Source (/obs), and Phone QR Remote (/remote).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as M from './music.js';
import { arrange } from './flow.js';
import { useSet } from './pins.js';
import { isLocal } from './store.js';
import { useDoc, user, go, Icon, Loading, Empty } from './ui.jsx';
import {
  BACKGROUNDS,
  STAGE_CUES,
  chunkSectionLines,
  formatCountdown,
  makeBroadcastState,
  wrapObsLowerThird,
} from './booth-utils.js';
import {
  readLocalSnapshot,
  sendRemoteCmd,
  subscribeBoothChannel,
  subscribeLocalRelay,
} from './booth-sync.js';
import { getPdfPageDataUrl } from './booth-store.js';

const safeImgSrc = src => (/^(?:data:image\/(?:png|jpe?g|webp|gif);|blob:|https?:\/\/)/i.test(String(src || '')) ? src : '');

function bgStyle(bgId = 'midnight', bgImage = '') {
  if (bgImage) return { backgroundImage: `linear-gradient(rgba(0,0,0,.38), rgba(0,0,0,.48)), url("${bgImage}")`, backgroundSize: 'cover', backgroundPosition: 'center' };
  const found = BACKGROUNDS.find(b => b.id === bgId) || BACKGROUNDS[0];
  return { background: found.css };
}

/**
 * Shared 16:9 canvas rendered identically on Booth previews and full-screen /show.
 * Uses pure text nodes (zero raw HTML injection), auto-fits full projector typography,
 * and never renders stage/booth whispers.
 */
export function SlideCanvas({ state, compact = false, showLogoMark = true }) {
  const [pdfSrc, setPdfSrc] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const boxRef = useRef(null);
  const fitRef = useRef(null);

  useEffect(() => {
    let alive = true;
    if (state?.kind === 'pdf' && state?.pdfKey) {
      if (state.pdfDataUrl) { setPdfSrc(state.pdfDataUrl); return; }
      getPdfPageDataUrl(state.pdfKey).then(u => { if (alive) setPdfSrc(u); });
    } else {
      setPdfSrc('');
    }
    return () => { alive = false; };
  }, [state?.kind, state?.pdfKey, state?.pdfDataUrl]);

  useEffect(() => {
    if (state?.kind !== 'countdown' || !state?.countdownTo) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [state?.kind, state?.countdownTo]);

  const s = state || makeBroadcastState();
  const mode = s.mode || 'normal';
  const kind = s.kind || 'song';
  const isEco = typeof document !== 'undefined' && document.documentElement?.dataset?.eco !== '0';
  const isMotion = !isEco && !s.bgImage && (BACKGROUNDS.find(b => b.id === s.bg)?.type === 'motion');
  const style = mode === 'black' ? { background: '#000' } : bgStyle(s.bg, s.bgImage);
  const fitSig = `${s.seq}|${kind}|${mode}|${s.heading || ''}|${s.footer || ''}|${(s.lines || []).join('\n')}|${(s.secondary || []).join('\n')}`;

  useLayoutEffect(() => {
    const box = boxRef.current;
    const el = fitRef.current;
    if (!box || !el || compact || mode !== 'normal' || kind === 'pdf' || kind === 'countdown' || kind === 'ppt_handoff') {
      if (el) el.style.removeProperty('--fit-px');
      return;
    }
    const fit = () => {
      const w = box.clientWidth;
      const h = box.clientHeight;
      if (w < 60 || h < 60) return;
      let lo = 16;
      let hi = Math.max(44, Math.min(180, Math.round(h * 0.25)));
      let best = lo;
      for (let i = 0; i < 9 && lo <= hi; i++) {
        const mid = (lo + hi) >> 1;
        el.style.setProperty('--fit-px', `${mid}px`);
        if (el.scrollWidth <= w * 0.90 && el.scrollHeight <= h * 0.86) {
          best = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      el.style.setProperty('--fit-px', `${best}px`);
    };
    fit();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(fit);
      ro.observe(box);
      return () => ro.disconnect();
    }
  }, [compact, mode, kind, fitSig]);

  const bgObj = BACKGROUNDS.find(b => b.id === s.bg);
  const showCrossMotif = !s.bgImage && mode !== 'black' && bgObj?.motif === 'cross';
  return (
    <div ref={boxRef} class={`lbw-canvas${compact ? ' is-compact' : ''}${isMotion && mode !== 'black' ? ' is-motion' : ''}`} style={style}>
      {showCrossMotif && (
        <svg class="lbw-cross-bg" viewBox="0 0 1600 900" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
          <g fill="rgba(255,229,154,0.16)">
            <rect x="782" y="130" width="36" height="580" rx="6" />
            <rect x="650" y="290" width="300" height="36" rx="6" />
          </g>
        </svg>
      )}
      {mode === 'black' ? null : mode === 'logo' ? (
        <div class="lbw-logo-hold">
          {showLogoMark && <img src="/logo.webp" alt="Living Bread Worship" />}
        </div>
      ) : mode === 'clear_text' ? null : kind === 'pdf' && safeImgSrc(pdfSrc) ? (
        <img class="lbw-pdf-img" src={safeImgSrc(pdfSrc)} alt={s.heading || 'Slide'} />
      ) : kind === 'countdown' ? (
        <div class="lbw-countdown">
          <p class="lbw-cd-label">{s.countdownLabel || 'Worship starts in'}</p>
          <strong class="lbw-cd-time">{formatCountdown((s.countdownTo || 0) - now)}</strong>
          {s.heading && <p class="lbw-cd-sub">{s.heading}</p>}
        </div>
      ) : kind === 'ppt_handoff' ? (
        <div class="lbw-logo-hold">
          {compact ? (
            <div class="lbw-ppt-mini">
              <b>PowerPoint Handoff</b>
              <span>OBS lower-third hidden</span>
            </div>
          ) : (
            showLogoMark && <img src="/logo.webp" alt="Living Bread Worship" />
          )}
        </div>
      ) : kind === 'announcement' ? (
        <div ref={fitRef} class="lbw-slide-text is-announce" key={s.seq}>
          {s.heading && <h2>{s.heading}</h2>}
          {(s.lines || []).map((l, i) => <p key={i}>{l}</p>)}
          {s.footer && <small class="lbw-ref">{s.footer}</small>}
        </div>
      ) : kind === 'scripture' ? (
        <div ref={fitRef} class="lbw-slide-text is-scripture" key={s.seq}>
          {(s.lines || []).map((l, i) => <p key={i}>{l}</p>)}
          {s.heading && <small class="lbw-ref">{s.heading}</small>}
        </div>
      ) : (
        <div ref={fitRef} class="lbw-slide-text" key={s.seq}>
          {(s.lines || []).length ? (
            (s.lines || []).map((l, i) => (
              <div key={i} class="lbw-line-pair">
                <p>{l}</p>
                {s.secondary?.[i] && <p class="lbw-bilingual">{s.secondary[i]}</p>}
              </div>
            ))
          ) : s.heading ? (
            <h1>{s.heading}</h1>
          ) : null}
        </div>
      )}
    </div>
  );
}

/* ---------- Zero-UI HDMI Projector Output (/show/:setlistId) ---------- */
export function ProjectorPage({ id, itemId }) {
  const { set } = useSet(id);
  const [boothState, setBoothState] = useState(() => readLocalSnapshot(id));
  const [soloIdx, setSoloIdx] = useState(0);
  const [soloMode, setSoloMode] = useState('normal');
  const [exitVisible, setExitVisible] = useState(false);
  const [fsNeeded, setFsNeeded] = useState(false);
  const wakeRef = useRef();

  // Distinguish projector window title from the Booth console window
  useEffect(() => {
    const prev = document.title;
    document.title = 'Projector Output — Screen 2';
    return () => { document.title = prev; };
  }, []);

  const items = set?.items || [];
  const soloItem = items.find(x => x.id === itemId) || items[0];
  const soloSlides = useMemo(() => {
    if (!soloItem) return [];
    const chart = arrange(M.parseChart(soloItem.chart || ''), soloItem.order);
    const out = [{ heading: soloItem.title, lines: [] }];
    for (const sec of chart.sections) {
      for (const ch of chunkSectionLines((sec.lines || []).filter(l => !l.cue).map(l => (l.segs || []).map(g => g.text).join('')), 4, false)) {
        out.push({ heading: '', lines: ch.lines, secondary: ch.secondary });
      }
    }
    return out;
  }, [soloItem?.id, soloItem?.chart, soloItem?.order]);

  // Listen to instant same-browser BroadcastChannel + localStorage + optional local SSE relay
  useEffect(() => {
    const offChan = subscribeBoothChannel(id, msg => {
      if (msg?.type === 'state' && msg.state) setBoothState(msg.state);
      // Explicitly IGNORE whisper messages on projector output!
    });
    const offRelay = subscribeLocalRelay(id, msg => {
      if (msg?.type === 'state' && msg.state) setBoothState(prev => (!prev || (msg.state.updatedAt || 0) >= (prev.updatedAt || 0) ? msg.state : prev));
    });
    return () => { offChan(); offRelay(); };
  }, [id]);

  // Optional auto-fullscreen when launched from /booth onto Display 2
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const tryFull = async (useExternal = true) => {
      if (document.fullscreenElement || !document.documentElement.requestFullscreen) return;
      try {
        if (useExternal && typeof window.getScreenDetails === 'function') {
          const det = await window.getScreenDetails().catch(() => null);
          const target = det?.screens?.find(s => s !== det.currentScreen) || det?.currentScreen;
          if (target) {
            await document.documentElement.requestFullscreen({ screen: target });
            setFsNeeded(false);
            return;
          }
        }
        await document.documentElement.requestFullscreen();
        setFsNeeded(false);
      } catch {
        setFsNeeded(true);
      }
    };
    const onFsChange = () => {
      if (document.fullscreenElement) setFsNeeded(false);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    let t = null;
    if (params.get('fs') === '1') {
      t = setTimeout(() => tryFull(true), 120);
    }
    const onWinMsg = e => {
      if (e.origin === location.origin && e.data?.type === 'enter-fullscreen') tryFull(!!e.data.targetScreen);
    };
    addEventListener('message', onWinMsg);
    return () => {
      clearTimeout(t);
      removeEventListener('message', onWinMsg);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, []);

  // Screen wake lock
  useEffect(() => {
    let lock = null;
    const req = () => document.visibilityState === 'visible' && navigator.wakeLock?.request('screen').then(l => { lock = l; }).catch(() => {});
    req();
    document.addEventListener('visibilitychange', req);
    return () => {
      lock?.release().catch(() => {});
      document.removeEventListener('visibilitychange', req);
      clearTimeout(wakeRef.current);
    };
  }, []);

  // Clean keyboard fallback when opened solo without /booth
  const soloRef = useRef();
  soloRef.current = e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'f' || e.key === 'F') {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else document.documentElement.requestFullscreen?.().catch(() => {});
      return;
    }
    if (e.key === 'Escape' && document.fullscreenElement) return;
    if (boothState) return; // Booth owns state when connected
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) {
      e.preventDefault(); setSoloMode('normal'); setSoloIdx(i => Math.min(soloSlides.length - 1, i + 1));
    } else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) {
      e.preventDefault(); setSoloMode('normal'); setSoloIdx(i => Math.max(0, i - 1));
    } else if (e.key === 'b' || e.key === 'B') setSoloMode(m => (m === 'black' ? 'normal' : 'black'));
    else if (e.key === 'c' || e.key === 'C') setSoloMode(m => (m === 'clear_text' ? 'normal' : 'clear_text'));
    else if (e.key === 'l' || e.key === 'L') setSoloMode(m => (m === 'logo' ? 'normal' : 'logo'));
  };
  useEffect(() => { const f = e => soloRef.current(e); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);

  const wakeExit = () => {
    setExitVisible(true);
    clearTimeout(wakeRef.current);
    wakeRef.current = setTimeout(() => setExitVisible(false), 2200);
  };

  const active = boothState || makeBroadcastState({
    kind: 'song',
    mode: soloMode,
    heading: soloSlides[soloIdx]?.heading || soloItem?.title || '',
    lines: soloSlides[soloIdx]?.lines || [],
    bg: 'midnight',
  });

  // Zero-UI fullscreen congregation display — no visible buttons, bars, or operator notes!
  return (
    <div
      class="lbw-projector"
      onPointerMove={wakeExit}
      onClick={() => {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen?.().then(() => setFsNeeded(false)).catch(() => {});
        }
      }}
    >
      <SlideCanvas state={active} />
      {fsNeeded && (
        <div class="lbw-proj-fs-hint" role="status">
          Tap anywhere for fullscreen (F11)
        </div>
      )}
      <button
        type="button"
        class={'lbw-proj-exit' + (exitVisible ? ' show' : '')}
        aria-label="Exit projector"
        onClick={e => {
          e.stopPropagation();
          if (window.opener && !window.opener.closed) window.close();
          else go('/booth/' + id);
        }}
      >
        <Icon n="x" /> Exit
      </button>
    </div>
  );
}

/* ---------- OBS Studio Transparent Browser Source (/obs/:setlistId) ---------- */
export function ObsPage({ id }) {
  const params = useMemo(() => new URLSearchParams(location.search), []);
  const forcedStyle = params.get('style'); // 'lower' | 'full' | null (follow booth)
  const bgParam = params.get('bg') === 'green' ? 'green' : 'transparent';
  // Read public slide-only projection so OBS Studio Browser Source works with zero Firebase login.
  const cloudLive = useDoc(!isLocal && id ? `obsLive/${id}` : null);
  const [localState, setLocalState] = useState(() => readLocalSnapshot(id));
  const [pdfSrc, setPdfSrc] = useState('');

  // Keep OBS CEF background transparent by default (or chroma green with ?bg=green)
  useEffect(() => {
    const cls = bgParam === 'green' ? 'obs-green' : 'obs-transparent';
    document.documentElement.classList.add(cls);
    document.body.classList.add(cls);
    return () => {
      document.documentElement.classList.remove('obs-transparent', 'obs-green');
      document.body.classList.remove('obs-transparent', 'obs-green');
    };
  }, [bgParam]);

  useEffect(() => {
    const offChan = subscribeBoothChannel(id, msg => {
      if (msg?.type === 'state' && msg.state) setLocalState(msg.state);
    });
    const offRelay = subscribeLocalRelay(id, msg => {
      if (msg?.type === 'state' && msg.state) {
        setLocalState(prev => (!prev || (msg.state.updatedAt || 0) >= (prev.updatedAt || 0) ? msg.state : prev));
      }
    });
    return () => { offChan(); offRelay(); };
  }, [id]);

  // Pick newest state between local relay/BroadcastChannel and Firestore cloud
  const state = useMemo(() => {
    const c = cloudLive?.boothState;
    if (!c) return localState;
    if (!localState) return c;
    return (c.updatedAt || 0) > (localState.updatedAt || 0) ? c : localState;
  }, [localState, cloudLive?.boothState]);

  useEffect(() => {
    let alive = true;
    if (state?.kind === 'pdf' && state?.pdfKey) {
      getPdfPageDataUrl(state.pdfKey).then(url => { if (alive) setPdfSrc(url); });
    } else setPdfSrc('');
    return () => { alive = false; };
  }, [state?.kind, state?.pdfKey]);

  const obsMode = forcedStyle === 'full' || forcedStyle === 'lower' ? forcedStyle : (state?.obsMode || 'lower');
  const obsLayer = state?.obsLayer || 'follow';
  const customObsCard = obsLayer === 'sermon' && (state?.sermon?.speaker || state?.sermon?.title || state?.sermon?.text)
    ? 'sermon'
    : obsLayer === 'upnext' && state?.obsUpNext
      ? 'upnext'
      : '';
  const hidden = obsLayer === 'hidden' || (!customObsCard && (!state || state.mode !== 'normal' || state.kind === 'ppt_handoff' || state.kind === 'blank' || (state.kind === 'song' && !(state.lines || []).length && !state.heading)));

  if (obsMode === 'full' && !customObsCard) {
    return (
      <div class={'lbw-obs-root is-full' + (bgParam === 'green' ? ' is-green' : '')}>
        {!hidden && (state.kind === 'pdf' && safeImgSrc(pdfSrc)
          ? <img class="lbw-obs-pdf" src={safeImgSrc(pdfSrc)} alt={state.heading || 'Slide'} />
          : <SlideCanvas state={state} showLogoMark={state.mode === 'logo'} />)}
      </div>
    );
  }

  return (
    <div class={'lbw-obs-root is-lower' + (bgParam === 'green' ? ' is-green' : '')}>
      <div class={'lbw-lower-third' + (hidden ? ' is-hidden' : '')} key={`${obsLayer}:${state?.seq || 0}`} aria-live="polite">
        {!hidden && (
          <div class={'lbw-lt-band' + (customObsCard ? ` is-${customObsCard}` : '')}>
            {customObsCard === 'sermon' ? (
              <div class="lbw-lt-sermon">
                {state.sermon.title && <p class="lbw-lt-head">{state.sermon.title}</p>}
                <div class="lbw-lt-meta">
                  {state.sermon.speaker && <b>{state.sermon.speaker}</b>}
                  {state.sermon.text && <span>{state.sermon.text}</span>}
                </div>
              </div>
            ) : customObsCard === 'upnext' ? (
              <div class="lbw-lt-upnext">
                <small class="lbw-lt-head">Coming Up Next</small>
                <p class="lbw-lt-text">{state.obsUpNext}</p>
              </div>
            ) : state.kind === 'scripture' ? (
              <>
                {wrapObsLowerThird((state.lines || []).join(' '), 58).slice(0, 2).map((line, i) => (
                  <p key={i} class="lbw-lt-text">{line}</p>
                ))}
                {state.secondary?.[0] && <p class="lbw-lt-sub">{state.secondary[0]}</p>}
                <div class="lbw-lt-meta">
                  <span>{state.heading}</span>
                </div>
              </>
            ) : state.kind === 'announcement' ? (
              <>
                {state.heading && <p class="lbw-lt-head">{state.heading}</p>}
                {(state.lines || []).slice(0, 2).map((l, i) => <p key={i} class="lbw-lt-text">{l}</p>)}
              </>
            ) : state.kind === 'countdown' ? null : state.kind === 'pdf' ? null : (
              <div class="lbw-lt-lyrics">
                {(state.lines || []).length ? (
                  (state.lines || []).map((l, i) => (
                    <div key={i} class="lbw-lt-line">
                      <p class="lbw-lt-text">{l}</p>
                      {state.secondary?.[i] && <p class="lbw-lt-sub">{state.secondary[i]}</p>}
                    </div>
                  ))
                ) : (
                  <p class="lbw-lt-head">{state.heading}</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Phone QR Remote (/remote/:setlistId?pin=...) ---------- */
export function RemotePage({ id }) {
  const pinFromUrl = useMemo(() => new URLSearchParams(location.search).get('pin') || '', []);
  const [pin, setPin] = useState(pinFromUrl);
  const [err, setErr] = useState('');
  const [state, setState] = useState(() => readLocalSnapshot(id));
  const [sections, setSections] = useState([]);
  const u = user.use();
  const cloudLive = useDoc(!isLocal && u ? `live/${id}` : null);

  useEffect(() => {
    const offChan = subscribeBoothChannel(id, msg => {
      if (msg?.type === 'state' && msg.state) setState(msg.state);
    });
    const offRelay = subscribeLocalRelay(id, msg => {
      if (msg?.type === 'state') {
        if (msg.state) setState(msg.state);
        if (Array.isArray(msg.sections)) setSections(msg.sections);
      }
    });
    return () => { offChan(); offRelay(); };
  }, [id]);

  const active = useMemo(() => {
    const c = cloudLive?.boothState;
    if (!c) return state;
    if (!state) return c;
    return (c.updatedAt || 0) > (state.updatedAt || 0) ? c : state;
  }, [state, cloudLive?.boothState]);
  const activeSections = sections.length ? sections : (cloudLive?.boothSections || []);

  const fire = async (cmd, value = null) => {
    setErr('');
    const r = await sendRemoteCmd(id, cmd, { value, pin: pin.trim() });
    if (r && !r.ok) setErr(r.error || 'Command refused.');
  };

  if (!id) return <Empty title="No setlist selected" />;

  return (
    <div class="lbw-remote">
      <header class="lbw-remote-top">
        <b>Booth Remote</b>
        <span>{active?.mode === 'normal' ? (active?.kind === 'ppt_handoff' ? 'PPT Handoff' : 'ON AIR') : (active?.mode || 'Ready').toUpperCase()}</span>
      </header>

      <div class="lbw-remote-pin">
        <label>
          <span>PIN</span>
          <input value={pin} inputMode="numeric" placeholder="Booth PIN" onInput={e => setPin(e.target.value)} />
        </label>
        {err && <small class="lbw-remote-err">{err}</small>}
      </div>

      <div class="lbw-remote-now">
        <small>{active?.heading || (active?.kind || 'Slide').toUpperCase()}</small>
        <p>{(active?.lines || []).join('\n') || (active?.mode === 'black' ? 'Black screen' : active?.mode === 'logo' ? 'Church logo' : 'Blank')}</p>
      </div>

      <div class="lbw-remote-nav">
        <button type="button" onClick={() => fire('prev')}>← Prev</button>
        <button type="button" class="primary" onClick={() => fire('next')}>Next →</button>
      </div>

      <div class="lbw-remote-modes">
        <button type="button" onClick={() => fire('clear')}>Clear</button>
        <button type="button" onClick={() => fire('black')}>Black</button>
        <button type="button" onClick={() => fire('logo')}>Logo</button>
      </div>

      {activeSections.length > 0 && (
        <section class="lbw-remote-group">
          <h3>Jump to section</h3>
          <div class="lbw-remote-grid">
            {activeSections.map(s => (
              <button key={s.idx} type="button" onClick={() => fire('section', s.idx)}>
                <b>{s.short}</b> <span>{s.name}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section class="lbw-remote-group">
        <h3>Send stage cue</h3>
        <div class="lbw-remote-grid">
          {STAGE_CUES.map(c => (
            <button key={c} type="button" onClick={() => fire('cue', c)}>{c}</button>
          ))}
        </div>
      </section>
    </div>
  );
}
