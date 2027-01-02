// One small data layer with two backends: Firebase, or this browser's storage when Firebase isn't set up yet.
export const union = v => ({ __op: 'union', v });
export const remove = v => ({ __op: 'remove', v });
export const drop = () => ({ __op: 'drop' });
export const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 20);

// Whether the server can really be reached. Being on Wi-Fi isn't enough.
const heard = new Set(); let reachable = navigator.onLine;
export const net = { get: () => reachable, set(v) { if (v === reachable) return; reachable = v; heard.forEach(f => f(v)); }, on(f) { heard.add(f); return () => heard.delete(f); } };
const syncHeard = new Set(); let lastSyncAt = 0;
export const lastSynced = { get: () => lastSyncAt, set(v) { const ts = v || Date.now(); if (ts <= lastSyncAt) return; lastSyncAt = ts; syncHeard.forEach(f => f(ts)); }, on(f) { syncHeard.add(f); return () => syncHeard.delete(f); } };
addEventListener('online', () => net.set(true)); addEventListener('offline', () => net.set(false));

let impl;
export const db = {
  get: p => impl.get(p), set: (p, d, o) => impl.set(p, d, o), update: (p, d) => impl.update(p, d), del: p => impl.del(p),
  add: async (c, d) => { const id = newId(); await impl.set(`${c}/${id}`, d); return id; },
  watch: (p, cb, err) => impl.watch(p, cb, err), watchList: (c, q, cb, err) => impl.watchList(c, q, cb, err),
};
export const auth = {
  onChange: cb => impl.onAuth(cb), google: () => impl.google(), signIn: (e, p) => impl.signIn(e, p), signUp: (e, p, n) => impl.signUp(e, p, n),
  reset: e => impl.reset(e), verify: () => impl.verify(), signOut: () => impl.signOut(), rename: n => impl.rename(n), token: () => impl.token(),
};
export let isLocal = true;

export async function initStore(firebase) {
  isLocal = !firebase;
  impl = firebase ? await (await import('./store-firebase.js')).create(firebase) : local();
}

function applyOps(old, patch) {
  const out = structuredClone(old || {});
  for (const [path, v] of Object.entries(patch)) {
    const parts = path.split('.');
    let o = out;
    while (parts.length > 1) o = o[parts.shift()] ??= {};
    const k = parts[0];
    if (v?.__op === 'union') o[k] = [...new Set([...(o[k] || []), v.v])];
    else if (v?.__op === 'remove') o[k] = (o[k] || []).filter(x => x !== v.v);
    else if (v?.__op === 'drop') delete o[k];
    else o[k] = structuredClone(v);
  }
  return out;
}

function local() {
  const KEY = 'livingbread:data';
  const safeParse = raw => { try { return JSON.parse(raw || '{}') || {}; } catch { return {}; } };
  let docs = safeParse(localStorage.getItem(KEY));
  const subs = new Set();
  const fire = () => subs.forEach(f => f());
  const save = () => { localStorage.setItem(KEY, JSON.stringify(docs)); queueMicrotask(fire); };
  addEventListener('storage', e => { if (e.key === KEY) { docs = safeParse(e.newValue); fire(); } });
  const doc = p => (docs[p] ? { id: p.split('/').pop(), ...structuredClone(docs[p]) } : null);
  const sub = fn => { let last; const run = () => { const v = fn(), s = JSON.stringify(v.data); if (s !== last) { last = s; v.cb(v.data); } }; subs.add(run); queueMicrotask(run); return () => subs.delete(run); };
  const user = () => ({ uid: 'local', name: localStorage.getItem('livingbread:name') || 'You', email: '' });
  return {
    get: async p => doc(p),
    set: async (p, d, o) => { docs[p] = o?.merge && docs[p] ? { ...docs[p], ...structuredClone(d) } : structuredClone(d); save(); },
    update: async (p, d) => { if (!docs[p]) throw new Error('That item no longer exists.'); docs[p] = applyOps(docs[p], d); save(); },
    del: async p => { for (const k of Object.keys(docs)) if (k === p || k.startsWith(p + '/')) delete docs[k]; save(); },
    watch: (p, cb) => sub(() => ({ data: doc(p), cb })),
    watchList: (c, q, cb) => sub(() => {
      const depth = c.split('/').length + 1;
      let l = Object.keys(docs).filter(k => k.startsWith(c + '/') && k.split('/').length === depth).map(doc);
      for (const [f, op, v] of q.where || []) l = l.filter(d => (op === '==' ? d[f] === v : (d[f] || []).includes(v)));
      if (q.order) { const [f, dir] = q.order; l.sort((a, b) => ((a[f] > b[f] ? 1 : -1) * (dir === 'desc' ? -1 : 1))); }
      return { data: q.limit ? l.slice(0, q.limit) : l, cb };
    }),
    onAuth: cb => { cb(user()); addEventListener('livingbread:name', () => cb(user())); },
    rename: async n => { localStorage.setItem('livingbread:name', n); dispatchEvent(new Event('livingbread:name')); },
    google: async () => {}, signIn: async () => {}, signUp: async () => {}, reset: async () => {}, signOut: async () => {}, token: async () => '',
  };
}
