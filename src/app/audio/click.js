// Metronome, click track and count-in. Beats are placed on the audio clock ahead of time so they stay tight.
import { audio, engine } from './engine.js';

class Click {
  on = false; bpm = 120; beats = 4; offset = 0; grid = null; one = 0; volume = 0.6; pan = 0; follow = false; style = 'sine'; nudgeMs = 0;
  #next = 0; #n = 0; #timer; #last = -1; #t0 = 0; listeners = new Set();

  set(p) { Object.assign(this, p); if (this.gain) { this.gain.gain.value = this.volume ** 2 * 1.4; this.panner.pan.value = this.pan; } }
  #out() {
    const c = audio();
    if (!this.gain) { this.gain = c.createGain(); this.panner = c.createStereoPanner(); this.gain.connect(this.panner).connect(c.destination); this.set({}); }
    return c;
  }
  #tick(t, accent) {
    const c = this.#out();
    const shift = Math.max(-0.1, Math.min(0.1, (Number(this.nudgeMs) || 0) / 1000));
    t = Math.max(t + shift, c.currentTime);
    const st = this.style || 'sine';
    if (st === 'shaker') {
      const len = Math.floor(c.sampleRate * 0.045);
      const b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 1.8;
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = b; f.type = 'highpass'; f.frequency.value = accent ? 5200 : 3800;
      g.gain.setValueAtTime(accent ? 0.95 : 0.48, t);
      s.connect(f).connect(g).connect(this.gain); s.start(t); s.stop(t + 0.05);
      return;
    }
    const o = c.createOscillator(), g = c.createGain();
    if (st === 'woodblock') {
      o.type = 'triangle';
      o.frequency.setValueAtTime(accent ? 1280 : 880, t);
      o.frequency.exponentialRampToValueAtTime(accent ? 980 : 690, t + 0.032);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(accent ? 1.15 : 0.72, t + 0.0015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);
      o.connect(g).connect(this.gain); o.start(t); o.stop(t + 0.05);
      return;
    }
    if (st === 'rimshot') {
      o.type = 'square';
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = accent ? 1900 : 1400; f.Q.value = 3;
      o.frequency.setValueAtTime(accent ? 640 : 480, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(accent ? 1.1 : 0.7, t + 0.001);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
      o.connect(f).connect(g).connect(this.gain); o.start(t); o.stop(t + 0.04);
      return;
    }
    o.frequency.value = accent ? 1760 : 1175;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(accent ? 1 : 0.6, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g).connect(this.gain);
    o.start(t); o.stop(t + 0.06);
  }
  // The track's own beats. grid is a list of times when the band speeds up and slows down, otherwise beats are even.
  timeOf(k) {
    const g = this.grid, len = 60 / this.bpm;
    if (!g) return this.offset + k * len;
    if (k < 0) return g[0] + k * (g[1] - g[0]);
    if (k >= g.length) return g.at(-1) + (k - g.length + 1) * (g.at(-1) - g.at(-2));
    return g[k];
  }
  after(t) {
    const g = this.grid, len = 60 / this.bpm;
    if (!g) return Math.ceil((t - this.offset) / len - 1e-6);
    if (t <= g[0]) return Math.ceil((t - g[0]) / (g[1] - g[0]) - 1e-6);
    if (t > g.at(-1)) return g.length - 1 + Math.ceil((t - g.at(-1)) / (g.at(-1) - g.at(-2)) - 1e-6);
    let a = 0, b = g.length - 1; while (a < b) { const m = (a + b) >> 1; if (g[m] >= t) b = m; else a = m + 1; }
    return a;
  }
  place(k) { return (((k - (this.grid ? this.one : 0)) % this.beats) + this.beats) % this.beats; }
  // Which beat of the bar is sounding now, for the lights. -1 when nothing is running.
  get now() {
    if (engine.playing && engine.stems.length) return engine.anchor.t0 > audio().currentTime ? -1 : this.place(this.after(engine.position + 0.02) - 1);
    if (this.on && !this.follow) { const n = Math.floor((audio().currentTime - this.#t0) / (60 / this.bpm)); return n < 0 ? -1 : n % this.beats; }
    return -1;
  }
  // follow = lock to the loaded track's own beat instead of running free.
  start({ follow = false, at } = {}) {
    const c = this.#out();
    this.stop(true);
    Object.assign(this, { on: true, follow });
    this.#n = 0; this.#next = this.#t0 = at ?? c.currentTime + 0.06; this.#last = -1;
    this.#timer = setInterval(() => this.#schedule(), 25);
    this.#schedule();
    this.#tell();
  }
  stop(quiet) { clearInterval(this.#timer); this.on = false; if (!quiet) this.#tell(); }
  #tell() { this.listeners.forEach(f => f()); }
  #schedule() {
    const c = audio(), ahead = 0.15;
    if (!this.follow) {
      if (this.#next < c.currentTime - 1) { const len = 60 / this.bpm, skip = Math.ceil((c.currentTime - this.#next) / len); this.#next += skip * len; this.#n += skip; } // the tab was asleep
      while (this.#next < c.currentTime + ahead) { this.#tick(this.#next, this.#n % this.beats === 0); this.#next += 60 / this.bpm; this.#n++; }
      return;
    }
    if (!engine.playing) { this.#last = -1; return; }
    // Before t0 the track hasn't started sounding, so count forward from where it will start.
    const wait = Math.max(0, engine.anchor.t0 - c.currentTime), now = engine.position;
    if (now < this.#last - 0.2) this.#last = -1;
    const end = now + Math.max(0, ahead - wait) * engine.rate;
    for (let k = this.after(now), i = 0; i < 40; k++, i++) {
      const t = this.timeOf(k);
      if (t >= end) break;
      if (t <= this.#last + 1e-3 || t < -1e-6 || (engine.loop && t >= engine.loop.end)) continue;
      this.#tick(c.currentTime + wait + (t - now) / engine.rate, this.place(k) === 0);
      this.#last = t;
    }
  }
  // Plays the count-in and returns the moment the music should start. For a track, the count lands on the track's own beats.
  countIn(bars, rate = 1, from = null) {
    const c = this.#out(), n = bars * this.beats, t = c.currentTime + 0.15;
    if (from == null) { const len = 60 / (this.bpm * rate); for (let i = 0; i < n; i++) this.#tick(t + i * len, i % this.beats === 0); return t + n * len; }
    const k = this.after(from), gap = (this.timeOf(k) - from) / rate, len = (this.timeOf(k + 1) - this.timeOf(k)) / rate;
    for (let i = 0; i < n; i++) this.#tick(t + i * len, this.place(k - n + i) === 0);
    return Math.max(c.currentTime + 0.1, t + n * len - gap);
  }
}
export const click = new Click();
