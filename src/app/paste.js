// Turns whatever was copied from a website into a clean chart. Only `htmlToText` needs a browser, the rest runs anywhere.
import { isChordLine, parseChart, parseChord, chartChords, KEYS, MINOR_KEYS } from './music.js';

const A = '\u0001', B = '\u0002'; // mark a chord that the page showed as its own piece of text
const BLOCK = /^(ADDRESS|ARTICLE|ASIDE|BLOCKQUOTE|DD|DIV|DL|DT|FIGURE|FOOTER|FORM|H[1-6]|HEADER|LI|MAIN|NAV|OL|P|PRE|SECTION|TABLE|TR|UL)$/;
const SKIP = /^(SCRIPT|STYLE|NOSCRIPT|SVG|IMG|BUTTON|SELECT|INPUT|TEXTAREA|IFRAME|VIDEO|AUDIO|TITLE|META|LINK)$/i;
const chordy = s => { const t = s.trim().replace(/♯/g, '#').replace(/♭/g, 'b'); return t.length < 13 && !!parseChord(t.replace(/^[[(]|[\])]$/g, '')); };
const isClass = (e, re) => re.test((e.getAttribute?.('class') || '') + ' ' + Object.keys(e.dataset || {}).join(' '));

export function htmlToText(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  let out = '';
  const line = () => { if (out && !out.endsWith('\n')) out += '\n'; };
  const walk = (n, keep, inline) => {
    if (n.nodeType === 3) {
      let t = n.data.replace(/\u00a0/g, ' ');
      if (!keep) { t = t.replace(/\s+/g, ' '); if (/^$|\n$/.test(out)) t = t.replace(/^ /, ''); }
      out += t; return;
    }
    if (n.nodeType !== 1 || SKIP.test(n.tagName)) return;
    if (n.tagName === 'BR') { out += '\n'; return; }
    const style = n.getAttribute('style') || '';
    if (/display:\s*none/.test(style)) return;
    const pre = n.tagName === 'PRE' || /white-space:\s*(pre|break-spaces)/.test(style) || (keep && !/white-space:\s*(normal|nowrap)/.test(style));
    const text = n.textContent, block = BLOCK.test(n.tagName) && !inline;
    if (chordy(text) && (isClass(n, /chord/i) || !block) && !/[[(]\s*$/.test(out.slice(-2))) { out += A + text.trim().replace(/^[[(]|[\])]$/g, '') + B; if (pre) out += /\s*$/.exec(text)[0]; return; }
    // Some pages stack each chord on its own piece of the line. Those pieces belong side by side.
    const kids = [...n.children], pair = kids.some(k => isClass(k, /chord/i)) && kids.some(k => isClass(k, /lyric|word|text/i));
    const cell = n.tagName === 'TD' || n.tagName === 'TH';
    if (block && !pair) line();
    n.childNodes.forEach(k => walk(k, pre, inline || pair));
    if (cell) out += ' ';
    if (block && !pair) line();
    if (/^(P|H[1-6])$/.test(n.tagName) && !inline) out += '\n';
  };
  walk(doc.body, false, false);
  return out.split('\n').map(l => {
    if (!l.includes(A)) return l;
    const rest = l.replace(/\u0001[^\u0002]*\u0002/g, '');
    return /[A-Za-z\u00c0-\uffff]/.test(rest.replace(/N\.?C\.?|x\d+/gi, '')) ? l.replace(/\u0001([^\u0002]*)\u0002/g, '[$1]') : l.replace(/[\u0001\u0002]/g, '');
  }).join('\n');
}

const NAMES = 'verse|chorus|pre-?\\s?chorus|post-?\\s?chorus|bridge|intro|introduction|outro|tag|interlude|instrumental|refrain|ending|turnaround|vamp|coda|solo|hook|breakdown|ad-?\\s?lib|koro|berso|taludtod|coro|estrofa|verso|puente|final|stanza|channel';
const HEADING = new RegExp(`^\\s*[\\[(<*_#-]*\\s*((?:(?:repeat|final|last|first|second|third)\\s+)?(?:${NAMES})(?:\\s*(?:\\d+|[ivx]{1,4}|[ab]))?(?:\\s*[-,(/]?\\s*(?:x\\s?\\d+|\\d+\\s?x)\\)?)?)\\s*[\\])>*_]*\\s*(?::|\\.|-|–)?\\s*(.*)$`, 'i');
const UI = /^(print|share|save|edit|copy|close|menu|search|home|login|log in|sign up|sign in|register|transpose|autoscroll|auto-?scroll|font( size)?|size|chords?|tabs?|lyrics|video|audio|play|pause|simplify|reset|full ?screen|dark mode|light mode|advertise?ments?|ads?|remove ads|add to (favou?rites|playlist|setlist)|favou?rites?|download( pdf)?|pdf|report( bad tab| an? (error|problem))?|show (chords|all)|hide chords|view|views?|loading\.*|[+\-−–]\s*\d?|[x×]|\d[\d.,]*[kK]?( (views|ratings|votes|comments|hits))?|#|♯|♭|guitar|piano|ukulele|capo|key|tuner|metronome|next|previous|back|more|official|version \d+|ver\.? ?\d+|english|tagalog)$/i;
const FOOT = /^(share( this| on| via)?$|share (this|on|via)\b|print( this)?$|last (updated?|edit)|rat(e|ing)( this|s?\b)|\d+ comments?|comments?|leave a (reply|comment)|related( |$)|you (may|might) also|more (songs|chords|versions|from|by)|other (songs|versions)|similar (songs|artists|chords)|copyright|©|\(c\)|all rights|ccli|privacy|terms( of| and| &)|about( us)?$|contact( us)?$|report|suggest (a )?corr|submit|log ?in|sign (up|in)|advert|follow (us|me on)|download|subscribe|powered by|top (tabs|songs|chords)|see also|strumming|tags?\s*:|categor|posted|written by|words (and|&) music|source\s*:|https?:|www\.|chords? (used|diagram)|\d+ (views|ratings))/i;
const TAB = /^\s*[eEBbGDAd]?\s*[|:]?[-|0-9hpbr/\\~xs()^. ]{8,}$/, SHAPE = /^\s*[A-G][^\s]{0,8}\s*[:=]?\s*[x0-9](?:[-\s]?(?:x|\d{1,2})){5}\s*$/i;
const nice = s => s.trim().replace(/\s+/g, ' ').toLowerCase().replace(/(^|[\s-])[a-z]/g, x => x.toUpperCase()).replace(/\b[IVX]+$/i, x => x.toUpperCase());
const keyOf = k => { const m = /^([A-G])([#b♯♭]?)\s*(m(?:in(?:or)?)?(?!aj)|major|maj)?/i.exec(k || ''); if (!m) return ''; const v = m[1].toUpperCase() + m[2].replace('♯', '#').replace('♭', 'b') + (/^m(in|$)/i.test(m[3] || '') ? 'm' : ''), same = { 'C#': 'Db', 'D#': 'Eb', Gb: 'F#', 'G#': 'Ab', 'A#': 'Bb', Dbm: 'C#m', 'D#m': 'Ebm', Gbm: 'F#m', Abm: 'G#m', 'A#m': 'Bbm' }[v] || v; return KEYS.includes(same) || MINOR_KEYS.includes(same) ? same : ''; };

/** Gives { title, artist, key, capo, bpm, chart, chords, dropped }. Dropped lines are kept so the person can check them. */
export function cleanChart(raw) {
  const got = { title: '', artist: '', key: '', capo: 0, bpm: null }, dropped = [];
  let lines = String(raw || '').replace(/\r\n?/g, '\n').replace(/[\u200b-\u200d\ufeff\u00ad]/g, '').replace(/[\u00a0\u2000-\u200a\u3000]/g, ' ').replace(/\t/g, '    ').replace(/♯/g, '#').replace(/♭/g, 'b').split('\n').map(l => l.trimEnd());
  const drop = l => { if (l.trim()) dropped.push(l.trim()); return null; };

  // Many pages leave an empty line between every two lines. Close those gaps.
  const full = lines.filter(l => l.trim()).length, single = lines.filter((l, i) => !l.trim() && lines[i - 1]?.trim() && lines[i + 1]?.trim()).length;
  if (full > 7 && single > full * 0.7) lines = lines.filter((l, i) => l.trim() || !(lines[i - 1]?.trim() && lines[i + 1]?.trim()));

  // (G)like this becomes [G]like this, when the page does it all the way through.
  const inParens = lines.join('\n').match(/\(([A-G][^()\s]{0,7})\)/g)?.filter(x => parseChord(x.slice(1, -1))).length || 0;
  if (inParens > 3 && !lines.some(l => isChordLine(l) && !/^\s*\(/.test(l))) lines = lines.map(l => l.replace(/\(([A-G][^()\s]{0,7})\)/g, (m, c) => (parseChord(c) ? `[${c}]` : m)));

  const inline = l => [...l.matchAll(/\[([^\]]+)\]/g)].some(m => parseChord(m[1].trim()));
  lines = lines.flatMap(l => {
    const t = l.trim(); if (!t) return [''];
    if (/^\{.*\}$/.test(t)) return [l];
    if (SHAPE.test(t) || (TAB.test(l) && (t.match(/-/g) || []).length > 3)) { drop(l); return []; }
    // G - D - Em or G, D, Em
    if (!isChordLine(l) && /[-–—>,]/.test(t)) { const s = t.replace(/\s*(?:->|[-–—>,])\s*/g, ' '); if (isChordLine(s) && s.split(' ').length > 1) return [s]; }
    if (isChordLine(l) || inline(l)) return [l.replace(/\[\s*([^\]]+?)\s*\]/g, '[$1]')];
    const h = HEADING.exec(l);
    if (h) {
      const rest = h[2].trim(), words = rest.replace(/\s*(?:->|[-–—>,])\s*/g, ' ').trim();
      if (!rest) return ['', `[${nice(h[1].replace(/[()]/g, ' '))}]`];
      if (isChordLine(words) || inline(rest)) return ['', `[${nice(h[1].replace(/[()]/g, ' '))}]`, words];
      if (/^\s*[\[(]/.test(l) && /^x?\d+x?[)\]]?$/i.test(rest)) return ['', `[${nice(h[1])} ${rest.replace(/[)\]]/g, '')}]`];
      if (/^(?:full\s*band|bass\s*only|drums?|keys?|piano|guitar|acoustic|soft(?:ly)?|build(?:ing)?|all\s*in|vocals?\s*only|instr)/i.test(rest)) {
        return ['', `[${nice(h[1].replace(/[()]/g, ' '))}]`, `@all: ${nice(rest.replace(/[()[\]]/g, ''))}`];
      }
    }
    return [l];
  });

  const isHead = l => /^\s*\[[^\]]+\]\s*$/.test(l) && !inline(l), music = l => isHead(l) || isChordLine(l) || inline(l);
  let from = lines.findIndex(music), to = lines.findLastIndex(l => isChordLine(l) || inline(l));
  if (from < 0) from = 0;
  if (to < 0) to = lines.findLastIndex(isHead);
  // Details can sit anywhere above the song, or on their own line inside it.
  const detail = l => {
    const t = l.trim(); let m;
    if ((m = /^(?:original\s+|song\s+)?(?:key|tono)(?:\s+of)?\s*[:=\-]?\s*([A-G][#b]?\s*(?:minor|major|min|maj|m)?)\b\.?$/i.exec(t))) { got.key ||= keyOf(m[1].replace(/\s/g, '')); return true; }
    if ((m = /^capo\s*(?:on\s*)?[:=\-]?\s*(?:fret\s*)?(\d+|no|none)/i.exec(t)) && t.length < 32) { got.capo ||= +m[1] || 0; return true; }
    if ((m = /^(?:tempo|bpm)\s*[:=\-]?\s*(\d{2,3})/i.exec(t) || /^(\d{2,3})\s*bpm$/i.exec(t)) && t.length < 32) { got.bpm ||= +m[1]; return true; }
    if ((m = /^(?:artist|singer|band|by)\s*:\s*(.+)$/i.exec(t))) { got.artist ||= m[1].trim(); return true; }
    if ((m = /^(?:song|title|song title)\s*:\s*(.+)$/i.exec(t))) { got.title ||= m[1].trim(); return true; }
    return /^(tuning|difficulty|time( signature)?|author|tabbed by|strumming( pattern)?|album)\s*:/i.test(t);
  };
  const above = lines.slice(0, from);
  for (const l of above) {
    const t = l.trim().replace(/\s*\|.*$/, ''); if (!t || detail(l)) continue;
    const m = /^(.+?)\s+(?:(?:guitar|piano|ukulele|easy)\s+)?(?:lyrics\s*(?:and|&|with)\s*)?chords?(?:\s*(?:and|&)\s*(?:lyrics|tabs?))?(?:\s*\(?ver(?:sion)?\.?\s*\d+\)?)?\s*(?:by|-|–)\s+(.+)$/i.exec(t);
    if (m && !got.title) { got.title = m[1]; got.artist ||= m[2]; }
  }
  if (!got.title) {
    const seen = above.map(l => l.trim()).filter(t => t && t.length < 80 && !UI.test(t) && !FOOT.test(t) && !detail(t));
    if (seen.length && seen.length < 7) {
      const [t, a] = seen[0].replace(/\s+(?:lyrics|chords|chords and lyrics)$/i, '').split(/\s+[-–—|]\s+/); got.title = t;
      got.artist ||= a || (/^by\s+/i.test(seen[1] || '') ? seen[1].replace(/^by\s+/i, '') : '');
    }
  }
  got.title = got.title.replace(/^["“]|["”]$/g, '').trim(); got.artist = got.artist.replace(/\s*(?:@.*|\|.*)$/, '').trim();
  if (to >= 0) above.forEach(l => { if (!/^\s*\{/.test(l)) drop(l); });

  let cut = lines.length;
  if (to >= 0) for (let i = to + 2; i < lines.length; i++) if (FOOT.test(lines[i].trim()) || UI.test(lines[i].trim()) || lines[i].length > 160) { cut = i; break; }
  lines.slice(cut).forEach(drop);
  let body = [...(to >= 0 ? above.filter(l => /^\s*\{/.test(l)) : above), ...lines.slice(from, cut)].filter(l => !l.trim() || music(l) || !(UI.test(l.trim()) || detail(l) || /^https?:\/\/\S+$/.test(l.trim())) || drop(l));
  // Take away an indent that every line shares.
  const pad = Math.min(...body.filter(l => l.trim() && !isHead(l)).map(l => /^ */.exec(l)[0].length));
  if (pad > 0 && pad < 99) body = body.map(l => (isHead(l) ? l.trim() : l.slice(pad)));
  // "Chorus" on its own later in the song means the whole chorus again.
  const parts = []; body.forEach(l => { if (isHead(l)) parts.push([l.trim()]); else (parts.at(-1) || parts[parts.push([]) - 1]).push(l); });
  const filled = p => p.slice(1).some(l => l.trim()), base = h => h.replace(/repeat\s+|[[\]]|\s*(?:x\s?\d+|\d+\s?x)/gi, '').trim().toLowerCase();
  parts.forEach((p, i) => { if (i && p[0] && /^\[/.test(p[0]) && !filled(p)) { const was = parts.slice(0, i).find(x => x[0] && base(x[0]) === base(p[0]) && filled(x)); if (was) p.push(...was.slice(1)); } });
  const chart = parts.map(p => p.join('\n').replace(/\n[ \n]*\n/g, '\n\n').replace(/^(\[[^\]\n]+\])\n+/, '$1\n').trimEnd()).filter(x => x.trim()).join('\n\n').replace(/^\n+/, '');
  const read = parseChart(chart), meta = read.meta;
  return { title: got.title || meta.title || '', artist: got.artist || meta.artist || '', key: got.key || keyOf(meta.key), capo: got.capo || +meta.capo || 0, bpm: got.bpm || +meta.tempo || null, chart, chords: chartChords(read).length, dropped };
}

/** Picks the better of the two versions a website puts on the clipboard. */
export function fromCopied({ html, text }) {
  const plain = cleanChart(text || ''), rich = html ? cleanChart(htmlToText(html)) : null;
  const best = rich && (rich.chords > plain.chords || (!plain.chart && rich.chart)) ? rich : plain;
  return { ...best, title: best.title || rich?.title || '', artist: best.artist || rich?.artist || '', raw: text || (html ? htmlToText(html) : '') };
}
export async function readClipboard() {
  if (!navigator.clipboard) throw new Error('This browser can\'t paste by itself. Hold down in the box and choose Paste.');
  try {
    if (navigator.clipboard.read) {
      const got = {};
      for (const i of await navigator.clipboard.read()) for (const [k, t] of [['html', 'text/html'], ['text', 'text/plain']]) if (i.types.includes(t)) got[k] ??= await (await i.getType(t)).text();
      if (got.html || got.text) return got;
    }
    return { text: await navigator.clipboard.readText() };
  } catch (e) { throw new Error(e.name === 'NotAllowedError' ? 'Pasting wasn\'t allowed. Hold down in the box and choose Paste instead.' : 'Nothing could be read from the clipboard. Copy the chart again.'); }
}
