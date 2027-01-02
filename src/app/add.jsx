// Adding and editing songs: auto-scanning chord directories, YouTube search, paste, files.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as M from './music.js';
import { db } from './store.js';
import { fileToChart } from './import.js';
import { cleanChart, fromCopied, readClipboard } from './paste.js';
import { Chart } from './song.jsx';
import { LANGS, addSong, createSong, day, propagateSongToSetlists, today, useAppRole } from './data.js';
import { buildChordSiteSearch, getChordDirectories } from './qol-utils.js';
import { canManageRecord, detectTopic, smartTitleCase } from './worship-utils.js';
import { Art, Choice, Field, Icon, Loading, Modal, Tabs, api, attempt, confirmBox, go, needUser, panel, prefs, store, toast, useDoc, useHistory, useList, user } from './ui.jsx';

const DRAFT = 'livingbread:adding', FILES = '.pdf,.txt,.cho,.crd,.chopro,.chordpro,.pro';
const blank = { title: '', artist: '', key: '', bpm: null, capo: 0, beats: 4, genre: '', duration: 0, artwork: '', youtube: '', chart: '' };
const plain = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\(.*?\)|[^a-z0-9]/g, '');
const googled = d => `https://www.google.com/search?q=${encodeURIComponent(`${d.title} ${d.artist} chords`.replace(/\s+/g, ' ').trim())}`;
const chordSites = (q, p) => {
  const term = (q || '').trim();
  if (!term) return [];
  return getChordDirectories(p).filter(d => d.enabled).map(d => buildChordSiteSearch(d.domain, term));
};

// What the add window starts with. It survives the phone closing the app while you're away on Google.
export const adding = store(null);
export function openAdd(start = {}) { if (!needUser()) return; adding.set(start); panel.set('add'); }
export function resumeAdd() { try { const x = JSON.parse(localStorage.getItem(DRAFT)); if (x && Date.now() - x.at < 2 * 3600e3 && x.away && user.get()) { adding.set(x); panel.set('add'); } } catch { /* nothing to pick up */ } }

const SAMPLE = `[Verse 1]
G         C
Type the words here
Em              D
With the chords on the line above

[Chorus]
C      G     D
ChordPro like [G]this works too
@drums: Notes for one player start with @drums, @bass, @guitar or @piano`;
const PARTS = ['Intro', 'Verse', 'Pre-Chorus', 'Chorus', 'Bridge', 'Interlude', 'Outro'];

