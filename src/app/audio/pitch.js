// Finds the note being played, for the tuner. Uses the YIN method: the best repeat length of the wave gives the pitch.
export function pitchOf(x, rate, min = 28, max = 1000) {
  let e = 0; for (const v of x) e += v * v; if (Math.sqrt(e / x.length) < 0.006) return null;
  const hi = Math.min(Math.floor(rate / min), x.length >> 1), lo = Math.floor(rate / max), n = x.length - hi, d = new Float32Array(hi + 1);
  let sum = 0, at = -1; d[0] = 1;
  for (let t = 1; t <= hi; t++) { let s = 0; for (let i = 0; i < n; i++) { const q = x[i] - x[i + t]; s += q * q; } sum += s; d[t] = sum ? (s * t) / sum : 1; }
  for (let t = lo; t < hi; t++) if (d[t] < 0.15) { while (t + 1 < hi && d[t + 1] < d[t]) t++; at = t; break; }
  if (at < 1) return null;
  const a = d[at - 1], b = d[at], c = d[at + 1] ?? b, k = a + c - 2 * b;
  return rate / (at + (k ? (a - c) / (2 * k) : 0));
}
export async function hearNote(onNote, signal) {
  const { micOpen } = await import('./engine.js');
  micOpen(true);
  const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).catch(e => { micOpen(false); throw e; }), c = new AudioContext(), an = c.createAnalyser(), step = Math.max(1, Math.round(c.sampleRate / 12000));
  try {
    // Thinned out to about 12 kHz, which is plenty for tuning and light enough for phones.
    const lp = c.createBiquadFilter(); lp.frequency.value = 1500; an.fftSize = 16384; c.createMediaStreamSource(s).connect(lp).connect(an);
    const buf = new Float32Array(an.fftSize), last = []; let quiet = 0;
    while (!signal.aborted) {
      await new Promise(r => setTimeout(r, 90)); if (signal.aborted) break;
      an.getFloatTimeDomainData(buf); const x = new Float32Array(1800); for (let i = 0, o = buf.length - 1800 * step; i < 1800; i++) x[i] = buf[o + i * step];
      const f = pitchOf(x, c.sampleRate / step);
      if (f) { quiet = 0; last.push(f); if (last.length > 5) last.shift(); onNote([...last].sort((a, b) => a - b)[last.length >> 1]); } else if (++quiet > 8) { last.length = 0; onNote(null); }
    }
  } finally { s.getTracks().forEach(t => t.stop()); c.close(); micOpen(false); }
}
