// Finds the beat, the tempo and the first beat of each bar. Plain maths, no model, works on any language or style.
import { hann, makeFFT } from '../split/fft.js';
export const RATE = 11025;
const N = 512, HOP = 128, FPS = RATE / HOP, fft = makeFFT(N), win = hann(N);

// How much new energy arrives at each moment, split into low (kick, bass) and high (snare, hats).
export function onsets(x) {
  const n = Math.max(0, Math.floor((x.length - N) / HOP)), all = new Float32Array(n), low = new Float32Array(n), high = new Float32Array(n);
  let prev = new Float32Array(N / 2);
  for (let f = 0; f < n; f++) {
    const re = new Float32Array(N), im = new Float32Array(N), mag = new Float32Array(N / 2);
    for (let i = 0; i < N; i++) re[i] = x[f * HOP + i] * win[i];
    fft(re, im);
    for (let k = 1; k < N / 2; k++) {
      mag[k] = Math.log1p(30 * Math.hypot(re[k], im[k]));
      const d = mag[k] - prev[k];
      if (f && d > 0) { all[f] += d; if (k < 8) low[f] += d; else if (k > 60) high[f] += d; }
    }
    prev = mag;
  }
  // Take away the slowly moving background so quiet verses count as much as loud choruses.
  for (const e of [all, low, high]) {
    const w = Math.round(FPS * 2), sum = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + e[i];
    const out = e.slice();
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - w), b = Math.min(n, i + w), m = (sum[b] - sum[a]) / (b - a); out[i] = Math.max(0, e[i] - m) / (m + 0.5); }
    e.set(out);
  }
  return { all, low, high };
}
const at = (e, i) => { const a = Math.floor(i), b = i - a; return (e[a] || 0) * (1 - b) + (e[a + 1] || 0) * b; };