// A chart box that tidies up anything pasted from a website.
function ChartBox({ value, onChange, onDetails, tools }) {
  const r = useRef();
  const hist = useHistory(value);
  const setVal = (next, immediate = false) => { hist.push(value, immediate); onChange(next); };
  const doUndo = () => { const prev = hist.undo(value); if (prev != null) onChange(prev); };
  const doRedo = () => { const next = hist.redo(value); if (next != null) onChange(next); };
  const onKeyDown = e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) doRedo(); else doUndo();
    }
  };
  const put = text => { const e = r.current, a = e.selectionStart, b = e.selectionEnd; setVal(value.slice(0, a) + text + value.slice(b), true); requestAnimationFrame(() => { e.focus(); e.selectionStart = e.selectionEnd = a + text.length; }); };
  const take = (got, e) => {
    const x = fromCopied(got), was = value;
    if (!x.chart || (x.chords < 1 && !x.dropped.length && !/\n/.test(x.chart))) return false;
    e?.preventDefault();
    const box = r.current, whole = !value.trim() || !box || (box.selectionStart === 0 && box.selectionEnd === value.length);
    if (whole) { setVal(x.chart, true); onDetails?.(x); } else put(x.chart);
    toast(x.dropped.length ? `Tidied up. Left out ${x.dropped.length} line${x.dropped.length === 1 ? '' : 's'} that didn't look like the song.` : 'Pasted and tidied up', false, () => onChange(was ? was : x.raw), was ? 'Undo' : 'Keep all');
    return true;
  };
  const section = name => { const n = (value.match(new RegExp(`^\\[${name}`, 'gmi')) || []).length, e = r.current, at = e.selectionStart, gap = at && !/\n\n$/.test(value.slice(0, at)) ? (value[at - 1] === '\n' ? '\n' : '\n\n') : ''; put(`${gap}[${name}${name === 'Verse' ? ' ' + (n + 1) : ''}]\n`); };
  return <><div class="chips" role="group" aria-label="Chord tools">{tools}
    <button type="button" onClick={doUndo} title="Undo (Ctrl+Z)"><Icon n="back" />Undo</button>
    <button type="button" onClick={doRedo} title="Redo (Ctrl+Shift+Z)"><Icon n="next" />Redo</button>
    <button type="button" onClick={attempt(async () => { const got = await readClipboard(); if (!take(got)) { if (got.text) put(got.text); else toast('There\'s nothing to paste yet. Copy the chords first.'); } })}><Icon n="copy" />Paste</button>
    <button type="button" disabled={!value.trim()} onClick={() => { const x = cleanChart(value), was = value; if (x.chart === value.trim()) return toast('These chords are already tidy.'); setVal(x.chart, true); toast('Tidied up', false, () => onChange(was)); }}><Icon n="spark" />Tidy up</button>
    {PARTS.map(p => <button type="button" key={p} onClick={() => section(p)}>{p}</button>)}</div>
    <textarea ref={r} aria-label="Words and chords" spellCheck={false} autocapitalize="off" autocorrect="off" value={value} onKeyDown={onKeyDown} onInput={e => setVal(e.target.value)} onPaste={e => take({ html: e.clipboardData.getData('text/html'), text: e.clipboardData.getData('text/plain') }, e)} placeholder={SAMPLE} /></>;
}
const Look = ({ text, songKey, words }) => { const c = useMemo(() => M.parseChart(text), [text]); return c.sections.length ? <Chart chart={c} shift={0} shownKey={songKey || M.guessKey(c) || 'C'} notation="letters" instrument="all" font={16} capo={0} lyricsOnly={words} /> : <p class="quiet">The chords appear here.</p>; };
function KeySelect({ value, chart, onChange }) { const g = useMemo(() => M.guessKey(M.parseChart(chart)), [chart]); return <select value={value} onChange={e => onChange(e.target.value)}><option value="">{g ? `Automatic (${g})` : 'Automatic'}</option>{[...M.KEYS, ...M.MINOR_KEYS].map(k => <option>{k}</option>)}</select>; }
function Tempo({ value, onChange }) {
  const taps = useRef([]), tap = () => { const t = performance.now(), a = taps.current; if (a.length && t - a.at(-1) > 2000) a.length = 0; a.push(t); if (a.length > 3) onChange(Math.round((60000 * (a.length - 1)) / (a.at(-1) - a[0]))); };
  return <div class="field"><span id="bpml">Tempo (BPM)</span><span class="row tight"><input aria-labelledby="bpml" type="number" inputMode="numeric" min="30" max="300" value={value || ''} onInput={e => onChange(e.target.value)} /><button type="button" onClick={tap}>Tap</button></span></div>;
}

function YouTubeFinder({ query, value, onChange }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [videos, setVideos] = useState([]);
  const search = async () => {
    const term = String(query || '').trim();
    if (term.length < 2) return toast('Enter a song title first.', true);
    setOpen(true);
    setBusy(true);
    try {
      const r = await api('/yt-search?q=' + encodeURIComponent(term + ' worship'));
      setVideos(r.videos || []);
    } catch (e) {
      toast(e, true);
    } finally {
      setBusy(false);
    }
  };
  return <div class="field">
    <span id="ytl">YouTube link</span>
    <span class="row tight">
      <input aria-labelledby="ytl" inputMode="url" value={value || ''} onInput={e => onChange(e.target.value)} placeholder="https://youtu.be/..." />
      <button type="button" onClick={search} disabled={busy}><Icon n="search" />{busy ? 'Finding…' : 'Detect YouTube'}</button>
    </span>
    {open && <div class="yt-pick">
      {busy ? <Loading /> : !videos.length ? <p class="quiet">No matching YouTube videos found.</p> : (
        <ul class="list">{videos.slice(0, 5).map(v => (
          <li class="item" key={v.id}>
            <span class="names"><b>{v.title}</b><span>{v.channel}{v.duration ? ` · ${v.duration}` : ''}</span></span>
            <button type="button" class={M.youtubeId(value) === v.id ? 'main' : ''} onClick={() => { onChange(v.url); setOpen(false); toast('YouTube linked'); }}>{M.youtubeId(value) === v.id ? 'Selected' : 'Select'}</button>
          </li>
        ))}</ul>
      )}
    </div>}
  </div>;
}

