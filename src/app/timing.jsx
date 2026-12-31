import { useEffect, useRef, useState } from 'preact/hooks';
import * as M from './music.js';
import { audio, engine } from './audio/engine.js';
import { click } from './audio/click.js';
import { lineText, sectionsFrom } from './detect/align.js';
import { detectTrack } from './detect/run.js';
import { BeatLights } from './mixer.jsx';
import { Icon, IconBtn, Modal, Tabs, confirmBox, prefs, setPref, toast, useTick } from './ui.jsx';

export function Timing({ track, song, chart, songKey, onSave, onClose }) {
  useTick(engine, ['state']);
  const p = prefs.use(), [tab, setTab] = useState('click'), [dirty, setDirty] = useState(false), [busy, setBusy] = useState(null), stop = useRef(null);
  const [t, setT] = useState(() => ({ bpm: track.bpm || 100, offset: track.offset || 0, beats: track.beats || null, one: track.one || 0, key: track.key || songKey, cues: track.cues || [], sections: track.sections?.length ? track.sections : M.layoutSections(chart, engine.duration, track.offset || 0) }));
  const upd = x => { setT(o => ({ ...o, ...(typeof x === 'function' ? x(o) : x) })); setDirty(true); };
  const perBar = +song.beats || 4, taps = useRef([]), [tapping, setTapping] = useState(-1);
  const lines = chart.sections.flatMap((s, si) => s.lines.map((l, li) => ({ s: si, l: li, text: lineText(l).trim() })).filter(x => x.text));
  useEffect(() => { audio(); const was = click.on && click.follow; click.start({ follow: true }); return () => { if (!was) click.stop(); stop.current?.abort(); }; }, []);
  useEffect(() => { click.set({ bpm: t.bpm, offset: t.offset, grid: t.beats, one: t.one }); return () => click.set({ bpm: track.bpm || 100, offset: track.offset || 0, grid: track.beats || null, one: track.one || 0 }); }, [t.bpm, t.offset, t.beats, t.one]);

  const detect = async words => {
    stop.current = new AbortController(); engine.pause(); setBusy({ name: 'Starting', at: null });
    try {
      const r = await detectTrack(track.stems, { chart, hint: tab === 'click' ? null : t.bpm, beatsPerBar: perBar, language: song.language, words, onStep: (name, at) => setBusy({ name, at }), signal: stop.current.signal });
      if (!r) return;
      upd({ bpm: r.bpm, offset: r.offset, beats: r.beats, one: r.one || 0, ...(words && r.cues.length ? { cues: r.cues, sections: r.sections } : {}) });
      toast(!words ? 'Found the beat' : { words: 'Matched the singing to the words', chords: 'Matched by the chords, because the words weren\'t clear enough', none: 'Found the beat, but couldn\'t match the words. Try tapping them in.' }[r.by]);
    } catch (e) { toast(e, true); } finally { setBusy(null); }
  };
  // Half and double keep the first beat of the bar where it is.
  const scale = f => upd(o => { if (!o.beats) return { bpm: +(o.bpm * f).toFixed(2), offset: +(o.offset % ((perBar * 60) / (o.bpm * f))).toFixed(3) }; const g = f === 2 ? o.beats.flatMap((b, i) => (i < o.beats.length - 1 ? [b, +((b + o.beats[i + 1]) / 2).toFixed(3)] : [b])) : o.beats.filter((_, i) => (i - o.one) % 2 === 0); return { bpm: +(o.bpm * f).toFixed(2), beats: g, one: Math.floor((f === 2 ? o.one * 2 : o.one / 2) % perBar) }; });
  const nudge = d => upd(o => (o.beats ? { beats: o.beats.map(b => +(b + d).toFixed(3)) } : { offset: +(o.offset + d).toFixed(3) }));
  const here = () => { const k = click.after(engine.position - 30 / t.bpm); upd(o => (o.beats ? { one: ((k % perBar) + perBar) % perBar } : { offset: +(((click.timeOf(k) % ((perBar * 60) / o.bpm)) + (perBar * 60) / o.bpm) % ((perBar * 60) / o.bpm)).toFixed(3) })); };
  const tapBeat = () => {
    if (!engine.playing) { taps.current = []; engine.play(); return; }
    const a = taps.current; if (a.length && engine.position - a.at(-1) > 3) a.length = 0;
    a.push(engine.position); if (a.length < 5) return;
    const n = a.length, mx = (n - 1) / 2, my = a.reduce((x, y) => x + y, 0) / n, b = a.reduce((s, y, i) => s + (i - mx) * (y - my), 0) / a.reduce((s, _, i) => s + (i - mx) ** 2, 0), first = my - b * mx, bar = b * perBar;
    upd({ bpm: +(60 / b).toFixed(1), offset: +(((first % bar) + bar) % bar).toFixed(3), beats: null });
  };
  const startTap = () => { upd({ cues: [] }); setTapping(0); engine.seek(0); if (!engine.playing) engine.play(); };
  const tapLine = () => { const x = lines[tapping % lines.length]; upd(o => ({ cues: [...o.cues, { t: +Math.max(0, engine.position - 0.15).toFixed(2), s: x.s, l: x.l }] })); setTapping(tapping + 1); };
  const doneTap = () => { setTapping(-1); engine.pause(); upd(o => ({ sections: sectionsFrom(chart, o.cues, engine.duration) })); };
  useEffect(() => { const k = e => { if (e.key !== ' ' || e.target.closest('input,select,textarea')) return; e.preventDefault(); e.stopPropagation(); if (tapping >= 0) tapLine(); else if (tab === 'click') tapBeat(); }; addEventListener('keydown', k, true); return () => removeEventListener('keydown', k, true); });
  const close = async () => { if (!dirty || await confirmBox('Close without saving?', 'Your timing changes will be lost.', 'Close')) onClose(); };
  const save = () => {
    const sections = [...t.sections].sort((a, b) => a.start - b.start).map((x, i, all) => ({ ...x, end: all[i + 1]?.start ?? engine.duration }));
    onSave({ ...t, bpm: +t.bpm || 100, offset: +t.offset || 0, sections, cues: [...t.cues].sort((a, b) => a.t - b.t) }); toast('Timing saved'); onClose();
  };
  const play = <button onClick={() => (engine.playing ? engine.pause() : engine.play())}><Icon n={engine.playing ? 'pause' : 'play'} />{engine.playing ? 'Pause' : 'Play'}</button>;
  return <Modal title="Timing" onClose={close} wide>
    {busy ? <><p class="stage" role="status">{busy.name}{busy.at != null && `, ${Math.round(busy.at * 100)}%`}</p><progress value={busy.at ?? undefined} max="1" /><footer><button onClick={() => stop.current?.abort()}>Stop</button></footer></> : <>
      <Tabs label="Timing" value={tab} onChange={x => { if (tapping >= 0) doneTap(); setTab(x); }} items={[['click', 'Click'], ['words', 'Words'], ['sections', 'Sections']]} />
      {tab === 'click' && <>
        <p>Play the song and listen. The click should land exactly with the drums, with the high click on beat one.</p>
        <div class="row">{play}<BeatLights beats={perBar} /><button onClick={() => detect(false)}>Detect again</button></div>
        <label class="slider">Click volume<input type="range" min="0" max="1.25" step="0.01" value={p.clickVolume} onInput={e => setPref({ clickVolume: +e.target.value })} /></label>
        <div class="grid2"><label class="field"><span>Tempo (BPM)</span><input type="number" min="30" max="300" step="0.1" value={t.bpm} onInput={e => +e.target.value >= 30 && upd({ bpm: +e.target.value, beats: null })} /><small>{t.beats ? 'This recording speeds up and slows down, so the click follows it beat by beat.' : 'This recording keeps a steady tempo.'}</small></label>
          <div class="field"><span>Counting too fast or slow?</span><div class="row"><button onClick={() => scale(0.5)}>Half speed</button><button onClick={() => scale(2)}>Double speed</button></div></div>
          <div class="field"><span>High click on the wrong beat?</span><button onClick={here} disabled={!engine.playing}>This beat is one</button><small>Press it on beat one while the song plays.</small></div>
          <div class="field"><span>Click slightly off?</span><div class="row"><button onClick={() => nudge(-0.01)}>Earlier</button><button onClick={() => nudge(0.01)}>Later</button></div></div></div>
        <button class="tap" onPointerDown={e => { e.preventDefault(); tapBeat(); }}>Tap the beat<small>Start on beat one and tap at least five times. The space bar works too.</small></button></>}
      {tab === 'words' && (tapping >= 0 ? <>
        <p class="nowline">{lines[tapping % lines.length].text}</p><p class="quiet">Then: {lines[(tapping + 1) % lines.length].text}</p>
        <button class="tap" onPointerDown={e => { e.preventDefault(); tapLine(); }}>Tap when this line starts<small>{chart.sections[lines[tapping % lines.length].s].name}. The space bar works too.</small></button>
        <div class="row"><label class="field"><span>Singing something else? Jump to</span><select value="" onChange={e => setTapping(lines.findIndex(x => x.s === +e.target.value))}><option value="">Choose a section</option>{chart.sections.map((s, i) => lines.some(x => x.s === i) && <option value={i}>{i + 1}. {s.name}</option>)}</select></label></div>
        <footer><button onClick={() => { upd(o => ({ cues: o.cues.slice(0, -1) })); setTapping(Math.max(0, tapping - 1)); }} disabled={!t.cues.length}>Undo last tap</button><button class="main" onClick={doneTap}>Finish</button></footer></> : <>
        <p>{t.cues.length ? `${t.cues.length} lines are timed. The chart highlights each one as it's sung.` : 'No lines are timed yet, so the chart follows whole sections only.'}</p>
        <div class="row"><button class="main" disabled={!lines.length} onClick={() => detect(true)}>Match the singing for me</button><button disabled={!lines.length} onClick={startTap}>Tap them in myself</button></div>
        {t.cues.length > 0 && <><div class="field"><span>Highlight comes late or early?</span><div class="row"><button onClick={() => upd(o => ({ cues: o.cues.map(c => ({ ...c, t: +Math.max(0, c.t - 0.2).toFixed(2) })) }))}>All earlier</button><button onClick={() => upd(o => ({ cues: o.cues.map(c => ({ ...c, t: +(c.t + 0.2).toFixed(2) })) }))}>All later</button></div></div>
          <ul class="sections cues">{t.cues.map((c, i) => <li key={i}><button onClick={() => { engine.seek(Math.max(0, c.t - 0.5)); if (!engine.playing) engine.play(); }} aria-label={`Play from ${M.clock(c.t)}`}>{M.clock(c.t)}</button><span class="grow">{lineText(chart.sections[c.s]?.lines[c.l] || {}).trim() || chart.sections[c.s]?.name}</span><IconBtn n="clock" label="Set to where the song is now" onClick={() => upd(o => ({ cues: o.cues.map((x, j) => (j === i ? { ...x, t: +engine.position.toFixed(2) } : x)) }))} /><IconBtn n="trash" label="Remove this line's time" onClick={() => upd(o => ({ cues: o.cues.filter((_, j) => j !== i) }))} /></li>)}</ul></>}</>)}
      {tab === 'sections' && <>
        <p>Sections let you jump and loop. Press Mark while the song plays to set where one begins.</p><div class="row">{play}<button onClick={() => engine.seek(engine.position - 5)}>Back 5 seconds</button>{t.cues.length > 0 && <button onClick={() => upd(o => ({ sections: sectionsFrom(chart, o.cues, engine.duration) }))}>Rebuild from the words</button>}</div>
        <ul class="sections">{t.sections.map((s, i) => { const set = x => upd(o => ({ sections: o.sections.map((y, j) => (j === i ? { ...y, ...x } : y)) })); return <li key={s.id}><button onClick={() => set({ start: +engine.position.toFixed(2) })}>Mark</button><input class="num" type="number" min="0" step="0.1" value={s.start} aria-label="Starts at, in seconds" onInput={e => set({ start: +e.target.value })} /><input value={s.name} aria-label="Section name" onInput={e => set({ name: e.target.value })} /><select value={s.part ?? ''} aria-label="Chart section to show" onChange={e => set({ part: e.target.value === '' ? null : +e.target.value })}><option value="">Not in the chart</option>{chart.sections.map((c, j) => <option value={j}>{j + 1}. {c.name}</option>)}</select><IconBtn n="trash" label={`Remove ${s.name}`} onClick={() => upd(o => ({ sections: o.sections.filter((_, j) => j !== i) }))} /></li>; })}</ul>
        <button onClick={() => upd(o => ({ sections: [...o.sections, { id: 's' + Date.now(), name: 'Section', start: +engine.position.toFixed(2), end: engine.duration, part: null }] }))}>Add a section here</button>
        <label class="field"><span>Key of the recording</span><select value={t.key} onChange={e => upd({ key: e.target.value })}>{[...M.KEYS, ...M.MINOR_KEYS].map(k => <option>{k}</option>)}</select>{track.heardKey && track.heardKey !== t.key && <small>It sounds like {track.heardKey}. If the track clashes with your chart, try that.</small>}</label></>}
      {tapping < 0 && <footer><button onClick={close}>Cancel</button><button class="main" disabled={!dirty} onClick={save}>Save timing</button></footer>}</>}
  </Modal>;
}
