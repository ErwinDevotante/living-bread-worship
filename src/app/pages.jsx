import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as M from './music.js';
import { auth, db, drop, isLocal, newId, remove, union } from './store.js';
import { offline } from './audio/engine.js';
import { EditItem, SongEdit, openAdd } from './add.jsx';
import { LANGS, addSong, createSetlist, createSong, day, ensureMainTeam, log, newest, nextSunday, propagateSongToSetlists, putItems, syncAllSetlistsWithLibrary, syncDirectory, today, transposeText, useAppRole, useDirectory } from './data.js';
import { ACTIONS, connectMidi, midi } from './midi.js';
import { Chart, SongView } from './song.jsx';
import { InstallCard } from './tools.jsx';
import { Arrange, Flow, History, Insights, Practice, QR, Ring, SaveOffline, Sky, Verse, partOfDay, toCalendar, useReady } from './extras.jsx';
import { BandStrip, StageBand } from './stage-art.jsx';
import { AdminPanel, CopySetlistButton, DuplicateFinder, FeedbackModal, LiveBanner, QuickMoodChips, RestedReport, SetlistQRModal, TemplatePicker } from './qol.jsx';
import { DEFAULT_CHORD_DIRECTORIES, canEditChatMessage, formatSetlistChat, getChordDirectories, keyChangedFromHistory, normalizeDomain, pivotChord, restedSongs, splitMedleyParts, validatePrefsBackup } from './qol-utils.js';
import { CHAT_REACTIONS, TEAM_ID, TEAM_NAME, TOPICS, canManageRecord, detectTopic, extractMentions, isAllCapsTitle, isLeaderOrAdmin, parseDateParts, roleEmoji, roleLabel, smartTitleCase } from './worship-utils.js';
import { arrange } from './flow.js';
import { pins, pinning, refreshPins, unpinAll, useSet, useSets } from './pins.js';
import { TEAM_ROLES } from './onboarding.jsx';
import { ActiveDevicesSection, removeSession } from './sessions.jsx';
import { TrackModal, deleteTrack, saveTrack, size } from './track.jsx';
import { DEFAULT_COMPANION_URL, downloadCompanionLauncher, getCloudGpuUrl, getCompanionUrl, normalizeServerUrl, probeCompanion, setCloudGpuUrl, setCompanionUrl } from './local-server.js';
import { Art, Choice, Empty, Face, Field, Icon, IconBtn, Link, Loading, MemberName, Menu, Modal, SetDateBadge, Tabs, api, attempt, config, confirmBox, go, needUser, panel, prefs, rating, recent, setPref, share, store, toast, useAction, useDoc, useLastSynced, useList, useNet, user } from './ui.jsx';

const has = (s, q) => `${s.title} ${s.artist} ${(s.tags || []).join(' ')} ${s.genre || ''}`.toLowerCase().includes(q.toLowerCase());
const mins = items => Math.round((items || []).reduce((a, s) => a + (s.duration || 240), 0) / 60);
const Missing = ({ what }) => { const on = useNet(); return <Empty title={on ? `This ${what} isn't available` : `This ${what} isn't on this device`}><p>{on ? 'It may have been deleted, or it\'s private.' : 'You\'re offline. Connect to open it, then save it for next time.'}</p><div class="row">{!user.get() && on && <button class="main" onClick={() => panel.set('signin')}>Sign in</button>}<button onClick={() => go('/')}>Go home</button></div></Empty>; };

