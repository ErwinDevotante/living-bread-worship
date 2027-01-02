import { useEffect, useLayoutEffect, useRef, useState, useCallback } from 'preact/hooks';
import { auth, db, lastSynced, net } from './store.js';
import { TOPIC_MAP, detectTopic, roleEmoji, roleLabel, setlistThumbSvg, topicInnerSvg } from './worship-utils.js';

/* ---------- routing ---------- */
const routes = new Set();
export function go(to, replace) { history[replace ? 'replaceState' : 'pushState'](null, '', to); scrollTo(0, 0); routes.forEach(f => f()); }
addEventListener('popstate', () => routes.forEach(f => f()));
export function usePath() { const [p, set] = useState(location.pathname); useEffect(() => { const f = () => set(location.pathname); routes.add(f); return () => routes.delete(f); }, []); return p; }
export const Link = ({ to, children, ...p }) => <a href={to} onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(to); }} {...p}>{children}</a>;

/* ---------- shared state ---------- */
export function store(initial) {
  let v = initial; const subs = new Set();
  return { get: () => v, set(n) { v = typeof n === 'function' ? n(v) : n; subs.forEach(f => f(v)); }, use() { const [s, set] = useState(v); useEffect(() => { set(v); subs.add(set); return () => subs.delete(set); }, []); return s; } };
}
export const user = store(undefined);
export const config = store({ providers: [], youtube: false });
const isPhone = matchMedia('(max-width: 760px)').matches;
const DEFAULTS = { theme: 'auto', ecoMode: true, uiScale: 1, showPractice: false, font: isPhone ? 15.5 : 17, notation: 'letters', instrument: 'all', showNashville: false, autoRoleView: true, countIn: 1, clickVolume: 0.6, split: false, mono: matchMedia('(max-width: 800px)').matches, monoCheck: false, limiter: true, linkKey: true, chordBeats: 4, midi: {}, columns: 1, follow: true, autoNext: false, clickOn: false, flash: false, padVolume: 0.55, padPreset: 'warm', padWarmth: 0.42, padWeight: 0.68, padShimmer: 0.25, padAmbience: 0.62, padMotion: 0.35, padMode: 'open', padFade: 3, padHpf: 75, showBack: 'night', showSize: 1, clickStyle: 'sine', clickNudgeMs: 0, padAir: 0, chordColors: false, collapseRepeats: false, autoCleanDays: 0, pinchZoom: true, touchLock: false, showClock: true, showTemplates: false, showMoodTags: false, showLastSung: true, showTeamCues: true, showMemo: false, showVoiceMemo: false, notificationsEnabled: false, extraChordSites: '', chordDirectories: null };
const safeJson = (raw, fallback) => { try { return JSON.parse(raw) ?? fallback; } catch { return fallback; } };
export const prefs = store({ ...DEFAULTS, ...(safeJson(localStorage.getItem('livingbread:prefs'), {}) || {}) });
export function setPref(p) { prefs.set(o => ({ ...o, ...p })); localStorage.setItem('livingbread:prefs', JSON.stringify(prefs.get())); applyTheme(); }
export function applyTheme() {
  const { theme: t, uiScale = 1, ecoMode } = prefs.get();
  const next = t === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t;
  document.documentElement.dataset.theme = next;
  document.documentElement.dataset.eco = ecoMode === false ? '0' : '1';
  document.documentElement.style.setProperty('--ui-scale', String(Math.max(0.85, Math.min(1.3, Number(uiScale) || 1))));
}

export function useNet() { const [v, set] = useState(net.get()); useEffect(() => { set(net.get()); return net.on(set); }, []); return v; }
export function useLastSynced() { const [v, set] = useState(lastSynced.get()); useEffect(() => { set(lastSynced.get()); return lastSynced.on(set); }, []); return v; }

