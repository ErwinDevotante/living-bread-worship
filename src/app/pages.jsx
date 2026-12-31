import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as M from './music.js';
import { auth, db, drop, isLocal, newId, remove, union } from './store.js';
import { offline } from './audio/engine.js';
import { fileToChart } from './import.js';
import { ACTIONS, connectMidi, midi } from './midi.js';
import { SongView } from './song.jsx';
import { deleteTrack } from './split/page.jsx';
import { Art, Choice, Empty, Field, Icon, IconBtn, Link, Loading, Menu, Modal, Tabs, api, attempt, confirmBox, go, needUser, prefs, rating, recent, setPref, toast, useAction, useDoc, useList, user } from './ui.jsx';

const LANGS = ['English', 'Tagalog', 'Spanish', 'Portuguese', 'French', 'Korean', 'Indonesian', 'Other'];
const has = (s, q) => `${s.title} ${s.artist} ${(s.tags || []).join(' ')} ${s.genre || ''}`.toLowerCase().includes(q.toLowerCase());
const newest = l => [...l].sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
const mins = items => Math.round((items || []).reduce((a, s) => a + (s.duration || 240), 0) / 60);
const Missing = ({ what }) => <Empty title={`This ${what} isn't available`}><p>It may have been deleted, or it's private. {!user.get() && <Link to="/signin">Sign in</Link>}</p></Empty>;

function SongRow({ s, children }) {
  const r = rating(s);
  return <li class="item"><Link to={'/songs/' + s.id} class="hit"><Art src={s.artwork} title={s.title} /><span class="names"><b>{s.title}</b><span>{s.artist || 'Unknown artist'}</span></span></Link>
    <span class="facts">{s.key && <span>{s.key}</span>}{r.n > 0 && <span class="stars"><Icon n="star" fill="currentColor" />{r.avg.toFixed(1)} ({r.n})</span>}</span>{children}</li>;
}
async function createSong(data) {
  const u = user.get(), now = Date.now();
  return db.add('songs', { ownerId: u.uid, ownerName: u.name, title: '', artist: '', key: '', bpm: null, beats: 4, capo: 0, duration: 0, genre: '', language: '', tags: [], chart: '', youtube: '', artwork: '', public: false, ratings: {}, trackId: null, createdAt: now, updatedAt: now, ...data });
}

