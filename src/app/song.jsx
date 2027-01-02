import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as M from './music.js';
import { audio, engine } from './audio/engine.js';
import { click } from './audio/click.js';
import { listenForKey } from './audio/analysis.js';
import { db } from './store.js';
import { Choice, Field, Icon, IconBtn, Menu, Modal, Tabs, attempt, needUser, prefs, setPref, toast, useAction, useDoc, useTick, user } from './ui.jsx';
import { BeatLights, Mixer, cap } from './mixer.jsx';
import { Camera } from './camera.jsx';
import { Timing } from './timing.jsx';
import { arrange, easyCapo, fitTrack } from './flow.js';
import { PAD_PRESETS, pad } from './audio/pad.js';
import { SongNotesBox, VoiceMemoBox } from './qol.jsx';
import { chordFunction, vocalComfortBadge } from './qol-utils.js';
import { useAppRole } from './data.js';
import { isLeaderOrAdmin } from './worship-utils.js';
import { STAGE_CUES, STAGE_WHISPER_PRESETS } from './booth-utils.js';
import { sendBoothWhisper, subscribeBoothChannel, subscribeLocalRelay } from './booth-sync.js';

const tape = name => /chorus|refrain|hook/i.test(name) ? 'pink' : /pre/i.test(name) ? 'orange' : /verse/i.test(name) ? 'blue' : /bridge/i.test(name) ? 'green' : 'violet';

/* ---------- chart ---------- */
// Groups pieces into whole words, so a line never wraps in the middle of a word that has a chord inside it.
function words(segs) {
  const out = [[]];
  segs.forEach((g, gi) => (g.text ? g.text.match(/\S+\s*|\s+/g) : ['']).forEach((text, i, all) => {
    // A chord that lands on the space before a word belongs to that word.
    const first = all.length > 1 && !all[0].trim() ? 1 : 0;
    out.at(-1).push({ g: i === first ? g : null, gi: i === first ? gi : `${gi}-${i}`, text });
    if (!text || /\s$/.test(text)) out.push([]);
  }));
  return out.filter(w => w.length);
}
export function Chart({ chart, shift, songKey, shownKey, capo, notation, instrument, font, active, line, sounding, onChord, onLine, lyricsOnly, columns, chordColors, collapseRepeats }) {
  const [expanded, setExpanded] = useState({});
  const show = c => {
    if (!M.parseChord(c)) return c;
    const moved = M.transposeChord(c, shift, shownKey);
    if (notation === 'numbers') return M.toNumber(moved, shownKey);
    return capo ? M.transposeChord(moved, -capo, M.transposeKey(shownKey, -capo)) : moved;
  };
  const hide = lyricsOnly || instrument === 'drums' || instrument === 'others';
  const part = c => { if (instrument !== 'bass' || notation === 'numbers') return c; const p = M.parseChord(c); return p ? M.noteName(p.bass ?? p.root, shownKey) : c; };
  const sigOf = s => `${(s.name || '').trim().toLowerCase()}|${s.lines.map(l => l.cue ? `@${l.cue}:${l.text}` : l.segs.map(g => `${g.chord || ''}${g.text || ''}`).join('')).join('\n').trim()}`;
  const seen = new Set();
  return <div class={'chart' + (columns > 1 ? ' two' : '')} style={{ fontSize: font + 'px' }}>
    {chart.sections.map((s, si) => {
      const sig = sigOf(s);
      const isDup = collapseRepeats && sig.length > 2 && seen.has(sig);
      if (sig.length > 2) seen.add(sig);
      if (isDup && !expanded[si]) {
        return <section key={si} id={'part-' + si} class={'collapsed' + (active === si ? ' now' : '')}>
          <button type="button" class={'collapse-chip tape ' + tape(s.name)} onClick={() => setExpanded(o => ({ ...o, [si]: true }))}>
            <span>Repeat {s.name}</span><small>Tap to expand</small>
          </button>
        </section>;
      }
      return <section key={si} id={'part-' + si} class={active === si ? 'now' : ''}>
        <h3 class={'tape ' + tape(s.name)}>{s.name}{isDup && <button type="button" class="plain collapse-hide" onClick={() => setExpanded(o => ({ ...o, [si]: false }))}>Collapse</button>}</h3>
        {s.lines.map((l, li) => {
          if (l.cue) return !lyricsOnly && (l.cue === 'all' || instrument === 'all' || instrument === l.cue) ? <p class="cue" key={li}><b>{cap(l.cue === 'all' ? 'note' : l.cue)}</b> {l.text}</p> : null;
          if (!l.segs.length) return <br key={li} />;
          if (hide && !l.segs.some(g => g.text.trim())) return null;
          const chords = !hide && l.segs.some(g => g.chord);
          return <p key={li} id={`line-${si}-${li}`} class={'line' + (chords ? ' chords' : '') + (line && line.s === si && line.l === li ? ' here' : '')} onClick={onLine && (e => !e.target.closest('button') && onLine(si, li))}>{words(l.segs).map((w, wi) => <span class="word" key={wi}>{(w.some(x => x.g?.chord) ? w : w.map(x => ({ ...x, bare: true }))).map(({ g, gi, text, bare }) => {
            const real = M.parseChord(g?.chord || '');
            return <span class="seg" key={gi}>{chords && !bare && (real
              ? <button class={'chord' + (chordColors ? (' fn-' + (chordFunction(show(g.chord), shownKey) || 'x')) : '') + (sounding === `${si}.${li}.${gi}` ? ' on' : '')} onClick={() => onChord?.(notation === 'numbers' ? M.transposeChord(g.chord, shift, shownKey) : show(g.chord))}>{part(show(g.chord))}</button>
              : <i class={g?.chord ? 'chord' : 'chord none'}>{g?.chord || '\u200b'}</i>)}{(text || l.segs.some(x => x.text.trim())) && <span>{text || '\u00a0'}</span>}</span>;
          })}</span>)}</p>;
        })}
      </section>;
    })}
  </div>;
}

/* ---------- chord pictures ---------- */
export function GuitarShape({ chord }) {
  const f = M.guitarShape(chord);
  if (!f) return null;
  const used = f.filter(x => x > 0), hi = Math.max(...used, 0), lo = hi > 4 ? Math.min(...used) : 1;
  return <svg class="shape" viewBox="0 0 110 125" role="img" aria-label={`${chord} on guitar: ${f.map(x => x ?? 'x').join(' ')}`}>
    {[0, 1, 2, 3, 4].map(i => <line x1="20" x2="95" y1={24 + i * 23} y2={24 + i * 23} stroke-width={i === 0 && lo === 1 ? 4 : 1} />)}
    {[0, 1, 2, 3, 4, 5].map(i => <line y1="24" y2="116" x1={20 + i * 15} x2={20 + i * 15} />)}
    {lo > 1 && <text x="8" y="40" text-anchor="middle">{lo}</text>}
    {f.map((x, i) => x > 0 ? <circle cx={20 + i * 15} cy={12.5 + (x - lo + 1) * 23} r="6" /> : <text x={20 + i * 15} y="16" text-anchor="middle">{x === 0 ? 'o' : 'x'}</text>)}
  </svg>;
}
function PianoShape({ chord }) {
  const n = M.chordNotes(chord); if (!n) return null;
  const on = new Set(n.intervals.map(i => M.mod(n.root + i)));
  const white = [0, 2, 4, 5, 7, 9, 11], black = [[1, 0], [3, 1], [6, 3], [8, 4], [10, 5]];
  return <svg class="shape piano" viewBox="0 0 148 74" role="img" aria-label={`${chord} on piano: ${[...on].map(p => M.noteName(p)).join(' ')}`}>
    {white.map((p, i) => <rect x={2 + i * 20.5} y="2" width="20.5" height="70" class={on.has(p) ? 'on' : ''} />)}
    {black.map(([p, i]) => <rect x={16.5 + i * 20.5} y="2" width="12" height="42" class={'b ' + (on.has(p) ? 'on' : '')} />)}
  </svg>;
}
function strum(chord, at, len = 1.6) {
  const c = audio(), n = M.chordNotes(chord); if (!n) return null;
  const g = c.createGain(); g.gain.value = 0.16; g.connect(c.destination);
  [36 + n.bass, ...n.intervals.map(i => 48 + n.root + i)].forEach((m, i) => {
    const o = c.createOscillator(), e = c.createGain(), t = at + i * 0.012;
    o.type = 'triangle'; o.frequency.value = 440 * 2 ** ((m - 69) / 12);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(1, t + 0.01); e.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(e).connect(g); o.start(t); o.stop(t + len);
  });
  return g;
}