/* ---------- shared collection cache & error banner (Spark Free optimization) ---------- */
export const listError = store('');
const listCache = new Map();
function describeDbError(e) {
  const code = String(e?.code || '');
  const msg = String(e?.message || '');
  if (code === 'permission-denied' || /permission|insufficient/i.test(msg)) return 'Permission denied reading church data. Check your account role or Firestore rules.';
  if (code === 'resource-exhausted' || /quota|resource.exhausted/i.test(msg)) return 'Today\'s free Firestore quota has been reached. It resets tomorrow.';
  if (code === 'unavailable' || /unavailable|offline/i.test(msg)) return 'Firestore is temporarily unavailable. Check your connection.';
  return msg || 'Could not load church data.';
}
function retainList(coll, q, cb, onErr) {
  const key = JSON.stringify([coll, q || {}]);
  let entry = listCache.get(key);
  if (!entry) {
    entry = { data: undefined, err: null, subs: new Set(), errSubs: new Set(), off: null, stopTimer: null };
    const start = (query, fallback = false) => db.watchList(coll, query, l => {
      entry.data = l;
      entry.err = null;
      listError.set('');
      entry.subs.forEach(fn => fn(l));
    }, e => {
      if (!fallback && e?.code === 'failed-precondition' && query?.order) {
        const [f, dir] = query.order;
        entry.off = db.watchList(coll, { where: query.where, limit: query.limit }, l => {
          const sorted = [...l].sort((a, b) => (a[f] > b[f] ? 1 : -1) * (dir === 'desc' ? -1 : 1));
          entry.data = sorted;
          entry.err = null;
          listError.set('');
          entry.subs.forEach(fn => fn(sorted));
        }, e2 => {
          entry.err = e2;
          listError.set(describeDbError(e2));
          entry.errSubs.forEach(fn => fn(e2));
        });
        return;
      }
      entry.err = e;
      listError.set(describeDbError(e));
      entry.errSubs.forEach(fn => fn(e));
    });
    entry.off = start(q || {});
    listCache.set(key, entry);
  }
  clearTimeout(entry.stopTimer);
  entry.subs.add(cb);
  if (onErr) entry.errSubs.add(onErr);
  if (entry.data !== undefined) queueMicrotask(() => cb(entry.data));
  else if (entry.err && onErr) queueMicrotask(() => onErr(entry.err));
  return () => {
    entry.subs.delete(cb);
    if (onErr) entry.errSubs.delete(onErr);
    if (!entry.subs.size) {
      entry.stopTimer = setTimeout(() => {
        if (!entry.subs.size) {
          entry.off?.();
          listCache.delete(key);
        }
      }, 45000);
    }
  };
}
export function readListOnce(coll, q = {}) {
  return new Promise((ok, no) => {
    const key = JSON.stringify([coll, q || {}]);
    const cached = listCache.get(key);
    if (cached && cached.data !== undefined) return ok(cached.data);
    let done = false;
    const off = retainList(coll, q, l => {
      if (done) return;
      done = true;
      ok(l || []);
      setTimeout(() => off());
    }, e => {
      if (done) return;
      done = true;
      no(e);
      setTimeout(() => off());
    });
  });
}

