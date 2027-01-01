import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as M from './music.js';
import { auth, db, drop, isLocal, newId, remove, union } from './store.js';
import { offline } from './audio/engine.js';
import { EditItem, SongEdit, openAdd } from './add.jsx';
import { LANGS, addSong, createSetlist, createSong, day, log, newest, nextSunday, putItems, today, transposeText } from './data.js';
import { ACTIONS, connectMidi, midi } from './midi.js';
import { Chart, SongView } from './song.jsx';
import { InstallCard } from './tools.jsx';
import { Arrange, FirstSteps, Flow, History, Insights, Practice, QR, Ring, SaveOffline, Sky, Verse, partOfDay, toCalendar, useReady } from './extras.jsx';
import { BandStrip, StageBand } from './stage-art.jsx';
import { AdminPanel, AvailabilityPanel, CopySetlistButton, DuplicateFinder, FeedbackModal, LiveBanner, QuickMoodChips, RestedReport, SetlistQRModal, TemplatePicker } from './qol.jsx';
import { generateMinimalThumb, keyChangedFromHistory, pivotChord, validatePrefsBackup } from './qol-utils.js';
import { arrange } from './flow.js';
import { pins, pinning, unpinAll, useSet, useSets } from './pins.js';
import { profileModal } from './onboarding.jsx';
import { ActiveDevicesSection, removeSession } from './sessions.jsx';
import { TrackModal, deleteTrack, saveTrack, size } from './track.jsx';
import { Art, Choice, Empty, Field, Icon, IconBtn, Link, Loading, Menu, Modal, Tabs, api, attempt, config, confirmBox, go, needUser, panel, prefs, rating, recent, setPref, share, store, toast, useAction, useDoc, useList, user, Face, useNet } from './ui.jsx';

const has = (s, q) => `${s.title} ${s.artist} ${(s.tags || []).join(' ')} ${s.genre || ''}`.toLowerCase().includes(q.toLowerCase());
const mins = items => Math.round((items || []).reduce((a, s) => a + (s.duration || 240), 0) / 60);
const Missing = ({ what }) => { const on = useNet(); return <Empty title={on ? `This ${what} isn't available` : `This ${what} isn't on this device`}><p>{on ? 'It may have been deleted, or it\'s private.' : 'You\'re offline. Connect to open it, then save it for next time.'}</p><div class="row">{!user.get() && on && <button class="main" onClick={() => panel.set('signin')}>Sign in</button>}<button onClick={() => go('/')}>Go home</button></div></Empty>; };