/* ---------- home ---------- */
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const until = date => { const n = Math.round((new Date(date + 'T12:00') - new Date(today() + 'T12:00')) / 864e5); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n < 7 ? new Date(date + 'T12:00').toLocaleDateString(undefined, { weekday: 'long' }) : `In ${n} days`; };
export function Home() {
  const u = user.use(), sets = useList(u && 'setlists', { where: [['memberIds', 'array-contains', u?.uid]] }), [making, setMaking] = useState(false), seen = recent.get();
  if (!u) return <div class="page welcome"><h1>Everything the worship team needs, in one place</h1><p>Chords, setlists and backing tracks for Jesus the Living Bread Church. Sign in to see this week's songs.</p><div class="row"><Link class="btn main big" to="/signin">Sign in</Link><Link class="btn big" to="/songs">Look at songs</Link></div></div>;
  if (sets === undefined) return <Loading />;
  const soon = sets.filter(s => s.date && s.date >= today()).sort((a, b) => a.date.localeCompare(b.date)), next = soon[0];
  return <div class="page home">
    {next ? <section class="service"><div><p class="when">{until(next.date)}</p><h1>{next.title}</h1><p>{day(next.date)}</p>
      {next.items?.length > 0 ? <div class="row"><button class="barley big" onClick={() => go(`/perform/${next.id}/${next.items[0].id}`)}><Icon n="play" />Start</button><button class="ghost big" onClick={() => go('/setlists/' + next.id)}>Open setlist</button></div> : <button class="barley big" onClick={() => go('/setlists/' + next.id)}>Add songs</button>}</div>
      <ol>{(next.items || []).map(i => <li key={i.id}><Link to={`/perform/${next.id}/${i.id}`}><b>{i.title}</b><span>{i.key}</span></Link></li>)}</ol></section>
      : <section class="service"><div><h1>Nothing planned yet</h1><p>Make a setlist for the next service and it will wait for you here.</p><button class="barley big" onClick={() => setMaking(true)}>Plan the next service</button></div></section>}
    {soon.length > 1 && <section><h2>Coming up</h2><ul class="list">{soon.slice(1, 4).map(s => <SetRow s={s} key={s.id} />)}</ul></section>}
    <section><div class="titlebar"><h2>Practise</h2><Link to="/songs">All songs</Link></div>{seen.length ? <ul class="tiles">{seen.map(s => <li key={s.id}><Link to={'/songs/' + s.id}><Art src={s.artwork} title={s.title} /><span class="names"><b>{s.title}</b><span>{s.artist}</span></span></Link></li>)}</ul> : <p class="quiet">Songs you open will show up here.</p>}</section>
    {making && <NewSetlist onClose={() => setMaking(false)} />}</div>;
}
/* ---------- songs ---------- */
const delSong = attempt(async s => {
  if (!await confirmBox('Delete this song?', `"${s.title}" and its backing track will be deleted. Setlists keep the chart, but not the backing track.`, 'Delete song')) return false;
  if (s.trackId) { const t = await db.get('tracks/' + s.trackId); if (t) await deleteTrack(t); }
  await db.del('songs/' + s.id); recent.drop(s.id); toast('Song deleted'); return true;
});
export function Songs() {
  const u = user.use(), [q, setQ] = useState(new URLSearchParams(location.search).get('q') || ''), [tab, setTab] = useState(u ? 'mine' : 'community'), [sort, setSort] = useState('new'), [lang, setLang] = useState(''), [tag, setTag] = useState('');
  const mine = useList(u && 'songs', { where: [['ownerId', '==', u?.uid]] }), saved = useList(u && `users/${u.uid}/saved`), shared = useList('songs', { where: [['public', '==', true]], order: ['updatedAt', 'desc'], limit: 300 });
  const [web, setWeb] = useState(null), [searching, setSearching] = useState(false);
  useEffect(() => {
    setWeb(null); if (q.trim().length < 2) return setSearching(false);
    let live = true; setSearching(true);
    const t = setTimeout(() => api('/search?q=' + encodeURIComponent(q.trim())).then(r => live && setWeb(r.songs)).catch(() => live && setWeb([])).finally(() => live && setSearching(false)), 450);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  const pools = { mine, saved, community: shared?.filter(s => s.ownerId !== u?.uid) }, all = pools[tab];
  const tags = [...new Set((all || []).flatMap(s => [...(s.tags || []), s.genre].filter(Boolean)))].sort();
  const list = (all || []).filter(s => has(s, q) && (!lang || s.language === lang) && (!tag || s.tags?.includes(tag) || s.genre === tag)).sort({ new: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0), az: (a, b) => a.title.localeCompare(b.title), rating: (a, b) => rating(b).avg - rating(a).avg || rating(b).n - rating(a).n, popular: (a, b) => rating(b).n - rating(a).n }[sort]);
  const add = attempt(async w => { if (!needUser()) return; go(`/songs/${await createSong({ title: w.title, artist: w.artist || '', genre: w.genre || '', duration: w.duration || 0, artwork: w.artwork || '' })}/edit`); });
  const n = k => { const c = pools[k]?.filter(s => has(s, q)).length; return c ? ` ${c}` : ''; };
  return <div class="page"><div class="titlebar"><h1>Songs</h1><button class="main" onClick={() => add({ title: q.trim() || 'New song' })}><Icon n="plus" />New song</button></div>
    <label class="searchbox"><Icon n="search" /><input type="search" placeholder="Search by title, artist or tag" aria-label="Search songs" value={q} onInput={e => setQ(e.target.value)} /></label>
    <div class="titlebar"><Tabs label="Which songs" value={tab} onChange={t => { setTab(t); setTag(''); }} items={[['mine', 'Yours' + n('mine'), !u], ['saved', 'Saved' + n('saved'), !u], ['community', 'Community' + n('community')]]} />
      <div class="row filters">{tags.length > 0 && <select aria-label="Tag or genre" value={tag} onChange={e => setTag(e.target.value)}><option value="">All tags</option>{tags.map(t => <option>{t}</option>)}</select>}{tab === 'community' && <select aria-label="Language" value={lang} onChange={e => setLang(e.target.value)}><option value="">All languages</option>{LANGS.map(l => <option>{l}</option>)}</select>}<select aria-label="Sort" value={sort} onChange={e => setSort(e.target.value)}><option value="new">Newest</option><option value="az">A to Z</option><option value="popular">Most rated</option><option value="rating">Top rated</option></select></div></div>
    {all === undefined ? <Loading /> : list.length ? <ul class="list">{list.slice(0, 100).map(s => <SongRow s={s} key={s.id}>{tab === 'mine' ? <Menu label={`More for ${s.title}`} items={[['edit', 'Edit', () => go(`/songs/${s.id}/edit`)], ['trash', 'Delete', () => delSong(s), true]]} /> : tab === 'saved' ? <Menu label={`More for ${s.title}`} items={[['x', 'Remove from saved', () => db.del(`users/${u.uid}/saved/${s.id}`)]]} /> : null}</SongRow>)}</ul>
      : !q && <Empty title={{ mine: 'Add your first song', saved: 'Nothing saved yet', community: 'No shared charts yet' }[tab]}><p>{{ mine: 'Search above to pull in the title and artist, or start with a blank one.', saved: 'Save a community song and it will be here.', community: 'Open one of your songs, choose Edit, and publish it to share the chart.' }[tab]}</p></Empty>}
    {q && all !== undefined && !list.length && <p class="quiet">No match in {{ mine: 'your songs', saved: 'saved songs', community: 'the community' }[tab]}.</p>}
    {q.trim().length > 1 && <section><h2>Add from the web</h2>{searching ? <Loading /> : web?.length ? <><p class="quiet">Fills in the title, artist and artwork. You add the chords.</p><ul class="list">{web.map((w, i) => <li class="item" key={i}><Art src={w.artwork} title={w.title} /><span class="names"><b>{w.title}</b><span>{w.artist}</span></span><span class="facts">{w.duration > 0 && M.clock(w.duration)}</span><button onClick={() => add(w)}>Add</button></li>)}</ul></> : <p class="quiet">Nothing found. Try adding the artist's name.</p>}</section>}
  </div>;
}
export function SongPage({ id }) {
  const u = user.use(), song = useDoc('songs/' + id), mine = !!song && song.ownerId === u?.uid;
  const track = useDoc(mine && song.trackId ? 'tracks/' + song.trackId : null), saved = useDoc(u ? `users/${u.uid}/saved/${id}` : null), [rate, setRate] = useState(false), [adding, setAdding] = useState(false);
  useEffect(() => { if (song) recent.add(song); }, [song?.title, song?.artwork]);
  if (song === undefined || (mine && song.trackId && track === undefined)) return <Loading />;
  if (!song) return <Missing what="song" />;
  const r = rating(song);
  const save = attempt(async () => { if (!needUser()) return; if (saved) return db.del(`users/${u.uid}/saved/${id}`); const { id: _, ratings, ...s } = song; await db.set(`users/${u.uid}/saved/${id}`, s); toast('Saved'); });
  const copy = attempt(async () => { if (!needUser()) return; const { id: _, ratings, ...s } = song; go('/songs/' + await createSong({ ...s, ownerId: u.uid, ownerName: u.name, public: false, trackId: null, ratings: {}, copiedFrom: id })); toast('This copy is yours to change'); });
  const download = attempt(async () => { toast('Downloading'); await offline.save(Object.values(track?.stems || {})); toast('Ready to use without internet on this device'); });
  return <><SongView song={song} track={track} canEdit={mine} onTrack={attempt(p => db.update('tracks/' + track.id, p))} onSplit={mine ? () => location.assign('/split/' + id) : null} title={song.title}
    sub={<>{song.artist || 'Unknown artist'}{r.n > 0 && <span class="stars"><Icon n="star" fill="currentColor" />{r.avg.toFixed(1)} ({r.n})</span>}</>} back={() => go('/songs')}
    action={mine ? <button class="main wide" onClick={() => setAdding(true)}><Icon n="plus" />Setlist</button> : <button class="main wide" onClick={copy}>Import</button>}
    menu={[!mine && ['plus', 'Add to a setlist', () => needUser() && setAdding(true)], mine && ['edit', 'Edit', () => go(`/songs/${id}/edit`)], mine && !track && ['music', 'Add a backing track', () => location.assign('/split/' + id)], ['save', saved ? 'Remove from saved' : 'Save', save], ['download', 'Keep for offline', download], !mine && ['star', 'Rate', () => needUser() && setRate(true)], mine && track && ['x', 'Remove backing track', attempt(async () => { if (await confirmBox('Remove the backing track?', 'It will be deleted for everyone, including from setlists.', 'Remove track')) { await db.update('songs/' + id, { trackId: null }); await deleteTrack(track); } })], mine && ['trash', 'Delete song', async () => { if (await delSong(song)) go('/songs'); }, true]].filter(Boolean)} />
    {rate && <Modal title={`Rate ${song.title}`} onClose={() => setRate(false)}><div class="rate">{[1, 2, 3, 4, 5].map(n => <button key={n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={attempt(async () => { await db.update('songs/' + id, { ['ratings.' + u.uid]: n }); setRate(false); toast('Rating saved'); })}><Icon n="star" fill={n <= (song.ratings?.[u.uid] || 0) ? 'currentColor' : 'none'} /></button>)}</div></Modal>}
    {adding && <AddToSetlist song={song} track={track} onClose={() => setAdding(false)} />}</>;
}

const SAMPLE = `[Verse 1]
G         C
Type the words here
Em              D
With the chords on the line above

[Chorus]
C      G     D
ChordPro like [G]this works too
@drums: Notes for one player start with @drums, @bass, @guitar or @piano`;

export function SongEdit({ id }) {
  const u = user.use(), song = useDoc('songs/' + id), [d, setD] = useState(null), [tags, setTags] = useState(''), pdf = useRef();
  useEffect(() => { if (song && !d) { setD(song); setTags((song.tags || []).join(', ')); } }, [song]);
  if (song === undefined || (song && !d)) return <Loading />;
  if (!song || song.ownerId !== u?.uid) return <Missing what="song" />;
  const set = k => e => setD({ ...d, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const chart = M.parseChart(d.chart), guess = M.guessKey(chart);
  const importFile = attempt(async f => {
    if (!f) return;
    const text = await fileToChart(f), { meta } = M.parseChart(text);
    setD(o => ({ ...o, chart: text, title: o.title && o.title !== 'New song' ? o.title : meta.title || o.title, artist: o.artist || meta.artist || '', key: o.key || meta.key || '', bpm: o.bpm || +meta.tempo || null }));
    toast('Imported. Check that the chords sit over the right words.');
  });
  const save = attempt(async e => {
    e.preventDefault();
    if (d.public && !song.public && !await confirmBox('Publish this chart?', 'Anyone will be able to see it, including the words. Only publish charts you wrote or have permission to share. Backing tracks always stay private.', 'Publish')) return;
    const yt = M.youtubeId(d.youtube.trim());
    if (d.youtube.trim() && !yt) throw new Error('That YouTube link doesn\'t look right. Paste the full address of the video.');
    await db.update('songs/' + id, { title: d.title.trim() || 'Untitled', artist: d.artist.trim(), key: d.key, bpm: +d.bpm || null, beats: +d.beats || 4, capo: +d.capo || 0, genre: d.genre.trim(), language: d.language, tags: [...new Set(tags.split(',').map(t => t.trim()).filter(Boolean))].slice(0, 12), chart: d.chart, youtube: yt, public: !!d.public, updatedAt: Date.now() });
    toast('Song saved'); go('/songs/' + id);
  });
  const web = encodeURIComponent(`${d.title} ${d.artist} chords`);
  return <form class="page" onSubmit={save}>
    <div class="titlebar"><h1>Edit song</h1><div class="row"><button type="button" onClick={() => go('/songs/' + id)}>Cancel</button><button class="main">Save song</button></div></div>
    <div class="editor">
      <div class="col">
        <Field label="Title"><input required value={d.title} onInput={set('title')} /></Field><Field label="Artist"><input value={d.artist} onInput={set('artist')} /></Field>
        <div class="grid3"><Field label="Key"><select value={d.key} onChange={set('key')}><option value="">{guess ? `Auto (${guess})` : 'Auto'}</option>{[...M.KEYS, ...M.MINOR_KEYS].map(k => <option>{k}</option>)}</select></Field><Field label="Tempo (BPM)"><input type="number" min="30" max="300" value={d.bpm || ''} onInput={set('bpm')} /></Field><Field label="Beats per bar"><select value={d.beats} onChange={set('beats')}>{[2, 3, 4, 5, 6, 7].map(n => <option>{n}</option>)}</select></Field></div>
        <div class="grid3"><Field label="Capo"><select value={d.capo || 0} onChange={set('capo')}>{Array.from({ length: 10 }, (_, i) => <option value={i}>{i || 'None'}</option>)}</select></Field><Field label="Genre"><input value={d.genre} onInput={set('genre')} /></Field><Field label="Language"><select value={d.language} onChange={set('language')}><option value="">Not set</option>{LANGS.map(l => <option>{l}</option>)}</select></Field></div>
        <Field label="Tags" hint="Separate tags with commas."><input value={tags} onInput={e => setTags(e.target.value)} placeholder="opener, acoustic" /></Field>
        <Field label="YouTube link"><input value={d.youtube} onInput={set('youtube')} placeholder="https://youtu.be/..." /></Field>
        <div class="row"><a class="btn" target="_blank" rel="noopener" href={`https://www.youtube.com/results?search_query=${encodeURIComponent(d.title + ' ' + d.artist)}`}>Find on YouTube</a><a class="btn" target="_blank" rel="noopener" href={`https://www.google.com/search?q=${web}`}>Find a chart</a></div>
        <label class="check"><input type="checkbox" checked={d.public} onChange={set('public')} />Publish this chart to the community</label>
      </div>
      <div class="col"><div class="row spread"><b id="cl">Chart</b><button type="button" onClick={() => pdf.current.click()}>Import PDF or text file</button><input ref={pdf} hidden type="file" accept=".pdf,.txt,.cho,.crd,.chopro,.chordpro,.pro" onChange={e => { importFile(e.target.files[0]); e.target.value = ''; }} /></div>
        <textarea aria-labelledby="cl" spellCheck={false} rows="24" value={d.chart} onInput={set('chart')} placeholder={SAMPLE} />
        <p class="quiet">{chart.sections.length ? `Found ${chart.sections.length} section${chart.sections.length > 1 ? 's' : ''}: ${chart.sections.map(s => s.name).join(', ')}.` : 'Paste chords and lyrics, or import a file.'}</p></div>
    </div></form>;
}

/* ---------- setlists ---------- */
const toItem = s => ({ id: newId(), songId: s.id, title: s.title, artist: s.artist || '', key: s.key || M.guessKey(M.parseChart(s.chart)) || '', bpm: s.bpm || null, beats: s.beats || 4, capo: s.capo || 0, duration: s.duration || 0, chart: s.chart || '', youtube: s.youtube || '', artwork: s.artwork || '', note: '' });
const log = (id, what) => { const u = user.get(); return db.add(`setlists/${id}/logs`, { uid: u.uid, name: u.name, what, at: Date.now() }); };
async function putItems(set, items, what) { await db.update('setlists/' + set.id, { items, updatedAt: Date.now() }); await log(set.id, what); }
async function addSong(set, song, track) {
  const it = toItem(song);
  await putItems(set, [...(set.items || []), it], `added ${song.title}`);
  if (track?.state === 'done') {
    const { ownerId, songId, createdAt, jobId, detail, ...t } = track;
    const old = await db.get(`setlists/${set.id}/private/tracks`);
    await db.set(`setlists/${set.id}/private/tracks`, { items: { ...(old?.items || {}), [it.id]: { ...t, key: t.key || it.key } } });
  }
}
const nextSunday = () => { const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const day = s => (s ? new Date(s + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : 'No date');
export async function createSetlist(title, date) {
  const u = user.get(), now = Date.now(), id = newId();
  await db.set('setlists/' + id, { ownerId: u.uid, ownerName: u.name, title, date, public: false, memberIds: [u.uid], members: { [u.uid]: { name: u.name, role: 'owner' } }, items: [], createdAt: now, updatedAt: now });
  await db.set(`setlists/${id}/private/invite`, { code: newId() }); await log(id, 'created this setlist');
  return id;
}
function NewSetlist({ onClose }) {
  const [t, setT] = useState(''), [d, setD] = useState(nextSunday());
  return <Modal title="New setlist" onClose={onClose}><form onSubmit={attempt(async e => { e.preventDefault(); const id = await createSetlist(t.trim() || 'Untitled setlist', d); onClose(); go('/setlists/' + id); })}><Field label="Name"><input autoFocus value={t} onInput={e => setT(e.target.value)} placeholder="Sunday morning" /></Field><Field label="Date"><input type="date" value={d} onInput={e => setD(e.target.value)} /></Field><footer><button type="button" onClick={onClose}>Cancel</button><button class="main">Create setlist</button></footer></form></Modal>;
}
function AddToSetlist({ song, track, onClose }) {
  const u = user.get(), all = useList('setlists', { where: [['memberIds', 'array-contains', u.uid]] }), l = newest((all || []).filter(s => ['owner', 'editor'].includes(s.members[u.uid]?.role)));
  return <Modal title={`Add ${song.title} to a setlist`} onClose={onClose}>{all === undefined ? <Loading /> : <ul class="list">{l.map(s => <li class="item"><span class="names"><b>{s.title}</b><span>{day(s.date)}</span></span><button onClick={attempt(async () => { await addSong(s, song, track); toast(`Added to ${s.title}`); onClose(); })}>Add</button></li>)}</ul>}
    <footer><button class="main" onClick={attempt(async () => { const id = await createSetlist(`${song.title} set`, nextSunday()); await addSong(await db.get('setlists/' + id), song, track); onClose(); go('/setlists/' + id); })}>Add to a new setlist</button></footer></Modal>;
}
const SetRow = ({ s }) => <li class="item"><Link class="hit" to={'/setlists/' + s.id}><span class="date" aria-hidden="true">{s.date ? <><b>{+s.date.slice(8)}</b><small>{new Date(s.date + 'T12:00').toLocaleDateString(undefined, { month: 'short' })}</small></> : <Icon n="list" />}</span><span class="names"><b>{s.title}</b><span>{(s.items || []).slice(0, 4).map(i => i.title).join(', ') || 'No songs yet'}</span></span></Link><span class="facts">{(s.items || []).length} songs, about {mins(s.items)} min</span></li>;
export function Setlists() {
  const u = user.use(), [tab, setTab] = useState(u ? 'mine' : 'public'), [q, setQ] = useState(''), [sort, setSort] = useState('new'), [making, setMaking] = useState(false);
  const mine = useList(u && 'setlists', { where: [['memberIds', 'array-contains', u?.uid]] }), pub = useList(tab === 'public' ? 'setlists' : null, { where: [['public', '==', true]], order: ['createdAt', 'desc'], limit: 200 });
  const all = tab === 'mine' ? mine : pub;
  const l = (all || []).filter(s => `${s.title} ${(s.items || []).map(i => i.title).join(' ')}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => (sort === 'az' ? a.title.localeCompare(b.title) : (b.createdAt - a.createdAt) * (sort === 'new' ? 1 : -1)));
  return <div class="page"><div class="titlebar"><h1>Setlists</h1><button class="main" onClick={() => needUser() && setMaking(true)}><Icon n="plus" />New setlist</button></div>
    <Tabs label="Setlists" value={tab} onChange={setTab} items={[['mine', 'Yours', !u], ['public', 'Public']]} />
    <div class="row"><label class="searchbox grow"><Icon n="search" /><input type="search" aria-label="Search setlists or songs" placeholder="Search setlists or songs" value={q} onInput={e => setQ(e.target.value)} /></label><Choice label="Sort" value={sort} onChange={setSort} items={[['new', 'By date'], ['old', 'Oldest'], ['az', 'A to Z']]} /></div>
    {all === undefined ? <Loading /> : !l.length ? <Empty title={q ? 'No setlists match' : 'No setlists yet'}><p>{!q && 'Make one for the next service, then add songs to it.'}</p></Empty> : tab === 'mine' && sort === 'new' && !q
      ? <>{[['Coming up', l.filter(s => s.date >= today()).sort((a, b) => a.date.localeCompare(b.date))], ['Past', l.filter(s => !(s.date >= today())).sort((a, b) => (b.date || '').localeCompare(a.date || ''))]].map(([t, x]) => x.length > 0 && <section key={t}><h2>{t}</h2><ul class="list">{x.map(s => <SetRow s={s} key={s.id} />)}</ul></section>)}</>
      : <ul class="list">{l.map(s => <SetRow s={s} key={s.id} />)}</ul>}
    {making && <NewSetlist onClose={() => setMaking(false)} />}</div>;
}
function PickSongs({ set, onClose }) {
  const u = user.get(), [q, setQ] = useState(''), mine = useList('songs', { where: [['ownerId', '==', u.uid]] }), saved = useList(`users/${u.uid}/saved`);
  const l = [...(mine || []), ...(saved || [])].filter(s => has(s, q));
  return <Modal title="Add songs" onClose={onClose} wide><label class="searchbox"><Icon n="search" /><input type="search" aria-label="Search your library" placeholder="Search your library" value={q} onInput={e => setQ(e.target.value)} /></label>
    {l.length ? <ul class="list">{l.map(s => <li class="item" key={s.id}><Art src={s.artwork} title={s.title} /><span class="names"><b>{s.title}</b><span>{s.artist}</span></span><button onClick={attempt(async () => { const now = await db.get('setlists/' + set.id); await addSong(now, s, s.trackId && s.ownerId === u.uid ? await db.get('tracks/' + s.trackId) : null); toast(`Added ${s.title}`); })}>Add</button></li>)}</ul> : <Empty title="No songs match"><p>Create the song first on the Songs page.</p></Empty>}</Modal>;
}
const Invite = ({ kind, id }) => {
  const inv = useDoc(`${kind}/${id}/private/invite`); if (!inv) return null;
  const url = `${location.origin}/join/${kind}/${id}/${inv.code}`;
  return <Field label="Invite link" hint={isLocal ? 'Invites start working once Firebase is set up.' : 'Anyone signed in with this link can join as a member.'}><span class="row tight"><input readOnly value={url} onFocus={e => e.target.select()} /><button onClick={attempt(async () => { await navigator.clipboard.writeText(url); toast('Link copied'); })}><Icon n="link" />Copy</button></span></Field>;
};
export function SetlistPage({ id }) {
  const u = user.use(), set = useDoc('setlists/' + id), role = set?.members?.[u?.uid]?.role, editor = role === 'owner' || role === 'editor';
  const tracks = useDoc(role ? `setlists/${id}/private/tracks` : null), live = useDoc(role ? 'live/' + id : null), logs = useList(role ? `setlists/${id}/logs` : null, { order: ['at', 'desc'], limit: 100 }), teams = useList(role === 'owner' ? 'teams' : null, { where: [['memberIds', 'array-contains', u?.uid]] });
  const [tab, setTab] = useState('songs'), [q, setQ] = useState(''), [pick, setPick] = useState(false), [note, setNote] = useState(null), drag = useRef(null);
  if (set === undefined) return <Loading />;
  if (!set) return <Missing what="setlist" />;
  const items = set.items || [], shown = items.filter(i => has(i, q));
  const move = attempt((from, to) => { if (from == null || from === to || to < 0 || to >= items.length) return; const l = [...items], [x] = l.splice(from, 1); l.splice(to, 0, x); return putItems(set, l, `moved ${x.title} to number ${to + 1}`); });
  const del = attempt(async it => { await putItems(set, items.filter(x => x.id !== it.id), `removed ${it.title}`); if (tracks?.items?.[it.id]) { const { [it.id]: _, ...rest } = tracks.items; await db.set(`setlists/${id}/private/tracks`, { items: rest }); } });
  const isLive = live?.active && Date.now() - live.stamp < 6 * 3600e3;
  const download = attempt(async () => { toast('Downloading the setlist'); await offline.save(Object.values(tracks?.items || {}).flatMap(t => Object.values(t.stems || {}))); toast('Ready to use offline on this device'); });
  return <div class="page"><div class="titlebar"><div><button class="plain" onClick={() => go('/setlists')}><Icon n="back" />Setlists</button><h1>{set.title}</h1><p class="quiet">{day(set.date)}. {items.length} songs, about {mins(items)} min. By {set.ownerName}.</p></div>
    <div class="row">{role && <IconBtn n="download" label="Download for offline" onClick={download} />}{items.length > 0 && <button class={'main big' + (isLive ? ' islive' : '')} onClick={() => go(`/perform/${id}/${(isLive && live.itemId) || items[0].id}`)}><Icon n="play" />{isLive ? `Join ${live.name}, live now` : 'Start'}</button>}</div></div>
    <Tabs label="Setlist" value={tab} onChange={setTab} items={[['songs', 'Songs'], ['members', 'Members', !role], ['settings', 'Settings', !editor], ['logs', 'Edit logs', !role]]} />
    {tab === 'songs' && <>
      <div class="row"><label class="searchbox grow"><Icon n="search" /><input type="search" aria-label="Search this setlist" placeholder="Search this setlist" value={q} onInput={e => setQ(e.target.value)} /></label>{editor && <button onClick={() => setPick(true)}><Icon n="plus" />Add songs</button>}</div>
      {shown.length ? <ol class="list numbered">{shown.map(it => { const i = items.indexOf(it); return <li class="item" key={it.id} draggable={editor && !q} onDragStart={() => { drag.current = i; }} onDragOver={e => e.preventDefault()} onDrop={() => { move(drag.current, i); drag.current = null; }}>
        {editor && !q && <span class="handle" aria-hidden="true"><Icon n="drag" /></span>}<span class="n">{i + 1}</span><Link class="hit" to={`/perform/${id}/${it.id}`}><Art src={it.artwork} title={it.title} /><span class="names"><b>{it.title}</b><span>{it.artist}{it.note && `. ${it.note}`}</span></span></Link>
        <span class="facts">{tracks?.items?.[it.id] && <span class="tag">Track</span>}</span>
        {editor ? <><select aria-label={`Key for ${it.title}`} value={it.key} onChange={attempt(e => { const k = e.target.value, by = it.key ? M.semitonesBetween(it.key, k) : 0; return putItems(set, items.map(x => (x.id === it.id ? { ...x, key: k, chart: transposeText(x.chart, by, k) } : x)), `changed ${it.title} to ${k}`); })}>{!it.key && <option value="">Key</option>}{(M.isMinor(it.key) ? M.MINOR_KEYS : M.KEYS).map(k => <option>{k}</option>)}</select>
          <Menu label={`More for ${it.title}`} items={[['edit', it.note ? 'Change note' : 'Add a note', () => setNote(it)], ['up', 'Move up', () => move(i, i - 1), false, i === 0], ['down', 'Move down', () => move(i, i + 1), false, i === items.length - 1], ['trash', 'Remove', () => del(it), true]]} /></> : <span class="facts">{it.key}</span>}</li>; })}</ol> : <Empty title={q ? 'No songs match' : 'This setlist is empty'}>{editor && !q && <button class="main" onClick={() => setPick(true)}>Add songs</button>}</Empty>}
    </>}
    {tab === 'members' && <>{role === 'owner' && <Invite kind="setlists" id={id} />}
      {role === 'owner' && teams?.length > 0 && <Field label="Add a whole team"><select value="" onChange={attempt(async e => { const t = teams.find(x => x.id === e.target.value); if (!t) return; const members = { ...set.members }; for (const m of t.memberIds) members[m] ??= { name: t.members[m]?.name || 'Member', role: 'member' }; await db.update('setlists/' + id, { members, memberIds: Object.keys(members) }); await log(id, `added everyone in ${t.name}`); await db.add(`teams/${t.id}/events`, { uid: u.uid, name: u.name, what: `shared the setlist ${set.title}`, link: '/setlists/' + id, at: Date.now() }); toast(`Added ${t.name}`); })}><option value="">Choose a team</option>{teams.map(t => <option value={t.id}>{t.name}</option>)}</select></Field>}
      <Members doc={set} path={'setlists/' + id} roles /></>}
    {tab === 'settings' && <SetlistSettings set={set} role={role} />}
    {tab === 'logs' && (logs?.length ? <ul class="log">{logs.map(l => <li key={l.id}><b>{l.name}</b> {l.what}<time>{new Date(l.at).toLocaleString()}</time></li>)}</ul> : <Empty title="No changes yet" />)}
    {pick && <PickSongs set={set} onClose={() => setPick(false)} />}
    {note && <NoteBox it={note} onClose={() => setNote(null)} onSave={t => putItems(set, items.map(x => (x.id === note.id ? { ...x, note: t } : x)), `changed the note on ${note.title}`)} />}
  </div>;
}
// Rewrites a chart in a new key, keeping its layout.
export function transposeText(text, by, key) {
  if (!by) return text;
  return text.split('\n').map(l => {
    if (M.isChordLine(l) && !/^\s*\[[^\]]+\]\s*$/.test(l)) { let owed = 0; return l.replace(/(\S+)(\s*)/g, (_, c, sp) => { const t = c.replace(/[A-G][#b]?[^\s|()[\]]*/g, x => M.transposeChord(x, by, key)); owed += t.length - c.length; if (!sp) return t; const n = Math.max(1, sp.length - owed); owed -= sp.length - n; return t + ' '.repeat(n); }); }
    return l.replace(/\[([^\]]+)\]/g, (m, c) => (M.parseChord(c.trim()) ? `[${M.transposeChord(c.trim(), by, key)}]` : m)).replace(/^(\s*\{key:\s*).*(\})/, `$1${key}$2`);
  }).join('\n');
}
function NoteBox({ it, onSave, onClose }) { const [t, setT] = useState(it.note || ''); return <Modal title={`Note for ${it.title}`} onClose={onClose}><Field label="Note" hint="Shown above the chart when performing."><textarea rows="3" value={t} onInput={e => setT(e.target.value)} /></Field><footer><button onClick={onClose}>Cancel</button><button class="main" onClick={attempt(async () => { await onSave(t.trim()); onClose(); })}>Save note</button></footer></Modal>; }
function SetlistSettings({ set, role }) {
  const [t, setT] = useState(set.title), [d, setD] = useState(set.date || ''), p = 'setlists/' + set.id;
  return <><form class="narrow" onSubmit={attempt(async e => { e.preventDefault(); await db.update(p, { title: t.trim() || 'Untitled setlist', date: d, updatedAt: Date.now() }); await log(set.id, 'changed the name or date'); toast('Setlist saved'); })}><Field label="Name"><input value={t} onInput={e => setT(e.target.value)} /></Field><Field label="Date"><input type="date" value={d} onInput={e => setD(e.target.value)} /></Field><button class="main">Save setlist</button></form>
    {role === 'owner' && <div class="narrow"><label class="check"><input type="checkbox" checked={set.public} onChange={attempt(async e => { const on = e.target.checked; if (on && !await confirmBox('Make this setlist public?', 'Anyone will be able to see the songs and charts, including the words. Only do this if you wrote them or have permission to share them. Backing tracks stay private.', 'Make public')) { e.target.checked = false; return; } await db.update(p, { public: on }); await log(set.id, on ? 'made this public' : 'made this private'); })} />Public</label>
      <button class="danger" onClick={attempt(async () => { if (await confirmBox('Delete this setlist?', `"${set.title}" will be deleted for everyone in it.`, 'Delete setlist')) { await db.del(`${p}/private/tracks`); await db.del(`${p}/private/invite`); await db.del('live/' + set.id); await db.del(p); go('/setlists'); toast('Setlist deleted'); } })}>Delete setlist</button></div>}</>;
}
function Members({ doc, path, roles }) {
  const u = user.use(), boss = doc.ownerId === u?.uid;
  const kick = attempt(async (m, name) => { if (!await confirmBox(m === u.uid ? 'Leave?' : `Remove ${name}?`, m === u.uid ? 'You\'ll need a new invite to come back.' : 'They\'ll lose access right away.', m === u.uid ? 'Leave' : 'Remove')) return; if (m === u.uid) go(roles ? '/setlists' : '/band'); await db.update(path, { memberIds: remove(m), ['members.' + m]: drop() }); if (boss) await db.del(`${path}/joins/${m}`); });
  return <ul class="list">{doc.memberIds.map(m => { const x = doc.members[m] || {}; return <li class="item" key={m}><Art title={x.name} /><span class="names"><b>{x.name}{m === u?.uid && ' (you)'}</b></span>{boss && roles && m !== doc.ownerId ? <select aria-label={`Role for ${x.name}`} value={x.role} onChange={attempt(e => db.update(path, { [`members.${m}.role`]: e.target.value }))}><option value="member">Can view</option><option value="editor">Can edit and lead</option></select> : <span class="facts">{x.role === 'owner' ? 'Owner' : x.role === 'editor' ? 'Can edit and lead' : 'Member'}</span>}{((boss && m !== doc.ownerId) || (!boss && m === u?.uid)) && <button onClick={() => kick(m, x.name)}>{m === u?.uid ? 'Leave' : 'Remove'}</button>}</li>; })}</ul>;
}

/* ---------- perform and live ---------- */
const session = sessionStorage.livingbreadSession ??= newId();
export function Perform({ id, itemId }) {
  const u = user.use(), set = useDoc('setlists/' + id), role = set?.members?.[u?.uid]?.role, editor = role === 'owner' || role === 'editor';
  const tracks = useDoc(role ? `setlists/${id}/private/tracks` : null), live = useDoc(role ? 'live/' + id : null), [away, setAway] = useState(false);
  const on = live?.active && Date.now() - live.stamp < 6 * 3600e3, leading = on && live.session === session, following = on && !leading && !away;
  const items = set?.items || [], i = Math.max(0, items.findIndex(x => x.id === itemId)), it = items[i], last = useRef({});
  const send = useRef(); send.current = attempt(p => { last.current = { ...last.current, ...p }; return db.set('live/' + id, { active: true, session, uid: u.uid, name: u.name, itemId: it.id, ...last.current, stamp: Date.now() }); });
  const open = n => items[n] && go(`/perform/${id}/${items[n].id}`);
  useAction({ nextSong: () => open(i + 1), prevSong: () => open(i - 1) });
  useEffect(() => { if (following && live.itemId !== itemId && items.some(x => x.id === live.itemId)) go(`/perform/${id}/${live.itemId}`, true); }, [following, live?.itemId]);
  useEffect(() => { if (leading) send.current({ section: 0 }); }, [itemId]);
  useEffect(() => { let l; const f = async () => { try { l = await navigator.wakeLock?.request('screen'); } catch { /* not allowed */ } }; const v = () => document.visibilityState === 'visible' && f(); f(); document.addEventListener('visibilitychange', v); return () => { l?.release(); document.removeEventListener('visibilitychange', v); }; }, []);
  if (set === undefined) return <Loading />;
  if (!set) return <Missing what="setlist" />;
  if (!it) return <Empty title="This setlist is empty" />;
  const stop = attempt(() => db.update('live/' + id, { active: false }));
  const onTrack = attempt(async p => { const t = tracks?.items?.[it.id]; if (t) await db.update(`setlists/${id}/private/tracks`, { ['items.' + it.id]: { ...t, ...p } }); });
  const t = tracks?.items?.[it.id];
  return <><nav class={'setbar' + (on ? ' on' : '') + (following ? ' following' : '')} aria-label="Setlist"><IconBtn n="x" label="Leave" onClick={() => go('/setlists/' + id)} />
    <div class="pick"><IconBtn n="back" label="Previous song" disabled={i === 0 || following} onClick={() => open(i - 1)} /><select aria-label="Song" value={it.id} disabled={following} onChange={e => go(`/perform/${id}/${e.target.value}`)}>{items.map((x, n) => <option value={x.id}>{n + 1}. {x.title}</option>)}</select><IconBtn n="next" label="Next song" disabled={i === items.length - 1 || following} onClick={() => open(i + 1)} /></div>
    <div class="row">{leading ? <><b class="livedot">You're leading</b><button onClick={stop}>Stop</button></> : on ? <><b class="livedot">{away ? `${live.name} is leading` : `Following ${live.name}`}</b><button onClick={() => setAway(!away)}>{away ? 'Follow' : 'Look around'}</button>{editor && <button onClick={() => send.current({ section: 0 })}>Lead instead</button>}</> : editor && <button class="main" onClick={() => { setAway(false); send.current({ section: 0 }); }}><Icon n="live" />Lead the band</button>}</div></nav>
    <SongView key={it.id} song={it} track={t} canEdit={editor && !!t} onTrack={onTrack} note={it.note} title={it.title} sub={[it.artist, it.bpm && `${it.bpm} BPM`].filter(Boolean).join(', ')}
      next={items[i + 1] && !following ? { title: items[i + 1].title, go: () => open(i + 1) } : null}
      live={{ leading, publish: leading ? p => { if (JSON.stringify(p) !== JSON.stringify(last.current)) send.current(p); } : null, at: following && live.itemId === it.id ? live : null }} /></>;
}

/* ---------- teams, messages, activity ---------- */
export function Band({ id, tab = 'messages' }) {
  const u = user.use(), teams = useList('teams', { where: [['memberIds', 'array-contains', u.uid]] }), [name, setName] = useState(''), [adding, setAdding] = useState(false);
  const make = attempt(async e => { e.preventDefault(); if (!name.trim()) return; const id = newId(); await db.set('teams/' + id, { ownerId: u.uid, name: name.trim(), memberIds: [u.uid], members: { [u.uid]: { name: u.name, role: 'owner' } }, createdAt: Date.now() }); await db.set(`teams/${id}/private/invite`, { code: newId() }); await db.add(`teams/${id}/events`, { uid: u.uid, name: u.name, what: 'started the team', at: Date.now() }); setAdding(false); setName(''); go(`/band/${id}/people`); });
  if (teams === undefined) return <Loading />;
  const form = <form class="row" onSubmit={make}><input class="grow" aria-label="Team name" placeholder="Sunday worship team" value={name} onInput={e => setName(e.target.value)} /><button class="main">Create team</button></form>;
  if (!teams.length) return <div class="page narrow"><h1>Band</h1><p>Make a team to message everyone at once and share setlists in one step.</p>{form}</div>;
  const t = teams.find(x => x.id === id) || teams[0];
  return <div class="page"><div class="titlebar"><h1>{teams.length > 1 ? <select class="teampick" aria-label="Team" value={t.id} onChange={e => go(`/band/${e.target.value}/${tab}`)}>{teams.map(x => <option value={x.id}>{x.name}</option>)}</select> : t.name}</h1><button onClick={() => setAdding(true)}><Icon n="plus" />New team</button></div>
    <Tabs label="Band" value={tab} onChange={x => go(`/band/${t.id}/${x}`)} items={[['messages', 'Messages'], ['people', 'People'], ['timeline', 'Timeline']]} />
    {tab === 'people' ? <TeamPeople t={t} key={t.id} /> : tab === 'timeline' ? <Timeline teams={teams} /> : <Messages cur={t.id} key={t.id} />}
    {adding && <Modal title="New team" onClose={() => setAdding(false)}>{form}</Modal>}</div>;
}
function TeamPeople({ t }) {
  const u = user.use();
  return <><Invite kind="teams" id={t.id} /><Members doc={t} path={'teams/' + t.id} />
    {t.ownerId === u.uid && <button class="danger" onClick={attempt(async () => { if (await confirmBox('Delete this team?', `${t.name} and its messages will no longer be available to anyone.`, 'Delete team')) { await db.del(`teams/${t.id}/private/invite`); await db.del('teams/' + t.id); go('/band'); } })}>Delete team</button>}</>;
}
const Events = ({ list }) => list?.length ? <ul class="log">{list.map(e => <li key={e.id}><b>{e.name}</b> {e.link ? <Link to={e.link}>{e.what}</Link> : e.what}{e.team && ` in ${e.team}`}<time>{new Date(e.at).toLocaleString()}</time></li>)}</ul> : <p class="quiet">Nothing has happened yet.</p>;
function Timeline({ teams }) {
  const [ev, setEv] = useState({}), ids = teams.map(t => t.id).join();
  useEffect(() => { const off = teams.map(t => db.watchList(`teams/${t.id}/events`, { order: ['at', 'desc'], limit: 30 }, l => setEv(o => ({ ...o, [t.id]: l.map(e => ({ ...e, team: teams.length > 1 ? t.name : '' })) })))); return () => off.forEach(f => f()); }, [ids]);
  return <Events list={Object.entries(ev).filter(([k]) => ids.includes(k)).flatMap(([, l]) => l).sort((a, b) => b.at - a.at)} />;
}
function Messages({ cur }) {
  const u = user.use(), msgs = useList(`teams/${cur}/messages`, { order: ['at', 'desc'], limit: 200 }), [t, setT] = useState(''), box = useRef();
  useEffect(() => { if (box.current) box.current.scrollTop = 1e9; }, [msgs?.length]);
  return <div class="chat"><div class="msgs" role="log" ref={box}>{[...(msgs || [])].reverse().map(m => <div key={m.id} class={m.uid === u.uid ? 'msg me' : 'msg'}>{m.uid !== u.uid && <b>{m.name}</b>}<p>{m.text}</p><time>{new Date(m.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>{m.uid === u.uid && <IconBtn n="trash" label="Delete message" onClick={() => db.del(`teams/${cur}/messages/${m.id}`)} />}</div>)}{msgs && !msgs.length && <p class="quiet">No messages yet. Say hello.</p>}</div>
    <form class="row" onSubmit={attempt(async e => { e.preventDefault(); const text = t.trim(); if (!text) return; setT(''); await db.add(`teams/${cur}/messages`, { uid: u.uid, name: u.name, text: text.slice(0, 4000), at: Date.now() }); })}><input class="grow" aria-label="Message" placeholder="Write a message" value={t} onInput={e => setT(e.target.value)} /><button class="main">Send</button></form></div>;
}
export function Join({ kind, id, code }) {
  const u = user.use(), [err, setErr] = useState('');
  const ok = ['setlists', 'teams'].includes(kind);
  const join = async () => {
    const already = await db.get(`${kind}/${id}`).catch(() => null);
    if (!already?.memberIds?.includes(u.uid)) {
      await db.set(`${kind}/${id}/joins/${u.uid}`, { code, at: Date.now() });
      await db.update(`${kind}/${id}`, { memberIds: union(u.uid), ['members.' + u.uid]: { name: u.name, role: 'member' } });
    }
    go(kind === 'teams' ? `/band/${id}` : `/setlists/${id}`, true);
  };
  if (!ok) return <Missing what="invite" />;
  return <div class="page narrow"><h1>Join this {kind === 'teams' ? 'team' : 'setlist'}</h1><p>You'll join as {u.name}.</p>{err && <p class="bad">{err}</p>}<button class="main" onClick={() => join().catch(e => { console.error(e); setErr('This invite no longer works. Ask for a new link.'); })}>Join</button></div>;
}

/* ---------- account and tools ---------- */
export function Settings() {
  const u = user.use(), p = prefs.use(), [name, setName] = useState(u?.name || ''), [use, setUse] = useState(null);
  useEffect(() => { setName(u?.name || ''); if (u) api('/usage').then(setUse).catch(() => {}); }, [u?.uid]);
  return <div class="page narrow"><h1>Preferences</h1>
    {u ? <section class="card"><h2>You</h2><form class="row" onSubmit={attempt(async e => { e.preventDefault(); await auth.rename(name.trim() || 'Someone'); toast('Name saved'); })}><input class="grow" aria-label="Your name" value={name} onInput={e => setName(e.target.value)} /><button>Save name</button></form>{!isLocal && <button onClick={attempt(async () => { await auth.signOut(); go('/'); })}>Sign out</button>}</section> : <Link class="btn main" to="/signin">Sign in</Link>}
    <section class="card"><h2>Screen</h2><div class="field"><span>Appearance</span><Choice label="Appearance" value={p.theme} onChange={theme => setPref({ theme })} items={[['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']]} /></div></section>
    <section class="card"><h2>Click and playback</h2><div class="field"><span>Count-in</span><Choice label="Count-in" value={p.countIn} onChange={countIn => setPref({ countIn })} items={[[0, 'Off'], [1, '1 bar'], [2, '2 bars']]} /></div><label class="field"><span>Click volume</span><input type="range" min="0" max="1" step="0.05" value={p.clickVolume} onInput={e => setPref({ clickVolume: +e.target.value })} /></label>
      <label class="switch"><input type="checkbox" checked={p.split} onChange={e => setPref({ split: e.target.checked })} /><span><b>Click on the left, music on the right</b><small>Send the click to the drummer and the track to the speakers with one cable.</small></span></label>
      <label class="switch"><input type="checkbox" checked={p.mono} onChange={e => setPref({ mono: e.target.checked })} /><span><b>Light playback</b><small>Uses half the memory. Best left on for phones.</small></span></label>
      <div class="field"><span>Hear the chords: beats on each</span><Choice label="Beats" value={p.chordBeats} onChange={chordBeats => setPref({ chordBeats })} items={[[1, '1'], [2, '2'], [4, '4']]} /></div></section>
    <section class="card"><h2>Pedals and controllers</h2><p>Page-turn pedals work without setup. MIDI pedals can control songs, sections and mutes.</p><button onClick={() => go('/midi')}>Set up MIDI</button></section>
    <section class="card"><h2>Storage</h2>{use && <><p>The band has used {Math.round(use.used / 1e6)} MB of {Math.round(use.limit / 1e6)} MB for shared backing tracks. It's free, and stops when full.</p><progress value={use.used / use.limit} aria-label="Storage used" /></>}<button onClick={attempt(async () => { await offline.clear(); toast('Downloads removed'); })}>Remove downloads from this device</button><button onClick={attempt(async () => { await caches.delete('livingbread-model'); toast('Splitter removed. It downloads again when you need it.'); })}>Remove the splitter from this device</button></section>
  </div>;
}
export function MidiPage() {
  const m = midi.use(), p = prefs.use();
  return <div class="page narrow"><button class="plain" onClick={() => go('/settings')}><Icon n="back" />Preferences</button><h1>MIDI controller</h1><p>Control songs with a MIDI pedalboard or keyboard. Bluetooth page-turn pedals work without any setup.</p>
    {m.state === 'unsupported' ? <p class="bad">This browser can't use MIDI. Use Chrome or Edge on a computer or Android. Safari on iPhone and iPad doesn't support it.</p> : m.state === 'denied' ? <p class="bad">MIDI access was blocked. Allow it in the browser's site settings, then reload.</p>
      : m.state === 'on' ? <p>{m.inputs.length ? `Connected: ${m.inputs.join(', ')}.` : 'No controllers found. Plug one in and it will appear here.'} {m.last && `Last message: ${m.last}.`}</p> : <button class="main" onClick={connectMidi}>Connect MIDI</button>}
    <ul class="list">{ACTIONS.map(([id, name]) => { const keys = Object.entries(p.midi).filter(([, a]) => a === id).map(([k]) => k); return <li class="item" key={id}><span class="names"><b>{name}</b><span>{keys.join(', ') || 'Not set'}</span></span><button aria-pressed={m.learning === id} disabled={m.state !== 'on'} onClick={() => midi.set(o => ({ ...o, learning: o.learning === id ? null : id }))}>{m.learning === id ? 'Press a pedal' : 'Assign'}</button>{keys.length > 0 && <IconBtn n="x" label={`Clear ${name}`} onClick={() => setPref({ midi: Object.fromEntries(Object.entries(p.midi).filter(([, a]) => a !== id)) })} />}</li>; })}</ul>
    <h2>Keyboard and page-turn pedals</h2><dl class="keys">{[['Space', 'Play or pause'], ['Page Down', 'Next section'], ['Page Up', 'Previous section'], ['Right arrow', 'Next song'], ['Left arrow', 'Previous song'], ['L', 'Loop'], ['M', 'Click'], ['Home', 'Back to the start']].map(([k, v]) => <><dt>{k}</dt><dd>{v}</dd></>)}</dl></div>;
}
export function SignIn({ back }) {
  const u = user.use(), [mode, setMode] = useState('in'), [f, setF] = useState({ name: '', email: '', pw: '' }), [err, setErr] = useState(''), up = k => e => setF({ ...f, [k]: e.target.value });
  useEffect(() => { if (u && !back) go('/', true); }, [u]);
  const run = p => p.catch(e => setErr(e.message));
  return <div class="page narrow"><h1>{mode === 'in' ? 'Sign in' : 'Create your account'}</h1>
    <button class="main" onClick={() => run(auth.google())}>Continue with Google</button>
    <form onSubmit={e => { e.preventDefault(); setErr(''); run(mode === 'in' ? auth.signIn(f.email, f.pw) : auth.signUp(f.email, f.pw, f.name).then(() => toast('Check your email for a link to confirm your address.'))); }}>
      {mode === 'up' && <Field label="Name"><input required autoComplete="name" value={f.name} onInput={up('name')} /></Field>}<Field label="Email"><input required type="email" autoComplete="email" value={f.email} onInput={up('email')} /></Field><Field label="Password"><input required type="password" minLength="6" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={f.pw} onInput={up('pw')} /></Field>
      {err && <p class="bad" role="alert">{err}</p>}<div class="row"><button>{mode === 'in' ? 'Sign in with email' : 'Create account'}</button>{mode === 'in' && <button type="button" class="plain" onClick={() => (f.email ? run(auth.reset(f.email).then(() => toast('Password reset email sent'))) : setErr('Type your email first.'))}>Forgot password</button>}</div></form>
    <button class="plain" onClick={() => { setErr(''); setMode(mode === 'in' ? 'up' : 'in'); }}>{mode === 'in' ? 'New here? Create an account' : 'Already have an account? Sign in'}</button></div>;
}
