import { render } from 'preact';
import { useEffect } from 'preact/hooks';
import { auth, initStore, isLocal } from './store.js';
import * as P from './pages.jsx';
import { SplitPage } from './split/page.jsx';
import { Bread, Confirm, Icon, IconBtn, Link, Loading, Toasts, api, applyTheme, config, prefs, store, usePath, user } from './ui.jsx';
import { connectMidi } from './midi.js';

const NAV = [['/', 'Home', /^\/$/, 'home'], ['/songs', 'Songs', /^\/(songs|split)/, 'music'], ['/setlists', 'Setlists', /^\/(setlists|perform)/, 'list'], ['/band', 'Band', /^\/band/, 'users']];
const notice = store(!sessionStorage.livingbreadHide);

function App() {
  const path = usePath(), u = user.use(), show = notice.use();
  const [a, b, c, d] = path.split('/').slice(1).map(decodeURIComponent);
  const focus = (a === 'songs' && b && c !== 'edit') || a === 'perform' || a === 'split'; // give the music the whole screen on phones
  useEffect(() => { document.body.className = [focus ? 'focus' : '', a === 'perform' ? 'stage' : ''].join(' '); }, [focus, a]);
  let page;
  if (u === undefined) page = <Loading />;
  else if ((['band', 'join', 'split'].includes(a) || c === 'edit') && !u) page = <P.SignIn back />;
  else if (!a) page = <P.Home />;
  else if (a === 'songs') page = !b ? <P.Songs key={u?.uid} /> : c === 'edit' ? <P.SongEdit key={b} id={b} /> : <P.SongPage key={b} id={b} />;
  else if (a === 'split' && b) page = <SplitPage id={b} />;
  else if (a === 'setlists') page = b ? <P.SetlistPage key={b} id={b} /> : <P.Setlists key={u?.uid} />;
  else if (a === 'perform' && b) page = <P.Perform key={b} id={b} itemId={c} />;
  else if (a === 'band') page = <P.Band id={b} tab={c} />;
  else if (a === 'midi') page = <P.MidiPage />;
  else if (a === 'settings') page = <P.Settings />;
  else if (a === 'signin') page = <P.SignIn />;
  else if (a === 'join') page = <P.Join kind={b} id={c} code={d} />;
  else page = <div class="empty"><h1>Page not found</h1><Link class="btn" to="/">Go home</Link></div>;
  // The split page is isolated, so leaving it needs a full page load.
  const leave = a === 'split' ? { onClick: undefined } : {};
  return <><a class="skip" href="#main">Skip to content</a>
    <header class="top"><Link to="/" class="logo" {...leave}><Bread /><span>Living Bread <b>Music</b></span></Link>
      <nav aria-label="Main">{NAV.map(([to, name, m, icon]) => <Link key={to} to={to} aria-current={m.test(path) ? 'page' : undefined} {...leave}><Icon n={icon} />{name}</Link>)}</nav>
      {u === null ? <Link class="btn" to="/signin">Sign in</Link> : u && <Link to="/settings" class="avatar" aria-label="Preferences" title="Preferences" {...leave}>{u.name[0].toUpperCase()}</Link>}</header>
    {isLocal && show && !focus && <div class="notice"><p>Saved in this browser only. Set up Firebase to sign in and share with the band.</p><IconBtn n="x" label="Hide" onClick={() => { sessionStorage.livingbreadHide = 1; notice.set(false); }} /></div>}
    <main id="main">{page}</main><Toasts /><Confirm /></>;
}

applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
(async () => {
  let c; // remembered, so the app opens without a connection
  try { c = await api('/config'); localStorage.setItem('livingbread:config', JSON.stringify(c)); }
  catch { c = JSON.parse(localStorage.getItem('livingbread:config') || '{}'); }
  config.set(c);
  await initStore(c.firebase);
  if (isLocal) await (await import('./seed.js')).seed();
  auth.onChange(u => user.set(u));
  if (prefs.get().midiOn) connectMidi();
  render(<App />, document.getElementById('app'));
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
})();
