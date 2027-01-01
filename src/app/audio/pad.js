// A lush, worship-ready drone pad synthesized in the song's key.
// Zero downloads, smooth crossfades, deep sub-weight, and warm cathedral ambience.
import { audio } from './engine.js';

export const PAD_PRESETS = {
  warm: {
    label: 'Warm',
    desc: 'Classic analog foundation',
    warmth: 0.42, weight: 0.68, shimmer: 0.25, ambience: 0.62, motion: 0.35, mode: 'open', fade: 3,
  },
  cathedral: {
    label: 'Cathedral',
    desc: 'Wide space & airy shimmer',
    warmth: 0.56, weight: 0.55, shimmer: 0.65, ambience: 0.90, motion: 0.55, mode: 'open', fade: 4,
  },
  deep: {
    label: 'Deep',
    desc: 'Heavy sub & prayer weight',
    warmth: 0.26, weight: 0.95, shimmer: 0.12, ambience: 0.72, motion: 0.25, mode: 'open', fade: 3.5,
  },
  bright: {
    label: 'Bright',
    desc: 'Lifted, open upper glow',
    warmth: 0.74, weight: 0.45, shimmer: 0.78, ambience: 0.68, motion: 0.48, mode: 'open', fade: 2.5,
  },
};

export const PAD_DEFAULTS = {
  preset: 'warm',
  warmth: 0.42,
  weight: 0.68,
  shimmer: 0.25,
  ambience: 0.62,
  motion: 0.35,
  mode: 'open',
  fade: 3,
  hpf: 75,
  air: 0,
};

function makeWarmCurve() {
  const n = 1024, c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    // Gentle analog soft-clipping for subtle even warmth
    c[i] = Math.tanh(x * 1.45) / Math.tanh(1.45);
  }
  return c;
}

function makeAirBuffer(sampleRate, seconds = 6) {
  const len = Math.floor(sampleRate * seconds);
  const out = [new Float32Array(len), new Float32Array(len)];
  for (let ch = 0; ch < 2; ch++) {
    const d = out[ch];
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.032;
      b6 = white * 0.115926;
    }
    // Gentle crossfade at loop edges so it loops seamlessly
    const edge = Math.min(2048, len >> 3);
    for (let i = 0; i < edge; i++) {
      const w = i / edge;
      d[len - edge + i] = d[len - edge + i] * (1 - w) + d[i] * w;
    }
  }
  return { len, out };
}

function makeCathedralIR(sampleRate, seconds = 6.5) {
  const len = Math.floor(sampleRate * seconds);
  const preDelay = Math.floor(sampleRate * 0.032);
  const ir = new Float32Array(len);
  const buf = [];
  for (let ch = 0; ch < 2; ch++) {
    const d = new Float32Array(len);
    let lp1 = 0, lp2 = 0;
    for (let i = preDelay; i < len; i++) {
      const t = (i - preDelay) / (len - preDelay);
      // Smooth early bloom + long exponential warm tail
      const bloom = Math.min(1, t * 18);
      const decay = Math.pow(1 - t, 2.15);
      // Darker damping as the tail decays, like a real stone/wood hall
      const coeff = 0.09 + (1 - t) * 0.14;
      const white = Math.random() * 2 - 1;
      lp1 += coeff * (white - lp1);
      lp2 += (coeff * 0.75) * (lp1 - lp2);
      d[i] = lp2 * bloom * decay;
    }
    // Normalize each channel gently
    let peak = 0;
    for (let i = 0; i < len; i++) if (Math.abs(d[i]) > peak) peak = Math.abs(d[i]);
    const scale = peak > 0 ? 0.85 / peak : 1;
    for (let i = 0; i < len; i++) d[i] *= scale;
    buf.push(d);
  }
  return { len, buf, ir };
}

class Pad {
  on = false;
  root = null;
  volume = 0.55;
  settings = { ...PAD_DEFAULTS };
  listeners = new Set();
  #voice = null;
  #timer = null;

  #tell() { this.listeners.forEach(f => f()); }

