import * as M from './music.js';
import { db, isLocal, newId, union } from './store.js';
import { readListOnce, useDoc, useList, user } from './ui.jsx';
import { DEFAULT_SUNDAY_SETLIST_TITLE, TEAM_ID, TEAM_NAME, detectTopic, isLeaderOrAdmin, isSundayDate, shouldRenameSundaySetlist, smartTitleCase } from './worship-utils.js';
import { reconcileSetlistItems } from './qol-utils.js';

export const LANGS = ['English', 'Tagalog'];
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const newest = l => [...l].sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));

export async function syncDirectory(u, patch = {}) {
  if (!u?.uid) return;
  const clean = {
    uid: u.uid,
    name: patch.name ?? u.name ?? 'Team Member',
    ...(patch.role !== undefined ? { role: patch.role || '' } : {}),
    ...(patch.role2 !== undefined ? { role2: patch.role2 || '' } : {}),
    ...(patch.appRole !== undefined && patch.allowRoleWrite ? { appRole: patch.appRole || 'member' } : {}),
    updatedAt: Date.now(),
  };
  await db.set(`directory/${u.uid}`, clean, { merge: true }).catch(() => {});
}

export async function ensureMainTeam(u) {
  if (!u?.uid) return null;
  const existing = await db.get(`teams/${TEAM_ID}`).catch(() => null);
  const now = Date.now();
  if (!existing) {
    await db.set(`teams/${TEAM_ID}`, {
      ownerId: u.uid,
      name: TEAM_NAME,
      memberIds: [u.uid],
      members: { [u.uid]: { name: u.name || 'Team Member', role: 'owner' } },
      createdAt: now,
      updatedAt: now,
    }).catch(() => {});
    return db.get(`teams/${TEAM_ID}`).catch(() => null);
  }
  const myName = u.name || 'Team Member';
  const curMember = existing.members?.[u.uid];
  const renameTeam = existing.name === 'Living Bread Worship Team' && existing.ownerId === u.uid;
  if (renameTeam || !existing.memberIds?.includes(u.uid) || !curMember || (u.name && curMember.name !== u.name)) {
    await db.update(`teams/${TEAM_ID}`, {
      ...(renameTeam ? { name: TEAM_NAME } : {}),
      memberIds: union(u.uid),
      ['members.' + u.uid]: { name: curMember?.name && !u.name ? curMember.name : myName, role: curMember?.role || 'member' },
      updatedAt: now,
    }).catch(() => {});
  }
  return existing;
}

export function useAppRole() {
  const u = user.use();
  const adminDoc = useDoc(u ? 'app/admin' : null);
  const roleDoc = useDoc(u ? `roles/${u.uid}` : null);
  const prof = useDoc(u ? `users/${u.uid}/profile/main` : null);
  if (!u) return 'member';
  if (isLocal) return 'super_admin';
  if (adminDoc?.superAdminUid === u.uid) return 'super_admin';
  return roleDoc?.role || prof?.appRole || 'member';
}

export function useDirectory() {
  const u = user.use();
  const list = useList(u ? 'directory' : null, { limit: 200 });
  return (list || []).filter(m => m && (m.uid || m.id)).map(m => ({ ...m, id: m.id || m.uid, uid: m.uid || m.id }));
}

export async function createSong(data) {
  const u = user.get(), now = Date.now();
  const rawTitle = String(data.title || '').trim() || 'Untitled';
  const title = data.keepTitleCase ? rawTitle : smartTitleCase(rawTitle);
  const rawArtist = String(data.artist || '').trim();
  const artist = data.keepTitleCase ? rawArtist : (rawArtist ? smartTitleCase(rawArtist) : '');
  const topic = data.topic || detectTopic({ ...data, title });
  const { keepTitleCase: _, ...rest } = data;
  return db.add('songs', {
    ownerId: u.uid,
    ownerName: u.name,
    key: '',
    bpm: null,
    beats: 4,
    capo: 0,
    duration: 0,
    genre: '',
    language: '',
    tags: [],
    chart: '',
    youtube: '',
    artwork: '',
    public: true,
    ratings: {},
    trackId: null,
    createdAt: now,
    updatedAt: now,
    ...rest,
    title,
    artist,
    topic,
  });
}

export const toItem = s => {
  const key = s.key || M.guessKey(M.parseChart(s.chart)) || '';
  return { id: newId(), songId: s.id, title: s.title, artist: s.artist || '', key, origKey: key, bpm: s.bpm || null, beats: s.beats || 4, capo: s.capo || 0, duration: s.duration || 0, chart: s.chart || '', youtube: s.youtube || '', artwork: s.artwork || '', topic: s.topic || detectTopic(s), note: '', leads: '', medleyNext: false, ...(Array.isArray(s.medleyIds) && s.medleyIds.length ? { medleyIds: s.medleyIds } : {}) };
};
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

