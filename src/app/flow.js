// Works out arrangements, key changes and easier capos. Plain logic, no screen.
import * as M from './music.js';

/** Puts the parts of a chart in the order the band plays them. order holds part numbers, and a number can repeat. */
export function arrange(chart, order) {
  const l = (order || []).filter(i => chart.sections[i]);
  return l.length ? { ...chart, sections: l.map(i => ({ ...chart.sections[i], src: i })) } : chart;
}
/** Points a track's timing at the arranged parts. The first chorus sung matches the first chorus shown, and so on. */
export function fitTrack(track, chart, order) {
  const l = (order || []).filter(i => chart.sections[i]);
  if (!track || !l.length) return track;
  const spots = {}, seen = {}; l.forEach((src, i) => (spots[src] ??= []).push(i));
  const sections = [...(track.sections || [])].sort((a, b) => a.start - b.start).map(s => { if (s.part == null) return s; const at = spots[s.part], n = seen[s.part] = (seen[s.part] ?? -1) + 1; return { ...s, src: s.part, part: at ? at[Math.min(n, at.length - 1)] : null }; });
  const cues = (track.cues || []).flatMap(c => { const s = sections.findLast(x => c.t >= x.start - 0.3 && x.src === c.s), at = s?.part ?? spots[c.s]?.[0]; return at == null ? [] : [{ ...c, s: at }]; });
  return { ...track, sections, cues };
}

const STEP = ['the same key', 'a half step', 'a whole step', '1½ steps', '2 steps', '2½ steps', '3 steps'];
/** What it takes to go from one song straight into the next. */
export function lead(a, b) {
  if (!a.key || !b.key) return { text: 'Add both keys to see how they connect', kind: 'none' };
  const major = k => M.mod(M.keyRoot(k) + (M.isMinor(k) ? 3 : 0)), up = M.mod(major(b.key) - major(a.key)), five = M.noteName(M.mod(M.keyRoot(b.key) + 7), b.key) + '7';
  if (!up) return { text: a.key === b.key ? `Both in ${a.key}. Go straight on.` : `${a.key} and ${b.key} share the same notes. Go straight on.`, kind: 'easy' };
  const n = up > 6 ? 12 - up : up, near = up === 5 || up === 7;
  return { text: `${up > 6 ? 'Down' : 'Up'} ${STEP[n]} to ${b.key}. Play ${five} to lead in.`, kind: near || (up > 0 && up < 3) ? 'near' : 'far', chord: five };
}

const EASY = new Set(['G', 'C', 'D', 'E', 'A', 'Em', 'Am', 'Dm']);
/** The capo that turns most chords into open shapes. names are the chords as they sound. */
export function easyCapo(names, key) {
  const list = names.map(n => [n, M.parseChord(n)]).filter(x => x[1]); if (!list.length) return null;
  const at = c => { const k = M.transposeKey(key, -c), shapes = [...new Set(list.map(([n]) => M.transposeChord(n, -c, k)))]; return { capo: c, key: k, shapes, hard: shapes.filter(s => !EASY.has((/^[A-G][#b]?m?(?!aj)/.exec(s) || [''])[0])).length + c * 0.12 }; };
  const all = [0, 1, 2, 3, 4, 5, 6, 7].map(at), best = all.reduce((a, b) => (b.hard < a.hard ? b : a));
  return { ...best, saves: all[0].hard - best.hard, from: all };
}

/** Splits an arranged chart into screens of words for the projector. */
export function slides(chart, most = 4) {
  return chart.sections.flatMap((s, si) => {
    const lines = s.lines
      .map((l, li) => ({ li, text: l.cue ? '' : M.cleanDisplayLyric((l.segs || []).map(g => g.text).join('')) }))
      .filter(l => /[\p{L}]/u.test(l.text));
    const out = [];
    // An uneven split leaves one lonely line, so share the lines out evenly.
    const n = Math.ceil(lines.length / most), per = Math.ceil(lines.length / (n || 1));
    for (let i = 0; i < lines.length; i += per) out.push({ s: si, name: s.name, from: lines[i].li, lines: lines.slice(i, i + per).map(l => l.text) });
    return out;
  });
}