  get out() {
    if (!this.bus) {
      const c = audio();
      this.input = c.createGain();
      this.dry = c.createGain();
      this.wet = c.createGain();
      this.bus = c.createGain();

      // High-pass low-cut so the pad doesn't muddy bass guitar on PA subwoofers
      this.hpf = c.createBiquadFilter();
      this.hpf.type = 'highpass';
      this.hpf.frequency.value = this.settings.hpf || 75;
      this.hpf.Q.value = 0.65;

      // Subtle low-shelf warmth & chest weight
      this.lowShelf = c.createBiquadFilter();
      this.lowShelf.type = 'lowshelf';
      this.lowShelf.frequency.value = 105;
      this.lowShelf.gain.value = 4.5;

      // Subtle tape saturation before reverb
      this.sat = c.createWaveShaper();
      this.sat.curve = makeWarmCurve();
      this.sat.oversample = '2x';

      // Dark, long cathedral reverb
      const { len, buf } = makeCathedralIR(c.sampleRate, 6.5);
      const irBuf = c.createBuffer(2, len, c.sampleRate);
      irBuf.getChannelData(0).set(buf[0]);
      irBuf.getChannelData(1).set(buf[1]);
      this.reverb = c.createConvolver();
      this.reverb.buffer = irBuf;

      // Gentle master glue compressor so big weight/shimmer chords never clip
      this.comp = c.createDynamicsCompressor();
      this.comp.threshold.value = -16;
      this.comp.knee.value = 18;
      this.comp.ratio.value = 3;
      this.comp.attack.value = 0.04;
      this.comp.release.value = 0.35;

      // Reverb damping lowpass so shimmer never turns harsh
      this.revTone = c.createBiquadFilter();
      this.revTone.type = 'lowpass';
      this.revTone.frequency.value = 2600;
      this.revTone.Q.value = 0.5;

      // Routing
      this.input.connect(this.sat);
      this.sat.connect(this.hpf);
      this.hpf.connect(this.lowShelf);
      this.lowShelf.connect(this.dry).connect(this.comp);
      this.lowShelf.connect(this.reverb).connect(this.revTone).connect(this.wet).connect(this.comp);
      // Soft ambient room/rain air texture
      const airData = makeAirBuffer(c.sampleRate, 6);
      const airBuf = c.createBuffer(2, airData.len, c.sampleRate);
      airBuf.getChannelData(0).set(airData.out[0]);
      airBuf.getChannelData(1).set(airData.out[1]);
      this.airSrc = c.createBufferSource();
      this.airSrc.buffer = airBuf;
      this.airSrc.loop = true;
      this.airFilter = c.createBiquadFilter();
      this.airFilter.type = 'bandpass';
      this.airFilter.frequency.value = 680;
      this.airFilter.Q.value = 0.45;
      this.airGain = c.createGain();
      this.airGain.gain.value = 0;
      this.airSrc.connect(this.airFilter).connect(this.airGain).connect(this.comp);
      this.airSrc.start();

      this.comp.connect(this.bus).connect(c.destination);

      this.#applyBus();
    }
    return this.input;
  }

