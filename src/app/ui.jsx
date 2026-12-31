import { useEffect, useRef, useState, useCallback } from 'preact/hooks';
import { auth, db } from './store.js';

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
const DEFAULTS = { theme: 'auto', font: 19, notation: 'letters', instrument: 'all', countIn: 1, clickVolume: 0.6, split: false, mono: matchMedia('(max-width: 800px)').matches, linkKey: true, chordBeats: 4, midi: {} };
export const prefs = store({ ...DEFAULTS, ...JSON.parse(localStorage.getItem('livingbread:prefs') || '{}') });
export function setPref(p) { prefs.set(o => ({ ...o, ...p })); localStorage.setItem('livingbread:prefs', JSON.stringify(prefs.get())); applyTheme(); }
export function applyTheme() { const t = prefs.get().theme; document.documentElement.dataset.theme = t === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t; }

/* ---------- data hooks: undefined = loading, null = missing ---------- */
export function useDoc(path) {
  const [d, set] = useState(undefined);
  useEffect(() => { set(undefined); if (!path) return; return db.watch(path, set); }, [path]);
  return d;
}
export function useList(coll, q) {
  const [d, set] = useState(undefined), key = coll && JSON.stringify([coll, q]);
  useEffect(() => { set(undefined); if (!coll) return; return db.watchList(coll, q || {}, set, () => { set([]); }); }, [key]);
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
  edit: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', click: 'M8 3h8l3 18H5zM12 15l5-9', mic: 'M12 3a3 3 0 013 3v6a3 3 0 01-6 0V6a3 3 0 013-3zM6 11a6 6 0 0012 0M12 17v4', start: 'M6 5v14M19 5l-10 7 10 7z', users: 'M9 5a3.5 3.5 0 110 7 3.5 3.5 0 010-7zM3 20c0-4 3-6 6-6s6 2 6 6M16 6a3 3 0 010 6M17 14c2.5.5 4 2.5 4 6', link: 'M10 14a4 4 0 006 0l3-3a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-3 3a4 4 0 006 6l1-1', home: 'M3 11l9-7 9 7M6 9v11h12V9', music: 'M9 18V5l11-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM20 16a3 3 0 11-6 0 3 3 0 016 0z', list: 'M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01', more: 'M5 12h.01M12 12h.01M19 12h.01', view: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5', drag: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01', live: 'M12 13a1 1 0 100-2 1 1 0 000 2zM8 16a6 6 0 010-8M16 8a6 6 0 010 8M5 19a10 10 0 010-14M19 5a10 10 0 010 14', camera: 'M3 7h12v10H3zM15 11l6-3v8l-6-3z',
};
export const Icon = ({ n, fill }) => <svg viewBox="0 0 24 24" width="20" height="20" fill={fill || (['play', 'pause'].includes(n) ? 'currentColor' : 'none')} stroke="currentColor" stroke-width={['more', 'drag'].includes(n) ? 3.4 : 2} stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d={P[n]} /></svg>;
export const IconBtn = ({ n, label, fill, class: c = '', ...p }) => <button type="button" class={'icon ' + c} aria-label={label} title={label} {...p}><Icon n={n} fill={fill} /></button>;

