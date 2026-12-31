import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as M from './music.js';
import { audio, engine } from './audio/engine.js';
import { click } from './audio/click.js';
import { listenForKey } from './audio/analysis.js';
import { Choice, Icon, IconBtn, Menu, Modal, attempt, go, prefs, setPref, toast, useAction, useTick, Tabs } from './ui.jsx';
import { Camera } from './camera.jsx';

const tape = name => /chorus|refrain|hook/i.test(name) ? 'pink' : /pre/i.test(name) ? 'orange' : /verse/i.test(name) ? 'blue' : /bridge/i.test(name) ? 'green' : 'violet';
const cap = s => s[0].toUpperCase() + s.slice(1);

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
export function Chart({ chart, shift, songKey, shownKey, capo, notation, instrument, font, active, sounding, onChord, lyricsOnly }) {
  const show = c => {
    if (!M.parseChord(c)) return c;
    const moved = M.transposeChord(c, shift, shownKey);
    if (notation === 'numbers') return M.toNumber(moved, shownKey);
    return capo ? M.transposeChord(moved, -capo, M.transposeKey(shownKey, -capo)) : moved;
  };
  const hide = lyricsOnly || instrument === 'drums' || instrument === 'others';
  const part = c => { if (instrument !== 'bass' || notation === 'numbers') return c; const p = M.parseChord(c); return p ? M.noteName(p.bass ?? p.root, shownKey) : c; };
  return <div class="chart" style={{ fontSize: font + 'px' }}>
    {chart.sections.map((s, si) => <section key={si} id={'part-' + si} class={active === si ? 'now' : ''}>
      <h3 class={'tape ' + tape(s.name)}>{s.name}</h3>
      {s.lines.map((l, li) => {
        if (l.cue) return !lyricsOnly && (l.cue === 'all' || instrument === 'all' || instrument === l.cue) ? <p class="cue" key={li}><b>{cap(l.cue === 'all' ? 'note' : l.cue)}</b> {l.text}</p> : null;
        if (!l.segs.length) return <br key={li} />;
        if (hide && !l.segs.some(g => g.text.trim())) return null;
        const chords = !hide && l.segs.some(g => g.chord);
        return <p key={li} class={chords ? 'line chords' : 'line'}>{words(l.segs).map((w, wi) => <span class="word" key={wi}>{w.map(({ g, gi, text }) => {
          const real = M.parseChord(g?.chord || '');
          return <span class="seg" key={gi}>{chords && (real
            ? <button class={'chord' + (sounding === `${si}.${li}.${gi}` ? ' on' : '')} onClick={() => onChord?.(notation === 'numbers' ? M.transposeChord(g.chord, shift, shownKey) : show(g.chord))}>{part(show(g.chord))}</button>
            : <i class={g?.chord ? 'chord' : 'chord none'}>{g?.chord || '\u200b'}</i>)}{(text || l.segs.some(x => x.text.trim())) && <span>{text || '\u00a0'}</span>}</span>;
        })}</span>)}</p>;
      })}
    </section>)}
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
  const c = audio(), n = M.chordNotes(chord); if (!n) return;
  const g = c.createGain(); g.gain.value = 0.16; g.connect(c.destination);
  [36 + n.bass, ...n.intervals.map(i => 48 + n.root + i)].forEach((m, i) => {
    const o = c.createOscillator(), e = c.createGain(), t = at + i * 0.012;
    o.type = 'triangle'; o.frequency.value = 440 * 2 ** ((m - 69) / 12);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(1, t + 0.01); e.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(e).connect(g); o.start(t); o.stop(t + len);
  });
  return g;
}