  #applyBus() {
    if (!this.bus) return;
    const t = audio().currentTime;
    const { ambience, weight, hpf = 75 } = this.settings;
    if (this.hpf) this.hpf.frequency.setTargetAtTime(Math.max(40, Math.min(220, Number(hpf) || 75)), t, 0.08);
    this.bus.gain.setTargetAtTime((this.volume ** 1.85) * 1.15, t, 0.06);
    this.dry.gain.setTargetAtTime(0.85 - ambience * 0.35, t, 0.08);
    this.wet.gain.setTargetAtTime(0.25 + ambience * 0.95, t, 0.08);
    this.lowShelf.gain.setTargetAtTime(1.5 + weight * 6.5, t, 0.08);
    if (this.airGain) {
      const airAmt = this.on ? Math.max(0, Math.min(1, Number(this.settings.air) || 0)) * 0.42 : 0;
      this.airGain.gain.setTargetAtTime(airAmt, t, 0.35);
    }
  }

  #applyVoice() {
    const v = this.#voice;
    if (!v) return;
    const t = audio().currentTime;
    const { warmth, weight, shimmer, motion } = this.settings;
    const cutoff = 240 + (warmth ** 1.45) * 2100;
    v.lp.frequency.setTargetAtTime(cutoff, t, 0.14);
    v.subBus.gain.setTargetAtTime(0.25 + weight * 0.95, t, 0.14);
    v.shimBus.gain.setTargetAtTime(shimmer * 0.68, t, 0.16);
    v.sweep.gain.setTargetAtTime(30 + motion * 290, t, 0.14);
    v.lfo.frequency.setTargetAtTime(0.035 + motion * 0.095, t, 0.14);
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    this.#applyBus();
  }

  configure(patch = {}) {
    const modeChanged = patch.mode && patch.mode !== this.settings.mode;
    this.settings = { ...this.settings, ...patch };
    this.#applyBus();
    this.#applyVoice();
    if (this.on && modeChanged && this.root != null) {
      this.#stop();
      this.#voice = this.#start(this.root);
    }
    this.#tell();
  }

  #start(root) {
    const c = audio(), t = c.currentTime;
    const { warmth, weight, shimmer, motion, mode, fade } = this.settings;
    const fadeSec = Math.max(0.8, Math.min(6, Number(fade) || 3));

    const g = c.createGain();
    const lp = c.createBiquadFilter();
    const subBus = c.createGain();
    const coreBus = c.createGain();
    const shimBus = c.createGain();
    const shimHp = c.createBiquadFilter();

    // LFO gently breathes the filter cutoff
    const lfo = c.createOscillator();
    const sweep = c.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.035 + motion * 0.095;
    sweep.gain.value = 30 + motion * 290;
    lfo.connect(sweep).connect(lp.frequency);
    lfo.start();

    lp.type = 'lowpass';
    lp.frequency.value = 240 + (warmth ** 1.45) * 2100;
    lp.Q.value = 0.65;

    shimHp.type = 'highpass';
    shimHp.frequency.value = 520;
    shimHp.Q.value = 0.5;

    subBus.gain.value = 0.25 + weight * 0.95;
    coreBus.gain.value = 0.85;
    shimBus.gain.value = shimmer * 0.68;

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.15, t + fadeSec);

    const all = [lfo];
    const freqOf = semi => 440 * 2 ** ((48 + root + semi - 69) / 12);

    const addVoice = (semi, level, type, cents, pan, target) => {
      const o = c.createOscillator();
      const v = c.createGain();
      const p = c.createStereoPanner();
      o.type = type;
      o.frequency.value = freqOf(semi);
      o.detune.value = cents;
      v.gain.value = level;
      p.pan.value = Math.max(-1, Math.min(1, pan));
      o.connect(v).connect(p).connect(target);
      o.start();
      all.push(o);
    };

    // 1. Deep Sub & Weight Foundation (-24 sub, -12 octave, -5 warm low fifth)
    addVoice(-24, 0.34, 'sine', 0, 0, subBus);
    addVoice(-12, 0.42, 'sine', -2, -0.18, subBus);
    addVoice(-12, 0.42, 'sine', 2, 0.18, subBus);
    addVoice(-12, 0.16, 'triangle', 0, 0, subBus);
    addVoice(-5, 0.18, 'triangle', -3, -0.35, subBus);

    // 2. Warm Stereo Core Body (root + fifth + gentle optional major/minor third)
    const coreNotes = [
      [0, 0.34, 'sawtooth', -8, -0.7],
      [0, 0.34, 'sawtooth', 8, 0.7],
      [0, 0.28, 'triangle', -2, -0.25],
      [0, 0.28, 'triangle', 2, 0.25],
      [7, 0.24, 'sawtooth', -6, -0.55],
      [7, 0.24, 'sawtooth', 6, 0.55],
    ];
    if (mode === 'major') {
      coreNotes.push([4, 0.11, 'triangle', -4, -0.4], [4, 0.11, 'triangle', 4, 0.4]);
    } else if (mode === 'minor') {
      coreNotes.push([3, 0.11, 'triangle', -4, -0.4], [3, 0.11, 'triangle', 4, 0.4]);
    }
    for (const [semi, lvl, type, cents, pan] of coreNotes) {
      addVoice(semi, lvl, type, cents, pan, coreBus);
    }

    // 3. Ethereal Shimmer / Air Layer (+12, +19, +24, +31)
    const shimNotes = [
      [12, 0.24, 'triangle', -7, -0.65],
      [12, 0.24, 'triangle', 7, 0.65],
      [19, 0.15, 'sine', -5, -0.8],
      [19, 0.15, 'sine', 5, 0.8],
      [24, 0.12, 'sine', -4, -0.45],
      [24, 0.12, 'sine', 4, 0.45],
      [31, 0.06, 'sine', 0, 0],
    ];
    for (const [semi, lvl, type, cents, pan] of shimNotes) {
      addVoice(semi, lvl, type, cents, pan, shimHp);
    }

    subBus.connect(g);
    coreBus.connect(lp).connect(g);
    shimHp.connect(shimBus).connect(g);
    g.connect(this.out);

    return { g, lp, subBus, coreBus, shimBus, lfo, sweep, all };
  }

  #stop() {
    const v = this.#voice;
    this.#voice = null;
    if (!v) return;
    const t = audio().currentTime;
    const fadeSec = Math.max(0.8, Math.min(6, Number(this.settings.fade) || 3));
    v.g.gain.cancelScheduledValues(t);
    v.g.gain.setTargetAtTime(0, t, fadeSec / 3.2);
    setTimeout(() => {
      v.all.forEach(o => { try { o.stop(); } catch { /* already stopped */ } });
      try { v.g.disconnect(); } catch { /* ignored */ }
    }, fadeSec * 2200);
  }

  play(root) {
    clearTimeout(this.#timer);
    if (this.on && this.root === root) return;
    this.#stop();
    this.root = root;
    this.on = true;
    if (typeof document !== "undefined") document.documentElement.dataset.pad = "on";
    this.#voice = this.#start(root);
    this.#applyBus();
    this.#tell();
  }


  // Smooth crossfade / hold transition into a new key without cutting out.
  glideTo(root, sec = 2.4) {
    clearTimeout(this.#timer);
    if (this.on && this.root === root) return;
    const prevFade = this.settings.fade;
    this.settings.fade = Math.max(0.8, Math.min(6, Number(sec) || 2.4));
    this.#stop();
    this.root = root;
    this.on = true;
    if (typeof document !== "undefined") document.documentElement.dataset.pad = "on";
    this.#voice = this.#start(root);
    this.#applyBus();
    this.settings.fade = prevFade;
    this.#tell();
  }

  stop() {
    clearTimeout(this.#timer);
    if (!this.on) return;
    this.#stop();
    this.on = false;
    if (typeof document !== "undefined") document.documentElement.dataset.pad = "off";
    this.#applyBus();
    this.#tell();
  }

  // Soft ambient chord swell (e.g. I, IV, V, vi) layered smoothly into the cathedral reverb bus.
  swellChord(intervals = [0, 7, 12], root = this.root ?? 0, duration = 4.2) {
    const c = audio(), t = c.currentTime;
    const g = c.createGain(), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1150; lp.Q.value = 0.5;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11, t + 1.1);
    g.gain.setTargetAtTime(0.0001, t + 1.6, duration * 0.42);
    const oscs = [];
    for (const semi of intervals) {
      for (const cents of [-4, 4]) {
        const o = c.createOscillator(), pan = c.createStereoPanner();
        o.type = semi <= 0 ? 'sine' : 'triangle';
        o.frequency.value = 440 * 2 ** ((48 + root + semi - 69) / 12);
        o.detune.value = cents;
        pan.pan.value = cents / 8;
        o.connect(pan).connect(lp);
        o.start(t);
        oscs.push(o);
      }
    }
    lp.connect(g).connect(this.out);
    setTimeout(() => { oscs.forEach(o => { try { o.stop(); } catch {} }); try { g.disconnect(); } catch {} }, (duration + 2.5) * 1000);
  }

  // Moving to the next song keeps it going. Leaving the songs lets it fade smoothly.
  leave() {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.stop(), 1800);
  }

  stay() {
    clearTimeout(this.#timer);
  }
}

export const pad = new Pad();
