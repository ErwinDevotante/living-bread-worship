// Tuner and metronome, plus the card that helps people put the app on their phone.
import { useEffect, useRef, useState } from 'preact/hooks';
import { audio } from './audio/engine.js';
import { click } from './audio/click.js';
import { BeatLights } from './mixer.jsx';
import { hearNote } from './audio/pitch.js';
import { Choice, Icon, IconBtn, Modal, Tabs, prefs, setPref, store, toast } from './ui.jsx';

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const SETS = { guitar: [40, 45, 50, 55, 59, 64], bass: [28, 33, 38, 43], ukulele: [67, 60, 64, 69] };
const label = m => NOTES[m % 12] + (Math.floor(m / 12) - 1);
function pluck(m) { const c = audio(), o = c.createOscillator(), g = c.createGain(), t = c.currentTime; o.type = 'triangle'; o.frequency.value = 440 * 2 ** ((m - 69) / 12); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4); o.connect(g).connect(c.destination); o.start(t); o.stop(t + 2.5); }
function Tuner() {
  const [on, setOn] = useState(false), [n, setN] = useState(null), [kind, setKind] = useState('guitar');
  useEffect(() => {
    if (!on) return; const stop = new AbortController();
    hearNote(f => setN(f ? 69 + 12 * Math.log2(f / 440) : null), stop.signal).catch(e => { if (stop.signal.aborted) return; setOn(false); toast(e.name === 'NotAllowedError' ? 'Allow the microphone to use the tuner.' : e.name === 'NotFoundError' ? 'No microphone was found.' : e, true); });
    return () => { stop.abort(); setN(null); };
  }, [on]);
  const near = n == null ? null : SETS[kind].reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a)), aim = n == null ? null : Math.abs(near - n) < 2.5 ? near : Math.round(n), off = n == null ? 0 : Math.round((n - aim) * 100), good = n != null && Math.abs(off) <= 5;
  return <><Choice label="Instrument" value={kind} onChange={setKind} items={[['guitar', 'Guitar'], ['bass', 'Bass'], ['ukulele', 'Ukulele']]} />
    <div class={'tuner' + (good ? ' good' : '')}><b class={aim == null ? 'idle' : ''}>{aim == null ? (on ? 'Play a string' : 'Tuner') : NOTES[aim % 12]}</b><div class="needle" aria-hidden="true"><i style={{ left: 50 + Math.max(-50, Math.min(50, off)) + '%', opacity: n == null ? 0.25 : 1 }} /></div><p role="status">{n == null ? (on ? 'Listening' : 'Turn on the microphone, or tap a string to hear it.') : good ? 'In tune' : off < 0 ? 'Too low, tighten it' : 'Too high, loosen it'}</p></div>
    <div class="strings">{SETS[kind].map(m => <button key={m} class={aim === m ? 'on' : ''} aria-label={`Hear ${label(m)}`} onClick={() => pluck(m)}>{NOTES[m % 12]}</button>)}</div>
    <button class="main big" onClick={() => { audio(); setOn(!on); }}><Icon n="mic" />{on ? 'Stop' : 'Start the tuner'}</button></>;
}
function Metronome() {
  const p = prefs.use(), [bpm, setBpm] = useState(p.metroBpm || 80), [beats, setBeats] = useState(4), [on, setOn] = useState(false), taps = useRef([]);
  const to = v => { v = Math.max(30, Math.min(260, Math.round(v))); setBpm(v); setPref({ metroBpm: v }); };
  useEffect(() => { click.set({ bpm, beats, grid: null, offset: 0, volume: p.clickVolume }); if (on) click.start({}); return () => click.stop(); }, [on, bpm, beats]);
  useEffect(() => { click.set({ volume: p.clickVolume }); }, [p.clickVolume]);
  const tap = () => { const t = performance.now(), a = taps.current; if (a.length && t - a.at(-1) > 2000) a.length = 0; a.push(t); if (a.length > 6) a.shift(); if (a.length > 2) to((60000 * (a.length - 1)) / (a.at(-1) - a[0])); };
  return <><div class="metro"><IconBtn n="minus" label="Slower" onClick={() => to(bpm - 1)} /><p><b>{bpm}</b> BPM</p><IconBtn n="plus" label="Faster" onClick={() => to(bpm + 1)} /></div>
    <input type="range" min="30" max="260" value={bpm} aria-label="Tempo" onInput={e => to(+e.target.value)} />
    <div class="row centre"><BeatLights beats={beats} /></div>
    <div class="row spread"><Choice label="Beats per bar" value={beats} onChange={setBeats} items={[2, 3, 4, 6].map(n => [n, String(n)])} /><button onClick={tap}>Tap the beat</button></div>
    <label class="slider">Volume<input type="range" min="0" max="1.25" step="0.01" value={p.clickVolume} onInput={e => setPref({ clickVolume: +e.target.value })} /></label>
    <button class="main big" onClick={() => { audio(); setOn(!on); }}><Icon n={on ? 'pause' : 'play'} />{on ? 'Stop' : 'Start'}</button></>;
}
export function Tools({ onClose }) {
  const [tab, setTab] = useState('tuner');
  return <Modal title="Tools" onClose={onClose} class="tools"><Tabs label="Tools" value={tab} onChange={setTab} items={[['tuner', 'Tuner'], ['metronome', 'Metronome']]} />{tab === 'tuner' ? <Tuner /> : <Metronome />}</Modal>;
}

const installer = store(null);
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer.set(e); });
addEventListener('appinstalled', () => installer.set(null));
export function InstallCard() {
  const ask = installer.use(), [gone, setGone] = useState(!!localStorage.getItem('livingbread:noinstall'));
  const apple = /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone && !/FBAN|FBAV|CriOS/.test(navigator.userAgent);
  if (gone || !(ask || apple) || matchMedia('(display-mode: standalone)').matches) return null;
  return <div class="installcard"><img src="/logo-small.webp" alt="" width="44" height="44" /><p><b>Put this on your Home Screen</b><span>{ask ? 'It opens like an app, without the browser bar.' : 'Tap Share in Safari, then Add to Home Screen.'}</span></p>{ask && <button class="main" onClick={async () => { ask.prompt(); await ask.userChoice; installer.set(null); }}>Install</button>}<IconBtn n="x" label="Hide" onClick={() => { localStorage.setItem('livingbread:noinstall', 1); setGone(true); }} /></div>;
}
