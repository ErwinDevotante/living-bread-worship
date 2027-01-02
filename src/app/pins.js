// Setlists kept on this device: words, chords, who's playing, and the backing tracks if wanted.
import { useEffect, useState } from 'preact/hooks';
import { db, net } from './store.js';
import { offline } from './audio/engine.js';
import { files, store, useDoc, useList, useNet, user } from './ui.jsx';

export const pins = store({}), pinning = store({}); // pinning holds how far each download is
const keysOf = t => [...new Set(Object.values(t?.items || {}).flatMap(x => Object.values(x.stems || {})))];
export const audioSize = t => Object.values(t?.items || {}).reduce((a, x) => a + (Object.values(x.stems || {}).some(k => !/^demo:/.test(k)) ? (x.duration || 240) * 16000 * Object.keys(x.stems || {}).length : 0), 0);
export const openPins = () => files('sets', s => s.getAll()).then(l => pins.set(Object.fromEntries(l.map(x => [x.id, x])))).catch(console.warn);

export async function pin(id, sound) {
  if (pinning.get()[id] != null) return;
  const at = v => pinning.set(o => { const { [id]: _, ...r } = o; return v == null ? r : { ...r, [id]: v }; });
  at(0);
  try {
    const set = await db.get('setlists/' + id); if (!set) throw new Error('This setlist couldn\'t be found.');
    const read = n => db.get(`setlists/${id}/private/${n}`).catch(() => null), tracks = await read('tracks'), roster = await read('roster');
    const { missing, bytes } = sound ? await offline.save(keysOf(tracks), at) : { missing: 0, bytes: 0 };
    const x = { id, uid: user.get()?.uid || null, set, tracks, roster, sound, missing, bytes, at: Date.now() };
    await files('sets', s => s.put(x), true); pins.set(o => ({ ...o, [id]: x }));
    navigator.storage?.persist?.().catch?.(() => {});
    return x;
  } finally { at(null); }
}
export async function unpin(id) {
  const x = pins.get()[id]; if (!x) return;
  await files('sets', s => s.delete(id), true); pins.set(o => { const { [id]: _, ...r } = o; return r; });
  // Songs that another saved setlist needs stay. So do tracks that exist only on this device.
  const needed = new Set(Object.values(pins.get()).filter(p => p.sound).flatMap(p => keysOf(p.tracks)));
  if (x.sound) await offline.drop(keysOf(x.tracks).filter(k => !needed.has(k) && !k.startsWith('device:')));
}
export async function unpinAll() { for (const id of Object.keys(pins.get())) await unpin(id); }
// Saved setlists follow changes by themselves whenever there's a connection.
const stale = (p, set, tracks) => set.updatedAt !== p.set.updatedAt || JSON.stringify(keysOf(tracks)) !== JSON.stringify(keysOf(p.tracks));
export async function refreshPins() {
  if (!net.get()) return;
  for (const p of Object.values(pins.get())) try { const set = await db.get('setlists/' + p.id), tracks = await db.get(`setlists/${p.id}/private/tracks`).catch(() => null); if (set && stale(p, set, tracks)) await pin(p.id, p.sound); } catch (e) { console.warn(e); }
}
// A setlist from the server, or the copy on this device when the server can't be reached.
export function useSet(id) {
  const safeId = id || null;
  const now = useDoc(safeId ? 'setlists/' + safeId : null), p = pins.use()[safeId], on = useNet(), u = user.use(), [late, setLate] = useState(false);
  useEffect(() => { setLate(false); const t = setTimeout(() => setLate(true), 2500); return () => clearTimeout(t); }, [safeId]);
  const inside = !!safeId && !!u && !!(now || p?.set), tracks = useDoc(inside ? `setlists/${safeId}/private/tracks` : null), roster = useDoc(inside ? `setlists/${safeId}/private/roster` : null);
  const copy = !!safeId && !now && p && (now === null ? !on : !on || late);
  useEffect(() => { if (!safeId || !now || !p || !on || tracks === undefined || !stale(p, now, tracks)) return; const t = setTimeout(() => pin(safeId, p.sound).catch(console.warn), 4000); return () => clearTimeout(t); }, [safeId, now?.updatedAt, tracks, on, p?.at]);
  if (!safeId) return { set: null, tracks: null, roster: null, copy: false };
  return { set: now || (copy ? p.set : now), tracks: tracks || p?.tracks || tracks, roster: roster || (on ? roster : p?.roster), copy: !!copy };
}
export function useSets() {
  const u = user.use(), l = useList(u ? 'setlists' : null, { limit: 300 }), p = pins.use(), on = useNet(), kept = Object.values(p).filter(x => x.uid === u?.uid).map(x => x.set);
  if (on || !kept.length) return l;
  return [...(l || []), ...kept.filter(s => !(l || []).some(x => x.id === s.id))];
}
