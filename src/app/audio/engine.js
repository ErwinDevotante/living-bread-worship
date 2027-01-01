// Plays stems in sync. At normal speed and pitch it uses plain buffer playback, which is light and exact.
// When speed or key changes it moves the stems into Signalsmith Stretch worklets.
import { demoStem } from './demo.js';

export const AUDIO_CACHE = 'livingbread-audio';
export const STEM_ORDER = ['vocals', 'drums', 'bass', 'guitar', 'piano', 'other', 'instrumental'];
export const audioUrl = key => '/api/audio/' + key;

let ctx;
export function audio() {
  ctx ??= new AudioContext({ latencyHint: 'interactive' });
  // Without this, an iPhone with the silent switch on plays nothing.
  if (navigator.audioSession && !audio.mic) try { navigator.audioSession.type = 'playback'; } catch { /* older iOS */ }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  return ctx;
}
// The microphone needs a different setting on iPhones, for as long as it's open.
export function micOpen(on) { audio.mic = on; if (navigator.audioSession) try { navigator.audioSession.type = on ? 'play-and-record' : 'playback'; } catch { /* older iOS */ } }
async function bytes(key) {
  const url = audioUrl(key);
  const hit = 'caches' in self && await caches.match(url).catch(() => null);
  if (!hit && key.startsWith('device:')) throw new Error('This track is stored on another device. Split it again here, or share it with the band from that device.');
  const r = hit || await fetch(url);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Couldn\'t load the audio.');
  return r.arrayBuffer();
}

// Accepts a stored key, a demo part or a file, and gives back decoded sound.
// light: decoded at 32 kHz, which keeps everything an MP3 of this size holds and takes a third less memory.
export async function stemAudio(k, light) {
  if (!(k instanceof Blob) && k.startsWith('demo:')) return demoStem(k.slice(5), audio().sampleRate);
  const b = k instanceof Blob ? await k.arrayBuffer() : await bytes(k);
  if (light) try { return await new OfflineAudioContext(1, 1, 32000).decodeAudioData(b.slice(0)); } catch { /* use the normal way */ }
  return audio().decodeAudioData(b);
}
// Phones pause sound for calls and when the screen locks. Start again when the app comes back.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); });

class Engine extends EventTarget {
  id = null; stems = []; duration = 0; playing = false; rate = 1; semitones = 0; loop = null;
  #base = 0; #t0 = 0; #stretch = false; #timer; #fader; #token = 0; #moving = null; #resume = false;

  setMonoCheck(on) {
    if (!this.outPan) return;
    this.outPan.channelCount = on ? 1 : 2;
    this.outPan.channelCountMode = on ? 'explicit' : 'max';
    this.outPan.channelInterpretation = 'speakers';
  }
  setLimiter(on) {
    if (!this.limiter) return;
    this.limiter.threshold.value = on ? -1.5 : 0;
    this.limiter.ratio.value = on ? 12 : 1;
  }
  get master() {
    if (!this.out) {
      const c = audio();
      this.out = c.createGain();
      this.outPan = c.createStereoPanner();
      this.limiter = c.createDynamicsCompressor();
      this.limiter.threshold.value = -1.5;
      this.limiter.knee.value = 4;
      this.limiter.ratio.value = 12;
      this.limiter.attack.value = 0.003;
      this.limiter.release.value = 0.12;
      this.out.connect(this.outPan).connect(this.limiter).connect(c.destination);
    }
    return this.out;
  }
  #emit(t) { this.dispatchEvent(new Event(t)); }