/* ---------- waveform with sections ---------- */
function Wave({ track, onSeek }) {
  const c = useRef(), head = useRef(), time = useRef();
  useTick(engine, ['mix', 'load', 'state']);
  useEffect(() => {
    const cv = c.current, draw = () => {
      const w = cv.clientWidth, h = cv.clientHeight, d = devicePixelRatio || 1;
      cv.width = w * d; cv.height = h * d;
      const x = cv.getContext('2d'); x.scale(d, d);
      const css = getComputedStyle(cv);
      const solo = engine.stems.some(s => s.mix.solo), on = engine.stems.filter(s => !s.mix.mute && (!solo || s.mix.solo));
      const n = Math.floor(w / 3);
      for (let i = 0; i < n; i++) {
        let v = 0; for (const s of on) v += s.peaks[Math.floor((i / n) * s.peaks.length)] * s.mix.gain;
        const y = Math.max(2, Math.min(1, v / 1.6) * h);
        const t = (i / n) * engine.duration;
        x.fillStyle = engine.loop && (t < engine.loop.start || t > engine.loop.end) ? css.getPropertyValue('--line') : css.color;
        x.fillRect(i * 3, (h - y) / 2, 2, y);
      }
    };
    draw(); const o = new ResizeObserver(draw); o.observe(cv); return () => o.disconnect();
  });
  useEffect(() => { let r; const f = () => { const p = engine.position; if (head.current) head.current.style.left = (engine.duration ? (p / engine.duration) * 100 : 0) + '%'; const t = M.clock(Math.floor(p)); if (time.current && time.current.textContent !== t) time.current.textContent = t; r = requestAnimationFrame(f); }; f(); return () => cancelAnimationFrame(r); }, []);
  const at = e => { const b = c.current.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * engine.duration; };
  return <div class="wave">
    <span ref={time} class="time">0:00</span>
    <div class="track" role="slider" tabIndex="0" aria-label="Song position" aria-valuemin="0" aria-valuemax={Math.round(engine.duration)} aria-valuenow={Math.round(engine.position)} aria-valuetext={M.clock(engine.position)}
      onPointerDown={e => { if (!e.target.closest('button')) onSeek(at(e)); }} onKeyDown={e => { const d = { ArrowRight: 5, ArrowLeft: -5 }[e.key]; if (d) { e.preventDefault(); onSeek(engine.position + d); } }}>
      <canvas ref={c} /><i class="playhead" ref={head} />
      <div class="marks">{(track.sections || []).map(s => <button key={s.id} class={'tape ' + tape(s.name)} style={{ left: (s.start / engine.duration) * 100 + '%', maxWidth: ((s.end - s.start) / engine.duration) * 100 + '%' }} onClick={() => onSeek(s.start)} title={`Go to ${s.name}`}>{s.name}</button>)}</div>
    </div>
    <span class="time">{M.clock(engine.duration)}</span>
  </div>;
}

