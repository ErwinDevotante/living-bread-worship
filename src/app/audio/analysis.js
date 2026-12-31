// Key and tempo detection. Runs in the browser, so it costs nothing.
import { keyFromChroma } from '../music.js';

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let r = 1, m = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2, tr = re[q] * r - im[q] * m, ti = re[q] * m + im[q] * r;
        re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
        const t = r * wr - m * wi; m = r * wi + m * wr; r = t;
      }
    }
  }
}
export function detectKey(x, sr) {
  const N = 4096, chroma = Array(12).fill(0);
  for (let s = 0; s + N <= x.length; s += N) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = x[s + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    fft(re, im);
    for (let k = 1; k < N / 2; k++) {
      const f = (k * sr) / N;
      if (f < 65 || f > 2000) continue;
      chroma[((Math.round(12 * Math.log2(f / 440)) + 9) % 12 + 12) % 12] += Math.hypot(re[k], im[k]);
    }
  }
  return keyFromChroma(chroma);
}
export function detectTempo(x, sr) {
  const N = 512, H = 128, fps = sr / H, frames = Math.floor((x.length - N) / H);
  if (frames < fps * 4) return null;
  let prev = new Float64Array(N / 2);
  const on = new Float64Array(frames);
  for (let f = 0; f < frames; f++) {
    const re = new Float64Array(N), im = new Float64Array(N), mag = new Float64Array(N / 2);
    for (let i = 0; i < N; i++) re[i] = x[f * H + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    fft(re, im);
    for (let k = 1; k < N / 2; k++) { mag[k] = Math.log1p(20 * Math.hypot(re[k], im[k])); const d = mag[k] - prev[k]; if (d > 0) on[f] += d; }
    prev = mag;
  }
  const mean = on.reduce((a, b) => a + b, 0) / frames;
  for (let i = 0; i < frames; i++) on[i] = Math.max(0, on[i] - mean);
  const at = (i) => { const a = Math.floor(i), b = i - a; return (on[a] || 0) * (1 - b) + (on[a + 1] || 0) * b; };
  // Score every tempo by how much energy lands on an evenly spaced grid. Mild preference for around 110.
  let best = { score: -1 };
  const n = Math.min(frames, Math.floor(fps * 90));
  for (let bpm = 65; bpm <= 185; bpm += 0.5) {
    const lag = (60 / bpm) * fps;
    let s = 0;
    for (let i = 0; i + lag * 4 < n; i++) s += on[i] * (at(i + lag) + 0.5 * at(i + lag * 2) + 0.5 * at(i + lag * 4));
    s *= Math.exp(-0.5 * (Math.log2(bpm / 110) / 0.7) ** 2);
    if (s > best.score) best = { score: s, bpm };
  }
  // Refine over the full song, then find where the first beat falls.
  let fine = { score: -1 };
  for (let bpm = best.bpm - 0.6; bpm <= best.bpm + 0.6; bpm += 0.05) {
    const len = (60 / bpm) * fps;
    for (let ph = 0; ph < len; ph += 1) { let s = 0; for (let t = ph; t < frames; t += len) s += at(t); if (s > fine.score) fine = { score: s, bpm, offset: (ph * H + N / 2) / sr }; }
  }
  const bpm = Math.abs(fine.bpm - Math.round(fine.bpm)) < 0.12 ? Math.round(fine.bpm) : +fine.bpm.toFixed(2);
  return { bpm, offset: +(fine.offset % (60 / bpm)).toFixed(3) };
}
export async function toMono(buffer, sr = 11025) {
  const x = new OfflineAudioContext(1, Math.ceil(buffer.duration * sr), sr), s = x.createBufferSource();
  s.buffer = buffer; s.connect(x.destination); s.start();
  return (await x.startRendering()).getChannelData(0);
}
// Listens to the microphone and says what key it hears.
export async function listenForKey(seconds, onTick) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const c = new AudioContext(), an = c.createAnalyser(), src = c.createMediaStreamSource(stream);
  an.fftSize = 8192; an.smoothingTimeConstant = 0; src.connect(an);
  const bins = new Float32Array(an.frequencyBinCount), chroma = Array(12).fill(0);
  let heard = false;
  try {
    for (let t = 0; t < seconds * 5; t++) {
      await new Promise(r => setTimeout(r, 200));
      an.getFloatFrequencyData(bins);
      bins.forEach((v, k) => { const f = (k * c.sampleRate) / an.fftSize; if (f > 65 && f < 2000 && v > -75) { heard = true; chroma[((Math.round(12 * Math.log2(f / 440)) + 9) % 12 + 12) % 12] += 10 ** (v / 20); } });
      onTick?.((t + 1) / (seconds * 5));
    }
  } finally { stream.getTracks().forEach(t => t.stop()); c.close(); }
  return heard ? keyFromChroma(chroma) : null;
}
