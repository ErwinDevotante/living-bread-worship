import { useEffect, useRef, useState } from 'preact/hooks';
import { auth, db, isLocal, newId } from './store.js';
import { STEM_ORDER, audio, offline } from './audio/engine.js';
import { detectTrack } from './detect/run.js';
import { clock, guessKey, layoutSections, parseChart, semitonesBetween } from './music.js';
import { Choice, Icon, Loading, Modal, api, files as disk, toast, useDoc, user } from './ui.jsx';
import { useAppRole } from './data.js';
import { companionApiOrigin, getCloudGpuUrl } from './local-server.js';
import { canManageRecord } from './worship-utils.js';

const ACCEPT = 'audio/*,.mp3,.wav,.m4a,.mp4,.aac,.flac,.ogg';
const ext = n => n.split('.').pop().toLowerCase();
export const size = b => (b <= 0 ? '0 MB' : b > 1e9 ? (b / 1e9).toFixed(2) + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB');
const guess = n => STEM_ORDER.find(s => n.toLowerCase().includes(s.replace(/s$/, ''))) || 'other';
const nice = s => (s > 90 ? `About ${Math.round(s / 60)} minutes left` : s > 5 ? `About ${Math.ceil(s / 5) * 5} seconds left` : 'Almost done');

function upload(blob, params, onProgress) {
  return auth.token().then(t => new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/upload?' + new URLSearchParams(params)); x.setRequestHeader('Authorization', 'Bearer ' + t);
    x.upload.onprogress = e => onProgress(e.loaded / e.total);
    x.onerror = () => no(new Error('The upload was interrupted.'));
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch { /* not JSON */ } x.status < 300 ? ok(j) : no(Object.assign(new Error(j.error || 'The upload failed.'), { final: x.status < 500 })); };
    x.send(blob);
  }));
}
// Files are { part: Blob }. Shared tracks go to the team's storage, the others stay in this browser.
async function keep(files, share, onProgress) {
  const names = Object.keys(files), stems = {};
  let group = share ? '' : crypto.randomUUID();
  for (const [i, n] of names.entries()) {
    const f = files[n], e = f.name ? ext(f.name) : 'mp3';
    if (share) {
      for (let tries = 0; ; tries++) {
        try { const r = await upload(f, { name: n, ext: e, ...(group && { group }) }, v => onProgress((i + v) / names.length)); group = r.group; stems[n] = r.key; break; }
        catch (err) { if (err.final || tries >= 2) throw err; await new Promise(r => setTimeout(r, 2000)); }
      }
    } else { const k = `device:${group}/${n}.${e}`; await offline.keep(k, f); stems[n] = k; onProgress((i + 1) / names.length); }
  }
  if (!share) navigator.storage?.persist?.();
  return { stems, group };
}
// Every setlist across the church library that holds this song keeps its own copy of the track when managed by this user.
async function eachSetlist(songId, fn) {
  const u = user.get();
  if (!u) return;
  const [roleDoc, adminDoc] = await Promise.all([
    db.get(`roles/${u.uid}`).catch(() => null),
    db.get('app/admin').catch(() => null),
  ]);
  const appRole = adminDoc?.superAdminUid === u.uid ? 'super_admin' : (roleDoc?.role || 'member');
  const sets = await new Promise((ok, no) => { let off, done; off = db.watchList('setlists', { limit: 300 }, l => { if (done) return; done = true; ok(l || []); setTimeout(() => off?.()); }, no); });
  for (const s of sets) {
    const mine = (s.items || []).filter(i => i.songId === songId);
    if (!mine.length || (!canManageRecord(s, u, appRole) && !['owner', 'editor'].includes(s.members?.[u.uid]?.role))) continue;
    const p = `setlists/${s.id}/private/tracks`, items = { ...((await db.get(p))?.items || {}) };
    for (const i of mine) { const v = fn(items[i.id], i); if (v) items[i.id] = v; else delete items[i.id]; }
    await db.set(p, { items });
  }
}
async function attach(song, track, old) {
  const id = newId();
  await db.set('tracks/' + id, { ...track, ownerId: user.get().uid, songId: song.id, createdAt: Date.now() });
  await db.update('songs/' + song.id, { trackId: id, duration: Math.round(track.duration || song.duration || 0), ...(!song.bpm && track.bpm ? { bpm: Math.round(track.bpm) } : {}) });
  await eachSetlist(song.id, (_, i) => ({ ...track, id, key: track.key || song.key || i.key }));
  if (old) await deleteTrack(old);
}
// Better timing on the song reaches its setlists too.
export async function saveTrack(track, patch) {
  await db.update('tracks/' + track.id, patch);
  await eachSetlist(track.songId, t => (t?.id === track.id ? { ...t, ...patch } : t)).catch(console.warn);
}
export async function deleteTrack(t, everywhere) {
  if (everywhere) await eachSetlist(t.songId, x => (x?.id === t.id ? null : x)).catch(console.warn);
  await db.del('tracks/' + t.id);
  const keys = Object.values(t.stems || {});
  if (keys.some(k => k.startsWith('device:'))) await offline.drop(keys);
  else if (t.group) await api('/audio/delete', { body: { group: t.group } }).catch(console.warn);
}

