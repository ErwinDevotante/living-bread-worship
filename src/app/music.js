// Chords, keys, charts. No browser APIs here, so it can be tested in Node.
const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
export const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const MINOR_KEYS = ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'];
const FLAT_KEYS = new Set(['Db', 'Eb', 'F', 'Gb', 'Ab', 'Bb', 'Cm', 'Dm', 'Ebm', 'Fm', 'Gm', 'Bbm']);
const NUMBERS = ['1', 'b2', '2', 'b3', '3', '4', '#4', '5', 'b6', '6', 'b7', '7'];
export const INSTRUMENTS = ['all', 'guitar', 'piano', 'bass', 'drums', 'others'];

export const mod = (n, m = 12) => ((n % m) + m) % m;
export function pitch(n) {
  const i = SHARP.indexOf(n[0]);
  return i < 0 ? -1 : mod(i + (n[1] === '#' ? 1 : n[1] === 'b' ? -1 : 0));
}
export const noteName = (p, key = 'C') => (FLAT_KEYS.has(key) ? FLAT : SHARP)[mod(p)];
export const keyRoot = k => pitch(k || 'C');
export const isMinor = k => /m$/.test(k || '');

const CHORD = /^([A-G][#b]?)((?:maj|min|dim|aug|sus|add|omit|no|alt|m|M|°|ø|\+|-|Δ|[#b]?\d+|[(),])*)(?:\/([A-G][#b]?)(m(?!aj)|min|dim|aug|\d)?)?$/;
export function parseChord(s) {
  const m = CHORD.exec(s);
  return m && { root: pitch(m[1]), quality: m[2], bass: m[3] ? pitch(m[3]) : null, bassQuality: m[4] || '' };
}
const FILLER = /^([()[\]|{}]+|\|\||\|:|:\||%|[-–—]+|->|x\d+|\(?x?\d+x?\)?|N\.?C\.?|\/|~|\.+|,|;|:)$/i;
const cleanChordTok = x => String(x || '').replace(/^[[(|,–—-]+|[\])|,.;:–—-]+$/g, '');
export function isChordLine(line) {
  const t = String(line || '').trim().split(/\s+/).filter(Boolean);
  if (!t.length) return false;
  const chords = t.filter(x => parseChord(cleanChordTok(x)));
  return chords.length > 0 && t.every(x => FILLER.test(x) || parseChord(cleanChordTok(x)));
}

export function transposeKey(key, by) {
  const p = mod(keyRoot(key) + by);
  return (isMinor(key) ? MINOR_KEYS : KEYS)[p];
}
// Shortest way between two keys, from -5 to +6 semitones.
export function semitonesBetween(from, to) {
  const d = mod(keyRoot(to) - keyRoot(from));
  return d > 6 ? d - 12 : d;
}
export function transposeChord(chord, by, key) {
  const c = parseChord(chord);
  if (!c) return chord;
  return noteName(c.root + by, key) + c.quality + (c.bass == null ? '' : '/' + noteName(c.bass + by, key) + (c.bassQuality || ''));
}
// Nashville numbers count from the major scale, so A minor charts use C as 1.
export function toNumber(chord, key) {
  const c = parseChord(chord);
  if (!c) return chord;
  const tonic = keyRoot(key) + (isMinor(key) ? 3 : 0);
  return NUMBERS[mod(c.root - tonic)] + c.quality + (c.bass == null ? '' : '/' + NUMBERS[mod(c.bass - tonic)] + (c.bassQuality || ''));
}
export function chordNotes(chord) {
  const c = parseChord(chord);
  if (!c) return null;
  const q = c.quality.replace(/min|-/, 'm');
  let n = [0, 4, 7];
  if (/^m(?!aj)/.test(q)) n = [0, 3, 7];
  if (/dim|°/.test(q)) n = [0, 3, 6];
  if (/ø|m7b5/.test(q)) n = [0, 3, 6, 10];
  if (/aug|\+/.test(q)) n = [0, 4, 8];
  if (/sus2/.test(q)) n = [0, 2, 7]; else if (/sus/.test(q)) n = [0, 5, 7];
  if (/^5$/.test(q)) n = [0, 7];
  if (/maj7|maj9|M7|Δ/.test(q)) n.push(11);
  else if (/dim7|°7/.test(q)) n.push(9);
  else if (/(^|[^add#b\d])(7|9|11|13)/.test(q) || /^(7|9|11|13)/.test(q)) n.push(10);
  if (/6/.test(q)) n.push(9);
  if (/9|add2/.test(q)) n.push(14);
  return { root: c.root, bass: c.bass ?? c.root, intervals: [...new Set(n)] };
}

const OPEN = {
  C: 'x32010', D: 'xx0232', E: '022100', G: '320003', A: 'x02220', Am: 'x02210', Dm: 'xx0231', Em: '022000',
  C7: 'x32310', D7: 'xx0212', E7: '020100', G7: '320001', A7: 'x02020', B7: 'x21202', Am7: 'x02010', Dm7: 'xx0211', Em7: '022030',
  Cmaj7: 'x32000', Dmaj7: 'xx0222', Gmaj7: '320002', Amaj7: 'x02120', Fmaj7: 'xx3210', Emaj7: '021100',
  Dsus4: 'xx0233', Asus4: 'x02230', Esus4: '022200', Dsus2: 'xx0230', Asus2: 'x02200', Csus2: 'x30013', Gsus4: '330013',
  Cadd9: 'x32030', Gadd9: '320203', Dadd9: 'xx0230',
};
const E_SHAPE = { '': [0, 2, 2, 1, 0, 0], m: [0, 2, 2, 0, 0, 0], 7: [0, 2, 0, 1, 0, 0], m7: [0, 2, 0, 0, 0, 0], maj7: [0, null, 1, 1, 0, null], sus4: [0, 2, 2, 2, 0, 0] };
const A_SHAPE = { '': [null, 0, 2, 2, 2, 0], m: [null, 0, 2, 2, 1, 0], 7: [null, 0, 2, 0, 2, 0], m7: [null, 0, 2, 0, 1, 0], maj7: [null, 0, 2, 1, 2, 0], sus4: [null, 0, 2, 2, 3, 0], sus2: [null, 0, 2, 2, 0, 0], add9: [null, 0, 2, 4, 2, 0], dim: [null, 0, 1, 2, 1, null] };
// Six frets from low E to high E. null means don't play the string.
export function guitarShape(chord) {
  const c = parseChord(chord);
  if (!c) return null;
  let q = c.quality.replace(/^min|^-/, 'm').replace(/^M7/, 'maj7').replace(/^sus$/, 'sus4').replace(/^2$/, 'sus2');
  const open = OPEN[SHARP[c.root] + q];
  if (open) return [...open].map(x => (x === 'x' ? null : +x));
  if (!(q in E_SHAPE) && !(q in A_SHAPE)) q = /^m(?!aj)/.test(q) ? 'm' : /dim|°/.test(q) ? 'dim' : /sus/.test(q) ? 'sus4' : '';
  const e = mod(c.root - 4), a = mod(c.root - 9);
  const useE = q in E_SHAPE && (e <= a || !(q in A_SHAPE));
  return (useE ? E_SHAPE : A_SHAPE)[q].map(f => (f == null ? null : f + (useE ? e : a)));
}

const SEC_WORDS = 'verse|chorus|pre-?chorus|post-?chorus|bridge|intro|introduction|outro|tag|interlude|instrumental|refrain|ending|turnaround|vamp|coda|solo|hook|breakdown|koro|talata|berso';
const HEAD = new RegExp(`^\\s*(?:\\[([^\\]]+)\\]|((?:(?:repeat|final|last)\\s+)?(?:${SEC_WORDS})(?:\\s*(?:\\d+|[ivx]{1,4}|[ab]))?)\\s*:?)\\s*$`, 'i');
const HEAD_CUE = new RegExp(`^\\s*[\\[(]?((?:(?:repeat|final|last)\\s+)?(?:${SEC_WORDS})(?:\\s*(?:\\d+|[ivx]{1,4}|[ab]))?)\\s*[-:–]+\\s*([^\\]\\n]{2,64})[\\])]?\\s*$`, 'i');
const BAND_CUE_WORDS = /\b(bass|drums?|keys?|piano|guitar|acoustic|electric|band|full\s*band|all\s*in|soft(?:ly)?|build(?:ing)?|quiet(?:ly)?|swell|pad|vocals?\s*only|only|instr(?:umental)?|acapella|a\s*capella|down|up|break|hold|fade|repeat|x\d|\d+x|modulate|key\s*change)\b/i;
const STANDALONE_CUE = /^\s*(?:\*{0,2}(?:full\s*band|bass\s*only|drums?\s*(?:only|in|out)|keys?\s*only|piano\s*only|guitar\s*only|acoustic\s*only|vocals?\s*only|all\s*in|build(?:\s*up)?|bring\s*it\s*down|instr(?:umental)?|repeat\s*(?:\d+x|x?\d+)|\(?\s*(?:x\s?\d+|\d+\s?x)\s*\)?)\*{0,2})\s*:?\s*$/i;
const CUE = /^\s*@(guitar|piano|keys|bass|drums|others?|all)\s*:\s*(.+)$/i;
const cap = s => String(s || '').replace(/\b[a-z]/g, x => x.toUpperCase());

export function cleanDisplayLyric(raw = '') {
  let s = String(raw || '').replace(/♯/g, '#').replace(/♭/g, 'b');
  if (!s.trim()) return '';
  if (isChordLine(s) || STANDALONE_CUE.test(s) || CUE.test(s)) return '';
  // Remove inline [Chord] annotations or multi-chord [G D] groups
  s = s.replace(/\[([^\]]+)\]/g, (m, inner) => (isChordLine(inner) ? '' : m));
  // Remove parenthesized chord-only groups like (A - Asus - A) while keeping vocal echoes like (Sa'yo)
  s = s.replace(/\(([^)]+)\)/g, (m, inner) => (isChordLine(inner) ? '' : m));
  // Strip trailing/leading unbalanced chord fragments like "May awit ( A" or "- Asus - A )"
  s = s.replace(/\(\s*([A-G][#b]?[^\s)]*(?:\s*[-–—,/]\s*[A-G][#b]?[^\s)]*)*)\s*$/, (_, inner) => (isChordLine(inner) ? '' : _));
  s = s.replace(/^\s*(?:[-–—]+\s*)?([A-G][#b]?[^\s)]*(?:\s*[-–—,/]\s*[A-G][#b]?[^\s)]*)*)\s*\)/, (_, inner) => (isChordLine(inner) ? '' : _));
  s = s.replace(/\s+/g, ' ').trim();
  if (!s || isChordLine(s) || STANDALONE_CUE.test(s)) return '';
  if (HEAD.test(s)) return '';
  return /[\p{L}]/u.test(s) ? s : '';
}

/**
 * Reads ChordPro, chords above lyrics, or a mix.
 * Gives { meta, sections: [{ name, lines: [{ segs: [{ chord, text }] } | { cue, text }] }] }
 */
export function parseChart(text) {
  const meta = {}, sections = [];
  let cur = null;
  const open = name => { cur = { name, lines: [] }; sections.push(cur); };
  const push = l => { if (!cur) open('Start'); cur.lines.push(l); };
  const lines = String(text || '').replace(/\r/g, '').replace(/\t/g, '    ').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const dir = /^\s*\{\s*([\w-]+)\s*(?::\s*(.*?))?\s*\}\s*$/.exec(line);
    if (dir) {
      const k = dir[1].toLowerCase(), v = dir[2] || '';
      const s = /^(?:start_of_|so)(verse|chorus|bridge|v|c|b)$/.exec(k);
      if (s) open(v || { v: 'Verse', c: 'Chorus', b: 'Bridge' }[s[1][0]]);
      else if (k === 'comment' || k === 'c') HEAD.test(v) ? open(cap(v.replace(/:$/, ''))) : push({ cue: 'all', text: v });
      else if (!/^(end_of_|eo)/.test(k)) meta[{ t: 'title', subtitle: 'artist', st: 'artist', bpm: 'tempo' }[k] || k] = v;
      continue;
    }
    const head = HEAD.exec(line);
    if (head && !(head[1] && isChordLine(head[1].trim()))) {
      const rawH = (head[1] || head[2]).trim();
      const splitCue = /^(.+?)\s*[:–-]\s*(.+)$/.exec(rawH);
      if (splitCue && HEAD.test(splitCue[1]) && (BAND_CUE_WORDS.test(splitCue[2]) || isChordLine(splitCue[2]))) {
        open(cap(splitCue[1].trim()));
        if (!isChordLine(splitCue[2])) push({ cue: 'all', text: cap(splitCue[2].trim().toLowerCase()) });
        else push({ segs: splitCue[2].trim().split(/\s+/).filter(t => parseChord(cleanChordTok(t))).map(t => ({ chord: cleanChordTok(t), text: '' })) });
      } else {
        open(cap(rawH));
      }
      continue;
    }
    const headCue = HEAD_CUE.exec(line);
    if (headCue && (BAND_CUE_WORDS.test(headCue[2]) || isChordLine(headCue[2]))) {
      open(cap(headCue[1].trim()));
      const right = headCue[2].trim();
      if (isChordLine(right)) {
        const chords = right.split(/\s+/).map(cleanChordTok).filter(t => parseChord(t));
        if (chords.length) push({ segs: chords.map(c => ({ chord: c, text: '' })) });
      } else {
        push({ cue: 'all', text: cap(right.toLowerCase()) });
      }
      continue;
    }
    const cue = CUE.exec(line);
    if (cue) { push({ cue: cue[1].toLowerCase().replace('keys', 'piano').replace(/^other$/, 'others'), text: cue[2] }); continue; }
    if (STANDALONE_CUE.test(line)) { push({ cue: 'all', text: cap(line.trim().toLowerCase()) }); continue; }
    if (!line.trim()) { if (cur?.lines.length && cur.lines.at(-1).segs?.length) push({ segs: [] }); continue; }
    if (/\[[^\]]+\]/.test(line) && [...line.matchAll(/\[([^\]]+)\]/g)].some(m => parseChord(m[1].trim()))) {
      const segs = [];
      let last = 0, chord = '';
      for (const m of line.matchAll(/\[([^\]]+)\]/g)) {
        const t = line.slice(last, m.index);
        if (t || chord) segs.push({ chord, text: t });
        chord = m[1].trim(); last = m.index + m[0].length;
      }
      segs.push({ chord, text: line.slice(last) });
      push({ segs });
      continue;
    }
    if (isChordLine(line)) {
      const chords = [...line.matchAll(/\S+/g)]
        .map(m => ({ at: m.index, chord: cleanChordTok(m[0]) }))
        .filter(c => parseChord(c.chord));
      const next = lines[i + 1];
      const lyric = next && next.trim() && !isChordLine(next) && !HEAD.test(next) && !HEAD_CUE.test(next) && !STANDALONE_CUE.test(next) && !CUE.test(next) && !/^\s*\{/.test(next) ? next : null;
      if (lyric == null) { push({ segs: chords.map(c => ({ chord: c.chord, text: '' })) }); continue; }
      const segs = [];
      if (chords[0].at > 0 && lyric.slice(0, chords[0].at).trim()) segs.push({ chord: '', text: lyric.slice(0, chords[0].at) });
      chords.forEach((c, j) => segs.push({ chord: c.chord, text: lyric.slice(c.at, chords[j + 1]?.at) }));
      push({ segs });
      i++;
      continue;
    }
    push({ segs: [{ chord: '', text: line }] });
  }
  for (const s of sections) while (s.lines.length && s.lines.at(-1).segs?.length === 0) s.lines.pop();
  return { meta, sections: sections.filter(s => s.lines.length || s.name !== 'Start') };
}
export const chartChords = chart => chart.sections.flatMap((s, si) => s.lines.flatMap((l, li) => (l.segs || []).flatMap((g, gi) => (parseChord(g.chord || '') ? [{ chord: g.chord, id: `${si}.${li}.${gi}` }] : []))));

export function guessKey(chart) {
  const w = Array(12).fill(0);
  const list = chartChords(chart);
  list.forEach(({ chord }, i) => {
    const n = chordNotes(chord);
    n?.intervals.slice(0, 3).forEach((x, j) => { w[mod(n.root + x)] += j ? 1 : 2; });
    if (n && (i === 0 || i === list.length - 1)) w[n.root] += 3;
  });
  return list.length ? keyFromChroma(w).key : null;
}
const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
// Krumhansl-Schmuckler: compare how much each note is used with the profile of each key.
export function keyFromChroma(chroma) {
  const corr = (a, b) => {
    const ma = a.reduce((x, y) => x + y) / 12, mb = b.reduce((x, y) => x + y) / 12;
    let n = 0, da = 0, dbb = 0;
    for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; dbb += (b[i] - mb) ** 2; }
    return n / Math.sqrt(da * dbb || 1);
  };
  const all = [];
  for (let k = 0; k < 12; k++) {
    const rot = Array.from({ length: 12 }, (_, i) => chroma[(i + k) % 12]);
    all.push({ key: KEYS[k], score: corr(rot, MAJ) }, { key: MINOR_KEYS[k], score: corr(rot, MIN) });
  }
  all.sort((a, b) => b.score - a.score);
  return { ...all[0], sure: all[0].score - all[1].score > 0.05, next: all[1].key };
}

export const youtubeId = s => /(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/.exec(s || '')?.[1] || (/^[\w-]{11}$/.test(s || '') ? s : '');
export const clock = s => { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// Spreads the chart's sections over a recording as a starting point, longer sections getting more time.
export function layoutSections(chart, duration, offset = 0) {
  const w = chart.sections.map(s => Math.max(2, s.lines.filter(l => l.segs?.length).length));
  const total = w.reduce((a, b) => a + b, 0);
  let t = offset;
  return chart.sections.map((s, i) => {
    const start = t; t += ((duration - offset) * w[i]) / total;
    return { id: `s${i}`, name: s.name, start: +start.toFixed(2), end: +t.toFixed(2), part: i };
  });
}