/* ---------- data hooks: undefined = loading, null = missing ---------- */
export function useDoc(path) {
  const [d, set] = useState(undefined);
  useEffect(() => { set(undefined); if (!path) return; return db.watch(path, set, e => { if (e?.code === 'permission-denied' || e?.code === 'resource-exhausted') listError.set(describeDbError(e)); set(null); }); }, [path]);
  return d;
}
export function useList(coll, q) {
  const [d, set] = useState(undefined), key = coll && JSON.stringify([coll, q]);
  useEffect(() => {
    set(undefined);
    if (!coll) return;
    return retainList(coll, q || {}, set, e => {
      toast(describeDbError(e), true);
      set([]);
    });
  }, [key]);
  return d;
}
export async function api(path, { body, raw, method } = {}) {
  const r = await fetch('/api' + path, { method: method || (body || raw ? 'POST' : 'GET'), headers: { Authorization: 'Bearer ' + (path === '/config' ? '' : await auth.token()), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: raw || (body && JSON.stringify(body)) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'The server didn\'t answer. Try again.');
  return j;
}

/* ---------- small pieces ---------- */
const P = {
  play: 'M7 4l13 8-13 8z', pause: 'M6 4h4v16H6zM14 4h4v16h-4z', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', up: 'M5 15l7-7 7 7', down: 'M5 9l7 7 7-7',
  plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18', search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l5 5', loop: 'M4 12V9a3 3 0 013-3h12l-3-3M20 12v3a3 3 0 01-3 3H5l3 3',
  star: 'M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.2 6.4 20.3l1.2-6.3L3 9.6l6.3-.8z', save: 'M6 4h12v17l-6-4-6 4z', download: 'M12 4v11M7 11l5 5 5-5M5 20h14', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
  edit: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', click: 'M8 3h8l3 18H5zM12 15l5-9', mic: 'M12 3a3 3 0 013 3v6a3 3 0 01-6 0V6a3 3 0 013-3zM6 11a6 6 0 0012 0M12 17v4', start: 'M6 5v14M19 5l-10 7 10 7z', users: 'M9 5a3.5 3.5 0 110 7 3.5 3.5 0 010-7zM3 20c0-4 3-6 6-6s6 2 6 6M16 6a3 3 0 010 6M17 14c2.5.5 4 2.5 4 6', link: 'M10 14a4 4 0 006 0l3-3a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-3 3a4 4 0 006 6l1-1', home: 'M3 11l9-7 9 7M6 9v11h12V9', music: 'M9 18V5l11-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM20 16a3 3 0 11-6 0 3 3 0 016 0z', list: 'M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01', more: 'M5 12h.01M12 12h.01M19 12h.01', view: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5', drag: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01', saved: 'M7 19a5 5 0 01-.5-10A6 6 0 0118 8.500a4.5 4.5 0 01-.5 10.500zM9 13.500l2.3 2.3 4-4.3', cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', tv: 'M3 5h18v12H3zM8 21h8M12 17v4', pad: 'M3 9c3-4 6 4 9 0s6 4 9 0M3 15c3-4 6 4 9 0s6 4 9 0', chart: 'M4 20h16M6 20v-7M11 20V6M16 20V10', order: 'M4 6h10M4 12h10M4 18h6M18 5v13M15 15l3 3 3-3', book: 'M12 6c-2-2-5-2-8-1.500v14c3-.5 6-.5 8 1.5 2-2 5-2 8-1.500v-14C17 4 14 4 12 6zM12 6v14', check: 'M5 12.500l4.5 4.500L19 7.5', bolt: 'M13 3L5 14h6l-1 7 8-11h-6z', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 110 6 3 3 0 010-6z', minus: 'M5 12h14', file: 'M6 3h8l5 5v13H6zM14 3v5h5', spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.800zM19 16v5M16.5 18.500h5', tune: 'M8 3v7a4 4 0 008 0V3M12 14v7M4 7h2M18 7h2', note: 'M5 4h14v11l-5 5H5zM14 20v-5h5M8 9h8M8 13h4', copy: 'M8 8h12v12H8zM16 8V4H4v12h4', print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z', share: 'M12 15V4M8 8l4-4 4 4M5 13v7h14v-7', full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', clock: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 8v4l3 2', gear: 'M10.1 5.3L10.3 2.1L13.7 2.1L13.9 5.3L15.5 5.9L17.8 3.8L20.2 6.2L18.1 8.5L18.7 10.1L21.9 10.3L21.9 13.7L18.7 13.9L18.1 15.5L20.2 17.8L17.8 20.2L15.5 18.1L13.9 18.7L13.7 21.9L10.3 21.9L10.1 18.7L8.5 18.1L6.2 20.2L3.8 17.8L5.9 15.5L5.3 13.9L2.1 13.7L2.1 10.3L5.3 10.1L5.9 8.5L3.8 6.2L6.2 3.8L8.5 5.9zM12 9a3 3 0 110 6 3 3 0 010-6z', mixer: 'M6 4v6M6 14v6M12 4v10M12 18v2M18 4v2M18 10v10M4 12h4M10 16h4M16 8h4', live: 'M12 13a1 1 0 100-2 1 1 0 000 2zM8 16a6 6 0 010-8M16 8a6 6 0 010 8M5 19a10 10 0 010-14M19 5a10 10 0 010 14', camera: 'M3 7h12v10H3zM15 11l6-3v8l-6-3z',
  megaphone: 'M3 11v2a1 1 0 001 1h2l5 4v-12l-5 4H4a1 1 0 00-1 1zM14 9a4 4 0 010 6M17 6a8 8 0 010 12',
  activity: 'M3 12h4l3-7 4 14 3-7h4',
  bell: 'M6 16v-5a6 6 0 1112 0v5l2 2H4l2-2zM10 20a2 2 0 004 0',
  pin: 'M9 4h6l-1 6 3 3H7l3-3-1-6zM12 13v7',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3',
  unlock: 'M6 11h12v9H6zM8 11V8a4 4 0 017.5-2',
  refresh: 'M4 12a8 8 0 0113.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 01-13.7 5.6L4 15.5M4 20v-4.5h4.5',
  reply: 'M9 14L4 9l5-5M4 9h10a6 6 0 016 6v3',
};
export const Icon = ({ n, fill }) => <svg viewBox="0 0 24 24" width="20" height="20" fill={fill || (['play', 'pause'].includes(n) ? 'currentColor' : 'none')} stroke="currentColor" stroke-width={['more', 'drag'].includes(n) ? 3.4 : 2} stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d={P[n]} /></svg>;
export const IconBtn = ({ n, label, fill, class: c = '', ...p }) => <button type="button" class={'icon ' + c} aria-label={label} title={label} {...p}><Icon n={n} fill={fill} /></button>;

export const Loading = () => <div class="loading" role="status"><span class="sr">Loading</span><i /><i /><i /></div>;
export function Menu({ label = 'More', items, icon = 'more' }) {
  const [on, set] = useState(false), r = useRef();
  useEffect(() => {
    if (!on) return;
    const out = e => { if (!r.current?.contains(e.target)) set(false); }, key = e => { if (e.key === 'Escape') { set(false); r.current?.querySelector('button').focus(); } };
    addEventListener('pointerdown', out); addEventListener('keydown', key);
    return () => { removeEventListener('pointerdown', out); removeEventListener('keydown', key); };
  }, [on]);
  // Keeps the list on the screen: it opens to whichever side has room, and upwards near the bottom.
  useLayoutEffect(() => { const p = on && r.current.querySelector('.pop'); if (!p) return; const b = p.getBoundingClientRect(), m = r.current.getBoundingClientRect(), nav = innerWidth < 761 && !document.body.classList.contains('focus') ? 78 : 8; if (b.left < 8) { p.style.right = 'auto'; p.style.left = `${8 - m.left}px`; const w = p.getBoundingClientRect().width; p.style.left = `${Math.max(8 - m.left, Math.min(0, innerWidth - 8 - w - m.left))}px`; p.style.width = `${w}px`; } const below = innerHeight - nav - m.bottom - 12, above = m.top - 12; if (b.height > below) { if (above > below) { p.style.top = 'auto'; p.style.bottom = 'calc(100% + 4px)'; } p.style.maxHeight = `${Math.max(above, below)}px`; p.style.overflowY = 'auto'; } }, [on]);
  return <div class="menu" ref={r}><IconBtn n={icon} label={label} aria-expanded={on} onClick={() => set(!on)} />{on && <div class="pop">{items.filter(Boolean).sort((x, y) => !!x[3] - !!y[3]).map(([n, name, fn, bad, off]) => <button key={name} disabled={off} class={bad ? 'bad' : ''} onClick={() => { set(false); fn(); }}><Icon n={n} />{name}</button>)}</div>}</div>;
}
const toasts = store([]);
// Technical messages from the database, in plain words.
const PLAIN = [[/permission|insufficient/i, 'You don\'t have permission to change this. Ask the owner to let you edit.'], [/client is offline|unavailable|Failed to fetch|NetworkError|Load failed/i, 'Couldn\'t reach the server. Check your connection and try again.'], [/resource.exhausted|quota exceeded/i, 'Today\'s free limit has been reached. It starts again tomorrow.'], [/exceeds the maximum allowed size/i, 'This setlist is too big to save. Split it into two.']];
const plain = t => PLAIN.find(([re]) => re.test(t))?.[1] || t;
addEventListener('livingbread:refused', e => toast(e.detail, true));
export function toast(text, bad, undo, label = 'Undo') {
  const t = { id: Math.random(), text: plain(text?.message || String(text)), bad: bad === true || text instanceof Error, undo, label };
  toasts.set(l => [...l.filter(x => x.text !== t.text), t].slice(-3)); setTimeout(() => toasts.set(l => l.filter(x => x !== t)), t.bad || undo ? 8000 : 3500);
}
export const attempt = fn => async (...a) => { try { return await fn(...a); } catch (e) { console.error(e); toast(e, true); } };
// Shown in the browser's top layer, so messages are never hidden behind an open window.
export function Toasts() {
  const l = toasts.use(), r = useRef();
  useEffect(() => { const e = r.current; if (!e.showPopover) return; if (e.matches(':popover-open')) e.hidePopover(); if (l.length) e.showPopover(); }, [l]);
  return <div class="toasts" role="status" popover="manual" ref={r}>{l.map(t => <p key={t.id} class={t.bad ? 'bad' : ''}><span>{t.text}</span>{t.undo && <button onClick={() => { toasts.set(x => x.filter(y => y !== t)); t.undo(); }}>{t.label}</button>}</p>)}</div>;
}
// Holds the page still while a window is open. Counted, because windows can open on top of each other.
let locks = 0, heldAt = 0;
function lock() {
  if (locks++) return;
  heldAt = scrollY;
  Object.assign(document.body.style, { position: 'fixed', top: `-${heldAt}px`, left: 0, right: 0, paddingRight: innerWidth - document.documentElement.clientWidth + 'px' });
}
function unlock() { if (--locks) return; Object.assign(document.body.style, { position: '', top: '', left: '', right: '', paddingRight: '' }); scrollTo({ top: heldAt, behavior: 'instant' }); }
export function useLock(on) { useEffect(() => { if (!on) return; lock(); return unlock; }, [on]); }
export function Modal({ title, onClose, children, wide, busy, class: c = '' }) {
  const r = useRef(), down = useRef(false), close = useRef(onClose); close.current = busy ? () => {} : onClose;
  useLock(true);
  useEffect(() => { const had = document.activeElement, d = r.current; d.showModal(); if (document.activeElement?.getAttribute('aria-label') === 'Close') d.querySelector('h2')?.focus(); return () => { if (d.open) d.close(); if (had?.isConnected) had.focus?.({ preventScroll: true }); }; }, []);
  // Only a press that starts and ends outside closes it, so selecting text and letting go outside doesn't.
  // On phones, windows slide up from the bottom and can be pulled down to close.
  const pull = useRef(null), grab = { onPointerDown: e => { if (busy || e.target.closest('button') || !matchMedia('(max-width: 760px)').matches) return; pull.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }, onPointerMove: e => { if (pull.current == null) return; r.current.style.transition = 'none'; r.current.style.transform = `translateY(${Math.max(0, e.clientY - pull.current)}px)`; }, onPointerUp: e => { if (pull.current == null) return; const by = e.clientY - pull.current; pull.current = null; r.current.style.transition = r.current.style.transform = ''; if (by > 90) close.current(); }, onPointerCancel: () => { pull.current = null; r.current.style.transition = r.current.style.transform = ''; } };
  return <dialog ref={r} class={(wide ? 'wide ' : '') + c} aria-label={title} onCancel={e => { e.preventDefault(); if (e.target === r.current) close.current(); }} onPointerDown={e => { down.current = e.target === r.current; }} onClick={e => { if (e.target === r.current && down.current) close.current(); }}>
    <div class="sheet"><header {...grab}><h2 tabIndex={-1}>{title}</h2>{!busy && <IconBtn n="x" label="Close" onClick={() => close.current()} />}</header><div class="body">{children}</div></div>
  </dialog>;
}
const ask = store(null);
export const confirmBox = (title, text, action) => new Promise(res => ask.set({ title, text, action, res }));
export function Confirm() {
  const a = ask.use(); if (!a) return null;
  const done = v => { ask.set(null); a.res(v); };
  return <Modal title={a.title} onClose={() => done(false)}><p>{a.text}</p><footer><button onClick={() => done(false)}>Cancel</button><button class={/^(Delete|Remove|Leave)/.test(a.action) ? 'main bad' : 'main'} onClick={() => done(true)}>{a.action}</button></footer></Modal>;
}
export const Field = ({ label, hint, children }) => <label class="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
export const Tabs = ({ value, onChange, items, label }) => <div class="tabs" role="tablist" aria-label={label}>{items.filter(Boolean).map(([id, name, off]) => <button type="button" role="tab" key={id} aria-selected={value === id} disabled={off} onClick={() => onChange(id)}>{name}</button>)}</div>;
export const Choice = ({ value, onChange, items, label }) => <div class="choice" role="group" aria-label={label}>{items.map(([id, name]) => <button type="button" key={id} aria-pressed={value === id} onClick={() => onChange(id)}>{name}</button>)}</div>;
export const Empty = ({ title, children }) => <div class="empty"><h3>{title}</h3>{children}</div>;
// Songs without a custom photo get a topic-matched illustrated emblem (cross, light, water, crown, etc.).
const INKS = [['#d5e8f2', '#8fc1dc', '#ffe59a'], ['#ffe9ad', '#f5c98f', '#fff'], ['#f9d5d6', '#eda7ae', '#ffe59a'], ['#d6e9d3', '#9ecb9f', '#fff'], ['#e2daf1', '#b9a6df', '#ffe59a'], ['#f5dcc2', '#dba878', '#fff']];
const seedOf = s => [...(s || '?')].reduce((a, c) => (a * 31 + c.codePointAt(0)) >>> 0, 7);
function Cover({ song, title }) {
  const topic = detectTopic(song || { title });
  const meta = TOPIC_MAP[topic] || TOPIC_MAP.song;
  const [bg] = meta.palette;
  return <svg class="art topic-art" viewBox="0 0 48 48" role="img" aria-label={meta.label} title={meta.label} dangerouslySetInnerHTML={{ __html: `<rect width="48" height="48" fill="${bg}"/>${topicInnerSvg(topic, meta.palette)}` }} />;
}
export const Art = ({ src, title, song }) => {
  const isCustomHttp = src && /^https?:\/\//i.test(src);
  return isCustomHttp ? <img class="art" src={src} alt="" loading="lazy" /> : <Cover song={song} title={title || song?.title} />;
};
export const SetCover = ({ set }) => {
  const th = setlistThumbSvg(set || {});
  return <svg class="art topic-art set-thumb" viewBox="0 0 48 48" role="img" aria-label={th.label} title={th.label} dangerouslySetInnerHTML={{ __html: th.inner }} />;
};
export const SetDateBadge = ({ set, dp }) => {
  const { primary, secondary } = setlistThumbSvg(set || {});
  const c1 = (TOPIC_MAP[primary]?.palette || TOPIC_MAP.song.palette)[0];
  const c2 = (TOPIC_MAP[secondary]?.palette || TOPIC_MAP.heart.palette)[0];
  return (
    <span class="date date-year has-art" aria-hidden="true" style={{ '--db1': c1, '--db2': c2 }}>
      <span class="date-fg">
        {dp ? <><small class="d-mon">{dp.month}</small><b>{dp.day}</b><small class="d-yr">{dp.year}</small></> : <Icon n="list" />}
      </span>
    </span>
  );
};
export const Face = ({ name, role, role2 }) => {
  const em = roleEmoji(role);
  const label = [role && roleLabel(role), role2 && roleLabel(role2)].filter(Boolean).join(' · ');
  return <span class="art face" aria-hidden="true" title={label || undefined} style={{ background: INKS[seedOf(name) % 6][0] }}>{em ? <span class="face-emoji">{em}</span> : (name || '?')[0].toUpperCase()}</span>;
};
export const MemberName = ({ name, role, role2, showBoth = false }) => {
  const em = roleEmoji(role, showBoth ? role2 : '');
  const label = [role && roleLabel(role), showBoth && role2 && roleLabel(role2)].filter(Boolean).join(' · ');
  return <span class="member-name" title={label || undefined}>{name || 'Member'}{em && <span class="role-em" aria-label={label}> {em}</span>}</span>;
};
export function useAction(handlers) {
  const h = useRef(handlers); h.current = handlers;
  useEffect(() => { const f = e => h.current[e.detail]?.(); addEventListener('livingbread:action', f); return () => removeEventListener('livingbread:action', f); }, []);
}
export function useTick(target, events) { const [, set] = useState(0); const f = useCallback(() => set(n => n + 1), []); useEffect(() => { events.forEach(e => target.addEventListener(e, f)); return () => events.forEach(e => target.removeEventListener(e, f)); }, []); }
export const rating = s => { const v = Object.values(s.ratings || {}); return { n: v.length, avg: v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0 }; };
export const panel = store(null); // which app-wide window is open: 'signin', 'settings' or 'midi'
export const needUser = () => { if (user.get()) return true; panel.set('signin'); return false; };
export const words = s => s.trim().split(/\s+/).filter(Boolean).length;
export async function share(title, text) { try { if (navigator.share && matchMedia('(pointer: coarse)').matches) return await navigator.share({ title, text }); await navigator.clipboard.writeText(text); toast('Copied. Paste it into Messenger or anywhere else.'); } catch (e) { if (e.name !== 'AbortError') toast('Copying was blocked by the browser.', true); } }
// Small on-device file store, for songs on their way to being split, camera takes, offline sets, voice memos, XML Bibles, PDF decks, and Booth run-of-show.
const idb = () => new Promise((ok, no) => { const r = indexedDB.open('livingbread', 4); r.onupgradeneeded = () => { for (const n of ['takes', 'jobs', 'sets', 'memos', 'bibles', 'bible_chapters', 'pdf_decks', 'pdf_pages', 'booth_sets']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, { keyPath: 'id' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export async function files(kind, f, write) { const d = await idb(); try { return await new Promise((ok, no) => { const t = d.transaction(kind, write ? 'readwrite' : 'readonly'), q = f(t.objectStore(kind)); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error || new Error('This device is out of storage space.')); }); } finally { d.close(); } }
export const recent = { get: () => { const x = safeJson(localStorage.getItem('livingbread:recent'), []); return Array.isArray(x) ? x : []; }, add(s) { localStorage.setItem('livingbread:recent', JSON.stringify([{ id: s.id, title: s.title, artist: s.artist || '', artwork: s.artwork || '', key: s.key || '', topic: s.topic || detectTopic(s) }, ...recent.get().filter(x => x.id !== s.id)].slice(0, 6))); }, drop(id) { localStorage.setItem('livingbread:recent', JSON.stringify(recent.get().filter(x => x.id !== id))); } };

/* ---------- undo / redo history ---------- */
export function useHistory(initial) {
  const past = useRef([]);
  const future = useRef([]);
  const lastPush = useRef(0);
  const push = (prev, immediate = false) => {
    const now = Date.now();
    if (!immediate && now - lastPush.current < 650) return;
    if (past.current.at(-1) === prev) return;
    past.current.push(prev);
    if (past.current.length > 60) past.current.shift();
    future.current = [];
    lastPush.current = now;
  };
  const undo = current => {
    if (!past.current.length) return null;
    const prev = past.current.pop();
    future.current.push(current);
    return prev;
  };
  const redo = current => {
    if (!future.current.length) return null;
    const next = future.current.pop();
    past.current.push(current);
    return next;
  };
  const reset = () => { past.current = []; future.current = []; };
  return { push, undo, redo, reset, canUndo: () => past.current.length > 0, canRedo: () => future.current.length > 0 };
}
