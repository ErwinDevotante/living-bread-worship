import { useCallback, useEffect, useState } from 'preact/hooks';
import { AUDIO_CACHE, offline } from './audio/engine.js';
import { db, isLocal } from './store.js';
import { unpinAll } from './pins.js';
import { size } from './track.jsx';
import { BandStrip, SlatCross } from './stage-art.jsx';
import { Empty, Icon, Link, Loading, api, attempt, confirmBox, prefs, setPref, toast, useList, user } from './ui.jsx';

const MODEL_CACHE = 'livingbread-model';

function parseCacheKey(urlStr) {
  try {
    const u = new URL(urlStr);
    const idx = u.pathname.indexOf('/api/audio/');
    if (idx === -1) return null;
    const key = decodeURIComponent(u.pathname.slice(idx + '/api/audio/'.length));
    const isDevice = key.startsWith('device:');
    const clean = isDevice ? key.slice(7) : key;
    const slash = clean.indexOf('/');
    const group = slash > 0 ? clean.slice(0, slash) : clean;
    const file = slash > 0 ? clean.slice(slash + 1) : clean;
    const stem = file.replace(/\.[^.]+$/, '');
    return { key, isDevice, group, stem };
  } catch {
    return null;
  }
}

async function scanCache(cacheName) {
  if (!('caches' in self)) return { items: [], bytes: 0 };
  const c = await caches.open(cacheName).catch(() => null);
  if (!c) return { items: [], bytes: 0 };
  const keys = await c.keys();
  const items = [];
  let bytes = 0;
  for (const req of keys) {
    const res = await c.match(req).catch(() => null);
    let len = 0;
    if (res) {
      const h = Number(res.headers.get('content-length'));
      if (h > 0) len = h;
      else {
        try { len = (await res.clone().blob()).size; } catch { len = 0; }
      }
    }
    bytes += len;
    items.push({ url: req.url, bytes: len });
  }
  return { items, bytes };
}

