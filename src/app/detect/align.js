// Lines the chart up with the recording. Two ways: by the words that were heard, or by the chords.
// Either way the path may jump back to any section, because bands repeat choruses that the chart shows once.
import { chordNotes, parseChord } from '../music.js';
import { cosine } from './beats.js';

export const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const lineText = l => (l.segs || []).map(g => g.text).join('');

// How alike two words sound on paper, 0 to 1.
export function alike(a, b) {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const n = a.length, m = b.length; if (Math.abs(n - m) > 4) return 0;
  let p = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) { const q = [i]; for (let j = 1; j <= m; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q; }
  return Math.max(0, 1 - p[m] / Math.max(n, m));
}
export function chartWords(chart) {
  const out = [];
  chart.sections.forEach((sec, s) => sec.lines.forEach((l, li) => { plain(lineText(l)).split(' ').filter(Boolean).forEach((w, k) => out.push({ w, s, l: li, k })); }));
  return out;
}
/** heard: [{ w, t }]. Returns { cues: [{ t, s, l }], score } where score is the share of heard words that matched. */
export function alignWords(chart, heard) {
  const W = chartWords(chart), n = W.length, m = heard.length;
  if (!n || !m) return { cues: [], score: 0 };
  const starts = W.map((w, i) => (!i || W[i - 1].s !== w.s ? i : -1)).filter(i => i >= 0), isStart = new Set(starts), lineStart = W.map((w, i) => !i || W[i - 1].s !== w.s || W[i - 1].l !== w.l);
  const lens = heard.map(h => plain(h.w)), back = [];
  let prev = new Float64Array(n);
  for (let i = 0; i < n; i++) prev[i] = isStart.has(i) ? 0 : -3; // may join partway in
  for (let j = 0; j < m; j++) {
    const cur = new Float64Array(n), from = new Int32Array(n), gap = j ? Math.min(3, heard[j].t - heard[j - 1].t) : 3;
    let top = -Infinity, topAt = 0, end = -Infinity, endAt = 0;
    for (let i = 0; i < n; i++) { if (prev[i] > top) { top = prev[i]; topAt = i; } const last = i === n - 1 || isStart.has(i + 1); if (last && prev[i] > end) { end = prev[i]; endAt = i; } }
    for (let i = 0; i < n; i++) {
      let best = prev[i] - 0.45, b = i; // an extra or misheard word
      if (j === 0) { best = prev[i]; b = -1; }
      else {
        for (let d = 1; d <= 6 && i - d >= 0; d++) { const c = prev[i - d] - (d - 1) * 0.32; if (c > best) { best = c; b = i - d; } }
        // New section: easy after a section's last words and a breath, harder from the middle.
        if (isStart.has(i)) { const c = Math.max(end - (gap > 0.9 ? 0.5 : 1.3), top - 2.4); if (c > best) { best = c; b = end - 0.5 >= top - 2.4 ? endAt : topAt; } }
        if (lineStart[i] && gap > 0.6) { const c = top - 3; if (c > best) { best = c; b = topAt; } }
      }
      const a = alike(lens[j], W[i].w), len = Math.min(1.4, 0.5 + lens[j].length * 0.15);
      cur[i] = best + (a > 0.55 ? a * len * (W[i].w.length < 3 ? 0.6 : 1) : -0.25); from[i] = b;
    }
    back.push(from); prev = cur;
  }
  let i = prev.indexOf(Math.max(...prev)); const path = [];
  for (let j = m - 1; j >= 0; j--) { path[j] = i; const b = back[j][i]; if (b < 0) break; i = b; }
  const cues = []; let hits = 0, last = null;
  path.forEach((p, j) => {
    if (p == null) return;
    const w = W[p], good = alike(lens[j], w.w) > 0.55;
    if (good) hits++;
    const back2 = last != null && (p < last.p || (p === last.p && good && heard[j].t - last.t > 2));
    if (good && (!last || w.s !== last.s || w.l !== last.l || back2)) {
      // Heard from the middle of the line? Step back to where the line began.
      const t = Math.max(cues.length ? cues.at(-1).t + 0.4 : 0, heard[j].t - Math.min(1.6, w.k * 0.32));
      cues.push({ t: +t.toFixed(2), s: w.s, l: w.l });
    }
    if (good) last = { ...w, p, t: heard[j].t };
  });
  return { cues: fill(chart, cues), score: hits / m };
}
// Lines nobody caught, sitting between two that were, get a time in between.
function fill(chart, cues) {
  const sung = chart.sections.map(s => s.lines.map((l, i) => (lineText(l).trim() ? i : -1)).filter(i => i >= 0)), out = [];
  cues.forEach((c, i) => {
    const n = cues[i + 1]; out.push(c);
    if (n && n.s === c.s && n.l > c.l) { const mid = sung[c.s].filter(l => l > c.l && l < n.l); mid.forEach((l, k) => out.push({ t: +(c.t + ((n.t - c.t) * (k + 1)) / (mid.length + 1)).toFixed(2), s: c.s, l })); }
  });
  return out;
}
/** Without words: follow the chords beat by beat. beats: times. chroma: notes in each beat. shift: recording key minus chart key. */
export function alignChords(chart, beats, chroma, { shift = 0, voiced } = {}) {
  const S = [];
  chart.sections.forEach((sec, s) => sec.lines.forEach((l, li) => {
    const text = !!lineText(l).trim();
    (l.segs || []).forEach(g => { const c = parseChord(g.chord || '') && chordNotes(g.chord); if (!c) return; const v = new Float32Array(12); c.intervals.slice(0, 4).forEach((x, k) => { v[(((c.root + x + shift) % 12) + 12) % 12] = k ? 0.8 : 1; }); v[(((c.bass + shift) % 12) + 12) % 12] += 0.3; S.push({ s, l: li, v, text }); });
  }));
  const n = S.length, m = beats.length;
  if (n < 2 || m < 8) return { cues: [], score: 0 };
  const first = S.map((x, i) => !i || S[i - 1].s !== x.s), back = [];
  let prev = new Float64Array(n).fill(-4); prev[0] = 0; first.forEach((f, i) => { if (f && i) prev[i] = -1.5; });
  let total = 0;
  for (let j = 0; j < m; j++) {
    const cur = new Float64Array(n), from = new Int32Array(n);
    let end = -Infinity, endAt = 0; for (let i = 0; i < n; i++) if ((i === n - 1 || first[i + 1]) && prev[i] > end) { end = prev[i]; endAt = i; }
    for (let i = 0; i < n; i++) {
      let best = prev[i] - 0.02, b = i;
      if (i && prev[i - 1] - 0.08 > best) { best = prev[i - 1] - 0.08; b = i - 1; }
      if (first[i] && end - 0.7 > best) { best = end - 0.7; b = endAt; }
      const fit = cosine(chroma[j], S[i].v);
      cur[i] = best + fit + (voiced ? (voiced[j] === S[i].text ? 0.18 : -0.18) : 0); from[i] = b;
    }
    back.push(from); prev = cur;
  }
  let i = prev.indexOf(Math.max(...prev)); const path = new Array(m);
  for (let j = m - 1; j >= 0; j--) { path[j] = i; total += cosine(chroma[j], S[i].v); i = back[j][i]; }
  const cues = [];
  path.forEach((p, j) => { const c = S[p], q = j ? S[path[j - 1]] : null; if (!q || q.s !== c.s || q.l !== c.l || path[j - 1] > p) cues.push({ t: +beats[j].toFixed(2), s: c.s, l: c.l }); });
  return { cues, score: total / m };
}
/** Turns line times into section markers, adding instrumental sections in the gaps where the chart has one. */
export function sectionsFrom(chart, cues, duration) {
  const out = [], sung = s => chart.sections[s].lines.some(l => lineText(l).trim());
  const add = (s, t) => out.push({ id: 's' + out.length, name: chart.sections[s].name, start: +t.toFixed(2), end: duration, part: s });
  let last = null;
  cues.forEach((c, i) => {
    const again = last && c.s === last.s && c.l < last.l;
    if (last && c.s === last.s && !again) { last = c; return; }
    const gapFrom = last ? last.t + 4 : 0, quiet = c.t - gapFrom;
    // Something like an intro or a solo written just before this section, with room for it?
    const p = c.s - 1;
    if (p >= 0 && !sung(p) && quiet > 3) add(p, last ? gapFrom : 0);
    add(c.s, i ? Math.max(0, c.t - 0.15) : quiet < 3 && !last ? 0 : c.t - 0.15);
    last = c;
  });
  const n = chart.sections.length - 1;
  if (last && last.s === n - 1 && !sung(n) && duration - last.t > 7) add(n, last.t + 4);
  out.forEach((s, i) => { s.end = out[i + 1]?.start ?? duration; });
  return out.filter(s => s.end - s.start > 0.5);
}