export const Loading = () => <p class="quiet loading" role="status">Loading</p>;
export function Menu({ label = 'More', items, icon = 'more' }) {
  const [on, set] = useState(false), r = useRef();
  useEffect(() => {
    if (!on) return;
    const out = e => { if (!r.current?.contains(e.target)) set(false); }, key = e => { if (e.key === 'Escape') { set(false); r.current?.querySelector('button').focus(); } };
    addEventListener('pointerdown', out); addEventListener('keydown', key);
    return () => { removeEventListener('pointerdown', out); removeEventListener('keydown', key); };
  }, [on]);
  return <div class="menu" ref={r}><IconBtn n={icon} label={label} aria-expanded={on} onClick={() => set(!on)} />{on && <div class="pop">{items.filter(Boolean).map(([n, name, fn, bad, off]) => <button key={name} disabled={off} class={bad ? 'bad' : ''} onClick={() => { set(false); fn(); }}><Icon n={n} />{name}</button>)}</div>}</div>;
}
export const Bread = () => <svg viewBox="0 0 40 32" width="40" height="32" aria-hidden="true"><path d="M3 20C3 9 10 3 20 3s17 6 17 17v4c0 3-2 5-5 5H8c-3 0-5-2-5-5z" fill="var(--crust)" /><g stroke="var(--score)" stroke-width="2.8" stroke-linecap="round"><path d="M10 17v5M15 12v13M20 9v17M25 13v11M30 17v5" /></g></svg>;
const toasts = store([]);
export function toast(text, bad) { const t = { id: Math.random(), text: text?.message || String(text), bad: bad || text instanceof Error }; toasts.set(l => [...l, t]); setTimeout(() => toasts.set(l => l.filter(x => x !== t)), t.bad ? 8000 : 3500); }
export const attempt = fn => async (...a) => { try { return await fn(...a); } catch (e) { console.error(e); toast(e, true); } };
export const Toasts = () => <div class="toasts" role="status">{toasts.use().map(t => <p key={t.id} class={t.bad ? 'bad' : ''}>{t.text}</p>)}</div>;

export function Modal({ title, onClose, children, wide }) {
  const r = useRef();
  useEffect(() => { r.current.showModal(); }, []);
  return <dialog ref={r} class={wide ? 'wide' : ''} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => e.target === r.current && onClose()}>
    <div class="sheet"><header><h2>{title}</h2><IconBtn n="x" label="Close" onClick={onClose} /></header>{children}</div>
  </dialog>;
}
const ask = store(null);
export const confirmBox = (title, text, action) => new Promise(res => ask.set({ title, text, action, res }));
export function Confirm() {
  const a = ask.use(); if (!a) return null;
  const done = v => { ask.set(null); a.res(v); };
  return <Modal title={a.title} onClose={() => done(false)}><p>{a.text}</p><footer><button onClick={() => done(false)}>Cancel</button><button class="main" onClick={() => done(true)}>{a.action}</button></footer></Modal>;
}
export const Field = ({ label, hint, children }) => <label class="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
export const Tabs = ({ value, onChange, items, label }) => <div class="tabs" role="tablist" aria-label={label}>{items.filter(Boolean).map(([id, name, off]) => <button role="tab" key={id} aria-selected={value === id} disabled={off} onClick={() => onChange(id)}>{name}</button>)}</div>;
export const Choice = ({ value, onChange, items, label }) => <div class="choice" role="group" aria-label={label}>{items.map(([id, name]) => <button type="button" key={id} aria-pressed={value === id} onClick={() => onChange(id)}>{name}</button>)}</div>;
export const Empty = ({ title, children }) => <div class="empty"><h3>{title}</h3>{children}</div>;
export const Art = ({ src, title }) => src ? <img class="art" src={src} alt="" loading="lazy" /> : <span class="art" aria-hidden="true">{(title || '?')[0]}</span>;
export function useAction(handlers) {
  const h = useRef(handlers); h.current = handlers;
  useEffect(() => { const f = e => h.current[e.detail]?.(); addEventListener('livingbread:action', f); return () => removeEventListener('livingbread:action', f); }, []);
}
export function useTick(target, events) { const [, set] = useState(0); const f = useCallback(() => set(n => n + 1), []); useEffect(() => { events.forEach(e => target.addEventListener(e, f)); return () => events.forEach(e => target.removeEventListener(e, f)); }, []); }
export const rating = s => { const v = Object.values(s.ratings || {}); return { n: v.length, avg: v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0 }; };
export const needUser = () => { if (user.get()) return true; go('/signin'); return false; };
export const recent = { get: () => JSON.parse(localStorage.getItem('livingbread:recent') || '[]'), add(s) { localStorage.setItem('livingbread:recent', JSON.stringify([{ id: s.id, title: s.title, artist: s.artist || '', artwork: s.artwork || '', key: s.key || '' }, ...recent.get().filter(x => x.id !== s.id)].slice(0, 6))); }, drop(id) { localStorage.setItem('livingbread:recent', JSON.stringify(recent.get().filter(x => x.id !== id))); } };
