// Runs all listening away from the screen, so the app stays responsive.
import { alignChords, alignWords, sectionsFrom } from './align.js';
import { detectBeats } from './beats.js';
import { keyFromChroma } from '../music.js';
import { download } from '../split/download.js';

const say = m => postMessage(m);
// Stretches of singing, joined over short breaths, none longer than 26 seconds.
export function phrases(x, rate) {
  const step = Math.round(rate * 0.05), n = Math.floor(x.length / step), e = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let j = i * step; j < (i + 1) * step; j++) s += x[j] * x[j]; e[i] = Math.sqrt(s / step); }
  const loud = [...e].sort((a, b) => a - b)[Math.floor(n * 0.95)] || 0, gate = Math.max(0.004, loud * 0.12), out = [];
  let on = -1, quiet = 0;
  for (let i = 0; i <= n; i++) {
    if (i < n && e[i] > gate) { if (on < 0) on = i; quiet = 0; continue; }
    if (on >= 0 && (++quiet > 12 || i === n)) { const a = on * 0.05, b = (i - quiet + 1) * 0.05; if (b - a > 0.3) out.push([a, b]); on = -1; quiet = 0; }
  }
  const joined = [];
  for (const p of out) { const q = joined.at(-1); if (q && p[0] - q[1] < 1.5 && p[1] - q[0] < 26) q[1] = p[1]; else joined.push([...p]); }
  return { voice: joined.flatMap(([a, b]) => { const r = []; for (let t = a; t < b; t += 26) r.push([t, Math.min(b, t + 26)]); return r; }), at: t => e[Math.min(n - 1, Math.max(0, Math.round(t / 0.05)))] > gate, phrases: out };
}
async function listen(vocals, voice, language) {
  const m = await (await fetch('/listen/manifest.json')).json(), tf = await import('@huggingface/transformers');
  const engine = await (await fetch('/ort/webgpu.json')).json();
  Object.assign(tf.env, { allowRemoteModels: false, allowLocalModels: true, localModelPath: '/listen/', useBrowserCache: false, useWasmCache: false, useCustomCache: true, customCache: {
    async match(url) { const f = m.files[String(url).split('/listen/')[1]]; return f && new Response(f.files ? await download(f, at => say({ step: 'listener', at })) : await (await fetch('/listen/' + f.path)).arrayBuffer()); }, async put() {},
  } });
  Object.assign(tf.env.backends.onnx.wasm, { wasmBinary: (await download(engine)).buffer, wasmPaths: { mjs: engine.mjs }, numThreads: self.crossOriginIsolated ? Math.min(6, navigator.hardwareConcurrency || 2) : 1 });
  const hear = await tf.pipeline('automatic-speech-recognition', m.model, { dtype: 'q8', device: 'wasm' }), words = [];
  for (const [i, [a, b]] of voice.entries()) {
    say({ step: 'words', at: i / voice.length });
    const from = Math.max(0, a - 0.2), clip = vocals.slice(Math.floor(from * 16000), Math.ceil((b + 0.2) * 16000));
    const r = await hear(clip, { return_timestamps: true, task: 'transcribe', ...(language ? { language } : {}), no_repeat_ngram_size: 5, max_new_tokens: 200 });
    for (const c of r.chunks || []) {
      const w = c.text.trim().split(/\s+/).filter(Boolean), t0 = c.timestamp[0] ?? 0, t1 = Math.min(b - from, c.timestamp[1] ?? b - from), len = w.reduce((x, y) => x + y.length + 1, 0);
      let at = 0; for (const x of w) { words.push({ w: x, t: from + t0 + (t1 - t0) * (at / len) }); at += x.length + 1; }
    }
  }
  await hear.dispose?.();
  return words;
}
const LANG = { English: 'english', Tagalog: 'tagalog', Spanish: 'spanish', Portuguese: 'portuguese', French: 'french', Korean: 'korean', Indonesian: 'indonesian' };

export async function detect({ drums, full, vocals, vocalRate, chart, duration, hint, beatsPerBar, shift = 0, language, words = true }) {
  say({ step: 'beat' });
  const b = detectBeats(drums, full, { hint, beatsPerBar }), sum = new Float32Array(12);
  b?.chroma.forEach(c => c.forEach((v, i) => { sum[i] += v; }));
  const out = b ? { bpm: b.bpm, offset: b.offset, beats: b.beats, one: b.beats ? b.one : null, heardKey: keyFromChroma([...sum]).key } : { bpm: hint || 100, offset: 0, beats: null, one: null, heardKey: null };
  if (!chart?.sections.length) return { ...out, cues: [], sections: [], by: 'none' };
  const v = vocals && phrases(vocals, vocalRate), hasWords = chart.sections.some(s => s.lines.some(l => (l.segs || []).some(g => /\p{L}/u.test(g.text))));
  let best = { cues: [], score: 0 }, by = 'none';
  if (words && v?.voice.length && hasWords) {
    try {
      const heard = await listen(vocals, v.voice, LANG[language]), r = alignWords(chart, heard);
      if (r.score > 0.3 && r.cues.length > 1) { best = r; by = 'words'; }
    } catch (e) { console.warn('Listening for words failed, using the chords instead', e); }
  }
  if (by === 'none' && b) {
    say({ step: 'chords' });
    const r = alignChords(chart, b.times, b.chroma, { shift, voiced: v ? b.times.map((t, i) => v.at((t + (b.times[i + 1] ?? t)) / 2)) : null });
    if (r.score > 0.55 && r.cues.length > 1) { best = r; by = 'chords'; }
  }
  // Start each sung line right where the voice comes in.
  if (v) for (const c of best.cues) { const p = v.phrases.find(([a]) => Math.abs(a - c.t) < 0.45); if (p) c.t = +p[0].toFixed(2); }
  return { ...out, cues: best.cues, sections: sectionsFrom(chart, best.cues, duration), by };
}
if (typeof self !== 'undefined' && self.name === 'detector') onmessage = async ({ data }) => { try { say({ step: 'done', result: await detect(data) }); } catch (e) { console.error(e); say({ step: 'error', error: e.message }); } };
