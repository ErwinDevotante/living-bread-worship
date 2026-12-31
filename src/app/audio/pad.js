// A soft drone in the song's key, to play under prayer and between songs. Made from scratch, so there's nothing to download.
import { audio } from './engine.js';
const FADE = 2.5;
class Pad {
  on = false; root = null; volume = 0.5; listeners = new Set(); #voice; #timer;
  #tell() { this.listeners.forEach(f => f()); }
  get out() {
    if (!this.bus) {
      const c = audio(); this.bus = c.createGain(); this.bus.gain.value = this.volume ** 2;
      // A long, dark echo of noise, shaped like a big room.
      const n = Math.floor(c.sampleRate * 4), ir = c.createBuffer(2, n, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let low = 0; for (let i = 0; i < n; i++) { low += 0.18 * ((Math.random() * 2 - 1) - low); d[i] = low * (1 - i / n) ** 2.4; } }
      const room = c.createConvolver(), wet = c.createGain(); room.buffer = ir; wet.gain.value = 0.7;
      this.input = c.createGain(); this.input.connect(this.bus); this.input.connect(room).connect(wet).connect(this.bus); this.bus.connect(c.destination);
    }
    return this.input;
  }
  setVolume(v) { this.volume = v; if (this.bus) this.bus.gain.setTargetAtTime(v ** 2, audio().currentTime, 0.05); }
  #start(root) {
    const c = audio(), t = c.currentTime, g = c.createGain(), lp = c.createBiquadFilter(), lfo = c.createOscillator(), sweep = c.createGain(), all = [lfo];
    lp.type = 'lowpass'; lp.frequency.value = 750; lp.Q.value = 0.4; lfo.frequency.value = 0.07; sweep.gain.value = 280; lfo.connect(sweep).connect(lp.frequency); lfo.start();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.16, t + FADE);
    // Only the first and fifth notes, so it fits major and minor songs and every chord in the key.
    for (const [semi, level] of [[-12, 0.5], [0, 0.8], [7, 0.5], [12, 0.45], [19, 0.22], [24, 0.14]]) for (const cents of [-6, 5]) {
      const o = c.createOscillator(), v = c.createGain(), side = c.createStereoPanner(); o.type = semi < 0 ? 'sine' : 'sawtooth'; o.detune.value = cents; o.frequency.value = 440 * 2 ** ((48 + root + semi - 69) / 12); v.gain.value = level * 0.5; side.pan.value = cents / 12; o.connect(v).connect(side).connect(lp); o.start(); all.push(o);
    }
    lp.connect(g).connect(this.out); return { g, all };
  }
  #stop() { const v = this.#voice; this.#voice = null; if (!v) return; const t = audio().currentTime; v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, FADE / 3); setTimeout(() => { v.all.forEach(o => o.stop()); v.g.disconnect(); }, FADE * 2000); }
  play(root) { clearTimeout(this.#timer); if (this.on && this.root === root) return; this.#stop(); this.root = root; this.on = true; this.#voice = this.#start(root); this.#tell(); }
  stop() { clearTimeout(this.#timer); if (!this.on) return; this.#stop(); this.on = false; this.#tell(); }
  // Moving to the next song keeps it going. Leaving the songs lets it fade.
  leave() { clearTimeout(this.#timer); this.#timer = setTimeout(() => this.stop(), 1500); }
  stay() { clearTimeout(this.#timer); }
}
export const pad = new Pad();