export function tempo(e, hint) {
  const n = Math.min(e.length, Math.floor(FPS * 180)), out = [];
  for (let bpm = 50; bpm <= 200; bpm += 0.5) {
    const lag = (60 / bpm) * FPS;
    let s = 0;
    for (let i = 0; i + lag * 4 < n; i++) if (e[i]) s += e[i] * (at(e, i + lag) + 0.6 * at(e, i + lag * 2) + 0.4 * at(e, i + lag * 4));
    // People mostly tap between 70 and 140. A tempo already written on the song wins over that.
    out.push({ bpm, s: s * Math.exp(-0.5 * (hint ? (Math.log2(bpm / hint) / 0.25) ** 2 : (Math.log2(bpm / 98) / 0.6) ** 2)) });
  }
  return out.reduce((a, b) => (b.s > a.s ? b : a)).bpm;
}
// Best path of evenly spaced hits through the song (Ellis, 2007). Follows a drummer who speeds up a little.
function track(e, bpm) {
  const n = e.length, period = (60 / bpm) * FPS, score = new Float32Array(n), from = new Int32Array(n).fill(-1);
  let sd = 0; for (const v of e) sd += v * v; sd = Math.sqrt(sd / n) || 1;
  const lo = Math.round(period * 0.6), hi = Math.round(period * 1.6), cost = new Float32Array(hi + 1);
  for (let d = lo; d <= hi; d++) cost[d] = -100 * Math.log(d / period) ** 2;
  for (let i = 0; i < n; i++) {
    let best = 0, b = -1;
    for (let d = lo; d <= hi && i - d >= 0; d++) { const s = score[i - d] + cost[d]; if (s > best) { best = s; b = i - d; } }
    score[i] = e[i] / sd + best; from[i] = b;
  }
  let end = n - 1; for (let i = Math.max(0, n - Math.round(period * 1.5)); i < n; i++) if (score[i] > score[end]) end = i;
  const beats = []; for (let i = end; i >= 0; i = from[i]) beats.push(i);
  return beats.reverse();
}
/** drums: the part with the clearest beat. full: something with the harmony. Both mono at 11025 Hz. */
export function detectBeats(drums, full, { hint, beatsPerBar = 4 } = {}) {
  const d = onsets(drums), f = drums === full ? d : onsets(full), n = Math.min(d.all.length, f.all.length);
  if (n < FPS * 6) return null;
  const e = new Float32Array(n); for (let i = 0; i < n; i++) e[i] = d.all[i] + 0.35 * f.all[i];
  const bpm0 = tempo(e, hint), frames = track(e, bpm0);
  if (frames.length < 8) return null;
  // Snap each beat to the nearest sharp hit, then smooth over a few beats so the click never wobbles.
  const raw = frames.map(i => { let b = i; for (let j = i - 2; j <= i + 2; j++) if ((e[j] || 0) > (e[b] || 0)) b = j; const a = e[b - 1] || 0, c = e[b + 1] || 0, p = e[b] || 0, k = a - 2 * p + c; return (b + (k < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / k)) : 0)) / FPS + (N / 2) / RATE; });
  const line = (from, to) => { const m = to - from; let sx = 0, sy = 0, xx = 0, xy = 0; for (let i = from; i < to; i++) { sx += i; sy += raw[i]; xx += i * i; xy += i * raw[i]; } const b = (m * xy - sx * sy) / (m * xx - sx * sx); return [(sy - b * sx) / m, b]; };
  const smooth = raw.map((_, i) => { const a = Math.max(0, i - 6), b = Math.min(raw.length, i + 7), [c, s] = line(a, b); return c + s * i; });
  const [c, s] = line(0, raw.length), off = smooth.map((t, i) => Math.abs(t - (c + s * i))).sort((a, b) => a - b), steady = off[Math.floor(off.length * 0.95)] < 0.03;
  const round = Math.round(60 / s), near = Math.abs(60 / s - round) < 0.08, bpm = near ? round : +(60 / s).toFixed(2);
  const times = steady ? raw.map((_, i) => c + s * i) : smooth;
  // Which beat is "one"? Kicks and chord changes land there, snares usually don't.
  const chroma = beatChroma(full, times), score = new Array(beatsPerBar).fill(0), z = a => { const m = a.reduce((x, y) => x + y, 0) / a.length, v = Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length) || 1; return a.map(x => (x - m) / v); };
  const peak = (env, t) => { const i = Math.round((t * RATE - N / 2) / HOP); let m = 0; for (let j = i - 3; j <= i + 3; j++) m = Math.max(m, env[j] || 0); return m; };
  const kick = z(times.map(t => peak(d.low, t))), snare = z(times.map(t => peak(d.high, t))), change = z(times.map((_, i) => (i ? 1 - cosine(chroma[i], chroma[i - 1]) : 0)));
  times.forEach((_, i) => { score[i % beatsPerBar] += kick[i] + 1.6 * change[i] - 0.5 * snare[i]; });
  const one = score.indexOf(Math.max(...score)), bar = beatsPerBar * (60 / bpm);
  return { bpm, steady, offset: +(((times[one] % bar) + bar) % bar).toFixed(3), beats: steady ? null : times.map(t => +t.toFixed(3)), one, chroma, times };
}
export const cosine = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < 12; i++) { d += a[i] * b[i]; x += a[i] ** 2; y += b[i] ** 2; } return x && y ? d / Math.sqrt(x * y) : 0; };
// Which notes sound during each beat.
const CN = 2048, cfft = makeFFT(CN), cwin = hann(CN), pc = Int8Array.from({ length: CN / 2 }, (_, k) => { const f = (k * RATE) / CN; return f < 70 || f > 1600 ? -1 : ((Math.round(12 * Math.log2(f / 440)) + 9) % 12 + 12) % 12; });
export function beatChroma(x, times) {
  return times.map((t, i) => {
    const out = new Float32Array(12), a = Math.max(0, Math.floor(t * RATE)), b = Math.min(x.length, Math.floor((times[i + 1] ?? t + 0.5) * RATE));
    for (let s = a; s < b; s += CN / 2) {
      const re = new Float32Array(CN), im = new Float32Array(CN);
      for (let j = 0; j < CN; j++) re[j] = (x[s + j] || 0) * cwin[j];
      cfft(re, im);
      for (let k = 1; k < CN / 2; k++) if (pc[k] >= 0) out[pc[k]] += Math.sqrt(Math.hypot(re[k], im[k]));
    }
    const m = Math.min(...out); for (let j = 0; j < 12; j++) out[j] -= m; // sharpen
    return out;
  });
}
