// A lush, organic sanctuary drone pad synthesized in the song's key.
// Uses multi-LFO analog pitch drift, stereo ensemble chorus, warm cascaded filtering,
// cathedral diffusion reverb, and smooth S-curve swells with zero robotic harshness.
import { audio } from './engine.js';

export const PAD_PRESETS = {
  warm: {
    label: 'Warm',
    desc: 'Lush analog ensemble foundation',
    warmth: 0.44, weight: 0.68, shimmer: 0.28, ambience: 0.66, motion: 0.38, mode: 'open', fade: 3,
  },
  cathedral: {
    label: 'Cathedral',
    desc: 'Expansive sanctuary bloom & airy shimmer',
    warmth: 0.58, weight: 0.56, shimmer: 0.64, ambience: 0.90, motion: 0.56, mode: 'open', fade: 4,
  },
  deep: {
    label: 'Deep',
    desc: 'Heavy warm sub & intimate prayer floor',
    warmth: 0.28, weight: 0.94, shimmer: 0.14, ambience: 0.74, motion: 0.26, mode: 'open', fade: 3.5,
  },
  bright: {
    label: 'Bright',
    desc: 'Open, lifted upper glow for anthems',
    warmth: 0.72, weight: 0.46, shimmer: 0.76, ambience: 0.70, motion: 0.48, mode: 'open', fade: 2.5,
  },
};

export const PAD_DEFAULTS = {
  preset: 'warm',
  warmth: 0.44,
  weight: 0.68,
  shimmer: 0.28,
  ambience: 0.66,
  motion: 0.38,
  mode: 'open',
  fade: 3,
  hpf: 75,
  air: 0,
};

function makeWarmCurve() {
  const n = 1024, c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    // Gentle even + odd analog tape softness
    c[i] = Math.tanh(x * 1.25 + 0.06 * x * x) / Math.tanh(1.25);
  }
  return c;
}

function makeSCurve(from, to, steps = 64) {
  const curve = new Float32Array(steps);
  for (let i = 0; i < steps; i++) {
    const x = i / (steps - 1);
    const s = 0.5 * (1 - Math.cos(Math.PI * x));
    curve[i] = from + (to - from) * s;
  }
  return curve;
}

function makeAirBuffer(sampleRate, seconds = 7) {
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
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.028;
      b6 = white * 0.115926;
    }
    const edge = Math.min(4096, len >> 3);
    for (let i = 0; i < edge; i++) {
      const w = 0.5 * (1 - Math.cos(Math.PI * (i / edge)));
      d[len - edge + i] = d[len - edge + i] * (1 - w) + d[i] * w;
    }
  }
  return { len, out };
}

