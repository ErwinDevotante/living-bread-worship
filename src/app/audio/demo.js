// A short original backing track, generated on the fly, so the mixer can be tried before any API is set up.
// 100 BPM, key of G. Intro 4 bars, Verse 8, Chorus 8, Ending 2.
const BPM = 100, B = 60 / BPM, BARS = 22;
export const DEMO_DURATION = BARS * 4 * B + 1;
const hz = m => 440 * 2 ** ((m - 69) / 12);
const G = [55, 59, 62], C = [55, 60, 64], D = [54, 57, 62], Em = [55, 59, 64];
const verse = [G, G, C, C, Em, Em, D, D], chorus = [C, D, G, Em, C, D, G, G];
const prog = [G, C, G, D, ...verse, ...chorus, C, G];
const root = c => ({ [G]: 43, [C]: 36, [D]: 38, [Em]: 40 })[c];
const cache = {};

export async function demoStem(name, sr) {
  if (cache[name]) return cache[name];
  const x = new OfflineAudioContext(1, Math.ceil(DEMO_DURATION * sr), sr);
  const note = (t, d, f, v, type, cut = 4000, a = 0.01) => {
    const o = x.createOscillator(), g = x.createGain(), l = x.createBiquadFilter();
    o.type = type; o.frequency.value = f; l.frequency.value = cut;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(l).connect(g).connect(x.destination); o.start(t); o.stop(t + d + 0.02);
  };
  const noise = x.createBuffer(1, sr, sr), nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const hit = (t, d, v, f) => {
    const s = x.createBufferSource(), g = x.createGain(), h = x.createBiquadFilter();
    s.buffer = noise; h.type = 'highpass'; h.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    s.connect(h).connect(g).connect(x.destination); s.start(t); s.stop(t + d);
  };
  const lead = [67, 69, 71, 74, 71, 69, 67, 64];
  prog.forEach((c, bar) => {
    const t = bar * 4 * B, big = bar >= 12 && bar < 20;
    if (name === 'drums') for (let i = 0; i < 8; i++) {
      hit(t + i * B / 2, 0.05, i % 2 ? 0.1 : 0.18, 7000);
      if (bar >= 4 && (i === 2 || i === 6)) hit(t + i * B / 2, 0.18, 0.45, 1500);
      if (bar >= 2 && (i === 0 || i === 4 || (big && i === 5))) { const o = x.createOscillator(), g = x.createGain(), s = t + i * B / 2; o.frequency.setValueAtTime(130, s); o.frequency.exponentialRampToValueAtTime(45, s + 0.12); g.gain.setValueAtTime(0.9, s); g.gain.exponentialRampToValueAtTime(0.001, s + 0.25); o.connect(g).connect(x.destination); o.start(s); o.stop(s + 0.26); }
    }
    if (name === 'bass' && bar >= 4) for (let i = 0; i < (big ? 8 : 4); i++) note(t + i * B * (big ? 0.5 : 1), B * (big ? 0.45 : 0.9), hz(root(c)), 0.5, 'triangle', 700);
    if (name === 'guitar') for (let i = 0; i < 8; i++) note(t + i * B / 2, 0.6, hz(c[i % 3] + (i % 4 === 3 ? 12 : 0)), 0.16, 'sawtooth', 1800, 0.004);
    if (name === 'piano' && bar >= 8) c.forEach(n => { note(t, B * 2, hz(n + 12), 0.13, 'triangle'); note(t + 2 * B, B * 2, hz(n + 12), 0.1, 'triangle'); });
    if (name === 'other' && big) c.forEach(n => note(t, 4 * B, hz(n + 12), 0.05, 'sawtooth', 900, 0.5));
    if (name === 'vocals' && bar >= 4 && bar < 20) for (let i = 0; i < 4; i++) note(t + i * B, B * 0.9, hz(lead[(bar * 3 + i * 2) % 8]), 0.16, 'square', 1200, 0.03);
  });
  return cache[name] = await x.startRendering();
}