const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const LITE_MODEL = { id: 'lite', size: 0, gpu: false, light: true, phoneSafe: true, parts: 4 };
const OVERLAPS = [
  ['fast', 'Fast · 10% overlap', 0.10],
  ['balanced', 'Balanced · 25% overlap', 0.25],
  ['studio', 'Studio · 50% overlap', 0.50],
];
const ABOUT = {
  uvr2: ['UVR Fast, two parts (Vocals + Instrumental)', 'High-speed UVR MDX-Net AI model. Clean vocals and full instrumental track in a fraction of the time.'],
  uvr_lite: ['Phone AI, two parts (Vocals + Instrumental)', 'Compact ~30 MB neural model built to try real AI splitting on phones, falling back to Phone Lite if memory runs short.'],
  lite: ['Phone Lite, four parts', 'Built-in streaming DSP splitter. Zero download and runs in seconds on any phone.'],
  four: ['Quick, four parts', 'Vocals, drums, bass and everything else. Best on computers.'],
  six: ['Studio, six parts', 'Adds guitar and piano on computers with more memory.'],
  best: ['BS-RoFormer, six parts', 'Maximum separation detail on computers with WebGPU graphics.'],
};

/* ---------- the window where you choose what to do ---------- */
export function TrackModal({ song, onClose }) {
  const [way, setWay] = useState('split'), [file, setFile] = useState(null), [own, setOwn] = useState([]), [share, setShare] = useState(true);
  const [models, setModels] = useState(), [model, setModel] = useState(null), [gpu, setGpu] = useState(null);
  const [engine, setEngine] = useState('local'), [cloudOk, setCloudOk] = useState(false);
  const [overlapMode, setOverlapMode] = useState('fast'), [syncLyricsNow, setSyncLyricsNow] = useState(false);
  const [ytStatus, setYtStatus] = useState(null), [ytQ, setYtQ] = useState(`${song.title || ''} ${song.artist || ''}`.trim()), [ytList, setYtList] = useState([]), [ytBusy, setYtBusy] = useState(false), [ytGrabbing, setYtGrabbing] = useState('');
  const [err, setErr] = useState(''), [use, setUse] = useState(null), [drag, setDrag] = useState(false), [busy, setBusy] = useState(false), pick = useRef(), phone = matchMedia('(max-width: 760px)').matches;
  useEffect(() => {
    if (isLocal) { setUse({ allowed: false }); setShare(false); }
    else api('/usage').then(x => { setUse(x); if (!x.allowed) setShare(false); }).catch(() => { setUse({ allowed: false }); setShare(false); });
    const origin = companionApiOrigin();
    fetch('/api/split-cloud/status').then(r => r.ok ? r.json() : null).then(d => { if (d?.configured) setCloudOk(true); }).catch(() => {});
    fetch(`${origin}/api/yt-status`).then(r => r.ok ? r.json() : null).then(d => { if (d) setYtStatus(d); }).catch(() => {});
    (async () => {
      const g = !!(navigator.gpu && await navigator.gpu.requestAdapter().catch(() => null));
      const fetched = await fetch('/model/list.json').then(r => r.json()).catch(() => []);
      const l = [...fetched.filter(m => m.id !== 'lite'), LITE_MODEL];
      const ios = isIOS();
      const pick = (ios || phone)
        ? (l.find(m => m.id === 'uvr_lite') || l.find(m => m.id === 'lite') || l[0])
        : (l.find(m => m.id === 'uvr2') || l.find(m => m.id === 'uvr_lite') || l.find(m => m.id === 'four') || l[0]);
      setGpu(g); setModels(l); setModel(pick?.id);
    })();
  }, []);
  const findYt = async () => {
    const q = ytQ.trim();
    if (q.length < 2) return setErr('Type a song title to search YouTube.');
    setErr(''); setYtBusy(true);
    try {
      const r = await api('/yt-search?q=' + encodeURIComponent(q + ' worship'));
      setYtList(r.videos || []);
      if (!r.videos?.length) setErr('No matching YouTube videos found.');
    } catch (e) { setErr(e.message || 'YouTube search failed.'); }
    finally { setYtBusy(false); }
  };
  const grabYt = async (videoId, titleHint) => {
    if (!videoId) return;
    setErr(''); setYtGrabbing(videoId);
    try {
      const res = await fetch(`${companionApiOrigin()}/api/yt-audio?id=${encodeURIComponent(videoId)}`);
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Could not capture YouTube audio on this server.');
      }
      const blob = await res.blob();
      const safeName = (titleHint || song.title || videoId).replace(/[^\w\s-]/g, '').trim() || videoId;
      const captured = new File([blob], `${safeName}.m4a`, { type: 'audio/mp4' });
      setFile(captured);
      toast(`Captured ${(captured.size / 1e6).toFixed(1)} MB M4A audio — ready to split`);
    } catch (e) {
      setErr(e.message || 'YouTube audio capture failed.');
    } finally {
      setYtGrabbing('');
    }
  };
  const parts = way === 'own' ? own.length : engine === 'cloud' ? 2 : (models?.find(m => m.id === model)?.parts || 2);
  const start = async () => {
    setErr('');
    if (way === 'own' && new Set(own.map(s => s.part)).size !== own.length) return setErr('Two files are set to the same part. Give each one its own.');
    if (way === 'split' && file.size > 400e6) return setErr('That file is over 400 MB. Save it as an MP3 first.');
    setBusy(true);
    try {
      const ov = OVERLAPS.find(o => o[0] === overlapMode)?.[2] ?? 0.25;
      await disk('jobs', s => s.put({ id: song.id, way, share, model, engine, overlap: ov, syncLyricsNow, file, own }), true);
      location.assign('/split/' + song.id);
    } catch (e) { setBusy(false); setErr('This device couldn\'t hold the song. Free up some space and try again. ' + e.message); }
  };
  return <Modal title={song.trackId ? 'Replace the backing track' : 'Add a backing track'} onClose={onClose} wide busy={busy}>
    <Choice label="Where the parts come from" value={way} onChange={setWay} items={[['split', 'Split a recording'], ['own', 'I have the parts']]} />
    {way === 'split' ? <>
      <button class={'drop' + (drag ? ' over' : '')} onClick={() => pick.current.click()} onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) setFile(f); }}><Icon n={file ? 'music' : 'plus'} /><span><b>{file ? file.name : 'Choose a song'}</b><small>{file ? `${size(file.size)}. Press to choose another.` : 'MP3, WAV, M4A or MP4. Processed right on your device.'}</small></span></button>
      <input ref={pick} hidden type="file" accept={ACCEPT} onChange={e => { if (e.target.files[0]) setFile(e.target.files[0]); e.target.value = ''; }} />
      <div class="yt-pick">
        <div class="row tight">
          <input class="grow" value={ytQ} onInput={e => setYtQ(e.target.value)} placeholder="Find song on YouTube…" aria-label="Search YouTube for audio" />
          <button type="button" onClick={findYt} disabled={ytBusy}><Icon n="search" />{ytBusy ? 'Searching…' : 'Search YouTube'}</button>
          {song.youtube && ytStatus?.capture && <button type="button" class="main" disabled={!!ytGrabbing} onClick={() => grabYt(song.youtube, song.title)}>{ytGrabbing === song.youtube ? 'Capturing M4A…' : 'Capture linked video'}</button>}
        </div>
        {ytStatus && !ytStatus.capture && <small class="quiet">Direct M4A capture needs the church desktop server (Node + ffmpeg/yt-dlp). Search still lets you preview matches.</small>}
        {ytList.length > 0 && <ul class="list" style="margin-top:6px">{ytList.slice(0, 4).map(v => (
          <li class="item" key={v.id}>
            <span class="names"><b>{v.title}</b><span>{v.channel}{v.duration ? ` · ${v.duration}` : ''}</span></span>
            {ytStatus?.capture ? <button type="button" class="main" disabled={!!ytGrabbing} onClick={() => grabYt(v.id, v.title)}>{ytGrabbing === v.id ? 'Capturing…' : 'Capture M4A'}</button> : <a class="btn" href={v.url} target="_blank" rel="noopener noreferrer">Open</a>}
          </li>
        ))}</ul>}
      </div>
      <Choice label="Splitter engine" value={engine} onChange={setEngine} items={[['local', 'Faster Browser AI'], ['cloud', cloudOk ? 'Cloud GPU (Fastest)' : 'Cloud GPU (Server Setup)']]} />
      {engine === 'cloud' && !cloudOk && <p class="hint">{getCloudGpuUrl() ? `Custom Cloud GPU URL (${getCloudGpuUrl()}) is saved in Preferences, but the server proxy needs GPU_SPLITTER_URL configured.` : "Cloud GPU isn't connected on this server yet (set GPU_SPLITTER_URL in server settings)."} Switch back to Faster Browser AI to split immediately on your device.</p>}
      {engine === 'local' && (models === undefined ? <Loading /> : !models.length ? <p class="bad">The splitting models are missing from the site. Publish the app again.</p>
        : <fieldset class="cards"><legend>Splitting model</legend>{models.map(m => {
          const ios = isIOS();
          const blockedPhone = (ios || phone) && !m.phoneSafe;
          const off = blockedPhone || (m.gpu && !gpu);
          const dl = m.size > 0 ? ` First use caches ${size(m.size)}.` : ' No download needed.';
          return <label key={m.id} class={off ? 'off' : ''}>
            <input type="radio" name="model" disabled={off} checked={model === m.id} onChange={() => setModel(m.id)} />
            <span>
              <b>{ABOUT[m.id]?.[0] || m.id}{m.phoneSafe && m.id !== 'lite' ? ' · Mobile AI' : blockedPhone ? ' · Computer only' : ''}</b>
              <small>{blockedPhone ? 'Too heavy for phone RAM. Use Phone AI (2-Stem) or Phone Lite instead.' : off ? 'This browser can\'t reach a WebGPU graphics chip.' : ABOUT[m.id]?.[1]}{blockedPhone ? '' : dl}</small>
            </span>
          </label>;
        })}</fieldset>)}
      <Choice label="Speed vs Quality (chunk overlap)" value={overlapMode} onChange={setOverlapMode} items={OVERLAPS.map(([k, lbl]) => [k, lbl])} />
      <label class="switch"><input type="checkbox" checked={syncLyricsNow} onChange={e => setSyncLyricsNow(e.target.checked)} /><span><b>Run AI lyric timing immediately</b><small>Leave off to finish fast with beat/chord timing now; lyrics can be synced later.</small></span></label>
    </> : <>
      <p>For multitracks you own or parts you split somewhere else. Choose all the files together.</p>
      <input type="file" multiple accept={ACCEPT} aria-label="Part files" onChange={e => setOwn([...e.target.files].map(f => ({ file: f, part: guess(f.name) })))} />
      {own.length > 0 && <ul class="sections">{own.map((s, i) => <li key={s.file.name}><span class="grow">{s.file.name}</span><select value={s.part} aria-label={`Part for ${s.file.name}`} onChange={e => setOwn(l => l.map((x, j) => (j === i ? { ...x, part: e.target.value } : x)))}>{STEM_ORDER.map(n => <option>{n}</option>)}</select></li>)}</ul>}</>}
    <label class="switch"><input type="checkbox" checked={share} disabled={!use?.allowed} onChange={e => setShare(e.target.checked)} /><span><b>Share with the team</b><small>{!use ? 'Checking the space left' : use.allowed ? `${size(use.limit - use.used)} of free space left. A song this way takes about ${parts * 4} MB.` : 'Your account can\'t share yet, so this stays on your device.'}</small></span></label>
    {err && <p class="bad" role="alert">{err}</p>}
    <footer><button disabled={busy} onClick={onClose}>Cancel</button><button class="main" disabled={busy || (way === 'split' ? !file || (engine === 'local' && !model) || (engine === 'cloud' && !cloudOk) : !own.length)} onClick={start}>{way === 'split' ? 'Split the song' : 'Add the parts'}</button></footer>
  </Modal>;
}