/* ---------- mixer ---------- */
function Strip({ s, pan, onChange }) {
  const m = useRef();
  useEffect(() => { let r, v = 0; const f = () => { v = Math.max(engine.level(s), v * 0.9); if (m.current) m.current.style.transform = `scaleX(${Math.min(1, v * 1.4)})`; r = requestAnimationFrame(f); }; f(); return () => cancelAnimationFrame(r); }, [s]);
  const set = p => { Object.assign(s.mix, p); onChange(); };
  return <div class={'strip ' + s.name + (s.mix.mute ? ' muted' : '')}>
    <b>{s.name === 'other' && engine.stems.length < 5 ? 'Other' : cap(s.name)}</b>
    <div class="fader"><span class="meter"><i ref={m} /></span><input type="range" min="0" max="1.25" step="0.01" value={s.mix.gain} aria-label={`${s.name} volume`} onInput={e => set({ gain: +e.target.value })} onDblClick={() => set({ gain: 1 })} /></div>
    <button aria-pressed={s.mix.mute} aria-label={`Mute ${s.name}`} onClick={() => set({ mute: !s.mix.mute })}>Mute</button><button class="solo" aria-pressed={s.mix.solo} aria-label={`Play only ${s.name}`} onClick={() => set({ solo: !s.mix.solo })}>Solo</button>
    {pan && <label class="pan">Left<input type="range" min="-1" max="1" step="0.1" value={s.mix.pan} aria-label={`${s.name} left to right`} onInput={e => set({ pan: +e.target.value })} onDblClick={() => set({ pan: 0 })} />Right</label>}
  </div>;
}
function Mixer({ trackId }) {
  useTick(engine, ['mix', 'load']);
  const [master, setMaster] = useState(() => engine.master.gain.value), [pan, setPan] = useState(false);
  const change = () => { engine.applyMix(); localStorage.setItem('livingbread:mix:' + trackId, JSON.stringify(engine.getMix())); };
  const practise = name => { for (const s of engine.stems) Object.assign(s.mix, { mute: s.name === name, solo: false }); change(); };
  return <div class="mixer">
    <label class="practise">Practise without<select value={engine.stems.filter(s => s.mix.mute).length === 1 ? engine.stems.find(s => s.mix.mute).name : ''} onChange={e => practise(e.target.value)}><option value="">Nothing muted</option>{engine.stems.map(s => <option value={s.name}>{cap(s.name)}</option>)}</select></label>
    {engine.stems.map(s => <Strip key={trackId + s.name} s={s} pan={pan} onChange={change} />)}
    <div class="strip master"><b>All</b><div class="fader"><input type="range" min="0" max="1.25" step="0.01" value={master} aria-label="Overall volume" onInput={e => { setMaster(+e.target.value); engine.master.gain.value = +e.target.value; }} /></div><button aria-pressed={pan} onClick={() => setPan(!pan)}>Left and right</button></div>
  </div>;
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

function SectionEditor({ track, chart, songKey, onSave, onClose }) {
  const [list, setList] = useState(() => (track.sections?.length ? track.sections : M.layoutSections(chart, engine.duration, track.offset || 0)).map(s => ({ ...s })));
  const [bpm, setBpm] = useState(track.bpm || 100), [offset, setOffset] = useState(track.offset || 0), [key, setKey] = useState(track.key || songKey);
  const taps = useRef([]);
  const upd = (i, p) => setList(l => l.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const tap = () => { const t = performance.now(); if (t - taps.current.at(-1) > 2000) taps.current = []; taps.current.push(t); const a = taps.current; if (a.length > 3) setBpm(Math.round((60000 * (a.length - 1)) / (a.at(-1) - a[0]))); };
  const save = () => {
    const s = [...list].sort((a, b) => a.start - b.start).map((x, i, all) => ({ ...x, end: all[i + 1]?.start ?? engine.duration }));
    onSave({ sections: s, bpm: +bpm || 100, offset: +offset || 0, key }); onClose();
  };
  return <Modal title="Sections and tempo" onClose={onClose} wide>
    <p>Play the song and press Mark when each section begins. Each section ends where the next one starts.</p>
    <div class="row"><button onClick={() => (engine.playing ? engine.pause() : engine.play())}>Play or pause</button><button onClick={() => engine.seek(engine.position - 5)}>Back 5 seconds</button></div>
    <div class="grid3">
      <label class="field"><span>Tempo (BPM)</span><span class="row tight"><input type="number" step="0.01" value={bpm} onInput={e => setBpm(e.target.value)} /><button onClick={tap}>Tap</button></span></label>
      <label class="field"><span>First beat (seconds)</span><span class="row tight"><input type="number" step="0.01" value={offset} onInput={e => setOffset(e.target.value)} /><button onClick={() => setOffset((engine.position % (60 / bpm)).toFixed(3))}>Now</button></span></label>
      <label class="field"><span>Recorded key</span><select value={key} onChange={e => setKey(e.target.value)}>{[...M.KEYS, ...M.MINOR_KEYS].map(k => <option>{k}</option>)}</select>{track.heardKey && track.heardKey !== key && <small>The recording sounds like {track.heardKey}.</small>}</label>
    </div>
    <ul class="sections">{list.map((s, i) => <li key={s.id}>
      <button onClick={() => upd(i, { start: +engine.position.toFixed(2) })}>Mark</button>
      <input class="num" type="number" step="0.1" value={s.start} aria-label="Starts at, in seconds" onInput={e => upd(i, { start: +e.target.value })} />
      <input value={s.name} aria-label="Section name" onInput={e => upd(i, { name: e.target.value })} />
      <select value={s.part ?? ''} aria-label="Chart section to show" onChange={e => upd(i, { part: e.target.value === '' ? null : +e.target.value })}><option value="">No chart section</option>{chart.sections.map((c, j) => <option value={j}>{j + 1}. {c.name}</option>)}</select>
      <IconBtn n="trash" label="Remove section" onClick={() => setList(l => l.filter((_, j) => j !== i))} />
    </li>)}</ul>
    <button onClick={() => setList(l => [...l, { id: 's' + Date.now(), name: 'Section', start: +engine.position.toFixed(2), end: engine.duration, part: null }])}>Add section at the playhead</button>
    <footer><button onClick={onClose}>Cancel</button><button class="main" onClick={save}>Save sections</button></footer>
  </Modal>;
}

/* ---------- the song view, used by song pages and setlists ---------- */
export function SongView({ song, track, canEdit, onTrack, onSplit, live, title, sub, back, menu = [], action, note, next }) {
  const p = prefs.use();
  useTick(engine, ['state', 'load']);
  const chart = useMemo(() => M.parseChart(song.chart), [song.chart]);
  const baseKey = song.key || chart.meta.key || M.guessKey(chart) || 'C';
  const [key, setKey] = useState(baseKey), [capo, setCapo] = useState(+song.capo || 0);
  const ready = track?.stems && Object.keys(track.stems).length > 0;
  const [mode, setMode] = useState(ready ? 'track' : song.youtube ? 'video' : 'scroll');
  const [panel, setPanel] = useState('mixer'), [openPanel, setOpenPanel] = useState(false), [view, setView] = useState(false);
  const [loading, setLoading] = useState(null), [section, setSection] = useState(0), [chord, setChord] = useState(null), [sounding, setSounding] = useState(null);
  const [scrolling, setScrolling] = useState(false), [speed, setSpeed] = useState(1), [looping, setLooping] = useState(false), [clicking, setClicking] = useState(click.on);
  const [editing, setEditing] = useState(false), [hearing, setHearing] = useState(null), [rate, setRate] = useState(1), [tuning, setTuning] = useState(0);
  const strumming = useRef(null), scrollRef = useRef({}), starting = useRef(null);
  const shift = M.semitonesBetween(baseKey, key);
  const bpm = track?.bpm || +song.bpm || +chart.meta.tempo || 100, beats = +song.beats || 4;
  const loaded = ready && engine.id === track.id && engine.stems.length > 0;
  const trackKey = track?.key || baseKey;
  const semis = p.linkKey ? M.semitonesBetween(trackKey, key) - (M.isMinor(trackKey) !== M.isMinor(key) ? 3 * (M.isMinor(trackKey) ? 1 : -1) : 0) : tuning;

  useEffect(() => { setKey(baseKey); setCapo(+song.capo || 0); setSection(0); setLooping(false); setScrolling(false); }, [song.id]);
  useEffect(() => () => { engine.unload(); click.stop(); clearTimeout(starting.current); strumming.current?.stop(); }, [song.id]);
  useEffect(() => { click.set({ bpm: click.follow && click.on ? bpm : bpm * (mode === 'track' ? 1 : speed), beats, offset: track?.offset || 0, volume: p.clickVolume, pan: p.split ? -1 : 0 }); if (engine.outPan) engine.outPan.pan.value = p.split ? 1 : 0; });
  useEffect(() => { const f = () => setClicking(click.on); click.listeners.add(f); return () => click.listeners.delete(f); }, []);
  useEffect(() => { if (loaded) engine.setSpeedAndKey(rate, semis).catch(e => toast(e, true)); }, [rate, semis, loaded]);
  useEffect(() => { if (ready && !song.youtube) setMode('track'); }, [ready]);

  const jump = (i, smooth = true) => { document.getElementById('part-' + i)?.scrollIntoView({ block: 'start', behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' }); };
  const goSection = i => {
    i = Math.max(0, Math.min(chart.sections.length - 1, i));
    setSection(i); jump(i);
    if (mode === 'track' && loaded) { const t = (track.sections || []).find(s => s.part === i); if (t) engine.seek(t.start); }
  };
  // Follow the recording through the chart.
  useEffect(() => {
    if (mode !== 'track' || !loaded) return;
    const sync = () => {
      const s = (track.sections || []).findLast(x => engine.position >= x.start - 0.01);
      if (s && s.part != null) setSection(o => { if (o !== s.part) jump(s.part); return s.part; });
    };
    engine.addEventListener('state', sync);
    const t = engine.playing && setInterval(sync, 100);
    return () => { engine.removeEventListener('state', sync); clearInterval(t); };
  }, [mode, loaded, engine.playing, track?.sections]);
  // Auto-scroll. One screen of music at 1x takes about as long as it would to play.
  useEffect(() => {
    if (!scrolling) return;
    let r, last = performance.now(), y = scrollY;
    const lines = chart.sections.reduce((a, s) => a + s.lines.length, 0) || 1, el = document.querySelector('.chart');
    const base = el.offsetHeight / (lines * 2 * beats * (60 / bpm));
    const f = now => {
      y += ((now - last) / 1000) * base * speed; last = now;
      if (Math.abs(scrollY - y) > 60) y = scrollY; // the person scrolled by hand
      scrollTo({ top: y, behavior: 'instant' });
      const top = 150, secs = [...document.querySelectorAll('.chart section')], i = Math.max(0, secs.findLastIndex(s => s.getBoundingClientRect().top < top));
      if (scrollRef.current.loop != null && secs[scrollRef.current.loop]?.getBoundingClientRect().bottom < top) { jump(scrollRef.current.loop, false); y = scrollY; } else setSection(i);
      if (y + innerHeight >= document.documentElement.scrollHeight - 1 && scrollRef.current.loop == null) return setScrolling(false);
      r = requestAnimationFrame(f);
    };
    r = requestAnimationFrame(f); return () => cancelAnimationFrame(r);
  }, [scrolling, speed, bpm]);

  async function load() {
    if (loaded) return true;
    setLoading(0);
    try {
      const ok = await engine.load(track, { mono: p.mono, onProgress: setLoading });
      if (!ok) return false;
      engine.applyMix(JSON.parse(localStorage.getItem('livingbread:mix:' + track.id) || 'null'));
      if (rate !== 1 || semis) await engine.setSpeedAndKey(rate, semis);
      return true;
    } finally { setLoading(null); }
  }
  const playing = mode === 'track' ? loaded && engine.playing : scrolling;
  const toggle = attempt(async () => {
    if (starting.current) { clearTimeout(starting.current); starting.current = null; }
    if (playing) { engine.pause(); setScrolling(false); if (click.on && !click.follow) click.stop(); return; }
    audio();
    if (mode === 'track') {
      if (!ready) return onSplit?.();
      if (!(await load())) return;
      const at = p.countIn ? click.countIn(p.countIn, bpm * rate) : undefined;
      if (clicking) click.start({ follow: true });
      engine.play(at);
    } else if (mode === 'scroll') {
      const at = p.countIn ? click.countIn(p.countIn, bpm * speed) : audio().currentTime;
      if (clicking) click.start({ at });
      starting.current = setTimeout(() => { starting.current = null; setScrolling(true); }, (at - audio().currentTime) * 1000);
    }
  });
  const toggleClick = () => { audio(); clicking ? click.stop() : click.start({ follow: mode === 'track' && loaded }); };
  const toggleLoop = () => {
    const on = !looping;
    if (mode === 'track' && loaded) {
      const s = (track.sections || []).findLast(x => engine.position >= x.start);
      if (on && !s) return toast('Mark the sections first, then you can loop one.');
      engine.setLoop(on ? s : null);
    }
    scrollRef.current.loop = on ? section : null; setLooping(on);
  };
  const playChords = () => {
    if (strumming.current) return strumming.current.stop();
    const list = M.chartChords(chart), step = (p.chordBeats * 60) / bpm; let i = 0, next = audio().currentTime + 0.1, out;
    const t = setInterval(() => { if (i >= list.length) return strumming.current?.stop(); if (audio().currentTime > next - 0.05) { out = strum(M.transposeChord(list[i].chord, shift, key), next, step * 1.1); setSounding(list[i].id); next += step; i++; } }, 20);
    strumming.current = { stop() { clearInterval(t); out?.disconnect(); setSounding(null); strumming.current = null; } };
    setSounding(' ');
  };
  const hear = attempt(async () => {
    setHearing({ at: 0 });
    let r;
    try { r = await listenForKey(8, at => setHearing({ at })); }
    catch (e) { setHearing(null); throw new Error(e.name === 'NotAllowedError' ? 'Allow the microphone to detect the key.' : e.message); }
    setHearing(r ? { result: r } : { quiet: true });
  });
  useAction({
    toggle, click: toggleClick, loop: toggleLoop, nextSection: () => goSection(section + 1), prevSection: () => goSection(section - 1),
    restart: () => { engine.seek(0); setSection(0); scrollTo(0, 0); },
    ...Object.fromEntries(['vocals', 'drums', 'bass', 'guitar', 'piano', 'other'].map(n => ['mute:' + n, () => { const s = engine.stems.find(x => x.name === n); if (s) { s.mix.mute = !s.mix.mute; engine.applyMix(); } }])),
  });

  // Live mode: tell the band where I am, or go where the leader is.
  useEffect(() => { live?.publish?.({ section, playing, key }); }, [section, playing, key, live?.leading]);
  useEffect(() => { if (live?.at && live.at.section != null) { setSection(live.at.section); jump(live.at.section); if (live.at.key) setKey(live.at.key); } }, [live?.at?.stamp, live?.at?.section, live?.at?.key]);

  const names = [...new Set(M.chartChords(chart).map(c => { const t = M.transposeChord(c.chord, shift, key); return capo && p.instrument === 'guitar' ? M.transposeChord(t, -capo, M.transposeKey(key, -capo)) : t; }))];
  const keys = M.isMinor(baseKey) ? M.MINOR_KEYS : M.KEYS;
  const steps = { speed: <div class="step"><span>Speed</span><div><button aria-label="Slower" onClick={() => setRate(r => Math.max(0.5, +(r - 0.05).toFixed(2)))}>-</button><button class="val" aria-label="Back to full speed" onClick={() => setRate(1)}>{Math.round(rate * 100)}%</button><button aria-label="Faster" onClick={() => setRate(r => Math.min(1.5, +(r + 0.05).toFixed(2)))}>+</button></div></div>,
    pitch: <div class="step"><span>Pitch</span><div><button aria-label="Lower pitch" onClick={() => (p.linkKey ? setKey(M.transposeKey(key, -1)) : setTuning(t => Math.max(-12, t - 1)))}>-</button><output>{semis > 0 ? '+' + semis : semis}</output><button aria-label="Raise pitch" onClick={() => (p.linkKey ? setKey(M.transposeKey(key, 1)) : setTuning(t => Math.min(12, t + 1)))}>+</button></div></div> };
  const change = m => { engine.pause(); setScrolling(false); click.stop(); setLooping(false); scrollRef.current.loop = null; engine.setLoop(null); setMode(m); };
  return <article class={'song' + (openPanel ? ' open' : '')}>
    <header class="songhead">{back && <IconBtn n="back" label="Back" onClick={back} />}<div class="names"><h1>{title}</h1><p>{sub}{key !== baseKey && <> <button class="reset" onClick={() => setKey(baseKey)}>Back to {baseKey}</button></>}</p></div>
      <div class="keybox"><span id="keylabel">Key</span><div><button aria-label="Key down" onClick={() => setKey(M.transposeKey(key, -1))}>-</button><select aria-labelledby="keylabel" value={key} onChange={e => setKey(e.target.value)}>{!keys.includes(key) && <option>{key}</option>}{keys.map(k => <option value={k}>{k}</option>)}</select><button aria-label="Key up" onClick={() => setKey(M.transposeKey(key, 1))}>+</button></div></div>
      <button onClick={() => setView(true)}><Icon n="view" />View</button>{action}
      <Menu items={[...menu, ['play', sounding ? 'Stop the chords' : 'Hear the chords', playChords], ['mic', 'Detect the key', hear]]} /></header>
    <div class="score">
      {(note || capo > 0) && <p class="cue">{capo > 0 && <><b>Capo {capo}</b> Chords are shown as you play them. </>}{note && <><b>Note</b> {note}</>}</p>}
      {(p.instrument === 'guitar' || p.instrument === 'piano') && p.notation === 'letters' && names.length > 0 && <div class="shapes">{names.map(n => <button key={n} onClick={() => strum(n, audio().currentTime + 0.02)}><b>{n}</b>{p.instrument === 'guitar' ? <GuitarShape chord={n} /> : <PianoShape chord={n} />}</button>)}</div>}
      {chart.sections.length > 1 && <nav class="jump" aria-label="Sections">{chart.sections.map((s, i) => <button key={i} aria-current={section === i ? 'true' : undefined} onClick={() => goSection(i)}>{s.name}</button>)}</nav>}
      {chart.sections.length
        ? <Chart chart={chart} shift={shift} songKey={baseKey} shownKey={key} capo={capo} notation={p.notation} instrument={p.instrument} font={p.font} active={section} sounding={sounding} onChord={c => { strum(c, audio().currentTime + 0.02); setChord(c); }} lyricsOnly={mode === 'track' && panel === 'lyrics' && loaded} />
        : <div class="empty"><h2>No chords or words yet</h2><p>{canEdit ? 'Paste a chart or import a PDF.' : 'The person who added this song hasn\'t added them.'}</p>{canEdit && menu.find(m => m[0] === 'edit') && <button class="main" onClick={menu.find(m => m[0] === 'edit')[2]}>Add the chart</button>}</div>}
      {next && <button class="nextsong" onClick={next.go}><span>Next song</span><b>{next.title}</b><Icon n="next" /></button>}
    </div>

    <aside class="desk" aria-label="Player">
      <div class="deskhead"><Choice label="Play along with" value={mode} onChange={change} items={[['track', 'Track'], ['scroll', <span>Auto<i>-scroll</i></span>], ['video', 'YouTube']]} />
        <button class="grab" aria-expanded={openPanel} onClick={() => setOpenPanel(!openPanel)}>{openPanel ? 'Close' : 'Mixer'}<Icon n={openPanel ? 'down' : 'up'} /></button></div>
      {mode === 'track' && !ready && <div class="offer"><h2>No backing track yet</h2>{onSplit ? <><p>Add the recording and practise with any part turned down. It's free and runs on your device.</p><button class="main" onClick={onSplit}>Add a backing track</button></> : <p>The person who added this song can add one.</p>}</div>}
      {mode === 'video' && <div class="videobox">{song.youtube ? <iframe title={`${song.title} on YouTube`} src={`https://www.youtube-nocookie.com/embed/${song.youtube}?rel=0`} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /> : <p>No video linked.{canEdit && ' Choose Edit in the menu to add one.'}</p>}</div>}
      {mode !== 'video' && !(mode === 'track' && !ready) && <>
        {mode === 'track' && (loaded ? <Wave track={track} onSeek={t => engine.seek(t)} /> : loading != null && <div class="loadline"><progress value={loading} /><span>Loading</span></div>)}
        {mode === 'scroll' && <label class="slider">Speed<input type="range" min="0.25" max="3" step="0.05" value={speed} onInput={e => setSpeed(+e.target.value)} /><output>{speed.toFixed(2)}x</output></label>}
        <div class="transport"><button aria-pressed={looping} onClick={toggleLoop}><Icon n="loop" /><span>Loop</span></button><IconBtn n="start" label="Back to the start" onClick={() => { engine.seek(0); setSection(0); scrollTo(0, 0); }} /><button class="play" onClick={toggle} disabled={loading != null} aria-label={playing ? 'Pause' : 'Play'}><Icon n={playing ? 'pause' : 'play'} /></button><button aria-pressed={clicking} onClick={toggleClick}><Icon n="click" /><span>Click</span></button></div>
      </>}
      {mode === 'track' && ready && <div class="panel">
        <div class="row">{steps.speed}{steps.pitch}<label class="check"><input type="checkbox" checked={p.linkKey} onChange={e => { setTuning(semis); setPref({ linkKey: e.target.checked }); }} />Follow the chart's key</label></div>
        <Tabs label="Track player" value={panel} onChange={setPanel} items={[['mixer', 'Mixer'], ['lyrics', 'Lyrics'], ['camera', 'Camera']]} />
        {panel === 'mixer' && (loaded ? <Mixer trackId={track.id} /> : <button onClick={attempt(load)} disabled={loading != null}>Open the mixer</button>)}
        {panel === 'lyrics' && <p>Chords are hidden, so singers see only the words. The page follows the recording.</p>}
        {panel === 'camera' && <Camera title={song.title} beforeStart={load} start={() => { engine.seek(0); engine.play(); }} stop={() => engine.pause()} />}
        {canEdit && <div class="row foot"><button disabled={!loaded} onClick={() => setEditing(true)}>Edit sections</button>{onSplit && <button onClick={onSplit}>Replace track</button>}</div>}
      </div>}
    </aside>

    {view && <Modal title="View" onClose={() => setView(false)}>
      <div class="field"><span>I play</span><Choice label="I play" value={p.instrument} onChange={instrument => setPref({ instrument })} items={M.INSTRUMENTS.map(i => [i, i === 'all' ? 'Everything' : cap(i)])} /></div>
      <div class="field"><span>Chords</span><Choice label="Chords" value={p.notation} onChange={notation => setPref({ notation })} items={[['letters', 'Letters'], ['numbers', 'Numbers']]} /></div>
      <div class="field"><span>Text size</span><div class="step"><div><button aria-label="Smaller text" onClick={() => setPref({ font: Math.max(12, p.font - 1) })}>-</button><output>{p.font}</output><button aria-label="Larger text" onClick={() => setPref({ font: Math.min(44, p.font + 1) })}>+</button></div></div></div>
      <label class="field"><span>Capo</span><select value={capo} onChange={e => setCapo(+e.target.value)}>{Array.from({ length: 10 }, (_, i) => <option value={i}>{i ? `Fret ${i}` : 'No capo'}</option>)}</select></label>
      <div class="field"><span>Count-in</span><Choice label="Count-in" value={p.countIn} onChange={countIn => setPref({ countIn })} items={[[0, 'Off'], [1, '1 bar'], [2, '2 bars']]} /></div>
      <div class="field"><span>Screen</span><Choice label="Screen" value={p.theme} onChange={theme => setPref({ theme })} items={[['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']]} /></div>
      <footer><button class="main" onClick={() => setView(false)}>Done</button></footer></Modal>}
    {chord && <Modal title={chord} onClose={() => setChord(null)}><div class="shapes big"><figure><GuitarShape chord={chord} /><figcaption>Guitar</figcaption></figure><figure><PianoShape chord={chord} /><figcaption>Piano</figcaption></figure></div>
      <p>Notes: {M.chordNotes(chord)?.intervals.map(i => M.noteName(M.chordNotes(chord).root + i, key)).join(', ')}. Bass plays {M.noteName(M.chordNotes(chord)?.bass ?? 0, key)}.</p><button onClick={() => strum(chord, audio().currentTime + 0.02)}>Hear it</button></Modal>}
    {hearing && <Modal title="Detect key" onClose={() => setHearing(null)}>{hearing.result
      ? <><p class="bigkey">{hearing.result.key}</p><p>{hearing.result.sure ? 'That was a clear match.' : `It could also be ${hearing.result.next}. Try again closer to the music.`}</p><footer><button onClick={hear}>Listen again</button><button class="main" onClick={() => { const r = hearing.result.key; setKey(M.isMinor(r) === M.isMinor(baseKey) ? r : M.isMinor(r) ? M.transposeKey(M.KEYS[M.keyRoot(r)], 3) : M.MINOR_KEYS[M.mod(M.keyRoot(r) - 3)]); setHearing(null); }}>Use this key</button></footer></>
      : hearing.quiet ? <><p>Nothing was loud enough to hear. Move closer to the music and try again.</p><button onClick={hear}>Listen again</button></>
        : <><p>Listening for 8 seconds. Play or sing now.</p><progress value={hearing.at} /></>}</Modal>}
    {editing && <SectionEditor track={track} chart={chart} songKey={baseKey} onSave={onTrack} onClose={() => setEditing(false)} />}
  </article>;
}
