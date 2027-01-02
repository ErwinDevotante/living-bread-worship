import { Component, render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { auth, initStore, isLocal } from './store.js';
import * as P from './pages.jsx';
import { SplitPage } from './track.jsx';
import { StoragePage } from './storage.jsx';
import { ProfileSetup, profileModal } from './onboarding.jsx';
import { OtherDevicesPrompt, SessionWatcher } from './sessions.jsx';
import { useNet, Confirm, Icon, IconBtn, Link, Loading, Modal, Toasts, api, applyTheme, config, go, listError, panel, prefs, store, toast, useDoc, useList, usePath, user } from './ui.jsx';
import { connectMidi } from './midi.js';
import { AddSong, adding, openAdd, resumeAdd } from './add.jsx';
import { Tools } from './tools.jsx';
import { Finder } from './extras.jsx';
import { BoothPage } from './booth.jsx';
import { ObsPage, ProjectorPage, RemotePage } from './booth-display.jsx';
import { ChangelogModal } from './qol.jsx';
import { APP_VERSION } from './qol-utils.js';
import { TEAM_ID, extractMentions, isLeaderOrAdmin } from './worship-utils.js';
import { openPins, refreshPins } from './pins.js';
import { ensureMainTeam, syncDirectory, useAppRole } from './data.js';

const NAV = [['/', 'Home', /^\/$/, 'home'], ['/songs', 'Songs', /^\/(songs|split)/, 'music'], ['add', 'Add'], ['/setlists', 'Setlists', /^\/(setlists|perform)/, 'list'], ['/team', 'Team', /^\/(team|band)/, 'users']];
const notice = store(!sessionStorage.livingbreadHide), fresh = store(false);

// If one screen breaks, the rest of the app keeps working.
class Guard extends Component {
  componentDidCatch(e) { console.error(e); this.setState({ e }); }
  componentWillReceiveProps(n) { if (n.path !== this.props.path) this.setState({ e: null }); }
  render() {
    if (!this.state.e) return this.props.children;
    return <div class="empty"><h1>This screen ran into a problem</h1><p>Your songs and setlists are safe. Reload to carry on.</p><div class="row"><button class="main" onClick={() => location.reload()}>Reload</button><button onClick={() => { this.setState({ e: null }); go('/'); }}>Go home</button></div><details><summary>Details</summary><p>{String(this.state.e?.message || this.state.e)}</p></details></div>;
  }
}
function Status() {
  const on = useNet(), f = fresh.use(), dbErr = listError.use();
  if (!on) return <div class="notice warn" role="status"><p>You're offline. Saved setlists still work, and changes are sent when you're back.</p></div>;
  if (dbErr) return <div class="notice warn" role="alert"><p>{dbErr}</p><IconBtn n="x" label="Dismiss" onClick={() => listError.set('')} /></div>;
  return f && <div class="notice" role="status"><p>A new version is ready.</p><button onClick={() => location.reload()}>Update now</button></div>;
}
function pushNotify(title, body, url = '/') {
  toast(`${title}: ${body}`);
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const opts = { body, icon: '/icon-192.png', badge: '/favicon.png', data: { url }, tag: `${url}:${title}` };
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready.then(reg => reg.showNotification(title, opts)).catch(() => { try { new Notification(title, opts); } catch {} });
  } else {
    try { new Notification(title, opts); } catch {}
  }
}
function NotificationWatcher() {
  const u = user.use(), p = prefs.use(), enabled = Boolean(u && p.notificationsEnabled);
  const msgs = useList(enabled ? `teams/${TEAM_ID}/messages` : null, { order: ['at', 'desc'], limit: 20 });
  const sets = useList(enabled ? 'setlists' : null, { limit: 50 });
  useEffect(() => {
    if (!enabled || !Array.isArray(msgs) || !msgs.length) return;
    const key = `livingbread:notif:msgAt:${u.uid}`;
    const saved = Number(localStorage.getItem(key) || 0);
    const newest = msgs[0]?.at || 0;
    if (!saved) { localStorage.setItem(key, String(newest)); return; }
    const freshMsgs = msgs.filter(m => m.at > saved && m.uid !== u.uid);
    if (!freshMsgs.length) return;
    localStorage.setItem(key, String(Math.max(saved, newest)));
    const myName = (u.name || '').toLowerCase();
    const hit = freshMsgs[0];
    const mentions = extractMentions(hit.text || '');
    const isMention = mentions.some(x => x === 'all' || x === 'team' || (myName && (x === myName || myName.startsWith(x))));
    const preview = String(hit.text || hit.poll?.question || hit.card?.title || 'Sent a message').slice(0, 90);
    pushNotify(isMention ? `${hit.name} mentioned you` : `${hit.name} in Team Chat`, preview, '/team');
  }, [enabled, msgs?.[0]?.id, msgs?.[0]?.at]);
  useEffect(() => {
    if (!enabled || !Array.isArray(sets) || !sets.length) return;
    const key = `livingbread:notif:setAt:${u.uid}`;
    const saved = Number(localStorage.getItem(key) || 0);
    const newest = Math.max(...sets.map(s => Number(s.createdAt || 0)), 0);
    if (!saved) { if (newest) localStorage.setItem(key, String(newest)); return; }
    const added = sets.filter(s => Number(s.createdAt || 0) > saved && s.ownerId !== u.uid);
    if (!added.length) return;
    localStorage.setItem(key, String(Math.max(saved, newest)));
    const s = added[0];
    pushNotify('New setlist posted', `${s.title}${s.date ? ` (${s.date})` : ''}`, `/setlists/${s.id}`);
  }, [enabled, sets?.length]);
  return null;
}
function App() {
  const path = usePath(), u = user.use(), appRole = useAppRole(), canEdit = isLeaderOrAdmin(appRole), show = notice.use(), win = panel.use(), unread = P.useUnread(), setHere = P.here.use(), shut = () => panel.set(null);
  const profile = useDoc(u ? `users/${u.uid}/profile/main` : null), editProf = profileModal.use();
  const [onboardDismiss, setOnboardDismiss] = useState(false), [addChoice, setAddChoice] = useState(false), [makingSet, setMakingSet] = useState(false);
  const needOnboard = u && profile !== undefined && !profile?.role && !onboardDismiss && !localStorage.getItem('livingbread:onboarded:' + u.uid);
  let parts; try { parts = path.split('/').slice(1).map(decodeURIComponent); } catch { parts = ['?']; }
  const [a, b, c, d] = parts, focus = (a === 'songs' && !!b) || a === 'perform' || a === 'split'; // give the music the whole screen on phones
  const fullChrome = ['booth', 'show', 'obs', 'remote'].includes(a);
  useEffect(() => {
    const cls = [
      focus ? 'focus' : '',
      a === 'perform' ? 'stage' : '',
      a === 'show' ? 'showing' : '',
      a === 'booth' ? 'booth-mode' : '',
      a === 'obs' ? 'obs-mode' : '',
      a === 'remote' ? 'remote-mode' : '',
    ].filter(Boolean).join(' ');
    document.body.className = cls;
    const isBoothApp = ['booth', 'show', 'obs', 'remote'].includes(a);
    const link = document.querySelector('link[rel="manifest"]');
    if (link) link.setAttribute('href', isBoothApp ? '/booth-manifest.webmanifest' : '/manifest.webmanifest');
    document.title = isBoothApp ? 'JLBC Tech Booth' : 'Living Bread Worship';
  }, [focus, a]);
  useEffect(() => { if (['signin', 'settings', 'midi'].includes(a)) { panel.set(a); go('/', true); } }, [a]);
  useEffect(() => {
    if (a !== 'band') return;
    const raw = (c || b || '').toLowerCase();
    const mapped = raw === 'messages' ? 'chat' : raw === 'people' ? 'members' : raw === 'timeline' ? 'activity' : raw;
    go(['chat', 'members', 'activity'].includes(mapped) && mapped !== 'chat' ? `/team/${mapped}` : '/team', true);
  }, [a, b, c]);
  useEffect(() => { if (u) resumeAdd(); }, [!!u]);
  useEffect(() => {
    if (!u?.uid) return;
    syncDirectory(u).catch(() => {});
    ensureMainTeam(u).catch(() => {});
  }, [u?.uid]);
  // Text shared to the app from a phone's browser arrives here.
  useEffect(() => { if (a !== 'add' || u === undefined) return; const x = new URLSearchParams(location.search), text = [x.get('title'), x.get('text')].filter(Boolean).join('\n'), many = /\n/.test(x.get('text') || ''); go('/songs', true); openAdd(many ? { text } : { q: (x.get('title') || x.get('text') || '').replace(/https?:\S+/g, '').replace(/\s*(chords?|lyrics|tabs?)\b.*$/i, '').trim() }); }, [a, u === undefined]);
  const need = ['team', 'band', 'join', 'split'].includes(a) || c === 'edit';
  let page;
  if (a === 'obs' && b) page = <ObsPage key={b} id={b} />;
  else if (a === 'show' && b) page = <ProjectorPage key={b} id={b} itemId={c} />;
  else if (a === 'remote' && b) page = <RemotePage key={b} id={b} />;
  else if (u === undefined) page = <Loading />;
  else if (need && !u) page = <div class="empty"><h1>Sign in to continue</h1><p>{a === 'join' ? 'You\'ve been invited. Sign in or create an account to join.' : 'This part is for the worship team.'}</p><button class="main big" onClick={() => panel.set('signin')}>Sign in</button></div>;
  else if (!a || ['signin', 'settings', 'midi'].includes(a)) page = <P.Home />;
  else if (a === 'songs') page = !b ? <P.Songs key={u?.uid} /> : <P.SongPage key={b} id={b} editing={c === 'edit'} />;
  else if (a === 'split' && b) page = <SplitPage id={b} />;
  else if (a === 'setlists') page = b ? <P.SetlistPage key={b} id={b} /> : <P.Setlists key={u?.uid} />;
  else if (a === 'perform' && b) page = <P.Perform key={b} id={b} itemId={c} />;
  else if (a === 'booth') page = <BoothPage key={b || 'global'} id={b || ''} />;
  else if (a === 'storage') page = <StoragePage />;
  else if (a === 'team' || a === 'band') page = <P.Band tab={a === 'team' ? (b || 'chat') : 'chat'} />;
  else if (a === 'join') page = <P.Join kind={b} id={c} code={d} />;
  else page = <div class="empty"><h1>Page not found</h1><Link class="btn" to="/">Go home</Link></div>;
  if (fullChrome) {
    return <><Guard path={path}>{page}</Guard><Confirm /><Toasts /></>;
  }
  return <><a class="skip" href="#main">Skip to content</a>
    <header class="top"><div><Link to="/" class="logo"><img src="/logo-small.webp" alt="" width="52" height="52" /><span>Living Bread Worship<small>Jesus the Living Bread Church</small></span></Link>
      <nav aria-label="Main">{NAV.filter(([to]) => to !== 'add' || canEdit).map(([to, name, m, icon]) => to === 'add' ? <button key={to} class="addbtn" aria-label="Add song or setlist" onClick={() => setAddChoice(true)}><Icon n="plus" /></button> : <Link key={to} to={to} aria-current={m.test(path) ? 'page' : undefined}><Icon n={icon} /><span>{name}</span>{to === '/team' && unread > 0 && <b class="unread-badge" title={`${unread} unread message${unread > 1 ? 's' : ''}`}>{unread > 99 ? '99+' : unread}</b>}</Link>)}</nav>
      <div class="top-acts">{u && <button class="avatar" aria-label="Find" title="Find (press /)" onClick={() => panel.set('find')}><Icon n="search" /></button>}{u && <Link class="avatar" to="/booth" aria-label="Tech Booth" title="Tech Booth Console"><Icon n="tv" /></Link>}{u && <button class="avatar" aria-label="Tuner and metronome" title="Tuner and metronome" onClick={() => panel.set('tools')}><Icon n="tune" /></button>}{u === null ? <button class="gold" onClick={() => panel.set('signin')}>Sign in</button> : u && <button class="avatar" aria-label="Preferences" title="Preferences" onClick={() => panel.set('settings')}><Icon n="gear" /></button>}</div></div></header>
    <Status />
    {isLocal && show && !focus && <div class="notice"><p>Saved in this browser only. Set up Firebase to sign in and share with the team.</p><IconBtn n="x" label="Hide" onClick={() => { sessionStorage.livingbreadHide = 1; notice.set(false); }} /></div>}
    <main id="main"><Guard path={path}>{page}</Guard></main>
    {!focus && <footer class="tulpho-banner" aria-label="Credit"><span>Made by Tulpho🤖</span><span aria-hidden="true">·</span><button class="plain credit-btn" onClick={() => panel.set('changelog')}>Changelog</button><span aria-hidden="true">·</span><span>v{APP_VERSION}</span></footer>}
    {win === 'signin' && !u && <P.SignIn onClose={shut} />}{win === 'settings' && <P.Settings onClose={shut} />}{win === 'add' && u && canEdit && <AddSong key={adding.get()?.setId || 'add'} onClose={shut} />}{win === 'find' && u && <Finder onClose={shut} onAdd={canEdit ? q => openAdd({ q }) : null} />}{win === 'tools' && <Tools onClose={shut} />}{win === 'midi' && <P.MidiPage onClose={shut} />}{win === 'changelog' && <ChangelogModal onClose={shut} />}
    {addChoice && canEdit && <Modal title="What would you like to add?" onClose={() => setAddChoice(false)}>
      <div class="add-chooser">
        <button class="add-choice-btn" onClick={() => { setAddChoice(false); openAdd(setHere ? { setId: setHere } : {}); }}><Icon n="music" /><span><b>Add a Song</b><small>Search chord directories, paste a chart, or import PDF</small></span></button>
        <button class="add-choice-btn" onClick={() => { setAddChoice(false); setMakingSet(true); }}><Icon n="list" /><span><b>Add a Setlist</b><small>Plan a service lineup for the worship team</small></span></button>
      </div>
    </Modal>}
    {makingSet && canEdit && <P.NewSetlist onClose={() => setMakingSet(false)} />}
    {(needOnboard || editProf) && <ProfileSetup profile={profile} editing={editProf} onDone={() => { setOnboardDismiss(true); profileModal.set(false); }} />}
    <NotificationWatcher /><SessionWatcher /><OtherDevicesPrompt /><Confirm /><Toasts /></>;
}

applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
// After an update, an old tab may ask for files that no longer exist. Reload once to get the new ones.
addEventListener('unhandledrejection', e => {
  const m = String(e.reason?.message || '');
  if (/dynamically imported module|Importing a module script failed/i.test(m) && !sessionStorage.livingbreadReloaded) { sessionStorage.livingbreadReloaded = 1; location.reload(); return; }
  if (e.reason?.name === 'QuotaExceededError') toast('This device is out of storage space. Free some up in Preferences.', true);
});
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]')) return;
  if (document.body.classList.contains('booth-mode') || document.body.classList.contains('showing') || document.body.classList.contains('obs-mode') || document.body.classList.contains('remote-mode')) return;
  if (((e.metaKey || e.ctrlKey) && e.key === 'k') || (e.key === '/' && !e.target.closest?.('input,textarea,select'))) { e.preventDefault(); if (user.get()) panel.set('find'); }
});
(async () => {
  let c; // remembered, so the app opens without a connection
  try { c = await api('/config'); localStorage.setItem('livingbread:config', JSON.stringify(c)); }
  catch { try { c = JSON.parse(localStorage.getItem('livingbread:config') || '{}'); } catch { c = {}; } }
  config.set(c);
  await initStore(c.firebase);
  if (isLocal) await (await import('./seed.js')).seed();
  await openPins();
  auth.onChange(u => { user.set(u); if (u) setTimeout(refreshPins, 6000); });
  addEventListener('online', () => setTimeout(refreshPins, 3000));
  if (prefs.get().midiOn) connectMidi();
  render(<App />, document.getElementById('app'));
  setTimeout(() => sessionStorage.removeItem('livingbreadReloaded'), 10000);
  if ('serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) fresh.set(true); });
    navigator.serviceWorker.register('/sw.js').then(r => setInterval(() => r.update().catch(() => {}), 3600e3)).catch(() => {});
  }
})().catch(e => { console.error(e); document.getElementById('app').innerHTML = '<div class="empty"><h1>The app couldn\'t start</h1><p>Check your connection and reload the page.</p><p id="why"></p></div>'; document.getElementById('why').textContent = e.message; });
