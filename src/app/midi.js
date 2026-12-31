// MIDI controllers and page-turn pedals. Both end up as the same named actions.
import { prefs, setPref, store } from './ui.jsx';

export const ACTIONS = [
  ['toggle', 'Play or pause'], ['nextSong', 'Next song'], ['prevSong', 'Previous song'], ['nextSection', 'Next section'], ['prevSection', 'Previous section'],
  ['loop', 'Loop this section'], ['click', 'Click on or off'], ['restart', 'Back to the start'],
  ...['vocals', 'drums', 'bass', 'guitar', 'piano', 'other'].map(s => ['mute:' + s, `Mute ${s}`]),
];
export const midi = store({ state: 'off', inputs: [], learning: null, last: '' });
export const act = id => dispatchEvent(new CustomEvent('livingbread:action', { detail: id }));

export async function connectMidi() {
  if (!navigator.requestMIDIAccess) { midi.set(m => ({ ...m, state: 'unsupported' })); return; }
  try {
    const access = await navigator.requestMIDIAccess();
    const refresh = () => { const inputs = [...access.inputs.values()]; inputs.forEach(i => { i.onmidimessage = onMessage; }); midi.set(m => ({ ...m, state: 'on', inputs: inputs.map(i => i.name) })); };
    access.onstatechange = refresh; refresh();
    setPref({ midiOn: true });
  } catch { midi.set(m => ({ ...m, state: 'denied' })); }
}
export function onMessage({ data: [status, num, val] }) {
  const type = status >> 4, ch = (status & 15) + 1;
  if (type === 9 && !val) return;
  if (type === 11 && val < 64) return; // pedal released
  const id = type === 9 ? `note ${num} ch ${ch}` : type === 11 ? `cc ${num} ch ${ch}` : type === 12 ? `pc ${num} ch ${ch}` : null;
  if (!id) return;
  const { learning } = midi.get();
  if (learning) {
    const map = Object.fromEntries(Object.entries(prefs.get().midi).filter(([k]) => k !== id));
    setPref({ midi: { ...map, [id]: learning } });
    midi.set(m => ({ ...m, learning: null, last: id }));
    return;
  }
  midi.set(m => ({ ...m, last: id }));
  const a = prefs.get().midi[id];
  if (a) act(a);
}
const KEYS = { ' ': 'toggle', PageDown: 'nextSection', PageUp: 'prevSection', ArrowRight: 'nextSong', ArrowLeft: 'prevSong', l: 'loop', m: 'click', Home: 'restart' };
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input,textarea,select,dialog,[role=tablist],[role=slider]')) return;
  if (e.key === ' ' && e.target.closest?.('button,a')) return;
  if (KEYS[e.key] && document.querySelector('.song')) { e.preventDefault(); act(KEYS[e.key]); }
});