const ago = d => { const n = Math.round((new Date(today() + 'T12:00') - new Date(d + 'T12:00')) / 864e5); return n < 1 ? 'today' : n < 7 ? `${n} day${n > 1 ? 's' : ''} ago` : n < 60 ? `${Math.round(n / 7)} week${n > 10 ? 's' : ''} ago` : `${Math.round(n / 30)} months ago`; };
function SongRow({ s, sung, showLastSung = true, creator, children }) {
  const r = rating(s);
  const subParts = [s.artist || 'Unknown artist', showLastSung && sung && `Sung ${ago(sung)}`, creator && `by ${roleEmoji(creator.role)} ${creator.name || s.ownerName}`].filter(Boolean);
  return <li class="item"><Link to={'/songs/' + s.id} class="hit"><Art src={s.artwork} title={s.title} song={s} /><span class="names"><b>{s.title}</b><span>{subParts.join(' · ')}</span></span>{s.key && <span class="keytag">{s.key}</span>}</Link>
    <span class="facts">{r.n > 0 && <span class="stars"><Icon n="star" fill="currentColor" />{r.avg.toFixed(1)} ({r.n})</span>}</span>{children}</li>;
}
/* ---------- home ---------- */
const until = date => { const n = Math.round((new Date(date + 'T12:00') - new Date(today() + 'T12:00')) / 864e5); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n < 7 ? new Date(date + 'T12:00').toLocaleDateString(undefined, { weekday: 'long' }) : `In ${n} days`; };
export function Home() {
  const u = user.use(), appRole = useAppRole(), canEdit = isLeaderOrAdmin(appRole), p = prefs.use(), sets = useSets(), songs = useList(u && 'songs', { order: ['updatedAt', 'desc'], limit: 400 }), kept = pins.use(), syncedAt = useLastSynced(), [saving, setSaving] = useState(false), [making, setMaking] = useState(false), [refreshing, setRefreshing] = useState(false), seen = recent.get();
  const pullStart = useRef(0);
  const doRefresh = async () => { if (refreshing) return; setRefreshing(true); try { await refreshPins(); toast('Synced with church library'); } finally { setRefreshing(false); } };
  if (!u) return <div class="page welcome"><img src="/logo.webp" alt="Jesus the Living Bread Church" width="200" height="200" /><h1>Songs for the worship team</h1><p>Chords, setlists and backing tracks for Jesus the Living Bread Church. Sign in to see this week's songs.</p><div class="row"><button class="main big" onClick={() => panel.set('signin')}>Sign in</button><Link class="btn big" to="/songs">Look at songs</Link></div><div class="welcome-stage"><StageBand id="welcome" /></div></div>;
  if (sets === undefined) return <Loading />;
  const soon = sets.filter(s => s.date && s.date >= today()).sort((a, b) => a.date.localeCompare(b.date)), next = soon[0], items = next?.items || [], late = partOfDay();
  const hour = new Date().getHours(), hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const syncLabel = syncedAt ? `Synced ${new Date(syncedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : (isLocal ? 'Local offline mode' : 'Ready');
  return <div class="page home" onTouchStart={e => { pullStart.current = scrollY === 0 && e.touches.length === 1 ? e.touches[0].clientY : 0; }} onTouchEnd={e => { if (pullStart.current && e.changedTouches[0].clientY - pullStart.current > 85) doRefresh(); pullStart.current = 0; }}><div class="titlebar"><div class="home-greet"><p class="hello">{hello}{!isLocal && u.name && `, ${u.name.split(' ')[0]}`}</p><button type="button" class="sync-pill" onClick={doRefresh} disabled={refreshing} aria-label="Refresh sync"><Icon n="refresh" /><span>{refreshing ? 'Syncing…' : syncLabel}</span></button>{items.length > 0 && <button type="button" class={'offline-mini-btn' + (kept[next.id] ? ' saved' : '')} onClick={() => setSaving(true)} title={kept[next.id] ? 'Saved offline — works with no internet' : 'Save this service offline'} aria-label={kept[next.id] ? 'Saved offline' : 'Save offline'}><Icon n={kept[next.id] ? 'saved' : 'download'} /></button>}</div><button class="findbtn" onClick={() => panel.set('find')}><Icon n="search" />Find a song or setlist</button></div>
    <LiveBanner sets={sets} />
    <section class={'service ' + late}><Sky at={late} />
      <div class="about">{next ? <><p class="when">{until(next.date)}, {day(next.date).replace(/^\w+,? /, '')}</p><h1>{next.title}</h1><MyPart set={next} /></> : <><h1>Nothing planned yet</h1><p>{canEdit ? 'Make a setlist for the next service and it will wait for you here.' : 'When a leader posts the next service lineup, it will show up here.'}</p></>}</div>
      {items.length > 0 && <ol class="hymnboard" aria-label="Songs for this service">{items.slice(0, items.length > 6 ? 5 : 6).map((i, n) => <li key={i.id}><Link to={`/perform/${next.id}/${i.id}`}><i>{n + 1}</i><b>{i.title}</b><span>{i.key || '?'}</span></Link></li>)}{items.length > 6 && <li><Link to={'/setlists/' + next.id}><b>and {items.length - 5} more</b><Icon n="next" /></Link></li>}</ol>}
      <div class="row acts">{!next ? (canEdit ? <button class="main big" onClick={() => setMaking(true)}>Plan the next service</button> : <button class="big" onClick={() => go('/songs')}>Browse songs</button>) : items.length > 0 ? <><button class="main big" onClick={() => go(`/perform/${next.id}/${items[0].id}`)}><Icon n="play" />Start</button><button class="big" onClick={() => go('/setlists/' + next.id)}>Open setlist</button></> : <button class="main big" onClick={() => go('/setlists/' + next.id)}>{canEdit ? 'Add songs' : 'Open setlist'}</button>}</div></section>
    {items.length > 0 && p.showPractice && <div class="single-mini"><ReadyCard set={next} /></div>}
    {saving && next && <SaveBox set={next} onClose={() => setSaving(false)} />}
    <InstallCard />
    <nav class="quickacts" aria-label="Shortcuts">{canEdit && <button onClick={() => openAdd()}><Icon n="plus" />Add a song</button>}{canEdit && <button onClick={() => setMaking(true)}><Icon n="list" />New setlist</button>}<button onClick={() => panel.set('tools')}><Icon n="tune" />Tuner</button><button onClick={() => go('/storage')}><Icon n="saved" />Saved tracks</button></nav>
    {soon.length > 1 && <section><h2>Coming up</h2><ul class="list">{soon.slice(1, 4).map(s => <SetRow s={s} key={s.id} />)}</ul></section>}
    <section><div class="titlebar"><h2>{p.showPractice ? 'Practice' : 'Recent songs'}</h2><Link to="/songs">All songs</Link></div>{seen.length ? <ul class="tiles">{seen.map(s => <li key={s.id}><Link to={'/songs/' + s.id}><Art src={s.artwork} title={s.title} song={s} /><span class="names"><b>{s.title}</b><span>{s.artist}</span></span>{s.key && <span class="keytag">{s.key}</span>}</Link></li>)}</ul> : <p class="quiet">Songs you open will show up here.</p>}</section>
    <div class="home-stage-accent" aria-hidden="true"><BandStrip /></div>
    <Verse />
    {making && canEdit && <NewSetlist onClose={() => setMaking(false)} />}</div>;
}
function ReadyCard({ set }) { const r = useReady(set), of = set.items.length; return <button class="minicard" onClick={() => go('/setlists/' + set.id)}><Ring n={r.n} of={of} /><span class="names"><b>{r.n === of ? 'Ready to go' : 'My practice'}</b><span class="wrap">{r.n === of ? 'You know every song' : 'Mark the songs you know'}</span></span></button>; }
function SaveBox({ set, onClose }) { const tracks = useDoc(`setlists/${set.id}/private/tracks`); return tracks === undefined ? null : <SaveOffline set={set} tracks={tracks} onClose={onClose} />; }
// Says it plainly when you're on for a service.
function MyPart({ set }) { const u = user.use(), d = useDoc(u ? `setlists/${set.id}/private/roster` : null), me = (u?.name || '').toLowerCase().trim(), l = me && !isLocal ? (d?.list || []).filter(x => x.name.toLowerCase().split(/\s*,\s*/).some(n => n && (n === me || n === me.split(' ')[0]))).map(x => `${roleEmoji(x.role)} ${x.role.toLowerCase()}`) : []; return l.length ? <p class="mypart">You're on {l.join(' and ')}</p> : null; }
/* ---------- songs ---------- */
const delSong = attempt(async s => {
  if (!await confirmBox('Delete this song?', `"${s.title}" and its backing track will be deleted for the whole team. Setlists keep the chords, but not the backing track.`, 'Delete song')) return false;
  if (s.trackId) { const t = await db.get('tracks/' + s.trackId); if (t) await deleteTrack(t, true); }
  await db.del('songs/' + s.id); recent.drop(s.id); toast('Song deleted'); return true;
});
export function Songs() {
  const u = user.use(), p = prefs.use(), appRole = useAppRole(), dir = useDirectory();
  const dirByUid = useMemo(() => Object.fromEntries((dir || []).map(m => [m.id, m])), [dir]);
  const [q, setQ] = useState(''), [tab, setTab] = useState('all'), [sort, setSort] = useState('new'), [lang, setLang] = useState(''), [tag, setTag] = useState(''), [topicFilter, setTopicFilter] = useState(''), [missingFilter, setMissingFilter] = useState('');
  const [stats, setStats] = useState(false), [showDups, setShowDups] = useState(false), [showRested, setShowRested] = useState(false), [selecting, setSelecting] = useState(false), [picked, setPicked] = useState(() => new Set()), [bulkTopic, setBulkTopic] = useState(''), [bulkLang, setBulkLang] = useState(''), [bulkTag, setBulkTag] = useState(''), [medleySong, setMedleySong] = useState(null), sets = useSets();
  const library = useList(u ? 'songs' : 'songs', u ? { order: ['updatedAt', 'desc'], limit: 400 } : { where: [['public', '==', true]], order: ['updatedAt', 'desc'], limit: 300 });
  const sung = useMemo(() => {
    const m = {};
    const byId = new Map((library || []).map(s => [s.id, s]));
    const mark = (id, date) => { if (id && !(m[id] > date)) m[id] = date; };
    for (const s of sets || []) {
      if (s.date && s.date <= today()) {
        for (const i of s.items || []) {
          mark(i.songId, s.date);
          const linked = Array.isArray(i.medleyIds) ? i.medleyIds : (Array.isArray(byId.get(i.songId)?.medleyIds) ? byId.get(i.songId).medleyIds : []);
          for (const mid of linked) mark(mid, s.date);
        }
      }
    }
    return m;
  }, [sets, library]);
  const saved = useList(u && `users/${u.uid}/saved`, u ? { limit: 400 } : null);
  useEffect(() => {
    if (u && Array.isArray(library) && Array.isArray(sets) && sets.length) {
      syncAllSetlistsWithLibrary(library, sets, u, appRole).catch(() => {});
    }
  }, [u?.uid, appRole, library?.length, sets?.length]);
  const pools = { all: library, mine: library?.filter(s => s.ownerId === u?.uid), saved };
  const all = pools[tab];
  const tags = [...new Set((all || []).flatMap(s => [...(s.tags || []), s.genre].filter(Boolean)))].sort();
  const showLastSung = p.showLastSung !== false;
  const list = (all || [])
    .filter(s => {
      if (!has(s, q)) return false;
      if (lang && s.language !== lang) return false;
      if (tag && !(s.tags?.includes(tag) || s.genre === tag)) return false;
      if (topicFilter && (s.topic || detectTopic(s)) !== topicFilter) return false;
      if (missingFilter === 'nochart' && (s.chart || '').trim()) return false;
      if (missingFilter === 'nokey' && s.key) return false;
      if (missingFilter === 'nobpm' && Number(s.bpm) > 0) return false;
      return true;
    })
    .sort({ new: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0), az: (a, b) => a.title.localeCompare(b.title), rating: (a, b) => rating(b).avg - rating(a).avg || rating(b).n - rating(a).n, popular: (a, b) => rating(b).n - rating(a).n, rest: (a, b) => (sung[a.id] || '').localeCompare(sung[b.id] || '') }[sort]);
  const allCaps = (library || []).filter(s => (isAllCapsTitle(s.title) || isAllCapsTitle(s.artist)) && canManageRecord(s, u, appRole));
  const fixAllCaps = attempt(async () => {
    if (!allCaps.length) return;
    if (!await confirmBox('Fix ALL CAPS titles & artists?', `Convert ${allCaps.length} song${allCaps.length > 1 ? 's' : ''} to Smart Title Case (keeping acronyms and sacred words)?`, 'Fix titles')) return;
    for (const s of allCaps) {
      const patch = {
        ...(isAllCapsTitle(s.title) ? { title: smartTitleCase(s.title) } : {}),
        ...(isAllCapsTitle(s.artist) ? { artist: smartTitleCase(s.artist) } : {}),
        updatedAt: Date.now(),
      };
      await db.update('songs/' + s.id, patch);
      await propagateSongToSetlists({ ...s, ...patch }, {}, u, appRole);
    }
    toast(`Updated ${allCaps.length} song${allCaps.length > 1 ? 's' : ''}`);
  });
  const togglePick = sid => setPicked(prev => { const n = new Set(prev); if (n.has(sid)) n.delete(sid); else n.add(sid); return n; });
  const applyBulk = attempt(async () => {
    const targets = (library || []).filter(s => picked.has(s.id) && canManageRecord(s, u, appRole));
    if (!targets.length) return toast('Select at least one song you can edit.', true);
    const cleanTag = bulkTag.trim();
    if (!bulkTopic && !bulkLang && !cleanTag) return toast('Choose a topic, language, or tag to apply.', true);
    let count = 0;
    for (const s of targets) {
      const patch = {};
      if (bulkTopic && s.topic !== bulkTopic) patch.topic = bulkTopic;
      if (bulkLang && s.language !== bulkLang) patch.language = bulkLang;
      if (cleanTag && !(s.tags || []).includes(cleanTag)) patch.tags = [...(s.tags || []), cleanTag];
      if (!Object.keys(patch).length) continue;
      patch.updatedAt = Date.now();
      await db.update('songs/' + s.id, patch);
      await propagateSongToSetlists({ ...s, ...patch }, {}, u, appRole);
      count++;
    }
    setPicked(new Set()); setBulkTopic(''); setBulkLang(''); setBulkTag(''); setSelecting(false);
    toast(count ? `Updated ${count} song${count === 1 ? '' : 's'}` : 'Selected songs already matched');
  });
  const bulkFixCaps = attempt(async () => {
    const targets = (library || []).filter(s => picked.has(s.id) && canManageRecord(s, u, appRole));
    let count = 0;
    for (const s of targets) {
      const nextT = smartTitleCase(s.title || ''), nextA = s.artist ? smartTitleCase(s.artist) : '';
      if (nextT === s.title && nextA === (s.artist || '')) continue;
      const patch = { title: nextT, artist: nextA, updatedAt: Date.now() };
      await db.update('songs/' + s.id, patch);
      await propagateSongToSetlists({ ...s, ...patch }, {}, u, appRole);
      count++;
    }
    toast(count ? `Fixed CAPS on ${count} song${count === 1 ? '' : 's'}` : 'No case changes needed');
  });
  const isLeader = isLeaderOrAdmin(appRole);
  const n = k => { const c = pools[k]?.filter(s => has(s, q)).length; return c ? ` ${c}` : ''; }, add = () => openAdd({ q });
  return <div class="page"><div class="titlebar"><h1>Songs</h1><div class="songs-toolbar"><button onClick={() => go('/storage')}><Icon n="saved" />Saved</button>{u && <button onClick={() => setStats(true)}><Icon n="chart" />Stats</button>}{u && <button onClick={() => setShowRested(true)}>Rested</button>}{u && isLeader && <button onClick={() => setShowDups(true)}>Duplicates</button>}{u && isLeader && <button aria-pressed={selecting} onClick={() => { setSelecting(x => !x); setPicked(new Set()); }}>{selecting ? 'Done' : 'Select'}</button>}{isLeader && allCaps.length > 0 && <button onClick={fixAllCaps}>Fix CAPS ({allCaps.length})</button>}{isLeader && <button class="main wideonly" onClick={add}><Icon n="plus" />Add a song</button>}</div></div>
    <label class="searchbox"><Icon n="search" /><input id="find" type="search" placeholder="Search by title, artist or tag" aria-label="Search songs" value={q} onInput={e => setQ(e.target.value)} /></label>
    <div class="quick-filter-chips" role="group" aria-label="Quick filters">
      {['Tagalog', 'English'].map(l => <button key={l} type="button" class={lang === l ? 'on' : ''} onClick={() => setLang(cur => (cur === l ? '' : l))}>{l}</button>)}
      <button type="button" class={missingFilter === 'nochart' ? 'on' : ''} onClick={() => setMissingFilter(c => (c === 'nochart' ? '' : 'nochart'))}>No Chart</button>
      <button type="button" class={missingFilter === 'nokey' ? 'on' : ''} onClick={() => setMissingFilter(c => (c === 'nokey' ? '' : 'nokey'))}>No Key</button>
      <button type="button" class={missingFilter === 'nobpm' ? 'on' : ''} onClick={() => setMissingFilter(c => (c === 'nobpm' ? '' : 'nobpm'))}>No BPM</button>
    </div>
    {p.showMoodTags && <QuickMoodChips value={tag} onChange={setTag} />}
    {isLeader && selecting && <div class="bulk-bar">
      <b>{picked.size} selected</b>
      <select aria-label="Bulk topic" value={bulkTopic} onChange={e => setBulkTopic(e.target.value)}><option value="">Set topic…</option>{TOPICS.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
      <select aria-label="Bulk language" value={bulkLang} onChange={e => setBulkLang(e.target.value)}><option value="">Set language…</option>{LANGS.map(l => <option key={l} value={l}>{l}</option>)}</select>
      <input placeholder="Add tag…" value={bulkTag} onInput={e => setBulkTag(e.target.value)} />
      <button type="button" class="main" disabled={!picked.size} onClick={applyBulk}>Apply</button>
      <button type="button" disabled={!picked.size} onClick={bulkFixCaps}>Fix CAPS</button>
    </div>}
    <div class="titlebar"><Tabs label="Which songs" value={tab} onChange={t => { setTab(t); setTag(''); }} items={[['all', 'All Songs' + n('all')], ['mine', 'Added by Me' + n('mine'), !u], ['saved', 'Saved' + n('saved'), !u]]} />
      <div class="row filters">
        <select aria-label="Topic" value={topicFilter} onChange={e => setTopicFilter(e.target.value)}><option value="">All topics</option>{TOPICS.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
        {tags.length > 0 && <select aria-label="Tag or genre" value={tag} onChange={e => setTag(e.target.value)}><option value="">All tags</option>{tags.map(t => <option>{t}</option>)}</select>}
        <select aria-label="Language" value={lang} onChange={e => setLang(e.target.value)}><option value="">All languages</option>{LANGS.map(l => <option>{l}</option>)}</select>
        <select aria-label="Sort" value={sort} onChange={e => setSort(e.target.value)}><option value="new">Newest</option><option value="az">A to Z</option><option value="rest">Not sung lately</option><option value="popular">Most rated</option><option value="rating">Top rated</option></select>
      </div></div>
    {all === undefined ? <Loading /> : list.length ? <ul class="list">{list.slice(0, 200).map(s => {
      const canEdit = canManageRecord(s, u, appRole);
      const creator = dirByUid[s.ownerId] || (s.ownerName ? { name: s.ownerName, role: '' } : null);
      const isSlash = splitMedleyParts(s.title).length >= 2;
      return <SongRow s={s} sung={sung[s.id]} showLastSung={showLastSung} creator={creator} key={s.id}>
        {selecting && canEdit && <input type="checkbox" class="bulk-check" aria-label={`Select ${s.title}`} checked={picked.has(s.id)} onChange={() => togglePick(s.id)} />}
        {s.trackId && <span class="tag">Track</span>}
        {Array.isArray(s.medleyIds) && s.medleyIds.length > 0 && <span class="tag" title="Linked medley songs">{s.medleyIds.length} linked</span>}
        {!selecting && (canEdit ? <Menu label={`More for ${s.title}`} items={[['edit', 'Edit', () => go(`/songs/${s.id}/edit`)], isSlash && ['link', 'Link medley songs', () => setMedleySong(s)], ['trash', 'Delete', () => delSong(s), true]].filter(Boolean)} /> : tab === 'saved' ? <Menu label={`More for ${s.title}`} items={[['x', 'Remove from saved', attempt(() => db.del(`users/${u.uid}/saved/${s.id}`))]]} /> : null)}
      </SongRow>;
    })}</ul>
      : q || tag || lang || topicFilter || missingFilter ? <Empty title="No songs match">{u && isLeader && q && <button class="main" onClick={add}>Add "{q}"</button>}</Empty>
        : <Empty title={{ all: 'No songs yet', mine: 'You haven\'t added a song yet', saved: 'Nothing saved yet' }[tab]}><p>{{ all: isLeader ? 'Songs added here are shared with the whole church worship team.' : 'Leaders will add songs here for the whole worship team.', mine: 'Songs you add as a leader appear here.', saved: 'Bookmark songs from the church library to find them quickly.' }[tab]}</p>{u && isLeader && tab !== 'saved' && <button class="main" onClick={add}>Add a song</button>}</Empty>}
    {stats && <Insights sets={sets} songs={library} onClose={() => setStats(false)} />}
    {showDups && isLeader && <DuplicateFinder songs={library} sets={sets} onClose={() => setShowDups(false)} />}
    {showRested && <RestedReport songs={library} sets={sets} onClose={() => setShowRested(false)} />}
    {medleySong && isLeader && <MedleyLinkModal song={medleySong} library={library || []} onClose={() => setMedleySong(null)} />}
  </div>;
}
function MedleyLinkModal({ song, library, onClose }) {
  const u = user.use(), appRole = useAppRole();
  const parts = splitMedleyParts(song.title);
  const [selected, setSelected] = useState(() => new Set(Array.isArray(song.medleyIds) ? song.medleyIds : []));
  const candidates = library.filter(x => x.id !== song.id && parts.some(pt => (x.title || '').toLowerCase().includes(pt.toLowerCase()))).concat(
    library.filter(x => x.id !== song.id && !parts.some(pt => (x.title || '').toLowerCase().includes(pt.toLowerCase()))).slice(0, 20),
  );
  const toggle = id => setSelected(p => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const save = attempt(async () => {
    const medleyIds = [...selected], updatedAt = Date.now();
    await db.update('songs/' + song.id, { medleyIds, updatedAt });
    await propagateSongToSetlists({ ...song, medleyIds, updatedAt }, {}, u, appRole).catch(() => {});
    toast('Linked medley songs');
    onClose();
  });
  return <Modal title={`Link medley songs: ${song.title}`} onClose={onClose} wide>
    <p class="quiet">Detected parts: {parts.join(' · ')}. Linked songs get credited as sung when this medley is scheduled.</p>
    <ul class="list">{candidates.slice(0, 30).map(c => <li class="item" key={c.id}><label class="row grow"><input type="checkbox" checked={selected.has(c.id)} onChange={() => toggle(c.id)} /><span class="names"><b>{c.title}</b><span>{c.artist || 'Unknown artist'}</span></span></label>{c.key && <span class="keytag">{c.key}</span>}</li>)}</ul>
    <footer><button type="button" onClick={onClose}>Cancel</button><button class="main" onClick={save}>Save links</button></footer>
  </Modal>;
}
export function SongPage({ id, editing }) {
  const u = user.use(), appRole = useAppRole(), dir = useDirectory(), song = useDoc('songs/' + id);
  const canEdit = !!song && canManageRecord(song, u, appRole);
  const creator = useMemo(() => {
    if (!song?.ownerId && !song?.ownerName) return null;
    const hit = (dir || []).find(m => m.id === song.ownerId);
    return hit || (song.ownerName ? { name: song.ownerName, role: '' } : null);
  }, [dir, song?.ownerId, song?.ownerName]);
  const track = useDoc(song?.trackId && (canEdit || song.ownerId === u?.uid) ? 'tracks/' + song.trackId : null), saved = useDoc(u ? `users/${u.uid}/saved/${id}` : null), [rate, setRate] = useState(false), [adding, setAdding] = useState(false), [past, setPast] = useState(false), [tracking, setTracking] = useState(() => location.search === '?track');
  useEffect(() => { if (song) recent.add(song); }, [song?.title, song?.artwork, song?.topic]);
  if (song === undefined || (canEdit && song?.trackId && track === undefined)) return <Loading />;
  if (!song) return <Missing what="song" />;
  const r = rating(song);
  const save = attempt(async () => { if (!needUser()) return; if (saved) return db.del(`users/${u.uid}/saved/${id}`); const { id: _, ratings, ...s } = song; await db.set(`users/${u.uid}/saved/${id}`, s); toast('Saved'); });
  const download = attempt(async () => { toast('Downloading'); await offline.save(Object.values(track?.stems || {})); toast('Ready to use without internet on this device'); });
  return <><SongView song={song} track={track} canEdit={canEdit} onTrack={attempt(p => saveTrack(track, p))} onSplit={canEdit ? () => setTracking(true) : null} onKey={canEdit ? async (key, by) => { const was = song.key || M.guessKey(M.parseChart(song.chart)) || 'C'; const nextChart = transposeText(song.chart, by, key), updatedAt = Date.now(); await db.update('songs/' + id, { key, chart: nextChart, updatedAt }); if (track && !track.key) await db.update('tracks/' + track.id, { key: was }); await propagateSongToSetlists({ ...song, key, chart: nextChart, updatedAt }, {}, u, appRole).catch(() => {}); toast(`Saved in ${key}`); } : null} title={song.title}
    sub={<>{song.artist || 'Unknown artist'}{creator && <> · Added by <MemberName name={creator.name || song.ownerName} role={creator.role} role2={creator.role2} /></>}{r.n > 0 && <span class="stars"><Icon n="star" fill="currentColor" />{r.avg.toFixed(1)} ({r.n})</span>}</>} back={() => go('/songs')}
    action={canEdit ? <button class="main wide" onClick={() => needUser() && setAdding(true)}><Icon n="plus" />Setlist</button> : <button class="wide" onClick={save}><Icon n="save" />{saved ? 'Saved' : 'Save'}</button>}
    menu={[canEdit && ['edit', 'Edit', () => go(`/songs/${id}/edit`)], canEdit && !track && ['music', 'Add a backing track', () => setTracking(true)], ['save', saved ? 'Remove from saved' : 'Save bookmark', save], track && ['download', 'Keep the track offline', download], u && ['clock', 'When we sang it', () => setPast(true)], ['star', 'Rate', () => needUser() && setRate(true)], canEdit && track && ['x', 'Remove backing track', attempt(async () => { if (await confirmBox('Remove the backing track?', 'It will be deleted for everyone, including from setlists.', 'Remove track')) { await db.update('songs/' + id, { trackId: null }); await deleteTrack(track, true); } })], canEdit && ['trash', 'Delete song', async () => { if (await delSong(song)) go('/songs'); }, true]].filter(Boolean)} />
    {rate && <Modal title={`Rate ${song.title}`} onClose={() => setRate(false)}><div class="rate">{[1, 2, 3, 4, 5].map(n => <button key={n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={attempt(async () => { await db.update('songs/' + id, { ['ratings.' + u.uid]: n }); setRate(false); toast('Rating saved'); })}><Icon n="star" fill={n <= (song.ratings?.[u.uid] || 0) ? 'currentColor' : 'none'} /></button>)}</div></Modal>}
    {past && <History song={song} onClose={() => setPast(false)} />}
    {adding && canEdit && <AddToSetlist song={song} track={track} onClose={() => setAdding(false)} />}
    {tracking && canEdit && <TrackModal song={song} onClose={() => { setTracking(false); if (location.search) history.replaceState(null, '', location.pathname); }} />}
    {editing && canEdit && <SongEdit song={song} />}</>;
}

/* ---------- setlists ---------- */
export function NewSetlist({ onClose }) {
  const [t, setT] = useState(''), [d, setD] = useState(nextSunday());
  return <Modal title="New setlist" onClose={onClose}><form onSubmit={attempt(async e => {
    e.preventDefault();
    const raw = t.trim();
    const clean = raw ? smartTitleCase(raw) : '';
    const id = await createSetlist(clean, d, { customTitle: Boolean(raw) });
    onClose();
    if (raw && clean !== raw) toast(`Created · Titled "${clean}"`, false, attempt(() => db.update('setlists/' + id, { title: raw, customTitle: true, updatedAt: Date.now() })), 'Keep as typed');
    go('/setlists/' + id);
  })}><Field label="Name" hint="Leave blank on a Sunday for Worship Service Lineup."><input autoFocus value={t} onInput={e => setT(e.target.value)} placeholder="Worship Service Lineup" /></Field><Field label="Date"><input type="date" value={d} onInput={e => setD(e.target.value)} /></Field><footer><button type="button" onClick={onClose}>Cancel</button><button class="main">Create setlist</button></footer></form></Modal>;
}
function AddToSetlist({ song, track, onClose }) {
  const u = user.get(), appRole = useAppRole(), all = useList('setlists', { limit: 300 }), l = newest((all || []).filter(s => canManageRecord(s, u, appRole)));
  return <Modal title={`Add ${song.title} to a setlist`} onClose={onClose}>{all === undefined ? <Loading /> : <ul class="list">{l.map(s => <li class="item"><span class="names"><b>{s.title}</b><span>{day(s.date)}</span></span><button onClick={attempt(async () => { await addSong(s, song, track); toast(`Added to ${s.title}`); onClose(); })}>Add</button></li>)}</ul>}
    <footer><button class="main" onClick={attempt(async () => { const id = await createSetlist(`${song.title} set`, nextSunday()); await addSong(await db.get('setlists/' + id), song, track); onClose(); go('/setlists/' + id); })}>Add to a new setlist</button></footer></Modal>;
}
const SetRow = ({ s }) => {
  const kept = pins.use()[s.id];
  const dp = parseDateParts(s.date);
  return <li class="item"><Link class="hit" to={'/setlists/' + s.id}><SetDateBadge set={s} dp={dp} /><span class="names"><b>{s.title}</b><span><span class="phoneonly">{(s.items || []).length > 0 && `${s.items.length} song${s.items.length === 1 ? '' : 's'}: `}</span>{(s.items || []).slice(0, 4).map(i => i.title).join(', ') || 'No songs yet'}</span></span></Link><span class="facts wideonly">{(s.items || []).length} song{(s.items || []).length === 1 ? '' : 's'}, about {mins(s.items)} min</span>{kept && <span class="keptmark" title="Saved on this device"><Icon n="saved" /></span>}</li>;
};
export function Setlists() {
  const u = user.use(), appRole = useAppRole(), [q, setQ] = useState(''), [sort, setSort] = useState('new'), [making, setMaking] = useState(false), [tplOpen, setTplOpen] = useState(false);
  const all = useSets();
  const songs = useList(u ? 'songs' : null, u ? { order: ['updatedAt', 'desc'], limit: 400 } : null);
  useEffect(() => {
    if (u && Array.isArray(all) && all.length && Array.isArray(songs)) {
      syncAllSetlistsWithLibrary(songs, all, u, appRole).catch(() => {});
    }
  }, [u?.uid, appRole, all?.length, songs?.length]);
  const l = (all || [])
    .filter(s => `${s.title} ${s.date || ''} ${(s.items || []).map(i => i.title).join(' ')}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => {
      if (sort === 'az') return (a.title || '').localeCompare(b.title || '');
      const ad = a.date || '', bd = b.date || '';
      if (ad !== bd) return (sort === 'new' ? bd.localeCompare(ad) : ad.localeCompare(bd));
      return ((b.createdAt || 0) - (a.createdAt || 0)) * (sort === 'new' ? 1 : -1);
    });
  const isLeader = isLeaderOrAdmin(appRole);
  return <div class="page"><div class="titlebar"><h1>Setlists</h1>{isLeader && <div class="row"><button class="main" onClick={() => needUser() && setMaking(true)}><Icon n="plus" />New setlist</button></div>}</div>
    <div class="setlists-toolbar"><label class="searchbox grow"><Icon n="search" /><input type="search" aria-label="Search setlists or songs" placeholder="Search setlists or songs" value={q} onInput={e => setQ(e.target.value)} /></label><div class="setlists-toolbar-row2"><Choice label="Sort" value={sort} onChange={setSort} items={[['new', 'By date'], ['old', 'Oldest'], ['az', 'A to Z']]} />{isLeader && prefs.use().showTemplates && <button class="tpl-btn" onClick={() => needUser() && setTplOpen(true)}>Template</button>}</div></div>
    {all === undefined ? <Loading /> : !l.length ? <Empty title={q ? 'No setlists match' : 'No setlists yet'}><p>{!q && (isLeader ? 'Make one for the next service, then add songs to it.' : 'Leaders will post upcoming service lineups here.')}</p></Empty> : sort === 'new' && !q
      ? <>{[['Coming up', l.filter(s => s.date && s.date >= today()).sort((a, b) => a.date.localeCompare(b.date))], ['Past', l.filter(s => !(s.date && s.date >= today())).sort((a, b) => (b.date || '').localeCompare(a.date || ''))]].map(([t, x]) => x.length > 0 && <section key={t}><h2>{t}</h2><ul class="list">{x.map(s => <SetRow s={s} key={s.id} />)}</ul></section>)}</>
      : <ul class="list">{l.map(s => <SetRow s={s} key={s.id} />)}</ul>}
    {making && isLeader && <NewSetlist onClose={() => setMaking(false)} />}{tplOpen && isLeader && <TemplatePicker onClose={() => setTplOpen(false)} />}</div>;
}
const Invite = ({ kind, id }) => {
  const inv = useDoc(`${kind}/${id}/private/invite`); if (!inv) return null;
  const url = `${location.origin}/join/${kind}/${id}/${inv.code}`;
  return <Field label="Invite link" hint={isLocal ? 'Invites start working once Firebase is set up.' : 'Anyone signed in with this link can join as a member.'}><span class="row tight"><input readOnly value={url} onFocus={e => e.target.select()} /><button onClick={() => share('Join us on Living Bread Worship', url)}><Icon n="share" />Send</button></span>{!isLocal && <span class="scan"><QR text={url} /><small>Or let them scan this with their phone camera.</small></span>}</Field>;
};
export function SetlistPage({ id }) {
  const u = user.use(), appRole = useAppRole(), { set, tracks, copy } = useSet(id), role = set?.members?.[u?.uid]?.role, editor = !copy && canManageRecord(set, u, appRole), kept = pins.use()[id], saving = pinning.use()[id];
  const live = useDoc(u && !copy ? 'live/' + id : null);
  const rosterDoc = useDoc(u ? `setlists/${id}/private/roster` : null);
  const allSetsForHist = useSets(), [box, setBox] = useState(null), [q, setQ] = useState(''), [note, setNote] = useState(null), [edit, setEdit] = useState(null), [order, setOrder] = useState(null), [drag, setDrag] = useState(null), list = useRef();
  useEffect(() => { here.set(editor ? id : null); return () => here.set(null); }, [id, editor]);
  if (set === undefined) return <Loading />;
  if (!set) return <Missing what="setlist" />;
  const items = set.items || [], shown = items.filter(i => has(i, q)), shut = () => setBox(null);
  const move = attempt(async (from, to) => {
    if (from == null || from === to || to < 0 || to >= items.length) return;
    const prev = [...items];
    const l = [...items], [x] = l.splice(from, 1);
    l.splice(to, 0, x);
    await putItems(set, l, `moved ${x.title} to number ${to + 1}`);
    toast(`Moved ${x.title} to #${to + 1}`, false, attempt(() => putItems(set, prev, `undid reorder of ${x.title}`)), 'Undo');
  });
  const toggleMedley = attempt(async it => {
    const nextVal = !it.medleyNext;
    await putItems(set, items.map(x => (x.id === it.id ? { ...x, medleyNext: nextVal } : x)), `${nextVal ? 'linked' : 'unlinked'} medley after ${it.title}`);
    toast(nextVal ? 'Linked as seamless medley' : 'Medley link removed');
  });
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
  const sameUserLive = isLive && live.uid === u?.uid;
  const rekey = (it, k) => attempt(() => putItems(set, items.map(x => (x.id === it.id ? { ...x, key: k, chart: transposeText(x.chart, it.key ? M.semitonesBetween(it.key, k) : 0, k) } : x)), `changed ${it.title} to ${k}`))();
  return <div class="page setlist"><div class="titlebar"><div><button class="plain" onClick={() => go('/setlists')}><Icon n="back" />Setlists</button><h1>{set.title}</h1><p class="quiet">{day(set.date)}. {items.length} song{items.length === 1 ? '' : 's'}, about {mins(items)} min. By {set.ownerName}.</p></div>
    <div class="row noprint">{items.length > 0 && <button class={'main big' + (isLive ? ' islive' : '')} onClick={() => go(`/perform/${id}/${(isLive && live.itemId) || items[0].id}`)}><Icon n="play" />{sameUserLive ? 'Live on another device — Take over here' : isLive ? `Join ${live.name}, live now` : 'Start'}</button>}
      <CopySetlistButton set={set} roster={rosterDoc?.list || []} /><button onClick={() => setBox('qr')}>QR</button>{u && <button onClick={() => setBox('people')}><Icon n="users" />People</button>}
      {u && <button class={kept ? 'kept' : ''} onClick={() => setBox('offline')}><Icon n={kept ? 'saved' : 'download'} />{saving != null ? `Saving, ${Math.round(saving * 100)}%` : kept ? 'Saved' : 'Save offline'}</button>}
      <Menu items={[['share', 'Send as a message', () => share(set.title, formatSetlistChat({ ...set, dateLabel: day(set.date), roster: rosterDoc?.list || [] }, location.origin))], set.date && ['cal', 'Add to calendar', () => toCalendar(set)], ['print', 'Print the list', () => print()], items.length > 0 && ['book', 'Print all the charts', () => setBox('book')], editor && ['gear', 'Settings', () => setBox('settings')], u && ['clock', 'Edit logs', () => setBox('logs')]]} /></div></div>
    {copy && <p class="hint">You're seeing the copy saved on this device. Changes need a connection.</p>}
    <div class="setlist-layout">
      <div class="setlist-main">
        {items.length > 6 && <label class="searchbox noprint"><Icon n="search" /><input type="search" aria-label="Search this setlist" placeholder="Search this setlist" value={q} onInput={e => setQ(e.target.value)} /></label>}
        {shown.length ? <ol class={'list numbered' + (drag ? ' dragging' : '')} ref={list}>{shown.map(it => { const i = items.indexOf(it); return <li class={'item' + (drag?.i === i ? ' lifted' : '')} key={it.id} style={slide(i)}>
          {editor && !q ? <span class="handle" title="Drag to move" {...grab(i)}><Icon n="drag" /><span class="n">{i + 1}</span></span> : <span class="n">{i + 1}</span>}<Link class="hit" to={`/perform/${id}/${it.id}`} draggable={false}><span class="names"><b>{it.title}{it.medleyNext && i < items.length - 1 ? <span class="medley-badge" title="Seamless medley into next song"> ↷</span> : null}</b><span>{[!it.chart?.trim() && 'No chart yet', it.leads && `${it.leads} leads`, it.order?.length > 0 && 'Arranged', it.artist, it.note].filter(Boolean).join('. ')}</span></span></Link>
          <span class="facts">{(() => { const chg = keyChangedFromHistory(it.songId, it.key, allSetsForHist || [], id); return chg ? <span class="tag warn" title={`Previously sung in ${chg.key} on ${chg.date}`}>Was {chg.key}</span> : null; })()}{(() => { const pv = i > 0 ? pivotChord(items[i - 1]?.key, it.key) : null; return pv ? <span class="pivot-tip wideonly" title={pv}>Pivot</span> : null; })()}{!it.chart?.trim() && <button class="tag warn" onClick={() => editor && setEdit(it)}>No chart</button>}{tracks?.items?.[it.id] && <span class="tag">Track</span>}{it.bpm && <span class="wideonly">{it.bpm} BPM</span>}</span>
          {editor ? <><select class="keytag" aria-label={`Key for ${it.title}`} value={it.key} onChange={e => rekey(it, e.target.value)}>{!it.key && <option value="">Key</option>}{(M.isMinor(it.key) ? M.MINOR_KEYS : M.KEYS).map(k => <option>{k}</option>)}</select>
            <IconBtn n="edit" class="setlist-edit-btn" label={`Edit ${it.title}`} onClick={() => setEdit(it)} />
            <Menu label={`More for ${it.title}`} items={[['edit', 'Edit words and chords', () => setEdit(it)], ['order', it.order?.length ? 'Change the arrangement' : 'Arrange the parts', () => setOrder(it)], i < items.length - 1 && ['link', it.medleyNext ? 'Unlink medley' : 'Medley into next', () => toggleMedley(it)], ['note', it.note || it.leads ? 'Change singer or note' : 'Add a singer or note', () => setNote(it)], ['up', 'Move up', () => move(i, i - 1), false, i === 0], ['down', 'Move down', () => move(i, i + 1), false, i === items.length - 1], ['trash', 'Remove', () => del(it), true]].filter(Boolean)} /></> : it.key && <span class="keytag">{it.key}</span>}</li>; })}</ol>
          : <Empty title={q ? 'No songs match' : 'This setlist is empty'}>{editor && !q && <p>Add songs you have, or make a new one from the sidebar.</p>}</Empty>}
      </div>
      {(editor || (u && !q && prefs.get().showPractice) || !q) && <aside class="setlist-side noprint">
        {editor && <div class="actionbar"><button class="main" onClick={() => setBox('songs')}><Icon n="plus" />Add songs</button><button onClick={() => openAdd({ setId: id })}><Icon n="edit" />New song</button></div>}
        {u && !q && prefs.get().showPractice && <Practice set={set} />}
        {!q && <Flow set={set} />}
      </aside>}
    </div>
    {order && <Arrange set={set} item={order} onClose={() => setOrder(null)} />}
    {box === 'qr' && <SetlistQRModal set={set} onClose={shut} />}
    {box === 'offline' && <SaveOffline set={set} tracks={tracks} onClose={shut} />}
    {box === 'book' && <Book set={set} onClose={shut} />}
    {edit && <EditItem set={set} item={edit} onClose={() => setEdit(null)} />}
    {box === 'songs' && <PickSongs set={set} onClose={shut} />}
    {box === 'people' && <SetPeople set={set} role={editor ? 'owner' : role} onClose={shut} />}
    {box === 'settings' && <SetlistSettings set={set} canDelete={canManageRecord(set, u, appRole)} onClose={shut} />}
    {box === 'logs' && <SetLogs id={id} onClose={shut} />}
    {note && <NoteBox it={note} onClose={() => setNote(null)} onSave={x => putItems(set, items.map(y => (y.id === note.id ? { ...y, ...x } : y)), `changed the singer or note on ${note.title}`)} />}
  </div>;
}
// Every chart in the set, one song to a page.
function Book({ set, onClose }) {
  useEffect(() => {
    let done = false;
    const finish = () => { if (!done) { done = true; onClose(); } };
    addEventListener('afterprint', finish, { once: true });
    let t1, t2;
    const raf = requestAnimationFrame(() => {
      t1 = setTimeout(() => { print(); t2 = setTimeout(finish, 4000); }, 250);
    });
    return () => { removeEventListener('afterprint', finish); cancelAnimationFrame(raf); clearTimeout(t1); clearTimeout(t2); };
  }, []);
  return <div class="book">{(set.items || []).map((i, idx) => { const c = arrange(M.parseChart(i.chart), i.order); return <article key={i.id}><h1>{idx + 1}. {i.title}</h1><p>{[i.artist, i.key && `Key of ${i.key}`, i.bpm && `${i.bpm} BPM`, i.leads && `${i.leads} leads`, i.note].filter(Boolean).join(' · ')}</p>{c.sections.length ? <Chart chart={c} shift={0} shownKey={i.key || 'C'} notation="letters" instrument="all" font={15} capo={0} /> : <p class="quiet">No chord chart saved for this song yet.</p>}</article>; })}</div>;
}
// Which setlist is open, so the Add button on phones can add straight to it.
export const here = store(null);
function NoteBox({ it, onSave, onClose }) { const [t, setT] = useState(it.note || ''), [w, setW] = useState(it.leads || ''); return <Modal title={it.title} onClose={onClose}><form onSubmit={attempt(async e => { e.preventDefault(); await onSave({ note: t.trim(), leads: w.trim() }); onClose(); })}><Field label="Who leads"><input value={w} onInput={e => setW(e.target.value)} placeholder="Name of the singer" /></Field><Field label="Note" hint="Shown above the chart when performing."><textarea rows="3" value={t} onInput={e => setT(e.target.value)} /></Field><footer><button type="button" onClick={onClose}>Cancel</button><button class="main">Save</button></footer></form></Modal>; }
function PickSongs({ set, onClose }) {
  const u = user.get(), [way, setWay] = useState('all'), [q, setQ] = useState(''), [text, setText] = useState(''), [busy, setBusy] = useState(null);
  const songs = useList('songs', { order: ['updatedAt', 'desc'], limit: 400 }), allSets = useSets();
  const lastKeyMap = useMemo(() => {
    const m = {};
    const sorted = [...(allSets || [])].filter(s => s.id !== set.id && s.date).sort((a, b) => b.date.localeCompare(a.date));
    for (const st of sorted) for (const it of st.items || []) if (it.songId && !m[it.songId] && it.key) m[it.songId] = { key: it.key, date: st.date };
    return m;
  }, [allSets, set.id]);
  const now = useDoc('setlists/' + set.id) || set, inSet = new Set((now.items || []).map(i => i.songId)), all = newest(songs || []), l = all.filter(s => has(s, q));
  const rested = useMemo(() => restedSongs(all, allSets || [], 90, today()).filter(r => has(r.song, q)), [all, allSets, q]);
  const add = async s => addSong(await db.get('setlists/' + set.id), s, s.trackId && s.ownerId === u.uid ? await db.get('tracks/' + s.trackId) : null);
  const one = async s => { if (busy) return; setBusy(s.id); try { await add(s); } catch (e) { toast(e, true); } setBusy(null); }, flat = t => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const many = attempt(async () => {
    const titles = text.split('\n').map(t => t.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, '').trim()).filter(Boolean).slice(0, 40); if (!titles.length) return; setBusy('all'); let made = 0;
    try { for (const t of titles) { const [rawName, rawArtist = ''] = t.split(/\s+[-–—]\s+/), name = smartTitleCase(rawName), artist = rawArtist ? smartTitleCase(rawArtist) : '', old = all.find(s => flat(s.title) === flat(name)); if (old) await add(old); else { const d = { title: name, artist }, id = await createSong(d); await add({ ...d, id, chart: '' }); made++; } } toast(`Added ${titles.length} song${titles.length === 1 ? '' : 's'}${made ? `. ${made} still need${made === 1 ? '' : 's'} a chart.` : ''}`); onClose(); } finally { setBusy(null); }
  });
  const fresh = () => { onClose(); openAdd({ setId: set.id, q }); };
  return <Modal title={`Add to ${set.title}`} onClose={onClose} wide class="tall"><Tabs label="Add songs" value={way} onChange={setWay} items={[['all', 'Church library'], ['rested', 'Rested'], ['list', 'Paste a list']]} />
    {way === 'all' ? <><label class="searchbox"><Icon n="search" /><input type="search" aria-label="Search church songs" placeholder="Search church library" value={q} onInput={e => setQ(e.target.value)} /></label>
      <button class="newsong" onClick={fresh}><Icon n="plus" /><span><b>{q ? `New song: ${q}` : 'New song'}</b><small>Google it, paste a chart or open a PDF</small></span></button>
      {songs === undefined ? <Loading /> : <ul class="list">{l.slice(0, 200).map(s => { const prev = lastKeyMap[s.id]; return <li class="item" key={s.id}><Art src={s.artwork} title={s.title} song={s} /><span class="names"><b>{s.title}</b><span>{s.artist || 'Unknown artist'}{prev ? ` · Last in ${prev.key} (${prev.date})` : ''}</span></span>{s.key && <span class="keytag">{s.key}</span>}<button class={inSet.has(s.id) ? 'added' : ''} disabled={busy === s.id} aria-label={`Add ${s.title}`} onClick={() => one(s)}>{inSet.has(s.id) ? 'Added' : 'Add'}</button></li>; })}</ul>}<footer><button class="main" onClick={onClose}>Done</button></footer></>
      : way === 'rested' ? <><label class="searchbox"><Icon n="search" /><input type="search" aria-label="Search rested songs" placeholder="Filter rested songs (90+ days)" value={q} onInput={e => setQ(e.target.value)} /></label>
        {songs === undefined ? <Loading /> : rested.length ? <ul class="list">{rested.slice(0, 100).map(({ song: s, lastSung }) => <li class="item" key={s.id}><Art src={s.artwork} title={s.title} song={s} /><span class="names"><b>{s.title}</b><span>{lastSung ? `Last sung ${lastSung}` : 'Never scheduled yet'}{s.key ? ` · ${s.key}` : ''}</span></span>{s.key && <span class="keytag">{s.key}</span>}<button class={inSet.has(s.id) ? 'added' : ''} disabled={busy === s.id} onClick={() => one(s)}>{inSet.has(s.id) ? 'Added' : 'Add'}</button></li>)}</ul> : <p class="quiet">Every song has been sung in the last 90 days.</p>}<footer><button class="main" onClick={onClose}>Done</button></footer></>
      : <><Field label="Song titles, one on each line" hint="Existing church songs are matched by title. New titles use Smart Title Case."><textarea rows="9" value={text} onInput={e => setText(e.target.value)} placeholder={'Amazing Grace - John Newton\nAnother song'} /></Field><footer><button onClick={onClose}>Cancel</button><button class="main" disabled={busy || !text.trim()} onClick={many}>{busy ? 'Adding' : 'Add them all'}</button></footer></>}</Modal>;
}
function SetLogs({ id, onClose }) { const logs = useList(`setlists/${id}/logs`, { order: ['at', 'desc'], limit: 100 }); return <Modal title="Edit logs" onClose={onClose}>{logs === undefined ? <Loading /> : logs.length ? <ul class="log">{logs.map(l => <li key={l.id}><b>{l.name}</b> {l.what}<time>{new Date(l.at).toLocaleString()}</time></li>)}</ul> : <p>No changes yet.</p>}</Modal>; }
function SetPeople({ set, role, onClose }) {
  const u = user.use(), id = set.id, mainTeam = useDoc(role === 'owner' ? 'teams/' + TEAM_ID : null);
  const addTeam = attempt(async () => {
    if (!mainTeam) return;
    const members = { ...set.members };
    for (const m of mainTeam.memberIds || []) members[m] ??= { name: mainTeam.members?.[m]?.name || 'Member', role: 'member' };
    await db.update('setlists/' + id, { members, memberIds: Object.keys(members) });
    await log(id, `added everyone from ${TEAM_NAME}`);
    await db.add(`teams/${TEAM_ID}/events`, { uid: u.uid, name: u.name, what: `shared the setlist ${set.title}`, link: '/setlists/' + id, at: Date.now() });
    toast(`Synced ${TEAM_NAME}`);
  });
  return <Modal title="People" onClose={onClose}>{role === 'owner' && mainTeam && <button class="self" onClick={addTeam}><Icon n="users" />Add everyone from {TEAM_NAME}</button>}{role === 'owner' && <Invite kind="setlists" id={id} />}<Members doc={set} path={'setlists/' + id} roles /></Modal>;
}
function SetlistSettings({ set, canDelete, onClose }) {
  const [t, setT] = useState(set.title), [d, setD] = useState(set.date || ''), p = 'setlists/' + set.id;
  const del = attempt(async () => { if (!await confirmBox('Delete this setlist?', `"${set.title}" will be deleted for everyone on the team.`, 'Delete setlist')) return; for (const x of ['/private/tracks', '/private/roster', '/private/invite']) await db.del(p + x); await db.del('live/' + set.id); onClose(); go('/setlists'); await db.del(p); toast('Setlist deleted'); });
  return <Modal title="Setlist settings" onClose={onClose}><form onSubmit={attempt(async e => {
    e.preventDefault();
    const raw = t.trim() || 'Untitled setlist';
    const clean = smartTitleCase(raw);
    await db.update(p, { title: clean, customTitle: true, date: d, public: true, updatedAt: Date.now() });
    await log(set.id, 'changed the name or date');
    if (clean !== raw) toast(`Setlist saved · Titled "${clean}"`, false, attempt(() => db.update(p, { title: raw, customTitle: true, updatedAt: Date.now() })), 'Keep as typed');
    else toast('Setlist saved');
    onClose();
  })}><Field label="Name"><input value={t} onInput={e => setT(e.target.value)} /></Field><Field label="Date"><input type="date" value={d} onInput={e => setD(e.target.value)} /></Field>
    <footer>{canDelete && <button type="button" class="danger" onClick={del}>Delete setlist</button>}<button class="main">Save setlist</button></footer></form></Modal>;
}
function Members({ doc, path, roles }) {
  const u = user.use(), dir = useDirectory(), boss = doc.ownerId === u?.uid;
  const dirByUid = Object.fromEntries((dir || []).map(m => [m.id, m]));
  const kick = attempt(async (m, name) => { if (!await confirmBox(m === u.uid ? 'Leave?' : `Remove ${name}?`, m === u.uid ? 'You\'ll need a new invite to come back.' : 'They\'ll lose access right away.', m === u.uid ? 'Leave' : 'Remove')) return; if (m === u.uid) go(roles ? '/setlists' : '/team'); await db.update(path, { memberIds: remove(m), ['members.' + m]: drop() }); if (boss) await db.del(`${path}/joins/${m}`); });
  return <ul class="list members">{(doc.memberIds || []).map(m => { const x = doc.members?.[m] || {}, d = dirByUid[m] || {}; return <li class="item" key={m}><Face name={d.name || x.name} role={d.role} /><span class="names"><b><MemberName name={`${d.name || x.name || 'Member'}${m === u?.uid ? ' (you)' : ''}`} role={d.role} role2={d.role2} /></b>{d.role && <small>{roleLabel(d.role)}{d.role2 ? ` · ${roleLabel(d.role2)}` : ''}</small>}</span>{boss && roles && m !== doc.ownerId ? <select aria-label={`Role for ${x.name}`} value={x.role} onChange={attempt(e => db.update(path, { [`members.${m}.role`]: e.target.value }))}><option value="member">Can view</option><option value="editor">Can edit and lead</option></select> : <span class="facts">{x.role === 'owner' ? 'Owner' : x.role === 'editor' ? 'Can edit and lead' : 'Member'}</span>}{((boss && m !== doc.ownerId) || (!boss && m === u?.uid)) && <button onClick={() => kick(m, x.name)}>{m === u?.uid ? 'Leave' : 'Remove'}</button>}</li>; })}</ul>;
}