const ago = d => { const n = Math.round((new Date(today() + 'T12:00') - new Date(d + 'T12:00')) / 864e5); return n < 1 ? 'today' : n < 7 ? `${n} day${n > 1 ? 's' : ''} ago` : n < 60 ? `${Math.round(n / 7)} week${n > 10 ? 's' : ''} ago` : `${Math.round(n / 30)} months ago`; };
function SongRow({ s, sung, children }) {
  const r = rating(s);
  return <li class="item"><Link to={'/songs/' + s.id} class="hit"><Art src={s.artwork} title={s.title} /><span class="names"><b>{s.title}</b><span>{s.artist || 'Unknown artist'}{sung && `. Sung ${ago(sung)}`}</span></span>{s.key && <span class="keytag">{s.key}</span>}</Link>
    <span class="facts">{r.n > 0 && <span class="stars"><Icon n="star" fill="currentColor" />{r.avg.toFixed(1)} ({r.n})</span>}</span>{children}</li>;
}
/* ---------- home ---------- */
const until = date => { const n = Math.round((new Date(date + 'T12:00') - new Date(today() + 'T12:00')) / 864e5); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n < 7 ? new Date(date + 'T12:00').toLocaleDateString(undefined, { weekday: 'long' }) : `In ${n} days`; };
export function Home() {
  const u = user.use(), p = prefs.use(), sets = useSets(), songs = useList(u && 'songs', { where: [['ownerId', '==', u?.uid]] }), kept = pins.use(), [saving, setSaving] = useState(false), [making, setMaking] = useState(false), seen = recent.get();
  if (!u) return <div class="page welcome"><img src="/logo.webp" alt="Jesus the Living Bread Church" width="200" height="200" /><h1>Songs for the worship team</h1><p>Chords, setlists and backing tracks for Jesus the Living Bread Church. Sign in to see this week's songs.</p><div class="row"><button class="main big" onClick={() => panel.set('signin')}>Sign in</button><Link class="btn big" to="/songs">Look at songs</Link></div><div class="welcome-stage"><StageBand id="welcome" /></div></div>;
  if (sets === undefined) return <Loading />;
  const soon = sets.filter(s => s.date && s.date >= today()).sort((a, b) => a.date.localeCompare(b.date)), next = soon[0], items = next?.items || [], late = partOfDay();
  const hour = new Date().getHours(), hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  return <div class="page home"><div class="titlebar"><p class="hello">{hello}{!isLocal && u.name && `, ${u.name.split(' ')[0]}`}</p><button class="findbtn" onClick={() => panel.set('find')}><Icon n="search" />Find a song or setlist</button></div>
    <LiveBanner sets={sets} />
    <section class={'service ' + late}><Sky at={late} />
      <div class="about">{next ? <><p class="when">{until(next.date)}, {day(next.date).replace(/^\w+,? /, '')}</p><h1>{next.title}</h1><MyPart set={next} /></> : <><h1>Nothing planned yet</h1><p>Make a setlist for the next service and it will wait for you here.</p></>}</div>
      {items.length > 0 && <ol class="hymnboard" aria-label="Songs for this service">{items.slice(0, items.length > 6 ? 5 : 6).map((i, n) => <li key={i.id}><Link to={`/perform/${next.id}/${i.id}`}><i>{n + 1}</i><b>{i.title}</b><span>{i.key || '?'}</span></Link></li>)}{items.length > 6 && <li><Link to={'/setlists/' + next.id}><b>and {items.length - 5} more</b><Icon n="next" /></Link></li>}</ol>}
      <div class="row acts">{!next ? <button class="main big" onClick={() => setMaking(true)}>Plan the next service</button> : items.length > 0 ? <><button class="main big" onClick={() => go(`/perform/${next.id}/${items[0].id}`)}><Icon n="play" />Start</button><button class="big" onClick={() => go('/setlists/' + next.id)}>Open setlist</button></> : <button class="main big" onClick={() => go('/setlists/' + next.id)}>Add songs</button>}</div>
      {next && <Playing set={next} brief />}</section>
    {items.length > 0 && <div class={p.showPractice ? 'pair' : 'single-mini'}>{p.showPractice && <ReadyCard set={next} />}<button class="minicard" onClick={() => setSaving(true)}><Icon n={kept[next.id] ? 'saved' : 'download'} /><span class="names"><b>{kept[next.id] ? 'Saved offline' : 'Save offline'}</b><span class="wrap">{kept[next.id] ? 'Works with no internet' : 'For places with no signal'}</span></span></button></div>}
    {saving && next && <SaveBox set={next} onClose={() => setSaving(false)} />}
    <FirstSteps songs={songs} sets={sets} onAdd={() => openAdd()} onPlan={() => setMaking(true)} />
    <InstallCard />
    <nav class="quickacts" aria-label="Shortcuts"><button onClick={() => openAdd()}><Icon n="plus" />Add a song</button><button onClick={() => setMaking(true)}><Icon n="list" />New setlist</button><button onClick={() => panel.set('tools')}><Icon n="tune" />Tuner</button><button onClick={() => go('/storage')}><Icon n="saved" />Saved tracks</button></nav>
    {soon.length > 1 && <section><h2>Coming up</h2><ul class="list">{soon.slice(1, 4).map(s => <SetRow s={s} key={s.id} />)}</ul></section>}
    <section><div class="titlebar"><h2>{p.showPractice ? 'Practice' : 'Recent songs'}</h2><Link to="/songs">All songs</Link></div>{seen.length ? <ul class="tiles">{seen.map(s => <li key={s.id}><Link to={'/songs/' + s.id}><Art src={s.artwork} title={s.title} /><span class="names"><b>{s.title}</b><span>{s.artist}</span></span>{s.key && <span class="keytag">{s.key}</span>}</Link></li>)}</ul> : <p class="quiet">Songs you open will show up here.</p>}</section>
    <div class="home-stage-accent" aria-hidden="true"><BandStrip /></div>
    <Verse />
    {making && <NewSetlist onClose={() => setMaking(false)} />}</div>;
}
function ReadyCard({ set }) { const r = useReady(set), of = set.items.length; return <button class="minicard" onClick={() => go('/setlists/' + set.id)}><Ring n={r.n} of={of} /><span class="names"><b>{r.n === of ? 'Ready to go' : 'My practice'}</b><span class="wrap">{r.n === of ? 'You know every song' : 'Mark the songs you know'}</span></span></button>; }
function SaveBox({ set, onClose }) { const tracks = useDoc(`setlists/${set.id}/private/tracks`); return tracks === undefined ? null : <SaveOffline set={set} tracks={tracks} onClose={onClose} />; }
// Says it plainly when you're on for a service.
function MyPart({ set }) { const u = user.use(), d = useDoc(set.members?.[u?.uid] ? `setlists/${set.id}/private/roster` : null), me = (u?.name || '').toLowerCase().trim(), l = me && !isLocal ? (d?.list || []).filter(x => x.name.toLowerCase().split(/\s*,\s*/).some(n => n && (n === me || n === me.split(' ')[0]))).map(x => x.role.toLowerCase()) : []; return l.length ? <p class="mypart">You're on {l.join(' and ')}</p> : null; }
/* ---------- songs ---------- */
const delSong = attempt(async s => {
  if (!await confirmBox('Delete this song?', `"${s.title}" and its backing track will be deleted. Setlists keep the chords, but not the backing track.`, 'Delete song')) return false;
  if (s.trackId) { const t = await db.get('tracks/' + s.trackId); if (t) await deleteTrack(t, true); }
  await db.del('songs/' + s.id); recent.drop(s.id); toast('Song deleted'); return true;
});
export function Songs() {
  const u = user.use(), [q, setQ] = useState(''), [tab, setTab] = useState(u ? 'mine' : 'community'), [sort, setSort] = useState('new'), [lang, setLang] = useState(''), [tag, setTag] = useState('');
  const [stats, setStats] = useState(false), [showDups, setShowDups] = useState(false), [showRested, setShowRested] = useState(false), sets = useSets(), sung = useMemo(() => { const m = {}; for (const s of sets || []) if (s.date && s.date <= today()) for (const i of s.items || []) if (i.songId && !(m[i.songId] > s.date)) m[i.songId] = s.date; return m; }, [sets]);
  const mine = useList(u && 'songs', { where: [['ownerId', '==', u?.uid]] }), saved = useList(u && `users/${u.uid}/saved`), shared = useList('songs', { where: [['public', '==', true]], order: ['updatedAt', 'desc'], limit: 300 });
  const pools = { mine, saved, community: shared?.filter(s => s.ownerId !== u?.uid) }, all = pools[tab];
  const tags = [...new Set((all || []).flatMap(s => [...(s.tags || []), s.genre].filter(Boolean)))].sort();
  const list = (all || []).filter(s => has(s, q) && (!lang || s.language === lang) && (!tag || s.tags?.includes(tag) || s.genre === tag)).sort({ new: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0), az: (a, b) => a.title.localeCompare(b.title), rating: (a, b) => rating(b).avg - rating(a).avg || rating(b).n - rating(a).n, popular: (a, b) => rating(b).n - rating(a).n, rest: (a, b) => (sung[a.id] || '').localeCompare(sung[b.id] || '') }[sort]);
  const n = k => { const c = pools[k]?.filter(s => has(s, q)).length; return c ? ` ${c}` : ''; }, add = () => openAdd({ q });
  return <div class="page"><div class="titlebar"><h1>Songs</h1><div class="songs-toolbar"><button onClick={() => go('/storage')}><Icon n="saved" />Saved</button>{u && <button onClick={() => setStats(true)}><Icon n="chart" />Stats</button>}{tab === 'mine' && <button onClick={() => setShowRested(true)}>Rested</button>}{tab === 'mine' && <button onClick={() => setShowDups(true)}>Duplicates</button>}<button class="main wideonly" onClick={add}><Icon n="plus" />Add a song</button></div></div>
    <label class="searchbox"><Icon n="search" /><input id="find" type="search" placeholder="Search by title, artist or tag" aria-label="Search songs" value={q} onInput={e => setQ(e.target.value)} /></label>
    {prefs.use().showMoodTags && <QuickMoodChips value={tag} onChange={setTag} />}
    <div class="titlebar"><Tabs label="Which songs" value={tab} onChange={t => { setTab(t); setTag(''); setSort(x => (x === 'az' ? x : 'new')); }} items={[['mine', 'Yours' + n('mine'), !u], ['saved', 'Saved' + n('saved'), !u], ['community', 'Community' + n('community')]]} />
      <div class="row filters">{tags.length > 0 && <select aria-label="Tag or genre" value={tag} onChange={e => setTag(e.target.value)}><option value="">All tags</option>{tags.map(t => <option>{t}</option>)}</select>}{tab === 'community' && <select aria-label="Language" value={lang} onChange={e => setLang(e.target.value)}><option value="">All languages</option>{LANGS.map(l => <option>{l}</option>)}</select>}<select aria-label="Sort" value={sort} onChange={e => setSort(e.target.value)}><option value="new">Newest</option><option value="az">A to Z</option>{tab === 'mine' && <option value="rest">Not sung lately</option>}{tab === 'community' && <><option value="popular">Most rated</option><option value="rating">Top rated</option></>}</select></div></div>
    {all === undefined ? <Loading /> : list.length ? <ul class="list">{list.slice(0, 200).map(s => <SongRow s={s} sung={sung[s.id]} key={s.id}>{tab === 'mine' && s.trackId && <span class="tag">Track</span>}{tab === 'mine' ? <Menu label={`More for ${s.title}`} items={[['edit', 'Edit', () => go(`/songs/${s.id}/edit`)], ['trash', 'Delete', () => delSong(s), true]]} /> : tab === 'saved' ? <Menu label={`More for ${s.title}`} items={[['x', 'Remove from saved', attempt(() => db.del(`users/${u.uid}/saved/${s.id}`))]]} /> : null}</SongRow>)}</ul>
      : q || tag || lang ? <Empty title="No songs match">{tab === 'mine' && q && <button class="main" onClick={add}>Add "{q}"</button>}</Empty>
        : <Empty title={{ mine: 'Add your first song', saved: 'Nothing saved yet', community: 'No shared chords yet' }[tab]}><p>{{ mine: 'Find it on Google, paste the chords, or open a PDF.', saved: 'Save a community song and it will be here.', community: 'Open one of your songs, choose Edit, and publish it to share the chords.' }[tab]}</p>{tab === 'mine' && <button class="main" onClick={add}>Add a song</button>}</Empty>}
    {stats && <Insights sets={sets} songs={mine} onClose={() => setStats(false)} />}
    {showDups && <DuplicateFinder songs={mine} onClose={() => setShowDups(false)} />}
    {showRested && <RestedReport songs={mine} sets={sets} onClose={() => setShowRested(false)} />}
  </div>;
}
export function SongPage({ id, editing }) {
  const u = user.use(), song = useDoc('songs/' + id), mine = !!song && song.ownerId === u?.uid;
  const track = useDoc(mine && song.trackId ? 'tracks/' + song.trackId : null), saved = useDoc(u ? `users/${u.uid}/saved/${id}` : null), [rate, setRate] = useState(false), [adding, setAdding] = useState(false), [past, setPast] = useState(false), [tracking, setTracking] = useState(() => location.search === '?track');
  useEffect(() => { if (song) recent.add(song); }, [song?.title, song?.artwork]);
  if (song === undefined || (mine && song.trackId && track === undefined)) return <Loading />;
  if (!song) return <Missing what="song" />;
  const r = rating(song);
  const save = attempt(async () => { if (!needUser()) return; if (saved) return db.del(`users/${u.uid}/saved/${id}`); const { id: _, ratings, ...s } = song; await db.set(`users/${u.uid}/saved/${id}`, s); toast('Saved'); });
  const copy = attempt(async () => { if (!needUser()) return; const { id: _, ratings, ...s } = song; go('/songs/' + await createSong({ ...s, ownerId: u.uid, ownerName: u.name, public: false, trackId: null, ratings: {}, copiedFrom: id })); toast('This copy is yours to change'); });
  const download = attempt(async () => { toast('Downloading'); await offline.save(Object.values(track?.stems || {})); toast('Ready to use without internet on this device'); });
  return <><SongView song={song} track={track} canEdit={mine} onTrack={attempt(p => saveTrack(track, p))} onSplit={mine ? () => setTracking(true) : null} onKey={mine ? async (key, by) => { const was = song.key || M.guessKey(M.parseChart(song.chart)) || 'C'; await db.update('songs/' + id, { key, chart: transposeText(song.chart, by, key), updatedAt: Date.now() }); if (track && !track.key) await db.update('tracks/' + track.id, { key: was }); toast(`Saved in ${key}`); } : null} title={song.title}
    sub={<>{song.artist || 'Unknown artist'}{r.n > 0 && <span class="stars"><Icon n="star" fill="currentColor" />{r.avg.toFixed(1)} ({r.n})</span>}</>} back={() => go('/songs')}
    action={mine ? <button class="main wide" onClick={() => setAdding(true)}><Icon n="plus" />Setlist</button> : <button class="main wide" onClick={copy}>Import</button>}
    menu={[!mine && ['plus', 'Add to a setlist', () => needUser() && setAdding(true)], mine && ['edit', 'Edit', () => go(`/songs/${id}/edit`)], mine && !track && ['music', 'Add a backing track', () => setTracking(true)], ['save', saved ? 'Remove from saved' : 'Save', save], track && ['download', 'Keep the track offline', download], u && ['clock', 'When we sang it', () => setPast(true)], !mine && ['star', 'Rate', () => needUser() && setRate(true)], mine && track && ['x', 'Remove backing track', attempt(async () => { if (await confirmBox('Remove the backing track?', 'It will be deleted for everyone, including from setlists.', 'Remove track')) { await db.update('songs/' + id, { trackId: null }); await deleteTrack(track, true); } })], mine && ['trash', 'Delete song', async () => { if (await delSong(song)) go('/songs'); }, true]].filter(Boolean)} />
    {rate && <Modal title={`Rate ${song.title}`} onClose={() => setRate(false)}><div class="rate">{[1, 2, 3, 4, 5].map(n => <button key={n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={attempt(async () => { await db.update('songs/' + id, { ['ratings.' + u.uid]: n }); setRate(false); toast('Rating saved'); })}><Icon n="star" fill={n <= (song.ratings?.[u.uid] || 0) ? 'currentColor' : 'none'} /></button>)}</div></Modal>}
    {past && <History song={song} onClose={() => setPast(false)} />}
    {adding && <AddToSetlist song={song} track={track} onClose={() => setAdding(false)} />}
    {tracking && mine && <TrackModal song={song} onClose={() => { setTracking(false); if (location.search) history.replaceState(null, '', location.pathname); }} />}
    {editing && mine && <SongEdit song={song} />}</>;
}

/* ---------- setlists ---------- */
function NewSetlist({ onClose }) {
  const [t, setT] = useState(''), [d, setD] = useState(nextSunday());
  return <Modal title="New setlist" onClose={onClose}><form onSubmit={attempt(async e => { e.preventDefault(); const id = await createSetlist(t.trim() || 'Untitled setlist', d); onClose(); go('/setlists/' + id); })}><Field label="Name"><input autoFocus value={t} onInput={e => setT(e.target.value)} placeholder="Sunday morning" /></Field><Field label="Date"><input type="date" value={d} onInput={e => setD(e.target.value)} /></Field><footer><button type="button" onClick={onClose}>Cancel</button><button class="main">Create setlist</button></footer></form></Modal>;
}
async function duplicate(set) {
  const id = await createSetlist(set.title, nextSunday()), was = await db.get(`setlists/${set.id}/private/tracks`).catch(() => null), items = [], tracks = {};
  for (const i of set.items || []) { const n = newId(); items.push({ ...i, id: n }); if (was?.items?.[i.id]) tracks[n] = was.items[i.id]; }
  await db.update('setlists/' + id, { items }); await db.set(`setlists/${id}/private/tracks`, { items: tracks }); await log(id, `copied it from ${set.title}`);
  go('/setlists/' + id); toast('Copied. Change the name or date in Settings.');
}
const asText = set => [set.title, day(set.date), '', ...(set.items || []).map((i, n) => `${n + 1}. ${i.title}${i.artist ? ` (${i.artist})` : ''}${i.key ? `, key of ${i.key}` : ''}${i.leads ? `, ${i.leads} leads` : ''}${i.note ? `. ${i.note}` : ''}`)].join('\n');
function AddToSetlist({ song, track, onClose }) {
  const u = user.get(), all = useList('setlists', { where: [['memberIds', 'array-contains', u.uid]] }), l = newest((all || []).filter(s => ['owner', 'editor'].includes(s.members[u.uid]?.role)));
  return <Modal title={`Add ${song.title} to a setlist`} onClose={onClose}>{all === undefined ? <Loading /> : <ul class="list">{l.map(s => <li class="item"><span class="names"><b>{s.title}</b><span>{day(s.date)}</span></span><button onClick={attempt(async () => { await addSong(s, song, track); toast(`Added to ${s.title}`); onClose(); })}>Add</button></li>)}</ul>}
    <footer><button class="main" onClick={attempt(async () => { const id = await createSetlist(`${song.title} set`, nextSunday()); await addSong(await db.get('setlists/' + id), song, track); onClose(); go('/setlists/' + id); })}>Add to a new setlist</button></footer></Modal>;
}
const SetRow = ({ s }) => { const kept = pins.use()[s.id]; return <li class="item"><Link class="hit" to={'/setlists/' + s.id}><span class="date" aria-hidden="true">{s.date ? <><b>{+s.date.slice(8)}</b><small>{new Date(s.date + 'T12:00').toLocaleDateString(undefined, { month: 'short' })}</small></> : <Icon n="list" />}</span><span class="names"><b>{s.title}</b><span><span class="phoneonly">{(s.items || []).length > 0 && `${s.items.length} song${s.items.length === 1 ? '' : 's'}: `}</span>{(s.items || []).slice(0, 4).map(i => i.title).join(', ') || 'No songs yet'}</span></span></Link><span class="facts wideonly">{(s.items || []).length} song{(s.items || []).length === 1 ? '' : 's'}, about {mins(s.items)} min</span>{kept && <span class="keptmark" title="Saved on this device"><Icon n="saved" /></span>}</li>; };
export function Setlists() {
  const u = user.use(), [tab, setTab] = useState(u ? 'mine' : 'public'), [q, setQ] = useState(''), [sort, setSort] = useState('new'), [making, setMaking] = useState(false), [tplOpen, setTplOpen] = useState(false);
  const mine = useSets(), pub = useList(tab === 'public' ? 'setlists' : null, { where: [['public', '==', true]], order: ['createdAt', 'desc'], limit: 200 });
  const all = tab === 'mine' ? mine : pub;
  const l = (all || []).filter(s => `${s.title} ${(s.items || []).map(i => i.title).join(' ')}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => (sort === 'az' ? a.title.localeCompare(b.title) : (b.createdAt - a.createdAt) * (sort === 'new' ? 1 : -1)));
  return <div class="page"><div class="titlebar"><h1>Setlists</h1><div class="row">{prefs.use().showTemplates && <button onClick={() => needUser() && setTplOpen(true)}>Template</button>}<button class="main" onClick={() => needUser() && setMaking(true)}><Icon n="plus" />New setlist</button></div></div>
    <Tabs label="Setlists" value={tab} onChange={setTab} items={[['mine', 'Yours', !u], ['public', 'Public']]} />
    <div class="row stackrow"><label class="searchbox grow"><Icon n="search" /><input type="search" aria-label="Search setlists or songs" placeholder="Search setlists or songs" value={q} onInput={e => setQ(e.target.value)} /></label><Choice label="Sort" value={sort} onChange={setSort} items={[['new', 'By date'], ['old', 'Oldest'], ['az', 'A to Z']]} /></div>
    {all === undefined ? <Loading /> : !l.length ? <Empty title={q ? 'No setlists match' : 'No setlists yet'}><p>{!q && 'Make one for the next service, then add songs to it.'}</p></Empty> : tab === 'mine' && sort === 'new' && !q
      ? <>{[['Coming up', l.filter(s => s.date >= today()).sort((a, b) => a.date.localeCompare(b.date))], ['Past', l.filter(s => !(s.date >= today())).sort((a, b) => (b.date || '').localeCompare(a.date || ''))]].map(([t, x]) => x.length > 0 && <section key={t}><h2>{t}</h2><ul class="list">{x.map(s => <SetRow s={s} key={s.id} />)}</ul></section>)}</>
      : <ul class="list">{l.map(s => <SetRow s={s} key={s.id} />)}</ul>}
    {making && <NewSetlist onClose={() => setMaking(false)} />}{tplOpen && <TemplatePicker onClose={() => setTplOpen(false)} />}</div>;
}
const Invite = ({ kind, id }) => {
  const inv = useDoc(`${kind}/${id}/private/invite`); if (!inv) return null;
  const url = `${location.origin}/join/${kind}/${id}/${inv.code}`;
  return <Field label="Invite link" hint={isLocal ? 'Invites start working once Firebase is set up.' : 'Anyone signed in with this link can join as a member.'}><span class="row tight"><input readOnly value={url} onFocus={e => e.target.select()} /><button onClick={() => share('Join us on Living Bread Worship', url)}><Icon n="share" />Send</button></span>{!isLocal && <span class="scan"><QR text={url} /><small>Or let them scan this with their phone camera.</small></span>}</Field>;
};
export function SetlistPage({ id }) {
  const u = user.use(), { set, tracks, copy } = useSet(id), role = set?.members?.[u?.uid]?.role, editor = !copy && (role === 'owner' || role === 'editor'), kept = pins.use()[id], saving = pinning.use()[id];
  const live = useDoc(role && !copy ? 'live/' + id : null);
  const allSetsForHist = useSets(), [box, setBox] = useState(null), [q, setQ] = useState(''), [note, setNote] = useState(null), [edit, setEdit] = useState(null), [order, setOrder] = useState(null), [drag, setDrag] = useState(null), list = useRef();
  useEffect(() => { here.set(editor ? id : null); return () => here.set(null); }, [id, editor]);
  if (set === undefined) return <Loading />;
  if (!set) return <Missing what="setlist" />;
  const items = set.items || [], shown = items.filter(i => has(i, q)), shut = () => setBox(null);
  const move = attempt(async (from, to) => { if (from == null || from === to || to < 0 || to >= items.length) return; const l = [...items], [x] = l.splice(from, 1); l.splice(to, 0, x); await putItems(set, l, `moved ${x.title} to number ${to + 1}`); });
  const del = attempt(async it => {
    const at = items.indexOf(it), was = tracks?.items?.[it.id];
    await putItems(set, items.filter(x => x.id !== it.id), `removed ${it.title}`);
    // The track is only forgotten once there's no more chance to undo.
    const later = setTimeout(async () => { try { const t = await db.get(`setlists/${id}/private/tracks`); if (t?.items?.[it.id]) { const { [it.id]: _, ...rest } = t.items; await db.set(`setlists/${id}/private/tracks`, { items: rest }); } } catch { /* tidied next time */ } }, 9000);
    toast(`Removed ${it.title}`, false, attempt(async () => { clearTimeout(later); const now = await db.get('setlists/' + id), l = [...(now.items || [])]; l.splice(Math.min(at, l.length), 0, it); await putItems(now, l, `put ${it.title} back`); if (was) { const t = await db.get(`setlists/${id}/private/tracks`); if (!t?.items?.[it.id]) await db.set(`setlists/${id}/private/tracks`, { items: { ...(t?.items || {}), [it.id]: was } }); } }));
  });
  // Dragging works the same with a finger and a mouse. Holding near an edge scrolls the page.
  const grab = i => ({
    onPointerDown: e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); const li = e.currentTarget.closest('li'); navigator.vibrate?.(10); setDrag({ i, to: i, y0: e.clientY + scrollY, dy: 0, h: li.offsetHeight }); },
    onPointerMove: e => { if (!drag) return; const dy = e.clientY + scrollY - drag.y0; if (e.clientY < 90) scrollBy(0, -9); else if (e.clientY > innerHeight - 130) scrollBy(0, 9); setDrag({ ...drag, dy, to: Math.max(0, Math.min(items.length - 1, drag.i + Math.round(dy / drag.h))) }); },
    onPointerUp: () => { if (drag) { move(drag.i, drag.to); setDrag(null); } }, onPointerCancel: () => setDrag(null),
  });
  const slide = i => { if (!drag) return null; if (i === drag.i) return { transform: `translateY(${drag.dy}px)`, zIndex: 5 }; const s = i > drag.i && i <= drag.to ? -1 : i < drag.i && i >= drag.to ? 1 : 0; return { transform: `translateY(${s * drag.h}px)`, transition: 'transform .15s' }; };
  const isLive = live?.active && Date.now() - live.stamp < 6 * 3600e3;
  const rekey = (it, k) => attempt(() => putItems(set, items.map(x => (x.id === it.id ? { ...x, key: k, chart: transposeText(x.chart, it.key ? M.semitonesBetween(it.key, k) : 0, k) } : x)), `changed ${it.title} to ${k}`))();
  return <div class="page setlist"><div class="titlebar"><div><button class="plain" onClick={() => go('/setlists')}><Icon n="back" />Setlists</button><h1>{set.title}</h1><p class="quiet">{day(set.date)}. {items.length} song{items.length === 1 ? '' : 's'}, about {mins(items)} min. By {set.ownerName}.</p></div>
    <div class="row noprint">{items.length > 0 && <button class={'main big' + (isLive ? ' islive' : '')} onClick={() => go(`/perform/${id}/${(isLive && live.itemId) || items[0].id}`)}><Icon n="play" />{isLive ? `Join ${live.name}, live now` : 'Start'}</button>}
      <CopySetlistButton set={set} /><button onClick={() => setBox('qr')}>QR</button>{role && <button onClick={() => setBox('people')}><Icon n="users" />People</button>}
{role && <button class={kept ? 'kept' : ''} onClick={() => setBox('offline')}><Icon n={kept ? 'saved' : 'download'} />{saving != null ? `Saving, ${Math.round(saving * 100)}%` : kept ? 'Saved' : 'Save offline'}</button>}
      <Menu items={[items.length > 0 && ['tv', 'Show the words on a screen', () => go(`/show/${id}/${items[0].id}`)], ['share', 'Send as a message', () => share(set.title, asText(set))], set.date && ['cal', 'Add to calendar', () => toCalendar(set)], ['print', 'Print the list', () => print()], items.length > 0 && ['book', 'Print all the charts', () => setBox('book')], u && ['copy', 'Make a copy', attempt(() => duplicate(set))], editor && ['gear', 'Settings', () => setBox('settings')], role && ['clock', 'Edit logs', () => setBox('logs')]]} /></div></div>
    {copy && <p class="hint">You're seeing the copy saved on this device. Changes need a connection.</p>}
    {items.length > 6 && <label class="searchbox noprint"><Icon n="search" /><input type="search" aria-label="Search this setlist" placeholder="Search this setlist" value={q} onInput={e => setQ(e.target.value)} /></label>}
    {shown.length ? <ol class={'list numbered' + (drag ? ' dragging' : '')} ref={list}>{shown.map(it => { const i = items.indexOf(it); return <li class={'item' + (drag?.i === i ? ' lifted' : '')} key={it.id} style={slide(i)}>
      {editor && !q ? <span class="handle" title="Drag to move" {...grab(i)}><Icon n="drag" /><span class="n">{i + 1}</span></span> : <span class="n">{i + 1}</span>}<Link class="hit" to={`/perform/${id}/${it.id}`} draggable={false}><span class="names"><b>{it.title}</b><span>{[!it.chart?.trim() && 'No chart yet', it.leads && `${it.leads} leads`, it.order?.length > 0 && 'Arranged', it.artist, it.note].filter(Boolean).join('. ')}</span></span></Link>
      <span class="facts">{(() => { const chg = keyChangedFromHistory(it.songId, it.key, allSetsForHist || [], id); return chg ? <span class="tag warn" title={`Previously sung in ${chg.key} on ${chg.date}`}>Was {chg.key}</span> : null; })()}{(() => { const pv = i > 0 ? pivotChord(items[i - 1]?.key, it.key) : null; return pv ? <span class="pivot-tip wideonly" title={pv}>Pivot</span> : null; })()}{!it.chart?.trim() && <button class="tag warn" onClick={() => editor && setEdit(it)}>No chart</button>}{tracks?.items?.[it.id] && <span class="tag">Track</span>}{it.bpm && <span class="wideonly">{it.bpm} BPM</span>}</span>
      {editor ? <><select class="keytag" aria-label={`Key for ${it.title}`} value={it.key} onChange={e => rekey(it, e.target.value)}>{!it.key && <option value="">Key</option>}{(M.isMinor(it.key) ? M.MINOR_KEYS : M.KEYS).map(k => <option>{k}</option>)}</select>
        <Menu label={`More for ${it.title}`} items={[['edit', 'Edit words and chords', () => setEdit(it)], ['order', it.order?.length ? 'Change the arrangement' : 'Arrange the parts', () => setOrder(it)], ['note', it.note || it.leads ? 'Change singer or note' : 'Add a singer or note', () => setNote(it)], ['up', 'Move up', () => move(i, i - 1), false, i === 0], ['down', 'Move down', () => move(i, i + 1), false, i === items.length - 1], ['trash', 'Remove', () => del(it), true]]} /></> : it.key && <span class="keytag">{it.key}</span>}</li>; })}</ol>
      : <Empty title={q ? 'No songs match' : 'This setlist is empty'}>{editor && !q && <><p>Add songs you have, or make a new one right here.</p><div class="row"><button class="main" onClick={() => setBox('songs')}>Add songs</button><button onClick={() => openAdd({ setId: id })}>New song</button></div></>}</Empty>}
    {editor && items.length > 0 && !q && <div class="row noprint addrow"><button onClick={() => setBox('songs')}><Icon n="plus" />Add songs</button><button onClick={() => openAdd({ setId: id })}><Icon n="edit" />New song</button></div>}
    {role && !q && prefs.get().showPractice && <Practice set={set} />}
    {!q && <Flow set={set} />}
    <Playing set={set} editor={editor} role={role} />
    {order && <Arrange set={set} item={order} onClose={() => setOrder(null)} />}
    {box === 'qr' && <SetlistQRModal set={set} onClose={shut} />}
    {box === 'offline' && <SaveOffline set={set} tracks={tracks} onClose={shut} />}
    {box === 'book' && <Book set={set} onClose={shut} />}
    {edit && <EditItem set={set} item={edit} onClose={() => setEdit(null)} />}
    {box === 'songs' && <PickSongs set={set} onClose={shut} />}
    {box === 'people' && <SetPeople set={set} role={role} onClose={shut} />}
    {box === 'settings' && <SetlistSettings set={set} role={role} onClose={shut} />}
    {box === 'logs' && <SetLogs id={id} onClose={shut} />}
    {note && <NoteBox it={note} onClose={() => setNote(null)} onSave={x => putItems(set, items.map(y => (y.id === note.id ? { ...y, ...x } : y)), `changed the singer or note on ${note.title}`)} />}
  </div>;
}
// Every chart in the set, one song to a page.
function Book({ set, onClose }) {
  useEffect(() => { const t = setTimeout(() => { print(); onClose(); }, 300); return () => clearTimeout(t); }, []);
  return <div class="book">{(set.items || []).map(i => { const c = arrange(M.parseChart(i.chart), i.order); return <article key={i.id}><h1>{i.title}</h1><p>{[i.key && `Key of ${i.key}`, i.bpm && `${i.bpm} BPM`, i.leads && `${i.leads} leads`, i.note].filter(Boolean).join('. ')}</p><Chart chart={c} shift={0} shownKey={i.key || 'C'} notation="letters" instrument="all" font={15} capo={0} /></article>; })}</div>;
}
// Which setlist is open, so the Add button on phones can add straight to it.
export const here = store(null);
function NoteBox({ it, onSave, onClose }) { const [t, setT] = useState(it.note || ''), [w, setW] = useState(it.leads || ''); return <Modal title={it.title} onClose={onClose}><form onSubmit={attempt(async e => { e.preventDefault(); await onSave({ note: t.trim(), leads: w.trim() }); onClose(); })}><Field label="Who leads"><input value={w} onInput={e => setW(e.target.value)} placeholder="Name of the singer" /></Field><Field label="Note" hint="Shown above the chart when performing."><textarea rows="3" value={t} onInput={e => setT(e.target.value)} /></Field><footer><button type="button" onClick={onClose}>Cancel</button><button class="main">Save</button></footer></form></Modal>; }
const ROLES = ['Vocals', 'Backing vocals', 'Acoustic guitar', 'Electric guitar', 'Bass', 'Keys', 'Drums', 'Sound', 'Projection'];
// Who's on for the service.
function Playing({ set, editor, brief }) {
  const u = user.use(), inside = !!set.members?.[u?.uid], d = useDoc(inside ? `setlists/${set.id}/private/roster` : null), [open, setOpen] = useState(false), l = d?.list || [];
  if (!inside || (!l.length && !editor)) return null;
  if (brief) return <p class="onduty">{l.map(x => <span key={x.role + x.name}><b>{x.name}</b> {x.role.toLowerCase()}</span>)}</p>;
  return <section><div class="titlebar"><h2>Who's playing</h2>{editor && l.length > 0 && <button class="noprint" onClick={() => setOpen(true)}><Icon n="edit" />Change</button>}</div>
    {l.length ? <ul class="roster">{l.map(x => <li key={x.role + x.name}><span>{x.role}</span><b>{x.name}</b></li>)}</ul> : <button class="self noprint" onClick={() => setOpen(true)}><Icon n="users" />Choose who's playing</button>}
    {open && <RosterBox set={set} was={l} onClose={() => setOpen(false)} />}</section>;
}
function RosterBox({ set, was, onClose }) {
  const [l, setL] = useState(() => ROLES.map(role => ({ role, name: was.filter(x => x.role === role).map(x => x.name).join(', ') })).concat(was.filter(x => !ROLES.includes(x.role)))), names = Object.values(set.members || {}).map(m => m.name);
  return <Modal title="Who's playing" onClose={onClose}><form onSubmit={attempt(async e => { e.preventDefault(); await db.set(`setlists/${set.id}/private/roster`, { list: l.filter(x => x.name.trim()).map(x => ({ role: x.role, name: x.name.trim() })) }); await log(set.id, 'changed who\'s playing'); toast('Saved'); onClose(); })}><datalist id="people">{names.map(n => <option value={n} />)}</datalist><div class="rolegrid">{l.map((x, i) => <label key={x.role}><span>{x.role}</span><input list="people" value={x.name} placeholder="Nobody yet" onInput={e => setL(o => o.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} /></label>)}</div><footer><button type="button" onClick={onClose}>Cancel</button><button class="main">Save</button></footer></form></Modal>;
}
function PickSongs({ set, onClose }) {
  const u = user.get(), [way, setWay] = useState('mine'), [q, setQ] = useState(''), [text, setText] = useState(''), [busy, setBusy] = useState(null), mine = useList('songs', { where: [['ownerId', '==', u.uid]] }), saved = useList(`users/${u.uid}/saved`);
  const now = useDoc('setlists/' + set.id) || set, inSet = new Set((now.items || []).map(i => i.songId)), all = newest([...(mine || []), ...(saved || []).filter(s => !(mine || []).some(m => m.id === s.id))]), l = all.filter(s => has(s, q));
  const add = async s => addSong(await db.get('setlists/' + set.id), s, s.trackId && s.ownerId === u.uid ? await db.get('tracks/' + s.trackId) : null);
  const one = async s => { if (busy) return; setBusy(s.id); try { await add(s); } catch (e) { toast(e, true); } setBusy(null); }, flat = t => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const many = attempt(async () => {
    const titles = text.split('\n').map(t => t.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, '').trim()).filter(Boolean).slice(0, 40); if (!titles.length) return; setBusy('all'); let made = 0;
    try { for (const t of titles) { const [name, artist = ''] = t.split(/\s+[-–—]\s+/), old = all.find(s => flat(s.title) === flat(name)); if (old) await add(old); else { const d = { title: name, artist }, id = await createSong(d); await add({ ...d, id, chart: '' }); made++; } } toast(`Added ${titles.length} song${titles.length === 1 ? '' : 's'}${made ? `. ${made} still need${made === 1 ? 's' : ''} a chart.` : ''}`); onClose(); } finally { setBusy(null); }
  });
  const fresh = () => { onClose(); openAdd({ setId: set.id, q }); };
  return <Modal title={`Add to ${set.title}`} onClose={onClose} wide class="tall"><Tabs label="Add songs" value={way} onChange={setWay} items={[['mine', 'Your songs'], ['list', 'Paste a list']]} />
    {way === 'mine' ? <><label class="searchbox"><Icon n="search" /><input type="search" aria-label="Search your songs" placeholder="Search your songs" value={q} onInput={e => setQ(e.target.value)} /></label>
      <button class="newsong" onClick={fresh}><Icon n="plus" /><span><b>{q ? `New song: ${q}` : 'New song'}</b><small>Google it, paste a chart or open a PDF</small></span></button>
      {mine === undefined ? <Loading /> : <ul class="list">{l.slice(0, 200).map(s => <li class="item" key={s.id}><Art src={s.artwork} title={s.title} /><span class="names"><b>{s.title}</b><span>{s.artist || 'Unknown artist'}</span></span>{s.key && <span class="keytag">{s.key}</span>}<button class={inSet.has(s.id) ? 'added' : ''} disabled={busy === s.id} aria-label={`Add ${s.title}`} onClick={() => one(s)}>{inSet.has(s.id) ? 'Added' : 'Add'}</button></li>)}</ul>}<footer><button class="main" onClick={onClose}>Done</button></footer></>
      : <><Field label="Song titles, one on each line" hint="Songs you already have are matched by title. The rest are made for you, ready for a chart."><textarea rows="9" value={text} onInput={e => setText(e.target.value)} placeholder={'Amazing Grace - John Newton\nAnother song'} /></Field><footer><button onClick={onClose}>Cancel</button><button class="main" disabled={busy || !text.trim()} onClick={many}>{busy ? 'Adding' : 'Add them all'}</button></footer></>}</Modal>;
}
function SetLogs({ id, onClose }) { const logs = useList(`setlists/${id}/logs`, { order: ['at', 'desc'], limit: 100 }); return <Modal title="Edit logs" onClose={onClose}>{logs === undefined ? <Loading /> : logs.length ? <ul class="log">{logs.map(l => <li key={l.id}><b>{l.name}</b> {l.what}<time>{new Date(l.at).toLocaleString()}</time></li>)}</ul> : <p>No changes yet.</p>}</Modal>; }
function SetPeople({ set, role, onClose }) {
  const u = user.use(), id = set.id, teams = useList(role === 'owner' ? 'teams' : null, { where: [['memberIds', 'array-contains', u.uid]] });
  const addTeam = attempt(async e => { const t = teams.find(x => x.id === e.target.value); if (!t) return; const members = { ...set.members }; for (const m of t.memberIds) members[m] ??= { name: t.members[m]?.name || 'Member', role: 'member' }; await db.update('setlists/' + id, { members, memberIds: Object.keys(members) }); await log(id, `added everyone in ${t.name}`); await db.add(`teams/${t.id}/events`, { uid: u.uid, name: u.name, what: `shared the setlist ${set.title}`, link: '/setlists/' + id, at: Date.now() }); toast(`Added ${t.name}`); });
  return <Modal title="People" onClose={onClose}>{role === 'owner' && teams?.length > 0 && <Field label="Add a whole team"><select value="" onChange={addTeam}><option value="">Choose a team</option>{teams.map(t => <option value={t.id}>{t.name}</option>)}</select></Field>}{role === 'owner' && <Invite kind="setlists" id={id} />}<Members doc={set} path={'setlists/' + id} roles /></Modal>;
}
function SetlistSettings({ set, role, onClose }) {
  const [t, setT] = useState(set.title), [d, setD] = useState(set.date || ''), p = 'setlists/' + set.id;
  const publish = attempt(async e => { const on = e.target.checked, box = e.target; if (on && !await confirmBox('Make this setlist public?', 'Anyone will be able to see the songs and charts, including the words. Only do this if you wrote them or have permission to share them. Backing tracks stay private.', 'Make public')) { box.checked = false; return; } await db.update(p, { public: on }); await log(set.id, on ? 'made this public' : 'made this private'); });
  const del = attempt(async () => { if (!await confirmBox('Delete this setlist?', `"${set.title}" will be deleted for everyone in it.`, 'Delete setlist')) return; for (const x of ['/private/tracks', '/private/roster', '/private/invite']) await db.del(p + x); await db.del('live/' + set.id); onClose(); go('/setlists'); await db.del(p); toast('Setlist deleted'); });
  return <Modal title="Setlist settings" onClose={onClose}><form onSubmit={attempt(async e => { e.preventDefault(); await db.update(p, { title: t.trim() || 'Untitled setlist', date: d, updatedAt: Date.now() }); await log(set.id, 'changed the name or date'); toast('Setlist saved'); onClose(); })}><Field label="Name"><input value={t} onInput={e => setT(e.target.value)} /></Field><Field label="Date"><input type="date" value={d} onInput={e => setD(e.target.value)} /></Field>
    {role === 'owner' && <label class="switch"><input type="checkbox" checked={set.public} onChange={publish} /><span><b>Public</b><small>Lets anyone see the songs and charts.</small></span></label>}
    <footer>{role === 'owner' && <button type="button" class="danger" onClick={del}>Delete setlist</button>}<button class="main">Save setlist</button></footer></form></Modal>;
}
function Members({ doc, path, roles }) {
  const u = user.use(), boss = doc.ownerId === u?.uid;
  const kick = attempt(async (m, name) => { if (!await confirmBox(m === u.uid ? 'Leave?' : `Remove ${name}?`, m === u.uid ? 'You\'ll need a new invite to come back.' : 'They\'ll lose access right away.', m === u.uid ? 'Leave' : 'Remove')) return; if (m === u.uid) go(roles ? '/setlists' : '/band'); await db.update(path, { memberIds: remove(m), ['members.' + m]: drop() }); if (boss) await db.del(`${path}/joins/${m}`); });
  return <ul class="list members">{doc.memberIds.map(m => { const x = doc.members[m] || {}; return <li class="item" key={m}><Face name={x.name} /><span class="names"><b>{x.name}{m === u?.uid && ' (you)'}</b></span>{boss && roles && m !== doc.ownerId ? <select aria-label={`Role for ${x.name}`} value={x.role} onChange={attempt(e => db.update(path, { [`members.${m}.role`]: e.target.value }))}><option value="member">Can view</option><option value="editor">Can edit and lead</option></select> : <span class="facts">{x.role === 'owner' ? 'Owner' : x.role === 'editor' ? 'Can edit and lead' : 'Member'}</span>}{((boss && m !== doc.ownerId) || (!boss && m === u?.uid)) && <button onClick={() => kick(m, x.name)}>{m === u?.uid ? 'Leave' : 'Remove'}</button>}</li>; })}</ul>;
}

/* ---------- perform and live ---------- */
const session = sessionStorage.livingbreadSession ??= newId();
export function Perform({ id, itemId }) {
  const u = user.use(), myProf = useDoc(u ? `users/${u.uid}/profile/main` : null), myRoleDoc = useDoc(u ? `roles/${u.uid}` : null), isAppLeader = ['leader', 'super_admin'].includes(myRoleDoc?.role || myProf?.appRole), { set, tracks, copy } = useSet(id), role = set?.members?.[u?.uid]?.role, editor = !copy && (role === 'owner' || role === 'editor' || isAppLeader);
  const live = useDoc(role && !copy ? 'live/' + id : null), netOn = useNet(), [clock, setClock] = useState(() => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })), [order, setOrder] = useState(false), [away, setAway] = useState(false), [edit, setEdit] = useState(null);
  useEffect(() => { const t = setInterval(() => setClock(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })), 15000); return () => clearInterval(t); }, []);
  const on = live?.active && Date.now() - live.stamp < 6 * 3600e3, leading = on && live.session === session, following = on && !leading && !away;
  const items = set?.items || [], i = Math.max(0, items.findIndex(x => x.id === itemId)), it = items[i], last = useRef({});
  const send = useRef(); send.current = attempt(p => { last.current = { ...last.current, ...p }; return db.set('live/' + id, { active: true, session, uid: u.uid, name: u.name, itemId: it.id, ...last.current, stamp: Date.now() }); });
  const open = n => items[n] && go(`/perform/${id}/${items[n].id}`);
  useAction({ nextSong: () => open(i + 1), prevSong: () => open(i - 1) });
  // Swipe to the next or previous song. Starts away from the edges, where phones use swipes to go back.
  useEffect(() => {
    let a; const down = e => { const t = e.touches[0]; a = e.touches.length === 1 && t.clientX > 28 && t.clientX < innerWidth - 28 && e.target.closest?.('.score') && !e.target.closest('.jump,.shapes,input,select') ? { x: t.clientX, y: t.clientY, at: Date.now() } : null; };
    const up = e => { if (!a) return; const t = e.changedTouches[0], dx = t.clientX - a.x, dy = Math.abs(t.clientY - a.y); if (Math.abs(dx) > 80 && dy < 45 && Date.now() - a.at < 600 && !following) open(i + (dx < 0 ? 1 : -1)); a = null; }, more = e => { if (e.touches.length > 1) a = null; };
    addEventListener('touchstart', down, { passive: true }); addEventListener('touchmove', more, { passive: true }); addEventListener('touchend', up); return () => { removeEventListener('touchstart', down); removeEventListener('touchmove', more); removeEventListener('touchend', up); };
  });
  useEffect(() => { if (following && live.itemId !== itemId && items.some(x => x.id === live.itemId)) go(`/perform/${id}/${live.itemId}`, true); }, [following, live?.itemId]);
  useEffect(() => { if (leading) send.current({ section: 0 }); }, [itemId]);
  useEffect(() => () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }, []);
  useEffect(() => { let l; const f = async () => { try { l = await navigator.wakeLock?.request('screen'); } catch { /* not allowed */ } }; const v = () => document.visibilityState === 'visible' && f(); f(); document.addEventListener('visibilitychange', v); return () => { l?.release().catch(() => {}); document.removeEventListener('visibilitychange', v); }; }, []);
  if (set === undefined) return <Loading />;
  if (!set) return <Missing what="setlist" />;
  if (!it) return <Empty title="This setlist is empty" />;
  const stop = attempt(() => db.update('live/' + id, { active: false, stamp: Date.now() }));
  const onTrack = attempt(async p => { const t = tracks?.items?.[it.id]; if (t) await db.update(`setlists/${id}/private/tracks`, { ['items.' + it.id]: { ...t, ...p } }); });
  const t = tracks?.items?.[it.id];
  return <><nav class={'setbar' + (on ? ' on' : '') + (following ? ' following' : '')} aria-label="Setlist"><div class="row tight"><IconBtn n="x" label="Leave" onClick={() => go('/setlists/' + id)} /><i class={`sync-dot ${!netOn ? 'red' : on ? 'green' : 'amber'}`} title={!netOn ? 'Offline' : on ? 'Live synced' : 'Standby'} />{prefs.get().showClock !== false && <span class="stage-clock">{clock}</span>}{document.fullscreenEnabled && <IconBtn n="full" label="Full screen" class="fs" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})} />}</div>
    <div class="pick"><IconBtn n="back" label="Previous song" disabled={i === 0 || following} onClick={() => open(i - 1)} /><select aria-label="Song" value={it.id} disabled={following} onChange={e => go(`/perform/${id}/${e.target.value}`)}>{items.map((x, n) => <option value={x.id}>{n + 1}. {x.title}</option>)}</select><IconBtn n="next" label="Next song" disabled={i === items.length - 1 || following} onClick={() => open(i + 1)} /></div>
    <div class="row">{leading ? <><b class="livedot">You're leading</b><button onClick={stop}>Stop</button></> : on ? <><b class="livedot">{away ? `${live.name} is leading` : `Following ${live.name}`}</b><button onClick={() => setAway(!away)}>{away ? 'Follow' : 'Look around'}</button>{editor && <button onClick={() => send.current({ section: 0 })}>Lead instead</button>}</> : editor && <button class="main" onClick={() => { setAway(false); send.current({ section: 0 }); }}><Icon n="live" /><span>Lead<span class="wideonly"> the band</span></span></button>}</div></nav>
    <SongView key={it.id} song={it} track={t} canEdit={editor} onTrack={t ? onTrack : null} menu={[editor && ['edit', 'Edit words and chords', () => setEdit(it)], editor && ['order', 'Arrange the parts', () => setOrder(true)], ['tv', 'Show the words on a screen', () => go(`/show/${id}/${it.id}`)]].filter(Boolean)} note={[it.leads && `${it.leads} leads.`, it.note].filter(Boolean).join(' ')} title={it.title} sub={[it.artist, (t?.bpm || it.bpm) && `${Math.round(t?.bpm || it.bpm)} BPM`].filter(Boolean).join(', ')}
      onKey={editor ? async (k, by) => { await putItems(set, items.map(x => (x.id === it.id ? { ...x, key: k, chart: transposeText(x.chart, by, k) } : x)), `changed ${it.title} to ${k}`); toast(`Saved in ${k}`); } : null}
      next={items[i + 1] && !following ? { title: items[i + 1].title, go: () => open(i + 1) } : null}
      live={{ leading, publish: leading ? p => { if (JSON.stringify(p) !== JSON.stringify(last.current)) send.current(p); } : null, at: following && live.itemId === it.id ? live : null }} />
    {order && <Arrange set={set} item={it} onClose={() => setOrder(false)} />}
    {edit && <EditItem set={set} item={edit} onClose={() => setEdit(null)} />}</>;
}

/* ---------- teams, messages, activity ---------- */
export function Band({ id, tab = 'messages' }) {
  const u = user.use(), teams = useList('teams', { where: [['memberIds', 'array-contains', u.uid]] }), [name, setName] = useState(''), [adding, setAdding] = useState(false), [inviting, setInviting] = useState(false);
  const make = attempt(async e => { e.preventDefault(); if (!name.trim()) return; const id = newId(); await db.set('teams/' + id, { ownerId: u.uid, name: name.trim(), memberIds: [u.uid], members: { [u.uid]: { name: u.name, role: 'owner' } }, createdAt: Date.now() }); await db.set(`teams/${id}/private/invite`, { code: newId() }); await db.add(`teams/${id}/events`, { uid: u.uid, name: u.name, what: 'started the team', at: Date.now() }); setAdding(false); setName(''); go(`/band/${id}/people`); });
  if (teams === undefined) return <Loading />;
  const form = <form class="row" onSubmit={make}><input class="grow" aria-label="Team name" placeholder="Sunday worship team" value={name} onInput={e => setName(e.target.value)} /><button class="main">Create team</button></form>;
  if (!teams.length) return <div class="page narrow"><h1>Band</h1><p>Make a team to message everyone at once and share setlists in one step.</p>{form}</div>;
  const t = teams.find(x => x.id === id) || teams[0];
  return <div class="page"><div class="titlebar"><h1>{teams.length > 1 ? <select class="teampick" aria-label="Team" value={t.id} onChange={e => go(`/band/${e.target.value}/${tab}`)}>{teams.map(x => <option value={x.id}>{x.name}</option>)}</select> : t.name}</h1><div class="row"><button onClick={() => setInviting(true)}><Icon n="link" />Invite</button><button onClick={() => setAdding(true)}><Icon n="plus" />New team</button></div></div>
    <Tabs label="Band" value={tab} onChange={x => go(`/band/${t.id}/${x}`)} items={[['messages', 'Messages'], ['people', 'People'], ['timeline', 'Timeline']]} />
    {tab === 'people' ? <TeamPeople t={t} key={t.id} /> : tab === 'timeline' ? <Timeline teams={teams} /> : <Messages cur={t.id} key={t.id} />}
    {adding && <Modal title="New team" onClose={() => setAdding(false)}>{form}</Modal>}{inviting && <Modal title={`Invite people to ${t.name}`} onClose={() => setInviting(false)}><Invite kind="teams" id={t.id} /></Modal>}</div>;
}
function TeamPeople({ t }) {
  const u = user.use();
  return <><Members doc={t} path={'teams/' + t.id} />
    {t.ownerId === u.uid && <button class="danger" onClick={attempt(async () => { if (await confirmBox('Delete this team?', `${t.name} and its messages will no longer be available to anyone.`, 'Delete team')) { await db.del(`teams/${t.id}/private/invite`); await db.del('teams/' + t.id); go('/band'); } })}>Delete team</button>}</>;
}
const Events = ({ list }) => list?.length ? <ul class="log">{list.map(e => <li key={e.id}><b>{e.name}</b> {e.link ? <Link to={e.link}>{e.what}</Link> : e.what}{e.team && ` in ${e.team}`}<time>{new Date(e.at).toLocaleString()}</time></li>)}</ul> : <p class="quiet">Nothing has happened yet.</p>;
function Timeline({ teams }) {
  const [ev, setEv] = useState({}), ids = teams.map(t => t.id).join();
  useEffect(() => { const off = teams.map(t => db.watchList(`teams/${t.id}/events`, { order: ['at', 'desc'], limit: 30 }, l => setEv(o => ({ ...o, [t.id]: l.map(e => ({ ...e, team: teams.length > 1 ? t.name : '' })) })))); return () => off.forEach(f => f()); }, [ids]);
  return <Events list={Object.entries(ev).filter(([k]) => ids.includes(k)).flatMap(([, l]) => l).sort((a, b) => b.at - a.at)} />;
}
const readAt = store(JSON.parse(localStorage.getItem('livingbread:read') || '{}'));
const markRead = (team, at) => { if (readAt.get()[team] >= at) return; readAt.set(o => ({ ...o, [team]: at })); localStorage.setItem('livingbread:read', JSON.stringify(readAt.get())); };
export function useUnread() {
  const u = user.use(), seen = readAt.use(), teams = useList(u && 'teams', { where: [['memberIds', 'array-contains', u?.uid]] }), ids = (teams || []).slice(0, 5).map(t => t.id).join(), [last, setLast] = useState({});
  useEffect(() => { const off = ids ? ids.split(',').map(t => db.watchList(`teams/${t}/messages`, { order: ['at', 'desc'], limit: 1 }, l => setLast(o => ({ ...o, [t]: l[0] })), () => {})) : []; return () => off.forEach(f => f()); }, [ids]);
  return !!u && Object.entries(last).some(([t, m]) => m && ids.includes(t) && m.uid !== u.uid && m.at > (seen[t] || 0));
}
// Links in messages can be tapped. Links to this app open inside it.
const Rich = ({ text }) => text.split(/(https?:\/\/[^\s<>"]+)/g).map((t, i) => (i % 2 ? (t.startsWith(location.origin + '/') ? <Link to={t.slice(location.origin.length)}>{t.replace(/^https?:\/\//, '')}</Link> : <a href={t} target="_blank" rel="noopener noreferrer">{t.replace(/^https?:\/\//, '')}</a>) : t));
function Messages({ cur }) {
  const u = user.use(), msgs = useList(`teams/${cur}/messages`, { order: ['at', 'desc'], limit: 200 }), [t, setT] = useState(''), box = useRef();
  useEffect(() => { if (box.current) box.current.scrollTop = 1e9; if (msgs?.[0]) markRead(cur, msgs[0].at); }, [msgs?.length]);
  const l = [...(msgs || [])].reverse(), dayOf = t => new Date(t).toDateString(), name = t => (dayOf(t) === dayOf(Date.now()) ? 'Today' : new Date(t).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' }));
  return <div class="chat"><div class="msgs" role="log" ref={box}>{l.map((m, i) => { const first = !i || dayOf(l[i - 1].at) !== dayOf(m.at), same = !first && l[i - 1].uid === m.uid; return <>{first && <p class="dayline" key={'d' + m.id}>{name(m.at)}</p>}<div key={m.id} class={'msg' + (m.uid === u.uid ? ' me' : '') + (same ? ' same' : '')}>{m.uid !== u.uid && !same && <b>{m.name}</b>}<p><Rich text={m.text} /></p><time>{new Date(m.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>{m.uid === u.uid && <IconBtn n="trash" label="Delete message" onClick={attempt(async () => { await db.del(`teams/${cur}/messages/${m.id}`); toast('Message deleted', false, attempt(() => { const { id: x, ...r } = m; return db.set(`teams/${cur}/messages/${x}`, r); })); })} />}</div></>; })}{msgs && !msgs.length && <p class="quiet">No messages yet. Say hello.</p>}</div>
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
export function Settings({ onClose }) {
  const u = user.use(), p = prefs.use(), [tab, setTab] = useState('you'), [name, setName] = useState(u?.name || ''), [use, setUse] = useState(null), [avail, setAvail] = useState(false), [fb, setFb] = useState(false), [adminOpen, setAdminOpen] = useState(false), pick = useRef(), prefPick = useRef();
  const teams = useList(u ? 'teams' : null, { where: [['memberIds', 'array-contains', u?.uid]] });
  useEffect(() => { if (u) api('/usage').then(setUse).catch(() => {}); }, [u?.uid]);
  const backup = attempt(async () => { const l = await new Promise(ok => { let off; off = db.watchList('songs', { where: [['ownerId', '==', u.uid]] }, x => { ok(x); setTimeout(() => off?.()); }); }); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'living-bread-music', songs: l.map(({ id, ownerId, ownerName, ratings, trackId, ...x }) => x) }, null, 1)], { type: 'application/json' })); a.download = `Living Bread Worship songs ${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); });
  const restore = attempt(async f => {
    if (!f) return;
    let j;
    try { j = JSON.parse(await f.text()); } catch { /* handled below */ }
    const inSongs = Array.isArray(j?.songs) ? j.songs : [];
    const inSets = Array.isArray(j?.setlists) ? j.setlists : [];
    if (j?.app !== 'living-bread-music' || (!Array.isArray(j?.songs) && !Array.isArray(j?.setlists))) {
      throw new Error('That isn\'t a backup from this app.');
    }
    const label = [
      inSongs.length && `${inSongs.length} song${inSongs.length === 1 ? '' : 's'}`,
      inSets.length && `${inSets.length} setlist${inSets.length === 1 ? '' : 's'}`,
    ].filter(Boolean).join(' and ');
    if (!await confirmBox(`Add ${label}?`, 'Existing songs with the same title are reused; nothing is replaced.', 'Add')) return;

    const existing = await new Promise(ok => {
      let off;
      off = db.watchList('songs', { where: [['ownerId', '==', u.uid]] }, x => { ok(x); setTimeout(() => off?.()); });
    });
    const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
    const byTitle = new Map();
    for (const s of existing) {
      const k = norm(s.title);
      if (k && !byTitle.has(k)) byTitle.set(k, s);
    }

    let addedSongs = 0, addedSets = 0;
    const ensureSong = async x => {
      const title = String(x.title || 'Untitled').trim() || 'Untitled';
      const k = norm(title);
      if (k && byTitle.has(k)) return byTitle.get(k);
      const tags = Array.isArray(x.tags) ? x.tags.map(String) : [];
      const genre = String(x.genre || '');
      const data = {
        title,
        artist: String(x.artist || ''),
        key: x.key || '',
        bpm: +x.bpm > 0 ? +x.bpm : null,
        beats: +x.beats || 4,
        capo: +x.capo || 0,
        duration: +x.duration || 0,
        genre,
        language: String(x.language || ''),
        tags,
        chart: String(x.chart || ''),
        youtube: M.youtubeId(x.youtube),
        artwork: /^https:/.test(x.artwork) ? x.artwork : generateMinimalThumb(title, tags, genre),
      };
      const id = await createSong(data);
      const created = { ...data, id };
      if (k) byTitle.set(k, created);
      addedSongs++;
      return created;
    };

    for (const x of inSongs) await ensureSong(x);
    for (const s of inSets) {
      const setId = await createSetlist(String(s.title || 'Untitled setlist').trim() || 'Untitled setlist', String(s.date || ''));
      for (const it of s.items || []) {
        const base = await ensureSong(it);
        const cur = await db.get('setlists/' + setId);
        await addSong(cur, { ...base, key: it.key || base.key || '', chart: it.chart || base.chart || '' }, null);
      }
      addedSets++;
    }

    const doneLabel = [
      addedSongs && `${addedSongs} song${addedSongs === 1 ? '' : 's'}`,
      addedSets && `${addedSets} setlist${addedSets === 1 ? '' : 's'}`,
    ].filter(Boolean).join(' and ');
    toast(doneLabel ? `Added ${doneLabel}` : 'All songs were already in your library');
  });
  return <Modal title="Preferences" onClose={onClose} wide>
    <Tabs label="Preferences" value={tab} onChange={setTab} items={[['you', 'You'], ['playing', 'Playing'], ['storage', 'Storage']]} />
    {tab === 'you' && <>{u && <form class="field" onSubmit={attempt(async e => { e.preventDefault(); await auth.rename(name.trim() || 'Someone'); toast('Name saved'); })}><span id="yn">Your name</span><span class="row tight"><input aria-labelledby="yn" value={name} onInput={e => setName(e.target.value)} /><button>Save name</button></span></form>}
      <div class="field"><span>Colors</span><Choice label="Colors" value={p.theme} onChange={theme => setPref({ theme })} items={[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark'], ['oled', 'OLED']]} /></div>
      <label class="slider">App text size <output>{Math.round((p.uiScale ?? 1) * 100)}%</output><input type="range" min="0.85" max="1.3" step="0.05" value={p.uiScale ?? 1} onInput={e => setPref({ uiScale: +e.target.value })} /></label>
      {u && <button class="self" onClick={() => { onClose(); profileModal.set(true); }}>Edit my role & profile</button>}
      {u && <button class="self" onClick={() => setAvail(true)}>Can't serve dates</button>}
      <button class="self" onClick={() => setFb(true)}>Feedback / bug report</button>
      {u && <button class="self" onClick={() => setAdminOpen(true)}>Super Admin & team roles</button>}
      {u && !isLocal && u.verified === false && <div class="hint col"><p>Your email isn't confirmed yet. You can use the app, but sharing backing tracks needs it. Look in your spam folder too.</p><button class="self" onClick={attempt(async () => { await auth.verify(); toast('Confirmation email sent'); })}>Send the email again</button></div>}
      {u && <ActiveDevicesSection />}
      {u && !isLocal && <button class="self" onClick={attempt(async () => { await removeSession(u); await auth.signOut(); onClose(); go('/'); })}>Sign out</button>}</>}
    {tab === 'playing' && <><div class="grid2"><div class="field"><span>Count-in</span><Choice label="Count-in" value={p.countIn} onChange={countIn => setPref({ countIn })} items={[[0, 'Off'], [1, '1 bar'], [2, '2 bars']]} /></div><div class="field"><span>Hear the chords: beats on each</span><Choice label="Beats" value={p.chordBeats} onChange={chordBeats => setPref({ chordBeats })} items={[[1, '1'], [2, '2'], [4, '4']]} /></div></div>
      <label class="slider">Click volume<input type="range" min="0" max="1.25" step="0.01" value={p.clickVolume} onInput={e => setPref({ clickVolume: +e.target.value })} /></label>
      <label class="switch"><input type="checkbox" checked={p.follow} onChange={e => setPref({ follow: e.target.checked })} /><span><b>Scroll with the recording</b><small>Keeps the line being sung in view.</small></span></label>
      <label class="switch"><input type="checkbox" checked={p.autoNext} onChange={e => setPref({ autoNext: e.target.checked })} /><span><b>Go to the next song when a track ends</b><small>Only while playing through a setlist.</small></span></label>
      <label class="switch"><input type="checkbox" checked={p.split} onChange={e => setPref({ split: e.target.checked })} /><span><b>Click on the left, music on the right</b><small>Sends the click to the drummer and the track to the speakers with one cable.</small></span></label>
      <label class="switch"><input type="checkbox" checked={p.mono} onChange={e => setPref({ mono: e.target.checked })} /><span><b>Light playback</b><small>Uses half the memory. Best left on for phones.</small></span></label>
      <label class="switch"><input type="checkbox" checked={!!p.showPractice} onChange={e => setPref({ showPractice: e.target.checked })} /><span><b>Show practice tools</b><small>Shows "My practice" checklists and speed-building controls.</small></span></label>
      <label class="switch"><input type="checkbox" checked={p.flash} onChange={e => setPref({ flash: e.target.checked })} /><span><b>Flash the screen edge on the beat</b><small>See the click without hearing it. It runs whenever the click is on.</small></span></label>
      <label class="switch"><input type="checkbox" checked={!!p.chordColors} onChange={e => setPref({ chordColors: e.target.checked })} /><span><b>Color-code chord functions</b><small>Subtle pastel highlights for I, IV, V, and vi chords.</small></span></label>
      <label class="switch"><input type="checkbox" checked={!!p.collapseRepeats} onChange={e => setPref({ collapseRepeats: e.target.checked })} /><span><b>Collapse repeated sections</b><small>Condense duplicate Chorus/Verse blocks on small screens.</small></span></label>
      <label class="switch"><input type="checkbox" checked={p.showClock !== false} onChange={e => setPref({ showClock: e.target.checked })} /><span><b>Show clock in Perform header</b><small>Subtle stage clock for keeping transitions tight.</small></span></label>
      <label class="switch"><input type="checkbox" checked={!!p.showMoodTags} onChange={e => setPref({ showMoodTags: e.target.checked })} /><span><b>Show mood & style filter tags</b><small>Shows Fast Praise, Slow Worship, Altar, etc. on the Songs page.</small></span></label>
      <label class="switch"><input type="checkbox" checked={!!p.showTemplates} onChange={e => setPref({ showTemplates: e.target.checked })} /><span><b>Show setlist templates</b><small>Shows the Template button on the Setlists page.</small></span></label>
      <label class="field"><span>Extra chord search websites</span><textarea rows={2} value={p.extraChordSites || ''} onInput={e => setPref({ extraChordSites: e.target.value })} placeholder="e.g. praisecharts.com, songselect.ccli.com" /><small>One domain per line or comma-separated. Appears in Add a Song.</small></label>
      <button class="self" onClick={() => panel.set('midi')}>Pedals, MIDI and shortcuts</button></>}
    {tab === 'storage' && <>{use && <><p>The band has used {size(use.used)} of {size(use.limit)} for shared backing tracks. It's free, and stops when full.</p><progress value={use.used / use.limit} aria-label="Storage used" /></>}
      {u && <div class="field"><span>Your songs</span><div class="row"><button onClick={backup}>Save a backup</button><button onClick={() => pick.current.click()}>Add from a backup</button><input ref={pick} hidden type="file" accept=".json" onChange={e => { restore(e.target.files[0]); e.target.value = ''; }} /><button onClick={() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'living-bread-prefs', prefs: prefs.get() }, null, 1)], { type: 'application/json' })); a.download = 'Living Bread Worship preferences.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }}>Export prefs</button><button onClick={() => prefPick.current.click()}>Import prefs</button><input ref={prefPick} hidden type="file" accept=".json" onChange={attempt(async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const j = JSON.parse(await f.text()); const clean = validatePrefsBackup(j?.prefs || j); if (!clean || !Object.keys(clean).length) throw new Error('Invalid preferences file.'); setPref(clean); toast('Preferences restored'); })} /></div><small>Backups hold words, chords and details, not backing tracks.</small></div>}
      <div class="field"><span>This device</span><div class="row"><button class="main" onClick={() => { onClose(); go('/storage'); }}><Icon n="saved" />Manage saved tracks</button><button onClick={attempt(async () => { await unpinAll(); await offline.clear(); toast('Downloads removed'); })}>Remove downloads</button><button onClick={attempt(async () => { await caches.delete('livingbread-model'); toast('Splitter removed. It downloads again when you need it.'); })}>Remove the splitter</button></div></div></>}
  {avail && <AvailabilityPanel onClose={() => setAvail(false)} />}{fb && <FeedbackModal onClose={() => setFb(false)} />}{adminOpen && <AdminPanel teams={teams || []} onClose={() => setAdminOpen(false)} />}</Modal>;
}
export function MidiPage({ onClose }) {
  const m = midi.use(), p = prefs.use();
  return <Modal title="Pedals, MIDI and shortcuts" onClose={() => { midi.set(o => ({ ...o, learning: null })); onClose(); }} wide><p>Bluetooth page-turn pedals work without any setup. MIDI pedalboards and keyboards need assigning once.</p>
    {m.state === 'unsupported' ? <p class="bad">This browser can't use MIDI. Use Chrome or Edge on a computer or Android. Safari on iPhone and iPad doesn't support it.</p> : m.state === 'denied' ? <p class="bad">MIDI access was blocked. Allow it in the browser's site settings, then reload.</p>
      : m.state === 'on' ? <p>{m.inputs.length ? `Connected: ${m.inputs.join(', ')}.` : 'No controllers found. Plug one in and it will appear here.'} {m.last && `Last message: ${m.last}.`}</p> : <button class="main self" onClick={connectMidi}>Connect MIDI</button>}
    <ul class="list">{ACTIONS.map(([id, name]) => { const keys = Object.entries(p.midi).filter(([, a]) => a === id).map(([k]) => k), key = { toggle: 'Space', nextSection: 'Page Down', prevSection: 'Page Up', nextSong: 'Right arrow', prevSong: 'Left arrow', loop: 'L', click: 'M', restart: 'Home' }[id]; return <li class="item" key={id}><span class="names"><b>{name}</b><span>{[key && `${key} key`, ...keys].filter(Boolean).join(', ') || 'Not set'}</span></span>{m.state === 'on' && <button aria-pressed={m.learning === id} onClick={() => midi.set(o => ({ ...o, learning: o.learning === id ? null : id }))}>{m.learning === id ? 'Press a pedal' : 'Assign'}</button>}{keys.length > 0 && <IconBtn n="x" label={`Clear ${name}`} onClick={() => setPref({ midi: Object.fromEntries(Object.entries(p.midi).filter(([, a]) => a !== id)) })} />}</li>; })}</ul></Modal>;
}
export function SignIn({ onClose }) {
  const u = user.use(), [mode, setMode] = useState('in'), [f, setF] = useState({ name: '', email: '', pw: '' }), [err, setErr] = useState(''), [busy, setBusy] = useState(false), up = k => e => setF({ ...f, [k]: e.target.value });
  // Google refuses to sign people in inside Messenger, Facebook and Instagram.
  const inside = /FBAN|FBAV|FB_IAB|Instagram|Line\//.test(navigator.userAgent);
  useEffect(() => { if (u) onClose(); }, [u]);
  const run = async p => { setErr(''); setBusy(true); try { await p(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const inner = <>{inside && <p class="hint">Google sign-in doesn't work inside Messenger or Facebook. Open the menu and choose "Open in browser", or use your email below.</p>}
    <button class="main big" disabled={busy || inside} onClick={() => run(auth.google)}>Continue with Google</button><p class="or"><span>or</span></p>
    <form onSubmit={e => { e.preventDefault(); run(async () => { if (mode === 'in') await auth.signIn(f.email, f.pw); else { const sent = await auth.signUp(f.email, f.pw, f.name.trim()); toast(sent ? 'Account created. Check your email for a link to confirm your address.' : 'Account created, but the confirmation email couldn\'t be sent. Send it again from Preferences.'); } }); }}>
      {mode === 'up' && <Field label="Name"><input required autoComplete="name" value={f.name} onInput={up('name')} /></Field>}<Field label="Email"><input required type="email" autoComplete="email" value={f.email} onInput={up('email')} /></Field><Field label="Password"><input required type="password" minLength="6" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={f.pw} onInput={up('pw')} /></Field>
      {err && <p class="bad" role="alert">{err}</p>}<div class="row spread"><button disabled={busy}>{mode === 'in' ? 'Sign in with email' : 'Create account'}</button>{mode === 'in' && <button type="button" class="plain" onClick={() => (f.email ? run(async () => { await auth.reset(f.email); toast('Password reset email sent'); }) : setErr('Type your email first.'))}>Forgot password</button>}</div></form>
    <button class="plain" onClick={() => { setErr(''); setMode(mode === 'in' ? 'up' : 'in'); }}>{mode === 'in' ? 'New here? Create an account' : 'Already have an account? Sign in'}</button></>;
  return <Modal title={mode === 'in' ? 'Sign in' : 'Create your account'} onClose={onClose}>{inner}</Modal>;
}