function makeCathedralIR(sampleRate, seconds = 7.2) {
  const len = Math.floor(sampleRate * seconds);
  const preDelay = Math.floor(sampleRate * 0.038);
  const buf = [];
  for (let ch = 0; ch < 2; ch++) {
    const d = new Float32Array(len);
    let lp1 = 0, lp2 = 0;
    for (let i = preDelay; i < len; i++) {
      const t = (i - preDelay) / (len - preDelay);
      // Soft S-curve early reflection bloom + warm wooden hall decay
      const bloom = Math.min(1, Math.pow(t * 14, 1.35));
      const decay = Math.pow(1 - t, 2.35);
      const coeff = 0.07 + (1 - t) * 0.12;
      const white = Math.random() * 2 - 1;
      lp1 += coeff * (white - lp1);
      lp2 += (coeff * 0.72) * (lp1 - lp2);
      d[i] = lp2 * bloom * decay;
    }
    let peak = 0;
    for (let i = 0; i < len; i++) if (Math.abs(d[i]) > peak) peak = Math.abs(d[i]);
    const scale = peak > 0 ? 0.85 / peak : 1;
    for (let i = 0; i < len; i++) d[i] *= scale;
    buf.push(d);
  }
  return { len, buf };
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
      this.bedGain = c.createGain();
      this.dry = c.createGain();
      this.wet = c.createGain();
      this.chorusMix = c.createGain();
      this.bus = c.createGain();

      // Gentle PA-friendly low-cut
      this.hpf = c.createBiquadFilter();
      this.hpf.type = 'highpass';
      this.hpf.frequency.value = this.settings.hpf || 75;
      this.hpf.Q.value = 0.6;

      this.lowShelf = c.createBiquadFilter();
      this.lowShelf.type = 'lowshelf';
      this.lowShelf.frequency.value = 115;
      this.lowShelf.gain.value = 3.5;

      // Subtle tape rounding before stereo diffusion
      this.sat = c.createWaveShaper();
      this.sat.curve = makeWarmCurve();
      this.sat.oversample = '2x';

      // Organic stereo ensemble chorus (two modulated delay lines)
      this.delayL = c.createDelay(0.1);
      this.delayR = c.createDelay(0.1);
      this.delayL.delayTime.value = 0.017;
      this.delayR.delayTime.value = 0.023;
      this.panL = c.createStereoPanner();
      this.panR = c.createStereoPanner();
      this.panL.pan.value = -0.78;
      this.panR.pan.value = 0.78;

      const chLfoL = c.createOscillator(), chLfoR = c.createOscillator();
      const chDepL = c.createGain(), chDepR = c.createGain();
      chLfoL.type = 'sine'; chLfoR.type = 'sine';
      chLfoL.frequency.value = 0.19; chLfoR.frequency.value = 0.26;
      chDepL.gain.value = 0.0028; chDepR.gain.value = 0.0031;
      chLfoL.connect(chDepL).connect(this.delayL.delayTime);
      chLfoR.connect(chDepR).connect(this.delayR.delayTime);
      chLfoL.start(); chLfoR.start();

      // Long damped cathedral reverb
      const { len, buf } = makeCathedralIR(c.sampleRate, 7.2);
      const irBuf = c.createBuffer(2, len, c.sampleRate);
      irBuf.getChannelData(0).set(buf[0]);
      irBuf.getChannelData(1).set(buf[1]);
      this.reverb = c.createConvolver();
      this.reverb.buffer = irBuf;

      this.revTone = c.createBiquadFilter();
      this.revTone.type = 'lowpass';
      this.revTone.frequency.value = 2300;
      this.revTone.Q.value = 0.45;

      this.comp = c.createDynamicsCompressor();
      this.comp.threshold.value = -16;
      this.comp.knee.value = 18;
      this.comp.ratio.value = 3;
      this.comp.attack.value = 0.045;
      this.comp.release.value = 0.4;

      // Bus routing: input -> bedGain -> sat -> hpf -> lowShelf -> [dry + chorus] -> reverb -> revTone -> wet
      this.input.connect(this.bedGain).connect(this.sat).connect(this.hpf).connect(this.lowShelf);
      this.lowShelf.connect(this.dry).connect(this.comp);
      this.lowShelf.connect(this.delayL).connect(this.panL).connect(this.chorusMix);
      this.lowShelf.connect(this.delayR).connect(this.panR).connect(this.chorusMix);
      this.chorusMix.connect(this.comp);
      this.chorusMix.connect(this.reverb);
      this.lowShelf.connect(this.reverb).connect(this.revTone).connect(this.wet).connect(this.comp);

      // Ambient rain/room air layer
      const airData = makeAirBuffer(c.sampleRate, 7);
      const airBuf = c.createBuffer(2, airData.len, c.sampleRate);
      airBuf.getChannelData(0).set(airData.out[0]);
      airBuf.getChannelData(1).set(airData.out[1]);
      this.airSrc = c.createBufferSource();
      this.airSrc.buffer = airBuf;
      this.airSrc.loop = true;
      this.airFilter = c.createBiquadFilter();
      this.airFilter.type = 'bandpass';
      this.airFilter.frequency.value = 640;
      this.airFilter.Q.value = 0.42;
      this.airGain = c.createGain();
      this.airGain.gain.value = 0;
      this.airSrc.connect(this.airFilter).connect(this.airGain).connect(this.comp);
      this.airSrc.start();

      this.chorusMix.gain.value = 0.34;
      this.bedGain.gain.value = 1;
      this.comp.connect(this.bus).connect(c.destination);
      this.#applyBus();
    }
    return this.input;
  }

  #applyBus() {
    if (!this.bus) return;
    const t = audio().currentTime;
    const { ambience, weight, motion, hpf = 75 } = this.settings;
    if (this.hpf) this.hpf.frequency.setTargetAtTime(Math.max(40, Math.min(220, Number(hpf) || 75)), t, 0.1);
    this.bus.gain.setTargetAtTime((this.volume ** 1.8) * 1.15, t, 0.08);
    this.dry.gain.setTargetAtTime(0.76 - ambience * 0.34, t, 0.12);
    this.wet.gain.setTargetAtTime(0.32 + ambience * 0.96, t, 0.12);
    this.chorusMix.gain.setTargetAtTime(0.24 + motion * 0.24, t, 0.12);
    this.lowShelf.gain.setTargetAtTime(1.5 + weight * 6.0, t, 0.1);
    if (this.airGain) {
      const airAmt = this.on ? Math.max(0, Math.min(1, Number(this.settings.air) || 0)) * 0.38 : 0;
      this.airGain.gain.setTargetAtTime(airAmt, t, 0.4);
    }
  }

  #applyVoice() {
    const v = this.#voice;
    if (!v) return;
    const t = audio().currentTime;
    const { warmth, weight, shimmer, motion } = this.settings;
    const cutoff = 220 + (warmth ** 1.45) * 1750;
    v.lp1.frequency.setTargetAtTime(cutoff, t, 0.18);
    v.lp2.frequency.setTargetAtTime(cutoff * 1.18, t, 0.18);
    v.subBus.gain.setTargetAtTime(0.28 + weight * 0.92, t, 0.18);
    v.shimBus.gain.setTargetAtTime(shimmer * 0.62, t, 0.2);
    v.sweep.gain.setTargetAtTime(24 + motion * 260, t, 0.18);
    v.lfo.frequency.setTargetAtTime(0.025 + motion * 0.07, t, 0.18);
    v.driftGainA.gain.setTargetAtTime(2.5 + motion * 7.5, t, 0.18);
    v.driftGainB.gain.setTargetAtTime(-(2.2 + motion * 6.8), t, 0.18);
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
    const lp1 = c.createBiquadFilter();
    const lp2 = c.createBiquadFilter();
    const subBus = c.createGain();
    const coreBus = c.createGain();
    const shimBus = c.createGain();
    const shimHp = c.createBiquadFilter();

    // Organic filter breathing LFO
    const lfo = c.createOscillator(), sweep = c.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.025 + motion * 0.07;
    sweep.gain.value = 24 + motion * 260;
    lfo.connect(sweep).connect(lp1.frequency);
    lfo.start();

    // Asynchronous analog pitch-drift LFOs (prevents robotic static beating)
    const driftA = c.createOscillator(), driftB = c.createOscillator();
    const driftGainA = c.createGain(), driftGainB = c.createGain();
    driftA.type = 'sine'; driftB.type = 'sine';
    driftA.frequency.value = 0.11; driftB.frequency.value = 0.17;
    driftGainA.gain.value = 2.5 + motion * 7.5;
    driftGainB.gain.value = -(2.2 + motion * 6.8);
    driftA.connect(driftGainA);
    driftB.connect(driftGainB);
    driftA.start(); driftB.start();

    const cutoff = 220 + (warmth ** 1.45) * 1750;
    lp1.type = 'lowpass'; lp1.frequency.value = cutoff; lp1.Q.value = 0.52;
    lp2.type = 'lowpass'; lp2.frequency.value = cutoff * 1.18; lp2.Q.value = 0.48;

    shimHp.type = 'highpass'; shimHp.frequency.value = 500; shimHp.Q.value = 0.45;

    subBus.gain.value = 0.28 + weight * 0.92;
    coreBus.gain.value = 0.86;
    shimBus.gain.value = shimmer * 0.62;

    // Velvet S-curve fade-in instead of abrupt linear ramp
    g.gain.setValueAtTime(0.0001, t);
    try {
      g.gain.setValueCurveAtTime(makeSCurve(0.0001, 0.15, 64), t, fadeSec);
    } catch {
      g.gain.linearRampToValueAtTime(0.15, t + fadeSec);
    }

    const all = [lfo, driftA, driftB];
    const freqOf = semi => 440 * 2 ** ((48 + root + semi - 69) / 12);

    const addVoice = (semi, level, type, cents, pan, target, driftGain = null) => {
      const o = c.createOscillator(), v = c.createGain(), p = c.createStereoPanner();
      o.type = type;
      o.frequency.value = freqOf(semi);
      o.detune.value = cents;
      if (driftGain) driftGain.connect(o.detune);
      v.gain.value = level;
      p.pan.value = Math.max(-1, Math.min(1, pan));
      o.connect(v).connect(p).connect(target);
      o.start();
      all.push(o);
    };

    // 1. Warm Sub & Organ-Like Foundation (-24, -12, -5)
    addVoice(-24, 0.34, 'sine', 0, 0, subBus);
    addVoice(-12, 0.40, 'sine', -1.8, -0.18, subBus, driftGainA);
    addVoice(-12, 0.40, 'sine', 1.8, 0.18, subBus, driftGainB);
    addVoice(-12, 0.18, 'triangle', 0, 0, subBus);
    addVoice(-5, 0.18, 'triangle', -2.5, -0.35, subBus, driftGainA);

    // 2. Warm Blended Core Choir (triangle-heavy with quiet filtered sawtooth harmonic body)
    const coreNotes = [
      [0, 0.36, 'triangle', -4, -0.45, driftGainA],
      [0, 0.36, 'triangle', 4, 0.45, driftGainB],
      [0, 0.20, 'sawtooth', -9, -0.78, driftGainA],
      [0, 0.20, 'sawtooth', 9, 0.78, driftGainB],
      [7, 0.24, 'triangle', -5, -0.52, driftGainB],
      [7, 0.24, 'triangle', 5, 0.52, driftGainA],
      [7, 0.11, 'sawtooth', -7, -0.68, driftGainA],
      [7, 0.11, 'sawtooth', 7, 0.68, driftGainB],
    ];
    if (mode === 'major') {
      coreNotes.push([4, 0.10, 'sine', -4, -0.38, driftGainA], [4, 0.10, 'sine', 4, 0.38, driftGainB]);
    } else if (mode === 'minor') {
      coreNotes.push([3, 0.10, 'sine', -4, -0.38, driftGainA], [3, 0.10, 'sine', 4, 0.38, driftGainB]);
    }
    for (const [semi, lvl, type, cents, pan, dr] of coreNotes) addVoice(semi, lvl, type, cents, pan, coreBus, dr);

    // 3. Ethereal Shimmer / Strings Air Layer (+12, +19, +24, +31)
    const shimNotes = [
      [12, 0.24, 'triangle', -6, -0.62, driftGainA],
      [12, 0.24, 'triangle', 6, 0.62, driftGainB],
      [19, 0.14, 'sine', -5, -0.82, driftGainB],
      [19, 0.14, 'sine', 5, 0.82, driftGainA],
      [24, 0.11, 'sine', -4, -0.42, driftGainA],
      [24, 0.11, 'sine', 4, 0.42, driftGainB],
      [31, 0.05, 'sine', 0, 0, driftGainA],
    ];
    for (const [semi, lvl, type, cents, pan, dr] of shimNotes) addVoice(semi, lvl, type, cents, pan, shimHp, dr);

    subBus.connect(g);
    coreBus.connect(lp1).connect(lp2).connect(g);
    shimHp.connect(shimBus).connect(g);
    g.connect(this.out);

    return { g, lp1, lp2, subBus, coreBus, shimBus, lfo, sweep, driftGainA, driftGainB, all };
  }

  #stop() {
    const v = this.#voice;
    this.#voice = null;
    if (!v) return;
    const t = audio().currentTime;
    const fadeSec = Math.max(0.8, Math.min(6, Number(this.settings.fade) || 3));
    v.g.gain.cancelScheduledValues(t);
    const cur = Math.max(0.0001, v.g.gain.value || 0.15);
    v.g.gain.setValueAtTime(cur, t);
    try {
      v.g.gain.setValueCurveAtTime(makeSCurve(cur, 0.0001, 48), t, fadeSec);
    } catch {
      v.g.gain.setTargetAtTime(0, t, fadeSec / 3.2);
    }
    setTimeout(() => {
      v.all.forEach(o => { try { o.stop(); } catch {} });
      try { v.g.disconnect(); } catch {}
    }, fadeSec * 1200 + 250);
  }

  play(root) {
    clearTimeout(this.#timer);
    if (this.on && this.root === root) return;
    this.#stop();
    this.root = root;
    this.on = true;
    if (typeof document !== 'undefined') document.documentElement.dataset.pad = 'on';
    this.#voice = this.#start(root);
    this.#applyBus();
    this.#tell();
  }

  glideTo(root, sec = 2.6) {
    clearTimeout(this.#timer);
    if (this.on && this.root === root) return;
    const prevFade = this.settings.fade;
    this.settings.fade = Math.max(0.8, Math.min(6, Number(sec) || 2.6));
    this.#stop();
    this.root = root;
    this.on = true;
    if (typeof document !== 'undefined') document.documentElement.dataset.pad = 'on';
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
    if (typeof document !== 'undefined') document.documentElement.dataset.pad = 'off';
    this.#applyBus();
    this.#tell();
  }

  // Expressive atmospheric swell: S-curve amplitude + organic filter bloom + gentle pad bed ducking.
  swellChord(intervals = [0, 7, 12], root = this.root ?? 0, duration = 4.6) {
    const c = audio(), t = c.currentTime;
    const out = this.out;
    const g = c.createGain(), lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.48;
    lp.frequency.setValueAtTime(340, t);
    lp.frequency.exponentialRampToValueAtTime(1650, t + 1.45);
    lp.frequency.exponentialRampToValueAtTime(420, t + duration);

    g.gain.setValueAtTime(0.0001, t);
    try {
      g.gain.setValueCurveAtTime(makeSCurve(0.0001, 0.135, 48), t, 1.45);
      g.gain.setTargetAtTime(0.0001, t + 1.5, duration * 0.44);
    } catch {
      g.gain.linearRampToValueAtTime(0.13, t + 1.4);
      g.gain.setTargetAtTime(0.0001, t + 1.5, duration * 0.44);
    }

    // Subtly yield background pad gain while the swell blooms so transitions sit silkily
    if (this.bedGain && this.on) {
      this.bedGain.gain.cancelScheduledValues(t);
      this.bedGain.gain.setTargetAtTime(0.82, t + 0.1, 0.55);
      this.bedGain.gain.setTargetAtTime(1.0, t + 1.6, 0.9);
    }

    const oscs = [];
    for (const semi of intervals) {
      for (const cents of [-5, 5]) {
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
    lp.connect(g).connect(out);
    setTimeout(() => { oscs.forEach(o => { try { o.stop(); } catch {} }); try { g.disconnect(); } catch {} }, (duration + 2.8) * 1000);
  }

  leave() {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.stop(), 1800);
  }

  stay() {
    clearTimeout(this.#timer);
  }
}

export const pad = new Pad();