  async load(track, { mono = false, onProgress = () => {} } = {}) {
    this.unload();
    const token = ++this.#token, c = audio();
    this.master;
    const names = STEM_ORDER.filter(n => track.stems?.[n]);
    const stems = [];
    let duration = 0;
    for (const [i, name] of names.entries()) {
      onProgress(i / names.length);
      const key = track.stems[name];
      let buf = await stemAudio(key, mono).catch(e => { throw e.name === 'EncodingError' ? new Error(`The ${name} part is damaged. Replace the backing track.`) : e; });
      if (token !== this.#token) return false;
      if (mono && buf.numberOfChannels > 1) {
        const m = c.createBuffer(1, buf.length, buf.sampleRate), d = m.getChannelData(0), l = buf.getChannelData(0), r = buf.getChannelData(1);
        for (let j = 0; j < d.length; j++) d[j] = (l[j] + r[j]) / 2;
        buf = m;
      }
      duration = Math.max(duration, buf.duration);
      const gain = c.createGain(), pan = c.createStereoPanner(), meter = c.createAnalyser();
      meter.fftSize = 512;
      gain.connect(pan).connect(this.out);
      gain.connect(meter);
      stems.push({ name, buf, peaks: peaks(buf), gain, pan, meter, src: null, node: null, mix: { gain: 1, pan: 0, mute: false, solo: false } });
    }
    Object.assign(this, { id: track.id, stems, duration });
    this.#base = 0; this.#stretch = false; this.loop = null;
    this.applyMix();
    if (this.rate !== 1 || this.semitones) await this.#toStretch();
    this.#emit('load');
    return true;
  }
  unload() {
    this.#token++;
    this.pause(); this.#resume = false;
    for (const s of this.stems) { s.gain.disconnect(); s.pan.disconnect(); s.node?.disconnect(); s.node?.dropBuffers(); }
    if (this.out) this.out.gain.value = 1;
    this.stems = []; this.id = null; this.duration = 0; this.#base = 0; this.rate = 1; this.semitones = 0; this.loop = null;
    this.#emit('load');
  }
  async #toStretch() {
    if (this.#stretch) return;
    const c = audio();
    const { default: Stretch } = await import('/stretch.mjs');
    for (const s of this.stems) {
      if (s.buf.sampleRate !== c.sampleRate) { const o = new OfflineAudioContext(s.buf.numberOfChannels, Math.ceil(s.buf.duration * c.sampleRate), c.sampleRate), x = o.createBufferSource(); x.buffer = s.buf; x.connect(o.destination); x.start(); s.buf = await o.startRendering(); }
      s.node = await Stretch(c, { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
      const ch = Array.from({ length: s.buf.numberOfChannels }, (_, i) => s.buf.getChannelData(i).slice());
      s.buf = null; // the worklet has its own copy now
      await s.node.addBuffers(ch, ch.map(x => x.buffer));
      s.node.connect(s.gain);
    }
    this.#stretch = true;
  }

  get position() {
    if (!this.playing) return this.#base;
    let p = this.#base + Math.max(0, ctx.currentTime - this.#t0) * this.rate;
    const l = this.loop;
    if (l && this.#base < l.end && p >= l.end) p = l.start + ((p - l.start) % (l.end - l.start));
    return Math.min(p, this.duration);
  }
  // When will (or did) this position start sounding? Used to line the click up with the track.
  get anchor() { return { base: this.#base, t0: this.#t0 }; }

  play(at) {
    if (!this.stems.length || this.playing) return;
    if (this.#moving) { this.#resume = true; return; }
    const c = audio();
    if (this.#base >= this.duration - 0.05) this.#base = 0;
    this.#t0 = at ?? c.currentTime + (this.#stretch ? 0.25 : 0.08);
    this.#start();
    this.playing = true;
    clearInterval(this.#timer);
    this.#timer = setInterval(() => { if (this.position >= this.duration - 0.02 && !this.loop) { this.pause(); this.#base = 0; this.#emit('ended'); this.#emit('state'); } }, 200);
    this.#emit('state');
  }
  #start() {
    const l = this.loop && this.#base < this.loop.end ? this.loop : null;
    for (const s of this.stems) {
      if (this.#stretch) {
        s.node.schedule({
          output: this.#t0, active: true, input: this.#base, rate: this.rate,
          semitones: s.name === 'drums' ? 0 : this.semitones, // drums have no key
          loopStart: l?.start || 0, loopEnd: l?.end || 0,
        });
      } else {
        const src = s.src = ctx.createBufferSource();
        src.buffer = s.buf;
        if (l) Object.assign(src, { loop: true, loopStart: l.start, loopEnd: l.end });
        src.connect(s.gain);
        src.start(this.#t0, this.#base);
      }
    }
  }
  fadeOut(sec = 4) {
    if (!this.playing || !this.out) { this.pause(); return; }
    const c = audio(), dur = Math.max(0.5, Math.min(10, Number(sec) || 4));
    clearInterval(this.#fader);
    this.out.gain.cancelScheduledValues(c.currentTime);
    this.out.gain.setValueAtTime(Math.max(0.0001, this.out.gain.value), c.currentTime);
    this.out.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    this.#emit('state');
    this.#fader = setTimeout(() => {
      this.pause();
      if (this.out) {
        this.out.gain.cancelScheduledValues(c.currentTime);
        this.out.gain.setValueAtTime(1, c.currentTime);
      }
      this.#emit('state');
    }, dur * 1000 + 80);
  }
  pause() {
    clearTimeout(this.#fader);
    if (this.out) { try { this.out.gain.cancelScheduledValues(audio().currentTime); this.out.gain.value = 1; } catch {} }
    if (!this.playing) return;
    this.#base = this.position;
    this.playing = false;
    clearInterval(this.#timer);
    for (const s of this.stems) {
      if (s.src) { try { s.src.stop(); } catch { /* never started */ } s.src.disconnect(); s.src = null; }
      s.node?.stop();
    }
    this.#emit('state');
  }
  seek(t) {
    const was = this.playing;
    this.pause();
    this.#base = Math.max(0, Math.min(t, this.duration));
    if (was) this.play(); else this.#emit('state');
  }
  async setSpeedAndKey(rate, semitones) {
    if (rate === this.rate && semitones === this.semitones) return;
    const id = this.id;
    this.#resume ||= this.playing;
    this.pause();
    this.rate = rate; this.semitones = semitones;
    // Several changes can arrive while the stems are still moving over. They share one move.
    if (this.stems.length && !this.#stretch) await (this.#moving ??= this.#toStretch().finally(() => { this.#moving = null; }));
    if (this.id === id && this.#resume) { this.#resume = false; this.play(); } else this.#emit('state');
  }
  setLoop(loop) {
    const was = this.playing;
    this.pause();
    this.loop = loop && loop.end - loop.start > 0.2 ? { start: loop.start, end: Math.min(loop.end, this.duration) } : null;
    if (this.loop && (this.#base < loop.start || this.#base >= loop.end)) this.#base = loop.start;
    if (was) this.play(); else this.#emit('state');
  }
  applyMix(mix) {
    for (const s of this.stems) if (mix?.[s.name]) Object.assign(s.mix, mix[s.name]);
    const solo = this.stems.some(s => s.mix.solo);
    for (const s of this.stems) {
      const on = !s.mix.mute && (!solo || s.mix.solo);
      s.gain.gain.setTargetAtTime(on ? s.mix.gain ** 2 : 0, ctx.currentTime, 0.015);
      s.pan.pan.setTargetAtTime(s.mix.pan, ctx.currentTime, 0.015);
    }
    this.#emit('mix');
  }
  getMix() { return Object.fromEntries(this.stems.map(s => [s.name, { ...s.mix }])); }
  level(s) {
    const d = s.scratch ??= new Float32Array(512);
    s.meter.getFloatTimeDomainData(d);
    let m = 0;
    for (const x of d) m = Math.max(m, Math.abs(x));
    return m;
  }
}
export const engine = new Engine();

function peaks(buf, n = 600) {
  const d = buf.getChannelData(0), step = Math.floor(d.length / n) || 1, out = new Float32Array(n);
  for (let i = 0; i < n; i++) { let m = 0; for (let j = i * step, e = Math.min(j + step, d.length); j < e; j += 7) { const v = Math.abs(d[j]); if (v > m) m = v; } out[i] = m; }
  return out;
}

export const offline = {
  async save(keys, onProgress = () => {}) {
    const c = await caches.open(AUDIO_CACHE);
    let missing = 0, bytes = 0;
    for (const [i, k] of keys.entries()) {
      if (!k.startsWith('demo:')) {
        let r = await c.match(audioUrl(k));
        if (!r && k.startsWith('device:')) missing++;
        else if (!r) { const f = await fetch(audioUrl(k)); if (!f.ok) throw new Error(f.status === 404 ? 'One of the backing tracks was removed. Add it again, then save.' : 'The download was interrupted. Try again.'); await c.put(audioUrl(k), f); r = await c.match(audioUrl(k)); }
        if (r) bytes += (await r.blob()).size;
      }
      onProgress((i + 1) / keys.length);
    }
    return { missing, bytes };
  },
  async has(keys) { const c = await caches.open(AUDIO_CACHE); for (const k of keys) if (!k.startsWith('demo:') && !(await c.match(audioUrl(k)))) return false; return true; },
  // Device-only tracks have no other copy, so clearing downloads leaves them alone.
  async clear() { const c = await caches.open(AUDIO_CACHE); for (const r of await c.keys()) if (!r.url.includes('/device:')) await c.delete(r); },
  async keep(key, blob) { await (await caches.open(AUDIO_CACHE)).put(audioUrl(key), new Response(blob)); },
  async drop(keys) { const c = await caches.open(AUDIO_CACHE); for (const k of keys) await c.delete(audioUrl(k)); },
};