/* ---------- perform and live ---------- */
const session = sessionStorage.livingbreadSession ??= newId();
export function Perform({ id, itemId }) {
  const u = user.use(), appRole = useAppRole(), { set, tracks, copy } = useSet(id), editor = !copy && canManageRecord(set, u, appRole);
  const live = useDoc(u && !copy ? 'live/' + id : null), netOn = useNet(), [clock, setClock] = useState(() => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })), [order, setOrder] = useState(false), [away, setAway] = useState(false), [edit, setEdit] = useState(null), [stageLock, setStageLock] = useState(false);
  useEffect(() => { const t = setInterval(() => setClock(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })), 15000); return () => clearInterval(t); }, []);
  const on = live?.active && Date.now() - live.stamp < 6 * 3600e3, leading = on && live.session === session, following = on && !leading && !away;
  const items = set?.items || [], i = Math.max(0, items.findIndex(x => x.id === itemId)), it = items[i], last = useRef({});
  const origSong = useDoc(it?.songId ? 'songs/' + it.songId : null);
  const send = useRef(); send.current = attempt(p => { last.current = { ...last.current, ...p }; return db.set('live/' + id, { active: true, session, uid: u.uid, name: u.name, itemId: it.id, ...last.current, stamp: Date.now() }); });
  const open = n => items[n] && go(`/perform/${id}/${items[n].id}`);
  useAction({ nextSong: () => open(i + 1), prevSong: () => open(i - 1) });
  // Stage Mode phone lock: guard accidental browser Back navigation
  useEffect(() => {
    if (!stageLock) return;
    history.pushState({ lbwStageLock: true }, '', location.href);
    const onPop = () => {
      history.pushState({ lbwStageLock: true }, '', location.href);
      toast('Stage Mode locked — tap unlock icon to leave');
    };
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, [stageLock]);
  // Swipe to the next or previous song (disabled when Stage Mode is locked).
  useEffect(() => {
    if (stageLock) return;
    let a; const down = e => { const t = e.touches[0]; a = e.touches.length === 1 && t.clientX > 28 && t.clientX < innerWidth - 28 && e.target.closest?.('.score') && !e.target.closest('.jump,.shapes,input,select') ? { x: t.clientX, y: t.clientY, at: Date.now() } : null; };
    const up = e => { if (!a) return; const t = e.changedTouches[0], dx = t.clientX - a.x, dy = Math.abs(t.clientY - a.y); if (Math.abs(dx) > 80 && dy < 45 && Date.now() - a.at < 600 && !following) open(i + (dx < 0 ? 1 : -1)); a = null; }, more = e => { if (e.touches.length > 1) a = null; };
    addEventListener('touchstart', down, { passive: true }); addEventListener('touchmove', more, { passive: true }); addEventListener('touchend', up); return () => { removeEventListener('touchstart', down); removeEventListener('touchmove', more); removeEventListener('touchend', up); };
  }, [stageLock, following, i, items.length]);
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
  const nextIt = items[i + 1];
  const medleyInfo = it.medleyNext && nextIt && !following ? { nextKey: nextIt.key || '', pivot: pivotChord(it.key, nextIt.key) } : null;
  return <><nav class={'setbar' + (on ? ' on' : '') + (following ? ' following' : '') + (stageLock ? ' stage-locked' : '')} aria-label="Setlist"><div class="row tight"><IconBtn n="x" label="Leave" disabled={stageLock} onClick={() => !stageLock && go('/setlists/' + id)} /><i class={`sync-dot ${!netOn ? 'red' : on ? 'green' : 'amber'}`} title={!netOn ? 'Offline' : on ? 'Live synced' : 'Standby'} />{prefs.get().showClock !== false && <span class="stage-clock">{clock}</span>}<IconBtn n={stageLock ? 'lock' : 'unlock'} label={stageLock ? 'Unlock Stage Mode' : 'Lock Stage Mode'} aria-pressed={stageLock} onClick={() => { setStageLock(v => !v); toast(!stageLock ? 'Stage Mode locked (swipes & Back guarded)' : 'Stage Mode unlocked'); }} />{document.fullscreenEnabled && <IconBtn n="full" label="Full screen" class="fs" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})} />}</div>
    <div class="pick"><IconBtn n="back" label="Previous song" disabled={i === 0 || following} onClick={() => open(i - 1)} /><select aria-label="Song" value={it.id} disabled={following} onChange={e => go(`/perform/${id}/${e.target.value}`)}>{items.map((x, n) => <option value={x.id}>{n + 1}. {x.title}</option>)}</select><IconBtn n="next" label="Next song" disabled={i === items.length - 1 || following} onClick={() => open(i + 1)} /></div>
    <div class="row">{leading ? <><b class="livedot">You're leading</b><button onClick={stop}>Stop</button></> : on ? (() => { const sameUser = live.uid === u?.uid; return <><b class="livedot">{sameUser ? 'Live on another device' : away ? `${live.name} is leading` : `Following ${live.name}`}</b>{!sameUser && <button onClick={() => setAway(!away)}>{away ? 'Follow' : 'Look around'}</button>}{(editor || sameUser) && <button class={sameUser ? 'main' : ''} onClick={() => { setAway(false); send.current({ section: 0 }); }}>{sameUser ? 'Switch lead here' : 'Lead instead'}</button>}</>; })() : editor && <button class="main" onClick={() => { setAway(false); send.current({ section: 0 }); }}><Icon n="live" /><span>Lead<span class="wideonly"> the team</span></span></button>}</div></nav>
    <SongView key={it.id} song={it} origKey={it.origKey || origSong?.key || ''} medley={medleyInfo} setId={id} track={t} canEdit={editor} onEdit={editor ? () => setEdit(it) : null} onTrack={t ? onTrack : null} menu={[editor && ['edit', 'Edit words and chords', () => setEdit(it)], editor && ['order', 'Arrange the parts', () => setOrder(true)]].filter(Boolean)} note={[it.leads && `${it.leads} leads.`, it.note].filter(Boolean).join(' ')} title={it.title} sub={[it.artist, (t?.bpm || it.bpm) && `${Math.round(t?.bpm || it.bpm)} BPM`].filter(Boolean).join(', ')}
      onKey={editor ? async (k, by) => { await putItems(set, items.map(x => (x.id === it.id ? { ...x, key: k, chart: transposeText(x.chart, by, k) } : x)), `changed ${it.title} to ${k}`); toast(`Saved in ${k}`); } : null}
      next={nextIt && !following ? { title: nextIt.title, go: () => open(i + 1) } : null}
      live={{ leading, publish: leading ? p => { if (JSON.stringify(p) !== JSON.stringify(last.current)) send.current(p); } : null, publishCue: leading ? cue => send.current({ cue, cueStamp: Date.now() }) : null, at: following && live.itemId === it.id ? live : null, whisper: live?.whisper, whisperStamp: live?.whisperStamp, whisperFrom: live?.whisperFrom }} />
    {order && <Arrange set={set} item={it} onClose={() => setOrder(false)} />}
    {edit && <EditItem set={set} item={edit} onClose={() => setEdit(null)} />}</>;
}

