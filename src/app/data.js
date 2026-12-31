// Shared pieces for making songs and setlists.
import * as M from './music.js';
import { db, newId } from './store.js';
import { user } from './ui.jsx';

export const LANGS = ['English', 'Tagalog', 'Spanish', 'Portuguese', 'French', 'Korean', 'Indonesian', 'Other'];
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const newest = l => [...l].sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
export async function createSong(data) {
  const u = user.get(), now = Date.now();
  return db.add('songs', { ownerId: u.uid, ownerName: u.name, title: '', artist: '', key: '', bpm: null, beats: 4, capo: 0, duration: 0, genre: '', language: '', tags: [], chart: '', youtube: '', artwork: '', public: false, ratings: {}, trackId: null, createdAt: now, updatedAt: now, ...data });
}

export const toItem = s => ({ id: newId(), songId: s.id, title: s.title, artist: s.artist || '', key: s.key || M.guessKey(M.parseChart(s.chart)) || '', bpm: s.bpm || null, beats: s.beats || 4, capo: s.capo || 0, duration: s.duration || 0, chart: s.chart || '', youtube: s.youtube || '', artwork: s.artwork || '', note: '', leads: '' });
export const log = (id, what) => { const u = user.get(); return db.add(`setlists/${id}/logs`, { uid: u.uid, name: u.name, what, at: Date.now() }); };
export async function putItems(set, items, what) { await db.update('setlists/' + set.id, { items, updatedAt: Date.now() }); await log(set.id, what); }
export async function addSong(set, song, track) {
  const it = toItem(song);
  await putItems(set, [...(set.items || []), it], `added ${song.title}`);
  if (track?.state === 'done') {
    const { ownerId, songId, createdAt, ...t } = track;
    const old = await db.get(`setlists/${set.id}/private/tracks`);
    await db.set(`setlists/${set.id}/private/tracks`, { items: { ...(old?.items || {}), [it.id]: { ...t, key: t.key || it.key } } });
  }
}
export const nextSunday = () => { const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const day = s => (s ? new Date(s + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : 'No date');
export async function createSetlist(title, date) {
  const u = user.get(), now = Date.now(), id = newId();
  await db.set('setlists/' + id, { ownerId: u.uid, ownerName: u.name, title, date, public: false, memberIds: [u.uid], members: { [u.uid]: { name: u.name, role: 'owner' } }, items: [], createdAt: now, updatedAt: now });
  await db.set(`setlists/${id}/private/invite`, { code: newId() }); await log(id, 'created this setlist');
  return id;
}
// Rewrites a chart in a new key, keeping its layout.
export function transposeText(text, by, key) {
  if (!by) return text;
  return text.split('\n').map(l => {
    if (M.isChordLine(l) && !/^\s*\[[^\]]+\]\s*$/.test(l)) { let owed = 0; return l.replace(/(\S+)(\s*)/g, (_, c, sp) => { const t = c.replace(/[A-G][#b]?[^\s|()[\]]*/g, x => M.transposeChord(x, by, key)); owed += t.length - c.length; if (!sp) return t; const n = Math.max(1, sp.length - owed); owed -= sp.length - n; return t + ' '.repeat(n); }); }
    return l.replace(/\[([^\]]+)\]/g, (m, c) => (M.parseChord(c.trim()) ? `[${M.transposeChord(c.trim(), by, key)}]` : m)).replace(/^(\s*\{key:\s*).*(\})/, `$1${key}$2`);
  }).join('\n');
}