/* ---------- the page that does the work ---------- */
export function SplitPage({ id }) {
  const u = user.use(), song = useDoc('songs/' + id), old = useDoc(song?.trackId ? 'tracks/' + song.trackId : null);
  const [job, setJob] = useState(), [stage, setStage] = useState(null), [err, setErr] = useState(null), [done, setDone] = useState(null), worker = useRef(), began = useRef(false), stopped = useRef(new AbortController());
  const working = !!stage && !done && !err, leave = () => location.replace('/songs/' + id);
  useEffect(() => { disk('jobs', s => s.get(id)).then(j => setJob(j || null)).catch(() => setJob(null)); return () => { worker.current?.terminate(); stopped.current.abort(); }; }, [id]);
  useEffect(() => { if (!working) return; const f = e => e.preventDefault(); addEventListener('beforeunload', f); let l; navigator.wakeLock?.request('screen').then(x => { l = x; }).catch(() => {}); return () => { removeEventListener('beforeunload', f); l?.release().catch(() => {}); }; }, [working]);
  useEffect(() => { if (!done) return; const t = setTimeout(leave, 2200); return () => clearTimeout(t); }, [done]);
  const say = (name, at = null, note = '') => setStage({ name, at, note });

  async function splitCloud() {
    say('Sending audio to Cloud GPU', 0.1, 'Using remote GPU separator');
    const tok = await auth.token().catch(() => '');
    const form = new FormData();
    form.append('file', job.file);
    form.append('overlap', String(job.overlap || 0.25));
    const res = await fetch('/api/split-cloud', {
      method: 'POST',
      headers: tok ? { Authorization: 'Bearer ' + tok } : {},
      body: form,
      signal: stopped.current.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Cloud GPU split failed.');
    const files = {};
    for (const [part, b64] of Object.entries(data.stems || {})) {
      const bin = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0));
      files[part] = new Blob([bin], { type: data.mime || 'audio/mpeg' });
    }
    if (!Object.keys(files).length) throw new Error('Cloud GPU returned no audio stems.');
    return files;
  }

  async function split(c) {
    if (job.engine === 'cloud') return splitCloud();
    say('Reading the song');
    const buf = await c.decodeAudioData(await job.file.arrayBuffer()).catch(() => { throw new Error('This file couldn\'t be read. Try an MP3 or WAV.'); });
    if (buf.duration > 15 * 60) throw new Error('Songs can be up to 15 minutes long.');
    if (buf.duration < 5) throw new Error('That recording is too short.');
    const ios = isIOS(), phone = matchMedia('(max-width: 760px)').matches;
    const targetRate = 44100;
    let L, R;
    if (buf.sampleRate === targetRate && buf.numberOfChannels >= 2) {
      L = buf.getChannelData(0).slice();
      R = buf.getChannelData(1).slice();
    } else {
      const o = new OfflineAudioContext(2, Math.ceil(buf.duration * targetRate), targetRate), s = o.createBufferSource();
      s.buffer = buf; s.connect(o.destination); s.start();
      const r = await o.startRendering();
      L = r.getChannelData(0).slice();
      R = r.getChannelData(1).slice();
    }
    const fetched = await fetch('/model/list.json').then(x => x.json()).catch(() => []);
    const list = [...fetched.filter(m => m.id !== 'lite'), LITE_MODEL];
    const rawModel = list.some(x => x.id === job.model) ? job.model : 'lite';
    const pickedMeta = list.find(x => x.id === rawModel);
    const startModel = (ios || phone) && pickedMeta && !pickedMeta.phoneSafe ? 'uvr_lite' : rawModel;
    const overlap = job.overlap ?? 0.25;
    const go1 = (model, force, lBuf, rBuf) => new Promise((ok, no) => {
      const w = worker.current = new Worker('/splitter.js', { type: 'module' }), m = list.find(x => x.id === model) || LITE_MODEL; let stall;
      const fail = e => { clearTimeout(stall); w.terminate(); no(e); };
      const retryWith = (nextId, why) => {
        clearTimeout(stall); w.terminate();
        toast(why);
        go1(nextId, force, L.slice(), R.slice()).then(ok, no);
      };
      w.onerror = e => fail(new Error(e.message || 'The splitter couldn\'t start. Reload the page and try again.'));
      w.onmessage = ({ data: d }) => {
        if (d.step === 'model') say(d.saved ? 'Opening the splitter' : 'Caching fast AI model', d.at, d.saved ? '' : `${size(d.size)}, cached offline for next time`);
        if (d.step === 'warm') {
          say('Starting UVR engine', null, 'Preparing neural session');
          if (force !== 'wasm' && navigator.gpu) stall = setTimeout(() => { if (m.gpu) retryWith('uvr2', 'Graphics chip stopped answering. Using UVR 2-Stem instead.'); else { w.terminate(); go1(model, 'wasm', L.slice(), R.slice()).then(ok, no); } }, m.gpu ? 180000 : 90000);
        }
        if (d.step === 'ready') { clearTimeout(stall); say('Splitting', 0, d.how === 'lite' ? 'Running Phone Lite engine' : d.how === 'webgpu' ? 'Running on WebGPU graphics' : `Running on ${d.threads || 1} CPU thread${(d.threads || 1) > 1 ? 's' : ''}`); }
        if (d.step === 'split') say('Splitting', d.at, d.left > 0 ? nice(d.left) : 'Finishing up…');
        if (d.step === 'done') { w.terminate(); ok(d.files); }
        if (d.step === 'error') {
          if (d.liteFallback && model !== 'lite') retryWith('lite', 'Phone memory was full for AI. Switched cleanly to Phone Lite.');
          else if (d.fallback) retryWith(list.find(x => !x.gpu && x.id !== 'lite')?.id || 'lite', 'The large model couldn\'t run on this GPU. Switching models.');
          else fail(new Error(d.error));
        }
      };
      const transfer = lBuf !== L ? [lBuf.buffer, rBuf.buffer] : [];
      w.postMessage({ L: lBuf, R: rBuf, sampleRate: targetRate, model, force, fast: ios || m.light, overlap }, transfer);
    });
    return startModel === 'lite' ? go1('lite', sessionStorage.livingbreadForce, L.slice(), R.slice()) : go1(startModel, sessionStorage.livingbreadForce, L, R);
  }
  async function run() {
    setErr(null); setDone(null); say('Getting ready');
    try {
      const c = audio(), files = job.parts || (job.way === 'split' ? await split(c) : Object.fromEntries(job.own.map(s => [s.part, s.file])));
      if (!job.parts) { job.parts = files; await disk('jobs', s => s.put(job), true).catch(() => {}); }
      const chart = parseChart(song.chart), key = song.key || chart.meta.key || guessKey(chart);
      const runWordsNow = !!job.syncLyricsNow;
      const found = await detectTrack(files, { chart, hint: +song.bpm || +chart.meta.tempo || null, beatsPerBar: +song.beats || 4, language: song.language, words: runWordsNow, onStep: (n, at) => say(n, at, runWordsNow ? 'Matching singing to lyrics' : 'Fast beat & key sync'), signal: stopped.current.signal })
        .catch(e => { console.warn(e); toast('The timing couldn\'t be worked out. You can set it by hand.'); return null; });
      if (stopped.current.signal.aborted) return;
      const duration = found?.duration || (await c.decodeAudioData(await Object.values(files)[0].arrayBuffer())).duration;
      const name = job.share ? 'Sharing with the team' : 'Saving on this device'; say(name, 0);
      const saved = await keep(files, job.share, at => say(name, at));
      await attach(song, { title: job.file?.name || 'Own parts', bpm: found?.bpm || +song.bpm || 100, offset: found?.offset || 0, beats: found?.beats || null, one: found?.one ?? null, heardKey: found?.heardKey || null, key: key || null, duration, ...saved, state: 'done', by: found?.by || 'none', cues: found?.cues || [], sections: found?.sections.length ? found.sections : layoutSections(chart, duration, found?.offset || 0) }, old);
      await disk('jobs', s => s.delete(id), true).catch(() => {});
      setDone(found?.by || 'none');
    } catch (e) { console.error(e); setErr(e.name === 'QuotaExceededError' ? 'This device is out of storage space. Free some up and try again.' : e.message || 'Something went wrong.'); }
  }
  const appRole = useAppRole();
  const canEdit = !!(song && canManageRecord(song, u, appRole));
  const able = canEdit && (!song.trackId || old !== undefined);
  useEffect(() => { if (able && job && !began.current) { began.current = true; run(); } if (job === null && !began.current && song) location.replace(`/songs/${id}?track`); }, [able, job, song]);
  if (song === null || (song && !canEdit)) return <div class="empty"><h2>Only owners, Leaders, and Super Admins can add a backing track</h2><button onClick={() => location.replace('/songs')}>Go to songs</button></div>;
  if (!song || !stage) return <Loading />;
  const cancel = async () => { stopped.current.abort(); worker.current?.terminate(); await disk('jobs', s => s.delete(id), true).catch(() => {}); setStage(null); setTimeout(leave); };
  return <Modal title={done ? 'Your backing track is ready' : err ? 'That didn\'t work' : song.title} onClose={leave} busy={!done} class="work">
    {done ? <><p>{{ words: 'The words will follow the singing.', chords: 'The chart will follow the chords.', none: 'Track ready! You can fine-tune or run AI lyric sync from Timing.' }[done]} Taking you back to the song.</p><footer><button class="main" onClick={leave}>Open the song</button></footer></>
      : err ? <><p class="bad" role="alert">{err}</p>{job.parts && <p>The split itself is finished and saved on this device, so trying again is quick.</p>}<footer><button onClick={cancel}>Give up</button><button class="main" onClick={run}>Try again</button></footer></>
        : <><p class="stage" role="status">{stage.name}{stage.at != null && `, ${Math.round(stage.at * 100)}%`}</p><progress value={stage.at ?? undefined} max="1" aria-label={stage.name} /><p class="quiet">{stage.note || '\u00a0'}</p><p>Keep this page open until it finishes.</p><footer><button onClick={cancel}>Cancel</button></footer></>}
  </Modal>;
}
