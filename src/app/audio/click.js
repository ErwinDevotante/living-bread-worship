// Metronome, click track and count-in. Beats are placed on the audio clock ahead of time so they stay tight.
import { audio, engine } from './engine.js';

class Click {
  on = false; bpm = 120; beats = 4; offset = 0; volume = 0.6; pan = 0; follow = false;
  #next = 0; #n = 0; #timer; #last = -1; listeners = new Set();

  set(p) { Object.assign(this, p); if (this.gain) { this.gain.gain.value = this.volume; this.panner.pan.value = this.pan; } }
  #out() {
    const c = audio();
    if (!this.gain) { this.gain = c.createGain(); this.panner = c.createStereoPanner(); this.gain.connect(this.panner).connect(c.destination); this.set({}); }
    return c;
  }
  #tick(t, accent) {
    const c = this.#out(), o = c.createOscillator(), g = c.createGain();
    o.frequency.value = accent ? 1760 : 1175;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(accent ? 1 : 0.6, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g).connect(this.gain);
    o.start(t); o.stop(t + 0.06);
  }
  // follow = lock to the loaded track's own beat instead of running free.
  start({ follow = false, at } = {}) {
    const c = this.#out();
    this.stop();
    Object.assign(this, { on: true, follow });
    this.#n = 0; this.#next = at ?? c.currentTime + 0.06; this.#last = -1;
    this.#timer = setInterval(() => this.#schedule(), 25);
    this.#schedule();
    this.#tell();
  }
  stop() { clearInterval(this.#timer); this.on = false; this.#tell(); }
  #tell() { this.listeners.forEach(f => f()); }
  #schedule() {
    const c = audio(), ahead = 0.12;
    if (!this.follow) {
      while (this.#next < c.currentTime + ahead) { this.#tick(this.#next, this.#n % this.beats === 0); this.#next += 60 / this.bpm; this.#n++; }
      return;
    }
    if (!engine.playing) { this.#last = -1; return; }
    const len = 60 / this.bpm;
    // Before t0 the track hasn't started sounding, so count forward from where it will start.
    const wait = Math.max(0, engine.anchor.t0 - c.currentTime);
    const now = engine.position;
    if (now < this.#last - 0.2) this.#last = -1;
    const end = now + Math.max(0, ahead - wait) * engine.rate;
    for (let k = Math.ceil((now - this.offset) / len - 1e-6); this.offset + k * len < end; k++) {
      const t = this.offset + k * len;
      if (t <= this.#last + 1e-4 || t < -1e-6 || (engine.loop && t >= engine.loop.end)) continue;
      this.#tick(c.currentTime + wait + (t - now) / engine.rate, ((k % this.beats) + this.beats) % this.beats === 0);
      this.#last = t;
    }
  }
  // Plays the count-in and returns the moment the music should start.
  countIn(bars, bpm = this.bpm) {
    const c = this.#out(), t = c.currentTime + 0.15, len = 60 / bpm;
    for (let i = 0; i < bars * this.beats; i++) this.#tick(t + i * len, i % this.beats === 0);
    return t + bars * this.beats * len;
  }
}
export const click = new Click();
