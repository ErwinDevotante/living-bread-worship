// Listens to the microphone and says what key it hears. Stops the moment the signal is aborted.
import { micOpen } from './engine.js';
import { keyFromChroma } from '../music.js';
export async function listenForKey(seconds, onTick, signal) {
  micOpen(true);
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).catch(e => { micOpen(false); throw e; });
  const c = new AudioContext(), an = c.createAnalyser(), src = c.createMediaStreamSource(stream);
  an.fftSize = 8192; an.smoothingTimeConstant = 0; src.connect(an);
  const bins = new Float32Array(an.frequencyBinCount), chroma = Array(12).fill(0);
  let heard = false;
  try {
    for (let t = 0; t < seconds * 5; t++) {
      await new Promise(r => setTimeout(r, 200));
      if (signal?.aborted) return null;
      an.getFloatFrequencyData(bins);
      bins.forEach((v, k) => { const f = (k * c.sampleRate) / an.fftSize; if (f > 65 && f < 2000 && v > -75) { heard = true; chroma[((Math.round(12 * Math.log2(f / 440)) + 9) % 12 + 12) % 12] += 10 ** (v / 20); } });
      onTick?.((t + 1) / (seconds * 5));
    }
  } finally { stream.getTracks().forEach(t => t.stop()); c.close(); micOpen(false); }
  return heard ? keyFromChroma(chroma) : null;
}