export function StoragePage() {
  const u = user.use();
  const tracks = useList(u ? 'tracks' : null, { where: [['ownerId', '==', u?.uid]] });
  const songs = useList(u ? 'songs' : null, { order: ['updatedAt', 'desc'], limit: 400 });
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [cloudUse, setCloudUse] = useState(null);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const [audioScan, modelScan, est] = await Promise.all([
        scanCache(AUDIO_CACHE),
        scanCache(MODEL_CACHE),
        navigator.storage?.estimate?.().catch(() => null) || Promise.resolve(null),
      ]);
      const groups = new Map();
      for (const item of audioScan.items) {
        const parsed = parseCacheKey(item.url);
        if (!parsed) continue;
        const gid = `${parsed.isDevice ? 'device' : 'shared'}:${parsed.group}`;
        let g = groups.get(gid);
        if (!g) {
          g = {
            id: gid,
            group: parsed.group,
            isDevice: parsed.isDevice,
            bytes: 0,
            keys: [],
            stems: [],
          };
          groups.set(gid, g);
        }
        g.bytes += item.bytes;
        g.keys.push(parsed.key);
        if (!g.stems.includes(parsed.stem)) g.stems.push(parsed.stem);
      }
      setData({
        groups: [...groups.values()].sort((a, b) => b.bytes - a.bytes),
        audioBytes: audioScan.bytes,
        modelBytes: modelScan.bytes,
        modelFiles: modelScan.items.length,
        quota: est?.quota || 0,
        usage: est?.usage || (audioScan.bytes + modelScan.bytes),
      });
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (u && !isLocal) api('/usage').then(setCloudUse).catch(() => {}); }, [u?.uid]);

  // Map track groups to song titles & track IDs
  const byGroup = new Map();
  const songById = new Map((songs || []).map(s => [s.id, s]));
  for (const t of tracks || []) {
    const firstKey = Object.values(t.stems || {})[0];
    if (firstKey) {
      const p = parseCacheKey('https://x/api/audio/' + firstKey);
      if (p) byGroup.set(`${p.isDevice ? 'device' : 'shared'}:${p.group}`, { track: t, song: songById.get(t.songId) });
    }
    if (t.group) {
      byGroup.set(`shared:${t.group}`, { track: t, song: songById.get(t.songId) });
    }
  }

  const deviceGroups = (data?.groups || []).filter(g => g.isDevice);
  const sharedGroups = (data?.groups || []).filter(g => !g.isDevice);
  const totalLocal = (data?.audioBytes || 0) + (data?.modelBytes || 0);

  const deleteGroup = attempt(async g => {
    const info = byGroup.get(g.id);
    const title = info?.song?.title || info?.track?.title || 'this track';
    const warn = g.isDevice
      ? `This removes "${title}" (${size(g.bytes)}) from this device. Because it wasn't shared with the team, this is the only copy.`
      : `Remove the offline copy of "${title}" (${size(g.bytes)}) from this device? You can download it again anytime.`;
    if (!await confirmBox(g.isDevice ? 'Delete device-only track?' : 'Remove offline copy?', warn, g.isDevice ? 'Delete' : 'Remove')) return;
    await offline.drop(g.keys);
    if (g.isDevice && info?.track) {
      await db.del('tracks/' + info.track.id).catch(() => {});
      if (info.song?.trackId === info.track.id) await db.update('songs/' + info.song.id, { trackId: null }).catch(() => {});
    }
    toast(g.isDevice ? 'Track deleted' : 'Offline copy removed');
    await load();
  });

  const clearShared = attempt(async () => {
    if (!await confirmBox('Clear offline copies?', 'Downloaded shared tracks will be removed from this device. Your device-only tracks stay untouched.', 'Clear copies')) return;
    await unpinAll();
    await offline.clear();
    toast('Offline copies cleared');
    await load();
  });

  const clearModel = attempt(async () => {
    if (!await confirmBox('Remove splitter model?', 'The cached AI splitting files will be removed to free up space. Phone Lite still works with no download.', 'Remove model')) return;
    await caches.delete(MODEL_CACHE);
    toast('Splitter cache removed');
    await load();
  });

  const renderGroup = g => {
    const info = byGroup.get(g.id);
    const title = info?.song?.title || info?.track?.title || (g.isDevice ? 'Local track' : 'Shared track');
    const stems = `${g.stems.length} part${g.stems.length === 1 ? '' : 's'}`;
    return (
      <li class="item storage-item" key={g.id}>
        <div class="storage-meta">
          <span class="names">
            <b>{info?.song ? <Link to={'/songs/' + info.song.id}>{title}</Link> : title}</b>
            <span>{stems} · {size(g.bytes)}{info?.track?.title && info?.song?.title ? ` · ${info.track.title}` : ''}</span>
          </span>
        </div>
        <span class={`tag ${g.isDevice ? 'warn' : ''}`}>{g.isDevice ? 'Device only' : 'Offline'}</span>
        <button class="icon danger" aria-label={`Delete ${title}`} onClick={() => deleteGroup(g)}>
          <Icon n="trash" />
        </button>
      </li>
    );
  };

  return (
    <div class="page storage-page">
      <div class="titlebar">
        <h1>Saved tracks</h1>
        <button onClick={load} disabled={busy}>
          <Icon n="loop" />{busy ? 'Checking…' : 'Refresh'}
        </button>
      </div>

      {data === null ? <Loading /> : (
        <>
          <section class="storage-hero">
            <div class="storage-hero-main">
              <div class="storage-stats">
                <p class="when">On this device</p>
                <h2>{size(totalLocal)} used</h2>
                <p class="quiet">
                  {size(data.audioBytes)} audio · {size(data.modelBytes)} splitter cache
                  {data.quota > 0 ? ` · about ${size(Math.max(0, data.quota - data.usage))} free` : ''}
                </p>
              </div>
              <SlatCross class="storage-cross" id="stor" />
            </div>
            <div class="storage-bars">
              <div class="bar-seg" title="Usage">
                <i class="audio" style={{ width: `${totalLocal ? Math.max(4, (data.audioBytes / Math.max(totalLocal, 1)) * 100) : 0}%` }} />
                <i class="model" style={{ width: `${totalLocal ? (data.modelBytes / Math.max(totalLocal, 1)) * 100 : 0}%` }} />
              </div>
              <div class="bar-legend">
                <span><em class="dot-audio" />Saved audio ({size(data.audioBytes)})</span>
                <span><em class="dot-model" />Splitter ({size(data.modelBytes)})</span>
              </div>
            </div>
            {cloudUse && (
              <div class="cloud-quota">
                <small>Team shared storage: {size(cloudUse.used)} of {size(cloudUse.limit)}</small>
                <progress value={cloudUse.used / Math.max(1, cloudUse.limit)} aria-label="Shared storage used" />
              </div>
            )}
          </section>

          <section>
            <div class="titlebar">
              <h2>Device-only tracks</h2>
              <small>{deviceGroups.length} saved</small>
            </div>
            {deviceGroups.length ? (
              <ul class="list">{deviceGroups.map(renderGroup)}</ul>
            ) : (
              <p class="quiet">No device-only tracks right now. Tracks you split without sharing appear here so you can free space anytime.</p>
            )}
          </section>

          <section class="auto-clean-row">
            <label class="row between">
              <span><b>Auto-cleanup old offline copies</b><small style="display:block;color:var(--soft)">Never deletes device-only split tracks.</small></span>
              <select value={prefs.use().autoCleanDays || 0} onChange={e => { setPref({ autoCleanDays: +e.target.value }); toast(+e.target.value ? `Auto-cleanup set to ${e.target.value} days` : 'Auto-cleanup off'); }}>
                <option value="0">Off</option>
                <option value="14">Older than 14 days</option>
                <option value="30">Older than 30 days</option>
                <option value="60">Older than 60 days</option>
              </select>
            </label>
          </section>

          <section>
            <div class="titlebar">
              <h2>Offline shared tracks</h2>
              {sharedGroups.length > 0 && (
                <button class="plain danger" onClick={clearShared}>Clear all offline copies</button>
              )}
            </div>
            {sharedGroups.length ? (
              <ul class="list">{sharedGroups.map(renderGroup)}</ul>
            ) : (
              <p class="quiet">No shared setlists or tracks are cached offline on this device.</p>
            )}
          </section>

          <section>
            <div class="titlebar">
              <h2>Splitting engine</h2>
              {data.modelBytes > 0 && (
                <button class="plain danger" onClick={clearModel}>Remove cached model</button>
              )}
            </div>
            {data.modelBytes > 0 ? (
              <ul class="list">
                <li class="item storage-item">
                  <span class="names">
                    <b>Downloaded AI model files</b>
                    <span>{data.modelFiles} cached piece{data.modelFiles === 1 ? '' : 's'} · {size(data.modelBytes)}</span>
                  </span>
                  <span class="tag">Cache</span>
                  <button class="icon danger" aria-label="Remove splitter model" onClick={clearModel}><Icon n="trash" /></button>
                </li>
              </ul>
            ) : (
              <Empty title="No heavy models stored">
                <p>Your device is clean. Phone Lite runs directly with zero download, and AI models are only cached if you choose them on a capable device.</p>
              </Empty>
            )}
          </section>

          <div class="storage-footer-art" aria-hidden="true">
            <BandStrip />
          </div>
        </>
      )}
    </div>
  );
}