export function AddSong({ onClose }) {
  const u = user.use(), p = prefs.use(), appRole = useAppRole(), start = useRef(adding.get() || {}).current;
  const [q, setQ] = useState(start.q || ''), [d, setD] = useState({ ...blank, ...start.d }), [step, setStep] = useState(start.step || 'find'), [into, setInto] = useState(start.setId || ''), [chordHits, setChordHits] = useState(null), [scanning, setScanning] = useState(false), [grabbingUrl, setGrabbingUrl] = useState(''), [busy, setBusy] = useState(false), [away, setAway] = useState(!!start.away), [left, setLeft] = useState(start.left || null), [show, setShow] = useState('look'), pick = useRef(), gone = useRef(false);
  const mine = useList('songs', { order: ['updatedAt', 'desc'], limit: 400 }), sets = useList('setlists', { limit: 300 });
  const can = (sets || []).filter(s => canManageRecord(s, u, appRole) && (s.id === into || !s.date || s.date >= today())).sort((a, b) => (a.date || '9').localeCompare(b.date || '9')), target = sets?.find(s => s.id === into);
  const upd = x => setD(o => ({ ...o, ...x }));
  const same = q.trim().length > 1 ? (mine || []).filter(s => plain(s.title + s.artist).includes(plain(q)) || (plain(s.title) && plain(q).includes(plain(s.title)))).slice(0, 5) : [];
  const twin = step === 'check' && plain(d.title) && (mine || []).find(s => plain(s.title) === plain(d.title));
  const enabledDomains = useMemo(() => getChordDirectories(p).filter(x => x.enabled).map(x => x.domain), [p.chordDirectories, p.extraChordSites]);

  useEffect(() => { if (gone.current) return; try { localStorage.setItem(DRAFT, JSON.stringify({ q, d, step, setId: into, left, away, at: Date.now() })); } catch { /* storage full */ } }, [q, d, step, into, left, away]);
  useEffect(() => {
    setChordHits(null);
    if (step !== 'find' || q.trim().length < 2 || !enabledDomains.length) { setScanning(false); return; }
    let live = true; setScanning(true);
    const t = setTimeout(() => {
      api(`/chord-search?q=${encodeURIComponent(q.trim())}&domains=${encodeURIComponent(enabledDomains.join(','))}`)
        .then(r => live && setChordHits(r.results || []))
        .catch(() => live && setChordHits([]))
        .finally(() => live && setScanning(false));
    }, 450);
    return () => { live = false; clearTimeout(t); };
  }, [q, step, enabledDomains.join(',')]);
  useEffect(() => { if (start.text) { const x = fromCopied({ text: start.text }); use(x); } }, []);

  const done = () => { gone.current = true; localStorage.removeItem(DRAFT); adding.set(null); onClose(); };
  const close = async () => { if (step === 'find' || !(d.chart.trim() || d.title.trim()) || await confirmBox('Close without saving?', 'This song hasn\'t been saved yet.', 'Close')) done(); };
  const use = (x, name) => {
    if (!x.chart.trim()) return toast('There\'s nothing to paste yet. Copy the words and chords first.');
    setD(o => ({ ...o, chart: x.chart, title: (x.title && o.title && o.title === q.trim() && plain(o.title).includes(plain(x.title)) ? x.title : o.title) || x.title || name || (step === 'find' ? q.trim() : ''), artist: o.artist || x.artist || '', key: x.key || o.key || '', capo: x.capo || o.capo || 0, bpm: o.bpm || x.bpm || null }));
    setLeft({ lines: x.dropped, raw: x.raw }); setAway(false); setShow('look'); setStep('check');
  };
  const autoFill = attempt(async hit => {
    setGrabbingUrl(hit.url);
    try {
      const r = await api('/chord-fetch?url=' + encodeURIComponent(hit.url));
      const x = cleanChart(r.rawText || '');
      if (!x.chart.trim()) throw new Error('No readable chords/lyrics found on that page. Try opening it or another site.');
      use({
        ...x,
        raw: r.rawText || x.chart,
        title: r.title || x.title || hit.title,
        artist: r.artist || x.artist || hit.artist,
        key: r.key || x.key,
        capo: r.capo || x.capo,
      }, hit.title);
      toast(`Auto-filled chords from ${hit.source || hit.domain}`);
    } finally {
      setGrabbingUrl('');
    }
  });
  const paste = attempt(async () => use(fromCopied(await readClipboard())));
  const google = () => { const x = step === 'find' && !d.title ? { ...d, title: q.trim() } : d; setD(x); if (x.title) setStep('check'); setAway(true); try { localStorage.setItem(DRAFT, JSON.stringify({ q, d: x, step: x.title ? 'check' : step, setId: into, away: true, at: Date.now() })); } catch { /* fine */ } window.open(googled(x), '_blank', 'noopener'); };
  const file = attempt(async f => { if (f) { const text = await fileToChart(f); use({ ...cleanChart(text), raw: text }, f.name.replace(/\.\w+$/, '')); } });
  const existing = attempt(async s => { if (!into) { done(); return go('/songs/' + s.id); } await addSong(await db.get('setlists/' + into), s, s.trackId ? await db.get('tracks/' + s.trackId) : null); toast(`Added ${s.title}`); done(); });
  const save = async (again) => {
    if (busy) return; setBusy(true);
    try {
      const rawTitle = d.title.trim() || 'Untitled';
      const title = smartTitleCase(rawTitle);
      const rawArtist = (d.artist || '').trim();
      const artist = rawArtist ? smartTitleCase(rawArtist) : '';
      const artUrl = /^https?:\/\//.test(d.artwork || '') ? d.artwork : '';
      const topic = detectTopic({ title, tags: d.tags || [], genre: d.genre || '', chart: d.chart || '' });
      const song = { ...d, title, artist, youtube: M.youtubeId((d.youtube || '').trim()), bpm: +d.bpm || null, capo: +d.capo || 0, beats: +d.beats || 4, artwork: artUrl, topic, public: true }, id = await createSong(song);
      if (into) { await addSong(await db.get('setlists/' + into), { ...song, id }, null); }
      const msg = into ? `Added to ${target?.title || 'the setlist'}` : 'Song saved';
      if (title !== rawTitle) {
        toast(`${msg} · Titled "${title}"`, false, attempt(() => db.update('songs/' + id, { title: rawTitle, updatedAt: Date.now() })), 'Keep as typed');
      } else toast(msg);
      if (again) { setD(blank); setQ(''); setLeft(null); setAway(false); setStep('find'); setBusy(false); return; }
      done(); if (!into) go('/songs/' + id);
    } catch (e) { toast(e, true); setBusy(false); }
  };
  const picker = <input ref={pick} hidden type="file" accept={FILES} onChange={e => { const f = e.target.files[0]; e.target.value = ''; file(f); }} />;
  if (step === 'find') return <Modal title={target ? `Add to ${target.title}` : 'Add a song'} onClose={close} wide class="tall">
    <label class="searchbox"><Icon n="search" /><input autoFocus type="search" enterKeyHint="search" placeholder="Song title and artist" aria-label="Song title and artist" value={q} onInput={e => setQ(e.target.value)} /></label>
    <div class="ways"><button class="main" onClick={google}><Icon n="search" /><span><b>Search Google</b><small>Open chord results</small></span></button><button class={away ? 'main glow' : ''} onClick={paste}><Icon n="copy" /><span><b>Paste chords</b><small>From any website</small></span></button><button onClick={() => pick.current.click()}><Icon n="file" /><span><b>Open a file</b><small>PDF or text</small></span></button><button onClick={() => { upd({ title: q.trim() }); setShow('text'); setStep('check'); }}><Icon n="edit" /><span><b>Type it myself</b><small>Start empty</small></span></button></div>{picker}
    {q.trim().length > 1 && <div class="chips chord-sites" role="group" aria-label="Open chord directories">{chordSites(q, p).map(([label, url]) => <a key={label} class="btn" href={url} target="_blank" rel="noopener noreferrer" onClick={() => { setAway(true); try { localStorage.setItem(DRAFT, JSON.stringify({ q, d: { ...d, title: d.title || q.trim() }, step: 'check', setId: into, away: true, at: Date.now() })); } catch {} }}><Icon n="search" />{label}</a>)}</div>}
    {same.length > 0 && <section class="col"><h3>Already in the church library</h3><ul class="list">{same.map(s => <li class="item" key={s.id}><Art src={s.artwork} title={s.title} song={s} /><span class="names"><b>{s.title}</b><span>{s.artist || 'Unknown artist'}</span></span><button onClick={() => existing(s)}>{into ? 'Add' : 'Open'}</button></li>)}</ul></section>}
    {scanning ? <section class="col"><h3>Scanning chord directories…</h3><Loading /></section> : chordHits?.length ? <section class="col"><h3>Auto-detected chords</h3><p class="quiet">Tap Auto-fill to copy words and chords automatically into the editor.</p><ul class="list">{chordHits.map(hit => <li class="item" key={hit.url}><span class="names"><b>{hit.title}</b><span>{[hit.source || hit.domain, hit.artist, hit.rating && `★ ${hit.rating}`].filter(Boolean).join(' · ')}</span></span><a class="btn" href={hit.url} target="_blank" rel="noopener noreferrer" title="Open site">View</a><button class="main" disabled={grabbingUrl === hit.url} onClick={() => autoFill(hit)}>{grabbingUrl === hit.url ? 'Copying…' : 'Auto-fill'}</button></li>)}</ul></section> : chordHits && <p class="quiet">No auto-captured chord pages matched "{q.trim()}". Use the directory buttons above to open and copy, or edit directories in Preferences.</p>}
  </Modal>;
  return <Modal title="New song" onClose={close} wide class="tall">
    <button class="plain" onClick={() => setStep('find')}><Icon n="back" />Search again</button>
    <div class="grid2"><Field label="Title"><input value={d.title} onInput={e => upd({ title: e.target.value })} /></Field><Field label="Artist"><input value={d.artist} onInput={e => upd({ artist: e.target.value })} /></Field></div>
    {twin && <p class="hint">The team already has "{twin.title}"{twin.artist && ` by ${twin.artist}`}. <button class="plain" onClick={() => existing(twin)}>{into ? 'Add that one' : 'Open it'}</button></p>}
    {!d.chart.trim() && show !== 'text' ? <div class="getchart"><h3>{away ? 'Found chords?' : 'Now the chords'}</h3><p>{away ? 'Copy the words and chords on the website, then paste them here. Menus and ads are left out for you.' : 'Find chords on Google, copy it, and come back to paste it.'}</p>
      <div class="row">{away ? <><button class="main glow" onClick={paste}><Icon n="copy" />Paste what I copied</button><button onClick={google}><Icon n="search" />Google again</button></> : <><button class="main" onClick={google}><Icon n="search" />Search Google</button><button onClick={paste}><Icon n="copy" />Paste</button></>}<button onClick={() => pick.current.click()}><Icon n="file" />File</button><button onClick={() => setShow('text')}>Type it</button></div></div>
      : <><div class="spread row"><Choice label="Chords" value={show} onChange={setShow} items={[['look', 'Preview'], ['text', 'Edit']]} /></div>
        {left?.lines.length > 0 && <details class="hint"><summary>Tidied up. {left.lines.length} line{left.lines.length === 1 ? '' : 's'} left out.</summary><ul class="left">{left.lines.slice(0, 60).map(l => <li>{l}</li>)}</ul><button onClick={() => { upd({ chart: left.raw }); setLeft(null); }}>Put everything back</button></details>}
        {show === 'look' ? <div class="look short"><Look text={d.chart} songKey={d.key} /></div> : <div class="col write"><ChartBox value={d.chart} onChange={chart => upd({ chart })} onDetails={x => upd({ title: d.title || x.title, artist: d.artist || x.artist, key: d.key || x.key, capo: d.capo || x.capo, bpm: d.bpm || x.bpm })} /></div>}</>}
    {picker}
    <div class="grid3"><Field label="Key"><KeySelect value={d.key} chart={d.chart} onChange={key => upd({ key })} /></Field><Tempo value={d.bpm} onChange={bpm => upd({ bpm })} /><Field label="Capo"><select value={d.capo || 0} onChange={e => upd({ capo: +e.target.value })}>{Array.from({ length: 10 }, (_, i) => <option value={i}>{i || 'None'}</option>)}</select></Field></div>
    <YouTubeFinder query={`${d.title} ${d.artist}`} value={d.youtube} onChange={youtube => upd({ youtube })} />
    {can.length > 0 && <Field label="Add to a setlist"><select value={into} onChange={e => setInto(e.target.value)}><option value="">Not now</option>{can.map(s => <option value={s.id}>{s.title}, {day(s.date)}</option>)}</select></Field>}
    <footer><button disabled={busy} onClick={() => save(true)}>Save and add another</button><button class="main" disabled={busy} onClick={() => save()}>Save song</button></footer>
  </Modal>;
}

