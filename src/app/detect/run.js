// Gathers the right sound for the detector and runs it in the background.
import { audio, stemAudio } from '../audio/engine.js';

async function mix(buffers, rate) {
  const len = Math.max(...buffers.map(b => b.duration)), x = new OfflineAudioContext(1, Math.ceil(len * rate), rate);
  for (const b of buffers) { const s = x.createBufferSource(); s.buffer = b; s.connect(x.destination); s.start(); }
  return (await x.startRendering()).getChannelData(0);
}
/** parts: { vocals: Blob or stored key, ... }. Uses the same decoded sound the player uses, so times match exactly. */
export async function detectTrack(parts, { chart, hint, beatsPerBar, shift, language, words = true, onStep = () => {}, signal } = {}) {
  audio();
  const names = Object.keys(parts), band = names.filter(n => !['vocals', 'drums'].includes(n)), get = n => stemAudio(parts[n]);
  onStep('Listening to the band', null);
  // One part at a time, so a long song never needs every part in memory at full size.
  let duration = 0, full = null;
  for (const n of band.length ? band : names) { const b = await get(n), m = await mix([b], 11025); duration = Math.max(duration, b.duration); if (!full) full = m; else { if (m.length > full.length) { const t = m.slice(); full.forEach((v, i) => { t[i] += v; }); full = t; } else m.forEach((v, i) => { full[i] += v; }); } }
  const drums = names.includes('drums') ? await mix([await get('drums')], 11025) : full.slice(), vocals = names.includes('vocals') ? await mix([await get('vocals')], 16000) : null;
  if (signal?.aborted) return null;
  return new Promise((ok, no) => {
    const w = new Worker('/detector.js', { type: 'module', name: 'detector' }), end = f => v => { clearTimeout(limit); w.terminate(); f(v); };
    const limit = setTimeout(() => end(no)(new Error('Listening took too long, so it was stopped. You can set the timing by hand.')), 12 * 60e3);
    signal?.addEventListener('abort', () => end(ok)(null));
    w.onerror = e => end(no)(new Error(e.message || 'The listener couldn\'t start.'));
    w.onmessage = ({ data: m }) => {
      if (m.step === 'beat') onStep('Finding the beat', null);
      if (m.step === 'listener') onStep('Getting the listener ready', m.at);
      if (m.step === 'words') onStep('Matching the singing to the words', m.at);
      if (m.step === 'chords') onStep('Matching the chords', null);
      if (m.step === 'done') end(ok)({ ...m.result, duration });
      if (m.step === 'error') end(no)(new Error(m.error));
    };
    w.postMessage({ drums, full, vocals, vocalRate: 16000, chart, duration, hint, beatsPerBar, shift, language, words }, [drums.buffer, full.buffer, ...(vocals ? [vocals.buffer] : [])]);
  });
}