/* ---------- the song view, used by song pages and setlists ---------- */
export function SongView({ song, setId, track: recorded, canEdit, onTrack, onSplit, onKey, onEdit, live, title, sub, back, menu = [], action, note, next, medley, origKey }) {
  const p = prefs.use();
  useTick(engine, ['state', 'load']);
  // One service can play the parts in its own order. The recording is matched to that order.
  const written = useMemo(() => M.parseChart(song.chart), [song.chart]), chart = useMemo(() => arrange(written, song.order), [written, song.order]), track = useMemo(() => fitTrack(recorded, written, song.order), [recorded, written, song.order]);
  const baseKey = song.key || chart.meta.key || M.guessKey(chart) || 'C';
  const origDisplayKey = origKey || song.origKey || '';
  const capoKey = `livingbread:capo:${song.songId || song.id}`;
  const [key, setKey] = useState(baseKey), [capo, setCapoState] = useState(() => { const saved = localStorage.getItem(capoKey); return saved != null ? +saved : (+song.capo || 0); });
  const setCapo = v => { setCapoState(v); try { localStorage.setItem(capoKey, String(v)); } catch {} };
  const [touchLock, setTouchLock] = useState(false), [abLoop, setAbLoop] = useState({ a: null, b: null }), [scrollPaused, setScrollPaused] = useState(false);
  const appRole = useAppRole();
  const canControlAudio = isLeaderOrAdmin(appRole);
  const ready = !!track?.stems && Object.keys(track.stems).length > 0;
  const [mode, setMode] = useState(ready ? 'track' : song.youtube ? 'video' : 'scroll');
  const [tab, setTab] = useState(() => (canControlAudio ? 'mixer' : 'lyrics')), [trackLyricsOnly, setTrackLyricsOnly] = useState(false), tabPicked = useRef(false), [sheet, setSheet] = useState(false), [open, setOpen] = useState(null); // open: 'view', 'timing', or 'whisper'
  const [loading, setLoading] = useState(null), [section, setSection] = useState(0), [line, setLine] = useState(null), [chord, setChord] = useState(null), [sounding, setSounding] = useState(null);
  const [scrolling, setScrolling] = useState(false), [speed, setSpeed] = useState(1), [looping, setLooping] = useState(false), [climb, setClimb] = useState(false), [clicking, setClicking] = useState(click.on), [counting, setCounting] = useState(false);
  const [hearing, setHearing] = useState(null), [rate, setRate] = useState(1), [tuning, setTuning] = useState(0);
  const u = user.use(), profile = useDoc(u ? `users/${u.uid}/profile/main` : null), noteId = song.songId || song.id, mine = useDoc(u && noteId ? `users/${u.uid}/notes/${noteId}` : null), [writing, setWriting] = useState(null), [whisperText, setWhisperText] = useState(''), score = useRef();
  const strumming = useRef(null), loopAt = useRef(null), starting = useRef(null), ear = useRef(null), touched = useRef(0), wide = useMedia('(min-width: 1061px)');
  const viewKey = `livingbread:view:${u?.uid || 'local'}`;
  const applyStagePreset = preset => {
    const patch = preset === 'singer' ? { notation: 'hidden', instrument: 'vocals' } : preset === 'numbers' ? { notation: 'numbers', instrument: 'all' } : { notation: 'letters', instrument: 'all' };
    setPref(patch);
    if (preset !== 'singer') {
      setTrackLyricsOnly(false);
      if (tab === 'lyrics' && canControlAudio) setTab('mixer');
    }
    try { localStorage.setItem(viewKey, preset); } catch {}
  };
  useEffect(() => {
    if (!u?.uid) return;
    try {
      const saved = localStorage.getItem(viewKey);
      if (saved === 'singer' && p.notation !== 'hidden') { setPref({ notation: 'hidden', instrument: 'vocals' }); return; }
      if (saved === 'player' && p.notation === 'hidden') { setPref({ notation: 'letters', instrument: 'all' }); return; }
      if (!saved && p.autoRoleView !== false && profile?.role) {
        const isSinger = ['vocals', 'lyrics'].includes(profile.role);
        if (isSinger && p.notation !== 'hidden') setPref({ notation: 'hidden', instrument: 'vocals' });
        else if (!isSinger && p.notation === 'hidden') setPref({ notation: 'letters', instrument: 'all' });
      }
    } catch {}
  }, [u?.uid, profile?.role, p.autoRoleView]);
  const shift = M.semitonesBetween(baseKey, key);
  const bpm = track?.bpm || +song.bpm || +chart.meta.tempo || 100, beats = +song.beats || 4;
  const loaded = ready && engine.id === track.id && engine.stems.length > 0;
  const trackKey = track?.key || baseKey;
  const semis = p.linkKey ? M.semitonesBetween(trackKey, key) - (M.isMinor(trackKey) !== M.isMinor(key) ? 3 * (M.isMinor(trackKey) ? 1 : -1) : 0) : tuning;
  const cues = track?.cues || [], playing = mode === 'track' ? loaded && engine.playing : scrolling;

  useEffect(() => { setKey(baseKey); setCapo(+song.capo || 0); }, [song.id, baseKey, song.capo]);
  useEffect(() => {
    if (!canControlAudio && tab === 'mixer') setTab('lyrics');
    else if (canControlAudio && !tabPicked.current && tab === 'lyrics') setTab('mixer');
  }, [canControlAudio, tab]);
  useEffect(() => { setSection(0); setLine(null); setLooping(false); setScrolling(false); return () => { engine.unload(); click.stop(); clearTimeout(starting.current); starting.current = null; strumming.current?.stop(); ear.current?.abort(); }; }, [song.id, track?.id]);
  useEffect(() => { click.set({ bpm: mode === 'track' ? bpm : bpm * speed, beats, volume: p.clickVolume, style: p.clickStyle || 'sine', nudgeMs: p.clickNudgeMs || 0, pan: p.split ? -1 : 0, ...(open === 'timing' ? {} : { offset: track?.offset || 0, grid: mode === 'track' ? track?.beats || null : null, one: track?.one || 0 }) }); if (engine.outPan) engine.outPan.pan.value = p.split ? 1 : 0; }, [mode, bpm, speed, beats, p.clickVolume, p.clickStyle, p.clickNudgeMs, p.split, open, track?.offset, track?.beats, track?.one]);
  useEffect(() => { const f = () => setClicking(click.on); click.listeners.add(f); return () => click.listeners.delete(f); }, []);
  useEffect(() => { if (loaded) engine.setSpeedAndKey(rate, semis).catch(e => toast(e, true)); }, [rate, semis, loaded]);
  useEffect(() => { if (ready) setMode(m => (m === 'scroll' ? 'track' : m)); else setMode(m => (m === 'track' ? 'scroll' : m)); }, [ready]);
  useEffect(() => { let l, gone; const req = () => navigator.wakeLock?.request('screen').then(x => { gone ? x.release() : l = x; }).catch(() => {}); req(); const vis = () => document.visibilityState === 'visible' && req(); document.addEventListener('visibilitychange', vis); return () => { gone = true; l?.release().catch(() => {}); document.removeEventListener('visibilitychange', vis); }; }, []);
  useEffect(() => { const f = () => { if (next && p.autoNext) next.go(); }; engine.addEventListener('ended', f); return () => engine.removeEventListener('ended', f); }, [next?.title, p.autoNext]);
  // Reading ahead by hand? Pause auto-scroll gracefully so the screen doesn't fight you.
  useEffect(() => {
    const f = e => {
      if (e.target.closest?.('.desk,dialog')) return;
      touched.current = Date.now();
      if (scrolling) { setScrolling(false); setScrollPaused(true); }
    };
    const o = { passive: true };
    addEventListener('wheel', f, o); addEventListener('touchmove', f, o);
    return () => { removeEventListener('wheel', f); removeEventListener('touchmove', f); };
  }, [scrolling]);

  // Foot-pedal & Bluetooth page-turner keyboard support (PageUp/PageDown/ArrowLeft/ArrowRight/Enter).
  useEffect(() => {
    const onKey = e => {
      if (e.target?.closest?.('input,textarea,select,button') || document.querySelector('dialog[open]')) return;
      if (e.key === 'PageDown' || e.key === 'ArrowRight' || (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey)) {
        e.preventDefault();
        if (mode === 'scroll') scrollBy({ top: Math.round(innerHeight * 0.68), behavior: ease() });
        else goSection(section + 1);
      } else if (e.key === 'PageUp' || e.key === 'ArrowLeft') {
        e.preventDefault();
        if (mode === 'scroll') scrollBy({ top: -Math.round(innerHeight * 0.68), behavior: ease() });
        else goSection(section - 1);
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [mode, section, chart.sections.length]);

  // The pad keeps sounding from one song to the next and moves to the new key.
  useEffect(() => { pad.stay(); return () => pad.leave(); }, []);
  useEffect(() => { if (pad.on) pad.glideTo(M.keyRoot(key), 2.4); }, [key]);
  // Learning a hard part: start slow, and go a little faster each time round.
  useEffect(() => {
    if (!climb || !looping || !loaded) return;
    let last = engine.position; const t = setInterval(() => { const now = engine.position; if (engine.playing && now < last - 0.4) setRate(r => { const n = Math.min(1, +(r + 0.05).toFixed(2)); if (n === 1 && r < 1) toast('Full speed'); return n; }); last = now; }, 120);
    return () => clearInterval(t);
  }, [climb, looping, loaded]);
  const ease = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
  const jump = (i, how = ease()) => document.getElementById('part-' + i)?.scrollIntoView({ block: 'start', behavior: how });
  const toLine = c => { const e = document.getElementById(`line-${c.s}-${c.l}`); if (e) scrollTo({ top: scrollY + e.getBoundingClientRect().top - innerHeight * (wide ? 0.38 : 0.28), behavior: ease() }); };
  const goSection = i => {
    i = Math.max(0, Math.min(chart.sections.length - 1, i)); touched.current = 0;
    setSection(i); jump(i);
    if (mode === 'track' && loaded) { const all = (track.sections || []).filter(s => s.part === i), t = all.find(s => s.start > engine.position + 1) || all[0]; if (t) { if (looping) { engine.setLoop(null); setLooping(false); } engine.seek(t.start); } }
  };
  // Follow the recording through the chart, line by line when the lines are timed.
  useEffect(() => {
    if (mode !== 'track' || !loaded) return;
    const sync = () => {
      const t = engine.position + 0.12, s = (track.sections || []).findLast(x => t >= x.start), move = p.follow && Date.now() - touched.current > 4000 && !document.querySelector('dialog[open]');
      if (s && s.part != null) setSection(o => { if (o !== s.part && move && !cues.length) jump(s.part); return s.part; });
      const c = cues.findLast(x => t >= x.t), here = c && (!s || s.part == null || s.part === c.s) ? c : null;
      setLine(o => { if (o === here) return o; if (here && move) toLine(here); else if (!here && s?.part != null && move && cues.length) jump(s.part); return here; });
    };
    engine.addEventListener('state', sync);
    const t = engine.playing && setInterval(sync, 80);
    return () => { engine.removeEventListener('state', sync); clearInterval(t); };
  }, [mode, loaded, engine.playing, track?.sections, track?.cues, p.follow, wide]);
  // Smart Auto-scroll: calibrated to real song duration when available, otherwise BPM + lines.
  useEffect(() => {
    if (!scrolling) return;
    setScrollPaused(false);
    let r, last = performance.now(), y = scrollY;
    const lines = chart.sections.reduce((a, s) => a + s.lines.length, 0) || 1, el = document.querySelector('.chart');
    if (!el) return setScrolling(false);
    const totalScrollable = Math.max(200, el.offsetHeight - innerHeight * 0.45);
    const estSeconds = Number(song.duration) > 30 ? Number(song.duration) : Math.max(60, lines * 2 * beats * (60 / bpm));
    const base = totalScrollable / estSeconds;
    const f = now => {
      y += (Math.min(now - last, 200) / 1000) * base * speed; last = now;
      if (Math.abs(scrollY - y) > 60) y = scrollY; // moved by hand
      scrollTo({ top: y, behavior: 'instant' });
      const top = 170, secs = [...document.querySelectorAll('.chart section')], i = Math.max(0, secs.findLastIndex(s => s.getBoundingClientRect().top < top));
      if (loopAt.current != null && secs[loopAt.current]?.getBoundingClientRect().bottom < top) { jump(loopAt.current, 'instant'); y = scrollY; } else setSection(i);
      if (y + innerHeight >= document.documentElement.scrollHeight - 1 && loopAt.current == null) return setScrolling(false);
      r = requestAnimationFrame(f);
    };
    r = requestAnimationFrame(f); return () => cancelAnimationFrame(r);
  }, [scrolling, speed, bpm, song.duration]);

  async function load() {
    if (loaded) return true;
    if (loading != null) return false;
    setLoading(0);
    try {
      if (!(await engine.load(track, { mono: p.mono, onProgress: setLoading }))) return false;
      let mix = null; try { mix = JSON.parse(localStorage.getItem('livingbread:mix:' + track.id)); } catch { /* start fresh */ }
      engine.applyMix(mix);
      if (rate !== 1 || semis) await engine.setSpeedAndKey(rate, semis);
      return true;
    } finally { setLoading(null); }
  }
  const halt = () => { clearTimeout(starting.current); starting.current = null; setCounting(false); engine.pause(); setScrolling(false); if (click.on && !click.follow) click.stop(); };
  const toggle = attempt(async () => {
    if (starting.current || playing) return halt();
    const c = audio(); touched.current = 0;
    if (mode === 'track') {
      if (!ready) return onSplit?.();
      if (!(await load())) return;
      const at = p.countIn ? click.countIn(p.countIn, rate, engine.position) : undefined;
      if (p.clickOn) click.start({ follow: true });
      engine.play(at);
    } else if (mode === 'scroll') {
      const at = p.countIn ? click.countIn(p.countIn) : c.currentTime;
      if (p.clickOn) click.start({ at });
      setCounting(true); starting.current = setTimeout(() => { starting.current = null; setCounting(false); setScrolling(true); }, Math.max(0, (at - c.currentTime) * 1000));
    }
  });
  const toggleClick = () => { audio(); if (clicking) { click.stop(); setPref({ clickOn: false }); } else { click.start({ follow: mode === 'track' && loaded }); setPref({ clickOn: true }); } };
  const toggleLoop = () => {
    const on = !looping;
    if (mode === 'track' && loaded) {
      const s = (track.sections || []).findLast(x => engine.position >= x.start - 0.01);
      if (on && !s) return toast('Mark the sections in Timing first, then you can loop one.');
      engine.setLoop(on ? s : null);
    }
    loopAt.current = on ? section : null; setLooping(on); if (!on) setClimb(false);
  };
  const toggleClimb = () => { if (climb) { setClimb(false); setRate(1); return; } if (!looping) toggleLoop(); if (engine.loop) { setRate(0.7); setClimb(true); } };
  const change = m => { halt(); click.stop(); setLooping(false); loopAt.current = null; engine.setLoop(null); setMode(m); };
  const playChords = () => {
    if (strumming.current) return strumming.current.stop();
    const list = M.chartChords(chart), step = (p.chordBeats * 60) / bpm; if (!list.length) return toast('This chart has no chords to play.');
    let i = 0, at = audio().currentTime + 0.1, out;
    const t = setInterval(() => { if (i >= list.length) { if (audio().currentTime > at) strumming.current?.stop(); return; } if (audio().currentTime > at - 0.05) { out = strum(M.transposeChord(list[i].chord, shift, key), at, step * 1.1); setSounding(list[i].id); at += step; i++; } }, 20);
    strumming.current = { stop() { clearInterval(t); out?.disconnect(); setSounding(null); strumming.current = null; } };
    setSounding(' ');
  };
  // Closing the window stops the microphone, and a late answer is thrown away.
  const stopHearing = () => { ear.current?.abort(); ear.current = null; setHearing(null); };
  const hear = async () => {
    ear.current?.abort(); const mine = ear.current = new AbortController(); halt();
    setHearing({ at: 0 });
    try { const r = await listenForKey(8, at => !mine.signal.aborted && setHearing({ at }), mine.signal); if (!mine.signal.aborted) setHearing(r ? { result: r } : { quiet: true }); }
    catch (e) { if (mine.signal.aborted) return; stopHearing(); toast(e.name === 'NotAllowedError' ? 'Allow the microphone to detect the key.' : e.name === 'NotFoundError' ? 'No microphone was found.' : e, true); }
  };
  useAction({
    toggle, click: toggleClick, loop: toggleLoop, nextSection: () => goSection(section + 1), prevSection: () => goSection(section - 1),
    restart: () => { engine.seek(0); setSection(0); scrollTo(0, 0); },
    ...Object.fromEntries(['vocals', 'drums', 'bass', 'guitar', 'piano', 'other'].map(n => ['mute:' + n, () => { const s = engine.stems.find(x => x.name === n); if (s) { s.mix.mute = !s.mix.mute; engine.applyMix(); } }])),
  });
  // Live mode: tell the band where I am, or go where the leader is.
  useEffect(() => { live?.publish?.({ section, playing, key, line: line ? { s: line.s, l: line.l } : null }); }, [section, playing, key, line, live?.leading]);
  useEffect(() => { const a = live?.at; if (!a || a.section == null) return; setSection(a.section); if (a.key) setKey(a.key); setLine(a.line || null); requestAnimationFrame(() => (a.line ? toLine(a.line) : jump(a.section))); }, [live?.at?.stamp, live?.at?.section, live?.at?.key]);

  // Two-finger pinch-to-zoom on chord sheet (respects pinchZoom pref)
  useEffect(() => {
    const el = score.current; if (!el || p.pinchZoom === false) return;
    let d0 = 0, f0 = p.font;
    const dist = e => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const ts = e => { if (e.touches.length === 2) { d0 = dist(e); f0 = prefs.get().font; } };
    const tm = e => { if (e.touches.length === 2 && d0 > 10) { e.preventDefault(); const next = Math.max(12, Math.min(44, Math.round(f0 * (dist(e) / d0)))); if (next !== prefs.get().font) setPref({ font: next }); } };
    const te = () => { d0 = 0; };
    el.addEventListener('touchstart', ts, { passive: true });
    el.addEventListener('touchmove', tm, { passive: false });
    el.addEventListener('touchend', te, { passive: true });
    return () => { el.removeEventListener('touchstart', ts); el.removeEventListener('touchmove', tm); el.removeEventListener('touchend', te); };
  }, [p.pinchZoom]);
  const [padOpen, setPadOpen] = useState(false);
  const [stageCue, setStageCue] = useState(null);
  const cueTimer = useRef();
  const showCueBanner = label => {
    setStageCue(label);
    clearTimeout(cueTimer.current);
    cueTimer.current = setTimeout(() => setStageCue(null), 2800);
  };
  const flashCue = label => {
    showCueBanner(label);
    if (live?.leading && live?.publishCue) live.publishCue(label);
  };
  useEffect(() => {
    const c = live?.at;
    if (!c?.cue || !c?.cueStamp || Date.now() - c.cueStamp > 10000) return;
    showCueBanner(c.cue);
  }, [live?.at?.cueStamp]);
  // Silent booth-to-stage whisper banner (strictly stage-only; never rendered on /show or /obs)
  const [whisper, setWhisper] = useState(null);
  const lastWhisperStamp = useRef(0);
  const handleWhisper = (text, stamp, from) => {
    const ts = Number(stamp || 0);
    if (!text) { setWhisper(null); return; }
    if (ts && ts <= lastWhisperStamp.current) return;
    lastWhisperStamp.current = ts || Date.now();
    setWhisper({ text: String(text), from: from || 'Booth', at: lastWhisperStamp.current });
  };
  useEffect(() => {
    if (!setId) return;
    const offChan = subscribeBoothChannel(setId, msg => {
      if (msg?.type === 'whisper' && msg.direction !== 'to-booth') {
        handleWhisper(msg.whisper ?? msg.value, msg.whisperStamp ?? msg.stamp, msg.whisperFrom ?? msg.from);
      }
    });
    const offRelay = subscribeLocalRelay(setId, msg => {
      if (msg?.type === 'whisper' && msg.direction !== 'to-booth') {
        handleWhisper(msg.whisper ?? msg.value, msg.whisperStamp ?? msg.stamp, msg.whisperFrom ?? msg.from);
      }
    });
    return () => { offChan(); offRelay(); };
  }, [setId]);
  useEffect(() => {
    const st = live?.whisperStamp ?? live?.at?.whisperStamp;
    if (st === 0 && lastWhisperStamp.current > 0) {
      lastWhisperStamp.current = 0;
      setWhisper(null);
      return;
    }
    if (!st) return;
    const txt = live?.whisper ?? live?.at?.whisper;
    const from = live?.whisperFrom ?? live?.at?.whisperFrom;
    if (Date.now() - st < 120000) handleWhisper(txt, st, from);
  }, [live?.whisperStamp, live?.at?.whisperStamp]);
  const pads = usePad(p);
  useEffect(() => {
    if (!('mediaSession' in navigator) || !song) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: song.title || 'Song',
        artist: `${song.artist || 'Living Bread Worship'} · Key ${key}`,
        album: 'Living Bread Worship',
      });
      navigator.mediaSession.setActionHandler('play', () => {
        if (mode === 'track' && loaded) engine.play();
        else if (!playing) toggle();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (mode === 'track' && loaded) engine.pause();
        else halt();
      });
    } catch { /* older browsers */ }
  }, [song?.title, song?.artist, key, mode, loaded, playing]);
  const sounds = [...new Set(M.chartChords(chart).map(c => M.transposeChord(c.chord, shift, key)))], tip = open === 'view' && easyCapo(sounds, key);
  const showCues = p.showTeamCues !== false;
  const sendToBooth = txt => {
    if (!setId || !String(txt || '').trim()) return;
    const clean = String(txt).trim();
    sendBoothWhisper(setId, clean, { from: u?.name || 'Member', instrument: p.instrument !== 'all' ? cap(p.instrument) : '' });
    setWhisperText('');
    setOpen(null);
    toast('Sent quietly to Tech Booth');
  };
  const keys = M.isMinor(baseKey) ? M.MINOR_KEYS : M.KEYS, edit = menu.find(m => m[0] === 'edit');
  const deep = mode === 'track' && ready && <>
    <div class="row knobs"><div class="step"><span>Speed</span><div><button aria-label="Slower" onClick={() => setRate(r => Math.max(0.5, +(r - 0.05).toFixed(2)))}>-</button><button class="val" aria-label="Back to full speed" onClick={() => setRate(1)}>{Math.round(rate * 100)}%</button><button aria-label="Faster" onClick={() => setRate(r => Math.min(1.5, +(r + 0.05).toFixed(2)))}>+</button></div></div>
      <div class="step"><span>Pitch</span><div><button aria-label="Lower pitch" onClick={() => (p.linkKey ? setKey(M.transposeKey(key, -1)) : setTuning(t => Math.max(-12, t - 1)))}>-</button><output>{semis > 0 ? '+' + semis : semis}</output><button aria-label="Raise pitch" onClick={() => (p.linkKey ? setKey(M.transposeKey(key, 1)) : setTuning(t => Math.min(12, t + 1)))}>+</button></div></div>
      <label class="check"><input type="checkbox" checked={p.linkKey} onChange={e => { setTuning(semis); setPref({ linkKey: e.target.checked }); }} />Match the song's key</label>{p.showPractice && loaded && <button aria-pressed={climb} onClick={toggleClimb}><Icon n="bolt" />{climb ? 'Getting faster each time' : 'Build up speed'}</button>}</div>
    <Tabs label="Track player" value={tab} onChange={v => { tabPicked.current = true; setTab(v); setTrackLyricsOnly(v === 'lyrics'); }} items={[['mixer', 'Mixer', !canControlAudio], ['lyrics', 'Lyrics'], ['camera', 'Camera']]} />
    {canControlAudio && tab === 'mixer' && (loaded ? <Mixer trackId={track.id} clicking={clicking} onClick={toggleClick} /> : <button onClick={attempt(load)} disabled={loading != null}>{loading != null ? `Loading, ${Math.round(loading * 100)}%` : 'Open the mixer'}</button>)}
    {tab === 'lyrics' && <><p>{trackLyricsOnly ? 'Chords are hidden, so singers see only the words.' : 'Lyrics follow the recording when timed.'}</p><label class="check"><input type="checkbox" checked={p.follow} onChange={e => setPref({ follow: e.target.checked })} />Scroll with the recording</label></>}
    {tab === 'camera' && <Camera title={song.title} beforeStart={load} start={() => { engine.seek(0); engine.play(); }} stop={() => engine.pause()} />}
    {canEdit && <div class="row"><button disabled={loading != null || !onTrack} onClick={attempt(async () => { if (await load()) { engine.pause(); setSheet(false); setOpen('timing'); } })}><Icon n="clock" />Timing</button>{onSplit && <button onClick={onSplit}>Replace track</button>}</div>}</>;
  const seek = t => { touched.current = 0; engine.seek(t); }, restart = () => { engine.seek(0); setSection(0); if (!sheet) scrollTo(0, 0); };
  const applyPreset = id => { const pr = PAD_PRESETS[id]; if (!pr) return; setPref({ padPreset: id, padWarmth: pr.warmth, padWeight: pr.weight, padShimmer: pr.shimmer, padAmbience: pr.ambience, padMotion: pr.motion, padMode: pr.mode, padFade: pr.fade }); };
  const padRow = canControlAudio ? <div class="padwrap">
    <div class="clickrow padrow">
      <button aria-pressed={pads.on} onClick={() => (pads.on ? pad.stop() : pad.play(M.keyRoot(key)))}><Icon n="pad" />Pad in {key}</button>
      <label><span>Pad volume</span><input type="range" min="0" max="1" step="0.01" aria-label="Pad volume" value={p.padVolume} onInput={e => setPref({ padVolume: +e.target.value })} /></label>
      <IconBtn n="tune" label="Pad settings" aria-pressed={padOpen} onClick={() => setPadOpen(o => !o)} />
    </div>
    {padOpen && <div class="padpanel">
      <div class="padpresets" role="group" aria-label="Pad preset">
        {Object.entries(PAD_PRESETS).map(([id, pr]) => (
          <button key={id} aria-pressed={p.padPreset === id} onClick={() => applyPreset(id)} title={pr.desc}>{pr.label}</button>
        ))}
      </div>
      <div class="padmode" role="group" aria-label="Pad voicing">
        {[['open', 'Open 5th'], ['major', 'Major'], ['minor', 'Minor']].map(([id, label]) => (
          <button key={id} aria-pressed={(p.padMode || 'open') === id} onClick={() => setPref({ padMode: id })}>{label}</button>
        ))}
      </div>
      <div class="padsliders">
        <label><span>Warmth</span><input type="range" min="0" max="1" step="0.01" value={p.padWarmth ?? 0.44} onInput={e => setPref({ padWarmth: +e.target.value, padPreset: 'custom' })} /></label>
        <label><span>Weight</span><input type="range" min="0" max="1" step="0.01" value={p.padWeight ?? 0.68} onInput={e => setPref({ padWeight: +e.target.value, padPreset: 'custom' })} /></label>
        <label><span>Shimmer</span><input type="range" min="0" max="1" step="0.01" value={p.padShimmer ?? 0.28} onInput={e => setPref({ padShimmer: +e.target.value, padPreset: 'custom' })} /></label>
        <label><span>Ambience</span><input type="range" min="0" max="1" step="0.01" value={p.padAmbience ?? 0.66} onInput={e => setPref({ padAmbience: +e.target.value, padPreset: 'custom' })} /></label>
        <label><span>Motion</span><input type="range" min="0" max="1" step="0.01" value={p.padMotion ?? 0.38} onInput={e => setPref({ padMotion: +e.target.value, padPreset: 'custom' })} /></label>
        <label><span>Fade <output>{(p.padFade ?? 3).toFixed(1)}s</output></span><input type="range" min="1" max="6" step="0.5" value={p.padFade ?? 3} onInput={e => setPref({ padFade: +e.target.value, padPreset: 'custom' })} /></label>
        <label><span>Low-cut <output>{Math.round(p.padHpf ?? 75)}Hz</output></span><input type="range" min="45" max="180" step="5" value={p.padHpf ?? 75} onInput={e => setPref({ padHpf: +e.target.value, padPreset: 'custom' })} /></label>
        <label><span>Rain / Air <output>{Math.round((p.padAir ?? 0) * 100)}%</output></span><input type="range" min="0" max="1" step="0.01" value={p.padAir ?? 0} onInput={e => setPref({ padAir: +e.target.value, padPreset: 'custom' })} /></label>
      </div>
      <div class="padswell" role="group" aria-label="Worship chord swells">
        <span class="quiet">Swell:</span>
        {[['I', [0, 4, 7, 12]], ['IV', [5, 9, 12, 17]], ['V', [7, 11, 14, 19]], ['vi', [9, 12, 16, 21]]].map(([deg, ints]) => (
          <button key={deg} type="button" onClick={() => pad.swellChord(ints, M.keyRoot(key))}>{deg}</button>
        ))}
      </div>
    </div>}
  </div> : null;
  const videoBox = <div class="videobox">{song.youtube ? <iframe title={`${song.title} on YouTube`} src={`https://www.youtube-nocookie.com/embed/${song.youtube}?rel=0`} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /> : <p>No video linked.{canEdit && ' Choose Edit in the menu to add one.'}</p>}</div>;
  const player = <><Choice label="Play along with" value={mode} onChange={m => { change(m); if (m === 'video') setSheet(false); }} items={[['track', 'Track'], ['scroll', 'Auto-scroll'], ['video', 'YouTube']]} />
    {mode === 'track' && !ready && <div class="offer">{onSplit ? <><p>Add the recording, and practice with any part turned down. It's free.</p><button class="main" onClick={onSplit}>Add a backing track</button></> : <p>There's no backing track. The person who added this song can add one.</p>}</div>}
    {mode === 'video' && wide && videoBox}
    {mode !== 'video' && !(mode === 'track' && !ready) && <>
      {mode === 'track' && (loaded ? <><Wave track={track} onSeek={seek} />      {mode === 'track' && loaded && <div class="row ab-loop" role="group" aria-label="Loop A-B markers">
        <button aria-pressed={abLoop.a != null} onClick={() => setAbLoop(x => ({ ...x, a: engine.position }))}>Set A{abLoop.a != null ? ` (${M.clock(Math.floor(abLoop.a))})` : ''}</button>
        <button aria-pressed={abLoop.b != null} onClick={() => { const b = engine.position; if (abLoop.a != null && b > abLoop.a + 0.3) { setAbLoop({ a: abLoop.a, b }); engine.setLoop({ start: abLoop.a, end: b }); setLooping(true); toast('Looping A–B'); } else { setAbLoop(x => ({ ...x, b })); } }}>Set B{abLoop.b != null ? ` (${M.clock(Math.floor(abLoop.b))})` : ''}</button>
        {(abLoop.a != null || abLoop.b != null) && <button class="plain" onClick={() => { setAbLoop({ a: null, b: null }); engine.setLoop(null); setLooping(false); }}>Clear A–B</button>}
      </div>}
</> : loading != null && <div class="loadline"><progress value={loading} aria-label="Loading the track" /><span>Loading</span></div>)}
      {mode === 'scroll' && <div class="scroll-speed-bar"><label class="slider">Speed<input type="range" min="0.25" max="3" step="0.05" value={speed} onInput={e => setSpeed(+e.target.value)} /><output>{speed.toFixed(2)}x</output></label><div class="step"><div><button type="button" aria-label="Slower scroll" onClick={() => setSpeed(s => Math.max(0.25, +(s - 0.1).toFixed(2)))}>−</button><button type="button" aria-label="Faster scroll" onClick={() => setSpeed(s => Math.min(3, +(s + 0.1).toFixed(2)))}>+</button></div></div></div>}
      <div class="transport"><button aria-pressed={looping} aria-label="Loop this section" onClick={toggleLoop}><Icon n="loop" /><span>Loop</span></button><IconBtn n="start" label="Back to the start" onClick={restart} /><button class="play" onClick={() => { if (sheet && mode === 'scroll') setSheet(false); setScrollPaused(false); toggle(); }} disabled={loading != null} aria-label={playing || counting ? 'Pause' : 'Play'}><Icon n={playing || counting ? 'pause' : 'play'} /></button><button aria-pressed={clicking} aria-label="Click" onClick={toggleClick}><Icon n="click" /><span>Click</span></button></div>
      <div class="clickrow"><BeatLights beats={beats} /><label><span>Click volume</span><input type="range" min="0" max="1.25" step="0.01" value={p.clickVolume} onInput={e => setPref({ clickVolume: +e.target.value })} /></label><span class="bpm">{Math.round(bpm * (mode === 'track' ? rate : speed))} BPM</span></div>
    </>}{padRow}</>;
  return <article class="song">
    {whisper && (
      <div class="stage-whisper" role="status" aria-live="polite">
        <div class="stage-whisper-msg">
          <small class="stage-whisper-kicker">TECH BOOTH WHISPER</small>
          <p><b>{whisper.from}:</b> {whisper.text}</p>
        </div>
        <div class="stage-whisper-acts">
          {setId && <button type="button" class="plain" onClick={() => setOpen('whisper')}>Reply booth</button>}
          <button type="button" class="plain" aria-label="Dismiss whisper" onClick={() => setWhisper(null)}>Dismiss ×</button>
        </div>
      </div>
    )}
    {stageCue && <div class="stage-cue-banner" role="status" aria-live="polite">{stageCue}</div>}
    <header class="songhead">{back && <IconBtn n="back" label="Back" onClick={back} />}<div class="names"><h1>{title}</h1><p>{sub}</p></div>
      <div class="keybox"><span id="keylabel">Key</span><div><button aria-label="Key down" onClick={() => setKey(M.transposeKey(key, -1))}>-</button><select aria-labelledby="keylabel" value={key} onChange={e => setKey(e.target.value)}>{!keys.includes(key) && <option>{key}</option>}{keys.map(k => <option value={k}>{k}</option>)}</select><button aria-label="Key up" onClick={() => setKey(M.transposeKey(key, 1))}>+</button></div></div>
      <button class="songhead-sec" aria-pressed={showCues} onClick={() => setPref({ showTeamCues: !showCues })} title="Show or hide team & stage cues"><Icon n="note" />Cues</button>
      {setId && <button class="songhead-sec" onClick={() => setOpen('whisper')} title="Send a silent note to Tech Booth"><Icon n="tv" />Booth</button>}
      <button class="songhead-sec" aria-pressed={touchLock} title="Lock screen touches" onClick={() => { setTouchLock(x => !x); toast(!touchLock ? 'Screen touches locked' : 'Screen unlocked'); }}>{touchLock ? 'Locked' : 'Lock'}</button>
      <button class="songhead-sec" onClick={() => setOpen('view')}><Icon n="view" />Display</button>{onEdit && <button type="button" class="songhead-sec" onClick={onEdit} title="Edit words and chords"><Icon n="edit" />Edit</button>}{action}
      <Menu items={[...menu, ['note', showCues ? 'Hide cues' : 'Show cues', () => setPref({ showTeamCues: !showCues })], setId && ['tv', 'Whisper to Booth', () => setOpen('whisper')], [touchLock ? 'unlock' : 'lock', touchLock ? 'Unlock screen' : 'Lock screen', () => { setTouchLock(x => !x); toast(!touchLock ? 'Screen touches locked' : 'Screen unlocked'); }], ['view', 'Display settings', () => setOpen('view')], ['play', sounding ? 'Stop the chords' : 'Hear the chords', playChords], ['mic', 'Detect the key', hear], ['note', mine?.text ? 'Change my note' : 'Add my own note', () => needUser() && setWriting(mine?.text || '')], ['print', 'Print chords', () => print()]].filter(Boolean)} /></header>
    <div class={'score' + (touchLock ? ' touch-locked' : '')} ref={score}>
      <div class="stage-meta-strip noprint">
        <div class="chips" role="group" aria-label="View preset">
          <button type="button" class={p.notation === 'hidden' ? 'on' : ''} onClick={() => applyStagePreset('singer')}>Lyrics</button>
          <button type="button" class={p.notation !== 'hidden' && p.notation !== 'numbers' ? 'on' : ''} onClick={() => applyStagePreset('player')}>Chords</button>
          {p.showNashville && <button type="button" class={p.notation === 'numbers' ? 'on' : ''} onClick={() => applyStagePreset('numbers')}>1–4–5</button>}
        </div>
        {origDisplayKey && origDisplayKey !== key && <span class="orig-key-chip">Team: <b>{key}</b> (Orig: {origDisplayKey})</span>}
        {scrollPaused && mode === 'scroll' && <button type="button" class="scroll-resume-chip" onClick={() => { setScrollPaused(false); setScrolling(true); }}>Scroll paused · Tap to resume</button>}
      </div>
      {key !== baseKey && <p class="cue keyed"><span>Shown in {key} ({vocalComfortBadge(shift)}). Original: {baseKey}.</span><button onClick={() => setKey(baseKey)}>Back to {baseKey}</button>{onKey && <button onClick={attempt(() => onKey(key, shift))}>Save in {key}</button>}</p>}
      {showCues && (song.teamCue || canEdit || live?.leading || canControlAudio) && (
        <div class="unified-cues noprint">
          <SongNotesBox songId={song.songId || song.id} canEdit={canEdit} initialNote={song.teamCue || ''} />
          {(canControlAudio || live?.leading) && (
            <div class="stagecues" role="group" aria-label="Stage cues">
              <span class="quiet">Flash Stage Cue:</span>
              {STAGE_CUES.concat(['Free']).map(c => (
                <button key={c} type="button" onClick={() => flashCue(c)}>{c}</button>
              ))}
            </div>
          )}
        </div>
      )}
      {!live && (p.showMemo || p.showVoiceMemo) && <VoiceMemoBox songId={song.songId || song.id} />}
      {mine?.text && <button class="mynote" onClick={() => setWriting(mine.text)}><Icon n="note" /><span>{mine.text}</span></button>}
      {(note || capo > 0) && <p class="cue">{capo > 0 && <><b>Capo {capo}</b> Chords are shown as you play them. </>}{note && <><b>Note</b> {note}</>}</p>}
      {chart.sections.length > 1 && <nav class="jump" aria-label="Sections">{chart.sections.map((s, i) => <button key={i} aria-current={section === i ? 'true' : undefined} onClick={() => goSection(i)}>{s.name}</button>)}</nav>}
      {chart.sections.length
        ? <Chart chart={chart} shift={shift} songKey={baseKey} shownKey={key} capo={capo} notation={p.notation} instrument={p.instrument} font={p.font} columns={p.columns} chordColors={!!p.chordColors} collapseRepeats={!!p.collapseRepeats} active={section} line={line} sounding={sounding} onChord={c => { strum(c, audio().currentTime + 0.02); setChord(c); }} onLine={loaded && mode === 'track' && cues.length ? (s, l) => { const all = cues.filter(c => c.s === s && c.l === l), c = all.find(x => x.t > engine.position) || all[0]; if (c) { touched.current = 0; engine.seek(Math.max(0, c.t - 0.1)); } } : null} lyricsOnly={p.notation === 'hidden' || (mode === 'track' && trackLyricsOnly && ready)} />
        : <div class="empty"><h2>No chords or words yet</h2><p>{canEdit ? 'Paste a chart or import a PDF.' : 'Only owners, Leaders, and Super Admins can edit this song.'}</p>{canEdit && edit && <button class="main" onClick={edit[2]}>Add chords</button>}</div>}
      {medley && next && (
        <div class="medley-strip noprint">
          <div><b>↷ Seamless Medley into {next.title}</b>{medley.nextKey && <span class="keytag">{medley.nextKey}</span>}{medley.pivot && <small>{medley.pivot}</small>}</div>
          <button type="button" class="main" onClick={next.go}>Next →</button>
        </div>
      )}
      {next && !medley && <button class="nextsong" onClick={next.go}><span>Next song</span><b>{next.title}</b><Icon n="next" /></button>}
    </div>

    {wide ? <aside class="desk" aria-label="Player">{player}{deep}</aside> : <aside class="desk bar" aria-label="Player">
      {mode === 'video' && videoBox}
      <div class="barrow">{mode !== 'video' && <button class="play" onClick={toggle} disabled={loading != null} aria-label={playing || counting ? 'Pause' : 'Play'}><Icon n={playing || counting ? 'pause' : 'play'} /></button>}
        <button class="barinfo" onClick={() => setSheet(true)}><b>{loading != null ? `Loading, ${Math.round(loading * 100)}%` : counting ? 'Counting in' : mode === 'track' && !ready ? 'No backing track' : chart.sections[section]?.name || title}</b><small>{mode === 'track' ? (rate !== 1 ? `Backing track, ${Math.round(rate * 100)}%` : 'Backing track') : mode === 'scroll' ? 'Auto-scroll' : 'YouTube'}</small></button>
        {canControlAudio && mode === 'track' && loaded && engine.stems.some(x => x.name === 'vocals') && <button class="karaoke-btn" aria-pressed={engine.stems.find(x => x.name === 'vocals')?.mix.mute} onClick={() => { const v = engine.stems.find(x => x.name === 'vocals'); if (v) { v.mix.mute = !v.mix.mute; engine.applyMix(); toast(v.mix.mute ? 'Vocals muted (Karaoke)' : 'Vocals on'); } }}>Vox</button>}
        {mode !== 'video' && <><BeatLights beats={beats} /><IconBtn n="click" label="Click" aria-pressed={clicking} onClick={toggleClick} /></>}
        <IconBtn n="up" label="Open the player" onClick={() => setSheet(true)} /></div>
      {mode === 'track' && loaded && <Wave track={track} onSeek={seek} />}
      {mode === 'scroll' && <div class="scroll-mini"><button type="button" aria-label="Slower" onClick={() => setSpeed(s => Math.max(0.25, +(s - 0.1).toFixed(2)))}>−</button><input class="speed" type="range" min="0.25" max="3" step="0.05" value={speed} aria-label="Scroll speed" onInput={e => setSpeed(+e.target.value)} /><button type="button" aria-label="Faster" onClick={() => setSpeed(s => Math.min(3, +(s + 0.1).toFixed(2)))}>+</button></div>}</aside>}
    {sheet && !wide && <Modal title="Player" onClose={() => setSheet(false)} wide class="deskmodal">{player}{deep}</Modal>}

    {open === 'view' && <Modal title="Display & Stage View" onClose={() => setOpen(null)}>
      <div class="field"><span>I play</span><Choice label="I play" value={p.instrument} onChange={instrument => setPref({ instrument })} items={M.INSTRUMENTS.map(i => [i, i === 'all' ? 'Everything' : cap(i)])} /></div>
      <div class="field"><span>Chords (tap any chord in chart for diagram)</span><Choice label="Chords" value={p.notation} onChange={notation => setPref({ notation })} items={[['letters', 'Letters'], ...(p.showNashville ? [['numbers', 'Numbers']] : []), ['hidden', 'Words only']]} /></div>
      <div class="grid2"><div class="field"><span>Text size</span><div class="step"><div><button aria-label="Smaller text" onClick={() => setPref({ font: Math.max(12, p.font - 1) })}>-</button><output>{p.font}</output><button aria-label="Larger text" onClick={() => setPref({ font: Math.min(44, p.font + 1) })}>+</button></div></div></div>
        <label class="field"><span>Capo</span><select value={capo} onChange={e => setCapo(+e.target.value)}>{Array.from({ length: 10 }, (_, i) => <option value={i}>{i ? `Fret ${i}` : 'No capo'}</option>)}</select></label>
        <div class="field"><span>Layout</span><Choice label="Layout" value={p.columns} onChange={columns => setPref({ columns })} items={[[1, 'One column'], [2, 'Two']]} /></div>
        <div class="field"><span>Count-in</span><Choice label="Count-in" value={p.countIn} onChange={countIn => setPref({ countIn })} items={[[0, 'Off'], [1, '1 bar'], [2, '2 bars']]} /></div></div>
      <div class="field"><span>Colors</span><Choice label="Colors" value={p.theme} onChange={theme => setPref({ theme })} items={[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark'], ['oled', 'OLED']]} /></div>
      <label class="check"><input type="checkbox" checked={showCues} onChange={e => setPref({ showTeamCues: e.target.checked })} />Show Team & Stage Cues bar</label>
      <label class="check"><input type="checkbox" checked={p.follow} onChange={e => setPref({ follow: e.target.checked })} />Scroll with the recording</label>
      {tip && tip.saves > 0.8 && tip.capo !== capo && <div class="hint row spread"><span>Capo {tip.capo} is easier on guitar: {tip.shapes.slice(0, 5).join(', ')}.</span><button onClick={() => setCapo(tip.capo)}>Use capo {tip.capo}</button></div>}
      <footer><button type="button" onClick={() => { setOpen(null); panel.set('settings'); }}>All display settings</button><button class="main" onClick={() => setOpen(null)}>Done</button></footer></Modal>}
    {open === 'whisper' && setId && <Modal title="Whisper to Tech Booth" onClose={() => setOpen(null)}>
      <p class="quiet">Appears prominently only on the Tech Booth operator screen — never on the Projector or OBS stream.</p>
      <div class="chips whisper-modal-chips">{STAGE_WHISPER_PRESETS.map(txt => <button key={txt} type="button" onClick={() => sendToBooth(txt)}>{txt}</button>)}</div>
      <form class="row whisper-modal-form" onSubmit={e => { e.preventDefault(); sendToBooth(whisperText); }}>
        <input class="grow" autoFocus value={whisperText} onInput={e => setWhisperText(e.target.value)} placeholder="Type a silent note to Tech Booth…" />
        <button class="main" disabled={!whisperText.trim()}>Send</button>
      </form>
    </Modal>}
    {p.flash && clicking && <Flash />}
    {open === 'timing' && loaded && <Timing track={recorded} song={song} chart={written} songKey={baseKey} onSave={onTrack} onClose={() => { engine.pause(); setOpen(null); }} />}
    {writing != null && <Modal title="My note" onClose={() => setWriting(null)}><form onSubmit={attempt(async e => { e.preventDefault(); const path = `users/${u.uid}/notes/${noteId}`; if (writing.trim()) await db.set(path, { text: writing.trim(), at: Date.now() }); else await db.del(path); setWriting(null); toast('Note saved'); })}><Field label="Only you can see this" hint="It shows wherever you open this song."><textarea rows="4" autoFocus value={writing} onInput={e => setWriting(e.target.value)} placeholder="Come in soft on verse 2" /></Field><footer><button type="button" onClick={() => setWriting(null)}>Cancel</button><button class="main">Save note</button></footer></form></Modal>}
    {chord && M.chordNotes(chord) && <Modal title={chord} onClose={() => setChord(null)}><div class="shapes big"><figure><GuitarShape chord={chord} /><figcaption>Guitar</figcaption></figure><figure><PianoShape chord={chord} /><figcaption>Piano</figcaption></figure></div>
      <p>Notes: {M.chordNotes(chord).intervals.map(i => M.noteName(M.chordNotes(chord).root + i, key)).join(', ')}. Bass plays {M.noteName(M.chordNotes(chord).bass, key)}.</p><footer><button onClick={() => strum(chord, audio().currentTime + 0.02)}>Hear it</button><button class="main" onClick={() => setChord(null)}>Done</button></footer></Modal>}
    {hearing && <Modal title="Detect the key" onClose={stopHearing}>{hearing.result
      ? <><p class="bigkey">{hearing.result.key}</p><p>{hearing.result.sure ? 'That was a clear match.' : `It could also be ${hearing.result.next}. Try again closer to the music.`}</p><footer><button onClick={hear}>Listen again</button><button class="main" onClick={() => { const r = hearing.result.key; setKey(M.isMinor(r) === M.isMinor(baseKey) ? r : M.isMinor(r) ? M.KEYS[M.mod(M.keyRoot(r) + 3)] : M.MINOR_KEYS[M.mod(M.keyRoot(r) - 3)]); stopHearing(); }}>Use this key</button></footer></>
      : hearing.quiet ? <><p>Nothing was loud enough to hear. Move closer to the music and try again.</p><footer><button onClick={stopHearing}>Close</button><button class="main" onClick={hear}>Listen again</button></footer></>
        : <><p>Listening for 8 seconds. Play or sing now.</p><progress value={hearing.at} aria-label="Listening" /><footer><button onClick={stopHearing}>Stop</button></footer></>}</Modal>}
  </article>;
}
function usePad(p) {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set(n => n + 1); pad.listeners.add(f); return () => pad.listeners.delete(f); }, []);
  useEffect(() => pad.setVolume(p.padVolume), [p.padVolume]);
  useEffect(() => { pad.configure({ warmth: p.padWarmth ?? 0.42, weight: p.padWeight ?? 0.68, shimmer: p.padShimmer ?? 0.25, ambience: p.padAmbience ?? 0.62, motion: p.padMotion ?? 0.35, mode: p.padMode || 'open', fade: p.padFade ?? 3, hpf: p.padHpf ?? 75, air: p.padAir ?? 0 }); }, [p.padWarmth, p.padWeight, p.padShimmer, p.padAmbience, p.padMotion, p.padMode, p.padFade, p.padHpf, p.padAir]);
  return pad;
}
function Flash() { const r = useRef(); useEffect(() => { let f, last = -2; const t = () => { const n = click.now; if (n !== last && r.current) { last = n; if (n >= 0) r.current.animate([{ opacity: n ? 0.45 : 1 }, { opacity: 0 }], { duration: 190 }); } f = requestAnimationFrame(t); }; t(); return () => cancelAnimationFrame(f); }, []); return <div class="flash" ref={r} aria-hidden="true" />; }
function useMedia(q) { const [v, set] = useState(() => matchMedia(q).matches); useEffect(() => { const m = matchMedia(q), f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, [q]); return v; }
