import { useEffect, useRef, useState } from 'preact/hooks';
import { engine } from './audio/engine.js';
import { click } from './audio/click.js';
import { testChannel } from './audio/test-tone.js';
import { prefs, setPref, toast, useTick } from './ui.jsx';

export const cap = (s, twoStem = false) => (twoStem && s === 'other' ? 'Instrumental' : s[0].toUpperCase() + s.slice(1));
export const saveMix = id => { engine.applyMix(); try { localStorage.setItem('livingbread:mix:' + id, JSON.stringify(engine.getMix())); } catch { /* storage full, the mix still works */ } };

function Fader({ label, value, onInput, level, home = 1 }) {
  const m = useRef();
  useEffect(() => {
    if (!level) return;
    let r, v = 0; const f = () => { v = Math.max(level(), v * 0.88); if (m.current) m.current.style.transform = `scaleY(${1 - Math.min(1, Math.sqrt(v))})`; r = requestAnimationFrame(f); };
    f(); return () => cancelAnimationFrame(r);
  }, [level]);
  return <div class="fader"><span class="scale" aria-hidden="true"><i /><i /><i /><i /><i /></span><input type="range" min="0" max="1.25" step="0.01" value={value} aria-label={label} title="Double-press to reset" onInput={e => onInput(+e.target.value)} onDblClick={() => onInput(home)} /><span class="meter" aria-hidden="true">{level && <i ref={m} />}</span></div>;
}
function Channel({ s, pan, twoStem, onChange }) {
  const set = p => { Object.assign(s.mix, p); onChange(); }, name = cap(s.name, twoStem), level = useRef(() => engine.level(s)).current;
  return <div class={`chan ${s.name}${s.mix.mute ? ' muted' : ''}`} role="group" aria-label={name}>
    <button aria-pressed={s.mix.mute} class="m" aria-label={`Mute ${s.name}`} onClick={() => set({ mute: !s.mix.mute })}>Mute</button>
    <button aria-pressed={s.mix.solo} class="s" aria-label={`Play only ${s.name}`} onClick={() => set({ solo: !s.mix.solo })}>Solo</button>
    <Fader label={`${name} volume`} value={s.mix.gain} level={level} onInput={gain => set({ gain })} />
    {pan && <input class="pan" type="range" min="-1" max="1" step="0.1" value={s.mix.pan} aria-label={`${name}, left to right`} onInput={e => set({ pan: +e.target.value })} onDblClick={() => set({ pan: 0 })} />}
    <b>{name}</b></div>;
}
export function Mixer({ trackId, clicking, onClick }) {
  useTick(engine, ['mix', 'load']);
  const p = prefs.use(), [master, setMaster] = useState(() => engine.master.gain.value), [pan, setPan] = useState(() => engine.stems.some(s => s.mix.pan)), has = n => engine.stems.some(s => s.name === n);
  const change = () => saveMix(trackId), only = f => { for (const s of engine.stems) Object.assign(s.mix, { mute: !f(s.name), solo: false }); change(); };
  const muted = engine.stems.filter(s => s.mix.mute).map(s => s.name);
  const quick = [['Whole band', () => true], has('vocals') && ['No singing', n => n !== 'vocals'], has('vocals') && ['Singing only', n => n === 'vocals'], has('drums') && has('bass') && ['Drums and bass', n => n === 'drums' || n === 'bass']].filter(Boolean);
  const same = f => engine.stems.every(s => s.mix.mute === !f(s.name) && !s.mix.solo);
  return <div class="mixer">
    <div class="row quick">{quick.map(([n, f]) => <button key={n} aria-pressed={same(f)} onClick={() => only(f)}>{n}</button>)}
      <label>Practice without<select value={muted.length === 1 ? muted[0] : ''} onChange={e => only(n => n !== e.target.value)}><option value="">nobody</option>{engine.stems.map(s => <option value={s.name}>{s.name}</option>)}</select></label></div>
    <div class="row quick tech">
      <button aria-pressed={!!p.monoCheck} onClick={() => { const next = !p.monoCheck; setPref({ monoCheck: next }); engine.setMonoCheck(next); }}>Mono check</button>
      <button aria-pressed={p.limiter !== false} onClick={() => { const next = p.limiter === false; setPref({ limiter: next }); engine.setLimiter(next); }}>Safety limiter</button>
      <button onClick={() => { engine.fadeOut(4); toast('Fading out over 4s…'); }}>Fade out</button>
      <button onClick={() => { testChannel('left'); toast('Testing Left (Click)'); }}>Test L</button>
      <button onClick={() => { testChannel('right'); toast('Testing Right (Track)'); }}>Test R</button>
      <button onClick={() => {
        const now = performance.now();
        const arr = (window.__lbTap = (window.__lbTap || []).filter(t => now - t < 2500));
        arr.push(now);
        if (arr.length >= 2) {
          const avg = (arr.at(-1) - arr[0]) / (arr.length - 1);
          const bpm = Math.max(40, Math.min(220, Math.round(60000 / avg)));
          click.set({ bpm });
          toast(`Click synced: ${bpm} BPM`);
        }
      }}>Tap BPM</button>
      <label class="inline-opt">Click <select value={p.clickStyle || 'sine'} onChange={e => { const v = e.target.value; setPref({ clickStyle: v }); click.set({ style: v }); }}>
        <option value="sine">Sine</option><option value="woodblock">Woodblock</option><option value="rimshot">Rimshot</option><option value="shaker">Shaker</option>
      </select></label>
      <label class="inline-opt">Nudge {p.clickNudgeMs || 0}ms <input type="range" min="-100" max="100" step="5" value={p.clickNudgeMs || 0} onInput={e => { const v = +e.target.value; setPref({ clickNudgeMs: v }); click.set({ nudgeMs: v }); }} /></label>
    </div>
    <div class="board">{engine.stems.map(s => <Channel key={trackId + s.name} s={s} pan={pan} twoStem={engine.stems.length === 2} onChange={change} />)}
      <div class="chan click" role="group" aria-label="Click"><button class="m on" aria-pressed={clicking} onClick={onClick}>{clicking ? 'On' : 'Off'}</button><span /><Fader label="Click volume" value={p.clickVolume} home={0.6} onInput={v => setPref({ clickVolume: Math.min(1.25, v) })} />{pan && <span class="pan" />}<b>Click</b></div>
      <div class="chan master" role="group" aria-label="All"><button aria-pressed={pan} onClick={() => setPan(!pan)}>Pan</button><button onClick={() => { for (const s of engine.stems) Object.assign(s.mix, { gain: 1, pan: 0, mute: false, solo: false }); engine.master.gain.value = 1; setMaster(1); change(); }}>Reset</button><Fader label="Overall volume" value={master} onInput={v => { setMaster(v); engine.master.gain.value = v; }} />{pan && <span class="pan" />}<b>All</b></div></div>
  </div>;
}
// One light for each beat of the bar, so you can see the click with the sound off.
export function BeatLights({ beats }) {
  const r = useRef();
  useEffect(() => { let f, last = -2; const t = () => { const n = click.now; if (n !== last && r.current) { [...r.current.children].forEach((e, i) => e.classList.toggle('on', i === n)); last = n; } f = requestAnimationFrame(t); }; t(); return () => cancelAnimationFrame(f); }, [beats]);
  return <span class="lights" ref={r} aria-hidden="true">{Array.from({ length: beats }, (_, i) => <i key={i} class={i ? '' : 'one'} />)}</span>;
}