/* ---------- editing ---------- */
export function SongEdit({ song }) {
  const u = user.use(), appRole = useAppRole();
  const id = song.id, key = 'livingbread:draft:' + id, leave = () => { localStorage.removeItem(key); go('/songs/' + id, true); };
  return <Editor song={song} draft={key} title="Edit song" onClose={leave} onSave={async d => {
    const rawTitle = d.title.trim() || 'Untitled';
    const f = fields(d);
    const tags = [...new Set(String(d.tags || '').split(',').map(t => t.trim()).filter(Boolean))].slice(0, 12);
    const genre = (d.genre || '').trim();
    const topic = detectTopic({ title: f.title, tags, genre, chart: f.chart });
    const nextSong = { ...song, ...f, genre, language: d.language || '', tags, topic, public: true, updatedAt: Date.now() };
    await db.update('songs/' + id, { ...f, genre, language: d.language || '', tags, topic, public: true, updatedAt: nextSong.updatedAt });
    await propagateSongToSetlists(nextSong, {}, u, appRole).catch(() => {});
    if (f.title !== rawTitle) toast(`Song saved · Titled "${f.title}"`, false, attempt(async () => { await db.update('songs/' + id, { title: rawTitle, updatedAt: Date.now() }); await propagateSongToSetlists({ ...nextSong, title: rawTitle }, {}, u, appRole).catch(() => {}); }), 'Keep as typed');
    else toast('Song saved');
    leave();
  }} />;
}
const fields = d => {
  const raw = (d.title || '').trim() || 'Untitled';
  const rawArtist = (d.artist || '').trim();
  return { title: smartTitleCase(raw), artist: rawArtist ? smartTitleCase(rawArtist) : '', key: d.key || '', bpm: +d.bpm || null, beats: +d.beats || 4, capo: +d.capo || 0, chart: d.chart || '', youtube: M.youtubeId((d.youtube || '').trim()) };
};
// Edits the copy in a setlist, and the library song too when allowed.
export function EditItem({ set, item, onClose }) {
  const u = user.use(), appRole = useAppRole(), song = useDoc(item.songId ? 'songs/' + item.songId : null), own = song && canManageRecord(song, u, appRole), [both, setBoth] = useState(true);
  return <Editor song={item} item title={`Edit ${item.title}`} onClose={onClose} extra={own && <label class="check"><input type="checkbox" checked={both} onChange={e => setBoth(e.target.checked)} />Also update in church library</label>} onSave={async d => {
    const rawTitle = (d.title || '').trim() || 'Untitled';
    const f = fields(d), now = (await db.get('setlists/' + set.id).catch(() => null)) || set;
    const itemPatch = own && both ? { ...f, origKey: f.key || item.origKey || '' } : f;
    await putItems(now, now.items.map(x => (x.id === item.id ? { ...x, ...itemPatch } : x)), `edited ${f.title}`);
    if (own && both) {
      const topic = detectTopic({ title: f.title, tags: song.tags || [], genre: song.genre || '', chart: f.chart });
      const updatedAt = Date.now();
      await db.update('songs/' + song.id, { ...f, topic, updatedAt });
      await propagateSongToSetlists({ ...song, ...f, topic, updatedAt }, {}, u, appRole).catch(() => {});
    }
    if (f.title !== rawTitle) toast(`Saved · Titled "${f.title}"`, false, attempt(async () => { const cur = (await db.get('setlists/' + set.id).catch(() => null)) || set; await putItems(cur, cur.items.map(x => (x.id === item.id ? { ...x, title: rawTitle } : x)), `renamed ${rawTitle}`); if (own && both) { const updatedAt = Date.now(); await db.update('songs/' + song.id, { title: rawTitle, updatedAt }); await propagateSongToSetlists({ ...song, ...f, title: rawTitle, updatedAt }, {}, u, appRole).catch(() => {}); } }), 'Keep as typed');
    else toast('Saved');
    onClose();
  }} />;
}
function Editor({ song, item, draft, title, onSave, onClose, extra }) {
  const [d, setD] = useState(() => { if (draft) try { const x = JSON.parse(localStorage.getItem(draft)); if (x && x.from === song.updatedAt) return x.d; } catch { /* no draft */ } return { ...song, tags: (song.tags || []).join(', ') }; });
  const [tab, setTab] = useState(song.chart || item ? 'chart' : 'details'), [dirty, setDirty] = useState(false), [busy, setBusy] = useState(false), pdf = useRef(), phone = matchMedia('(max-width: 800px)').matches;
  const upd = x => { setD(o => ({ ...o, ...x })); setDirty(true); }, set = k => e => upd({ [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const more = x => upd({ title: d.title && d.title !== 'New song' ? d.title : x.title || d.title, artist: d.artist || x.artist || '', key: d.key || x.key || '', bpm: d.bpm || x.bpm, capo: +d.capo || x.capo });
  // Keeps a draft on this device, in case the page closes by accident.
  useEffect(() => { if (!dirty || !draft) return; const t = setTimeout(() => { try { localStorage.setItem(draft, JSON.stringify({ from: song.updatedAt, d })); } catch { /* storage full */ } }, 600); return () => clearTimeout(t); }, [d]);
  const close = async () => { if (!dirty || await confirmBox('Close without saving?', 'Your changes to this song will be lost.', 'Close')) onClose(); };
  const importFile = attempt(async f => {
    if (!f) return; const x = cleanChart(await fileToChart(f));
    if (d.chart.trim() && !await confirmBox('Replace the chart?', 'The words and chords here now will be replaced by the file.', 'Replace')) return;
    upd({ chart: x.chart }); more(x); toast('Imported. Check that the chords sit over the right words.');
  });
  const save = attempt(async e => {
    e.preventDefault();
    if ((d.youtube || '').trim() && !M.youtubeId(d.youtube.trim())) { setTab('details'); throw new Error('That YouTube link doesn\'t look right. Paste the full address of the video.'); }
    setBusy(true); try { await onSave(d); } finally { setBusy(false); }
  });
  return <Modal title={title} onClose={close} class="full"><form onSubmit={save}>
    <Tabs label="Edit" value={tab} onChange={setTab} items={[['chart', 'Chart'], phone && ['preview', 'Preview'], ['details', 'Details']]} />
    {tab === 'details' ? <div class="col">
      <div class="grid2"><Field label="Title"><input required value={d.title} onInput={set('title')} /></Field><Field label="Artist"><input value={d.artist} onInput={set('artist')} /></Field></div>
      <div class="grid3"><Field label="Key"><KeySelect value={d.key} chart={d.chart} onChange={key => upd({ key })} /></Field><Tempo value={d.bpm} onChange={bpm => upd({ bpm })} /><Field label="Beats per bar"><select value={d.beats} onChange={set('beats')}>{[2, 3, 4, 5, 6, 7].map(n => <option>{n}</option>)}</select></Field>
        <Field label="Capo"><select value={d.capo || 0} onChange={set('capo')}>{Array.from({ length: 10 }, (_, i) => <option value={i}>{i || 'None'}</option>)}</select></Field>{!item && <><Field label="Genre"><input value={d.genre} onInput={set('genre')} /></Field><Field label="Language" hint="Helps match the singing to the words."><select value={d.language} onChange={set('language')}><option value="">Not set</option>{LANGS.map(l => <option>{l}</option>)}</select></Field></>}</div>
      {!item && <Field label="Tags" hint="Separate tags with commas."><input value={d.tags} onInput={set('tags')} placeholder="opener, communion, acoustic" /></Field>}
      <YouTubeFinder query={`${d.title} ${d.artist}`} value={d.youtube} onChange={youtube => upd({ youtube })} />
    </div>
      : <div class={'editor ' + tab}><div class="col write"><ChartBox value={d.chart || ''} onChange={chart => upd({ chart })} onDetails={more} tools={<><a class="btn" target="_blank" rel="noopener" href={googled(d)}><Icon n="search" />Google</a><button type="button" onClick={() => pdf.current.click()}><Icon n="file" />File</button></>} /><input ref={pdf} hidden type="file" accept={FILES} onChange={e => { importFile(e.target.files[0]); e.target.value = ''; }} /></div>
        <div class="col look" aria-label="Preview"><Look text={d.chart || ''} songKey={d.key} /></div></div>}
    <footer>{extra}<button type="button" onClick={close}>Cancel</button><button class="main" disabled={busy}>Save</button></footer></form></Modal>;
}