export function defaultSetlistTitleForDate(dateStr) {
  return isSundayDate(dateStr) ? DEFAULT_SUNDAY_SETLIST_TITLE : '';
}

export async function createSetlist(rawTitle, date, opts = {}) {
  const u = user.get(), now = Date.now(), id = newId();
  const keepCase = typeof opts === 'boolean' ? opts : opts.keepCase;
  const isAutoSunday = isSundayDate(date) && !String(rawTitle || '').trim();
  const effectiveRaw = isAutoSunday ? DEFAULT_SUNDAY_SETLIST_TITLE : (String(rawTitle || '').trim() || 'Untitled Setlist');
  const title = keepCase ? effectiveRaw : smartTitleCase(effectiveRaw);
  const customTitle = typeof opts === 'object' && opts.customTitle !== undefined ? opts.customTitle : !isAutoSunday;

  await db.set('setlists/' + id, {
    ownerId: u.uid,
    ownerName: u.name,
    title,
    date,
    customTitle,
    public: true,
    memberIds: [u.uid],
    members: { [u.uid]: { name: u.name, role: 'owner' } },
    items: [],
    createdAt: now,
    updatedAt: now,
  });
  await db.set(`setlists/${id}/private/invite`, { code: newId() });
  await log(id, 'created this setlist');
  await db.add(`teams/${TEAM_ID}/events`, { uid: u.uid, name: u.name, what: `planned "${title}"`, link: '/setlists/' + id, at: now }).catch(() => {});
  return id;
}

const transposeForSync = (chart, fromKey, toKey) => transposeText(chart, M.semitonesBetween(fromKey, toKey), toKey);

export async function propagateSongToSetlists(song, { replaceIds = [] } = {}, u, appRole) {
  if (!song?.id || !isLeaderOrAdmin(appRole)) return 0;
  const sets = await readListOnce('setlists', { limit: 300 }).catch(() => []);
  const dropSet = new Set(replaceIds);
  let updated = 0;
  for (const st of sets) {
    if (!st.items?.length) continue;
    const { items, changed } = reconcileSetlistItems(st, [song], { forceSync: true, transpose: transposeForSync });
    const hasDropped = items.some(it => dropSet.has(it.songId));
    if (!changed && !hasDropped) continue;
    const fixed = items.map(({ changed: _c, ...it }) => (dropSet.has(it.songId) ? { ...it, songId: song.id } : it));
    await db.update('setlists/' + st.id, { items: fixed, updatedAt: Date.now() }).catch(() => {});
    updated++;
  }
  return updated;
}

const syncedSig = new Set();
export async function syncAllSetlistsWithLibrary(songs = [], sets = [], u, appRole) {
  if (!u || !sets.length || !isLeaderOrAdmin(appRole)) return 0;
  const maxSongUpd = songs.reduce((m, s) => Math.max(m, Number(s.updatedAt || 0)), 0);
  let updated = 0;
  for (const st of sets) {
    const sig = `${st.id}:${st.updatedAt || 0}:${st.title || ''}:${songs.length}:${maxSongUpd}`;
    if (syncedSig.has(sig)) continue;
    syncedSig.add(sig);

    const hasItems = Boolean(st.items?.length && songs.length);
    const setTs = Number(st.updatedAt || st.createdAt || 0);
    const { items, changed } = hasItems
      ? reconcileSetlistItems(st, songs, {
          forceSync: match => Number(match.updatedAt || 0) > setTs,
          transpose: transposeForSync,
        })
      : { items: st.items || [], changed: false };
    const titleChanged = shouldRenameSundaySetlist(st);
    if (!changed && !titleChanged) continue;

    const patch = { updatedAt: Date.now() };
    if (changed) patch.items = items.map(({ changed: _c, ...it }) => it);
    if (titleChanged) {
      patch.title = DEFAULT_SUNDAY_SETLIST_TITLE;
      patch.customTitle = false;
    }
    await db.update('setlists/' + st.id, patch).catch(() => {});
    updated++;
  }
  return updated;
}
// Rewrites a chart in a new key, keeping its layout.
export function transposeText(text, by, key) {
  if (!by) return text;
  return text.split('\n').map(l => {
    if (M.isChordLine(l) && !/^\s*\[[^\]]+\]\s*$/.test(l)) { let owed = 0; return l.replace(/(\S+)(\s*)/g, (_, c, sp) => { const t = c.replace(/[A-G][#b]?[^\s|()[\]]*/g, x => M.transposeChord(x, by, key)); owed += t.length - c.length; if (!sp) return t; const n = Math.max(1, sp.length - owed); owed -= sp.length - n; return t + ' '.repeat(n); }); }
    return l.replace(/\[([^\]]+)\]/g, (m, c) => (M.parseChord(c.trim()) ? `[${M.transposeChord(c.trim(), by, key)}]` : m)).replace(/^(\s*\{key:\s*).*(\})/, `$1${key}$2`);
  }).join('\n');
}