/* ---------- single worship team, rich conversations, activity ---------- */
export function Band({ tab = 'chat' }) {
  const normTab = tab === 'messages' ? 'chat' : tab === 'people' ? 'members' : tab === 'timeline' ? 'activity' : tab;
  const u = user.use(), team = useDoc('teams/' + TEAM_ID);
  useEffect(() => { if (u) ensureMainTeam(u); }, [u?.uid]);
  if (team === undefined) return <Loading />;
  return <div class="page team-page">
    <div class="team-head">
      <div class="team-head-title"><h1>{TEAM_NAME}</h1><small class="quiet">Shared church worship team</small></div>
      <Tabs label="Team" value={normTab} onChange={x => go(`/team/${x}`)} items={[['chat', 'Chat'], ['members', 'Members'], ['activity', 'Activity']]} />
    </div>
    {normTab === 'members' ? <TeamMembers team={team} /> : normTab === 'activity' ? <Timeline /> : <Messages cur={TEAM_ID} />}</div>;
}
function TeamMembers({ team }) {
  const u = user.use(), appRole = useAppRole(), dir = useDirectory(), roles = useList(u ? 'roles' : null);
  useEffect(() => {
    if (!u || appRole !== 'super_admin' || !team || !dir?.length) return;
    const curIds = new Set(team.memberIds || []);
    const missing = dir.filter(m => m.id && !curIds.has(m.id));
    if (!missing.length) return;
    const patch = { memberIds: [...curIds, ...missing.map(m => m.id)], updatedAt: Date.now() };
    for (const m of missing) patch[`members.${m.id}`] = { name: m.name || 'Team Member', role: 'member' };
    db.update(`teams/${TEAM_ID}`, patch).catch(() => {});
  }, [u?.uid, appRole, team?.id, dir?.length]);
  const roleByUid = Object.fromEntries((roles || []).map(r => [r.id, r.role]));
  const map = new Map();
  for (const m of dir || []) map.set(m.id, { uid: m.id, name: m.name || 'Member', role: m.role || '', role2: m.role2 || '', appRole: roleByUid[m.id] || m.appRole || 'member' });
  for (const [uid, info] of Object.entries(team?.members || {})) {
    if (!map.has(uid)) map.set(uid, { uid, name: info?.name || 'Member', role: info?.instrument || '', role2: '', appRole: roleByUid[uid] || 'member' });
  }
  const members = [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  return <section class="col">
    <p class="quiet">{members.length} member{members.length === 1 ? '' : 's'} in {TEAM_NAME}</p>
    {!members.length ? <p class="quiet">No members synced yet. Update your role in Preferences to appear here.</p> : (
      <ul class="list members">
        {members.map(m => <li class="item" key={m.uid}>
            <Face name={m.name} role={m.role} />
            <span class="names">
              <b><MemberName name={`${m.name}${m.uid === u?.uid ? ' (you)' : ''}`} role={m.role} role2={m.role2} /></b>
              <span>{[m.role ? roleLabel(m.role) : 'Team member', m.role2 && roleLabel(m.role2)].filter(Boolean).join(' · ')}</span>
            </span>
            {m.appRole === 'super_admin' ? <span class="tag gold-tag">Super Admin</span> : m.appRole === 'leader' ? <span class="tag">Leader</span> : <span class="facts">Member</span>}
          </li>)}
      </ul>
    )}
  </section>;
}
const Events = ({ list }) => list?.length ? <ul class="log">{list.map(e => <li key={e.id}><b>{e.name}</b> {e.link ? <Link to={e.link}>{e.what}</Link> : e.what}<time>{new Date(e.at).toLocaleString()}</time></li>)}</ul> : <p class="quiet">Nothing has happened yet.</p>;
function Timeline() {
  const list = useList(`teams/${TEAM_ID}/events`, { order: ['at', 'desc'], limit: 60 });
  return list === undefined ? <Loading /> : <Events list={list} />;
}
const readAt = store((() => { try { return JSON.parse(localStorage.getItem('livingbread:read') || '{}') || {}; } catch { return {}; } })());
const markRead = (team, at) => { if ((readAt.get()[team] || 0) >= at) return; readAt.set(o => ({ ...o, [team]: at })); localStorage.setItem('livingbread:read', JSON.stringify(readAt.get())); };
export function useUnread() {
  const u = user.use(), seen = readAt.use(), [msgs, setMsgs] = useState([]);
  useEffect(() => {
    if (!u) return setMsgs([]);
    return db.watchList(`teams/${TEAM_ID}/messages`, { order: ['at', 'desc'], limit: 50 }, l => setMsgs(l), () => {});
  }, [u?.uid]);
  if (!u) return 0;
  const lastSeen = seen[TEAM_ID] || 0;
  return msgs.filter(m => m.uid !== u.uid && m.at > lastSeen).length;
}
// Safe link & @mention renderer (pure Preact nodes, no raw HTML).
function Rich({ text = '', members = [] }) {
  const names = members.map(m => m.name).filter(Boolean).sort((a, b) => b.length - a.length);
  const parts = String(text || '').split(/(https?:\/\/[^\s<>"]+)/g);
  const renderMentions = (chunk, k) => {
    if (!names.length && !/@(?:all|team)\b/i.test(chunk)) return chunk;
    const alt = [...names.map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'all', 'team'].join('|');
    const re = new RegExp(`(@(?:${alt}))`, 'gi');
    return chunk.split(re).map((p, j) => (j % 2 ? <span key={`${k}-${j}`} class="mention-chip">{p}</span> : p));
  };
  return parts.map((t, i) => (i % 2 ? (t.startsWith(location.origin + '/') ? <Link key={i} to={t.slice(location.origin.length)}>{t.replace(/^https?:\/\//, '')}</Link> : <a key={i} href={t} target="_blank" rel="noopener noreferrer">{t.replace(/^https?:\/\//, '')}</a>) : renderMentions(t, i)));
}
function PollModal({ onClose, onCreate }) {
  const [question, setQuestion] = useState('');
  const [opts, setOpts] = useState(['', '']);
  const rsvp = () => {
    setQuestion('Can you serve this Sunday?');
    setOpts(['Yes, I\'m available', 'Maybe / late', 'Can\'t make it']);
  };
  const submit = e => {
    e.preventDefault();
    const q = question.trim();
    const clean = opts.map(o => o.trim()).filter(Boolean).slice(0, 6);
    if (!q || clean.length < 2) return toast('Add a question and at least 2 options.', true);
    onCreate({ question: q, options: clean.map((text, i) => ({ id: 'o' + i, text, votes: [] })) });
    onClose();
  };
  return <Modal title="Quick poll" onClose={onClose}><form onSubmit={submit} class="col">
    <button type="button" class="self" onClick={rsvp}>Use Sunday RSVP preset</button>
    <Field label="Question"><input autoFocus value={question} onInput={e => setQuestion(e.target.value)} placeholder="What time should soundcheck start?" /></Field>
    <div class="col">
      {opts.map((v, i) => <div class="row tight" key={i}><input class="grow" value={v} placeholder={`Option ${i + 1}`} onInput={e => setOpts(o => o.map((x, j) => (j === i ? e.target.value : x)))} />{opts.length > 2 && <IconBtn n="x" label="Remove option" onClick={() => setOpts(o => o.filter((_, j) => j !== i))} />}</div>)}
      {opts.length < 6 && <button type="button" class="plain" onClick={() => setOpts(o => [...o, ''])}><Icon n="plus" />Add option</button>}
    </div>
    <footer><button type="button" onClick={onClose}>Cancel</button><button class="main">Post poll</button></footer>
  </form></Modal>;
}
function ShareCardModal({ onClose, onShare }) {
  const [kind, setKind] = useState('song'), [q, setQ] = useState('');
  const songs = useList('songs', { order: ['updatedAt', 'desc'], limit: 400 });
  const sets = useSets();
  const list = (kind === 'song' ? songs : sets) || [];
  const filtered = list.filter(x => `${x.title} ${x.artist || ''} ${x.date || ''}`.toLowerCase().includes(q.toLowerCase())).slice(0, 30);
  return <Modal title="Share to Team Chat" onClose={onClose} wide class="tall">
    <Tabs label="Share type" value={kind} onChange={setKind} items={[['song', 'Song'], ['setlist', 'Setlist']]} />
    <label class="searchbox"><Icon n="search" /><input type="search" placeholder={`Search ${kind}s`} value={q} onInput={e => setQ(e.target.value)} /></label>
    <ul class="list">{filtered.map(x => {
      const dp = kind === 'setlist' ? parseDateParts(x.date) : null;
      return <li class="item" key={x.id}>
        {kind === 'song' ? <Art src={x.artwork} title={x.title} song={x} /> : <SetDateBadge set={x} dp={dp} />}
        <span class="names"><b>{x.title}</b><span>{kind === 'song' ? (x.artist || 'Church library') : `${(x.items || []).length} songs`}</span></span>
        {kind === 'song' && x.key && <span class="keytag">{x.key}</span>}
        <button class="main" onClick={() => {
          onShare(kind === 'song'
            ? { cardType: 'song', id: x.id, title: x.title, sub: x.artist || 'Church library', key: x.key || '', topic: x.topic || detectTopic(x) }
            : { cardType: 'setlist', id: x.id, title: x.title, sub: `${(x.items || []).length} songs`, date: x.date || '' });
          onClose();
        }}>Share</button>
      </li>;
    })}</ul>
  </Modal>;
}
function Messages({ cur }) {
  const u = user.use(), appRole = useAppRole(), dir = useDirectory();
  const canPin = isLeaderOrAdmin(appRole);
  const msgs = useList(`teams/${cur}/messages`, { order: ['at', 'desc'], limit: 200 });
  const typingList = useList(`teams/${cur}/typing`, { limit: 30 });
  const [t, setT] = useState(''), [replyTo, setReplyTo] = useState(null), [editingId, setEditingId] = useState(null), [editText, setEditText] = useState('');
  const [pickerFor, setPickerFor] = useState(null), [filter, setFilter] = useState('all'), [searchQ, setSearchQ] = useState(''), [showSearch, setShowSearch] = useState(false);
  const [pinOpen, setPinOpen] = useState(true), [pollOpen, setPollOpen] = useState(false), [shareOpen, setShareOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState(null), [highlightId, setHighlightId] = useState(null);
  const [seenSnapshot] = useState(() => readAt.get()[cur] || 0);
  const box = useRef(), inputRef = useRef(), lastType = useRef(0);
  const members = useMemo(() => {
    const m = (dir || []).map(x => ({ uid: x.id, name: x.name || 'Member', role: x.role || '' }));
    if (u && !m.some(x => x.uid === u.uid)) m.unshift({ uid: u.uid, name: u.name || 'You', role: '' });
    return m;
  }, [dir, u?.uid, u?.name]);
  const dirByUid = useMemo(() => Object.fromEntries((dir || []).map(m => [m.id, m])), [dir]);

  useEffect(() => {
    if (box.current && filter === 'all' && !searchQ) box.current.scrollTop = 1e9;
    if (msgs?.[0]) markRead(cur, msgs[0].at);
  }, [msgs?.length]);
  useEffect(() => () => { if (u?.uid) db.del(`teams/${cur}/typing/${u.uid}`).catch(() => {}); }, [cur, u?.uid]);

  const sendTyping = val => {
    if (!u?.uid) return;
    if (!val.trim()) { db.del(`teams/${cur}/typing/${u.uid}`).catch(() => {}); return; }
    const now = Date.now();
    if (now - lastType.current < 2000) return;
    lastType.current = now;
    db.set(`teams/${cur}/typing/${u.uid}`, { uid: u.uid, name: u.name || 'Member', expiresAt: now + 5000 }).catch(() => {});
  };
  const onComposerInput = e => {
    const val = e.target.value;
    setT(val);
    sendTyping(val);
    const pos = e.target.selectionStart ?? val.length;
    const before = val.slice(0, pos);
    const hit = before.match(/(?:^|\s)@([a-z0-9 ]{0,20})$/i);
    setMentionQuery(hit ? hit[1].toLowerCase() : null);
  };
  const insertMention = name => {
    const el = inputRef.current;
    const pos = el?.selectionStart ?? t.length;
    const before = t.slice(0, pos).replace(/@([a-z0-9 ]{0,20})$/i, `@${name} `);
    const after = t.slice(pos);
    setT(before + after);
    setMentionQuery(null);
    requestAnimationFrame(() => el?.focus());
  };
  const mentionHits = mentionQuery == null ? [] : [
    { uid: 'all', name: 'all', role: '', label: 'Everyone on the team' },
    ...members.filter(m => m.name.toLowerCase().includes(mentionQuery)),
  ].slice(0, 6);

  const l = [...(msgs || [])].reverse();
  const pinnedMsgs = l.filter(m => m.pinned);
  const myName = (u?.name || '').toLowerCase();
  const shown = l.filter(m => {
    if (filter === 'pinned' && !m.pinned) return false;
    if (filter === 'mentions') {
      const mentions = extractMentions(m.text || '');
      const hitMe = mentions.some(x => x === 'all' || x === 'team' || (myName && (x === myName || myName.startsWith(x))));
      if (!hitMe) return false;
    }
    if (searchQ.trim()) {
      const blob = `${m.text || ''} ${m.name || ''} ${m.poll?.question || ''} ${m.card?.title || ''}`.toLowerCase();
      if (!blob.includes(searchQ.trim().toLowerCase())) return false;
    }
    return true;
  });
  const firstUnreadIdx = seenSnapshot > 0 ? shown.findIndex(m => m.uid !== u?.uid && m.at > seenSnapshot) : -1;
  const typingActive = (typingList || []).filter(x => x.id !== u?.uid && x.expiresAt > Date.now());
  const jumpTo = id => {
    const el = document.getElementById('msg-' + id);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightId(id);
    setTimeout(() => setHighlightId(h => (h === id ? null : h)), 1800);
  };
  const toggleReaction = attempt(async (m, emoji) => {
    const curMap = { ...(m.reactions || {}) };
    const list = Array.isArray(curMap[emoji]) ? [...curMap[emoji]] : [];
    const idx = list.indexOf(u.uid);
    if (idx >= 0) list.splice(idx, 1); else list.push(u.uid);
    if (list.length) curMap[emoji] = list; else delete curMap[emoji];
    setPickerFor(null);
    await db.update(`teams/${cur}/messages/${m.id}`, { reactions: curMap });
  });
  const toggleVote = attempt(async (m, optId) => {
    if (!m.poll) return;
    const options = m.poll.options.map(o => {
      const votes = Array.isArray(o.votes) ? o.votes.filter(uid => uid !== u.uid) : [];
      if (o.id === optId && !o.votes?.includes(u.uid)) votes.push(u.uid);
      return { ...o, votes };
    });
    await db.update(`teams/${cur}/messages/${m.id}`, { poll: { ...m.poll, options } });
  });
  const togglePin = attempt(async m => {
    await db.update(`teams/${cur}/messages/${m.id}`, { pinned: !m.pinned });
    toast(m.pinned ? 'Unpinned' : 'Pinned to top');
  });
  const saveEdit = attempt(async m => {
    const text = editText.trim();
    if (!text) return;
    if (!canEditChatMessage(m, u?.uid)) {
      setEditingId(null);
      return toast('Messages can only be edited within 15 minutes of sending.', true);
    }
    await db.update(`teams/${cur}/messages/${m.id}`, { text: text.slice(0, 4000), editedAt: Date.now() });
    setEditingId(null);
    setEditText('');
    toast('Message updated');
  });
  const sendText = attempt(async e => {
    e.preventDefault();
    const text = t.trim();
    if (!text) return;
    setT(''); setMentionQuery(null);
    const reply = replyTo ? { id: replyTo.id, name: replyTo.name, text: String(replyTo.text || replyTo.poll?.question || replyTo.card?.title || '').slice(0, 90) } : null;
    setReplyTo(null);
    await db.del(`teams/${cur}/typing/${u.uid}`).catch(() => {});
    await db.add(`teams/${cur}/messages`, { uid: u.uid, name: u.name, text: text.slice(0, 4000), at: Date.now(), ...(reply ? { replyTo: reply } : {}) });
  });
  const sendPoll = attempt(async poll => {
    await db.add(`teams/${cur}/messages`, { uid: u.uid, name: u.name, kind: 'poll', text: `📊 ${poll.question}`, poll, at: Date.now() });
  });
  const sendCard = attempt(async card => {
    await db.add(`teams/${cur}/messages`, { uid: u.uid, name: u.name, kind: 'card', text: `Shared ${card.cardType}: ${card.title}`, card, at: Date.now() });
  });

  const dayOf = ts => new Date(ts).toDateString();
  const dayLabel = ts => (dayOf(ts) === dayOf(Date.now()) ? 'Today' : new Date(ts).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' }));

  return <div class="chat">
    <div class="chat-tools">
      <div class="chips" role="group" aria-label="Filter messages">
        <button class={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>All</button>
        <button class={filter === 'pinned' ? 'on' : ''} onClick={() => setFilter('pinned')}>Pinned{pinnedMsgs.length ? ` (${pinnedMsgs.length})` : ''}</button>
        <button class={filter === 'mentions' ? 'on' : ''} onClick={() => setFilter('mentions')}>@Mentions</button>
      </div>
      <IconBtn n="search" label="Search messages" aria-pressed={showSearch} onClick={() => { setShowSearch(s => !s); if (showSearch) setSearchQ(''); }} />
    </div>
    {showSearch && <label class="searchbox chat-search"><Icon n="search" /><input autoFocus type="search" placeholder="Search chat messages…" value={searchQ} onInput={e => setSearchQ(e.target.value)} />{searchQ && <IconBtn n="x" label="Clear search" onClick={() => setSearchQ('')} />}</label>}
    <SundayNotesCard teamId={cur} canEdit={canPin} />
    {pinnedMsgs.length > 0 && filter === 'all' && !searchQ && (
      <div class="pinned-bar">
        <button class="pinned-head" onClick={() => setPinOpen(o => !o)}>
          <span class="pinned-head-lbl"><Icon n="pin" /> <b>{pinnedMsgs.length} pinned announcement{pinnedMsgs.length > 1 ? 's' : ''}</b></span>
          <Icon n={pinOpen ? 'up' : 'down'} />
        </button>
        {pinOpen && <ul class="pinned-list">{pinnedMsgs.slice(-3).reverse().map(pm => (
          <li key={pm.id}>
            <button class="plain pinned-jump" onClick={() => jumpTo(pm.id)}><b>{pm.name}:</b> {pm.text || pm.poll?.question || pm.card?.title}</button>
            {canPin && <button class="plain" onClick={() => togglePin(pm)}>Unpin</button>}
          </li>
        ))}</ul>}
      </div>
    )}
    <div class="msgs" role="log" ref={box}>
      {shown.map((m, i) => {
        const first = !i || dayOf(shown[i - 1].at) !== dayOf(m.at);
        const same = !first && shown[i - 1].uid === m.uid && i !== firstUnreadIdx;
        const sender = dirByUid[m.uid];
        const totalVotes = m.poll ? new Set(m.poll.options.flatMap(o => o.votes || [])).size : 0;
        const reactions = Object.entries(m.reactions || {}).filter(([, arr]) => Array.isArray(arr) && arr.length);
        return <div key={m.id} class={'msg-wrap' + (m.uid === u.uid ? ' me' : '')}>
          {first && <p class="dayline">{dayLabel(m.at)}</p>}
          {i === firstUnreadIdx && <p class="unread-divider"><span>New messages</span></p>}
          <div id={'msg-' + m.id} class={'msg' + (m.uid === u.uid ? ' me' : '') + (same ? ' same' : '') + (m.pinned ? ' is-pinned' : '') + (highlightId === m.id ? ' flash-hl' : '')}>
            {m.uid !== u.uid && !same && <b class="msg-author"><MemberName name={sender?.name || m.name} role={sender?.role} role2={sender?.role2} /></b>}
            {m.replyTo && <button class="reply-quote" onClick={() => jumpTo(m.replyTo.id)}><b>{m.replyTo.name}</b><span>{m.replyTo.text}</span></button>}
            {editingId === m.id ? (
              <div class="msg-edit-box">
                <input autoFocus value={editText} onInput={e => setEditText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); saveEdit(m); } if (e.key === 'Escape') setEditingId(null); }} />
                <div class="row tight"><button class="main" onClick={() => saveEdit(m)}>Save</button><button class="plain" onClick={() => setEditingId(null)}>Cancel</button></div>
              </div>
            ) : m.kind === 'poll' && m.poll ? (
              <div class="poll-card">
                <p class="poll-q">{m.poll.question}</p>
                <div class="poll-opts">
                  {m.poll.options.map(opt => {
                    const count = (opt.votes || []).length;
                    const pct = totalVotes ? Math.round((count / totalVotes) * 100) : 0;
                    const voted = (opt.votes || []).includes(u.uid);
                    return <button key={opt.id} class={'poll-opt' + (voted ? ' voted' : '')} onClick={() => toggleVote(m, opt.id)}>
                      <span class="poll-bar" style={{ width: pct + '%' }} />
                      <span class="poll-label">{opt.text}</span>
                      <span class="poll-meta">{count}{totalVotes > 0 ? ` (${pct}%)` : ''}</span>
                    </button>;
                  })}
                </div>
                <small class="quiet">{totalVotes} vote{totalVotes === 1 ? '' : 's'}</small>
              </div>
            ) : m.kind === 'card' && m.card ? (
              <Link class="share-card" to={m.card.cardType === 'setlist' ? '/setlists/' + m.card.id : '/songs/' + m.card.id}>
                {m.card.cardType === 'setlist'
                  ? <SetDateBadge set={m.card} dp={parseDateParts(m.card.date)} />
                  : <Art title={m.card.title} song={m.card} />}
                <span class="names"><b>{m.card.title}</b><span>{m.card.sub || (m.card.cardType === 'setlist' ? 'Setlist' : 'Song')}</span></span>
                {m.card.key && <span class="keytag">{m.card.key}</span>}
              </Link>
            ) : (
              <p><Rich text={m.text} members={members} /></p>
            )}
            <div class="msg-foot">
              <time>{m.pinned ? <span class="msg-pin-ic" aria-label="Pinned"><Icon n="pin" /> </span> : null}{new Date(m.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}{m.editedAt ? ' · edited' : ''}</time>
              <div class="msg-actions">
                <button class="plain act-btn" title="React" onClick={() => setPickerFor(pickerFor === m.id ? null : m.id)}>☺</button>
                <button class="plain act-btn" title="Reply" aria-label="Reply" onClick={() => { setReplyTo(m); inputRef.current?.focus(); }}><Icon n="reply" /></button>
                {canPin && <button class="plain act-btn" title={m.pinned ? 'Unpin' : 'Pin'} aria-label={m.pinned ? 'Unpin' : 'Pin'} onClick={() => togglePin(m)}><Icon n="pin" /></button>}
                {canEditChatMessage(m, u?.uid) && <button class="plain act-btn" title="Edit (within 15 min)" aria-label="Edit message" onClick={() => { setEditingId(m.id); setEditText(m.text || ''); }}><Icon n="edit" /></button>}
                {(m.uid === u.uid || canPin) && <button class="plain act-btn" title="Delete" aria-label="Delete message" onClick={attempt(async () => { await db.del(`teams/${cur}/messages/${m.id}`); toast('Message deleted', false, attempt(() => { const { id: x, ...r } = m; return db.set(`teams/${cur}/messages/${x}`, r); })); })}><Icon n="trash" /></button>}
              </div>
            </div>
            {pickerFor === m.id && <div class="react-pop" role="group" aria-label="Pick reaction">{CHAT_REACTIONS.map(em => <button key={em} onClick={() => toggleReaction(m, em)}>{em}</button>)}</div>}
            {reactions.length > 0 && <div class="reactions">{reactions.map(([em, uids]) => <button key={em} class={uids.includes(u.uid) ? 'on' : ''} onClick={() => toggleReaction(m, em)}>{em} {uids.length}</button>)}</div>}
          </div>
        </div>;
      })}
      {msgs && !shown.length && <p class="quiet">{filter !== 'all' || searchQ ? 'No matching messages.' : 'No messages yet. Say hello to the team!'}</p>}
    </div>
    {typingActive.length > 0 && <p class="typing-line">{typingActive.map(x => x.name).join(', ')} {typingActive.length > 1 ? 'are' : 'is'} typing…</p>}
    {replyTo && <div class="reply-dock"><span>Replying to <b>{replyTo.name}</b>: {String(replyTo.text || replyTo.poll?.question || replyTo.card?.title || '').slice(0, 60)}</span><IconBtn n="x" label="Cancel reply" onClick={() => setReplyTo(null)} /></div>}
    {mentionHits.length > 0 && <div class="mention-pop">{mentionHits.map(m => <button key={m.uid} type="button" onClick={() => insertMention(m.name)}>{m.uid === 'all' ? '📣 @all' : `${roleEmoji(m.role)} ${m.name}`}{m.label ? <small>{m.label}</small> : null}</button>)}</div>}
    <form class="row chat-compose" onSubmit={sendText}>
      <button type="button" class="plain compose-tool" title="Create poll" aria-label="Create poll" onClick={() => setPollOpen(true)}>📊</button>
      <button type="button" class="plain compose-tool" title="Share song or setlist" aria-label="Share song or setlist" onClick={() => setShareOpen(true)}><Icon n="music" /></button>
      <input ref={inputRef} class="grow" aria-label="Message" placeholder="Message the team… (@ to mention)" value={t} onInput={onComposerInput} onBlur={() => { if (u?.uid) db.del(`teams/${cur}/typing/${u.uid}`).catch(() => {}); }} />
      <button class="main">Send</button>
    </form>
    {pollOpen && <PollModal onClose={() => setPollOpen(false)} onCreate={sendPoll} />}
    {shareOpen && <ShareCardModal onClose={() => setShareOpen(false)} onShare={sendCard} />}
  </div>;
}
export function Join({ kind, id, code }) {
  const u = user.use(), [err, setErr] = useState('');
  const ok = ['setlists', 'teams'].includes(kind);
  const targetId = kind === 'teams' ? TEAM_ID : id;
  const join = async () => {
    const already = await db.get(`${kind}/${targetId}`).catch(() => null);
    if (!already?.memberIds?.includes(u.uid)) {
      await db.set(`${kind}/${targetId}/joins/${u.uid}`, { code, at: Date.now() });
      await db.update(`${kind}/${targetId}`, { memberIds: union(u.uid), ['members.' + u.uid]: { name: u.name, role: 'member' } });
    }
    go(kind === 'teams' ? '/team' : `/setlists/${id}`, true);
  };
  if (!ok) return <Missing what="invite" />;
  return <div class="page narrow"><h1>Join {kind === 'teams' ? TEAM_NAME : 'this setlist'}</h1><p>You'll join as {u.name}.</p>{err && <p class="bad">{err}</p>}<button class="main" onClick={() => join().catch(e => { console.error(e); setErr('This invite no longer works. Ask for a new link.'); })}>Join</button></div>;
}

function SundayNotesCard({ teamId, canEdit }) {
  const u = user.use();
  const doc = useDoc(u ? `teams/${teamId}/private/sunday` : null);
  const [editing, setEditing] = useState(false);
  const [rehearsal, setRehearsal] = useState(''), [dress, setDress] = useState(''), [notes, setNotes] = useState('');
  const openEdit = () => {
    setRehearsal(doc?.rehearsalTime || '');
    setDress(doc?.dressCode || '');
    setNotes(doc?.keyNotes || '');
    setEditing(true);
  };
  const save = attempt(async e => {
    e.preventDefault();
    await db.set(`teams/${teamId}/private/sunday`, {
      rehearsalTime: rehearsal.trim(),
      dressCode: dress.trim(),
      keyNotes: notes.trim(),
      updatedAt: Date.now(),
      updatedBy: u?.name || 'Leader',
    }, { merge: true });
    setEditing(false);
    toast('Sunday Notes updated');
  });
  const hasAny = doc && (doc.rehearsalTime || doc.dressCode || doc.keyNotes);
  if (!hasAny && !canEdit) return null;
  return <div class="sunday-notes-card">
    <div class="sunday-notes-inline">
      <span class="sunday-notes-title"><Icon n="pin" /> <b>This Sunday</b></span>
      {hasAny ? <div class="sunday-notes-body">
        {doc.rehearsalTime && <span><b>Rehearsal:</b> {doc.rehearsalTime}</span>}
        {doc.dressCode && <span><b>Dress:</b> {doc.dressCode}</span>}
        {doc.keyNotes && <span><b>Notes:</b> {doc.keyNotes}</span>}
      </div> : <small class="quiet sunday-notes-empty">No reminders pinned yet</small>}
      {canEdit && <button type="button" class="plain sunday-notes-edit" onClick={openEdit}>{hasAny ? 'Edit' : 'Add'}</button>}
    </div>
    {editing && <Modal title="This Sunday Notes" onClose={() => setEditing(false)}>
      <form onSubmit={save}>
        <Field label="Rehearsal time"><input value={rehearsal} onInput={e => setRehearsal(e.target.value)} placeholder="e.g. Saturday 4:00 PM / Sunday 8:00 AM" /></Field>
        <Field label="Dress code"><input value={dress} onInput={e => setDress(e.target.value)} placeholder="e.g. White top, dark jeans" /></Field>
        <Field label="Key notes"><textarea rows="3" value={notes} onInput={e => setNotes(e.target.value)} placeholder="Transition reminders, communion cues, etc." /></Field>
        <footer><button type="button" onClick={() => setEditing(false)}>Cancel</button><button class="main">Save notes</button></footer>
      </form>
    </Modal>}
  </div>;
}

/* ---------- account and tools ---------- */
export function Settings({ onClose }) {
  const u = user.use(), p = prefs.use(), profile = useDoc(u ? `users/${u.uid}/profile/main` : null), [tab, setTab] = useState('you'), [name, setName] = useState(u?.name || ''), [role, setRole] = useState(''), [role2, setRole2] = useState(''), [use, setUse] = useState(null), [fb, setFb] = useState(false), [adminOpen, setAdminOpen] = useState(false), pick = useRef(), prefPick = useRef();
  useEffect(() => { setName(profile?.name || u?.name || ''); setRole(profile?.role || ''); setRole2(profile?.role2 || ''); }, [profile?.name, profile?.role, profile?.role2, u?.name]);
  const mainTeam = useDoc(u ? 'teams/' + TEAM_ID : null);
  useEffect(() => { if (u && !isLocal) api('/usage').then(setUse).catch(() => {}); }, [u?.uid]);
  const backup = attempt(async () => {
    const [l, sl] = await Promise.all([
      new Promise(ok => { let off; off = db.watchList('songs', { limit: 500 }, x => { ok(x); setTimeout(() => off?.()); }); }),
      new Promise(ok => { let off; off = db.watchList('setlists', { limit: 300 }, x => { ok(x); setTimeout(() => off?.()); }); }),
    ]);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({
      app: 'living-bread-music',
      songs: l.map(({ id, ownerId, ownerName, ratings, trackId, ...x }) => x),
      setlists: sl.map(({ id, ownerId, ownerName, memberIds, members, ...x }) => x),
    }, null, 1)], { type: 'application/json' }));
    a.download = `Living Bread Worship backup ${today()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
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
    if (!await confirmBox(`Add ${label}?`, 'Existing church songs with the same title are reused; nothing is replaced.', 'Add')) return;

    const existing = await new Promise(ok => {
      let off;
      off = db.watchList('songs', { limit: 500 }, x => { ok(x); setTimeout(() => off?.()); });
    });
    const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
    const byTitle = new Map();
    for (const s of existing) {
      const k = norm(s.title);
      if (k && !byTitle.has(k)) byTitle.set(k, s);
    }

    let addedSongs = 0, addedSets = 0;
    const ensureSong = async x => {
      const title = smartTitleCase(String(x.title || 'Untitled').trim() || 'Untitled');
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
        topic: detectTopic({ title, tags, genre, chart: String(x.chart || '') }),
        artwork: /^https?:/.test(x.artwork || '') ? x.artwork : '',
        public: true,
      };
      const id = await createSong(data);
      const created = { ...data, id };
      if (k) byTitle.set(k, created);
      addedSongs++;
      return created;
    };

    for (const x of inSongs) await ensureSong(x);
    for (const s of inSets) {
      const setId = await createSetlist(smartTitleCase(String(s.title || 'Untitled setlist').trim() || 'Untitled setlist'), String(s.date || ''));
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
    toast(doneLabel ? `Added ${doneLabel}` : 'All songs were already in the church library');
  });
  return <Modal title="Preferences" onClose={onClose} wide>
    <Tabs label="Preferences" value={tab} onChange={setTab} items={[['you', 'You'], ['playing', 'Playing'], ['storage', 'Storage']]} />
    {tab === 'you' && <>{u && <form class="field profile-merge-form" onSubmit={attempt(async e => {
      e.preventDefault();
      const cleanName = name.trim() || u.name || 'Team Member';
      if (!isLocal && cleanName !== u.name) await auth.rename(cleanName).catch(() => {});
      await db.set(`users/${u.uid}/profile/main`, { ...(profile || {}), name: cleanName, role: role || '', role2: role2 || '', updatedAt: Date.now() }, { merge: true });
      await syncDirectory(u, { name: cleanName, role: role || '', role2: role2 || '', appRole: profile?.appRole || 'member' });
      if (p.autoRoleView !== false && role) {
        const isSinger = ['vocals', 'lyrics'].includes(role);
        setPref(isSinger ? { notation: 'hidden', instrument: 'vocals' } : { notation: 'letters', instrument: 'all' });
        try { localStorage.removeItem(`livingbread:view:${u.uid}`); } catch {}
      }
      toast('Profile saved');
    })}>
      <span id="yn">Name & church role</span>
      <div class="profile-one-row">
        <input aria-labelledby="yn" value={name} onInput={e => setName(e.target.value)} placeholder="Your name" />
        <select aria-label="Primary role" value={role} onChange={e => setRole(e.target.value)}>
          <option value="">Primary role…</option>
          {TEAM_ROLES.map(([id, label]) => <option key={id} value={id}>{roleEmoji(id)} {label}</option>)}
        </select>
        <select aria-label="Secondary role" value={role2} onChange={e => setRole2(e.target.value)}>
          <option value="">Secondary…</option>
          {TEAM_ROLES.filter(([id]) => id !== role).map(([id, label]) => <option key={id} value={id}>{roleEmoji(id)} {label}</option>)}
        </select>
        <button class="main">Save</button>
      </div>
    </form>}
      <div class="field"><span>Colors</span><Choice label="Colors" value={p.theme} onChange={theme => setPref({ theme })} items={[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark'], ['oled', 'OLED']]} /></div>
      <label class="slider">App text size <output>{Math.round((p.uiScale ?? 1) * 100)}%</output><input type="range" min="0.85" max="1.3" step="0.05" value={p.uiScale ?? 1} onInput={e => setPref({ uiScale: +e.target.value })} /></label>
      <label class="switch"><input type="checkbox" checked={p.ecoMode !== false} onChange={e => setPref({ ecoMode: e.target.checked })} /><span><b>Minimal resource mode (Eco)</b><small>Turns off blur, heavy shadows, and background motion so laptops and phones run fast.</small></span></label>
      <label class="switch"><input type="checkbox" checked={!!p.notificationsEnabled} onChange={async e => {
        const want = e.target.checked;
        if (want && typeof Notification !== 'undefined' && Notification.permission === 'default') {
          await Notification.requestPermission().catch(() => {});
        }
        setPref({ notificationsEnabled: want });
        toast(want ? 'Team notifications enabled' : 'Team notifications turned off');
      }} /><span><b>Team notifications (in-app & browser)</b><small>Alerts for new setlists, team messages, and @mentions while open. Closed-app push requires FCM/VAPID setup.</small></span></label>
      <div class="prefs-grid2">
        <button onClick={() => setFb(true)}>Feedback / bug report</button>
        {u && <button onClick={() => setAdminOpen(true)}>Super Admin & roles</button>}
        {u && !isLocal && <button onClick={attempt(async () => { await removeSession(u); await auth.signOut(); onClose(); go('/'); })}>Sign out</button>}
      </div>
      {u && !isLocal && u.verified === false && <div class="hint col"><p>Your email isn't confirmed yet. You can use the app, but sharing backing tracks needs it. Look in your spam folder too.</p><button class="self" onClick={attempt(async () => { await auth.verify(); toast('Confirmation email sent'); })}>Send the email again</button></div>}
      {u && <ActiveDevicesSection />}</>}
    {tab === 'playing' && <>
      <div class="field display-prefs-box">
        <span class="display-prefs-head">Display & Stage View</span>
        <div class="prefs-grid2">
          <div class="field"><span>I play</span><select aria-label="I play" value={p.instrument} onChange={e => setPref({ instrument: e.target.value })}>{M.INSTRUMENTS.map(i => <option key={i} value={i}>{i === 'all' ? 'Everything' : i[0].toUpperCase() + i.slice(1)}</option>)}</select></div>
          <div class="field"><span>Chart view</span><Choice label="Chords" value={p.notation} onChange={notation => setPref({ notation })} items={[['letters', 'Chords'], ...(p.showNashville ? [['numbers', '1–4–5']] : []), ['hidden', 'Lyrics']]} /></div>
          <div class="field"><span>Chart text size</span><div class="step"><div><button type="button" aria-label="Smaller text" onClick={() => setPref({ font: Math.max(12, p.font - 1) })}>−</button><output>{p.font}</output><button type="button" aria-label="Larger text" onClick={() => setPref({ font: Math.min(44, p.font + 1) })}>+</button></div></div></div>
          <div class="field"><span>Columns</span><Choice label="Layout" value={p.columns} onChange={columns => setPref({ columns })} items={[[1, '1 col'], [2, '2 col']]} /></div>
          <div class="field"><span>Count-in</span><Choice label="Count-in" value={p.countIn} onChange={countIn => setPref({ countIn })} items={[[0, 'Off'], [1, '1 bar'], [2, '2 bars']]} /></div>
          <div class="field"><span>Beats per chord</span><Choice label="Beats" value={p.chordBeats} onChange={chordBeats => setPref({ chordBeats })} items={[[1, '1'], [2, '2'], [4, '4']]} /></div>
        </div>
        <label class="slider">Click volume<input type="range" min="0" max="1.25" step="0.01" value={p.clickVolume} onInput={e => setPref({ clickVolume: +e.target.value })} /></label>
      </div>
      <div class="field">
        <span>Optional features</span>
        <div class="prefs-switches-grid2">
          <label class="switch compact"><input type="checkbox" checked={p.autoRoleView !== false} onChange={e => setPref({ autoRoleView: e.target.checked })} /><span><b>Auto-detect role view</b><small>Lyrics for singers, chords for band.</small></span></label>
          <label class="switch compact"><input type="checkbox" checked={!!p.showNashville} onChange={e => setPref({ showNashville: e.target.checked })} /><span><b>Nashville numbers</b><small>Show 1–4–5 chord view option.</small></span></label>
          <label class="switch compact"><input type="checkbox" checked={p.follow} onChange={e => setPref({ follow: e.target.checked })} /><span><b>Scroll with recording</b><small>Keep active line in view.</small></span></label>
          <label class="switch compact"><input type="checkbox" checked={p.autoNext} onChange={e => setPref({ autoNext: e.target.checked })} /><span><b>Auto-next song</b><small>Advance when a track ends.</small></span></label>
          <label class="switch compact"><input type="checkbox" checked={p.split} onChange={e => setPref({ split: e.target.checked })} /><span><b>Split click / music</b><small>Click left, track right.</small></span></label>
          <label class="switch compact"><input type="checkbox" checked={p.mono} onChange={e => setPref({ mono: e.target.checked })} /><span><b>Light playback</b><small>Half memory for phones.</small></span></label>
          <label class="switch compact"><input type="checkbox" checked={p.flash} onChange={e => setPref({ flash: e.target.checked })} /><span><b>Visual beat flash</b><small>Flash screen edge on click.</small></span></label>
          <label class="switch compact"><input type="checkbox" checked={p.showClock !== false} onChange={e => setPref({ showClock: e.target.checked })} /><span><b>Stage clock</b><small>Show clock in Perform bar.</small></span></label>
          <label class="switch compact"><input type="checkbox" checked={!!p.chordColors} onChange={e => setPref({ chordColors: e.target.checked })} /><span><b>Chord color hints</b><small>Highlight I, IV, V, vi.</small></span></label>
          <label class="switch compact"><input type="checkbox" checked={!!p.collapseRepeats} onChange={e => setPref({ collapseRepeats: e.target.checked })} /><span><b>Collapse repeats</b><small>Condense duplicate sections.</small></span></label>
          <label class="switch compact"><input type="checkbox" checked={p.showLastSung !== false} onChange={e => setPref({ showLastSung: e.target.checked })} /><span><b>Last sung caption</b><small>Show date under songs.</small></span></label>
          <label class="switch compact"><input type="checkbox" checked={!!p.showPractice} onChange={e => setPref({ showPractice: e.target.checked })} /><span><b>Practice tools</b><small>Checklists & speed builder.</small></span></label>
          <label class="switch compact"><input type="checkbox" checked={!!p.showMoodTags} onChange={e => setPref({ showMoodTags: e.target.checked })} /><span><b>Mood filter tags</b><small>Fast Praise, Slow, Altar…</small></span></label>
          <label class="switch compact"><input type="checkbox" checked={!!p.showTemplates} onChange={e => setPref({ showTemplates: e.target.checked })} /><span><b>Setlist templates</b><small>Template button on Setlists.</small></span></label>
          <label class="switch compact"><input type="checkbox" checked={!!(p.showMemo || p.showVoiceMemo)} onChange={e => setPref({ showMemo: e.target.checked, showVoiceMemo: e.target.checked })} /><span><b>Voice memo recorder</b><small>Private rehearsal memos.</small></span></label>
        </div>
      </div>
      <ChordDirectoriesSetting p={p} />
      <button class="self" onClick={() => panel.set('midi')}>Pedals, MIDI and shortcuts</button></>}
    {tab === 'storage' && <>{use && <><p>The team has used {size(use.used)} of {size(use.limit)} for shared backing tracks. It's free, and stops when full.</p><progress value={use.used / use.limit} aria-label="Storage used" /></>}
      {u && <div class="field"><span>Church library backup</span><div class="prefs-grid2"><button onClick={backup}>Save a backup</button><button onClick={() => pick.current.click()}>Add from a backup</button><button onClick={() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'living-bread-prefs', prefs: prefs.get() }, null, 1)], { type: 'application/json' })); a.download = 'Living Bread Worship preferences.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }}>Export prefs</button><button onClick={() => prefPick.current.click()}>Import prefs</button></div><input ref={pick} hidden type="file" accept=".json" onChange={e => { restore(e.target.files[0]); e.target.value = ''; }} /><input ref={prefPick} hidden type="file" accept=".json" onChange={attempt(async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const j = JSON.parse(await f.text()); const clean = validatePrefsBackup(j?.prefs || j); if (!clean || !Object.keys(clean).length) throw new Error('Invalid preferences file.'); setPref(clean); toast('Preferences restored'); })} /><small>Backups hold songs, setlists, words, and chords (not backing tracks).</small></div>}
      <CompanionSettings />
      <div class="field"><span>This device</span><div class="prefs-grid2"><button class="main" onClick={() => { onClose(); go('/storage'); }}><Icon n="saved" />Manage saved tracks</button><button onClick={attempt(async () => { await unpinAll(); await offline.clear(); toast('Downloads removed'); })}>Remove downloads</button><button onClick={attempt(async () => { await caches.delete('livingbread-model'); toast('Splitter removed. It downloads again when you need it.'); })}>Remove the splitter</button></div></div></>}
  {fb && <FeedbackModal onClose={() => setFb(false)} />}{adminOpen && <AdminPanel teams={mainTeam ? [mainTeam] : []} onClose={() => setAdminOpen(false)} />}</Modal>;
}

function CompanionSettings() {
  const [url, setUrl] = useState(() => getCompanionUrl() || DEFAULT_COMPANION_URL);
  const [gpuUrl, setGpuUrl] = useState(() => getCloudGpuUrl());
  const [status, setStatus] = useState('');
  const [checking, setChecking] = useState(false);

  const check = async (target = url) => {
    const cleanTarget = normalizeServerUrl(target) || DEFAULT_COMPANION_URL;
    setUrl(cleanTarget);
    setCompanionUrl(cleanTarget);
    setChecking(true);
    setStatus('Checking connection…');
    try {
      const hit = await probeCompanion(cleanTarget);
      if (hit) {
        setUrl(hit.url);
        const modeNote = hit.status?.localRelayOnly ? ' · local relay only' : '';
        setStatus(`Connected to ${hit.url}${hit.status?.capture ? ' (YouTube M4A ready)' : ''}${modeNote}`);
      } else {
        setStatus('Not reachable. Run node server.mjs on your church laptop and use http://localhost:3000 (not 0.0.0.0 or https://).');
      }
    } finally {
      setChecking(false);
    }
  };

  return <div class="companion-box field">
    <span>Church Companion (optional local OBS relay &amp; YouTube M4A)</span>
    <small>Not required for OBS on <code>https://lbw.tulpho.workers.dev/obs/&lt;setlist-id&gt;</code>. Run <code>node server.mjs</code> only for local LAN relay or YouTube 128 kbps M4A capture, using <code>http://localhost:3000</code> (never <code>0.0.0.0</code>).</small>
    <div class="row tight">
      <button type="button" onClick={() => downloadCompanionLauncher('mac')}><Icon n="download" />Mac (.command)</button>
      <button type="button" onClick={() => downloadCompanionLauncher('win')}><Icon n="download" />Windows (.bat)</button>
    </div>
    <div class="row tight">
      <input class="grow" value={url} onInput={e => setUrl(e.target.value)} placeholder="http://localhost:3000 or http://192.168.1.50:3000" aria-label="Church Companion URL" />
      <button type="button" onClick={() => check(url)} disabled={checking}>{checking ? 'Checking…' : 'Save & test'}</button>
    </div>
    {status && <small>{status}</small>}
    <div class="field" style="margin-top:8px">
      <span>Optional Cloud GPU splitter URL</span>
      <div class="row tight">
        <input class="grow" value={gpuUrl} onInput={e => setGpuUrl(e.target.value)} placeholder="https://your-gpu-host.example" aria-label="Cloud GPU Splitter URL" />
        <button type="button" onClick={() => { setCloudGpuUrl(gpuUrl); toast(gpuUrl.trim() ? 'Cloud GPU URL saved' : 'Cloud GPU URL cleared'); }}>Save</button>
      </div>
      <small>Optional server-side <code>GPU_SPLITTER_URL</code> override. Leave blank to use Faster Browser AI right on your device.</small>
    </div>
  </div>;
}

function ChordDirectoriesSetting({ p }) {
  const dirs = getChordDirectories(p);
  const [label, setLabel] = useState('');
  const [domain, setDomain] = useState('');
  const saveDirs = next => setPref({ chordDirectories: next, extraChordSites: '' });
  const addDir = () => {
    const dom = normalizeDomain(domain);
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(dom)) return toast('Enter a valid website domain (e.g. praisecharts.com)', true);
    if (dirs.some(d => d.domain === dom)) return toast('That website is already in the list.', true);
    const cleanLabel = label.trim() || dom.replace(/^www\./, '').split('.')[0];
    saveDirs([...dirs, { id: 'dir-' + Date.now(), label: cleanLabel, domain: dom, enabled: true }]);
    setLabel('');
    setDomain('');
  };
  return <div class="field chord-dirs">
    <div class="spread row">
      <span>Chord song directories</span>
      <button type="button" class="plain" onClick={() => saveDirs(DEFAULT_CHORD_DIRECTORIES.map(d => ({ ...d })))}>Reset defaults</button>
    </div>
    <small>Enabled sites are automatically scanned in Add a Song.</small>
    <ul class="list" style="margin-top:6px">
      {dirs.map((d, i) => (
        <li class="item" key={d.id || d.domain}>
          <input type="checkbox" aria-label={`Enable ${d.label}`} checked={d.enabled !== false} onChange={e => saveDirs(dirs.map((x, j) => (j === i ? { ...x, enabled: e.target.checked } : x)))} />
          <input class="grow" aria-label="Directory label" value={d.label} onInput={e => saveDirs(dirs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
          <input class="grow" aria-label="Directory domain" value={d.domain} onChange={e => {
            const dom = normalizeDomain(e.target.value);
            if (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(dom)) saveDirs(dirs.map((x, j) => (j === i ? { ...x, domain: dom } : x)));
          }} />
          <IconBtn n="trash" label={`Remove ${d.label}`} onClick={() => saveDirs(dirs.filter((_, j) => j !== i))} />
        </li>
      ))}
    </ul>
    <div class="row tight" style="margin-top:6px">
      <input class="grow" value={label} onInput={e => setLabel(e.target.value)} placeholder="Site name (e.g. CCLI)" />
      <input class="grow" value={domain} onInput={e => setDomain(e.target.value)} placeholder="domain.com" />
      <button type="button" onClick={addDir}>Add site</button>
    </div>
  </div>;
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
